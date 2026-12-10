# Icono de Rift Legends

**Pulso** (variante P1, Suave): dos piezas gemelas, cian y magenta neón, frente a frente a través de una grieta diagonal. Son los dos lados del draft. Esquinas suaves y fondo casi negro. Identidad propia, sin marcas de Riot.

| Color | Valor |
| --- | --- |
| Pieza superior izquierda | `#00e5ff` |
| Pieza inferior derecha | `#ff2e88` |
| Fondo (radio 12 de 64) | `#0b0f1a` |

| Fichero | Uso |
| --- | --- |
| `icon.svg` | Maestro (48 px en adelante) |
| `icon-small.svg` | Versión ajustada a la rejilla de píxeles para 16 y 32 px |
| `icon-{16…1024}.png` | Lanzadores de Linux, AppImage y tienda; 16 y 32 salen de `icon-small.svg` |
| `icon.ico` | Windows (16, 32, 48, 64, 128 y 256 px) |

**Dentro de la app** (menú principal, pantalla de carga y barra de título) va solo la marca, sin el fondo, para que quede sobre el color de cada superficie: `apps/desktop/src/renderer/public/mark.svg` (desde 48 px) y `mark-small.svg` (16 px, misma rejilla que `icon-small.svg`). El fondo solo se usa en los iconos del sistema (barra de tareas, lanzadores e instalador).

Las propuestas, las variantes de Pulso y las paletas están en [`icon-v2/`](../icon-v2/README.md). Sustituye a Corte · Puntera (#1245).

Regenerar los PNG y el ICO:

```sh
for s in 16 32; do rsvg-convert -w $s -h $s icon-small.svg -o icon-$s.png; done
for s in 48 64 128 256 512 1024; do rsvg-convert -w $s -h $s icon.svg -o icon-$s.png; done
magick icon-{16,32,48,64,128,256}.png icon.ico
```
