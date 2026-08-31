# Soporte · qué mirar cuando algo no va

Guía de diagnóstico de `pos_line_authorization`. Pensada para leerla con el
problema delante, o por teléfono con quien lo tiene delante.

---

Por orden. Los cuatro primeros explican casi todos los casos.

### 1 · Los botones no aparecen en el TPV

**`Ctrl+Shift+R` en el TPV.** Es lo primero, siempre, y no da ningún error que
lo delate: el navegador conserva el JavaScript anterior y parece que el módulo
no está instalado. Después, reiniciar Odoo. Y solo entonces, mirar los
interruptores.

### 2 · Aparecen, pero no piden autorización

Casi siempre es que la línea **todavía no ha salido a cocina**: antes de eso el
módulo no interviene, a propósito. Comprobar pulsando **Pedir** primero.

Si el TPV no tiene impresora de comandas configurada, no existe el momento «ya
pedido» y los controles se aplican **desde la primera línea**. Es al revés de lo
que suele reportarse, pero conviene descartarlo.

### 3 · «No hay responsables disponibles»

El empleado que debe autorizar tiene que cumplir **dos** condiciones, y suele
faltar la segunda:

1. Estar en «Empleados que pueden autorizar» y tener PIN.
2. Estar entre los empleados que **el TPV carga** (acceso básico o de
   responsable). Si no, el TPV no recibe su PIN y no puede comprobarlo.

### 4 · Bloquea cuando no debería, o al revés

Marcar **«Traza de diagnóstico en la consola»** en la configuración del TPV,
recargar, reproducir el caso y mirar la consola del navegador (F12) filtrando
por `pos_line_authorization`. Sale una línea por cada decisión, con el pedido,
la línea y si había autorización viva.

**Acordarse de desmarcarlo después.** En un servicio entero son cientos de
líneas y el ruido esconde justo lo que se busca.

### Cómo leer lo que escribe el módulo

Todo lleva el prefijo `[pos_line_authorization]`, en el navegador y en el
servidor.

| Nivel | Cuándo sale | Dónde |
|---|---|---|
| `ERROR` | Algo ha fallado de verdad | Consola y log, siempre |
| `AVISO` | Algo raro pero previsto | Consola y log, siempre |
| `TRAZA` | Cada decisión, paso a paso | Consola, **solo con el interruptor** |

En el servidor: `docker compose logs odoo | grep pos_line_authorization`. Los
errores del servidor llevan pedido, sesión, TPV y cajero en la misma línea,
para poder reconstruir qué pasó sin tener el TPV delante.

### Lo que este módulo NO puede contarte

El TPV corre en el navegador y **funciona sin conexión**. Un error que ocurra
con la red caída no llega a ningún sitio: se queda en la consola de esa tablet.
No se ha montado un envío de errores al servidor porque sería fiable justo
cuando no hace falta —con red— e inútil cuando más falta hace, y a cambio
añadiría llamadas de red en el camino del cobro, que es lo último que conviene
tocar. La traza está pensada para eso: se activa, se reproduce, se mira.

---

---

## Antes de instalarlo junto a otros módulos de TPV

> Si el entorno tiene **`pos_discount`**, comprueba que
> `pos_line_authorization_discount` se ha instalado solo. Es el que cubre el
> botón «Descuento» sobre el pedido; sin él, esa vía no pasa por ningún
> control. Debería aparecer como instalado en cuanto estén los otros dos.


Este módulo funciona parcheando métodos del TPV de Odoo. Convive bien con otros
módulos mientras todos llamen a `super`; el peligro es una rama ajena que corte
sin llamarlo, porque entonces el control **deja de pedir autorización sin dar
ningún error**. Todo parece seguir funcionando y el informe sale vacío.

Por eso, en un Odoo que ya tenga otros módulos del punto de venta, conviene
revisar antes su *addons path*:

1. Buscar quién más parchea `Order.removeOrderline`, `Orderline.set_quantity`,
   `ProductScreen._setValue` y `PosStore.setDiscountFromUI`.
2. En cada uno, comprobar que **todas** sus ramas llaman a `super`.
3. Verificar que el TPV de destino tiene impresora de comandas: sin ella no
   existe el momento «ya pedido» y los controles se aplican desde la primera
   línea.
4. Pasar el set de regresión manual con los dos módulos instalados.
