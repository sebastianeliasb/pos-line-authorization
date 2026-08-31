# -*- coding: utf-8 -*-
# Copyright (C) 2026 Sebastián Brupbacher Elías
# Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0
from odoo import fields, models


class PosLineAuthorizationMotivo(models.Model):
    """Por qué se hace algo en el TPV. Editable desde el backend.

    Un solo catálogo con categoría, y no un modelo por control, porque la
    pregunta de fin de mes es la misma para todos: «¿cuánto se ha ido en quejas
    y cuánto en errores de cocina?». Eso solo se responde si el motivo es un
    dato agrupable. Con texto libre, cada camarero escribe una cosa y el informe
    no agrupa por nada.

    Antes se llamaba pos.line.authorization.invitacion.motivo, cuando solo lo usaban las
    invitaciones. Al empezar a usarlo también el borrado, el nombre mentía.
    """

    _name = "pos.line.authorization.motivo"
    _description = "Motivo de una operación del TPV"
    _order = "categoria, sequence, name"

    name = fields.Char(string="Motivo", required=True, translate=True)
    categoria = fields.Selection(
        [("borrado", "Borrado de líneas"), ("invitacion", "Invitaciones")],
        string="Para qué",
        required=True,
        default="invitacion",
        index=True,
        help="Dónde se ofrece este motivo. Los del borrado no salen al invitar "
             "y al revés: un 'error de cocina' se invita, no se borra.")
    sequence = fields.Integer(string="Secuencia", default=10)
    active = fields.Boolean(string="Activo", default=True)
