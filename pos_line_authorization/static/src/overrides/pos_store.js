/** @odoo-module */
// Copyright (C) 2026 Sebastián Brupbacher Elías
// Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0

import { patch } from "@web/core/utils/patch";
import { PosStore } from "@point_of_sale/app/store/pos_store";
import { PLA_OPERACIONES } from "@pos_line_authorization/overrides/operaciones";
import {
    plaApuntarSeguro,
    plaDecidir,
    plaNuncaEstorbar,
} from "@pos_line_authorization/overrides/diagnostico";

/**
 * EL DESCUENTO TIENE TRES PUERTAS Y LAS TRES DAN AQUI.
 *
 * Esto empezo como un agujero de verdad: el control del descuento estaba
 * puesto en ProductScreen._setValue, que es solo UNA de las tres formas de
 * aplicar un descuento a una linea. Un camarero sin autorizacion podia poner un
 * 100 % por otra via, y eso invalida el boton de invitar entero: mismo efecto
 * contable, pero sin motivo, sin responsable y sin registro.
 *
 * Las tres, todas en point_of_sale/.../product_screen.js:
 *
 *   227  _setValue()                -> el numpad "% Disc"
 *   191  updateSelectedOrderline()  -> la rama de disallowLineDiscountChange
 *   316  _barcodeDiscountAction()   -> UN CODIGO DE BARRAS DE DESCUENTO
 *
 * La tercera es la que muerde. point_of_sale trae de serie una regla de codigo
 * de barras de tipo "discount" (data/default_barcode_patterns.xml:21-25): basta
 * escanear el codigo adecuado para aplicar un descuento a la ultima linea del
 * pedido, sin pasar por la pantalla ni por el numpad.
 *
 * La segunda hoy no se puede alcanzar -- disallowLineDiscountChange() devuelve
 * false y no la redefine ningun modulo instalado (pos_store.js:1860) -- pero
 * tampoco pasa por _setValue, asi que habria sido el mismo agujero en cuanto
 * alguien active esa bandera.
 *
 * -- Por que el gancho va aqui y no en set_discount ------------------------
 *
 * Regla 2 del modulo: set_discount es un primitivo. Lo llama init_from_JSON en
 * cada recarga del pedido (models.js:442) y add_product al crear la linea
 * (models.js:2378). setDiscountFromUI, en cambio, se llama asi por algo: es el
 * embudo de la intencion del usuario, y sus unicos tres llamantes son los de
 * arriba.
 *
 * -- Regla 1: ¿muta algo antes? -------------------------------------------
 *
 * No. A diferencia del precio, donde _setValue pone price_type = "manual"
 * ANTES de aplicar (product_screen.js:229), aqui no hay nada por delante:
 * set_discount asigna this.discount y this.discountStr dentro del metodo
 * (models.js:600-610). Denegar aqui deja la linea intacta, comprobado.
 */
patch(PosStore.prototype, {
    async setDiscountFromUI(line, val) {
        const pedido = line && line.order;

        if (!pedido || !pedido.plaProtegeCambio || !pedido.plaProtegeCambio(line)) {
            return super.setDiscountFromUI(...arguments);
        }

        const autorizacion = plaDecidir(
            "descuento",
            () => pedido.plaPermitirOperacion(PLA_OPERACIONES.DESCUENTO, line),
            this
        );
        if (!autorizacion) {
            pedido.plaAvisarCambioProtegido();
            return;
        }

        // La foto se toma antes de aplicar: despues ya no hay valor anterior.
        const antes = plaNuncaEstorbar(
            "foto previa al descuento",
            () => pedido.plaFotoDeImporte(line, "discount"),
            null
        );
        await super.setDiscountFromUI(...arguments);
        if (antes) {
            plaApuntarSeguro(
                "cambio de descuento",
                () => pedido.plaApuntarCambio(line, "discount", antes, autorizacion),
                this
            );
        }
    },

    /**
     * Los motivos de invitacion, del servidor al TPV.
     *
     * pos_session solo los carga si el TPV tiene las invitaciones activadas
     * (ver models/pos_session.py), asi que aqui hay que contar con que la clave
     * no venga: un TPV sin invitaciones se queda con la lista vacia y el boton
     * ni siquiera aparece.
     */
    async _processData(loadedData) {
        await super._processData(...arguments);
        this.pla_motivos = loadedData["pos.line.authorization.motivo"] || [];
    },
});
