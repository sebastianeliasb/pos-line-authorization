# -*- coding: utf-8 -*-
# Copyright (C) 2026 Sebastián Brupbacher Elías
# Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0
from odoo import fields, models


class PosLineAuthorizationCambioLog(models.Model):
    """Un cambio de precio o de descuento autorizado en el TPV.

    Tabla aparte de los borrados a propósito: lo que se pregunta de un borrado
    es *qué desapareció*, y lo que se pregunta de un cambio es *de cuánto a
    cuánto*. Meterlos juntos obligaría a dejar la mitad de las columnas vacías
    en cada fila.

    Como los borrados, llegan dentro del pedido cuando el TPV sincroniza: la
    línea cambió en el navegador y el servidor no se entera de otra forma.
    """

    _name = "pos.line.authorization.cambio.log"
    _description = "Cambios de precio y descuento autorizados en el TPV"
    _order = "fecha desc, id desc"

    pos_order_id = fields.Many2one(
        "pos.order", string="Pedido",
        required=True, ondelete="cascade", index=True)
    session_id = fields.Many2one(
        related="pos_order_id.session_id", string="Sesión", store=True, index=True)
    config_id = fields.Many2one(
        related="pos_order_id.config_id", string="TPV", store=True, index=True)
    company_id = fields.Many2one(related="pos_order_id.company_id", store=True)

    # Identificador que genera el TPV. Es lo que evita duplicar el registro
    # cuando el mismo pedido se sincroniza varias veces (ver pos_order.py).
    pla_uid = fields.Char(string="Referencia del cambio", index=True, copy=False)

    fecha = fields.Datetime(string="Fecha del cambio", index=True)
    mesa = fields.Char(string="Mesa")

    tipo = fields.Selection(
        [("precio", "Precio unitario"), ("descuento", "Descuento")],
        string="Qué se cambió", required=True, index=True)

    product_id = fields.Many2one("product.product", string="Producto")
    product_name = fields.Char(string="Descripción")
    qty = fields.Float(string="Cantidad")

    valor_anterior = fields.Float(string="Antes")
    valor_nuevo = fields.Float(string="Después")
    # Lo que el cambio le quita (o suma) al ticket. Es la única columna que se
    # puede sumar: comparar precios de productos distintos no dice nada, pero
    # sumar euros sí.
    impacto = fields.Float(
        string="Impacto en el ticket",
        help="Diferencia en el total de la línea. Negativo cuando el cambio "
             "abarata el ticket.")

    empleado_id = fields.Many2one("hr.employee", string="Lo cambió")
    autorizado_por_id = fields.Many2one("hr.employee", string="Lo autorizó")
    importe_fiable = fields.Boolean(
        string="Importe fiable",
        default=True,
        index=True,
        help="Desmarcado en los registros guardados por versiones anteriores a "
             "la 17.0.7.0.0. Ahí, teclear un valor de varios dígitos dejaba un "
             "registro por pulsación, y los del descuento leían el valor final "
             "cuando ya lo había cambiado la pulsación siguiente: los impactos "
             "sumaban casi el doble del cambio real.\n\n"
             "No se pueden corregir: harían falta los subtotales intermedios, "
             "que no se guardaron. Se marcan para que nadie sume una columna "
             "que mezcla filas correctas con filas que sabemos infladas.")

    motivo_id = fields.Many2one(
        "pos.line.authorization.motivo", string="Motivo", index=True, ondelete="set null")
    # Se guarda tambien el texto: si manana alguien archiva o renombra un
    # motivo, los informes de meses pasados tienen que seguir diciendo lo que
    # decian.
    motivo_texto = fields.Char(string="Motivo (texto)")
