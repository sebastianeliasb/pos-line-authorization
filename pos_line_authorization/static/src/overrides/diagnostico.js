/** @odoo-module */
// Copyright (C) 2026 Sebastián Brupbacher Elías
// Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0

/**
 * QUÉ HACE ESTE MÓDULO CUANDO SU PROPIO CÓDIGO FALLA.
 *
 * No se pretende infalible. El TPV corre en el navegador de un bar y funciona
 * sin red: un error que ocurra offline no va a llegar a ninguna parte, y
 * fingir lo contrario seria peor que asumirlo. Lo que si se puede garantizar
 * son tres cosas:
 *
 *   1. que un fallo no pase desapercibido,
 *   2. que deje rastro suficiente para diagnosticarlo sin estar delante,
 *   3. y que NUNCA impida cobrar.
 *
 * -- La politica, en una linea -------------------------------------------
 *
 *   DECIDIR falla cerrado. REGISTRAR y SINCRONIZAR fallan abiertos.
 *
 * La frontera es el `super`. Todo lo que se ejecuta ANTES de dejar hacer algo
 * es una decision; todo lo que se ejecuta DESPUES es contabilidad.
 *
 * -- Por que decidir falla cerrado ---------------------------------------
 *
 * Si el codigo que decide si una operacion esta permitida revienta, lo unico
 * que se sabe es que NO se ha podido concluir que estuviera permitida. Un
 * control que se abre cuando falla es un control que se abre haciendolo
 * fallar.
 *
 * Y denegar aqui es barato, porque la Regla 1 ya garantiza que denegar deja la
 * linea exactamente como estaba: el camarero ve el aviso de siempre, llama al
 * responsable, y si el modulo esta estropeado de verdad se desmarca el
 * interruptor y el TPV vuelve a comportarse como si no estuviera instalado. No
 * se pierde una venta: se pierde una comodidad.
 *
 * -- Por que registrar falla abierto -------------------------------------
 *
 * Cuando falla el apunte, la operacion YA ha ocurrido: estamos despues del
 * super. Reventar ahi no deshace nada, solo deja la pantalla a medias. Se
 * pierde el registro -- que es malo, y por eso se grita por consola -- pero
 * bloquear despues de los hechos no arregla los hechos.
 *
 * -- Por que cobrar falla abierto, siempre -------------------------------
 *
 * export_as_JSON, init_from_JSON y el volcado del servidor estan en el camino
 * del cobro y de la sincronizacion. Si cualquiera de ellos lanza, el pedido no
 * se puede cobrar o no se puede guardar, y eso es dinero parado en una barra.
 * Ningun registro de auditoria vale eso.
 *
 * -- Coherencia ----------------------------------------------------------
 *
 * De aqui sale tambien el comportamiento de set_quantity("remove") sobre una
 * linea protegida: el valor no se puede interpretar, no se puede concluir que
 * la operacion este permitida, y por tanto se deniega -- limpiamente, sin
 * propagar la excepcion. Es la misma regla, no una excepcion a ella.
 */

const PREFIJO = "[pos_line_authorization]";

/**
 * Registro por consola, con prefijo para poder filtrarlo entre el ruido del
 * TPV, que es mucho. En la consola del navegador: filtrar por
 * "pos_line_authorization".
 */
export const plaLog = {
    /** Algo ha fallado de verdad. Siempre se ve. */
    error(mensaje, datos) {
        console.error(PREFIJO + " ERROR · " + mensaje, datos === undefined ? "" : datos);
    },

    /** Algo raro pero previsto, que no rompe nada. Siempre se ve. */
    aviso(mensaje, datos) {
        console.warn(PREFIJO + " AVISO · " + mensaje, datos === undefined ? "" : datos);
    },

    /**
     * Traza de diagnostico. Solo sale con el interruptor puesto, porque una
     * linea por pulsacion en un servicio entero es ruido inservible.
     */
    traza(pos, mensaje, datos) {
        if (!pos || !pos.config || !pos.config.pla_traza) {
            return;
        }
        console.info(PREFIJO + " TRAZA · " + mensaje, datos === undefined ? "" : datos);
    },
};

/**
 * Ejecuta una DECISION de control. Si revienta, deniega.
 *
 * @param {String}   etiqueta  para el mensaje de consola
 * @param {Function} decidir   devuelve la autorizacion, o null si no la hay
 * @param {Object}   pos       para la traza
 * @returns lo que devuelva `decidir`, o null si ha fallado
 */
export function plaDecidir(etiqueta, decidir, pos) {
    try {
        return decidir();
    } catch (error) {
        plaLog.error(
            "fallo decidiendo '" + etiqueta + "'. Se DENIEGA la operacion: no se " +
            "ha podido comprobar que estuviera autorizada. Si se repite, " +
            "desmarca el interruptor en la configuracion del TPV y avisa.",
            error
        );
        return null;
    }
}

/**
 * Ejecuta un APUNTE. Si revienta, no estorba a la operacion.
 *
 * @param {String}   etiqueta  para el mensaje de consola
 * @param {Function} apuntar   escribe el registro
 * @param {Object}   pos       para la traza
 * @returns true si se apunto, false si se perdio
 */
export function plaApuntarSeguro(etiqueta, apuntar, pos) {
    try {
        apuntar();
        plaLog.traza(pos, "apuntado '" + etiqueta + "'");
        return true;
    } catch (error) {
        plaLog.error(
            "fallo apuntando '" + etiqueta + "'. La operacion SI se ha hecho, " +
            "pero se ha perdido su registro: el informe no la va a contar.",
            error
        );
        return false;
    }
}

/**
 * Ejecuta algo del camino del cobro. Si revienta, se traga el error.
 *
 * @param {String}   etiqueta   para el mensaje de consola
 * @param {Function} tarea      lo que hay que intentar
 * @param {*}        siFalla    lo que se devuelve si no se ha podido
 */
export function plaNuncaEstorbar(etiqueta, tarea, siFalla) {
    try {
        return tarea();
    } catch (error) {
        plaLog.error(
            "fallo en '" + etiqueta + "', que esta en el camino del cobro. Se " +
            "sigue adelante SIN el modulo para no bloquear la venta.",
            error
        );
        return siFalla;
    }
}
