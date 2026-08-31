# Por qué está hecho así

Documento para quien vaya a **tocar** este módulo. Para instalarlo y
configurarlo basta el [README](README.md).

Todo lo que sigue está contrastado contra el fuente de Odoo 17.0-20260817. Las
citas son `fichero:línea` de `.odoo-source/odoo/addons/`.

---

## 1. Dónde está cada control, y por qué ahí

| Control | Gancho | Fichero |
|---|---|---|
| Borrar línea | `Order.removeOrderline` | `overrides/models.js` |
| Bajar cantidad | `Orderline.set_quantity` | `overrides/models.js` |
| Precio | `ProductScreen._setValue` | `overrides/product_screen.js` |
| **Descuento** | `PosStore.setDiscountFromUI` | `overrides/pos_store.js` |
| Borrado por el popup de decremento | `ProductScreen.handleDecreaseUnsavedLine` | `overrides/product_screen.js` |

Que unos estén en el modelo y otros en la pantalla no es incoherencia: es el
resultado de mirar, en cada caso, dónde está la **intención del usuario** y
dónde empieza la **fontanería interna**.

### Por qué el borrado va en el modelo

Por `Order.removeOrderline` pasan los dos borrados que provoca un camarero desde
la pantalla de producto: el Backspace normal y el Backspace sobre una línea de
**propina**. El segundo sale por otra rama de `updateSelectedOrderline`
(`product_screen.js:152`, con `return` propio), así que un parche enganchado a
la pantalla no lo ve. La propia Odoo describe el método como *«a wrapper around
`_unlinkOrderline`»* (`models.js:2181`).

### Por qué NO va en `_unlinkOrderline`

Ese primitivo no es «borrar». `Order.add_orderline()` lo llama
(`models.js:1987`) para desenganchar una línea de su pedido anterior **al
moverla**, y `pos_discount` lo usa para quitar sus líneas de descuento. Un
control ahí pediría autorización para transferir un pedido de mesa.

### Por qué el precio NO va en `set_unit_price`

Mismo motivo, y peor. `set_unit_price` y `set_discount` los llama media Odoo:

| Quién | Dónde |
|---|---|
| `init_from_JSON` restaura el descuento **en cada recarga del pedido** | `models.js:442` |
| `add_product` fija el precio al crear la línea | `models.js:433`, `435` |
| El recálculo de tarifa, sobre líneas que ya existen | `models.js:699`, `2124`, `2161`, `2253` |
| `set_tip` | `models.js:2084` |
| `fix_tax_included_price` | `models.js:2204` |
| `pos_sale` al importar un pedido de venta | `pos_sale/.../models.js:76-78` |

Vigilarlos bloquearía cambiar el cliente de un pedido ya enviado a cocina: la
tarifa no se recalcularía y el ticket se quedaría con precios viejos **sin
avisar a nadie**.

### El descuento tiene tres puertas

Y esto fue un agujero real, no teórico: el control estaba en `_setValue`, que es
**una** de las tres. Un camarero sin autorización podía aplicar un 100 % por
otra vía, lo que invalidaba el botón de invitar entero — mismo efecto contable,
pero sin motivo, sin responsable y sin registro.

Las tres, todas en `product_screen.js`:

| Línea | Vía | ¿Pasa por `_setValue`? |
|---|---|---|
| 227 | Numpad `% Disc` | Sí |
| 191 | Rama de `updateSelectedOrderline` tras `disallowLineDiscountChange()` | **No** |
| 316 | `_barcodeDiscountAction`: **un código de barras de descuento** | **No** |

La tercera es la que muerde: `point_of_sale` trae de serie una regla de código
de barras de tipo `discount` (`data/default_barcode_patterns.xml:21-25`). Basta
escanear el código adecuado para descontar la última línea del pedido, sin
pasar por la pantalla ni por el numpad.

La segunda hoy no se alcanza (`disallowLineDiscountChange()` devuelve `false`,
`pos_store.js:1860`), pero habría sido el mismo agujero en cuanto alguien active
esa bandera.

**Las tres desembocan en `PosStore.setDiscountFromUI`**, y ahí está el gancho.
No en `set_discount`, que es el primitivo (Regla 2): lo llaman
`init_from_JSON` en cada recarga (`models.js:442`) y `add_product` al crear la
línea (`models.js:2378`).

### La trampa de dividir cuenta

Por `removeOrderline` pasa también `split_bill_screen.js`, en las líneas 141 y
194. **No son borrados del camarero**: la 141 quita del pedido nuevo un producto
que se desmarca, y la 194 barre las líneas que quedaron a cero después de un
reparto legítimo. Gatearlas convertiría dividir una cuenta en una ristra de PIN.

Van exentas porque el control solo actúa con `ProductScreen` en pantalla, y esa
limpieza ocurre **antes** del `showScreen("PaymentScreen")` de la línea 87, o
sea con `SplitBillScreen` todavía activa.

---

## 2. Las cuatro reglas del módulo

Si vas a proteger una operación nueva, estas tres cosas ya nos han costado un
fallo cada una.

### Regla 1 · Mirar si algo muta antes de llegar al gate

**Un control que deniega tiene que dejar la línea exactamente como estaba.** No
a medias. Seis casos hasta hoy: cuatro de mutación por delante del control, uno
de pregunta a medio terminar, y uno —el último, y el peor— en el que la mutación
por delante no saltaba ningún control pero **falseaba el registro**.

**Caso A · El Backspace y la cantidad.** Borrar son dos pulsaciones: la primera
deja la línea a cero y solo la segunda llama a `removeOrderline`. Vigilando solo
el borrado, la primera pasaba de largo y la línea se quedaba en
`0.00 Units x 1,54` — sin valor en el ticket, que para el cliente es lo mismo
que si la hubieran borrado.
→ El gancho tuvo que bajar también a `set_quantity`.

**Caso B · El precio y `price_type`.** La rama de precio de `_setValue` hace:

```js
229    selectedLine.price_type = "manual";
230    selectedLine.set_unit_price(val);
```

Un control en `set_unit_price` llega **tarde**: la línea ya se ha quedado
desenganchada de su tarifa en un intento que además se deniega.
→ El gancho tuvo que subir a `_setValue`.

**Caso C · Las hijas de un combo.** `_setValue` baja la cantidad al padre y
después a cada hija en un bucle que **no mira si la del padre salió bien** — el
`if (!result)` llega en la línea 222, *después* del bucle:

```js
213    const result = selectedLine.set_quantity(val, ...);
217    if (selectedLine.comboLines) {
218        for (const line of selectedLine.comboLines) {
219            line.set_quantity(val, true);      // <-- se ejecuta igual
220        }
221    }
222    if (!result) { this.numberBuffer.reset(); }
```

Con las hijas exentas, un intento denegado dejaba el padre en su cantidad y las
hijas en la nueva: un combo descuadrado por culpa de un permiso denegado.
→ La hija tuvo que delegar en el padre (`plaLineaObjetivo`).

**Caso D · El descuento y sus tres puertas.** Aquí la Regla 1 dio negativo —el
descuento **no** muta nada antes, `set_discount` asigna dentro del método— pero
el ejercicio destapó lo otro: había tres caminos y el control solo vigilaba uno.
La pregunta «¿muta algo antes?» va siempre acompañada de «¿por dónde más se
llega?».

**El procedimiento:**

1. Localiza el método que **de verdad** cambia el dato.
2. Lee **completo** el que lo llama, no solo la línea del `grep`. Busca
   asignaciones antes de la llamada, y bucles después que ignoren el resultado.
3. Si hay mutación por delante o efectos por detrás que no miren tu retorno, el
   gancho va en el llamante.
4. Prueba el caso **denegado** y comprueba el estado completo: cantidad, precio,
   `price_type`, descuento, y las hermanas si es un combo.

**Caso E · La ventana de motivo, y la regla leída al revés.** Los casos de
arriba son «algo mutó antes de que yo mirase». El motivo al borrar es el mismo
problema visto del otro lado: **terminar de preguntar antes de tocar nada**.

Con el motivo activado, autorizar son dos ventanas: el PIN y el motivo. Si el
camarero cancela en la segunda, lo correcto es que no quede rastro — ni un
pedido a medio cambiar, ni una autorización concedida que caduque sola dentro de
60 segundos y que mientras tanto sirva para borrar cualquier cosa.

Sale gratis porque el orden ya era el bueno:

```js
const autorizador = await plaPedirAutorizacion(...);   // 1. el PIN
if (!autorizador) { return; }

let motivo = false;
if (this.pos.config.pla_pin_motivo) {
    motivo = await plaPedirMotivo(...);                // 2. el motivo
    if (motivo === null) { return; }                  //    cancelado: fuera
}

order.plaConcederAutorizacion(autorizador, motivo);    // 3. la PRIMERA mutación
```

`plaConcederAutorizacion` es lo único que escribe algo, y está detrás de las dos
preguntas. Por eso cancelar el motivo no consume nada: no había nada que
consumir.

La misma función devuelve tres cosas distintas a propósito — el motivo elegido,
`null` si se canceló y `false` si no había que preguntar. Con dos valores en
lugar de tres, «he cancelado» y «no hay motivos que ofrecer» se confunden, y uno
de los dos acaba comportándose mal.

**Caso F · El importe cero, o la regla aplicada al dato en vez de al control.**
Los cinco casos anteriores tienen la misma forma: algo muta antes del gate y el
control llega tarde. Este es el mismo mecanismo pero con otra víctima. **El
control funcionaba perfectamente. Lo que salía mal era el número.**

Borrar con el numpad son dos pulsaciones. La primera deja la cantidad en cero
—autorizada, porque para eso está el gate de `set_quantity`— y la segunda quita
la línea. `removeOrderline` fotografía la línea antes de borrarla, que parecía
el momento correcto:

```js
const antes = this.plaFotoDeLineas();
const resultado = super.removeOrderline(...arguments);
this.plaApuntarDesaparecidas(antes, autorizacion);
```

Pero «antes de borrar» no es «antes de tocar». Cuando se llega ahí, la línea ya
vale cero, y el borrado se registraba con **`importe = 0`**.

Por qué es el peor de los seis, y no el más leve:

- **Nadie lo ve.** No hay error, no hay aviso, no falta ninguna fila. El
  informe sale entero, con su producto, su responsable y su motivo. Solo el
  número está mal.
- **Miente hacia abajo.** El informe suma **menos** de lo que de verdad se
  borró. Un informe que exagera hace que alguien vaya a mirar; uno que minimiza
  **tranquiliza**, que es exactamente lo contrario de para lo que existe. Un
  local podía estar perdiendo cien euros al día y ver un informe que dice
  cero.
- **Se lo come el camino normal.** No era un caso raro: era la secuencia que
  usa todo el mundo, ⌫ ⌫. De diez secuencias de borrado medidas, **cuatro
  registraban cero**, y las cuatro son las que pasan por bajar la cantidad. Las
  que borran de un golpe registraban bien, que es lo que despistaba.

El arreglo es la Regla 1 aplicada al dato: capturar el valor **antes de la
primera mutación**, no antes del borrado. La primera bajada autorizada de una
línea protegida guarda lo que valía (`plaRecordarValorPrevio`), y la foto del
borrado usa ese valor si existe. Si la cantidad vuelve a subir se olvida: la
línea ha vuelto a la vida y lo que valía antes ya no describe nada.

**La lectura que queda para la próxima vez:** la Regla 1 no va solo de
controles. Una mutación por delante no solo salta un gate — también falsea lo
que el gate iba a registrar. Al proteger una operación hay que preguntarse dos
cosas, no una: *¿llego a tiempo de impedirlo?* y *¿llego a tiempo de contar lo
que había?*

Los otros dos registros se revisaron con la misma pregunta y **estaban bien**:
el de cambios toma `plaFotoDeImporte` antes de aplicar el precio o el descuento,
y el de invitaciones calcula el importe a precio de carta antes del 100 %.
Verificado midiendo, no leyendo.

### Regla 2 · El modelo tiene primitivos, no acciones

Antes de vigilar un método del modelo, haz un `grep` de sus llamantes en
`point_of_sale`, `pos_restaurant`, `pos_loyalty`, `pos_discount` y `pos_sale`.
Si lo llama la fontanería interna, no es tu punto de control. Ver §1.

### Regla 3 · Respeta el contrato de retorno

`removeOrderline` devuelve `false` al denegar porque es lo que la API dice:
*«@returns {boolean} true if the line was removed, false otherwise»*
(`models.js:2185`). Comprobado que ninguno de los cuatro llamantes del core
encadena sobre él: `product_screen.js:211`, `split_bill_screen.js:141` y `:194`
lo descartan, y `pos_loyalty/loyalty.js:1720` solo lo propaga.

---

### Regla 4 · Decidir falla cerrado; registrar y cobrar, abiertos

La pregunta no es si el módulo puede fallar, sino qué tiene que pasar cuando lo
haga. Un módulo que a veces bloquea y a veces deja pasar según dónde cayó el
`catch` no tiene política, tiene inercia.

**La frontera es el `super`.** Lo que se ejecuta antes de dejar hacer algo es
una decisión; lo que se ejecuta después es contabilidad.

| Qué falla | Qué pasa | Por qué |
|---|---|---|
| **Decidir** si la operación está permitida | Se **deniega** | Si el código que decide revienta, lo único que se sabe es que no se ha podido concluir que estuviera permitida. Un control que se abre al fallar se abre haciéndolo fallar |
| **Registrar** lo que ha pasado | Se **sigue** | La operación ya ocurrió: estamos después del `super`. Reventar ahí no la deshace, solo deja la pantalla a medias. Se pierde el apunte y se grita por consola |
| **Cobrar o sincronizar** | Se **sigue sin el módulo** | `export_as_JSON`, `init_from_JSON` y el volcado del servidor están en el camino del dinero. Ningún registro de auditoría vale una caja bloqueada |

Denegar es barato precisamente por la Regla 1: denegar deja la línea como
estaba, el camarero ve el aviso de siempre, y si el módulo está roto de verdad
se desmarca el interruptor y el TPV vuelve a comportarse como si no estuviera
instalado. **No se pierde una venta: se pierde una comodidad.**

De aquí sale, sin excepciones, el caso raro de `set_quantity("remove")`:

- En un Odoo **sin este módulo** esa llamada revienta. El `set_quantity` de
  Odoo 17 parsea con `oParseFloat` en su línea 636 sin comprobar nada, y
  `"remove"` no es un centinela suyo — solo lo entiende `_setValue`, que lo
  desvía a `removeOrderline` antes de llegar ahí.
- Con el módulo, **sobre una línea protegida**, el valor no se puede
  interpretar, no se puede concluir que la operación esté permitida, y por
  tanto se deniega: `false`, limpio, sin excepción.
- Sobre una línea **no** protegida no cambia nada: revienta igual que antes.

Es una divergencia real respecto al core, y va documentada como tal en el
README. No es una excepción a la política: es la política aplicada.

La implementación son tres funciones en `overrides/diagnostico.js` —
`plaDecidir`, `plaApuntarSeguro` y `plaNuncaEstorbar`— y el nombre de cada una
dice de qué lado de la frontera está.

## 3. El alcance de una autorización

| Operación | ¿Consume la autorización? |
|---|---|
| Bajar cantidad | No, solo la comprueba |
| Cambiar precio o descuento | No, solo la comprueba |
| Borrar | **Sí** |

Y todas quedan **atadas a la línea** sobre la que se usan por primera vez
(`plaAutorizacionParaLinea`).

**Por qué no se consume al bajar cantidad.** Borrar con Backspace son dos
pulsaciones; si la primera la consumiera, la segunda se quedaría sin nada y el
borrado no ocurriría jamás. Lo mismo al teclear un precio dígito a dígito.

**Por qué se ata a la línea.** «No se consume» a secas sería demasiado: durante
la ventana, una sola autorización serviría para rebajar media comanda. Atada, el
primer uso la fija y ya no sirve para otra línea. Es además lo que el
responsable cree que autoriza cuando le enseñan la pantalla.

En un combo el objetivo es siempre el padre, así que una autorización cubre el
combo entero.

---

## 3bis. Por qué todo descuento, sin umbral

Con el control activado, **cualquier** descuento sobre una línea ya enviada a
cocina exige autorización. No hay «a partir del X %», y es deliberado:

un umbral del 20 % convierte todos los descuentos en 19 %, o sea que enseña el
atajo; y el riesgo es el dinero, no el porcentaje (un 10 % en una mesa de 120 €
son más euros que un 100 % en un café). El mecanismo para «esto es normal y no
debe molestar» ya existe y es **el momento**: antes de cocina no se controla
nada. [El razonamiento completo](ARQUITECTURA.md).

Si en un sitio se negocian descuentos a diario **después** de servir, la
respuesta no es un umbral: es dejar este control desactivado y quedarse con el
de borrado.

---

## 4. Por qué invitar es un descuento del 100 %

| Vía | Por qué no |
|---|---|
| Precio unitario a 0 | **Destruye el dato.** Sin precio de carta, sumar invitaciones da 0,00 € siempre |
| Línea negativa aparte | Cambia la estructura del ticket, ensucia la comanda de cocina y complica devoluciones |
| Producto «invitación» | Pierde *qué* se invitó, que es lo que se quiere agrupar |
| **Descuento del 100 %** ✅ | La línea conserva su precio unitario, el total sale bien solo, los impuestos calculan sobre base cero, y Odoo ya sabe pintar descuentos en ticket y factura |

Lo que el descuento no aporta es el *porqué*: un 100 % a mano y una invitación
se ven igual. Por eso la marca viaja aparte —en la línea del TPV
(`pla_invitacion`, que sobrevive a `export_as_JSON`) y en su propia tabla del
servidor— con motivo y responsable. **El descuento es el cómo se cobra; la tabla
es el qué pasó.**

---

## 5. Cómo llega el registro al servidor

El TPV trabaja offline: la línea borrada no ha existido nunca para el servidor.
Los apuntes se acumulan en el pedido (`pla_borrados`, `pla_cambios`,
`pla_invitaciones`) y viajan dentro de él al sincronizar.

En el servidor los recibe `pos.order._process_order()`, **no** `_order_fields`.
El motivo: en un restaurante el mismo pedido se sincroniza varias veces —al
mandarlo a cocina viaja como borrador y al cobrar vuelve— y `_process_order`
crea la primera vez pero **escribe** las siguientes (`point_of_sale`, línea
151). Devolver comandos `(0, 0, vals)` desde `_order_fields` los añadiría otra
vez en cada escritura.

Cada apunte lleva un `pla_uid` que genera el TPV y el servidor descarta los
repetidos. **El identificador lleva marca de tiempo y cola aleatoria, no un
contador**: la primera versión usaba un contador de módulo, que al recargar la
página volvía a cero mientras los apuntes ya guardados se recuperaban del
pedido. El siguiente reutilizaba un identificador existente y el servidor lo
tiraba por duplicado. Se veía así: borrar un combo de dos líneas después de
recargar dejaba una sola en el informe.

Se escribe el one2many **desde el pedido** (`Command.create`), no con
`log.create()`: por el otro lado el ORM no recalcula los contadores almacenados
y se caen las pestañas y los filtros.

Añadir un control nuevo es añadir una línea a `_PLA_VOLCADOS` en `pos_order.py`.

---

## 6. Punto de extensión: permisos por rol

Está preparado, no implementado. Lo que hay hoy es la costura por la que entra
un módulo externo sin tener que tocar ni uno solo de los gates.

### Las dos piezas

**1. Cada control tiene una clave estable** (`overrides/pla_operaciones.js`):

```js
export const PLA_OPERACIONES = {
    BORRAR: "borrar",
    CANTIDAD: "cantidad",
    PRECIO: "precio",
    DESCUENTO: "descuento",
    INVITAR: "invitar",
};
```

**Esos valores no se renombran.** Viajan a la configuración del módulo externo:
cambiar uno rompe a quien haya guardado permisos con el valor viejo. Añadir uno
nuevo es gratis.

**2. La decisión está en un único método** (`Order.plaPermitirOperacion`). Todos
los gates preguntan ahí y ninguno mira la autorización por su cuenta:

```js
plaPermitirOperacion(operacion, linea) {
    if (operacion === PLA_OPERACIONES.INVITAR) {
        return null;      // invitar tiene su propio flujo de PIN
    }
    return this.plaAutorizacionParaLinea(this.plaLineaObjetivo(linea));
}
```

Devuelve **el permiso que habilita la operación**, o `null`. El objeto que
devuelve se usa para el registro, así que necesita `empleadoId`,
`empleadoNombre` y `motivo`.

### Lo que NO decide

`plaPermitirOperacion` responde a *«¿quien lo pide puede?»*. **No** responde a
*«¿aplica este control aquí?»* — eso lo siguen decidiendo `plaProtegeLinea`,
`plaProtegeCantidad` y `plaProtegeCambio`, que miran el interruptor del TPV y si
la línea ya salió a cocina.

Conviene que sigan separadas. Un módulo de permisos por rol cambia quién puede,
no cuándo aplica.

### El parche que haría el módulo futuro

```js
/** @odoo-module */
import { patch } from "@web/core/utils/patch";
import { Order } from "@point_of_sale/app/store/models";

patch(Order.prototype, {
    plaPermitirOperacion(operacion, linea) {
        const empleado = this.pos.get_cashier();

        // ¿Este empleado tiene este permiso por su perfil?
        if (empleado && (empleado.pla_permisos || []).includes(operacion)) {
            return {
                empleadoId: empleado.id,
                empleadoNombre: empleado.name,
                motivo: "",
                porRol: true,        // marca propia, para distinguirlo en el log
            };
        }

        // Si no, la regla de siempre: ¿hay autorización vigente?
        return super.plaPermitirOperacion(...arguments);
    },
});
```

Y `pla_permisos` llegaría al TPV extendiendo
`pos_session._get_pos_ui_hr_employee()`, igual que `pos_hr` añade ahí el `role`.

### Por qué no se lleva por delante una autorización viva

`plaGastarAutorizacion(permiso)` solo limpia si el permiso **es** la autorización
del pedido:

```js
plaGastarAutorizacion(permiso) {
    if (!permiso || permiso === this.plaAutorizacion) {
        this.plaAutorizacion = null;
    }
}
```

Sin esa comprobación, un borrado permitido por rol se llevaría por delante una
autorización que el responsable acababa de conceder para otra cosa.

### Comprobado

Parcheando **solo** `plaPermitirOperacion` desde fuera, con un rol que tiene
`descuento` pero no `borrar`: el descuento pasa sin autorización y queda
registrado con el empleado como autorizador y el motivo del rol; el borrado
sigue bloqueado. Ningún gate tocado.

---

## 7. Cosas que parecen bugs y no lo son

- **El camino de `handleDecreaseUnsavedLine` está protegido pero no se puede
  alcanzar** en un Odoo 17 community: solo se llega desde
  `updateQuantityNumber` → `_showDecreaseQuantityPopup` →
  `handleOrderLineQuantityChange`, y esa última está detrás de
  `pos.disallowLineQuantityChange()`, que devuelve `false` y no la redefine
  ningún módulo instalado (`pos_store.js:1856`). Está escrito para el día que
  entre un módulo que la active, históricamente `pos_blackbox_be`.
- **`plaEnPantallaDeProducto` mira el registro y no una clase importada** para no
  arrastrar `pos_restaurant` como dependencia: el módulo tiene que instalar
  igual en un TPV de tienda.
- **Las líneas de recompensa (`is_reward_line`) están exentas.** Las gobierna
  `pos_loyalty`, que las pone y las quita al recalcular el programa. Su
  recálculo interno ni siquiera pasa por aquí: usa `orderlines.remove()`
  directamente (`loyalty.js:353`, `458`, `1099`).
