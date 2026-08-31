/** @odoo-module */
// Copyright (C) 2026 Sebastián Brupbacher Elías
// Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0

/**
 * Las operaciones que este modulo vigila, con clave estable.
 *
 * Existen para que la pregunta "¿se puede hacer esto?" tenga un nombre y no
 * quede implicita en el sitio del codigo donde se hace. Order.plaPermitirOperacion
 * las recibe, y un modulo externo puede parchear ese unico metodo para decidir
 * por clave -- por ejemplo, permisos por rol de empleado -- sin tocar ninguno
 * de los gates.
 *
 * Los valores son los que viajan a un modulo externo y a su configuracion:
 * NO SE RENOMBRAN. Añadir uno nuevo es gratis; cambiar uno existente rompe a
 * quien haya guardado permisos con el valor viejo.
 *
 * Ver "Punto de extension" en ARQUITECTURA.md.
 */
export const PLA_OPERACIONES = {
    /** Quitar la linea del ticket. */
    BORRAR: "borrar",
    /** Bajarle la cantidad, que es quitarla a medias. */
    CANTIDAD: "cantidad",
    /** Cambiar el precio unitario. */
    PRECIO: "precio",
    /** Aplicar o cambiar el descuento de linea. */
    DESCUENTO: "descuento",
    /** Marcar la linea como invitada. */
    INVITAR: "invitar",
};
