/** @odoo-module */
// Copyright (C) 2026 Sebastián Brupbacher Elías
// Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0

import { patch } from "@web/core/utils/patch";
import { ProductScreen } from "@point_of_sale/app/screens/product_screen/product_screen";
import { PLA_OPERACIONES } from "@pos_line_authorization/overrides/operaciones";
import {
    plaApuntarSeguro,
    plaDecidir,
    plaNuncaEstorbar,
} from "@pos_line_authorization/overrides/diagnostico";

/**
 * DOS CONTROLES QUE VIVEN EN LA PANTALLA, Y NO POR COMODIDAD.
 *
 * 1. El cambio de precio y de descuento (_setValue).
 * 2. El borrado que pasa por handleDecreaseUnsavedLine.
 *
 * Los dos podrian parecer trabajo del modelo, como el gate de removeOrderline,
 * y en los dos casos ponerlo en el modelo estaria mal.
 *
 * -- Precio y descuento --------------------------------------------------
 *
 * set_unit_price y set_discount NO son acciones del usuario: son primitivos
 * que usa media Odoo. init_from_JSON restaura el descuento cada vez que se
 * recupera un pedido (models.js:442), add_product fija el precio al crear la
 * linea (433 y 435), el recalculo de tarifa los aplica sobre lineas que ya
 * existen (699, 2124, 2161, 2253), set_tip los usa (2084), igual que
 * fix_tax_included_price (2204) y pos_sale al importar un pedido de venta.
 * Vigilarlos en el modelo bloquearia cambiar el cliente de un pedido ya
 * enviado a cocina: la tarifa no se recalcularia y el ticket se quedaria con
 * precios viejos, sin avisar a nadie.
 *
 * _setValue, en cambio, es exactamente "el camarero ha tecleado un precio o un
 * descuento en el numpad", que es lo que hay que vigilar.
 *
 * Y hay una segunda razon, la que aprendimos con el Backspace: la rama de
 * precio de _setValue MUTA LA LINEA ANTES de aplicar el cambio.
 *
 *     229    selectedLine.price_type = "manual";
 *     230    selectedLine.set_unit_price(val);
 *
 * Un gate en set_unit_price llegaria tarde: la linea ya se habria quedado con
 * el precio marcado como manual, o sea desenganchada de su tarifa, en un
 * intento que ademas se deniega. Interceptando _setValue no se toca nada.
 *
 * -- El borrado por handleDecreaseUnsavedLine -----------------------------
 *
 * Llama a order._unlinkOrderline() directamente cuando la cantidad nueva es 0
 * (product_screen.js:401), y ese primitivo no se puede vigilar sin romper el
 * movimiento de lineas entre pedidos (ver el comentario largo de models.js).
 *
 * A DIA DE HOY ESE CAMINO NO SE PUEDE ALCANZAR en un Odoo 17 community: solo
 * se llega desde updateQuantityNumber -> _showDecreaseQuantityPopup ->
 * handleOrderLineQuantityChange, y esa ultima esta detras de
 * pos.disallowLineQuantityChange(), que devuelve false y no la redefine ningun
 * modulo instalado (pos_store.js:1856). Esta escrito para el dia que entre un
 * modulo que la active, historicamente pos_blackbox_be.
 */
patch(ProductScreen.prototype, {
    /**
     * PRECIO. Se decide ANTES de que _setValue toque nada.
     *
     * Aqui solo el precio: el descuento se controla en
     * PosStore.setDiscountFromUI, que es el embudo por el que pasan sus TRES
     * vias (ver overrides/pos_store.js). Si se vigilase tambien aqui, la del
     * numpad quedaria gateada dos veces y el cambio se registraria por
     * duplicado.
     */
    _setValue(val) {
        const order = this.currentOrder;
        const modo = this.pos.numpadMode;

        if (modo !== "price" || val === "remove") {
            return super._setValue(...arguments);
        }

        const linea = order && order.get_selected_orderline();
        if (!linea || !order.plaProtegeCambio(linea)) {
            return super._setValue(...arguments);
        }

        const autorizacion = plaDecidir(
            "precio",
            () => order.plaPermitirOperacion(PLA_OPERACIONES.PRECIO, linea),
            this.pos
        );
        if (!autorizacion) {
            order.plaAvisarCambioProtegido();
            // El buffer se limpia para que el siguiente digito no siga
            // acumulando sobre un valor que nunca se llego a aplicar.
            this.numberBuffer.reset();
            return;
        }

        // La foto se toma antes de aplicar: despues ya no hay valor anterior.
        const antes = plaNuncaEstorbar(
            "foto previa al precio",
            () => order.plaFotoDeImporte(linea, "price"),
            null
        );
        super._setValue(...arguments);
        if (antes) {
            plaApuntarSeguro(
                "cambio de precio",
                () => order.plaApuntarCambio(linea, "price", antes, autorizacion),
                this.pos
            );
        }
    },

    async handleDecreaseUnsavedLine(newQuantity) {
        const order = this.pos.get_order();
        const linea = order && order.get_selected_orderline();

        // Mismas condiciones que el gate del modelo, sin repetirlas: la unica
        // diferencia es que aqui "borrar" significa dejar la cantidad en cero.
        const esBorrado =
            Number(newQuantity) === 0 && order && linea && order.plaProtegeLinea(linea);

        if (!esBorrado) {
            return super.handleDecreaseUnsavedLine(...arguments);
        }

        const autorizacion = plaDecidir(
            "borrado por cantidad cero",
            () => order.plaPermitirOperacion(PLA_OPERACIONES.BORRAR, linea),
            this.pos
        );
        if (!autorizacion) {
            order.plaAvisarSinAutorizacion();
            // 0 = no se ha decrementado nada. updateQuantityNumber ignora el
            // valor devuelto, pero pos_loyalty lo usa en su override.
            return 0;
        }

        order.plaGastarAutorizacion(autorizacion);
        const datos = plaNuncaEstorbar("foto previa", () => order.plaDatosDeLinea(linea), null);
        const resultado = await super.handleDecreaseUnsavedLine(...arguments);
        if (datos) {
            plaApuntarSeguro("borrado", () => order.plaApuntar(datos, autorizacion), this.pos);
        }
        return resultado;
    },
});
