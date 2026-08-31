# Changelog

Formato: una entrada por versión, lo que cambia para quien lo usa primero y el
detalle técnico después. Las versiones son `17.0.<mayor>.<menor>.<parche>`.

> Las entradas anteriores a la **17.0.6.0.0** hablan de `cs_pos_borrado_autorizado`
> y del prefijo `cs_`, que es como se llamaba el módulo entonces. Se dejan tal
> cual: describen lo que se publicó bajo esos nombres, y quien venga de una
> instalación antigua los necesita para entender el script de migración.

---

## 17.0.8.0.2 — 2026-08-31

### Cambiado · Precio, alcance del soporte y estructura de ramas

Nada del funcionamiento. Es la versión que se sube a la tienda.

- **Precio: 15 EUR.** El grueso de los módulos de aprobación en POS de la
  tienda está entre 9 y 30; este queda en la mitad baja **a propósito**, porque
  Odoo 17 se queda sin soporte cuando salga la 20.
- Esa caducidad se dice **arriba del todo** —en la página de la tienda y en los
  dos README—, no se esconde en el precio. Y con ella, que la versión para
  Odoo 19 será una compra aparte.
- **Soporte por incidencias de GitHub**, atendidas según disponibilidad. Se
  dice explícitamente que no hay compromiso de plazo, ni instalación ni
  configuración incluidas: no se promete lo que no se va a dar. Y por qué se
  eligió LGPL-3 y no una licencia cerrada — si esto deja de mantenerse, quien
  lo compró se queda con el código.

### Cambiado · Una rama por serie de Odoo

La rama pasa de `main` a **`17.0`**, y `main` desaparece. **La tienda de Odoo
identifica la versión por el nombre de la rama** y rechaza el repositorio si no
coincide con la serie.

Documentado en el README y en CONTRIBUTING, junto con qué se retropropaga a las
series vivas: los datos mal registrados y los controles que no bloquean, sí;
la funcionalidad nueva, no.

Las etiquetas `v17.0.8.0.0` y `v17.0.8.0.1` y sus releases siguen accesibles: el
histórico entero cuelga de `17.0`.

---

## 17.0.8.0.1 — 2026-08-31

### Añadido · Publicación

Metadatos y material para la tienda de Odoo. No cambia nada del
funcionamiento: es empaquetado.

- **Repositorio público:**
  <https://github.com/sebastianeliasb/pos-line-authorization>, LGPL-3.
- `name` del manifiesto en inglés y dentro de los 25 caracteres que pide la
  tienda —«POS Line Authorization»—, con `website`, `support`, `price` y
  `currency`. **El `summary` dice que la interfaz está en español**, para que
  nadie lo compre esperando otra cosa.
- `static/description/icon.png` y `static/description/index.html`, con la tabla
  de los cinco mecanismos **visible** en la propia página: es la respuesta a
  «¿qué se me escapa?» y no puede quedar escondida.

`images` se deja **fuera** del manifiesto hasta que exista la captura: un
manifiesto que apunta a una imagen que no está es un error de manifiesto, y un
error de manifiesto despublica todos los módulos del repositorio.

---

## 17.0.8.0.0 — 2026-08-31

### Añadido · El descuento sobre el pedido entero, cubierto

El botón **«Descuento»** de `pos_discount` era la única vía de bajar un ticket
que se saltaba los cinco controles. No descuenta las líneas: añade una línea
nueva de precio negativo, así que nada de lo que vigilaba el módulo la veía.
Medido antes de arreglarlo: un pedido ya enviado a cocina pasó de **5,50 a
3,00** sin pedir PIN y sin dejar registro.

Lo cierra un módulo nuevo, **`pos_line_authorization_discount`**:

- **Se instala solo** cuando están `pos_line_authorization` y `pos_discount`
  (`auto_install`). El módulo principal **no gana ninguna dependencia**: quien
  no tenga `pos_discount` ni se entera de que este puente existe.
- **No cambia nada por su cuenta.** Usa el interruptor que ya existía, «Exigir
  autorización para cambiar precio o descuento». Apagado —como viene de
  fábrica— el botón se comporta exactamente como antes.
- El descuento global queda registrado en **Cambios de precio** como
  **«Descuento sobre el pedido»**, con su importe, su motivo y su responsable.

El gancho va en `apply_discount`, **antes de su primera instrucción**, y no en
el botón. Dos razones, las dos aprendidas antes en este módulo:

- **Regla 1, sexta vez.** `apply_discount` empieza *borrando* los descuentos
  globales anteriores y solo después añade los nuevos. Enganchar a mitad
  dejaría el pedido sin el descuento viejo y sin el nuevo, en un intento que
  además se deniega.
- **El embudo, no el botón.** A `apply_discount` se llega desde el botón, pero
  el método es público. Enganchando ahí se cubren las dos vías, que es la
  lección del código de barras de descuento.

### Qué baja un ticket, y qué se controla

La respuesta completa a «¿qué se me escapa?». De **cinco mecanismos**, uno era
un agujero y está cubierto; los otros cuatro quedan fuera **a propósito**:

| Mecanismo | ¿Controlado? | Por qué |
|---|---|---|
| `pos_discount` · botón «Descuento» | **Sí** | Discrecional: un botón, y el camarero elige el momento |
| `pos_loyalty` · recompensas y promociones | No | Las define un programa del backend, no el camarero, y se recalculan solas |
| `pos_loyalty` · monedero y tarjeta regalo | No | Son **pagos**. Bloquearlos impediría cobrar |
| Reembolsos (núcleo) | No | Otro flujo, sobre un pedido **ya cobrado** |
| `pos_sale` · importar pedido de venta | No | Crea líneas **nuevas**, aún no enviadas a cocina |

### Cambiado · El validador del servidor lee los tipos del propio campo

`_pla_vals_cambio` comprobaba el tipo contra una lista escrita a mano. Ahora la
lee de la selección del campo, para que un módulo puente que añada el suyo con
`selection_add` quede aceptado sin tocar el validador. Escrita a mano, la lista
se habría quedado corta **en silencio** y el apunte se habría descartado sin
más.

Y si alguien desinstala el puente, sus filas **no se borran**: se reetiquetan
como descuento normal conservando el importe y una nota de lo que eran. Un
registro de auditoría no puede desaparecer porque se quite un módulo.

### Probado

- El botón real, con `module_pos_discount` activado: **sin autorización avisa y
  el total no se mueve**; con autorización se aplica y deja su fila.
- La **verificación cruzada** con un descuento global dentro, sobre un pedido
  con las seis operaciones: 19,30 sin tocar, 5,19 cobrados, **14,11 quitados y
  14,11 según los registros. Desviación 0,00.** Es la prueba de que el registro
  está bien colocado: si estuviera en otra tabla, la comprobación habría dejado
  de cuadrar.
- El módulo principal **instala solo, sin `pos_discount`**, y sin arrastrar el
  puente. Y al instalar después `pos_discount`, el puente aparece solo.

---

## 17.0.7.0.0 — 2026-08-31

### Corregido · El informe de cambios sumaba casi el doble

La corrección de la 17.0.6.0.1 arregló el informe de borrados, que sumaba de
menos. Al medir el de cambios con el mismo método —secuencia por secuencia, en
vez de un escenario suelto— apareció el problema simétrico: **sumaba de más**.

Teclear un valor son varias pulsaciones, y cada una se aplica. Escribir un
precio de `250` pasaba la línea por 2, por 25 y por 250, y dejaba **tres
registros** de una sola acción, dos de ellos con valores que nadie quiso poner.

Con el descuento era peor que ruido. `setDiscountFromUI` es asíncrono: mientras
la primera pulsación esperaba, entraba la segunda, y cuando la primera volvía a
leer «en cuánto quedó la línea» ya la había cambiado la otra. Al teclear `50`,
el primer registro decía **0 → 50** cuando esa pulsación había puesto un 5, y
los impactos sumaban −2,61 sobre un cambio real de −1,37: **casi el doble**.

Ahora se agrupan las pulsaciones que comparten línea, tipo y autorización —que
es exactamente «la misma acción»— en un solo registro, conservando el punto de
partida y reescribiendo el valor final. Medido: teclear `250` deja un registro
de 2,50 → 250, y la suma de impactos coincide con el cambio real en las nueve
secuencias probadas.

La agrupación se cierra a los 2 segundos, para no reescribir un registro que ya
pueda haber viajado al servidor: allí se descartan los `pla_uid` repetidos, así
que la corrección no llegaría.

### Añadido · Los registros mal calculados quedan marcados

Los apuntes guardados por versiones anteriores tienen cifras equivocadas y **no
se pueden reparar**: harían falta datos que no se guardaron. Marcarlos sí se
puede.

- Campo **«Importe fiable»** en borrados y en cambios, desmarcado por la
  migración en todo lo anterior a esta versión.
- Los informes **entran filtrando por los fiables**, con el filtro visible en la
  barra de búsqueda: se puede quitar, que es la diferencia entre ocultar datos y
  avisar de ellos.
- Las filas no fiables salen atenuadas en la lista, y hay un «Agrupar por
  fiabilidad».

Filtrar por importe = 0 no habría valido: hay ceros legítimos —una línea
invitada al 100 %, o el padre de un combo— que valen cero de verdad.

### Añadido · Política de fallo, explícita

Qué pasa cuando el código de este módulo revienta. Antes dependía de dónde
cayera cada `catch`; ahora es una regla, y está en `ARQUITECTURA.md` como
**Regla 4**:

> **Decidir falla cerrado. Registrar y cobrar, abiertos.**

La frontera es el `super`: lo de antes es una decisión, lo de después es
contabilidad. Si falla decidir, se deniega —denegar deja la línea intacta y
como mucho cuesta una llamada al responsable—. Si falla apuntar, se sigue: la
operación ya ocurrió y reventar no la deshace. Y todo lo que está en el camino
del cobro sigue adelante **sin el módulo** antes que bloquear una venta.

Implementada en `overrides/diagnostico.js` con tres funciones cuyo nombre dice
de qué lado están: `plaDecidir`, `plaApuntarSeguro` y `plaNuncaEstorbar`.

### Añadido · Diagnóstico

- Todo lo que escribe el módulo lleva el prefijo **`[pos_line_authorization]`**,
  en el navegador y en el servidor. Se filtra con eso.
- Tres niveles: **ERROR** y **AVISO** siempre visibles; **TRAZA** solo con el
  interruptor nuevo **«Traza de diagnóstico en la consola»**, apagado de
  fábrica. La traza deja una línea por decisión, incluidas las denegaciones que
  el aviso se come por repetidas.
- Los errores del servidor llevan **pedido, sesión, TPV y cajero** en la misma
  línea, para reconstruir qué pasó sin tener el TPV delante.
- **`SOPORTE.md`**: qué mirar cuando alguien dice «no funciona», por orden.

No se envían los errores del navegador al servidor. El TPV funciona sin
conexión, así que ese envío sería fiable justo cuando no hace falta e inútil
cuando más falta hace, y a cambio metería llamadas de red en el camino del
cobro. Está razonado en el README.

### Documentado · Limitación real con `pos_discount`

**El botón «Descuento» de `pos_discount` no pasa por este módulo.** No aplica un
descuento a la línea: añade una línea nueva de precio negativo, así que ninguno
de los controles lo ve.

Medido con los dos módulos instalados: sobre un pedido ya enviado a cocina, con
el control activado y sin autorización, el total pasó de 5,50 a 3,00 sin pedir
PIN y sin dejar registro. Si `pos_discount` está instalado, esa vía queda fuera:
lo razonable es desactivar su botón en los TPV donde se quiera el control.

`pos_loyalty`, en cambio, convive bien: parchea los mismos métodos y tiene ramas
que no llaman a `super`, pero solo para líneas de recompensa, que este módulo ya
exime por diseño.

### Cambiado · `set_quantity("remove")` sobre una línea protegida

Devuelve `false` y bloquea en vez de propagar la excepción de `oParseFloat`. **Es
una divergencia respecto al core**, que revienta ahí con o sin este módulo, y
queda documentada como tal. No es una excepción a la política de fallo: es la
política aplicada —no se puede interpretar el valor, luego no se puede concluir
que la operación esté permitida, luego se deniega—.

Sobre una línea **no** protegida no cambia nada: revienta igual que antes.

---

## 17.0.6.0.1 — 2026-08-31

### Corregido · El informe de borrados sumaba menos de lo que se borraba

**Si tienes la 17.0.6.0.0 o cualquier versión anterior, tus informes de borrados
están mal.** No incompletos: mal. Las filas están todas, con su producto, su
responsable y su motivo; lo que está mal es el importe, y está mal **hacia
abajo**.

Borrar una línea con el numpad son dos pulsaciones: la primera deja la cantidad
en cero y la segunda quita la línea. El registro fotografiaba la línea justo
antes de quitarla, cuando ya valía cero. Resultado: **`importe = 0`** en el
registro.

De las secuencias de borrado que existen, **cuatro registraban cero** — y son
las cuatro que pasan por bajar la cantidad, o sea las que usa todo el mundo:

| Secuencia | Antes | Ahora |
|---|---|---|
| ⌫ ⌫ (la de todos los días) | **0** | correcto |
| teclear `0`, luego ⌫ ⌫ | **0** | correcto |
| bajar la cantidad y luego ⌫ ⌫ | **0** | correcto |
| ⌫ ⌫ sobre una línea con descuento | **0** | correcto |
| ⌫ de un solo golpe (buffer ya vacío) | correcto | correcto |
| `handleDecreaseUnsavedLine` | correcto | correcto |

Por qué importa más de lo que parece: un informe que exagera hace que alguien
vaya a mirar; **uno que minimiza tranquiliza**. Un local podía estar perdiendo
cien euros al día en líneas borradas y ver un informe que sumaba cero, sin nada
que indicase que el número era falso.

El arreglo captura el valor de la línea **antes de la primera bajada de
cantidad**, no antes del borrado. Si la cantidad vuelve a subir, el valor
guardado se olvida y se fotografía de nuevo: una línea que ha vuelto a crecer se
registra por lo que vale al borrarse, no por lo que valía antes.

**Los registros ya guardados no se tocan.** Un borrado con importe 0 de una
versión anterior se queda como está: el importe real no se puede reconstruir
—la línea ya no existe— y adivinarlo sería inventar datos en un informe cuyo
sentido es que no se inventen. Al leer informes de antes de esta versión,
téngase en cuenta que **los importes de borrados están infravalorados**.

Los otros dos registros se revisaron con la misma pregunta y **estaban bien**:
el de cambios guarda el valor anterior antes de aplicar el precio o el
descuento, y el de invitaciones calcula el importe a precio de carta antes de
aplicar el 100 %. Comprobado midiendo los dos, no leyendo el código.

Queda documentado como **caso F de la Regla 1** en `ARQUITECTURA.md`, que es el
primero en el que la mutación por delante no saltaba ningún control sino que
falseaba el registro. Y como **sección D2** del set de regresión manual, con una
batería por cada camino de borrado, con cantidades distintas de 1 y con
descuentos aplicados.

### Corregido · `set_quantity("remove")` sobre una línea protegida

Devuelve `false` y bloquea, en vez de propagar la excepción de `oParseFloat`.
No es un camino que exista hoy —`"remove"` solo lo entiende `_setValue`, que lo
desvía a `removeOrderline`—, y **en un Odoo sin este módulo esa llamada revienta
igual**: el `set_quantity` de Odoo 17 parsea sin mirar. Lo que cambia es que en
una línea protegida ahora se bloquea limpiamente en vez de romper.

### Al actualizar: recarga dura en el TPV

**Después de actualizar, `Ctrl+Shift+R` en cada TPV abierto.** No es opcional y
que falte no da ningún error:

- El navegador conserva el paquete de JavaScript anterior.
- Los botones «Autorizar borrado» e «Invitar» **no aparecen**.
- Nada en el log, nada en pantalla, ninguna pista de por qué.

Si tras actualizar los botones no salen, el orden a comprobar es: `Ctrl+Shift+R`
primero, reiniciar Odoo después, y solo entonces mirar la configuración del TPV.

---

## 17.0.6.0.0 — 2026-08-31

### Cambiado · El módulo pasa a llamarse `pos_line_authorization`

**Si ya tienes el módulo instalado, esta versión no se actualiza sola.** Salta a
«Cómo actualizar» antes de tocar nada.

El módulo se llamaba `cs_pos_borrado_autorizado` y todo lo suyo llevaba el
prefijo `cs_`, de Cash Security. Es un desarrollo personal de Sebastián
Brupbacher Elías hecho con medios propios, así que la marca sobraba. Y ya que
había que tocarlo todo, el nombre técnico pasa a la convención de los módulos
comunitarios de Odoo: en inglés, empezando por `pos_`, describiendo lo que hace
y sin nombre de nadie.

`line_authorization` acota el alcance —se autorizan operaciones sobre líneas,
no sobre el pedido entero— y no presupone quién autoriza, que importa porque el
punto de extensión de permisos por rol sigue abierto.

| | Antes | Ahora |
|---|---|---|
| Módulo | `cs_pos_borrado_autorizado` | `pos_line_authorization` |
| Escenario de pruebas | `dev_pos_escenario` | `dev_pos_scenario` |
| Modelos | `cs.pos.borrado.log` … | `pos.line.authorization.borrado.log` … |
| Catálogo de motivos | `cs.pos.motivo` | `pos.line.authorization.motivo` |
| Campos de `pos.config` | `cs_pin_borrar_linea` … | `pla_pin_borrar_linea` … |
| Métodos y constantes JS | `csProtegeLinea`, `CS_OPERACIONES` | `plaProtegeLinea`, `PLA_OPERACIONES` |
| Identificadores XML | `cs_motivo_queja` | `pla_motivo_queja` |

**Los identificadores de negocio siguen en español** —borrado, cambio,
invitación, motivo—, como el resto del repositorio. Lo que se ha traducido es
el nombre del módulo, no el dominio.

**Nada cambia de comportamiento.** Mismos controles, mismos interruptores,
mismos informes, mismos valores de fábrica. Es un renombrado.

### Cómo actualizar una instalación existente

Odoo sabe migrar el contenido de un módulo, pero **no sabe que un módulo ha
cambiado de nombre**. Si te limitas a sustituir la carpeta y actualizar, Odoo ve
un `cs_pos_borrado_autorizado` instalado cuya carpeta ya no existe y un
`pos_line_authorization` que nunca ha visto: da el primero por desaparecido y
ofrece instalar el segundo desde cero. Acabas con las tablas viejas huérfanas,
sin menús ni informes, y un módulo nuevo vacío al lado.

Con Odoo parado, o al menos sin nadie usando el TPV:

```bash
# 1. Sustituir las carpetas en el addons path
#    cs_pos_borrado_autorizado -> pos_line_authorization
#    dev_pos_escenario         -> dev_pos_scenario   (si estaba)

# 2. Renombrar el módulo en la base. Esto es lo que Odoo no hace solo.
docker compose exec -T odoo odoo shell -c /etc/odoo/odoo.conf -d TU_BASE \
    --log-level=warn < tools/renombrar-modulo.py

# 3. Actualizar: aquí ya corre la migración normal
docker compose restart odoo
docker compose run --rm odoo odoo -c /etc/odoo/odoo.conf -d TU_BASE \
    -u pos_line_authorization --stop-after-init
docker compose restart odoo

# 4. En el TPV, recarga dura: Ctrl+Shift+R
```

El paso 4 no es un adorno, y vale para **cualquier** actualización de este
módulo, no solo para esta. El navegador sirve el paquete de JavaScript anterior;
hasta que no se recarga en duro, **los botones «Autorizar borrado» e «Invitar»
no aparecen, y no hay ningún error que lo explique**: ni en el log del servidor,
ni en la consola, ni en pantalla. Parece que el módulo no se ha instalado.

Hay que hacerlo **en cada TPV abierto**, no solo en el que uses para comprobar.

`tools/renombrar-modulo.py` es idempotente: pasarlo dos veces no hace daño.

**Los datos se conservan enteros.** Verificado sobre una base con borrados,
cambios, invitaciones y motivos ya registrados: tablas y columnas se renombran
en vez de copiarse, así que los ids no cambian y ninguna clave ajena se queda
apuntando al vacío. Los interruptores, los autorizadores y los motivos del
catálogo siguen donde estaban.

Un pedido que estuviera **a medias en el TPV** durante la actualización también
sobrevive: `init_from_JSON` acepta las claves de la versión anterior, para que
sus apuntes no se pierdan en silencio.

### Añadido · Autoría y licencia explícitas

- `author` del manifiesto: **Sebastián Brupbacher Elías**.
- Cabecera de copyright en todos los ficheros Python y JavaScript.
- **`LICENSE`** en la raíz con el texto íntegro de la **LGPL-3**, y
  **`LICENSE.GPL-3`** con la GPL-3 que la LGPL incorpora por referencia. Ambos
  son los textos originales de la FSF.
- Sección de autoría y licencia en el README del módulo.
- El README raíz documenta ahora **qué se publica y qué no**: se publica el
  módulo; el escenario de pruebas, la herramienta y las notas internas, no.

Fuera del código y de la documentación pública, cualquier referencia a Cash
Security. En las notas internas sigue mencionándose contra qué entornos de
terceros se ha probado: eso es un dato técnico, no una atribución de autoría.

---

## 17.0.5.0.0 — 2026-08-28

### Añadido · Motivo de catálogo al autorizar

El interruptor **«Preguntar el motivo al autorizar»** existía desde la v1 pero
pedía **texto libre**, y con texto libre el informe no agrupa por nada: cada
camarero escribe una cosa distinta y a fin de mes hay cuarenta motivos que son
seis. Ahora pide un motivo de un catálogo, igual que la invitación.

- **Un solo catálogo para todo.** `cs.pos.invitacion.motivo` pasa a llamarse
  **`cs.pos.motivo`** y gana un campo **«Para qué»** (borrado / invitación). El
  nombre viejo mentía en cuanto el borrado empezó a usarlo. Cada botón ofrece
  solo los suyos.
- **Cinco motivos de borrado de partida**, pensados para hostelería: error al
  tomar la comanda, el cliente cambia de opinión, no queda en cocina, apuntado
  en la mesa equivocada y cambio de última hora. Editables y archivables como
  los de invitación.
- **Se pregunta después del PIN.** Si la autorización falla no tiene sentido
  haber preguntado el porqué. Ya era así desde la v1 y se conserva.
- **Cancelar en la ventana de motivo no cuesta nada.** El pedido queda
  exactamente como estaba y **la autorización no se concede**: hay que volver a
  empezar. Se sale antes de `csConcederAutorizacion`, o sea, antes de la primera
  mutación. Es la Regla 1 leída al revés: terminar de preguntar antes de tocar.
- **El informe de borrados entra agrupado por motivo**, con el responsable como
  segundo nivel y los meses en columnas, igual que el de invitaciones. Los
  borrados anteriores a esta versión salen bajo «Ninguno», que es la verdad:
  entonces no se preguntaba.
- El interruptor sigue **desactivado de fábrica**. Dos ventanas por borrado en
  un local con mucho volumen puede ser demasiada fricción; conviene activarlo
  cuando el borrado ya esté rodado.

Los cambios de precio y descuento comparten el mismo interruptor y el mismo
catálogo: es la misma pregunta.

### Añadido · `dist/`, para llevar la demo a otro entorno

`tools\preparar-dist.ps1` arma un zip con los dos módulos, la guía de
instalación y el guion de demostración, pensado para un Odoo 17 en docker
compose **sin nada de este proyecto**: ni `odoo.ps1`, ni escenario, ni git.
Todo se hace desde la interfaz o con `docker compose` a pelo.

El paquete se genera y no se guarda en git: guardado sería una segunda copia del
código que se queda vieja sin que nadie se entere hasta que la demo falla.

### Corregido · Actualizar desde la v3 o la v4 reventaba

Al renombrar el modelo, las invitaciones ya registradas apuntaban a filas de una
tabla que dejaba de existir:

```
ERROR: insert or update on table "cs_pos_invitacion_log" violates foreign key
constraint "cs_pos_invitacion_log_motivo_id_fkey"
```

`migrations/17.0.5.0.0/pre-migrate.py` renombra la tabla en vez de copiar filas,
así que los ids no cambian, las claves ajenas siguen valiendo y los xmlid se
quedan donde estaban. Los motivos existentes se marcan como de invitación, que
es lo único que había. El motivo en texto libre de borrados y cambios se
conserva en `motivo_texto`.

En instalación nueva el script no se ejecuta, y si se ejecutara no haría nada:
cada paso comprueba antes que haya algo que migrar.

### Cambiado · Nombres de campo

| Antes | Ahora | Dónde |
|---|---|---|
| `cs.pos.invitacion.motivo` | `cs.pos.motivo` | modelo |
| `motivo` (texto) | `motivo_id` + `motivo_texto` | borrados y cambios |

El texto se guarda además del enlace, a propósito: si mañana alguien renombra o
archiva un motivo, los informes de meses pasados tienen que seguir diciendo lo
que decían.

### Herramienta · `odoo.ps1`

Dos fallos que solo se ven al usar el script desde fuera de una consola
interactiva, y que aparecieron montando el paquete de entrega:

- **`.\odoo.ps1 fresh > registro.txt` reventaba** a la primera línea de docker.
  Docker y Odoo escriben su progreso por `stderr`, y con
  `$ErrorActionPreference = "Stop"` PowerShell 5.1 convierte cada línea de
  `stderr` de un programa externo en un error **terminante** en cuanto la salida
  se canaliza o se redirige, aunque el programa haya terminado bien. Las
  llamadas externas van ahora dentro de `Sin-Parar`.
- **`fresh` se quedaba sin plan contable en silencio.** PowerShell antepone una
  marca de orden de bytes a lo que manda por la entrada de un programa externo,
  y `odoo shell` (que hace `exec(sys.stdin.read())`) se atraganta con ella:
  `SyntaxError: invalid non-printable character U+FEFF`. El fragmento no se
  ejecutaba, el script seguía como si nada, y el fallo salía dos pasos más tarde
  como un TPV que no abre sesión. Se limpia ahora en destino, dentro del
  contenedor, para que dé igual desde qué equipo se llame.

---

## 17.0.4.0.0 — 2026-08-28

### Corregido · El descuento tenía tres puertas y solo se vigilaba una

**Agujero real.** El control del descuento estaba en `ProductScreen._setValue`,
que cubre el numpad `% Disc` pero no las otras dos vías. Un camarero sin
autorización podía aplicar un 100 % por otro camino, y eso **invalidaba el botón
de invitar entero**: mismo efecto contable, pero sin motivo, sin responsable y
sin registro.

Las tres vías, todas en `point_of_sale/.../product_screen.js`:

| Línea | Vía | Antes |
|---|---|---|
| 227 | Numpad `% Disc` | Vigilada |
| 191 | Rama de `updateSelectedOrderline` | **Sin vigilar** (hoy inalcanzable) |
| 316 | **Código de barras de descuento** | **Sin vigilar, y alcanzable** |

La tercera es la que mordía: `point_of_sale` trae de serie una regla de código
de barras de tipo `discount`, así que bastaba escanear el código adecuado.

El gancho pasa a `PosStore.setDiscountFromUI`, el embudo por el que pasan las
tres. No a `set_discount`, que es un primitivo que llaman `init_from_JSON` y
`add_product`.

**Cualquier descuento sobre una línea ya enviada a cocina exige autorización, sin
umbral por porcentaje.** El razonamiento está en el README.

### Nuevo · Punto de extensión para permisos por rol

Preparado, no implementado. Un módulo externo puede cambiar la regla entera
parcheando **un solo método**, sin tocar ningún gate:

- Cada control tiene una clave estable en `CS_OPERACIONES` (`borrar`,
  `cantidad`, `precio`, `descuento`, `invitar`).
- `Order.csPermitirOperacion(operacion, linea)` es el único sitio donde se
  decide si una operación puede seguir. Todos los gates preguntan ahí.
- `csGastarAutorizacion(permiso)` solo consume si el permiso era la autorización
  del pedido, para que un permiso por rol no se lleve por delante una
  autorización viva.

Con el ejemplo del parche en [ARQUITECTURA.md](ARQUITECTURA.md).

### Cambios internos

- `_setValue` ya solo se ocupa del precio.
- El botón «Invitar» consulta también `csPermitirOperacion`; hoy esa clave
  siempre contesta que no y se pide el PIN, que es el flujo de siempre.

---

## 17.0.3.0.0 — 2026-08-28

Dos controles nuevos junto al de borrado, con la misma regla de siempre: antes
de mandar la comanda no molestan, después exigen autorización.

### Nuevo · Protección de precio y descuento

Cambiar el precio unitario o el descuento de una línea **ya enviada a cocina**
exige autorización. Interruptor propio (**Exigir autorización para cambiar
precio o descuento**), independiente del de borrado.

Se registra el cambio con **valor anterior y valor nuevo**, y con el impacto en
euros sobre el ticket. Sin el valor anterior el dato no sirve: saber que un café
se quedó en 1,00 no dice nada si no se sabe que estaba en 1,40.

Un intento denegado deja la línea **exactamente** como estaba. Esto no era
gratis: la rama de precio de `_setValue` pone `price_type = "manual"`
**antes** de aplicar el precio (`product_screen.js:229-230`), así que un control
puesto en `set_unit_price` habría llegado tarde y habría dejado la línea
desenganchada de su tarifa en un intento que además se rechaza.

### Nuevo · Operación «Invitar»

Botón propio en el TPV. Se selecciona la línea, se pulsa **Invitar**, se elige
el motivo y se autoriza con PIN. La línea queda marcada en el ticket con su
motivo, y la invitación se registra en su **propia tabla**, aparte de borrados y
de cambios.

- Motivos configurables en **Punto de Venta → Control de TPV → Motivos de
  invitación**. Vienen cuatro de fábrica: queja del cliente, error de cocina,
  cortesía y personal.
- Motivo obligatorio u opcional, según interruptor.
- Informe con tabla dinámica y gráfico, agrupables por motivo, responsable,
  quién invitó, producto, TPV y periodo.
- **Contablemente es un descuento del 100 %**, no un precio a cero. Así la
  línea conserva su precio de carta y se puede sumar cuánto se ha invitado; con
  precio cero ese dato se perdería. Ver el README.

### Nuevo · En el backend

- Pestañas **Líneas borradas**, **Cambios de precio** e **Invitaciones** en el
  pedido, cada una solo si tiene algo.
- Filtros «Con líneas borradas», «Con cambios de precio» y «Con invitaciones»
  en la lista de pedidos, y columna con el importe invitado.
- El menú pasa a llamarse **Control de TPV**: ya no va solo de borrados.

### Cambios internos

- `csLineaVigilable()` reúne el «cuándo» común a los tres controles (línea en
  pantalla, ya enviada a cocina, no exenta). Cada control aporta solo su
  interruptor.
- El volcado al servidor se generaliza: añadir un control nuevo es añadir una
  línea a `_CS_VOLCADOS` en `pos_order.py`.
- Los motivos de invitación se cargan en el TPV solo si ese TPV invita.

### Aviso que conviene leer

Tres controles activos a la vez es fácil que acaben pidiendo demasiadas
autorizaciones. Cuando eso pasa, el responsable termina dándole el PIN al
camarero y el control desaparece sin que nadie se entere. **Empieza solo con el
borrado.** Está explicado en el README y en la propia pantalla de configuración.

---

## 17.0.2.0.0 — 2026-08-27

Reescritura de la arquitectura. La versión anterior nunca llegó a ejecutarse.

### Cambiado · La autorización se desacopla del borrado

Antes se pedía el PIN en el momento de borrar. Ahora el responsable autoriza
por adelantado con el botón **Autorizar borrado**, y eso habilita un borrado
durante una ventana corta.

El motivo es un fallo de corrección: en el momento del borrado no se sabe qué va
a desaparecer. Si la línea es parte de un combo, `_setValue` reapunta al padre y
se lleva a todas las hermanas, así que el diálogo anunciaba un producto y
borraba tres.

### Cambiado · El control se mueve al modelo

De `updateSelectedOrderline` (pantalla) a `Order.removeOrderline` (modelo), que
es por donde pasan también el Backspace sobre una propina y otros caminos que la
pantalla no ve. **No** se pone en `_unlinkOrderline`: ese primitivo lo usa
`add_orderline` para mover líneas entre pedidos.

### Cambiado · El control empieza tras mandar a cocina

Mientras se monta la comanda, borrar es corregirse y no pide nada.

### Corregido

- Ruta de import inexistente (`textinput_popup` en vez de `text_input_popup`)
  que dejaba el bundle del TPV a medias.
- Comparación de PIN en texto plano, que no acertaba nunca.
- SHA-1 con `crypto.subtle`, que no existe fuera de contexto seguro. Ahora usa
  el `Sha1` global de `point_of_sale`.
- El registro se duplicaba en cada re-sincronización del pedido. Resuelto con un
  identificador por apunte.
- Bajar la cantidad a cero vaciaba la línea sin pedir nada, que era el agujero
  entero: borrar con Backspace son dos pulsaciones y solo se vigilaba la
  segunda.
- Avisos de docutils en cada instalación.

### Eliminado

- El parche sobre `PosStore.removeOrder`, que pedía PIN sobre pedidos ya
  cobrados dentro de un camino que Odoo marca como código muerto.

---

## 17.0.1.0.0

Primera versión. Escrita contra las convenciones de Odoo 17 pero nunca
ejecutada.
