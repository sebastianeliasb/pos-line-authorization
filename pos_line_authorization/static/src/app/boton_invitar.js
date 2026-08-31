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
import { PLA_OPERACIONES } from "@pos_line_authorization/overrides/operaciones";

/**
 * Boton "Invitar".
 *
 * Invitar es una operacion de negocio con nombre propio, no un descuento del
 * 100 % disfrazado: se autoriza, se motiva, se marca en el ticket y se cuenta
 * aparte. Que POR DEBAJO se aplique como descuento del 100 % es una decision
 * contable (ver plaInvitarLinea en models.js), no lo que el camarero hace.
 */
export class PlaBotonInvitar extends Component {
    static template = "pos_line_authorization.PlaBotonInvitar";

    setup() {
        this.pos = usePos();
        this.popup = useService("popup");
        this.notification = useService("pos_notification");
    }

    get lineaSeleccionada() {
        const order = this.pos.get_order();
        return order && order.get_selected_orderline();
    }

    async click() {
        const order = this.pos.get_order();
        const linea = this.lineaSeleccionada;

        if (!linea) {
            this.notification.add(_t("Selecciona antes la linea que quieres invitar."), 4000);
            return;
        }
        if (linea.pla_invitacion) {
            this.notification.add(_t("Esa linea ya esta invitada."), 4000);
            return;
        }
        if (!order.plaSePuedeInvitar(linea)) {
            this.notification.add(
                _t("Esa linea no se puede invitar: no tiene importe o la gobierna otro modulo."),
                4000
            );
            return;
        }

        const motivo = await plaPedirMotivo(this.pos, this.popup, "invitacion", {
            titulo: _t("Motivo de la invitacion"),
            obligatorio: this.pos.config.pla_invitar_motivo_obligatorio,
            bloquearSiVacio: true,
        });
        if (motivo === null) {
            return;
        }

        // Se pregunta primero al punto de extension. Hoy contesta que no para
        // esta clave y se pide el PIN, que es el flujo de siempre; el modulo de
        // permisos por rol podra contestar que si y ahorrarselo.
        const permiso = order.plaPermitirOperacion(PLA_OPERACIONES.INVITAR, linea);
        const autorizador = permiso
            ? { id: permiso.empleadoId, name: permiso.empleadoNombre }
            : await plaPedirAutorizacion(
                  this.pos,
                  this.popup,
                  _t("Quien autoriza la invitacion?")
              );
        if (!autorizador) {
            return;
        }

        order.plaInvitarLinea(linea, autorizador, motivo);
        this.notification.add(
            _t("Invitado por %s: %s", autorizador.name, linea.get_full_product_name()),
            4000
        );
    }
}

ProductScreen.addControlButton({
    component: PlaBotonInvitar,
    condition: function () {
        return this.pos.config.pla_invitar_activo;
    },
});
