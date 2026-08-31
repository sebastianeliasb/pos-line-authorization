/** @odoo-module */
// Copyright (C) 2026 Sebastián Brupbacher Elías
// Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0

import { patch } from "@web/core/utils/patch";
import { registry } from "@web/core/registry";
import { parseFloat as oParseFloat } from "@web/views/fields/parsers";
import { _t } from "@web/core/l10n/translation";
import { Order, Orderline } from "@point_of_sale/app/store/models";
import { plaAhoraUTC, plaNuevoUid } from "@pos_line_authorization/overrides/utils";
import { PLA_OPERACIONES } from "@pos_line_authorization/overrides/operaciones";
import {
    plaApuntarSeguro,
    plaDecidir,
    plaLog,
    plaNuncaEstorbar,
} from "@pos_line_authorization/overrides/diagnostico";

// Validez de una autorizacion cuando el TPV no la trae configurada.
/**
 * Cuanto dura "la misma accion" al agrupar cambios (ms).
 *
 * Las pulsaciones de un numero llegan en rafaga: el propio numberBuffer de
 * Odoo agrupa las suyas con un tope de 100 ms (55 con lector de codigos). Dos
 * segundos dan de sobra hasta para teclear despacio, y son lo bastante poco
 * como para que entre medias no quepa una sincronizacion del pedido.
 */
const MS_MISMA_ACCION = 2000;

const SEGUNDOS_POR_DEFECTO = 60;
// Cuanto dura un aviso en pantalla, y cuanto se espera antes de repetirlo.
const MS_DURACION_AVISO = 4000;
const MS_ENTRE_AVISOS = 3000;

/**
 * AQUI ESTA EL CONTROL, Y ESTA AQUI A PROPOSITO.
 *
 * La autorizacion va desacoplada del borrado: primero el responsable autoriza
 * (boton "Autorizar borrado"), y despues el camarero borra. El gate solo
 * comprueba si hay una autorizacion viva, la consume y deja pasar.
 *
 * Por que en el modelo y no en la pantalla:
 *
 *   - Por Order.removeOrderline pasan los dos borrados que provoca un camarero
 *     desde la pantalla de producto: el Backspace normal y el Backspace sobre
 *     una linea de propina. El segundo sale por otra rama de
 *     updateSelectedOrderline (product_screen.js:152, con return propio), asi
 *     que un parche enganchado a la pantalla no lo ve.
 *   - Odoo mismo describe removeOrderline como "a wrapper around
 *     _unlinkOrderline" (models.js:2181): el envoltorio es la accion del
 *     usuario, el primitivo es fontaneria interna.
 *
 * Por que NO en _unlinkOrderline, que a primera vista cubriria mas casos:
 * porque ese primitivo lo usa el propio TPV para cosas que no son borrar.
 * Order.add_orderline() lo llama (models.js:1987) para desenganchar una linea
 * de su pedido anterior al moverla, y pos_discount lo llama para quitar sus
 * lineas de descuento. Un gate ahi pediria autorizacion para mover una linea
 * entre pedidos.
 *
 * Ojo con una lectura facil y equivocada: por removeOrderline pasa TAMBIEN la
 * pantalla de dividir cuenta (split_bill_screen.js:141 y 194), pero esas dos
 * llamadas no son borrados del camarero sino fontaneria del reparto -- quitar
 * del pedido nuevo un producto que se desmarca, y barrer las lineas que
 * quedaron a cero. Van exentas por plaEnPantallaDeProducto().
 *
 * Y sigue siendo SINCRONO: aqui no se abre ningun popup. Convertirlo en async
 * cambiaria el contrato para todo el que lo llame, incluido pos_loyalty, que
 * lo redefine (loyalty.js:1705).
 */
patch(Order.prototype, {
    setup() {
        super.setup(...arguments);
        if (!this.pla_borrados) {
            this.pla_borrados = [];
        }
        // Deliberadamente fuera de export_as_JSON: la autorizacion dura
        // segundos y no debe sobrevivir a una recarga de pagina ni viajar al
        // servidor. Si el TPV se recarga, hay que volver a autorizar.
        this.plaAutorizacion = null;
        // Para no repetir el mismo aviso en pantalla (ver plaAvisar).
        this.plaUltimoAviso = null;
        this.plaUltimoAvisoEn = 0;
    },

    export_as_JSON() {
        const json = super.export_as_JSON(...arguments);
        // Camino del cobro: si esto lanzara, el pedido no se podria guardar ni
        // sincronizar. Antes se pierde el registro que la venta.
        plaNuncaEstorbar("exportar borrados", () => {
            json.pla_borrados = this.pla_borrados || [];
        });
        return json;
    },

    init_from_JSON(json) {
        super.init_from_JSON(...arguments);
        // json.cs_borrados es de la 17.0.5.0.0 y anteriores. Un pedido abierto
        // cuando se actualiza el modulo sigue en localStorage con las claves
        // viejas, y sin esto sus apuntes se perderian en silencio: el pedido
        // volveria entero pero sin el registro de lo que se borro en el. Se
        // puede quitar cuando no queden instalaciones que vengan de ahi.
        this.pla_borrados = json.pla_borrados || json.cs_borrados || [];
        this.plaAutorizacion = null;
        this.plaUltimoAviso = null;
        this.plaUltimoAvisoEn = 0;
    },

    // -- Autorizacion ------------------------------------------------------

    plaControlActivo() {
        return Boolean(this.pos && this.pos.config && this.pos.config.pla_pin_borrar_linea);
    },

    plaSegundosAutorizacion() {
        const s = this.pos && this.pos.config && this.pos.config.pla_autorizacion_segundos;
        return Number.isFinite(s) && s > 0 ? s : SEGUNDOS_POR_DEFECTO;
    },

    plaConcederAutorizacion(autorizador, motivo) {
        this.plaAutorizacion = {
            empleadoId: autorizador ? autorizador.id : false,
            empleadoNombre: autorizador ? autorizador.name : "",
            // El motivo es una fila del catalogo, no una frase: se guardan el
            // id (para agrupar el informe) y el texto (para que los meses
            // pasados sigan diciendo lo que decian si manana se renombra).
            motivoId: (motivo && motivo.id) || false,
            motivoTexto: (motivo && motivo.name) || "",
            caducaEn: Date.now() + this.plaSegundosAutorizacion() * 1000,
            // Identifica ESTA autorizacion. Sirve para saber que varias
            // llamadas seguidas son la misma accion del camarero y no cuatro
            // decisiones distintas. Ver plaApuntarCambio.
            id: plaNuevoUid(this),
            // Se fija en el primer uso y ya no cambia. Ver plaAutorizacionParaLinea.
            lineaCid: null,
        };
        return this.plaAutorizacion;
    },

    /** La autorizacion viva, o null si no hay o ya caduco. */
    plaAutorizacionVigente() {
        const a = this.plaAutorizacion;
        if (!a) {
            return null;
        }
        if (Date.now() > a.caducaEn) {
            this.plaAutorizacion = null;
            return null;
        }
        return a;
    },

    /**
     * La autorizacion, SI SIRVE PARA ESTA LINEA. Y aqui hay una decision.
     *
     * El problema: bajar cantidad comprueba la autorizacion pero no la gasta,
     * porque si la gastara el camino normal se rompe. Borrar con Backspace son
     * dos pulsaciones -- la primera baja a cero, la segunda borra -- asi que
     * consumirla en la primera dejaria la segunda sin nada y el borrado no
     * llegaria a ocurrir nunca.
     *
     * Pero "no la gasta" a secas seria demasiado: durante los 60 segundos de la
     * ventana, una sola autorizacion valdria para rebajar media comanda.
     *
     * La decision es atarla A LA LINEA. En el primer uso la autorizacion se
     * queda con el cid de esa linea y ya no sirve para ninguna otra. Asi:
     *
     *   - El Backspace de dos golpes sigue funcionando con una autorizacion,
     *     porque las dos pulsaciones caen sobre la misma linea.
     *   - Teclear un precio digito a digito tambien, por lo mismo.
     *   - Pero rebajar una segunda linea distinta exige volver a autorizar.
     *
     * Lo que el responsable autoriza es "toca ESA linea", que es lo que
     * entiende cuando le enseñan la pantalla y teclea su PIN. Un combo no es
     * excepcion: _setValue reapunta al padre tanto al bajar cantidad como al
     * borrar, asi que las dos operaciones caen sobre el mismo cid.
     */
    plaAutorizacionParaLinea(linea) {
        const a = this.plaAutorizacionVigente();
        if (!a) {
            return null;
        }
        const cid = linea && linea.cid;
        if (a.lineaCid && cid && a.lineaCid !== cid) {
            return null;
        }
        if (cid) {
            a.lineaCid = cid;
        }
        return a;
    },

    /**
     * EL UNICO SITIO DONDE SE DECIDE SI UNA OPERACION PUEDE SEGUIR.
     *
     * Todos los gates preguntan aqui y ninguno mira la autorizacion por su
     * cuenta. Es a proposito: asi un modulo externo puede cambiar la regla
     * entera parcheando este metodo, sin tocar ni uno solo de los gates ni
     * volver a razonar donde estaba cada gancho.
     *
     * La pregunta que responde hoy es "¿hay una autorizacion viva para esta
     * linea?". El modulo de permisos por rol la convertira en "¿este empleado
     * tiene este permiso? y si no, ¿hay autorizacion?" -- ver el ejemplo en
     * ARQUITECTURA.md.
     *
     * OJO con lo que NO decide: si el control esta activado (eso lo miran los
     * plaProtege*) ni si la linea es vigilable. Son preguntas distintas y
     * conviene que sigan separadas: una es "¿aplica este control aqui?" y esta
     * es "¿quien lo pide puede?".
     *
     * @param {string} operacion clave de PLA_OPERACIONES
     * @param {Object} linea     la linea sobre la que se opera
     * @returns {Object|null} el permiso que la habilita, o null
     */
    plaPermitirOperacion(operacion, linea) {
        // Invitar tiene su propio flujo de PIN dentro del boton, y no se
        // resuelve con la autorizacion suelta del pedido: si un responsable
        // acaba de autorizar un borrado, eso no debe convertirse en permiso
        // para invitar sin decir nada. Hoy siempre contesta que no, y el
        // boton pide su PIN. Es el modulo de permisos por rol quien podra
        // contestar que si a esta clave.
        if (operacion === PLA_OPERACIONES.INVITAR) {
            return null;
        }
        return this.plaAutorizacionParaLinea(this.plaLineaObjetivo(linea));
    },

    /**
     * El borrado gasta el permiso: una autorizacion, un borrado.
     *
     * Solo gasta si lo que habilito la operacion era la autorizacion de este
     * pedido. Un permiso que venga de otro sitio -- del rol del empleado, en el
     * modulo futuro -- no debe llevarse por delante una autorizacion viva que
     * el responsable acaba de conceder para otra cosa.
     */
    plaGastarAutorizacion(permiso) {
        if (!permiso || permiso === this.plaAutorizacion) {
            this.plaAutorizacion = null;
        }
    },

    /**
     * Lineas que el control NO mira: las de recompensa.
     *
     * Las gobierna pos_loyalty, que las pone y las quita el solo al recalcular
     * el programa. Bloquearle el borrado dejaria el pedido con recompensas que
     * ya no tocan y sin forma de quitarlas.
     */
    plaLineaExenta(linea) {
        return Boolean(linea && linea.is_reward_line);
    },

    /**
     * El control solo mira el pedido que el camarero tiene delante.
     *
     * Los pedidos que un modulo arma por detras no son cosa suya: la pantalla
     * de dividir cuenta construye un pedido nuevo y le quita lineas segun se
     * marcan y desmarcan productos (split_bill_screen.js:141). Ese
     * removeOrderline no es un borrado, es como se dibuja el reparto.
     */
    plaEsPedidoEnPantalla() {
        if (!this.pos || !this.pos.get_order) {
            return false;
        }
        const actual = this.pos.get_order();
        return Boolean(actual) && actual === this;
    },

    /**
     * El control solo actua mientras se esta en la pantalla de producto.
     *
     * Es la pantalla donde el camarero borra: el numpad vive ahi. Las demas
     * quitan lineas por su cuenta y como parte de su propio trabajo. El caso
     * concreto es dividir cuenta: _setQuantityOnCurrentOrder() rebaja las
     * cantidades repartidas y acto seguido borra las que quedaron a cero
     * (split_bill_screen.js:190-197), y todo eso ocurre ANTES del
     * showScreen("PaymentScreen") de la linea 87, o sea con SplitBillScreen
     * todavia en pantalla. Sin esta comprobacion, dividir una cuenta pediria
     * un PIN por cada linea que se reparte entera.
     *
     * Se mira el registro y no una clase importada para no arrastrar
     * pos_restaurant como dependencia: el modulo tiene que instalar igual en
     * un TPV de tienda.
     */
    plaEnPantallaDeProducto() {
        const actual = this.pos && this.pos.mainScreen && this.pos.mainScreen.component;
        if (!actual) {
            return false;
        }
        const productScreen = registry.category("pos_screens").get("ProductScreen", null);
        return Boolean(productScreen) && actual === productScreen;
    },

    /**
     * ?Tiene este TPV flujo de comanda, o sea boton "Order" y cocina detras?
     *
     * En un TPV de tienda no lo hay: no hay nada que "pedir", el ticket se
     * monta y se cobra. Ahi el control tiene que mirar todas las lineas, o no
     * miraria ninguna.
     */
    plaHayFlujoDeComanda() {
        return Boolean(
            this.pos &&
                this.pos.orderPreparationCategories &&
                this.pos.orderPreparationCategories.size
        );
    },

    /**
     * ?Esta linea se ha mandado ya a cocina?
     *
     * Odoo lo lleva en Order.lastOrderPrepaChange, un mapa de lo enviado que
     * se rellena en updateLastOrderChange() (models.js), y a eso se llega
     * pulsando el boton "Order" (pos_restaurant, product_screen.js:36-38).
     * La clave es `${uuid} - ${nota}`; se comprueba tambien por line_uuid
     * suelto porque cambiar la nota de una linea cambia su clave.
     */
    plaLineaYaPedida(linea) {
        if (!linea) {
            return false;
        }
        const enviado = this.lastOrderPrepaChange || {};
        const nota = linea.getNote ? linea.getNote() : "";
        if (enviado[`${linea.uuid} - ${nota}`]) {
            return true;
        }
        return Object.values(enviado).some((c) => c && c.line_uuid === linea.uuid);
    },

    /**
     * Un borrado se vigila si CUALQUIERA de las lineas que se va a llevar por
     * delante estaba ya pedida. En un combo se borra el padre y con el todas
     * las hermanas: basta que una haya salido a cocina para que el borrado
     * tenga que quedar autorizado y registrado.
     */
    plaAlgunaYaPedida(linea) {
        if (!linea) {
            return false;
        }
        const lineas = linea.getAllLinesInCombo ? linea.getAllLinesInCombo() : [linea];
        return lineas.some((l) => this.plaLineaYaPedida(l));
    },

    /**
     * Nombre de la mesa del pedido, o cadena vacia en un TPV de tienda.
     *
     * pos_restaurant NO guarda la mesa en el pedido, guarda su id
     * (overrides/models/models.js:12: this.tableId = this.pos.table.id), asi
     * que hay que resolverla contra pos.tables_by_id. En un TPV sin
     * restaurante nada de esto existe y la mesa se queda vacia, que es lo
     * correcto.
     */
    plaNombreDeMesa() {
        if (!this.pos) {
            return "";
        }
        const porId = this.pos.tables_by_id || {};
        const mesa = (this.tableId && porId[this.tableId]) || this.pos.table;
        return (mesa && mesa.name) || "";
    },

    /**
     * Aviso al camarero, sin repetirse.
     *
     * El mismo mensaje no se vuelve a sacar hasta pasados unos segundos:
     * pulsar Backspace dos veces seguidas apilaba dos avisos identicos en
     * pantalla, y dos avisos iguales no informan el doble.
     */
    plaAvisar(mensaje) {
        // La traza deja constancia de CADA denegacion, tambien de las que el
        // aviso se come por repetidas. Al diagnosticar "me bloquea y no se por
        // que", lo util es la secuencia entera, no el ultimo mensaje visible.
        plaLog.traza(this.pos, "denegado: " + mensaje, {
            pedido: this.name,
            linea: this.get_selected_orderline && this.get_selected_orderline()
                ? this.get_selected_orderline().cid
                : null,
            autorizacion: this.plaAutorizacion ? "viva" : "ninguna",
        });

        const servicios = (this.env && this.env.services) || {};
        if (!servicios.pos_notification) {
            return;
        }
        const ahora = Date.now();
        if (this.plaUltimoAviso === mensaje && ahora - (this.plaUltimoAvisoEn || 0) < MS_ENTRE_AVISOS) {
            return;
        }
        this.plaUltimoAviso = mensaje;
        this.plaUltimoAvisoEn = ahora;
        servicios.pos_notification.add(mensaje, MS_DURACION_AVISO);
    },

    /**
     * Los dos avisos del modulo, en un solo sitio.
     *
     * Estan aqui y no sueltos por el codigo para que no se separen: los llaman
     * tanto el gate del modelo como el de la pantalla, y dos textos que dicen
     * lo mismo con distintas palabras acaban divergiendo.
     */
    plaAvisarSinAutorizacion() {
        this.plaAvisar(_t('Hace falta autorizacion para borrar. Pulsa "Autorizar borrado".'));
    },

    plaAvisarCantidadProtegida() {
        this.plaAvisar(
            _t('Esta linea ya se ha pedido. Pulsa "Autorizar borrado" para poder quitarla.')
        );
    },

    plaAvisarCambioProtegido() {
        this.plaAvisar(
            _t('Esta linea ya se ha pedido. Pulsa "Autorizar borrado" para cambiar precio o descuento.')
        );
    },

    /**
     * ?Es esta una linea sobre la que tenga sentido pedir autorizacion?
     *
     * El CUANDO, comun a los tres controles y sin mirar ningun interruptor:
     * la linea que el camarero tiene delante, en la pantalla de producto, que
     * no sea de recompensa, y que ya haya salido a cocina si es que hay cocina.
     *
     * Separado del QUE (cada control tiene su interruptor) para que los tres
     * compartan una sola definicion de "ya no estas montando la comanda".
     */
    plaLineaVigilable(linea) {
        return (
            Boolean(linea) &&
            this.plaEsPedidoEnPantalla() &&
            this.plaEnPantallaDeProducto() &&
            !this.plaLineaExenta(linea) &&
            (!this.plaHayFlujoDeComanda() || this.plaAlgunaYaPedida(linea))
        );
    },

    /** Borrado: interruptor pla_pin_borrar_linea. */
    plaProtegeLinea(linea) {
        return this.plaControlActivo() && this.plaLineaVigilable(linea);
    },

    /**
     * En un combo manda el padre, y la hija SIGUE SU SUERTE.
     *
     * La primera version de esto EXIMIA a las hijas, y estaba mal. _setValue
     * baja la cantidad al padre y despues a cada hija en bucle
     * (product_screen.js:213-221), y ese bucle NO mira si la del padre salio
     * bien: el `if (!result)` de la linea 222 llega despues. Con las hijas
     * exentas, un intento denegado dejaba el padre en su cantidad y las hijas
     * en la nueva -- un combo descuadrado por culpa de un permiso denegado,
     * que es justo lo que este modulo no puede permitirse.
     *
     * Delegando en el padre las dos llamadas toman la misma decision: si el
     * padre pasa, las hijas pasan; si el padre se bloquea, ellas tambien. Y una
     * sola autorizacion cubre el combo entero, porque todas preguntan por el
     * cid del padre (ver plaLineaObjetivo y plaAutorizacionParaLinea).
     */
    plaProtegeCantidad(linea) {
        return Boolean(linea) && this.plaProtegeLinea(this.plaLineaObjetivo(linea));
    },

    /**
     * La linea que manda: el padre del combo si lo hay, y si no ella misma.
     *
     * Es tambien contra la que se ata la autorizacion, para que bajar la
     * cantidad de un combo no pida un PIN por cada hija.
     */
    plaLineaObjetivo(linea) {
        return (linea && linea.comboParent) || linea;
    },

    /** Precio y descuento: interruptor pla_pin_precio, independiente del otro. */
    plaControlCambioActivo() {
        return Boolean(this.pos && this.pos.config && this.pos.config.pla_pin_precio);
    },

    plaProtegeCambio(linea) {
        return this.plaControlCambioActivo() && this.plaLineaVigilable(linea);
    },

    // -- El gate -----------------------------------------------------------

    // Mientras se monta la comanda, borrar es corregirse: el camarero se
    // equivoca de boton, lo quita y sigue. Pedir un PIN ahi seria un engorro
    // constante y no protege nada, porque la cocina no se ha enterado todavia.
    // El control empieza cuando la linea ya ha salido a cocina. Todo eso vive
    // en plaProtegeLinea().
    removeOrderline(line) {
        if (!this.plaProtegeLinea(line)) {
            return super.removeOrderline(...arguments);
        }

        const autorizacion = plaDecidir(
            "borrado",
            () => this.plaPermitirOperacion(PLA_OPERACIONES.BORRAR, line),
            this.pos
        );
        if (!autorizacion) {
            this.plaAvisarSinAutorizacion();
            // false, y no undefined ni una excepcion, porque es LO QUE LA API
            // DICE que hay que devolver: Odoo documenta removeOrderline como
            // "@returns {boolean} true if the line was removed, false
            // otherwise" (models.js:2185). Ademas ninguno de los cuatro
            // llamantes del core encadena sobre el valor -- product_screen:211,
            // split_bill_screen:141 y :194 lo descartan, y pos_loyalty:1720
            // solo lo propaga hacia arriba.
            return false;
        }
        this.plaGastarAutorizacion(autorizacion);

        // La foto se toma ANTES: despues de borrar, la linea ya no tiene
        // pedido y no hay de donde sacar el importe.
        //
        // "Antes" de borrar no siempre es antes de tocar. Si el camarero llego
        // hasta aqui bajando la cantidad -- que es lo que hace el numpad con
        // dos pulsaciones de Backspace -- la linea ya vale cero cuando se
        // fotografia. De eso se encarga plaDatosDeLinea, que devuelve el valor
        // guardado en la primera bajada si lo hay.
        const antes = plaNuncaEstorbar("foto previa al borrado", () => this.plaFotoDeLineas(), null);
        const resultado = super.removeOrderline(...arguments);
        if (antes) {
            plaApuntarSeguro(
                "borrado",
                () => this.plaApuntarDesaparecidas(antes, autorizacion),
                this.pos
            );
        }
        return resultado;
    },

    /**
     * Datos de todas las lineas del pedido, indexados por cid.
     *
     * Se fotografian todas y no solo la seleccionada porque un borrado puede
     * llevarse varias: en un combo, _setValue reapunta al padre y
     * getAllLinesInCombo() arrastra a todas las hermanas. Comparando antes y
     * despues se registra lo que de verdad desaparecio, no lo que se suponia.
     */
    plaFotoDeLineas() {
        const foto = new Map();
        for (const linea of this.get_orderlines()) {
            foto.set(linea.cid, this.plaDatosDeLinea(linea));
        }
        return foto;
    },

    plaApuntarDesaparecidas(foto, autorizacion) {
        const vivas = new Set(this.get_orderlines().map((l) => l.cid));
        for (const [cid, datos] of foto) {
            if (!vivas.has(cid)) {
                this.plaApuntar(datos, autorizacion);
            }
        }
    },

    /**
     * Lo que valia la linea, para el registro de borrados.
     *
     * Si alguien ya empezo a vaciarla, devuelve lo que valia ANTES de esa
     * primera bajada, no lo que vale ahora. El porque, en
     * plaRecordarValorPrevio.
     */
    plaDatosDeLinea(linea) {
        if (linea && linea.plaValorPrevio) {
            return linea.plaValorPrevio;
        }
        const producto = linea.get_product ? linea.get_product() : null;
        const cantidad = linea.get_quantity ? linea.get_quantity() : 0;
        const precio = linea.get_unit_price ? linea.get_unit_price() : 0;

        let importe = cantidad * precio;
        try {
            if (linea.get_price_with_tax) {
                importe = linea.get_price_with_tax();
            }
        } catch (error) {
            console.warn("[borrado] importe aproximado", error);
        }

        return {
            product_id: producto ? producto.id : false,
            product_name: plaNombreProducto(linea, producto),
            qty: cantidad,
            price_unit: precio,
            importe: importe,
        };
    },

    /**
     * Guarda lo que vale la linea justo antes de la PRIMERA bajada de cantidad.
     *
     * Sin esto el informe miente hacia abajo, que es la peor direccion posible.
     * Borrar con el numpad son dos pulsaciones: la primera deja la cantidad en
     * cero y solo la segunda quita la linea. Cuando removeOrderline toma su
     * foto, la linea ya vale cero, y el borrado se registra con importe 0. El
     * informe suma menos de lo que de verdad se borro: tranquiliza en vez de
     * alertar, que es justo lo contrario de para lo que existe.
     *
     * Solo la primera vez: lo que interesa es lo que valia la linea antes de
     * que nadie la tocara, no el escalon intermedio. Si la cantidad vuelve a
     * subir se olvida (ver plaOlvidarValorPrevio): la linea ha vuelto a la
     * vida y su valor de antes ya no dice nada.
     *
     * Vive en la linea y no en el pedido porque muere con ella, que es
     * exactamente lo que hace falta: no hay nada que limpiar despues.
     */
    plaRecordarValorPrevio(linea) {
        if (linea && !linea.plaValorPrevio) {
            linea.plaValorPrevio = this.plaDatosDeLinea(linea);
        }
    },

    plaOlvidarValorPrevio(linea) {
        if (linea && linea.plaValorPrevio) {
            delete linea.plaValorPrevio;
        }
    },

    /** Anota una linea borrada en el pedido, que es lo que viaja al servidor. */
    plaApuntar(datos, autorizacion) {
        const cajero = this.pos && this.pos.get_cashier ? this.pos.get_cashier() : null;
        if (!this.pla_borrados) {
            this.pla_borrados = [];
        }
        this.pla_borrados.push(
            Object.assign({}, datos, {
                pla_uid: plaNuevoUid(this),
                empleado_id: cajero ? cajero.id : false,
                autorizado_por_id: autorizacion.empleadoId || false,
                motivo_id: autorizacion.motivoId || false,
                motivo_texto: autorizacion.motivoTexto || "",
                mesa: this.plaNombreDeMesa(),
                fecha: plaAhoraUTC(),
            })
        );
    },
});

/**
 * BAJAR LA CANTIDAD DE UNA LINEA YA PEDIDA TAMBIEN ES QUITARLA.
 *
 * Sin esto el control tenia un agujero, y ademas dejaba el TPV en un estado
 * incomodo. Borrar con Backspace son DOS pulsaciones: la primera deja la linea
 * a cero y la segunda la borra (number_buffer_service.js: el buffer pasa a ""
 * y solo en la siguiente a null). Vigilando unicamente el borrado, la primera
 * pulsacion pasaba sin pedir nada y la linea se quedaba en "0.00 Units x 1,54"
 * -- sin valor en el ticket, que para el cliente es exactamente lo mismo que
 * haberla borrado, y sin ninguna pista de como devolverla a su sitio.
 *
 * Ahora una linea protegida no se puede bajar de cantidad sin autorizacion
 * viva, asi que nunca llega a ese estado: se queda como estaba y sale el aviso.
 *
 * Subir la cantidad no se toca: aparte de no quitar nada, es como se recupera
 * una linea que alguien haya dejado a cero antes de instalar esto.
 *
 * La autorizacion se COMPRUEBA pero no se consume aqui. La consume el borrado
 * de verdad (removeOrderline), y asi el camino normal sigue funcionando de una
 * sola autorizacion: autorizar -> Backspace (baja a 0) -> Backspace (borra).
 */
patch(Orderline.prototype, {
    set_quantity(quantity, keep_price) {
        const pedido = this.order;
        if (!pedido || !pedido.plaProtegeCantidad || !pedido.plaProtegeCantidad(this)) {
            return super.set_quantity(...arguments);
        }

        // Se interpreta el valor igual que el propio set_quantity de Odoo
        // (models.js:637). Con parseFloat a secas, en una configuracion con
        // coma decimal "1,5" se leeria como 1 y la comparacion mentiria.
        const actual = this.get_quantity();
        let nueva;
        try {
            nueva =
                typeof quantity === "number"
                    ? quantity
                    : oParseFloat("" + (quantity ? quantity : 0));
        } catch (error) {
            // oParseFloat LANZA con lo que no sea un numero, y el set_quantity
            // de Odoo 17 no se protege de eso: parsea en su linea 636 sin
            // mirar. O sea que set_quantity("remove") revienta igual en un
            // Odoo sin este modulo. "remove" no es un centinela de
            // set_quantity: solo lo entiende _setValue, que lo desvia a
            // removeOrderline antes de llegar aqui.
            //
            // Se recoge la excepcion para no cambiar DONDE falla: NaN cae en
            // la comparacion de abajo, que es fail-closed, y una linea
            // protegida se bloquea sin ruido. Con autorizacion la llamada
            // sigue hasta Odoo y revienta alli, que es donde reventaba antes
            // de instalar nada.
            nueva = NaN;
        }

        // La condicion se escribe "deja pasar si SUBE o se queda igual", y no
        // "bloquea si baja", a proposito: son distintas cuando nueva es NaN.
        // Un valor que no se puede interpretar como numero no se puede
        // declarar inofensivo, asi que en una linea protegida se bloquea.
        // El unico valor no numerico conocido, "remove", ya se ha desviado
        // arriba; el resto de llamantes pasan numeros. Pero un control no debe
        // fiarse de eso para el dia que cambie.
        if (nueva >= actual) {
            if (nueva > actual) {
                // La linea ha vuelto a crecer: lo que valia antes de la bajada
                // ya no describe nada. Si mas tarde se borra, se fotografia de
                // nuevo.
                pedido.plaOlvidarValorPrevio(this);
            }
            return super.set_quantity(...arguments);
        }

        // Se COMPRUEBA la autorizacion, no se gasta. El porque, y por que va
        // atada a esta linea, esta en plaAutorizacionParaLinea. En un combo se
        // pregunta por el padre para que una sola autorizacion valga para el
        // combo entero y no una por hija.
        const permiso = plaDecidir(
            "bajada de cantidad",
            () => pedido.plaPermitirOperacion(PLA_OPERACIONES.CANTIDAD, this),
            pedido.pos
        );
        if (permiso) {
            // Antes de bajar nada: es la unica ventana en la que la linea
            // todavia vale lo que valia. Ver plaRecordarValorPrevio.
            plaNuncaEstorbar("guardar valor previo", () => pedido.plaRecordarValorPrevio(this));
            return super.set_quantity(...arguments);
        }

        pedido.plaAvisarCantidadProtegida();
        return false;
    },
});

/**
 * CAMBIOS DE PRECIO Y DESCUENTO, E INVITACIONES.
 *
 * Van en el mismo patch del Order que el borrado porque comparten pedido,
 * autorizacion y forma de viajar al servidor: apuntados en el pedido y
 * volcados al sincronizar.
 */
patch(Order.prototype, {
    setup() {
        super.setup(...arguments);
        this.pla_cambios = this.pla_cambios || [];
        this.pla_invitaciones = this.pla_invitaciones || [];
    },

    export_as_JSON() {
        const json = super.export_as_JSON(...arguments);
        json.pla_cambios = this.pla_cambios || [];
        json.pla_invitaciones = this.pla_invitaciones || [];
        return json;
    },

    init_from_JSON(json) {
        super.init_from_JSON(...arguments);
        // Ver la nota de init_from_JSON del borrado: claves de antes del
        // renombrado, para no perder un pedido que estuviera a medias.
        this.pla_cambios = json.pla_cambios || json.cs_cambios || [];
        this.pla_invitaciones = json.pla_invitaciones || json.cs_invitaciones || [];
    },

    // -- Cambios de precio y descuento --------------------------------------

    /**
     * Valor y subtotal de la linea ANTES del cambio.
     *
     * Sin el valor anterior el informe no dice nada: saber que un cafe se
     * quedo a 1,00 no vale de nada si no se sabe que estaba a 1,40.
     */
    plaFotoDeImporte(linea, modo) {
        return {
            valor: modo === "price" ? linea.get_unit_price() : linea.get_discount(),
            subtotal: linea.get_price_with_tax(),
        };
    },

    /**
     * Apunta un cambio de precio o de descuento. UN registro por accion del
     * camarero, no uno por pulsacion.
     *
     * Teclear un precio son varias pulsaciones, y cada una aplica su valor:
     * escribir 250 pasa la linea por 2, por 25 y por 250. Sin agrupar, el
     * informe sacaba TRES filas de una sola accion, dos de ellas con valores
     * que nadie quiso poner nunca.
     *
     * Y con el descuento era peor que ruido. setDiscountFromUI es asincrono, y
     * mientras la primera pulsacion esta en su await entra la segunda. Cuando
     * la primera vuelve a leer la linea para ver "en cuanto quedo", ya la ha
     * cambiado la segunda: la fila decia 0 -> 50 cuando esa pulsacion habia
     * puesto un 5. Los impactos entonces NO sumaban el cambio real -- sumaban
     * casi el doble, porque el mismo tramo se contaba dos veces. Este registro
     * es el que dice cuanto dinero se ha movido: sumar de mas es tan malo como
     * sumar de menos.
     *
     * Se agrupan las llamadas que comparten linea, tipo y autorizacion, que es
     * exactamente "la misma accion". Del registro abierto se conserva el punto
     * de partida (valor y subtotal originales) y se reescriben el valor final y
     * el impacto. Como la ULTIMA llamada siempre resuelve despues de la ultima
     * mutacion, el registro acaba diciendo la verdad aunque las intermedias la
     * hayan visto a medias.
     *
     * Una autorizacion nueva empieza un registro nuevo: son dos decisiones. Y
     * la ventana se cierra sola a los MS_MISMA_ACCION, para no reescribir un
     * registro que ya pueda haber viajado al servidor -- alli se descartan los
     * pla_uid repetidos, asi que la correccion no llegaria y el informe se
     * quedaria con el valor a medias.
     */
    plaApuntarCambio(linea, modo, antes, autorizacion) {
        const cajero = this.pos && this.pos.get_cashier ? this.pos.get_cashier() : null;
        const producto = linea.get_product ? linea.get_product() : null;
        const despues = this.plaFotoDeImporte(linea, modo);
        const tipo = modo === "price" ? "precio" : "descuento";
        const grupo = plaClaveDeAccion(linea, tipo, autorizacion);

        const ahora = Date.now();
        const abierto = this.pla_cambios.find(
            (c) =>
                c.pla_accion &&
                c.pla_accion === grupo &&
                ahora - (c.pla_abierto_en || 0) < MS_MISMA_ACCION
        );
        if (abierto) {
            abierto.valor_nuevo = despues.valor;
            abierto.impacto = despues.subtotal - abierto.pla_subtotal_origen;
            abierto.qty = linea.get_quantity ? linea.get_quantity() : abierto.qty;
            abierto.fecha = plaAhoraUTC();
            abierto.pla_abierto_en = ahora;
            return abierto;
        }

        const registro = {
            pla_uid: plaNuevoUid(this),
            tipo: tipo,
            product_id: producto ? producto.id : false,
            product_name: plaNombreProducto(linea, producto),
            qty: linea.get_quantity ? linea.get_quantity() : 0,
            valor_anterior: antes.valor,
            valor_nuevo: despues.valor,
            impacto: despues.subtotal - antes.subtotal,
            empleado_id: cajero ? cajero.id : false,
            autorizado_por_id: autorizacion.empleadoId || false,
            motivo_id: autorizacion.motivoId || false,
            motivo_texto: autorizacion.motivoTexto || "",
            mesa: this.plaNombreDeMesa(),
            fecha: plaAhoraUTC(),
            // Los dos de abajo son de andar por casa: agrupan las pulsaciones
            // de una misma accion y guardan de donde salio. El servidor no los
            // lee (ver _pla_vals_cambio), y por eso van con prefijo: viajan en
            // el JSON del pedido y no deben confundirse con campos del modelo.
            pla_accion: grupo,
            pla_subtotal_origen: antes.subtotal,
            pla_abierto_en: ahora,
        };
        this.pla_cambios.push(registro);
        return registro;
    },

    // -- Invitaciones --------------------------------------------------------

    plaInvitarActivo() {
        return Boolean(this.pos && this.pos.config && this.pos.config.pla_invitar_activo);
    },

    /**
     * ?Se puede invitar esta linea?
     *
     * Invitar NO exige que la linea haya salido a cocina: se invita igual algo
     * que se acaba de pedir. Lo que si se exige es que valga algo -- invitar
     * una linea que ya esta a cero no significa nada -- y que no este ya
     * invitada.
     */
    plaSePuedeInvitar(linea) {
        if (!this.plaInvitarActivo() || !linea || linea.pla_invitacion) {
            return false;
        }
        if (this.plaLineaExenta(linea) || linea.comboParent) {
            return false;
        }
        return linea.get_price_with_tax() > 0;
    },

    /**
     * Marca la linea como invitada.
     *
     * CONTABLEMENTE ES UN DESCUENTO DEL 100 %, y la razon esta en lo que se
     * quiere poder contar despues: con descuento al 100 % la linea conserva su
     * precio unitario, asi que se puede sumar cuanto se ha regalado a precio
     * de carta. Poniendo el precio a cero se perderia justo ese dato.
     *
     * El descuento se aplica llamando a set_discount directamente y no por el
     * numpad, asi que no pasa por _setValue y no choca con el control de
     * descuentos aunque este activado: invitar ya lleva su propia
     * autorizacion, y pedir dos seguidas seria absurdo.
     */
    plaInvitarLinea(linea, autorizador, motivo) {
        const precioAntes = linea.get_price_with_tax();
        const cajero = this.pos && this.pos.get_cashier ? this.pos.get_cashier() : null;
        const producto = linea.get_product ? linea.get_product() : null;

        linea.pla_invitacion = true;
        linea.pla_invitacion_motivo = (motivo && motivo.name) || "";
        linea.set_discount(100);

        this.pla_invitaciones.push({
            pla_uid: plaNuevoUid(this),
            product_id: producto ? producto.id : false,
            product_name: plaNombreProducto(linea, producto),
            qty: linea.get_quantity ? linea.get_quantity() : 0,
            price_unit: linea.get_unit_price ? linea.get_unit_price() : 0,
            importe: precioAntes,
            motivo_id: (motivo && motivo.id) || false,
            motivo_texto: (motivo && motivo.name) || "",
            empleado_id: cajero ? cajero.id : false,
            autorizado_por_id: autorizador ? autorizador.id : false,
            mesa: this.plaNombreDeMesa(),
            fecha: plaAhoraUTC(),
        });
    },
});

/**
 * La marca de invitacion tiene que sobrevivir a un guardado y a una recarga:
 * el pedido se serializa en localStorage y vuelve por init_from_JSON.
 */
patch(Orderline.prototype, {
    export_as_JSON() {
        const json = super.export_as_JSON(...arguments);
        json.pla_invitacion = Boolean(this.pla_invitacion);
        json.pla_invitacion_motivo = this.pla_invitacion_motivo || "";
        return json;
    },

    init_from_JSON(json) {
        super.init_from_JSON(...arguments);
        this.pla_invitacion = Boolean(json.pla_invitacion || json.cs_invitacion);
        this.pla_invitacion_motivo =
            json.pla_invitacion_motivo || json.cs_invitacion_motivo || "";
    },

    /**
     * El componente que pinta la linea NO recibe el modelo, recibe este objeto
     * plano (props.line de point_of_sale.Orderline). Lo que no se anada aqui,
     * la plantilla no lo puede ver.
     */
    getDisplayData() {
        return Object.assign(super.getDisplayData(...arguments), {
            pla_invitacion: Boolean(this.pla_invitacion),
            pla_invitacion_motivo: this.pla_invitacion_motivo || "",
        });
    },
});

/**
 * Identifica "una accion del camarero" sobre una linea.
 *
 * Misma linea + mismo tipo de cambio + misma autorizacion. Las pulsaciones de
 * un mismo numero comparten las tres cosas; dos decisiones distintas no, porque
 * cada una pide su autorizacion.
 */
function plaClaveDeAccion(linea, tipo, autorizacion) {
    const cid = (linea && linea.cid) || "?";
    const auth = (autorizacion && autorizacion.id) || "sin-autorizacion";
    return cid + "|" + tipo + "|" + auth;
}

function plaNombreProducto(linea, producto) {
    if (linea.get_full_product_name) {
        try {
            return linea.get_full_product_name();
        } catch (error) {
            console.warn("[borrado] nombre completo no disponible", error);
        }
    }
    return producto ? producto.display_name || producto.name || "" : "";
}
