# -*- coding: utf-8 -*-
# Copyright (C) 2026 Sebastián Brupbacher Elías
# Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0
{
    # El nombre va en inglés y en 25 caracteres o menos porque son las reglas
    # de la tienda de Odoo. La interfaz del módulo está en español: eso se dice
    # sin rodeos en el summary y en la página de la tienda, para que nadie lo
    # compre esperando otra cosa.
    "name": "POS Line Authorization",
    "summary": "Manager PIN to delete, reprice or comp an order line already "
               "sent to the kitchen. Spanish UI",
    "version": "17.0.8.0.1",
    "category": "Point of Sale",
    "author": "Sebastián Brupbacher Elías",
    "website": "https://github.com/sebastianeliasb/pos-line-authorization",
    "support": "sebastian.eliasb@gmail.com",
    "license": "LGPL-3",

    # 15 EUR. El grueso de los modulos de aprobacion en POS de la tienda esta
    # entre 9 y 30 EUR; este queda en la mitad baja a proposito, porque es la
    # version para Odoo 17 y Odoo 17 se queda sin soporte cuando salga la 20.
    # Esa caducidad se dice en la pagina de la tienda, no se esconde en el
    # precio.
    "price": 15.00,
    "currency": "EUR",

    # OJO: "images" apunta a la miniatura de la tienda. Se anade CUANDO exista
    # el fichero, no antes: un manifiesto que referencia una imagen que no
    # esta es un error de manifiesto, y un error de manifiesto despublica
    # TODOS los modulos del repositorio, no solo este.
    #
    #   "images": ["static/description/captura-bloqueo.png"],

    # Sin esta descripción explícita Odoo coge el README.md del módulo y lo
    # intenta renderizar como reStructuredText, lo que llena el log de avisos
    # de docutils en cada instalación (ir_module.py:_get_desc).
    "description": """
TPV - Autorización de cambios en líneas
=======================================

Añade al Punto de Venta un botón "Autorizar borrado". El responsable se
identifica con su PIN y eso habilita un único borrado durante una ventana
corta de tiempo. Sin autorización vigente, el TPV avisa y no borra.

El control vive en Order.removeOrderline, no en la pantalla, para que cubra
todos los caminos por los que un camarero puede quitar una línea: el
Backspace, el Backspace sobre una propina y la división de cuenta.

Cada borrado viaja dentro del pedido y se guarda en el servidor con el
producto, el importe, quién lo borró y quién lo autorizó.

Aviso: pos_hr manda los PIN al navegador con SHA-1 sin sal y el rol del
empleado viaja a su lado, así que esto es un freno contra descuidos y un
registro de lo ocurrido, no una medida de seguridad.

Todo viene desactivado de fábrica.
""",

    # pos_hr es un módulo estándar de Odoo. Al declararlo aquí, Odoo lo instala
    # solo si no estaba. De él salen los empleados y sus PIN.
    "depends": ["point_of_sale", "pos_hr"],

    "data": [
        # Orden: seguridad, datos, vistas, menus.
        "security/ir.model.access.csv",
        "data/motivo_data.xml",
        "views/motivo_views.xml",
        "views/borrado_log_views.xml",
        "views/cambio_log_views.xml",
        "views/invitacion_views.xml",
        "views/pos_order_views.xml",
        "views/pos_config_views.xml",
        "views/menus.xml",
    ],

    "assets": {
        # OJO: en Odoo 17 el bundle del TPV es este. Si pones
        # 'point_of_sale.assets' el fichero no se carga y NO da ningún error.
        "point_of_sale._assets_pos": [
            "pos_line_authorization/static/src/**/*",
        ],
    },

    "installable": True,
    "application": False,
    "auto_install": False,
}
