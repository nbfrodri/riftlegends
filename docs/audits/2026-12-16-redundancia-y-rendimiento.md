# Auditoría de redundancia y rendimiento (16-12-2026)

Auditoría en solo lectura de `origin/main` (`01e1dd05e`): `packages/core`, `packages/persistence`, `packages/contracts`, `apps/desktop/src` (main, core-host y renderer) y `packages/ui-kit`. Sin tests, salvo sus helpers duplicados.

**Conclusión:** casi no hay código copiado al pie de la letra (jscpd: 0,66 % de líneas con bloques de 5 líneas o más). El coste está en **trabajo que se hace y se tira** y en **datos que se guardan y nadie lee**: en un año real, el 62 % de los bytes de los hechos y alrededor del 12 % de la CPU de la simulación IA.

## Cómo se midió

| Medida | Resultado |
| --- | --- |
| jscpd (≥ 8 líneas / ≥ 5 líneas) | 15 / 69 clones, 232 / 666 líneas (0,23 % / 0,66 %) |
| Perfil de CPU de `season-year.bench` (año real IA contra IA, semilla 9) | 33,6 s perfilados (41 s de CPU sin el perfilador): partidas 58 %, turnos de draft de la IA 30 % |
| `season-size.bench` («a real season fits the size and save budgets») | 990 series, 2676 games; hechos 41,1 MB, fichero 58,1 MB (límite 64 MB); estado 1,2 MB; guardar: mediana 8,7 ms, p95 12,5 ms |

## Resumen

| # | Hallazgo | Coste medido o estimado | Esfuerzo |
| --- | --- | --- | --- |
| 1 | Las series IA guardan hechos que nadie lee (`ai.decided`, `ai.sideDecided`, `pool`) | 25,7 de 41,1 MB de hechos al año (62 %) | M, decisión |
| 2 | Los games IA calculan por minuto snapshots y estadísticas que se tiran | ~9 % de la CPU del año IA; las estadísticas, dos veces (+2,4 %) | M |
| 3 | `createMatch` se ejecuta dos veces por game | ~2,6 % de la CPU del año IA | S |
| 4 | El avance de la carrera va en lotes de 2 series: ~3 veces más guardados y consultas | ~500 guardados del estado de 1,2 MB al año, frente a 164 | M |
| 5 | `projectSchedule` monta el calendario entero para buscar una sola serie | 2,5 % del año IA solo desde `playDay`, más cada vista | M |
| 6 | TanStack Query usa sus valores por defecto: vuelve a pedir al núcleo al enfocar y al montar | Cada vuelta a la ventana repite todas las vistas montadas | S |
| 7 | Predicados de invalidación y helpers de nombres copiados en el renderer | 7 `seasonFact` (con dos significados), 3 `careerFact`, 12 `never`/`noFact` y 2 `useContentDatabase` | S |
| 8 | Rutas de carrera y sandbox duplicadas | 79 líneas clonadas en `router.tsx` | S |
| 9 | El estado guarda en cada comando datos que se pueden derivar | Decenas de KB por guardado (estimado) | S |
| 10 | Helpers de error y tipos de `match.ended` repetidos en el núcleo | 4 `reject`, 3 `fail` y 2 tipos de línea a mano | S |
| 11 | La validación de rutas no fiables de CommunityDragon está copiada tres veces | Riesgo de seguridad si una copia cambia y otra no | S |
| 12 | `careerLibrary` es un closure de ~430 líneas | Mezcla ficheros, copias, daño, ironman y restaurar | M |
| 13 | Bloques de pantalla duplicados (Mercado y Base de datos, setups, calendario) | 10–16 líneas por par | S–M |
| 14 | Miembro de producción que solo usan los tests: `CareerStore.projections()` | Superficie muerta | S |
| 15 | Selectores de víctima y apoyo de calibración repetidos en `core/match` | Mantenimiento | S |

Falsos positivos descartados: `persistence/attributes.ts` copia `PLAYER_ATTRIBUTES` a propósito (migración congelada). Las búsquedas `.find` sobre `match.players` (~385) cuestan microsegundos por game.

---

## 1. Hechos de series IA que nadie lee

- **Dónde:** `packages/core/competition/season-series.ts:95` filtra solo `match.event`. `ai.decided` (`core/draft/ai-turn.ts:285`), `ai.sideDecided` y el `pool` de `series.started` (`core/draft/series.ts:252`; son los ~170 campeones del contenido) se guardan en cada serie IA.
- **Quién los lee:** solo el panel del draft en vivo (`renderer/draft/board/ai-decision-panel.tsx:281`, `turn-controls.tsx:134`), con los hechos de la sesión. La tabla `facts` solo se lee para rehacer proyecciones (`persistence/projections.ts:313`) y para cargar, nunca para estos tipos.
- **Coste:** en un año, `ai.decided` 22,8 MB, `series.started` 1,6 MB y `ai.sideDecided` 1,3 MB, de 41,1 MB de hechos. Con un fichero de 58,1 MB y un límite de 64 MB, es la mayor palanca de tamaño. También pesa en las 5 copias, en la memoria de exportar (#1417, 268 MB con 5 temporadas) y en el IPC de cada lote.
- **Arreglo:** en las series IA contra IA, dejar fuera de los hechos compactos `ai.decided`, `ai.sideDecided` y `pool` (se regeneran con la semilla, como el timeline). La serie del usuario no cambia.
- **Esfuerzo:** M. Cambia los bytes de los hechos de temporada (golden y `sim_version`) y el plan 13. **Lo decide el usuario.**

## 2. Snapshots y estadísticas por minuto que se tiran

- **Dónde:** `core/match/loop.ts:232-245` captura un snapshot por minuto con `trackSnapshots` (`core/match/snapshot.ts:57`). En `playDay`, `recordSeries` (`core/competition/season-play.ts:134`) solo guarda `timeline` en la serie del usuario, así que los `maps` de las series IA se descartan. Además, `playerStats` (`core/match/stats.ts:224`) vuelve a pasar todos los eventos por un tracker nuevo y llama dos veces a `stats.at`.
- **Coste (perfil):** la captura cuesta el 8,9 % inclusivo del año IA (~3 s de 33,6 s) y `playerStats` otro 2,4 %.
- **Arreglo:** una opción en `playMatch` y `playGame` para no capturar snapshots cuando no hacen falta (el replay bajo demanda los regenera). `playGame` reutiliza el tracker de la partida para `match.ended`, con una sola llamada a `at`.
- **Esfuerzo:** M. No cambia ningún byte de salida, pero toca `core/match`: va después de la Fase 3.5 o dentro de la cadena `sim:`.

## 3. `createMatch` dos veces por game

- **Dónde:** `core/match/play.ts:56` crea la partida solo para leer `context`, y `playMatch` (`loop.ts:229`) la vuelve a crear. `context` no cambia durante el game (`state.ts:72`, «What stays fixed»).
- **Coste (perfil):** `createMatch` cuesta el 5,2 % inclusivo, la mitad sobra (~0,9 s al año).
- **Arreglo:** usar `state.context` del resultado de `playMatch`.
- **Esfuerzo:** S. Misma salida; toca `core/match`.

## 4. Lotes de 2 series en el avance de la carrera

- **Dónde:** `renderer/competition/advance.ts:22` (`BATCH_SERIES = 2`). Cada lote hace un `season.playDay` (guarda el estado entero, `persistence/command.ts:53`) y un `season.overview` (`advance.ts:318`), y los hechos `competition.*` invalidan todas las vistas montadas de carrera y temporada.
- **Coste (estimado):** ~990 series al año dan ~500 comandos, frente a 164 por día entero. Con un guardado mediano de 8,7 ms, son ~4 s de escritura en vez de ~1,4 s, más ~500 `season.overview` (cada uno con el calendario entero, punto 5) y las recargas de las vistas.
- **Arreglo:** lotes por tiempo (por ejemplo, unos 200 ms de trabajo) en vez de por número de series. «Parar» sigue respondiendo en menos de un lote. Medirlo con el `measureCareer` de `season-size.bench`.
- **Esfuerzo:** M. Hay que medir antes y después.

## 5. `projectSchedule` monta el calendario entero

- **Dónde:** `core/competition/season-views.ts:16` recorre todas las competiciones y fases y crea un objeto por serie. Lo llaman `season-day.ts:31` (cada lote), `season-overview.ts:17` (cada consulta), `season-human.ts:44` y `pick-records.ts:71` (solo para buscar un id) y `career/overview.ts:25` (solo para la siguiente serie del equipo).
- **Coste (perfil):** 2,5 % del año IA solo por `playDay`. En la carrera se suma una vez por lote y por vista refrescada.
- **Arreglo:** `slotById` y `nextSlot` que recorran solo lo necesario, o una caché por versión de `season.stages` (`WeakMap`).
- **Esfuerzo:** M.

## 6. TanStack Query con valores por defecto

- **Dónde:** `renderer/index.tsx:34` (`new QueryClient()` sin opciones). Los valores por defecto marcan los datos como viejos al instante y los vuelven a pedir al montar y al enfocar la ventana. La frescura ya la deciden los hechos (`useCoreQuery`, `core/index.tsx:145`), y 10 consultas repiten `staleTime: Number.POSITIVE_INFINITY` a mano.
- **Coste:** cada Alt+Tab de vuelta y cada cambio de pantalla repiten por IPC todas las vistas montadas. Por ejemplo, `content.database` es inmutable (`affectedBy: noFact`) y se vuelve a pedir al ir del Mercado a la Base de datos.
- **Arreglo:** `defaultOptions.queries = { staleTime: Infinity, refetchOnWindowFocus: false }` y quitar las 10 copias.
- **Esfuerzo:** S.

## 7. Predicados y helpers copiados en el renderer

- **Dónde:** `seasonFact` aparece en 7 ficheros con dos significados: `competition/season.ts:72` incluye `season.*`, pero `stage-standings.tsx:14`, `stage-swiss.tsx:13`, `stage-bracket.tsx:14`, `team-screen.tsx:25` y `tournament/my-team.ts:12` no. `careerFact` está en `career-layout.tsx:53`, `career-home.tsx:55` y `pre-series.tsx:21`, y `never`/`noFact` en 12 ficheros. Hay dos hooks `useContentDatabase` para la misma consulta (`competition/season.ts:141` y `database/content-database.ts:17`), y `teamName` está en al menos 6 sitios (`draft/session.tsx:175`, `database-tables.tsx:58`, `market-screen.tsx:74`, `career-layout.tsx:161` y `competition/season.ts:155`).
- **Coste:** poco tiempo de ejecución, pero un riesgo real: una vista sin `season.*` no se refresca con esos hechos.
- **Arreglo:** predicados con nombre en `core/` (`affectedBy` opcional, `never` por defecto), un solo hook de base de datos y un índice de nombres por id.
- **Esfuerzo:** S.

## 8. Rutas duplicadas

- **Dónde:** `renderer/router.tsx:104-182` y `:215-293` definen calendario, competición, hub, serie, equipo, mercado, campeones y base de datos para la carrera y para el sandbox. La envoltura `useSearch` + `navigate({ replace: true })` se repite 6 veces.
- **Arreglo:** una fábrica `competitionRoutes(parent, prefix)` y un componente `withSearch`.
- **Esfuerzo:** S.

## 9. Datos derivables en el estado guardado

- **Dónde:** `playedDays` (`core/competition/season-play.ts:139`) repite el `day` de cada registro (`:120`). `keepSeason` escribe en cada guardado la lista de ids de todos los registros (`core/career/saved-season.ts:82`).
- **Coste (estimado):** ~1000 entradas de cada uno en cada comando. Son decenas de KB de un estado de 1,2 MB.
- **Arreglo:** derivar `playedDays` de `records` al leer y guardar solo el año de cada fila de serie.
- **Esfuerzo:** S–M. Requiere una migración del estado.

## 10. Helpers de error y tipos repetidos en el núcleo

- **Dónde:** `reject` está copiado en `career/career.ts:85`, `competition/handlers.ts:107`, `season-day.ts:14` y `season-human.ts:29`. `fail` aparece en `tournament.ts:51` y `draft/game.ts:31`, aunque `draft/outcome.ts:8` ya exporta uno. La línea de `match.ended` se tipa a mano dos veces (`competition/season-records.ts:17` y `stats/sums.ts:16`) en vez de salir del esquema de `contracts/draft/match.ts`.
- **Arreglo:** un solo `reject` en `server/` y el tipo inferido del esquema.
- **Esfuerzo:** S.

## 11. Validación de assets copiada

- **Dónde:** `main/assets/catalog.ts:194` (`tileFile`), `:235` (`splashFile`) y `:276` (`ultFile`) repiten las comprobaciones de datos no fiables (id, skin base, longitud y patrón). También se repiten bloques entre `assets/items.ts:294` y `assets/store.ts:555`.
- **Arreglo:** `skinImageFile(kind)` con el patrón y el sufijo como datos.
- **Esfuerzo:** S.

## 12. `careerLibrary`, un closure demasiado grande

- **Dónde:** `persistence/library.ts:266-695`, con ~30 funciones internas: rutas, bloqueos, marcas de daño, copias mensuales, ironman, restaurar y borrar.
- **Arreglo:** separar en módulos `damage`, `copies` y `restore`, con el estado compartido explícito.
- **Esfuerzo:** M. Hay que hacerlo con los tests de cortes (#975) en verde.

## 13. Bloques de pantalla duplicados

- **Dónde:** `market-screen.tsx:107-146` frente a `database/database-screen.tsx:80-100` y `database-tables.tsx:79`; `market-filter-panel.tsx:129` frente a `database/database-filter-panel.tsx:193`; `draft/setup-screen.tsx:236` frente a `tournament/tournament-setup.tsx:265`; `competition/calendar-screen.tsx:46` frente a `competition-hub.tsx:207` (paso de búsqueda a filtros); `stage-standings.tsx:31` frente a `stage-swiss.tsx:27`.
- **Arreglo:** extraer la tabla de jugadores con su diálogo y el adaptador de búsqueda del calendario.
- **Esfuerzo:** S–M.

## 14. Superficie que solo usan los tests

- **Dónde:** `CareerStore.projections()` (`persistence/store.ts:82` y `:337`) solo lo llama `persistence/test/projections.test.ts`. Knip no lo ve porque es un miembro de interfaz.
- **Arreglo:** que el test use `readProjections(db)` y quitar el miembro.
- **Esfuerzo:** S.

## 15. Repeticiones en `core/match`

- **Dónde:** `match/attribution/victim.ts:57`, `:77`, `:160` y `:183` (filtrar vivos, si quedan menos de 2 devolver el primero y si no, sorteo ponderado). Los bloques de preparación se repiten en `match/calibration/{knowledge,lane-pressure,skirmishing,spells,ultimates,takes}.ts`.
- **Arreglo:** `pickVictim(state, slot, roles, weight)` y un helper de escenario de calibración.
- **Esfuerzo:** S. Después de la Fase 3.5.

## Issues propuestos (uno por área)

| Issue | Labels | Hallazgos |
| --- | --- | --- |
| `perf(competition): drop unread AI facts from AI-vs-AI series` (#1750) | `area:competition`, `area:persistence` | 1 (con decisión del usuario) y 9 |
| `perf(match): skip discarded per-minute work in AI games` (#1751) | `area:match` (tras la 3.5 o en la cadena `sim:`) | 2, 3 y 15 |
| `perf(competition): cheaper season advance batches and schedule lookups` (#1752) | `area:competition`, `area:ui` | 4 y 5 |
| `refactor(ui): shared core query defaults, fact predicates and routes` (#1753) | `area:ui` | 6, 7, 8 y 13 |
| `refactor: dedupe core error helpers, asset validation and the career library` (#1754) | `area:core`, `area:persistence` | 10, 11, 12 y 14 |
