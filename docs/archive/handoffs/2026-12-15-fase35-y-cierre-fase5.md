# Handoff: Fase 3.5 en serie y cierre de la Fase 5

Estado: archivado (sustituido por [2026-12-21-cadena-tras-e19.md](../../handoffs/2026-12-21-cadena-tras-e19.md)). Sustituye a [2026-12-08-fase35-en-serie.md](./2026-12-08-fase35-en-serie.md).

Decisiones en el [registro](../../decisions/README.md); estado de cada fase en el [plan general](../../plans/00-plan-general.md); último repaso en la [auditoría del turno 1](../../audits/2026-12-14-auditoria-turno-1.md). Cómo se fusiona: [scripts/README.md](../../../scripts/README.md).

## ▶ Estado para retomar (15-12)

`main` está en `SIM_VERSION` 60 (E12, #1584). El tope de fallos esperados es **19** ([inventario](../../audits/2026-12-09-fallos-esperados.md)); la salida de la 3.5 lo exige en 0 con las bandas en verde.

| Frente | Dónde está |
| --- | --- |
| Fase 3.5 | E11 (#1578) y E12 (#1584) fusionados. E13 (#1596, asedios, `SIM_VERSION` 61) en la cola. E14 (#1597, conversiones y ventajas con las estructuras de su segundo) apilada sobre E13, en la rama `sim/1597-structures-at-second`. Seguimiento: #1571. [Orden completo](../../plans/00-plan-general.md#orden-de-trabajo-aprobado-el-11-12-2026) |
| Fase 6 | En paralelo desde el 15-12, sin tocar la partida ([estado](../../plans/00-plan-general.md#fase-6--jugadores-mercado-y-temporadas)). En cola: #1586 (#1331), #1585 (#1430), #1589 (#1436). Segunda temporada (#1592) pendiente del visto bueno |

## Encargos de Codex remoto recuperados (20-12)

| Encargo | Issue | PR | Estado |
| --- | --- | --- | --- |
| `r1732` (`--from-github`, escritura) | #1732 | #1846 | El encargo sigue en `failed (5)`: falló la exportación y el parche se recuperó con `--recover-patch` (sha256 `3f4600d6…`). Vinculado el 20-12 con `agentbridge pr link` como parche recuperado (`recovered: true`). No repetir el encargo, no cambiar su estado ni borrar su copia |

## Avisos

- **Preparar en paralelo, fusionar en serie** (decisión del 08-12). Los PR `sim:` van en ramas apiladas. Cuando le toca, cada PR incorpora `main`, sube `SIM_VERSION` a la de `main` más uno, regenera los goldens y recalibra.
- **Ramas apiladas fusionadas con squash:** antes de traer `main`, fusionar la última cabeza de cada PR anterior y después `origin/main`, con rerere desactivado (`GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=rerere.enabled GIT_CONFIG_VALUE_0=false`).
- **Auto-merge de Dependabot:** no lanza el CI de `main`; lanzarlo con `gh workflow run ci.yml --ref main` (#1071). El CI de los PR de `github-actions[bot]` se aprueba a mano ([scripts/README.md](../../../scripts/README.md#ci-de-los-pr-automáticos)).
- **Carreras guardadas:** si un PR cambia la forma de las reglas o del contenido, hace falta una migración de la copia del contenido (`packages/persistence/schema.ts`) y una carrera congelada `schema-vN.sql` (#934).
- **Utilidades de Tailwind propias:** `scroll-edge-*` solo acepta valores entre corchetes (`scroll-edge-[16px]`); una clase inexistente no avisa (#1067).
- **Tests con tiempo:** bajo carga pueden pasar de su límite; no subir el límite, relanzar el job y diagnosticar ([regla](../../decisions/README.md#repositorio-y-proceso)).
- **Runner de Windows:** pantalla de 1024×768, menor que la ventana mínima; los fallos solo en `verify-windows` suelen venir de ahí.
- **Registro de decisiones:** `merge=union` puede duplicar una fila; `decision-log.test.ts` lo detecta.
- **`/tmp` con cuota:** para runs largos, `TMPDIR` en `~/.cache/rift-tmp/`.

## Reglas del usuario

- Respuestas en español, claras y breves. Nada de «AI slop» ni de signos como separador.
- **TDD estricto:** commit del test en rojo y después el de la implementación.
- **Nada de `git stash`** ni force-push. **Títulos de PR en inglés** y cuerpo en español.
- Visto bueno del usuario (con capturas, o vídeo si hay animación) antes de encolar; **encolar cada PR en cuanto se aprueba**. Un PR `sim:` limpio se encola sin esperar ([registro](../../decisions/README.md#repositorio-y-proceso)).
- Vigilar el CI de cada PR y el de `main` tras cada fusión; diagnosticar cada fallo.
- No ensanchar bandas, no subir límites de tests ni reducir muestras; no ajustar constantes a la semilla.
- Subagentes: los que hagan falta (15-12); las ejecuciones pesadas pasan por `heavy.sh` (2 a la vez, con control de memoria). La cola con `systemd-run --user ... -p MemoryMax=3G`, y pequeña: con unas 8 PR esperando no se abre trabajo nuevo (salvo la cadena `sim:`).
- Modelos: Opus high para la cadena `sim:`, la calibración y el núcleo; Sonnet medium para UI pequeña, tests y refactors. Codex se usa libremente (15-12) con `gpt-6.3-astra`, effort medium (high en revisiones grandes); si se agota su límite, se sigue con subagentes de Claude.
