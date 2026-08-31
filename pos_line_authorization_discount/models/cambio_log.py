# -*- coding: utf-8 -*-
# Copyright (C) 2026 Sebastián Brupbacher Elías
# Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0
from odoo import fields, models


def _pla_al_desinstalar(registros):
    """Qué pasa con estas filas si alguien desinstala este puente.

    **No se borran.** Son registros de auditoría: desinstalar un módulo no
    puede llevarse por delante la constancia de que alguien descontó dinero de
    un ticket. La opción `cascade` de Odoo haría justo eso, y por eso no se usa.

    Se reetiquetan como descuento normal —lo más parecido que queda en el
    desplegable— y la descripción conserva lo que eran. El importe, que es la
    columna que se suma y la que usa la verificación cruzada, no se toca.
    """
    for registro in registros:
        registro.write({
            "tipo": "descuento",
            "product_name": (registro.product_name or "")[:180]
                            + " · era descuento de pedido",
        })


class PosLineAuthorizationCambioLog(models.Model):
    """Un tipo más de cambio: el descuento sobre el pedido entero.

    Va en la misma tabla que los cambios de precio y de descuento de línea, y
    no en una cuarta, porque la pregunta que se le hace al informe es la misma:
    cuánto dinero salió del ticket, quién lo autorizó y cuándo. Lo único que
    cambia es el alcance.

    La prueba de que pertenece aquí es la verificación cruzada: suma los
    impactos de esta tabla para comprobar que cuadran con lo que de verdad bajó
    el pedido. Si el descuento global se apuntara aparte, esa comprobación
    dejaría de cuadrar en cuanto alguien pulsara el botón, y habría que
    parchearla para que siguiera valiendo. Cuando la comprobación tiene que
    aprender una excepción, la excepción suele estar mal puesta.

    Qué significan las columnas para este tipo, que no es lo mismo que para los
    otros dos:

    - `product_id` queda vacío: un descuento global no tiene producto.
    - `product_name` lleva el porcentaje («Descuento global del 50 %»), para
      que la fila se explique sola en la lista y en los agrupamientos.
    - `qty` queda a cero: tampoco hay cantidad.
    - `valor_anterior` y `valor_nuevo` van en **euros** de descuento global, no
      en porcentaje. El porcentaje solo describe la intención; los euros son lo
      que se puede comparar con el resto de la tabla.
    """

    _inherit = "pos.line.authorization.cambio.log"

    tipo = fields.Selection(
        selection_add=[("descuento_global", "Descuento sobre el pedido")],
        ondelete={"descuento_global": _pla_al_desinstalar})
