# TPV · Control de borrados, precios e invitaciones

Tres controles sobre lo que se le puede hacer a una línea del ticket **después**
de mandarla a cocina. En los tres autoriza un responsable con su PIN y queda
registro en el backend.

`pos_line_authorization` · Odoo 17 · versión 17.0.8.0.2 ·
[CHANGELOG](CHANGELOG.md) · [por qué está hecho así](ARQUITECTURA.md)

---

**Vas a tardar unos cinco minutos.** Si buscas algo concreto:

| Si quieres… | Ve a |
|---|---|
| **decidir si te sirve** | [Qué hace](#qué-hace) y [Qué NO hace](#qué-no-hace) — con eso basta |
| **instalarlo** | [Instalación](#instalación) y [Configuración](#configuración) |
| **saber qué se te escapa** | [Conviviendo con otros módulos](#conviviendo-con-otros-módulos-del-tpv) |
| **arreglar algo que falla** | [`SOPORTE.md`](SOPORTE.md) |
| **entender por qué está hecho así** | [`ARQUITECTURA.md`](ARQUITECTURA.md) |

---

> **Esta es la versión para Odoo 17.** Odoo 17 deja de recibir soporte de Odoo
> cuando salga la versión 20, prevista para septiembre de 2026. Habrá versión
> para **Odoo 19**, y será una compra aparte: esta no la incluye.
>
> **Soporte por [incidencias de GitHub](https://github.com/sebastianeliasb/pos-line-authorization/issues)**,
> atendidas según disponibilidad. Es un desarrollo personal, no el producto de
> una empresa: no hay compromiso de plazo, ni instalación ni configuración
> incluidas.

---

## ⚠ Lo primero: esto no es una medida de seguridad

**Es un freno contra descuidos y un registro de lo que pasó.** Nada más.

El control vive entero en el navegador, y el navegador no guarda secretos: el
PIN llega al TPV cifrado con SHA-1 sin sal (es lo que hace `pos_hr` de serie),
el rol del empleado viaja a su lado, y el registro también sale del navegador.
Cualquiera con la consola abierta se lo salta en un minuto.

Sirve para que nadie borre por descuido, para que quitar algo del ticket exija
un gesto deliberado de un responsable, y para tener una traza razonable con la
que hablar con el personal y cuadrar caja. **No** sirve para impedírselo a un
empleado que quiera hacerlo y sepa lo que es la tecla F12.

Quien se lo venda a un cliente tiene que decirle esto.

---

## Qué hace

| Control | Qué vigila | Qué registra |
|---|---|---|
| **Borrar líneas** | Borrar una línea, y bajarle la cantidad | Qué desapareció y cuánto valía |
| **Precio y descuento** | Precio unitario y descuento de línea, **por cualquier vía** (numpad y código de barras) | De cuánto a cuánto, y el impacto en euros |
| **Invitar** | *No vigila: es una herramienta.* Marca la línea como invitada | Qué se invitó, por qué motivo y cuánto costaba |

Los tres son **independientes** y vienen **desactivados de fábrica**. Instalar
el módulo no cambia el comportamiento de ningún TPV hasta que alguien marca una
casilla.

### Cuándo actúan

**Mientras se monta la comanda no molestan.** El camarero se equivoca de botón,
lo quita y sigue: pedir un PIN ahí sería un engorro constante y no protegería
nada, porque la cocina no se ha enterado todavía.

El control empieza en cuanto la línea **ha salido a cocina**, es decir tras
pulsar **«Order»**. En un TPV sin cocina (una tienda) no existe ese momento, así
que se aplican a todas las líneas.

### Cómo se autoriza

El responsable pulsa **«Autorizar borrado»**, elige su nombre y teclea su PIN.
Eso habilita **una operación sobre una línea**, durante 60 segundos por defecto.
Queda atada a esa línea: no sirve para rebajar media comanda dentro de la
ventana.

### Invitar

Se selecciona la línea, se pulsa **Invitar**, se elige el motivo y se autoriza.
La línea queda marcada en el ticket y en el recibo, y a cero.

Por debajo se aplica un **descuento del 100 %**, no un precio a cero: así la
línea conserva su precio de carta y se puede sumar cuánto se ha invitado
([el porqué completo](ARQUITECTURA.md)).

Los motivos se configuran en **Punto de Venta → Control de TPV → Motivos**.
Vienen cuatro: queja del cliente, error de cocina, cortesía y personal.

### El motivo al borrar

Con **«Preguntar el motivo al autorizar»** marcado, tras el PIN sale una segunda
ventana con motivos de catálogo —vienen cinco pensados para hostelería—, y con
ellos se agrupa el informe. El mismo interruptor cubre precio y descuento.

Se pregunta **después** del PIN: si la autorización falla, no tiene sentido
haber preguntado el porqué. Y **cancelar ahí no cuesta nada**: el pedido queda
como estaba y la autorización no se concede.

---

## Qué NO hace

- **No cubre el descuento del 100 % puesto a mano ni el precio a 0** como forma
  de vaciar una línea sin borrarla, si el control de precios está desactivado.
  Con él activado, sí.
- **No cubre el cambio de tarifa** del pedido, que recalcula precios de golpe.
- **Un pedido cancelado entero sin cobrar no deja registro.** El TPV solo
  sincroniza al cobrar; si el pedido se descarta, no llega nada al servidor. Hay
  bloqueo, pero no hay traza.
- **La autorización no sobrevive a una recarga de página.** Es deliberado: vive
  segundos. Tras un F5 hay que volver a autorizar.
- **No registra las rebajas de cantidad**, solo las autoriza. El registro se
  escribe cuando la línea desaparece, no cuando adelgaza.
- **Es un parche sobre el frontend del TPV**, la parte de Odoo que más cambia
  entre versiones. Una migración a Odoo 18 significa reescribirlo.

---

## Instalación

```powershell
.\odoo.ps1 install pos_line_authorization
```

### Después de instalar o actualizar: `Ctrl+Shift+R`

**En cada TPV abierto, siempre.** Sin eso los botones no aparecen y **no hay
ningún error que lo explique**. Si aun así no salen, el orden a seguir está en
[`SOPORTE.md`](SOPORTE.md).

Requisitos en el TPV: **«Multiempleado por sesión»** activado (`pos_hr`) y PIN
en la ficha de los empleados que vayan a autorizar.

---

## Configuración

**Punto de Venta → Control de TPV → Configuración por TPV.**

| Opción | Cuándo activarla |
|---|---|
| **1 · Autorización para borrar líneas** | **La primera y muchas veces la única.** Es donde está el problema real: lo que desaparece del ticket |
| **2 · Autorización para precio y descuento** | Si aparecen descuentos que nadie sabe explicar. En un sitio donde se negocian precios a diario, molestará mucho |
| **3 · Permitir invitar** | Siempre que se quiera **medir** lo que se regala. No es un control: le hace la vida más fácil al camarero |
| Motivo obligatorio al invitar | Déjala marcada, o el informe de invitaciones no sirve |
| Validez de la autorización | 60 s por defecto. Bájala si el TPV está en barra; súbela si el responsable cruza el local |
| **Preguntar el motivo al autorizar** | Cuando el informe se vaya a leer de verdad. Son **dos ventanas por borrado**: en un local con mucho volumen puede ser demasiado. Se puede activar más tarde, con el borrado ya rodado |
| Empleados que pueden autorizar | **Déjalo lleno.** Vacío vale cualquier empleado con PIN, y entonces no distingue responsable de camarero |

> Un autorizador tiene que ser además un empleado que el TPV **cargue** (acceso
> básico o de responsable). Si no, el TPV no recibe su PIN y no puede
> comprobarlo: no aparecerá en la lista.

### El riesgo de pedir PIN de más

Es el fallo más probable de este módulo, y no es técnico.

Si en un servicio normal el responsable teclea su PIN cada pocos minutos,
**acabará dándoselo al camarero**. Ese día el control deja de existir, y lo peor
es que nadie se entera: el informe sigue saliendo, con el nombre del responsable
en todas las filas, y parece que todo funciona.

1. Activa **solo el borrado**.
2. Deja pasar una semana de servicios normales.
3. Mira el informe: si hacen falta más de un puñado de autorizaciones al día, el
   problema no es el control, es lo que pasa en sala.
4. Amplía a precios **solo si** el problema que querías resolver sigue ahí.

---

## Dónde se consulta

**Punto de Venta → Control de TPV:**

- **Líneas borradas** — entra en tabla dinámica **por motivo**, con el
  responsable como segundo nivel y los meses en columnas. Los borrados
  anteriores a la 17.0.5.0.0 salen bajo «Ninguno»: entonces no se preguntaba.
- **Cambios de precio** — con el valor de antes y el de después.
- **Invitaciones** — entra en tabla dinámica por motivo y mes, midiendo el
  importe invitado. Es el informe de fin de mes.

Y desde el propio pedido, que suele ser el camino real: **Pedidos**, abrir el
pedido, pestañas **Líneas borradas**, **Cambios de precio** e **Invitaciones**.
En la lista de pedidos hay filtros «Con líneas borradas», «Con cambios de
precio» y «Con invitaciones».

---

## Cuando alguien dice «no funciona»

Guía de diagnóstico completa en [`SOPORTE.md`](SOPORTE.md). Los cuatro primeros
pasos explican casi todos los casos, y el primero es siempre el mismo:
**`Ctrl+Shift+R` en el TPV**.

## Conviviendo con otros módulos del TPV

Medido con `pos_discount`, `pos_loyalty`, `pos_sale` y `pos_hr` instalados a la
vez (Odoo 17.0-20260817).

### La tabla completa: qué baja un ticket y qué se controla

Bajar un ticket sin tocar el precio ni el descuento de una línea lo hacen
**cinco mecanismos** en los módulos estándar. Esta es la respuesta a «¿qué se me
escapa?»:

| Mecanismo | ¿Controlado? | Por qué |
|---|---|---|
| **`pos_discount` · botón «Descuento»** | **Sí**, desde la 17.0.8.0.0 | Es discrecional: un botón, y el camarero elige el momento. Lo cubre el módulo puente `pos_line_authorization_discount` |
| `pos_loyalty` · recompensas y promociones | **No, a propósito** | El camarero no inventa la recompensa: aplica un programa configurado en el backend, y `pos_loyalty` las recalcula solo. Controlarlas sería vigilar al que configuró el programa, no al que atiende la mesa |
| `pos_loyalty` · monedero y tarjeta regalo | **No, a propósito** | Son **pagos**, no descuentos. Bloquearlos impediría cobrar |
| Reembolsos (núcleo de Odoo) | **No, a propósito** | Otro flujo, sobre un pedido **ya cobrado**. Tiene su propio rastro en Odoo |
| `pos_sale` · importar pedido de venta | **No, a propósito** | Crea líneas **nuevas**, que aún no han salido a cocina: el control no aplica por diseño |

De los cinco, **uno era un agujero y está cubierto**; los otros cuatro quedan
fuera porque controlarlos sería equivocarse de objetivo, no por no haber
llegado.

### `pos_discount`: cubierto por el módulo puente

El botón «Descuento» de `pos_discount` no descuenta las líneas: añade una línea
nueva de precio negativo. Los cinco controles del módulo principal, que vigilan
lo que se le hace a una línea existente, no la veían: el ticket bajaba sin
autorización y sin registro. Medido antes de arreglarlo: un pedido ya enviado a
cocina pasó de **5,50 a 3,00** sin pedir nada.

**`pos_line_authorization_discount`** lo cierra. Se instala **solo** cuando
están `pos_line_authorization` y `pos_discount`, y no cambia nada por su cuenta:
usa el interruptor que ya existe, «Exigir autorización para cambiar precio o
descuento». Con ese interruptor apagado —como viene de fábrica— el botón se
comporta exactamente como antes.

Con él puesto, el descuento global pide la misma autorización que el resto y
queda registrado en **Cambios de precio** como «Descuento sobre el pedido», con
su importe, su motivo y su responsable.

### `pos_loyalty`: convive bien, y no por casualidad

`pos_loyalty` parchea `removeOrderline` y `_setValue` y en ambos hay una rama
que **no llama a `super`**. Podría ser el fallo silencioso del que avisa la
sección anterior, pero no lo es: las dos ramas son exclusivamente para **líneas
de recompensa**, que este módulo ya exime por diseño (`plaLineaExenta`). Lo que
se salta el control es justo lo que habíamos decidido no controlar.

### `pos_sale` y `pos_restaurant`: sin solape

Ninguno de los dos parchea los métodos vigilados; solo los llaman. Las llamadas
de `pos_sale` al importar un pedido de venta crean líneas nuevas, que no están
protegidas todavía; las de `pos_restaurant` ocurren en la pantalla de dividir
cuenta, que el módulo exime.

---

## Verificación hecha

Todo contra un TPV real (Odoo 17.0-20260817), y **midiendo, no leyendo**: cada
secuencia de pulsaciones por separado, porque los cuatro fallos que ha tenido
este módulo eran invisibles en el código y aparecieron en cuanto se midió una
por una.

- Los tres controles antes y después de cocina, con y sin autorización, PIN
  correcto e incorrecto, caducidad, combos, propinas y división de cuenta.
- Un intento denegado **no deja rastro**: la línea queda exacta.
- **La matriz de importes**: cada camino de borrado, precio, descuento e
  invitación, con cantidades distintas de 1, descuentos previos y combos.
- Una **verificación cruzada** que comprueba que lo que los tres registros
  dicen que se quitó cuadra al céntimo con lo que de verdad bajó el pedido.
- Todo lo anterior, otra vez, con `pos_discount`, `pos_loyalty`, `pos_sale` y
  `pos_hr` instalados a la vez.

**No probado:** pulsar «Order» con una impresora de comandas real, y el recibo
en papel con líneas invitadas.

## Autoría y licencia

**© 2026 Sebastián Brupbacher Elías.** Desarrollo personal, hecho con medios
propios. Publicado bajo **LGPL-3** (`LICENSE` y `LICENSE.GPL-3`,
<https://www.gnu.org/licenses/lgpl-3.0>).

Se puede usar, modificar y redistribuir, incluso comercialmente. Si se modifica
**este** módulo hay que publicar los cambios con la misma licencia; encima se
puede construir otro con la licencia que se quiera.

**Sin garantía de ningún tipo.** Antes de ponerlo donde hay dinero real, léase
el aviso del principio.
