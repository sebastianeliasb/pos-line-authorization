# -*- coding: utf-8 -*-
# Copyright (C) 2026 Sebastián Brupbacher Elías
# Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0
"""De cs.pos.invitacion.motivo a cs.pos.motivo, sin perder nada.

En la v5 el catalogo de motivos deja de ser solo de invitaciones y pasa a
usarlo tambien el borrado, asi que cambia de nombre. Sin este script, la
actualizacion desde la v3 o la v4 revienta:

    ERROR: insert or update on table "cs_pos_invitacion_log" violates foreign
    key constraint "cs_pos_invitacion_log_motivo_id_fkey"

porque Odoo crea la tabla nueva vacia y las invitaciones ya registradas siguen
apuntando a los ids de la vieja.

Se renombra la tabla en vez de copiar filas: asi los ids no cambian, las claves
ajenas siguen siendo validas y los xmlid (cs_motivo_queja y compania) se quedan
donde estaban, que es lo que evita que el fichero de datos duplique el catalogo.

En una instalacion nueva esto no se ejecuta, y si se ejecutara no haria nada:
cada paso comprueba antes que haya algo que migrar.
"""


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

    if _existe_tabla(cr, "cs_pos_invitacion_motivo") and not _existe_tabla(cr, "cs_pos_motivo"):
        cr.execute("ALTER TABLE cs_pos_invitacion_motivo RENAME TO cs_pos_motivo")
        cr.execute("""
            ALTER SEQUENCE IF EXISTS cs_pos_invitacion_motivo_id_seq
            RENAME TO cs_pos_motivo_id_seq
        """)

        # Todo lo que habia en el catalogo era de invitacion: no existia otra
        # cosa. La columna la creamos aqui con su valor para que ninguna fila
        # quede sin categoria, que el campo es obligatorio.
        if not _existe_columna(cr, "cs_pos_motivo", "categoria"):
            cr.execute("ALTER TABLE cs_pos_motivo ADD COLUMN categoria varchar")
        cr.execute("UPDATE cs_pos_motivo SET categoria = 'invitacion' WHERE categoria IS NULL")

        # Los metadatos del ORM. Sin esto Odoo da el modelo viejo por
        # desaparecido, lo limpia, y se lleva por delante los xmlid.
        cr.execute("""
            UPDATE ir_model SET model = 'cs.pos.motivo'
             WHERE model = 'cs.pos.invitacion.motivo'
        """)
        cr.execute("""
            UPDATE ir_model_fields SET model = 'cs.pos.motivo'
             WHERE model = 'cs.pos.invitacion.motivo'
        """)
        cr.execute("""
            UPDATE ir_model_fields SET relation = 'cs.pos.motivo'
             WHERE relation = 'cs.pos.invitacion.motivo'
        """)
        cr.execute("""
            UPDATE ir_model_data SET model = 'cs.pos.motivo'
             WHERE model = 'cs.pos.invitacion.motivo'
        """)

    # El motivo de borrados y cambios era texto libre. Se conserva como el
    # texto historico de la fila; el desplegable nuevo rellena motivo_id de
    # aqui en adelante. Lo de antes se queda sin motivo_id y el informe lo
    # agrupa en "Ninguno", que es la verdad: entonces no se preguntaba.
    for tabla in ("cs_pos_borrado_log", "cs_pos_cambio_log"):
        if (_existe_tabla(cr, tabla)
                and _existe_columna(cr, tabla, "motivo")
                and not _existe_columna(cr, tabla, "motivo_texto")):
            cr.execute("ALTER TABLE %s RENAME COLUMN motivo TO motivo_texto" % tabla)
