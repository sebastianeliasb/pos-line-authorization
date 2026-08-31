# Cómo contribuir

Gracias por mirarlo. Este es un desarrollo personal, no el producto de una
empresa: las respuestas pueden tardar.

## Antes de abrir una incidencia

Dice mucho más un informe con estos cuatro datos que uno largo sin ellos:

1. **Versión de Odoo** exacta (`Ajustes → Acerca de`) y versión del módulo.
2. **Qué otros módulos del TPV** hay instalados. Es la causa más probable de
   los problemas raros: este módulo parchea el frontend del punto de venta y
   convive con lo que otros hayan parcheado. Hay limitaciones conocidas
   documentadas en el README.
3. **La secuencia exacta de pulsaciones.** No «no deja borrar», sino
   «seleccioné la línea, pulsé ⌫ dos veces y…». En este módulo la secuencia
   *es* el problema: el mismo resultado por dos caminos distintos se comporta
   distinto.
4. **La traza.** Marcar «Traza de diagnóstico en la consola» en la
   configuración del TPV, recargar con `Ctrl+Shift+R`, reproducirlo, y pegar
   lo que salga en la consola filtrando por `pos_line_authorization`.

Ver `pos_line_authorization/SOPORTE.md`, que cubre los fallos más frecuentes.

## Contra qué rama

**Una rama por serie de Odoo: `17.0` hoy, `19.0` cuando esté. No hay `main`.**

Lo exige la tienda de Odoo, que identifica la versión por el nombre de la rama
y rechaza el repositorio si no coincide con la serie.

Manda el *pull request* **contra la rama de la serie que estés tocando**. Si el
cambio corrige un dato mal registrado o un control que no bloquea, dilo en la
descripción: eso se retropropaga a las series vivas. Lo demás va solo a la
serie en desarrollo.

## Si vas a mandar código

Lo que se espera de un cambio aquí, por orden de importancia:

- **Mídelo, no lo leas.** La historia de este módulo son cuatro fallos que
  parecían imposibles leyendo el código y aparecieron en cuanto se probó cada
  secuencia por separado. Un cambio sin una prueba que lo demuestre no se
  distingue de una suposición.
- **Las cuatro reglas de `ARQUITECTURA.md`.** Sobre todo la primera y la
  cuarta: comprobar si algo muta antes del control, y a qué lado de la
  frontera del `super` cae lo que estás tocando.
- **Llama a `super(...arguments)` en todas las ramas** de cualquier método
  parcheado, salvo donde el módulo deniega a propósito. Una rama que corta sin
  llamarlo rompe el módulo siguiente en silencio.
- **Prefijo `pla_` / `pla`** en todo lo que se añada a un objeto compartido
  (`Order`, `Orderline`, `PosStore`, `ProductScreen`, `pos.config`,
  `pos.order`).
- **Comentarios que expliquen el porqué**, no el qué. Los del módulo citan
  fichero y línea del fuente de Odoo cuando la razón está allí.
- Convenciones de Odoo 17: `<tree>` y no `<list>`, condiciones directas en los
  atributos y no `attrs`, `@api.model_create_multi`, traducciones con
  `_("texto %s", valor)`.

## Probar un cambio

`pos_line_authorization/docs/` no viaja con el módulo, pero el set de regresión
manual sí es la referencia: cada camino de borrado, de precio, de descuento y
de invitación, con cantidades distintas de 1 y con descuentos previos,
comprobando que **el importe registrado coincide con lo que valía la línea
antes de tocarla**. Es el dato que sostiene todo el informe y el que más
silenciosamente se rompe.

## Licencia

Al contribuir aceptas que tu aportación se publique bajo **LGPL-3**, igual que
el resto.
