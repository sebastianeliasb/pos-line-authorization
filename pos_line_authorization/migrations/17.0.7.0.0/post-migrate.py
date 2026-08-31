# -*- coding: utf-8 -*-
# Copyright (C) 2026 Sebastián Brupbacher Elías
# Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0
"""Marca como no fiables los importes guardados antes de esta versión.

Hasta la 17.0.7.0.0 el módulo guardaba dos cifras mal, y en direcciones
contrarias:

  - **Borrados**: el numpad dejaba la línea a cero antes de quitarla, y la
    foto se tomaba después. Cuatro de las seis secuencias de borrado
    registraban `importe = 0`. El informe sumaba de MENOS.
  - **Cambios**: teclear un valor de varios dígitos dejaba un registro por
    pulsación, y los del descuento leían el valor final cuando ya lo había
    cambiado la pulsación siguiente. El informe sumaba de MÁS, casi el doble.

Ninguna de las dos se puede reparar: harían falta datos que no se guardaron
—el valor de la línea antes de tocarla, los subtotales intermedios— y
reconstruirlos a ojo sería inventar cifras en un informe cuyo sentido es
justamente que no se inventen.

Lo que sí se puede es que no se confundan con las buenas. Todo lo anterior se
marca `importe_fiable = False`, y las vistas entran filtrando por las fiables:
así nadie suma una columna mezclada sin haber quitado antes un filtro que se
ve en la barra de búsqueda.

Va en post-migrate, no en pre: la columna la crea el ORM al cargar el modelo,
que ocurre entre las dos.

Y se marcan TODAS las filas que ya existen. Es deliberadamente conservador: en
una fila de borrado no se puede saber si el cero era bueno (una línea invitada
al 100 %, el padre de un combo) o malo, y en una de cambio no se puede saber
si fue de una pulsación o de varias. Ante la duda, se marca como no fiable:
que un informe avise de más se arregla mirando; que calle se descubre tarde.
"""


def _existe_tabla(cr, tabla):
    cr.execute("SELECT to_regclass(%s)", ("public." + tabla,))
    return cr.fetchone()[0] is not None


def migrate(cr, version):
    if not version:
        return

    for tabla in ("pos_line_authorization_borrado_log",
                  "pos_line_authorization_cambio_log"):
        if not _existe_tabla(cr, tabla):
            continue
        # El default del campo ya ha puesto True en las filas existentes al
        # crear la columna; aquí se corrigen a False, que es lo que son.
        cr.execute('UPDATE "%s" SET importe_fiable = FALSE' % tabla)
