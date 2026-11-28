# Handoff · Cierre de la Fase 3 y Fase 3.5

Estado: en curso. Sustituye a [2026-11-22-fase3-datos-reales.md](../archive/handoffs/2026-11-22-fase3-datos-reales.md). Las colas del 25-11 y los subagentes del 26-11 ya están fusionados; su detalle queda en el commit `ca536e9b` de la rama `docs/handoff-2026-11-24`.

Decisiones en el [registro](../decisions/README.md). Cómo se fusiona: [scripts/README.md](../../scripts/README.md).

## ▶ Estado para retomar (28-11, tarde) — leer esto primero

**Cola de fusión vacía y sin PR abiertos.** `main` en verde hasta #669 (`SIM_VERSION` 22). **Fase 3 cerrada:** Stryker 78,44 % (umbral 70 %), fusionado en #669 (cierra #650).

| Tarea | Dónde | Estado | Siguiente |
| --- | --- | --- | --- |
| #374 hechizos de invocador | `feat/374-summoner-spells`, `../riftlegends-374` | desbloqueado por #641 (definitivas) y #634 (datos); reutiliza `resource` de los hechos y `packages/core/match/ultimates.ts`; llevará `SIM_VERSION` 23 | en marcha |
| #584 año ≤ 60 s | `perf/584-draft-ai-cache`, `../riftlegends-584b`; `perf/584-cheaper-edge` descartable (no acelera) | el 50 % del tiempo es la IA de draft; cachear `synergy`, `worstMatchup` y `lanesOf` por campeón y rol | en marcha |
| Auditoría de mantenibilidad | [docs/audits/2026-11-28-improvement-proyecto.md](../audits/2026-11-28-improvement-proyecto.md) | hechos #649, #650, #651 y #664; abiertos #652 a #663 | #652 a #655 ya se pueden lanzar; #658 (registro de decisiones) con la cola vacía; #657 va en el plan 13 antes de la Fase 5 |

- **Decisiones del usuario del 28-11:** niveles del MSI en el orden real de 2026 y cuartos de Worlds sin restricción de revancha (#637); definitivas por cargas guardan la recarga de una carga (#634); sorteo visible como nivel y liga dentro de las casillas del cuadro (#638); Stryker completo e incremental, sin `ignoreStatic`; en `map` y `grubs`, un test constructor con su límite en vez de subir el de la suite.
- **Esperan a otro issue:** #352 a #350 y #351; la parte 2 de #364 a #363; #648 (sorteo de grupos de First Stand en el hub) sin empezar.
- **Fase 3.5 pendiente:** #374, #540 (K23 a K27 y bajas por partida), #356, #362, #363, #410, #320, #350, #351, #354, #355, #326, #338, #357 y #358. Plan vivo: [plan 08](../plans/08-simulacion-de-partida.md).
- **Fase 4:** quedan #429 (golden del año, espera al final de la 3.5), #427 (MSI y Worlds sin verificar) y #648, más #656 y #661 de la auditoría.
- **Windows:** #570 (pantalla de carga sin red a veces tarda más de 15 s) sigue abierto.

## Avisos

- **Registro de decisiones:** un índice y un fichero por área, fusionados con `merge=union` (#658). Ver [scripts/README.md](../../scripts/README.md#conflictos-en-el-registro-de-decisiones).
- **`/tmp` con cuota:** se llena con `/tmp/playwright-artifacts-*`. Para runs largos, `TMPDIR` en `~/.cache/rift-tmp/`.
- **CI (#668):** jobs `unit`, `slow-tests`, `e2e` y `visual` en paralelo; `verify` depende de los cuatro. Comandos `test:fast`, `test:slow` y `verify:fast`.
- **Animaciones:** se enseñan en vídeo o GIF grabado con Playwright `_electron` (`recordVideo`) y contenido real, nunca con capturas fijas.
- **Capturas del CI:** no tienen caché, así que salen los iconos de respaldo y el contenido ficticio. Abrirlas al usuario con `xdg-open` antes de fusionar.
- **PR que tocan las mismas pantallas:** se fusionan de uno en uno.
- **Test de rendimiento del tablero:** si falla de forma puntual, relanzarlo. Si se repite, investigar sin relajarlo (#329).
- **Trabajo perdido tras un `/clear`:** está en su worktree; revisar `git log origin/main..HEAD` y `git status`, y terminarlo.
- **Codex:** leer `r<N>.json`, comprobar con `tack codex-used <thread_id>` (primera línea de `e<N>.jsonl`), revisar que haya commit de test separado, fusionar `main`, push, PR y capturas. Codex no tiene red: las descargas las lanza Claude.
- **GraphQL de GitHub:** si falla, crear issues y PR con `gh api` (REST).

## Reglas del usuario

- Respuestas en español, claras y breves. Nada de «AI slop» ni de «·» u otros signos como separador.
- **TDD estricto:** commit del test en rojo y después el de la implementación.
- **Nada de `git stash`** (se comparte entre worktrees) ni force-push.
- **Títulos de PR en inglés** (Conventional; el squash los usa como commit) y cuerpo en español.
- Visto bueno del usuario con capturas (vídeo si hay animación) antes de encolar.
- Vigilar el CI de cada PR y el de `main` tras cada fusión (`verify-windows` solo corre en `main`).
- No ensanchar bandas, no subir límites de tests ni reducir muestras; no ajustar constantes a la semilla.
- El usuario elige modelo y effort; como máximo 4 o 5 subagentes a la vez. Archivos temporales con nombre propio en `~/.cache/rift-tmp/`.
