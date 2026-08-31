/** @odoo-module */
// Copyright (C) 2026 Sebastián Brupbacher Elías
// Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0

import { patch } from "@web/core/utils/patch";
import { DiscountButton } from "@pos_discount/overrides/components/discount_button/discount_button";
import { PLA_OPERACIONES } from "@pos_line_authorization/overrides/operaciones";
import {
    plaApuntarSeguro,
    plaDecidir,
    plaNuncaEstorbar,
} from "@pos_line_authorization/overrides/diagnostico";

/**
 * EL DESCUENTO SOBRE EL PEDIDO ENTERO.
 *
 * pos_discount no descuenta las lineas: anade una linea nueva de precio
 * negativo por cada grupo de impuestos. Como no toca ninguna linea existente,
 * los cinco controles del modulo principal no lo ven, y el ticket baja sin
 * autorizacion y sin registro. Medido antes de escribir esto: un pedido ya
 * enviado a cocina paso de 5,50 a 3,00 sin pedir nada.
 *
 * -- Regla 1: ¿muta algo antes? Si. --------------------------------------
 *
 * apply_discount empieza BORRANDO los descuentos globales anteriores
 * (discount_button.js:47-49):
 *
 *     lines.filter((line) => line.get_product() === product)
 *          .forEach((line) => order._unlinkOrderline(line));
 *
 * y solo despues anade los nuevos. Enganchar a mitad dejaria el pedido sin el
 * descuento viejo y sin el nuevo en un intento que ademas se deniega: la
 * pantalla cambiaria sin que nadie haya autorizado nada. Es el mismo caso que
 * el Backspace, el price_type y las hijas del combo.
 *
 * Por eso el gate va como PRIMERA instruccion del metodo. Denegar ahi devuelve
 * sin haber tocado una sola linea.
 *
 * Usa _unlinkOrderline y no removeOrderline, ademas, asi que el gate de borrado
 * tampoco lo veria. Es correcto que no lo vea: son sus propias lineas de
 * descuento, no lineas de comanda.
 *
 * -- ¿Cuantas puertas? Una, y se cubren las dos ---------------------------
 *
 * A apply_discount solo se llega desde click(), que pregunta el porcentaje.
 * Podria engancharse ahi y pedir el PIN antes del porcentaje, pero entonces
 * cualquiera que llame a apply_discount() directamente -- es publico -- se lo
 * saltaria. Enganchando en apply_discount se cubren las dos, que es la leccion
 * del codigo de barras de descuento: el gate va en el embudo, no en el boton.
 *
 * -- Que interruptor ------------------------------------------------------
 *
 * El que ya existe: "Exigir autorizacion para cambiar precio o descuento". Un
 * descuento global ES un descuento; partirlo en dos interruptores obligaria a
 * marcar dos cosas para tapar un mismo agujero, y quien marcase solo una
 * creeria estar cubierto sin estarlo.
 */
patch(DiscountButton.prototype, {
    async apply_discount(pc) {
        const pedido = this.pos.get_order();

        // plaProtegePedido no existe en el modulo principal a proposito: alli
        // todo cuelga de una linea. Aqui la pregunta es del pedido entero, y se
        // responde con la misma condicion aplicada a cualquiera de sus lineas
        // vigilables. Si no hay ninguna, no hay nada que proteger.
        const vigilada =
            pedido &&
            pedido.plaProtegeCambio &&
            pedido.get_orderlines().find((l) => pedido.plaProtegeCambio(l));

        if (!vigilada) {
            return super.apply_discount(...arguments);
        }

        // Antes de que apply_discount borre los descuentos anteriores.
        const autorizacion = plaDecidir(
            "descuento sobre el pedido",
            () => pedido.plaPermitirOperacion(PLA_OPERACIONES.DESCUENTO, vigilada),
            this.pos
        );
        if (!autorizacion) {
            pedido.plaAvisarCambioProtegido();
            return;
        }

        const antes = plaNuncaEstorbar(
            "foto previa al descuento global",
            () => ({
                descuento: plaDescuentoGlobal(pedido, this.pos),
                total: pedido.get_total_with_tax(),
            }),
            null
        );

        await super.apply_discount(...arguments);

        if (antes) {
            plaApuntarSeguro(
                "descuento sobre el pedido",
                () => plaApuntarDescuentoGlobal(pedido, this.pos, pc, antes, autorizacion),
                this.pos
            );
        }
    },
});

/** Euros de descuento global que hay ahora mismo en el pedido, en positivo. */
function plaDescuentoGlobal(pedido, pos) {
    const producto = pos.db.get_product_by_id(pos.config.discount_product_id[0]);
    if (!producto) {
        return 0;
    }
    return -pedido
        .get_orderlines()
        .filter((l) => l.get_product() === producto)
        .reduce((suma, l) => suma + l.get_price_with_tax(), 0);
}

/**
 * Apunta el descuento global en el registro de cambios.
 *
 * El impacto se calcula como la diferencia real del total del pedido, no como
 * el descuento nuevo: asi recoge tambien que apply_discount haya quitado uno
 * anterior. Es lo que hace que la verificacion cruzada siga cuadrando.
 */
function plaApuntarDescuentoGlobal(pedido, pos, pc, antes, autorizacion) {
    const cajero = pos && pos.get_cashier ? pos.get_cashier() : null;
    const despues = {
        descuento: plaDescuentoGlobal(pedido, pos),
        total: pedido.get_total_with_tax(),
    };

    pedido.pla_cambios.push({
        pla_uid: plaUidDePedido(pedido),
        tipo: "descuento_global",
        // Sin producto ni cantidad: un descuento global no los tiene. El
        // porcentaje va en la descripcion para que la fila se explique sola.
        product_id: false,
        product_name: "Descuento global del " + pc + " %",
        qty: 0,
        valor_anterior: antes.descuento,
        valor_nuevo: despues.descuento,
        impacto: despues.total - antes.total,
        empleado_id: cajero ? cajero.id : false,
        autorizado_por_id: autorizacion.empleadoId || false,
        motivo_id: autorizacion.motivoId || false,
        motivo_texto: autorizacion.motivoTexto || "",
        mesa: pedido.plaNombreDeMesa ? pedido.plaNombreDeMesa() : "",
        fecha: plaAhoraUTC(),
    });
}

// Los dos ayudantes de abajo estan copiados a proposito del modulo principal,
// que no los exporta. Son cuatro lineas y el coste de exportarlos seria ampliar
// su superficie publica para un solo consumidor.

function plaUidDePedido(pedido) {
    const semilla = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
    return (pedido.name || "pedido") + "-" + semilla;
}

function plaAhoraUTC() {
    const d = new Date();
    const dos = (n) => String(n).padStart(2, "0");
    return (
        d.getUTCFullYear() + "-" + dos(d.getUTCMonth() + 1) + "-" + dos(d.getUTCDate()) +
        " " + dos(d.getUTCHours()) + ":" + dos(d.getUTCMinutes()) + ":" + dos(d.getUTCSeconds())
    );
}
