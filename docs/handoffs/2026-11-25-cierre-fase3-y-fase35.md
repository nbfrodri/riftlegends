# Handoff · Cierre de la Fase 3 y Fase 3.5

Estado: en curso. Sustituye a [2026-11-22-fase3-datos-reales.md](../archive/handoffs/2026-11-22-fase3-datos-reales.md). Las colas del 25-11 y los subagentes del 26-11 ya están fusionados; su detalle queda en el commit `ca536e9b` de la rama `docs/handoff-2026-11-24`.

Decisiones en el [registro](../decisions/README.md). Cómo se fusiona: [scripts/README.md](../../scripts/README.md).

## ▶ Estado para retomar (28-11, noche) — leer esto primero

`main` en verde hasta #678 (`SIM_VERSION` 22). **Cola en curso** (`scripts/queue.sh`, log en `~/.cache/rift-tmp/queue-678.log`): #676, #672 y #674, en ese orden; si ya no corre, comprobar con `gh pr list` qué quedó sin fusionar. **Fase 3 cerrada** (Stryker 78,44 %, #669). Fusionado además: #671 (scripts, handoff y plan 08 en `main`, cierra #659) y #673 (valores desfasados del registro, `Refs #658`).

**Subagentes en marcha** (cada uno abre su PR y NO encola; el usuario da el visto bueno con capturas antes de encolar):

| Tarea | Rama y worktree | Estado |
| --- | --- | --- |
| #374 hechizos de invocador (`SIM_VERSION` 23) | `feat/374-summoner-spells`, `../riftlegends-374` | en marcha |
| #652 a #655, auditoría del núcleo (un PR por issue) | `chore/652-contest-ids` (PR #672), `chore/655-int-division` (PR #674), `test/653-expected-fail-bands`, y la de #654 | #672 y #674 abiertos; #653 y #654 en marcha. #654 y #655 tocan `death-timer.ts`: fusionar en el orden que diga cada PR |
| #584 año ≤ 60 s (optimización exacta de la IA de draft) | `perf/584-draft-ai-cache`, `../riftlegends-584b` | en marcha; `Refs #584` y `#532`; digest y goldens idénticos |
| #658 paso B: registro por áreas | `docs/658-decision-log-by-area`, `../riftlegends-658b` | en marcha. Decisión del usuario: regla de redacción, estructura B (índice más un fichero por área: `simulacion.md`, `draft.md`, `datos-reales.md`, `competicion.md`, `estilo-visual.md`), `merge=union` en `.gitattributes` y test de guarda (400 caracteres por fila, un enlace, sin constantes, sin repetidas) |
| Cuadro: «Campeón» y sorteo | `fix/bracket-champion-box`, `../riftlegends-bracket-champ` | en marcha. Decisión del usuario: «Campeón» solo en la fase que decide la competición y en columna propia a la derecha de la final (hoy tapa series en los grupos GSL de First Stand); quitar «Sorteo por niveles» y las etiquetas N1…N4 de las casillas, dejando el logo de la liga |
| Calendario más rico | `feat/calendar-series-detail`, `../riftlegends-calendar-series` | en marcha. Decisión del usuario: en cada serie, logo y nombre de la competición, fase y ronda, formato (Bo) y orden del día («Serie 2 de 4») |

**Por lanzar cuando haya plaza** (hoy hay 6 subagentes; máximo 4 o 5), ambos con Opus high:
- #680: quitar el texto explicativo de relleno. Primero una lista de textos y el usuario elige.
- #681: Ajustes con pestañas y opciones nuevas. Primero el plan.

**Siguiente:**
- #675: endurecer `scripts/queue.sh` y `ship.sh` (ShellCheck y Bats), con la cola vacía.
- #670: subir la mutación de `stage-draw`, `group-standings` y el calendario.
- #648: sorteo de grupos de First Stand en el hub.
- #656, #657 (plan 13 antes de la Fase 5) y #660 a #663, de la auditoría.

**Esperan a otro issue:** #352 a #350 y #351; la parte 2 de #364 a #363.

**Fase 3.5 pendiente:** #540 (K23 a K27 y bajas por partida), #356, #362, #363, #410, #320, #350, #351, #354, #355, #326, #338, #357 y #358. Plan vivo: [plan 08](../plans/08-simulacion-de-partida.md).

**Fase 4:** quedan #429 (golden del año, tras #584), #427 (MSI y Worlds sin verificar), #648 y #670.

**Windows:** #570 (pantalla de carga sin red a veces tarda más de 15 s) sigue abierto.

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
