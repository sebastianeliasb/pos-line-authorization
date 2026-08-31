# -*- coding: utf-8 -*-
# Copyright (C) 2026 Sebastián Brupbacher Elías
# Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0
from odoo import fields, models


class PosLineAuthorizationInvitacionLog(models.Model):
    """Una línea invitada en el TPV.

    Tabla propia, separada de borrados y de cambios, porque una invitación no
    es ninguna de las dos cosas: es una decisión comercial con motivo, y es la
    única de las tres que el dueño quiere sumar a fin de mes.

    El importe que se guarda es lo que se ha regalado a precio de carta, no
    cero: el sentido del informe es saber cuánto se ha invitado, y en el ticket
    la línea vale cero justamente porque se invitó.
    """

    _name = "pos.line.authorization.invitacion.log"
    _description = "Invitaciones del TPV"
    _order = "fecha desc, id desc"

    pos_order_id = fields.Many2one(
        "pos.order", string="Pedido",
        required=True, ondelete="cascade", index=True)
    session_id = fields.Many2one(
        related="pos_order_id.session_id", string="Sesión", store=True, index=True)
    config_id = fields.Many2one(
        related="pos_order_id.config_id", string="TPV", store=True, index=True)
    company_id = fields.Many2one(related="pos_order_id.company_id", store=True)

    pla_uid = fields.Char(string="Referencia de la invitación", index=True, copy=False)

    fecha = fields.Datetime(string="Fecha", index=True)
    mesa = fields.Char(string="Mesa")

    product_id = fields.Many2one("product.product", string="Producto", index=True)
    product_name = fields.Char(string="Descripción")
    qty = fields.Float(string="Cantidad")
    price_unit = fields.Float(string="Precio de carta")
    importe = fields.Float(
        string="Importe invitado",
        help="Lo que habría costado a precio de carta. Es la columna que se "
             "suma para saber cuánto se ha invitado.")

    motivo_id = fields.Many2one(
        "pos.line.authorization.motivo", string="Motivo", index=True, ondelete="set null")
    # Se guarda también el texto: si mañana alguien archiva o renombra un
    # motivo, los informes de meses pasados tienen que seguir diciendo lo que
    # decían.
    motivo_texto = fields.Char(string="Motivo (texto)")

    empleado_id = fields.Many2one("hr.employee", string="Quién invitó")
    autorizado_por_id = fields.Many2one("hr.employee", string="Quién lo autorizó")
