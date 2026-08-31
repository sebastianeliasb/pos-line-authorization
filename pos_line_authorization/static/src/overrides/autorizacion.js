/** @odoo-module */
// Copyright (C) 2026 Sebastián Brupbacher Elías
// Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0
/* global Sha1 */

import { _t } from "@web/core/l10n/translation";

import { NumberPopup } from "@point_of_sale/app/utils/input_popups/number_popup";
import { SelectionPopup } from "@point_of_sale/app/utils/input_popups/selection_popup";
import { ErrorPopup } from "@point_of_sale/app/errors/popups/error_popup";

/**
 * Pide la autorización de un responsable.
 *
 * Devuelve el empleado que autoriza, o null si se ha cancelado o el PIN es
 * incorrecto. Quien llame debe tratar null como "no hagas nada".
 *
 * @param {Object} pos    la PosStore
 * @param {Object} popup  el servicio de popups
 * @param {String} titulo texto de la ventana de selección
 */
export async function plaPedirAutorizacion(pos, popup, titulo) {
    const candidatos = plaCandidatos(pos);

    if (!candidatos.length) {
        await popup.add(ErrorPopup, {
            title: _t("No hay responsables disponibles"),
            body: _t(
                "Ningún empleado autorizado tiene un PIN asignado. " +
                "Revisa la configuración del TPV o el PIN de los empleados."
            ),
        });
        return null;
    }

    // Con un solo candidato nos ahorramos una ventana: va directo al PIN.
    let empleado = candidatos[0];
    if (candidatos.length > 1) {
        const { confirmed, payload } = await popup.add(SelectionPopup, {
            title: titulo || _t("¿Quién autoriza?"),
            list: candidatos.map((e) => ({
                id: e.id,
                item: e,
                label: e.name,
                isSelected: false,
            })),
        });
        if (!confirmed || !payload) {
            return null;
        }
        empleado = payload;
    }

    const { confirmed, payload } = await popup.add(NumberPopup, {
        isPassword: true,
        title: _t("PIN de %s", empleado.name),
        startingValue: null,
    });
    if (!confirmed) {
        return null;
    }

    if (!plaPinCorrecto(empleado, payload)) {
        await popup.add(ErrorPopup, {
            title: _t("PIN incorrecto"),
            body: _t("No se ha autorizado ningún borrado."),
        });
        return null;
    }

    return empleado;
}

/**
 * Empleados que pueden autorizar: los de la lista del TPV si la hay, y en
 * cualquier caso solo los que tengan PIN puesto.
 *
 * Se parte de pos.employees, que es lo que pos_hr ha cargado en esta sesion con
 * su pin ya hasheado (pos_hr/models/pos_session.py:_get_pos_ui_hr_employee).
 * Consecuencia que conviene conocer: un empleado puesto en la lista de
 * autorizadores pero que el TPV no carga -- porque no esta ni en
 * basic_employee_ids ni en advanced_employee_ids -- no aparece aqui, y no puede
 * aparecer: sin su hash no hay nada contra lo que comparar.
 */
function plaCandidatos(pos) {
    const todos = (pos && pos.employees) || [];
    const permitidos = (pos && pos.config && pos.config.pla_pin_empleado_ids) || [];
    let candidatos = todos.filter((e) => e && e.pin);
    if (permitidos.length) {
        candidatos = candidatos.filter((e) => permitidos.includes(e.id));
    }
    return candidatos;
}

/**
 * Compara el PIN tecleado con el del empleado.
 *
 * pos_hr NO manda los PIN en claro: hr_employee.get_barcodes_and_pin_hashed()
 * los hashea con SHA-1 sin sal antes de mandarlos al navegador. Así que hay
 * que hashear lo tecleado y comparar hash contra hash — comparar contra el
 * texto plano no acierta nunca.
 *
 * Sha1 es un global, no un módulo ES: viene de
 * point_of_sale/static/lib/sha1.js, que entra en el bundle del TPV por el
 * comodín 'point_of_sale/static/lib/**' del manifiesto de point_of_sale.
 * Es exactamente lo que hace el propio pos_hr en select_cashier_mixin.js;
 * su checkPin() no está exportado, así que no se puede reutilizar tal cual.
 *
 * Se usa Sha1 y no crypto.subtle a propósito: crypto.subtle solo existe en
 * contexto seguro (HTTPS o localhost), y esto tiene que funcionar igual en un
 * TPV servido por http contra una IP de la red local.
 */
function plaPinCorrecto(empleado, tecleado) {
    const pin = String(tecleado === null || tecleado === undefined ? "" : tecleado);
    if (!pin || !empleado.pin) {
        return false;
    }
    return empleado.pin === Sha1.hash(pin);
}

/**
 * Pide un motivo del catalogo.
 *
 * Devuelve el motivo elegido, null si se ha cancelado, o false si no habia que
 * preguntar. Distinguir null de false importa: uno es "no sigas" y el otro es
 * "sigue sin motivo". Quien llame tiene que tratar null como "no hagas nada",
 * sin tocar el pedido y sin gastar la autorizacion.
 *
 * @param {Object}  pos        la PosStore
 * @param {Object}  popup      el servicio de popups
 * @param {String}  categoria  "borrado" o "invitacion"
 * @param {Object}  opciones
 * @param {String}  opciones.titulo
 * @param {Boolean} opciones.obligatorio        no dejar continuar sin motivo
 * @param {Boolean} opciones.bloquearSiVacio    que hacer si no hay motivos en
 *        el catalogo. Las invitaciones bloquean: el motivo ES la operacion, y
 *        no invitar nunca es urgente. El borrado no: quitar una linea que no
 *        deberia estar es necesario y va con prisa, y dejar un local sin poder
 *        borrar porque alguien archivo el catalogo castiga a quien no fallo.
 *        Ahi se sigue sin motivo, y el informe lo ensena como "sin motivo".
 */
export async function plaPedirMotivo(pos, popup, categoria, opciones) {
    const { titulo, obligatorio, bloquearSiVacio } = opciones || {};
    const motivos = (pos.pla_motivos || []).filter((m) => m.categoria === categoria);

    if (!motivos.length) {
        if (!obligatorio || !bloquearSiVacio) {
            return false;
        }
        await popup.add(ErrorPopup, {
            title: _t("No hay motivos definidos"),
            body: _t(
                "Este TPV pide motivo y no hay ninguno en el catalogo. " +
                "Se definen en Punto de Venta > Control de TPV > Motivos."
            ),
        });
        return null;
    }

    const { confirmed, payload } = await popup.add(SelectionPopup, {
        title: titulo || _t("Motivo"),
        list: motivos.map((m) => ({ id: m.id, item: m, label: m.name, isSelected: false })),
    });
    if (!confirmed) {
        return null;
    }
    if (!payload) {
        return obligatorio ? null : false;
    }
    return payload;
}
