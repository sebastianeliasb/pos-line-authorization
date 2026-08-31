# -*- coding: utf-8 -*-
# Copyright (C) 2026 Sebastián Brupbacher Elías
# Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0
from odoo import fields, models


class PosConfig(models.Model):
    _inherit = "pos.config"

    # TODOS los interruptores van a False por defecto: instalar el módulo no
    # cambia el comportamiento de ningún TPV hasta que alguien los activa a
    # mano. Si algo falla en pleno servicio, la solución es desmarcar una
    # casilla, no desinstalar el módulo.
    #
    # Son independientes entre sí a propósito: activar el de borrado no obliga
    # a activar el de precios. Lo que comparten es cuándo actúan (solo sobre
    # líneas ya enviadas a cocina) y quién puede autorizar.
    #
    # No hace falta ningún _loader_params_pos_config para que estos campos
    # lleguen al TPV: pos_session._loader_params_pos_config() pide la
    # configuración con 'fields': [], y eso en search_read significa "todos".

    # -- Control 1: borrar líneas -------------------------------------------

    pla_pin_borrar_linea = fields.Boolean(
        string="Exigir autorización para borrar líneas",
        default=False,
        help="Con esto activado aparece el botón «Autorizar borrado» en el "
             "TPV. Borrar una línea ya enviada a cocina, o bajarle la "
             "cantidad, deja de funcionar sin pasar por él.")

    # -- Control 2: precio y descuento --------------------------------------

    pla_pin_precio = fields.Boolean(
        string="Exigir autorización para cambiar precio o descuento",
        default=False,
        help="Cambiar el precio unitario o el descuento de una línea ya "
             "enviada a cocina exigirá autorización. Usa el mismo botón y la "
             "misma autorización que el borrado.")

    # -- Control 3: invitaciones --------------------------------------------

    pla_invitar_activo = fields.Boolean(
        string="Permitir invitar líneas",
        default=False,
        help="Añade el botón «Invitar» al TPV. Invitar deja la línea a cero "
             "con un descuento del 100 %, la marca en el ticket y la registra "
             "aparte, con su motivo y su responsable.")

    pla_invitar_motivo_obligatorio = fields.Boolean(
        string="Motivo obligatorio al invitar",
        default=True,
        help="Si se desmarca, se puede invitar sin elegir motivo. El informe "
             "de invitaciones pierde entonces la mitad de su utilidad.")

    # -- Común a los tres ----------------------------------------------------

    pla_autorizacion_segundos = fields.Integer(
        string="Validez de la autorización (segundos)",
        default=60,
        help="Cuánto dura una autorización antes de caducar. Sirve para una "
             "sola operación: se consume con la primera, aunque sobre tiempo. "
             "Un valor de 0 o negativo se trata como 60.")

    pla_pin_motivo = fields.Boolean(
        string="Preguntar el motivo al autorizar",
        default=False,
        help="Tras validar el PIN, pide elegir un motivo del catálogo. Se "
             "aplica a borrados y a cambios de precio o descuento; las "
             "invitaciones piden el suyo siempre.\n\n"
             "Sin esto el informe dice quién y cuánto, pero no por qué. Con "
             "esto son dos ventanas por operación: en un local con mucho "
             "volumen puede ser demasiada fricción. Se puede activar más "
             "tarde, cuando el borrado ya esté rodado.")

    pla_traza = fields.Boolean(
        string="Traza de diagnóstico en la consola",
        default=False,
        help="Hace que el módulo escriba en la consola del navegador lo que va "
             "decidiendo, paso a paso. Para diagnosticar un problema concreto "
             "estando delante o guiando a alguien por teléfono.\n\n"
             "Apagado de fábrica y conviene dejarlo así: en un servicio entero "
             "son cientos de líneas, y el ruido esconde justo el error que se "
             "busca. Los errores y los avisos se ven siempre, con o sin esto.")

    pla_pin_empleado_ids = fields.Many2many(
        comodel_name="hr.employee",
        relation="pos_line_authorization_config_empleado_rel",
        column1="config_id",
        column2="employee_id",
        string="Empleados que pueden autorizar",
        help="Si se deja vacío, cualquier empleado que tenga PIN podrá "
             "autorizar, lo que deja el control en poco más que un aviso. "
             "Conviene listar aquí solo a los responsables.\n\n"
             "Quien esté aquí tiene que estar además entre los empleados que "
             "el TPV carga (los de acceso básico o de responsable): si no, el "
             "TPV no recibe su PIN y no puede comprobarlo.")
