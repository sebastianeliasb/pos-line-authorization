# -*- coding: utf-8 -*-
# Copyright (C) 2026 Sebastián Brupbacher Elías
# Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0
{
    "name": "POS Global Discount Auth",
    "summary": "Extends POS Line Authorization to the pos_discount whole-order "
               "discount button. Spanish UI",
    "version": "17.0.1.0.0",
    "category": "Point of Sale",
    "author": "Sebastián Brupbacher Elías",
    "website": "https://github.com/sebastianeliasb/pos-line-authorization",
    "support": "sebastian.eliasb@gmail.com",
    "license": "LGPL-3",

    "description": """
TPV - Autorizacion del descuento sobre el pedido
================================================

Puente entre ``pos_line_authorization`` y ``pos_discount``.

El boton "Descuento" de ``pos_discount`` no modifica las lineas del pedido:
anade una linea nueva de precio negativo. Por eso los controles de
``pos_line_authorization``, que vigilan lo que se le hace a una linea
existente, no lo ven, y el ticket puede bajar sin autorizacion y sin registro.

Este modulo cierra esa via: sobre un pedido con lineas ya enviadas a cocina, el
descuento global pide la misma autorizacion que el resto y queda registrado con
su importe.

Se instala solo cuando estan los otros dos, y NO cambia nada por si mismo: usa
el interruptor que ya existe, "Exigir autorizacion para cambiar precio o
descuento". Si ese interruptor esta apagado -que es como viene de fabrica- el
boton se comporta exactamente como antes.
""",

    "depends": ["pos_line_authorization", "pos_discount"],

    # Se instala solo en cuanto estan los dos. El porque, largo, en el README:
    # en resumen, sin esto un cliente que instale pos_discount mas adelante
    # pierde en silencio parte del control que creia tener, y el silencio es
    # justo lo que este modulo existe para evitar. Es seguro porque no cambia
    # nada por su cuenta: reutiliza un interruptor que viene apagado.
    "auto_install": True,

    "assets": {
        "point_of_sale._assets_pos": [
            "pos_line_authorization_discount/static/src/**/*",
        ],
    },

    "installable": True,
    "application": False,
}
