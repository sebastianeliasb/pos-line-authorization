/** @odoo-module */
// Copyright (C) 2026 Sebastián Brupbacher Elías
// Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0

import { Component } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { useService } from "@web/core/utils/hooks";
import { usePos } from "@point_of_sale/app/store/pos_hook";
import { ProductScreen } from "@point_of_sale/app/screens/product_screen/product_screen";
import {
    plaPedirAutorizacion,
    plaPedirMotivo,
} from "@pos_line_authorization/overrides/autorizacion";

/**
 * Boton "Autorizar borrado".
 *
 * Es la mitad visible del control: el responsable se identifica con su PIN una
 * vez, y a partir de ahi el camarero tiene una ventana corta para borrar una
 * linea. El PIN no se pide en el momento del borrado a proposito, porque ahi
 * no se sabe todavia que linea va a desaparecer: en un combo, _setValue
 * reapunta al padre y se lleva a todas las hermanas, asi que preguntar "por
 * esta linea" enseñaria un producto y borraria otro.
 */
export class PlaBotonAutorizar extends Component {
    static template = "pos_line_authorization.PlaBotonAutorizar";

    setup() {
        this.pos = usePos();
        this.popup = useService("popup");
        this.notification = useService("pos_notification");
    }

    async click() {
        const order = this.pos.get_order();
        if (!order) {
            return;
        }

        const autorizador = await plaPedirAutorizacion(
            this.pos,
            this.popup,
            _t("Quien autoriza el borrado?")
        );
        if (!autorizador) {
            return;
        }

        // El motivo se pregunta DESPUES del PIN, a proposito: si la
        // autorizacion falla no tiene sentido haber preguntado el porque.
        //
        // Y si aqui se cancela, se sale sin llamar a plaConcederAutorizacion:
        // no hay autorizacion que gastar y el pedido queda exactamente como
        // estaba, porque hasta esta linea no se ha tocado nada. Es la Regla 1
        // aplicada al reves: comprobar del todo antes de mutar.
        let motivo = false;
        if (this.pos.config.pla_pin_motivo) {
            motivo = await plaPedirMotivo(this.pos, this.popup, "borrado", {
                titulo: _t("Motivo"),
                obligatorio: true,
                bloquearSiVacio: false,
            });
            if (motivo === null) {
                return;
            }
        }

        order.plaConcederAutorizacion(autorizador, motivo);
        this.notification.add(
            _t(
                "Borrado autorizado por %s. Tienes %s segundos para borrar una linea.",
                autorizador.name,
                order.plaSegundosAutorizacion()
            ),
            4000
        );
    }
}

ProductScreen.addControlButton({
    component: PlaBotonAutorizar,
    condition: function () {
        return this.pos.config.pla_pin_borrar_linea;
    },
});
