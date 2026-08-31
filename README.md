# pos_line_authorization

**Autorización y registro de los cambios sobre una comanda ya enviada a
cocina.** Módulo para el Punto de Venta de **Odoo 17**, bajo licencia
**LGPL-3**.

[![Odoo 17.0](https://img.shields.io/badge/Odoo-17.0-714B67.svg)](https://www.odoo.com)
[![Licencia: LGPL-3](https://img.shields.io/badge/licencia-LGPL--3-blue.svg)](LICENSE)
[![Versión](https://img.shields.io/badge/versión-17.0.8.0.1-informational.svg)](pos_line_authorization/CHANGELOG.md)

<!--
  CAPTURA DE PORTADA. Para ponerla:
    1. Guarda la imagen como
       pos_line_authorization/static/description/captura-bloqueo.png
    2. Quita las dos líneas de comentario que rodean el bloque de abajo.
  Mientras el fichero no exista, GitHub mostraría un icono de imagen rota, y
  por eso va comentado en vez de puesto a medias.

<p align="center">
  <img src="pos_line_authorization/static/description/captura-bloqueo.png"
       alt="El TPV avisa de que la línea ya se ha pedido y hace falta autorización"
       width="820">
</p>
-->

> Borrar una línea ya servida deja de ser gratis: pide el PIN de un
> responsable, pregunta el motivo y queda registrado con nombre, importe y
> hora.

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

## El problema

En un TPV normal, cuando una línea ya ha salido a cocina, un camarero puede
quitarla, cambiarle el precio o ponerle un 100 % de descuento, y **no queda
constancia en ningún sitio**. Al cerrar caja el importe cuadra, porque cuadra
con lo que quedó en el ticket.

No hace falta mala fe para que eso sea un problema: basta con que nadie pueda
responder «¿por qué este servicio facturó menos de lo que salió de cocina?».

## Qué hace este módulo

Sobre las líneas **ya enviadas a cocina**, y solo sobre ellas, exige que un
responsable se identifique con su PIN antes de:

| Operación | Qué se registra |
|---|---|
| **Borrar una línea** o bajarle la cantidad | Qué desapareció, cuánto valía, quién lo hizo y quién lo autorizó |
| **Cambiar el precio o el descuento** | El valor de antes, el de después y el impacto en euros |
| **Invitar una línea** | Qué se invitó, por qué motivo y cuánto costaba a precio de carta |

Todo va a tres tablas del backend con sus informes, agrupables por motivo, por
responsable, por producto y por periodo.

**Antes de mandar a cocina no interviene.** Mientras se monta la comanda,
borrar es corregirse: pedir un PIN ahí convertiría el módulo en un estorbo y
duraría un servicio.

## Lo que NO es

**No es una medida de seguridad.** El PIN viaja al navegador cifrado con SHA-1
sin sal, que es como lo hace el propio Odoo, y quien sepa abrir la consola del
navegador se lo salta en un minuto. Esto es **un freno contra descuidos y un
registro para poder hablarlo**, no una caja fuerte. Si hace falta impedirlo de
verdad, la decisión tiene que tomarse en el servidor y eso es otro producto.

Está explicado sin rodeos en el README del módulo, y conviene leerlo antes de
prometerle nada a nadie.

## Conviviendo con otros módulos

Este módulo parchea el frontend del TPV, así que conviene mirar qué más hay
instalado. Probado con `pos_discount`, `pos_loyalty`, `pos_sale` y `pos_hr` a la
vez.

Bajar un ticket sin tocar el precio ni el descuento de una línea lo hacen cinco
mecanismos en los módulos estándar. **Uno era un agujero y está cubierto; los
otros cuatro quedan fuera a propósito:**

| Mecanismo | ¿Controlado? |
|---|---|
| `pos_discount` · botón «Descuento» sobre el pedido | **Sí**, con el módulo puente incluido en este repositorio |
| `pos_loyalty` · recompensas y promociones | No: las define un programa del backend, no el camarero |
| `pos_loyalty` · monedero y tarjeta regalo | No: son **pagos**, no descuentos |
| Reembolsos | No: otro flujo, sobre un pedido ya cobrado |
| `pos_sale` · importar pedido de venta | No: crea líneas nuevas, aún no enviadas a cocina |

**`pos_line_authorization_discount`** se instala solo cuando están
`pos_line_authorization` y `pos_discount`, y no cambia nada por su cuenta: usa
el interruptor que ya existe. Con él, el descuento sobre el pedido pide la misma
autorización que el resto y queda registrado con su importe.

El detalle, y el resto de casos, en el README del módulo.

## Instalación

```bash
# 1. Copiar pos_line_authorization/ al addons path
git clone -b 17.0 https://github.com/sebastianeliasb/pos-line-authorization.git
cp -r pos-line-authorization/pos_line_authorization /ruta/a/tus/addons/
# Con pos_discount instalado, copia también el puente:
cp -r pos-line-authorization/pos_line_authorization_discount /ruta/a/tus/addons/

# 2. Reiniciar Odoo, actualizar la lista de aplicaciones e instalar el módulo

# 3. Reiniciar Odoo OTRA VEZ
```

Y después, **`Ctrl+Shift+R` en cada TPV abierto**. No es opcional: el navegador
conserva el JavaScript anterior, los botones no aparecen y **no hay ningún
error que lo explique**.

**Requisitos:** Odoo 17, `point_of_sale` y `pos_hr` (de donde salen los PIN de
empleado). Con `pos_restaurant` e impresora de comandas es donde tiene sentido;
sin impresora de comandas no existe el momento «ya pedido» y los controles se
aplican desde la primera línea.

**Todos los interruptores vienen desactivados.** Instalarlo no cambia el
comportamiento de ningún TPV hasta que alguien los marca en
**Punto de Venta → Control de TPV → Configuración por TPV**.

## Cómo se prueba

El módulo se apoya en detalles del frontend del TPV que no se ven leyendo el
código, así que **se mide, no se supone**. Lo que hay que comprobar en cualquier
cambio:

1. **Que deniega dejando la línea exactamente como estaba.** Ni a medias, ni a
   cero, ni con el precio a medio cambiar.
2. **Que el importe registrado es el que valía la línea antes de tocarla**, en
   *cada* secuencia de pulsaciones, con cantidades distintas de 1 y con
   descuentos previos. Es el dato que sostiene todo el informe y el que se
   rompe sin avisar.

`ARQUITECTURA.md` cuenta por qué cada control está donde está, con las citas al
fuente de Odoo, y las **cuatro reglas** que salieron de equivocarse:

- **Regla 1** · Mirar si algo muta antes de llegar al control. Una mutación por
  delante no solo salta un control: también falsea lo que iba a registrar.
- **Regla 2** · Los métodos del modelo son primitivos, no acciones del usuario.
- **Regla 3** · Respetar el contrato de retorno de lo que se parchea.
- **Regla 4** · Decidir falla cerrado; registrar y cobrar, abiertos.

## Ramas

**Una rama por serie de Odoo, y ninguna `main`.**

| Rama | Serie |
|---|---|
| **`17.0`** | Odoo 17 · rama por defecto, la que ves ahora |
| `19.0` | Odoo 19 · cuando esté |

No es una preferencia de estilo: **la tienda de Odoo identifica la versión por
el nombre de la rama**, y rechaza el repositorio si la rama no se llama
exactamente como la serie. Una rama `main` o `develop` no vale, aunque dentro
lleve el módulo correcto.

Efecto secundario útil: cada serie vive en su rama y no hay que decidir qué
soporta la rama única. Lo que sí hay que decidir es qué se retropropaga, y está
escrito abajo.

### Qué se corrige en cada rama

| Tipo de cambio | ¿Llega a `17.0`? |
|---|---|
| **Dato mal registrado** (un importe que miente, un apunte que se pierde) | **Sí, siempre.** Es la razón de existir del módulo: un informe que miente es peor que no tenerlo |
| **Un control que no bloquea** lo que dice bloquear | **Sí, siempre** |
| Fallo que impide cobrar o instalar | **Sí** |
| Funcionalidad nueva | No. Va solo a la serie en desarrollo |
| Refactor, limpieza, mejoras de documentación | No, salvo que acompañen a una corrección |

En cristiano: **a `17.0` llega lo que hace que el módulo mienta o estorbe, no
lo que lo hace mejor.** Cada corrección retropropagada se anota en el CHANGELOG
de las dos ramas.

Un módulo publicado y luego abandonado hace más daño que uno no publicado, así
que `17.0` se mantiene mientras Odoo 17 tenga soporte —hasta la salida de Odoo
20—. Después queda como está, y eso se dirá aquí sin adornos.

## Documentación

| | |
|---|---|
| [`pos_line_authorization/README.md`](pos_line_authorization/README.md) | Qué hace, qué no, cómo se configura y sus limitaciones |
| [`ARQUITECTURA.md`](pos_line_authorization/ARQUITECTURA.md) | Por qué está hecho así, con las citas al fuente de Odoo |
| [`SOPORTE.md`](pos_line_authorization/SOPORTE.md) | Qué mirar cuando alguien dice «no funciona» |
| [`CHANGELOG.md`](pos_line_authorization/CHANGELOG.md) | Qué cambia en cada versión, y cómo actualizar |

## Autor y licencia

**© 2026 Sebastián Brupbacher Elías.** Desarrollo personal, hecho con medios
propios.

Publicado bajo la **GNU Lesser General Public License v3**
([`LICENSE`](LICENSE); la GPL-3 que incorpora, en
[`LICENSE.GPL-3`](LICENSE.GPL-3)).

Se puede usar, modificar y redistribuir, incluso comercialmente. Si se modifica
**este** módulo hay que publicar los cambios con la misma licencia; se puede
construir encima otro módulo con la licencia que se quiera, incluso cerrada.

Se entrega **sin garantía de ningún tipo**. Antes de ponerlo en un entorno con
dinero real, léase la sección «esto no es una medida de seguridad».
