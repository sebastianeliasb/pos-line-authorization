# -*- coding: utf-8 -*-
# Copyright (C) 2026 Sebastián Brupbacher Elías
# Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0
from odoo import fields, models


class PosLineAuthorizationBorradoLog(models.Model):
    """Una línea por cada borrado autorizado en el TPV.

    Los registros no se crean desde aquí: llegan dentro del pedido cuando el
    TPV sincroniza (ver pos_order.py). El TPV trabaja offline y la línea
    borrada nunca ha existido para el servidor, así que la única forma de
    enterarse es que el propio pedido la traiga.
    """

    _name = "pos.line.authorization.borrado.log"
    _description = "Registro de líneas borradas en el TPV"
    _order = "fecha desc, id desc"

    pos_order_id = fields.Many2one(
        "pos.order", string="Pedido",
        required=True, ondelete="cascade", index=True)
    session_id = fields.Many2one(
        related="pos_order_id.session_id", string="Sesión",
        store=True, index=True)
    config_id = fields.Many2one(
        related="pos_order_id.config_id", string="TPV",
        store=True, index=True)
    company_id = fields.Many2one(
        related="pos_order_id.company_id", store=True)

    # Identificador que genera el TPV para cada borrado. Es lo que hace que
    # sincronizar dos veces el mismo pedido no duplique el registro: en un
    # restaurante el pedido viaja al servidor al mandarlo a cocina y otra vez
    # al cobrar, y _process_order escribe sobre el mismo pos.order.
    pla_uid = fields.Char(string="Referencia del borrado", index=True, copy=False)

    fecha = fields.Datetime(string="Fecha del borrado", index=True)
    mesa = fields.Char(string="Mesa")

    product_id = fields.Many2one("product.product", string="Producto")
    product_name = fields.Char(string="Descripción")
    qty = fields.Float(string="Cantidad")
    price_unit = fields.Float(string="Precio unitario")
    importe = fields.Float(string="Importe borrado")

    empleado_id = fields.Many2one("hr.employee", string="Lo borró")
    autorizado_por_id = fields.Many2one("hr.employee", string="Lo autorizó")
    importe_fiable = fields.Boolean(
        string="Importe fiable",
        default=True,
        index=True,
        help="Desmarcado en los registros guardados por versiones anteriores a "
             "la 17.0.7.0.0, cuyo importe está mal calculado.\n\n"
             "No se pueden corregir: el dato real se perdió con la línea, y "
             "adivinarlo sería inventar cifras en un informe cuyo sentido es "
             "justo que no se inventen. Se marcan para que nadie sume una "
             "columna que mezcla filas correctas con filas que sabemos malas.\n\n"
             "Filtrar por importe = 0 no vale: hay ceros legítimos (una línea "
             "invitada al 100 %, o el padre de un combo, valen cero de verdad).")

    motivo_id = fields.Many2one(
        "pos.line.authorization.motivo", string="Motivo", index=True, ondelete="set null")
    # Se guarda tambien el texto: si manana alguien archiva o renombra un
    # motivo, los informes de meses pasados tienen que seguir diciendo lo que
    # decian.
    motivo_texto = fields.Char(string="Motivo (texto)")
