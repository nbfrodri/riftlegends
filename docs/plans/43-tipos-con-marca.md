# Plan 43: tipos con marca para ids, lados y unidades

- **Estado:** propuesto, pendiente del visto bueno del usuario. Sale de [#1291](https://github.com/nbfrodri/riftlegends/issues/1291).
- **Fase:** mantenimiento, transversal. No cambia comportamiento: ni `SIM_VERSION` ni goldens ni formato guardado.
- **Por qué:** hoy los ids son `string` y las cantidades `number`, así que un id de jugador entra donde va uno de equipo, o un minuto donde va un segundo, y compila. El marcador de la serie (#1284) es el último fallo de esta familia.

No lo ve el jugador, así que no lleva sección «Cómo se le explica al jugador» ni cambia la guía.

## 1. Lista de tests

Tests de tipos en `tsc -b`, que ya incluye los tests (como `apps/desktop/test/core-hooks-types.test.ts`). Un `@ts-expect-error` que sobra rompe `tsc`, así que cada línea prueba que el error existe.

| # | Comportamiento | Cómo se prueba |
| --- | --- | --- |
| T1 | Cada id es un tipo distinto: equipo, jugador, campeón, competición, fase, serie | `expectTypeOf<TeamId>().not.toEqualTypeOf<PlayerId>()` por cada par; `@ts-expect-error` al pasar uno donde va otro |
| T2 | Un `string` suelto no es un id; un id sí es un `string` | `@ts-expect-error` en `const t: TeamId = "T1"`; `expectTypeOf<TeamId>().toExtend<string>()` |
| T3 | Un lado no es un equipo | `@ts-expect-error` en `winsOf(wins, teams, "blue")` y en `{ winner: "red" }` como `GameFinished` |
| T4 | El puesto en la serie solo sale de `slotOf` | `@ts-expect-error` en `bySlot(wins, 0)`; `bySlot(wins, slotOf(teams, team))` compila |
| T5 | Número de mapa (desde 1) e índice (desde 0) no se mezclan | `@ts-expect-error` en `matches[game]` con `game: GameNumber`; `indexOfGame(game)` compila |
| T6 | `Fixed` no se mezcla con enteros | `@ts-expect-error` en `roll(rng, 5000)`; `roll(rng, fx(5000))` compila |
| T7 | Segundo de partida, minuto y día de calendario son tipos distintos | `@ts-expect-error` al pasar `Day` a `GameSecond` y `minute * 60` sin `secondsOf` |
| T8 | Parsear con Zod da el tipo con marca; la entrada sigue aceptando `string` | `expectTypeOf<z.output<typeof teamId>>().toEqualTypeOf<TeamId>()` y `z.input` igual a `string` |
| T9 | Sin cambio de comportamiento | `verify` en verde con los mismos goldens, la misma `SIM_VERSION` y los mismos bytes de hechos |

## 2. Pares confundibles y dónde se mezclan hoy

Rutas desde la raíz del repo, en `main` a 10-12-2026 (c626ee1a).

### 2.1 Equipo, lado y puesto en la serie

Tres conceptos para «uno de los dos»: el **equipo** (id), el **lado** del mapa (`"blue" | "red"`) y el **puesto** en la serie (0 o 1, el orden de `series.started`, que viene del calendario). Las tuplas `[a, b]` siguen unas veces el lado y otras el puesto.

| Dónde | Qué pasa | Riesgo |
| --- | --- | --- |
| `apps/desktop/src/renderer/draft/page-header.tsx:31` (antes de a5b2f23b) | `view.wins[team === mine ? 0 : 1]`: suponía que tu equipo era el puesto 0. En la carrera y el Torneo puede ser el 1 y se cruzaban las victorias (#1284) | Fallo real, arreglado |
| `apps/desktop/src/renderer/match/match-screen.tsx:100-105` | Mismo fallo al reabrir un mapa: restaba la victoria al equipo equivocado («Forge -1»). Ahora lee `rules.teams[index]` | Fallo real, arreglado |
| `packages/contracts/draft/index.ts:173-174` | `wins: pair(position)` en el hecho `series.finished`: tupla por puesto, documentada solo en un comentario | Latente |
| `packages/core/calibration/replay.ts:77` y `calibration/bank.ts:123` | Allí `wins` es un `Record` por id de equipo; en el núcleo es una tupla por puesto. Mismo nombre, dos formas | Latente |
| `packages/core/draft/ai-turn.ts:162,175` | `state.wins[mine]` y `state.wins[1 - mine]` con `mine = config.teams.indexOf(...)` | Conversión correcta, sin centralizar |
| `packages/core/draft/result.ts:47-48` | `wins[config.teams.indexOf(winner)]`: con un ganador que no está en la serie el índice es -1 | Latente |
| `packages/core/draft/view.ts:43-44` | Antes de elegir lado, el puesto 0 se muestra como azul (`draft?.blue ?? config.teams[0]`) | Latente |
| `apps/desktop/src/renderer/draft/result-series.tsx:55,258,323` | `"blue"`/`"red"` como color del carril izquierdo o derecho del banner, no como lado del mapa (`game.winner === teamA ? "blue" : "red"`) | Latente: un `Side` que no es un lado |
| `packages/core/draft/sides.ts:55` | `(first === blue ? "blue" : "red") as Side`: cast innecesario | Ruido |

### 2.2 Ids de equipo, jugador, campeón, competición, fase y serie

Todos son `string`. El esquema del id se declara 10 veces por separado: `const id = z.string().min(1).max(64)` en `contracts/draft/index.ts:26`, `draft/ai.ts:180`, `draft/match.ts:49`, `competition/index.ts:21`, `competition/format.ts:6`, `competition/views.ts:13`, `competition/tournament.ts:6`, más `career/schemas.ts:7,19` y `saved-career.ts:13`.

| Dónde | Qué pasa | Riesgo |
| --- | --- | --- |
| `packages/contracts/career/views.ts:84-85` | `player: teamId` y `champion: teamId`: el esquema de equipo valida jugadores y campeones | Latente |
| `packages/contracts/career/views.ts:100-101` | `competition: teamId` y `stage: teamId` | Latente |
| `packages/contracts/saved-career.ts:13,18-19` | Serie y fase admiten 256 caracteres; en los comandos, 64 (`competition/index.ts:21`) | Latente: un id guardado puede no caber en un comando |
| `apps/desktop/src/renderer/competition/season.ts:96` | `stageKeyOf(competition: string, stage: string)`: dos ids del mismo tipo en orden fijo | Intercambiables sin error |
| `apps/desktop/src/renderer/competition/standings/standings-text.ts:34` y `standings-tables.tsx:26` | `stageOf(competition, stage)`, misma forma | Intercambiables |
| `apps/desktop/src/renderer/draft/pick-record.tsx:30` | `playerKey(player: string, champion: string)` | Intercambiables |
| `packages/core/competition/swiss.ts:130`, `bracket-draw.ts:42`, `draw-steps.ts:113` | `(a: string, b: string)` para dos equipos: aquí el orden da igual, pero nada impide pasar otra cosa | Latente |
| `packages/core/calibration/synthetic.ts:23,29` y `career/objectives.ts:90` | Ids de serie y de objetivo construidos con plantillas (`${league}/${blue}_${red}_1`) | Construcción sin dueño |

En total, 115 parámetros `team…`, `player…`, `champion…`, `competition…`, `stage…` o `series…` tipados `string` y 110 `Record<string, …>` fuera de los tests.

### 2.3 Número de mapa (desde 1) e índice (desde 0)

`game` es el número de mapa (1, 2, 3), pero los arrays se indexan desde 0 y `view.game` cambia de sentido según la fase.

| Dónde | Qué pasa | Riesgo |
| --- | --- | --- |
| `packages/contracts/draft/index.ts:113,150` | `game: position`: el número de mapa reutiliza el esquema de la posición del registro de hechos, que admite 0 | Latente |
| `packages/core/draft/match-view.ts:14,21` | `state.matches[params.game - 1]` y `state.maps[params.game - 1]` | Conversión a mano |
| `apps/desktop/src/renderer/draft/page-header.tsx:81`, `result-screen.tsx:224`, `match/match-screen.tsx:245` | `view.game - 1` en unas fases y `view.game` en otras: el mismo campo es «el mapa en curso» o «el siguiente» | Latente |
| `apps/desktop/src/renderer/draft/result-screen.tsx:92,177`, `side-screen.tsx:189`, `competition/series-screen.tsx:69`, `tournament/champion-screen.tsx:79` | `games[selected - 1]` y `game: i + 1` repetidos en cada pantalla | Conversión a mano |
| `packages/core/draft/series.ts:206`, `ai-turn.ts:265`, `match/state.ts:116` | `state.game` entra en `deriveSeed`: un desfase de uno cambia la semilla sin que falle nada salvo un golden | Latente |

### 2.4 Punto fijo frente a enteros

Ya hay una marca: `Fixed` en `packages/core/math/fixed.ts:4`. Casi nadie la usa: el resto de la simulación lleva la escala 10.000 en `number`.

| Dónde | Qué pasa | Riesgo |
| --- | --- | --- |
| 82 `as Fixed` fuera de los tests (`core/ai/choose.ts:84,96,189-192`, `ai/profiles.ts:28-30`…) | La marca se pone con un cast, no con un constructor | La marca no protege |
| `packages/core/match/contests/contest.ts:45` | `roll(rng, chance: number)`: probabilidad en escala 10.000 como `number` | Latente |
| `packages/core/match/spells.ts:132`, `ultimates.ts:117`, `presence.ts:28,58`, `spikes.ts:44` | Dividir por 10.000 a mano, truncando, en vez de `toInt` | Conversión sin dueño |
| `packages/core/match/rating.ts:99-134` | Mezcla notas 0–10.000, porcentajes y la nota final 0–100 en `number` | Latente |

### 2.5 Tiempo: segundos de partida, minutos y días

| Dónde | Qué pasa | Riesgo |
| --- | --- | --- |
| `packages/core/match/player-state.ts:62-63` y `loop.ts:45` | `(minute - 1) * 60 + second`: el minuto de un evento cuenta desde 1 | Conversión correcta |
| `packages/core/match/pits.ts:21`, `loop.ts:214`, `recount-cs.ts:52` | `state.minute * 60`: aquí `minute` es «minutos jugados». Dos sentidos de `minute` en el mismo módulo | Latente |
| `packages/contracts/draft/match.ts:290` | `duration: position`: segundos de partida con el esquema de la posición de hechos | Latente |
| `packages/contracts/competition/views.ts:14,71,121` | `day: count` y `seconds: count` con el mismo esquema; también `wins: count` | Intercambiables |
| `apps/desktop/src/renderer/draft/result-data.ts:112-127`, `competition/team/team-text.ts:30`, `standings/standings-text.ts:82` | Cada pantalla pasa de segundos a «mm:ss» o a minutos por su cuenta | Conversión repetida |

Fuera de alcance: el `side` de las llaves (`"upper" | "lower" | "final" | "reset"`, `core/competition/bracket.ts:20`) ya es una unión de literales distinta de `Side`; no necesita marca.

## 3. Mecanismo

**Tipos con marca por intersección, sin librerías nuevas.** Para los ids, la marca la pone Zod, que ya está en el catálogo ([libraries.md](../libraries.md)):

```ts
// packages/contracts/ids.ts
export const teamId = id.brand<"TeamId">();
export type TeamId = z.output<typeof teamId>; // string & z.$brand<"TeamId">
```

- Es una intersección de TypeScript: en ejecución sigue siendo un `string` y `parse` no cambia nada.
- Por defecto solo se marca la **salida**: lo que entra por IPC o disco se acepta como `string` y sale de `parse` con marca. No hay que convertir a mano en las fronteras.
- Un id con marca se puede usar como `string` (para mostrar, ordenar o como clave). Al revés no compila.
- El núcleo importa los tipos de `@rift-legends/contracts`, nunca `zod`.

Para lo que no se parsea (puesto, número de mapa, tiempo), el mismo patrón sin Zod, como ya hace `Fixed`:

```ts
declare const brand: unique symbol;
export type Brand<T, K extends string> = T & { readonly [brand]: K };
export type GameNumber = Brand<number, "GameNumber">;
```

Un solo `ids.ts` en `contracts` reúne los esquemas de id que hoy están repetidos, con los mismos límites de longitud que cada uno tiene hoy (unificarlos sería un cambio de comportamiento; ver D4).

**Lo que la marca no evita.** El fallo del marcador comparaba dos ids de equipo (`team === mine`) y elegía el índice a mano: con `TeamId` seguiría compilando. Para eso hace falta además que el puesto tenga marca (`SeriesSlot`), que solo lo dé `slotOf(teams, team)` y que las tuplas por puesto se lean con `bySlot`. Leer `wins[0]` directamente seguiría compilando, así que una regla de Biome lo prohíbe fuera de `series-slot.ts` (D2).

## 4. Dónde nacen los valores con marca

| Origen | Cómo |
| --- | --- |
| IPC (comandos y consultas) | `parse` del host con los esquemas de `contracts` |
| Disco (carrera guardada, hechos, copias) | El mismo `parse` que ya exige #966; la regla de Biome que prohíbe `as` en `persistence` y `core-host` sigue igual |
| Contenido (snapshot real y dataset ficticio) | Los esquemas de `snapshot-content.ts` y del dataset dan ids con marca al cargar |
| Ids que construye el núcleo (series del calendario, objetivos, sintéticos de calibración) | Un constructor por tipo en `contracts/ids.ts` (`seriesIdOf(competition, stage, n)`…): el único sitio con `as` |
| Unidades (`GameNumber`, `GameSecond`, `Day`, `Fixed`) | Constructores con nombre: `gameNumber(n)`, `indexOfGame(g)`, `secondsOf(minute, second)`, `fx(n)` |
| Tests y fixtures | Ayudantes de test (`team("T1")`, `player("Faker")`) en un fichero de soporte de `contracts`; los builders actuales (`packages/core/test/*`, `apps/desktop/src/core-host/career.fixtures.ts`) los usan una vez y los tests que los llaman no cambian |
| Renderer | Solo recibe ids de las vistas, que ya llegan con marca; no crea ninguno |

## 5. Orden de despliegue

Regla: **de dentro afuera**. Primero se marcan las fuentes (lo que se parsea); como un id con marca cabe en un `string`, nada se rompe fuera. Después cada módulo estrecha sus propias firmas de `string` a `TeamId`; solo cambian ese módulo y sus tests. Las vistas se marcan cuando sus productores ya llevan la marca. Lo caliente en la cola va al final.

Cola abierta el 10-12 (≈20 PR): los directorios más tocados son `core/test`, `renderer/draft`, `renderer/match`, `core/draft`, `core/competition` y `core/match` (cadena `sim:`). Fríos: `contracts` salvo `draft/`, `persistence`, `core-host`, `core/career`, `renderer/career(s)`.

| Paso | Qué | Ficheros | Cuándo |
| --- | --- | --- | --- |
| 1 | `contracts/ids.ts`, `brand.ts` y los tests de tipos T1–T8 (en rojo los que aún no aplican, marcados con su paso) | Nuevos | Ya: frío |
| 2 | Fuentes con marca: contenido, carrera guardada y hechos; ayudantes de test | `contracts/draft/snapshot-content.ts`, `saved-career.ts`, `career/schemas.ts`, soporte de tests | Ya: frío |
| 3 | Carrera y persistencia estrechan sus tipos | `core/career`, `persistence`, `core-host` | Ya: frío |
| 4 | Contenido, meta e IA | `core/content`, `core/meta`, `core/ai` | Cuando no tenga PR abiertos |
| 5 | Competición: ids de competición, fase y serie; `Day` | `core/competition`, `contracts/competition` | Cuando su cola baje de 2 PR |
| 6 | Draft y serie: `SeriesSlot`, `slotOf`, `bySlot`, `GameNumber` y la regla de Biome | `core/draft`, `contracts/draft/index.ts` | Con la cola de draft vacía |
| 7 | Partida: ids, `GameSecond`, los dos sentidos de `minute` | `core/match`, `contracts/draft/match.ts` | Entre dos pasos de la cadena `sim:`; solo tipos, sin subir `SIM_VERSION` |
| 8 | `Fixed` en la simulación: `fx()` en lugar de `as Fixed`, `roll` con `Fixed` | `core/math`, `core/ai`, `core/match` | Después del paso 7 |
| 9 | Vistas con marca y renderer frío | `contracts/*/views.ts`, `renderer/career`, `careers`, `competition` | Tras el 5 |
| 10 | Renderer caliente | `renderer/draft`, `renderer/match` | Al final, con su cola vacía |

Cada paso es un PR pequeño, sin cambio de comportamiento: mismos goldens, misma `SIM_VERSION`, `verify` en verde. Si un paso destapa un fallo real, el arreglo va en su propio issue `fix:` con su test de regresión, no dentro del refactor.

## 6. Issues

Un issue «Tarea de plan» por paso, con `area:core` (o `area:ui` en 9 y 10), milestone Mantenimiento y el test que lo cierra. Se crean al aprobar el plan.

| # | Título | Test que lo cierra |
| --- | --- | --- |
| 1 | `refactor(contracts): branded id types and type tests` | T1, T2 y T8 en verde; el resto, pendientes con su paso |
| 2 | `refactor(contracts): brand ids parsed from content, saves and facts` | T8 sobre `snapshot-content`, `saved-career` y los hechos |
| 3 | `refactor(core): branded ids in career, persistence and core host` | `verify`; ningún `string` de id en las firmas exportadas de esos módulos |
| 4 | `refactor(core): branded ids in content, meta and draft AI` | Igual, en sus módulos |
| 5 | `refactor(core): branded competition, stage and series ids and calendar days` | T1 para competición, fase y serie; T7 para `Day` |
| 6 | `refactor(core): series slot and game number types` | T3, T4 y T5; la regla de Biome rechaza `wins[0]` fuera de `series-slot.ts` |
| 7 | `refactor(core): branded ids and game seconds in the match` | T7; goldens y `SIM_VERSION` sin cambios |
| 8 | `refactor(core): Fixed through constructors in the simulation` | T6; cero `as Fixed` fuera de `math/` y de los tests |
| 9 | `refactor(ui): branded views in career and competition screens` | T8 sobre las vistas; `verify` |
| 10 | `refactor(ui): branded ids, sides and slots in draft and match screens` | T3–T5 en el renderer; `verify` y E2E de la serie |

#1291 se cierra con el último.

## 7. Decisiones para el usuario

| # | Pregunta | Opciones | Recomendación |
| --- | --- | --- | --- |
| D1 | Mecanismo de marca de los ids | (a) `.brand()` de Zod; (b) marca propia con `unique symbol` y conversión a mano tras cada `parse` | (a): sin casts en las fronteras y sin librería nueva |
| D2 | Puesto en la serie | (a) `SeriesSlot` + `bySlot` + regla de Biome contra `wins[n]`; (b) solo `SeriesSlot` y `bySlot`, sin regla; (c) cambiar `wins` a un objeto por equipo | (a). La (c) cambia el formato de un hecho congelado (`series.finished`) y obliga a migrar |
| D3 | Probabilidades de la simulación | (a) Usar `Fixed` (misma escala 10.000); (b) un tipo aparte para probabilidades | (a): una sola escala, una sola marca |
| D4 | Límites de longitud distintos (64 y 256) entre ids guardados y comandos | (a) Mantenerlos y abrir un issue aparte; (b) unificarlos aquí | (a): este plan no cambia comportamiento |
| D5 | Pasos calientes (5–10) | (a) Esperar a que su cola se vacíe; (b) hacerlos ya y resolver conflictos en la cola | (a) |
