# Handoff: Fase 3.5 en serie y cierre de la Fase 5

Estado: en curso. Sustituye a [2026-12-08-fase35-en-serie.md](../archive/handoffs/2026-12-08-fase35-en-serie.md).

Decisiones en el [registro](../decisions/README.md); estado de cada fase en el [plan general](../plans/00-plan-general.md); último repaso en la [auditoría del turno 1](../audits/2026-12-14-auditoria-turno-1.md). Cómo se fusiona: [scripts/README.md](../../scripts/README.md).

## ▶ Estado para retomar (15-12)

`main` está en `SIM_VERSION` 58 (E10, #1573). El tope de fallos esperados es **19** ([inventario](../audits/2026-12-09-fallos-esperados.md)); la salida de la 3.5 lo exige en 0 con las bandas en verde.

| Frente | Dónde está |
| --- | --- |
| Fase 3.5 | E9 (#1557) y E10 (#1548, #1573) fusionados. E11 (#1567 y #1568, rama `sim/1567-gank-first-victim`, `SIM_VERSION` 59) en curso, apilada sobre E10. Seguimientos: #1570 y #1571. [Orden completo](../plans/00-plan-general.md#orden-de-trabajo-aprobado-el-11-12-2026) |
| Cierre de la Fase 5 (#1454) | Turno 1 de la auditoría hecho (#1554). Quedan #1252 y #1574 |
| Fase 6 | En espera hasta cerrar la 3.5 |

**Cierre de la Fase 5**

- #1252, mutación completa del núcleo. La primera pasada (14-12) canceló 4 trozos por el límite de 6 h. El PR #1572 los reparte en 21 y está abierto.
- #1574. Reabrir la carrera da `database is locked` en Windows mientras corre la copia mensual.

**PR abiertos:** #1572 (trozos de mutación) y #1569 (#1566, `dive.test` por lotes para que no expire bajo carga).

## Avisos

- **Preparar en paralelo, fusionar en serie** (decisión del 08-12). Los PR `sim:` van en ramas apiladas. Cuando le toca, cada PR incorpora `main`, sube `SIM_VERSION` a la de `main` más uno, regenera los goldens y recalibra.
- **Ramas apiladas fusionadas con squash:** antes de traer `main`, fusionar la última cabeza de cada PR anterior y después `origin/main`, con rerere desactivado (`GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=rerere.enabled GIT_CONFIG_VALUE_0=false`).
- **Auto-merge de Dependabot:** no lanza el CI de `main`; lanzarlo con `gh workflow run ci.yml --ref main` (#1071). El CI de los PR de `github-actions[bot]` se aprueba a mano ([scripts/README.md](../../scripts/README.md#ci-de-los-pr-automáticos)).
- **Carreras guardadas:** si un PR cambia la forma de las reglas o del contenido, hace falta una migración de la copia del contenido (`packages/persistence/schema.ts`) y una carrera congelada `schema-vN.sql` (#934).
- **Utilidades de Tailwind propias:** `scroll-edge-*` solo acepta valores entre corchetes (`scroll-edge-[16px]`); una clase inexistente no avisa (#1067).
- **Tests con tiempo:** bajo carga pueden pasar de su límite; no subir el límite, relanzar el job y diagnosticar ([regla](../decisions/README.md#repositorio-y-proceso)).
- **Runner de Windows:** pantalla de 1024×768, menor que la ventana mínima; los fallos solo en `verify-windows` suelen venir de ahí.
- **Registro de decisiones:** `merge=union` puede duplicar una fila; `decision-log.test.ts` lo detecta.
- **`/tmp` con cuota:** para runs largos, `TMPDIR` en `~/.cache/rift-tmp/`.

## Reglas del usuario

- Respuestas en español, claras y breves. Nada de «AI slop» ni de signos como separador.
- **TDD estricto:** commit del test en rojo y después el de la implementación.
- **Nada de `git stash`** ni force-push. **Títulos de PR en inglés** y cuerpo en español.
- Visto bueno del usuario (con capturas, o vídeo si hay animación) antes de encolar; **encolar cada PR en cuanto se aprueba**. Un PR `sim:` limpio se encola sin esperar ([registro](../decisions/README.md#repositorio-y-proceso)).
- Vigilar el CI de cada PR y el de `main` tras cada fusión; diagnosticar cada fallo.
- No ensanchar bandas, no subir límites de tests ni reducir muestras; no ajustar constantes a la semilla.
- Subagentes: como máximo 4 a la vez y solo con 6 GB libres (portátil de 16 GB); la cola con `systemd-run --user ... -p MemoryMax=3G`.
- Modelos: Opus high para la cadena `sim:`, la calibración y el núcleo; Sonnet medium para UI pequeña, tests y refactors. El diseño visual va a Codex, con el modelo y el effort que elija el usuario.
