# -*- coding: utf-8 -*-
# Copyright (C) 2026 Sebastián Brupbacher Elías
# Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0
"""Renombrado del prefijo cs_ al del modulo, sin perder datos.

En la 17.0.6.0.0 el modulo pasa a llamarse pos_line_authorization y con el
cambian los modelos, las tablas y las columnas. Este script mueve los datos
que ya existan.

    cs.pos.borrado.log      ->  pos.line.authorization.borrado.log
    cs.pos.cambio.log       ->  pos.line.authorization.cambio.log
    cs.pos.invitacion.log   ->  pos.line.authorization.invitacion.log
    cs.pos.motivo           ->  pos.line.authorization.motivo
    pos_config.cs_*         ->  pos_config.pla_*
    pos_order.cs_*          ->  pos_order.pla_*

IMPORTANTE: este script NO se basta solo. Odoo solo ejecuta las migraciones
del modulo que esta actualizando, y para actualizar pos_line_authorization
tiene que existir ya con ese nombre en ir_module_module. Antes de esto hay que
correr tools/renombrar-modulo.py, que es lo unico que Odoo no puede hacer por
si mismo. El README y el CHANGELOG lo explican en orden.

Se renombran tablas y columnas en vez de copiar filas: asi los ids no cambian
y ninguna clave ajena se queda apuntando al vacio.

En instalacion nueva no se ejecuta, y si se ejecutara no haria nada: cada paso
comprueba antes que haya algo que migrar.
"""

# viejo -> nuevo. El orden no importa: cada par se comprueba por separado.
TABLAS = [
    ("cs_pos_borrado_log", "pos_line_authorization_borrado_log"),
    ("cs_pos_cambio_log", "pos_line_authorization_cambio_log"),
    ("cs_pos_invitacion_log", "pos_line_authorization_invitacion_log"),
    ("cs_pos_motivo", "pos_line_authorization_motivo"),
    ("cs_pos_config_empleado_rel", "pos_line_authorization_config_empleado_rel"),
]

MODELOS = [
    ("cs.pos.borrado.log", "pos.line.authorization.borrado.log"),
    ("cs.pos.cambio.log", "pos.line.authorization.cambio.log"),
    ("cs.pos.invitacion.log", "pos.line.authorization.invitacion.log"),
    ("cs.pos.motivo", "pos.line.authorization.motivo"),
]

# Columnas con prefijo, por tabla. Las de los tres registros y las del
# catalogo no llevan prefijo (product_id, importe, motivo_id...): solo lo
# llevan las que este modulo anadio a tablas de Odoo, mas cs_uid.
COLUMNAS = {
    "pos_config": [
        "cs_pin_borrar_linea", "cs_pin_precio", "cs_invitar_activo",
        "cs_invitar_motivo_obligatorio", "cs_autorizacion_segundos",
        "cs_pin_motivo",
    ],
    "pos_order": [
        "cs_borrado_count", "cs_cambio_count", "cs_invitacion_count",
        "cs_invitacion_total",
    ],
    "pos_line_authorization_borrado_log": ["cs_uid"],
    "pos_line_authorization_cambio_log": ["cs_uid"],
    "pos_line_authorization_invitacion_log": ["cs_uid"],
}


def _existe_tabla(cr, tabla):
    cr.execute("SELECT to_regclass(%s)", ("public." + tabla,))
    return cr.fetchone()[0] is not None


def _existe_columna(cr, tabla, columna):
    cr.execute("""
        SELECT 1 FROM information_schema.columns
         WHERE table_name = %s AND column_name = %s
    """, (tabla, columna))
    return bool(cr.fetchone())


def migrate(cr, version):
    if not version:
        return

    # 1. Las tablas. La secuencia del id se renombra con ellas: PostgreSQL no
    #    lo hace solo, y una secuencia con el nombre viejo es una pista falsa
    #    para quien mire el esquema dentro de un ano.
    for viejo, nuevo in TABLAS:
        if _existe_tabla(cr, viejo) and not _existe_tabla(cr, nuevo):
            cr.execute('ALTER TABLE "%s" RENAME TO "%s"' % (viejo, nuevo))
            cr.execute('ALTER SEQUENCE IF EXISTS "%s_id_seq" RENAME TO "%s_id_seq"'
                       % (viejo, nuevo))

    # 2. Las columnas.
    for tabla, columnas in COLUMNAS.items():
        if not _existe_tabla(cr, tabla):
            continue
        for vieja in columnas:
            nueva = "pla_" + vieja[len("cs_"):]
            if _existe_columna(cr, tabla, vieja) and not _existe_columna(cr, tabla, nueva):
                cr.execute('ALTER TABLE "%s" RENAME COLUMN "%s" TO "%s"'
                           % (tabla, vieja, nueva))

    # 3. Los metadatos del ORM. Sin esto Odoo da los modelos viejos por
    #    desaparecidos, los limpia, y se lleva por delante los xmlid.
    for viejo, nuevo in MODELOS:
        cr.execute("UPDATE ir_model SET model = %s WHERE model = %s", (nuevo, viejo))
        cr.execute("UPDATE ir_model_fields SET model = %s WHERE model = %s", (nuevo, viejo))
        cr.execute("UPDATE ir_model_fields SET relation = %s WHERE relation = %s",
                   (nuevo, viejo))
        cr.execute("UPDATE ir_model_data SET model = %s WHERE model = %s", (nuevo, viejo))

    # 4. Los nombres de campo en ir_model_fields, que es de donde salen las
    #    etiquetas y los filtros guardados.
    for tabla, columnas in COLUMNAS.items():
        if tabla in ("pos_config", "pos_order"):
            modelo = tabla.replace("_", ".")
        else:
            continue
        for vieja in columnas:
            cr.execute("""
                UPDATE ir_model_fields SET name = %s
                 WHERE model = %s AND name = %s
            """, ("pla_" + vieja[len("cs_"):], modelo, vieja))

    # cs_uid vive en los tres modelos del modulo.
    for _viejo, nuevo in MODELOS:
        cr.execute("""
            UPDATE ir_model_fields SET name = 'pla_uid'
             WHERE model = %s AND name = 'cs_uid'
        """, (nuevo,))

    # Y los one2many del pedido, que no tienen columna pero si fila aqui.
    for campo in ("cs_borrado_ids", "cs_cambio_ids", "cs_invitacion_ids"):
        cr.execute("""
            UPDATE ir_model_fields SET name = %s
             WHERE model = 'pos.order' AND name = %s
        """, ("pla_" + campo[len("cs_"):], campo))

    # 5. Los identificadores externos. Dos pasadas, la larga primero.
    #
    #    El resultado tiene que coincidir EXACTAMENTE con los id que declaran
    #    los ficheros XML. Si no coincide, Odoo no reconoce el registro como
    #    suyo y crea otro al lado, y eso no da ningun error: solo deja el
    #    catalogo de motivos duplicado, los menus repetidos, y las lineas ya
    #    registradas apuntando a motivos que ya no salen en el desplegable.
    #
    #        cs_pos_borrado_log_action  ->  borrado_log_action
    #        cs_motivo_queja            ->  pla_motivo_queja
    cr.execute("""
        UPDATE ir_model_data
           SET name = regexp_replace(name, '^cs_pos_', '')
         WHERE module = 'pos_line_authorization' AND name LIKE 'cs\\_pos\\_%'
    """)
    cr.execute("""
        UPDATE ir_model_data
           SET name = regexp_replace(name, '^cs_', 'pla_')
         WHERE module = 'pos_line_authorization' AND name LIKE 'cs\\_%'
    """)

    # 6. El arch de las vistas propias, GUARDADO EN LA BASE.
    #
    #    Sin esto la actualizacion no arranca:
    #
    #        ParseError: while parsing pos_order_views.xml:12
    #        Field `cs_borrado_count` does not exist
    #
    #    Odoo escribe las vistas del fichero de una en una, y despues de cada
    #    una revalida la vista combinada de pos.order: la primera ya dice
    #    pla_, pero las que aun no ha reescrito siguen diciendo cs_, y ese
    #    conjunto no valida contra las columnas ya renombradas. O sea que la
    #    unica ventana donde el esquema y las vistas no concuerdan es
    #    justamente la actualizacion. Se dejan coherentes aqui, antes.
    #
    #    Solo las vistas de este modulo: dentro de ellas, cualquier cs_ es
    #    nuestro. Las de Odoo no se tocan.
    cr.execute("""
        SELECT v.id
          FROM ir_ui_view v
          JOIN ir_model_data d
            ON d.model = 'ir.ui.view' AND d.res_id = v.id
         WHERE d.module = 'pos_line_authorization'
    """)
    vistas = [f[0] for f in cr.fetchall()]
    if vistas:
        # arch_db es jsonb desde la 16 (un valor por idioma). Se pasa por
        # texto porque hay que sustituir dentro de cada traduccion.
        cr.execute("""
            UPDATE ir_ui_view
               SET arch_db = replace(
                       replace(arch_db::text, 'cs_', 'pla_'),
                       'cs.pos.', 'pos.line.authorization.')::jsonb
             WHERE id IN %s
        """, (tuple(vistas),))
