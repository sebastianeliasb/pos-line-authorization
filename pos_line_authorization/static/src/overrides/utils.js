/** @odoo-module */
// Copyright (C) 2026 Sebastián Brupbacher Elías
// Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0

/**
 * Fecha actual en el formato que espera Odoo: 'YYYY-MM-DD HH:MM:SS' en UTC.
 * Se envía desde el TPV porque el borrado puede ocurrir horas antes de que el
 * pedido se sincronice, y lo que interesa es cuándo se borró, no cuándo llegó.
 */
export function plaAhoraUTC() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return (
        `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ` +
        `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`
    );
}

/**
 * Identificador de un borrado, único dentro del pedido.
 *
 * Sirve para que sincronizar el mismo pedido dos veces no duplique el
 * registro: el servidor descarta los pla_uid que ya tiene (ver pos_order.py).
 * En restaurante esto no es una rareza, es lo normal — el pedido viaja al
 * mandarlo a cocina y otra vez al cobrar.
 *
 * OJO CON EL CONTADOR. La primera versión de esto usaba un contador de
 * módulo, y estaba mal: al recargar la página el contador vuelve a cero
 * mientras que los borrados ya apuntados se recuperan del pedido guardado
 * (init_from_JSON). El siguiente borrado reutilizaba un pla_uid ya existente y
 * el servidor lo tiraba tomándolo por un reenvío. Se veía justo así: borrar un
 * combo de dos líneas después de recargar dejaba solo una en el informe.
 *
 * Por eso el identificador va con marca de tiempo y una cola aleatoria, que no
 * dependen de nada que una recarga pueda reiniciar.
 */
export function plaNuevoUid(order) {
    const base = (order && (order.uid || order.cid)) || "sin-pedido";
    const sello = Date.now().toString(36);
    const cola = Math.random().toString(36).slice(2, 8);
    return `${base}-${sello}-${cola}`;
}
