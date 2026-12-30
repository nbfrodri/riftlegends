# Plan 13: persistencia, hechos, proyecciones y migraciones

- **Estado:** hecho; aprobado (29-11-2026) con las [decisiones del usuario](#6-decisiones-del-usuario-29-11-2026) (#657). Hechos también los refuerzos #968, #975 y #981.
- **Fase:** 5, Carrera v1 ([plan general](00-plan-general.md#fase-5--carrera-v1)).
- **Entradas:** [ADR 0001](../decisions/0001-stack-tecnologico.md), [ADR 0003](../decisions/0003-go-no-go-fase1.md#decisiones-que-salen-de-los-spikes), [plan 04](../archive/plans/04-contratos-ipc.md), [plan 05](05-rng-determinismo.md) y el [hallazgo 8 de la auditoría del 28-11](../audits/2026-11-28-improvement-proyecto.md#8-enrutado-del-host-y-carrera).

## 1. Objetivo y alcance

Una carrera se guarda en su propio SQLite y se reabre igual que si nunca se hubiera cerrado. Antes de escribir la carrera hay que fijar cuatro cosas que hoy no aguantan: el módulo que la lleva, el enrutado del host, el detalle de las series y los tipos del dispatcher.

| Entra | Queda fuera |
| --- | --- |
| Módulo `career` del núcleo y sus contratos | Pantallas de crear y cargar carrera, bucle diario y directiva (planes 14 y 15) |
| `packages/persistence`: esquema, migraciones, hechos, estado y versiones | Gestor de carreras: lista, autoguardado visible, ironman, backups y export/import (plan 28) |
| Enrutado del host por módulo y kinds sin sobrecarga | Mercado, staff y finanzas (Fase 6): solo se deja su sitio en el estado |
| Detalle de las series guardado o regenerable | Historial completo y Hall of Fame (plan 27) |
| Dispatcher y `useCoreQuery` tipados por catálogo | Guardar el draft rápido, la exhibición o el torneo (ver [P5](#p5-qué-se-guarda-fuera-de-la-carrera)) |
| Proyecciones de la Fase 5: palmarés, estadísticas y head-to-head | |

**Ya decidido y no se reabre:** un SQLite por carrera con `node:sqlite` dentro del `utilityProcess`; hechos append-only y estado actual en la misma transacción, sin event sourcing integral; cada carrera copia su contenido y su `content_version` y no cambia con datos nuevos; cada comando en una transacción `BEGIN IMMEDIATE` con `synchronous=FULL` y reintento idempotente (ADR 0003).

## Cómo se le explica al jugador

La carrera se guarda sola tras cada acción: cerrar el juego y volver a abrirlo es como no haberlo cerrado. Cada carrera guarda su propia copia de equipos, jugadores y campeones, así que actualizar el juego no cambia tu carrera. Si una actualización cambia la simulación, la carrera sigue con las reglas nuevas sin tocar lo ya jugado; solo se pierde el minuto a minuto de las series antiguas de la IA, no su resultado ni sus estadísticas.

| Dónde | Qué ve |
| --- | --- |
| Al jugar | Nada: no hay botón de guardar |
| Si el disco falla | El diálogo «No se pudo guardar» con el motivo (disco lleno, sin permiso o error del disco); la carrera sigue como en el último guardado |
| Serie antigua de la IA | «La repetición de esta serie no está disponible…» con su resultado y estadísticas |

Guía: [copias y guardado](../guia/copias.md).

## 2. Lista de tests

Cada fila es un test o un grupo de tests. Las de persistencia usan SQLite real en un fichero temporal, sin mocks.

### Enrutado del host (`apps/desktop/src/core-host`)

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | Abrir una sesión nombra su módulo (`quick`, `season`, `career`, `debug`) y todos sus mensajes van a ese módulo | `open` sin módulo o con uno desconocido: `invalid-command` con `path: "module"` |
| E2 | Un kind que no está en el catálogo del módulo de la sesión se rechaza con `invalid-command` (`path: "kind"`) y no cambia nada | `debug.*` en una sesión de carrera |
| E3 | Cada kind de un catálogo tiene un solo handler en su módulo, y cada handler tiene su kind (claves iguales, comprobado en runtime y en tipos) | Un handler de sobra o que falta |
| E4 | Los kinds del flujo de draft (`side.choose` a `match.play`, `draft.view`, `match.plan`) tienen el mismo esquema en `quick`, `season` y `career`: salen del mismo objeto | Un esquema copiado a mano no pasa |
| E5 | En una temporada, `series.summary` y `match.view` sin más datos leen la serie del usuario en juego; `season.seriesSummary` y `season.matchView` leen una serie jugada por su id | Sin serie del usuario: `wrong-action`; id desconocido: `unknown-series` |
| E6 | El host no tiene prefijos, `params` ni `claims`: el mismo mensaje en la misma sesión siempre va al mismo handler, sea cual sea el estado | Serie del usuario terminada y la siguiente sin empezar |

### Tipos del dispatcher y del renderer

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| T1 | Un handler recibe el payload inferido de su esquema; uno mal tipado no compila (`expectTypeOf` y `@ts-expect-error`) | Payload con un campo opcional |
| T2 | Un catálogo con un kind sin handler no compila; el `throw "No handler"` desaparece | |
| T3 | `useCoreQuery({ kind, params })` devuelve la vista de ese kind sin genérico a mano; `params` de otro kind no compila | Vista que puede ser `null` |
| T4 | `useCoreCommand` solo acepta kinds del catálogo de su módulo | |

### Módulo `career` (`packages/core/career`)

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | `career.create` elige equipo, copia el contenido y emite `career.created` con `gameVersion`, `contentVersion`, `simVersion` y `schemaVersion` | Equipo que no está en el contenido: `invalid-format` |
| C2 | La carrera tiene un solo estado y una sola posición: un comando que toca temporada y otro sistema emite un bloque de hechos con posiciones seguidas | Comando rechazado: ni estado ni posición cambian |
| C3 | Los comandos de temporada (`season.playDay`, `season.playSeries` y el flujo de draft) funcionan igual dentro de la carrera que en la temporada de exhibición | Mismo seed: mismos hechos byte a byte |
| C4 | Cada sistema es un submódulo puro de menos de 300 líneas que la carrera compone, como `season-human.ts` compone el draft | |

### Persistencia (`packages/persistence`)

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | Un comando aceptado guarda hechos, estado y último comando en una transacción; el host responde después del `COMMIT` | Fallo entre hechos y estado: no queda nada del comando |
| P2 | **Cerrar y reabrir da lo mismo que continuar** (propiedad con fast-check sobre secuencias de días y series): mismos hechos, mismo estado serializado | Cierre a mitad de un día por lotes (`maxSeries`) y con la serie del usuario a medias |
| P3 | Un reintento con el mismo `expectedPosition` tras reabrir devuelve los mismos hechos sin aplicarlos otra vez | Mismo `expectedPosition` con otro comando: `stale-position` |
| P4 | Los hechos se guardan con los bytes de `encodeFact`, con clave `position` única y orden por posición | Hecho con número no entero: se rechaza antes de escribir |
| P5 | El estado se serializa y se lee igual (`Map`, `undefined` y orden de claves); propiedad de ida y vuelta | Estado sin temporada; temporada terminada |
| P6 | Cambiar el contenido empaquetado no cambia una carrera cargada: lee su copia y su `content_version` | Contenido empaquetado ausente |
| P7 | Una base de una versión de esquema anterior (fichero de fixture) se migra al abrir; migrar dos veces no hace nada | Esquema más nuevo que la app: `career-too-new` y no se escribe nada |
| P8 | Con otro `SIM_VERSION`, la carrera carga y sigue con las reglas nuevas; los hechos antiguos no se tocan y `career.upgraded` registra el cambio | Dos subidas seguidas |
| P9 | El renderer nunca manda rutas: `career.load` recibe un id; un id inexistente da `unknown-career` y uno con `/`, `\` o `..`, `invalid-command` | |

### Detalle de las series

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | El resumen de una serie (MVP, diferencias por rol, marcador) sale de los hechos guardados sin simular, y coincide con el de la serie completa (propiedad sobre semillas) | Serie a Bo1; serie con un game de desempate |
| D2 | La serie del usuario se lee como la jugó, también tras cerrar y reabrir (regresión de #649) | Usuario que pierde 0-3 |
| D3 | Según [P3](#p3-detalle-de-las-series): la repetición de una serie de la IA da el mismo timeline byte a byte, o se lee de los hechos | |
| D4 | Si la repetición depende de versiones: con otro `sim_version` o `content_version`, `season.matchView` de una serie de la IA da `replay-unavailable` y el resumen sigue | Serie jugada antes y después de actualizar en la misma carrera |
| D5 | Volumen: bytes por serie y por año real y coste de guardar el estado dentro de los [presupuestos](#7-medidas-720) (benchmark fuera del CI, `season-size.bench`) | |

### Proyecciones

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | Palmarés, estadísticas por jugador y temporada y head-to-head se reconstruyen desde los hechos y coinciden con las incrementales | Reconstruir tras una migración |
| R2 | Las proyecciones no se guardan en la misma tabla que los hechos y se pueden borrar y rehacer | |

## 3. Diseño

### Decisión 1: un módulo `career`

`packages/core/career/` tiene **un estado y una posición**. Compone la temporada (`RunningSeason` y la serie del usuario, ya en `competition/`) y, en la Fase 6, mercado, staff y finanzas como submódulos puros. Cada comando es una función `(CareerState, payload) → Outcome<CareerState>` que llama a los submódulos que necesite. Así un día que juega series y paga premios es un solo bloque de hechos, un solo estado y una sola transacción.

```
CareerState = {
  meta: { team, createdAt (día del juego), versions },
  content,          // la copia de la carrera, no el empaquetado
  season,           // RunningSeason de competition/
  human?,           // serie del usuario en juego
  // Fase 6: market, staff, finances
}
```

El catálogo `careerCommands` reutiliza los esquemas de `season.*` y del flujo de draft, para que el hub de Competición y las pantallas del draft sirvan sin cambios. Añade `career.create` y `career.load`. Alternativas en [P1](#p1-un-módulo-career).

**Hecho en #728:**

- `CareerState` guarda lo que da el host (`gameVersion`, `schemaVersion` y los conjuntos de contenido) y, desde `career.create`, la carrera: equipo, versiones, conjunto copiado, su copia y la sesión de temporada que la lee. La serie del usuario vive dentro de esa sesión, como en la exhibición.
- `career.create { team, content, seed }` copia el conjunto (real por defecto), crea su temporada con los formatos reales (o la liga ficticia) y `team` como equipo del usuario, y emite `career.created` y los hechos de `season.create` en un solo bloque. Equipo fuera del contenido: `invalid-format` en `team`; una segunda carrera en la misma sesión: `wrong-action`.
- El catálogo es el de la temporada sin `season.create`, `tournament.*` ni `season.exhibition`. Sus handlers son los de la temporada sobre la sesión de la carrera; antes de `career.create`, los comandos dan `wrong-action` y las consultas responden como sin temporada.
- `career.load` y la sesión `career` del host llegan con #729 (ver «Hecho en #729» en el diseño de la persistencia).

### Decisión 2: enrutado por módulo de la sesión

Hoy `host.ts` (líneas 106-119 y 177-226) elige módulo por prefijo, por `params` (`series` en `series.summary` y `match.view`) y por `claims` según el estado. La propuesta:

- `open` lleva `module`. La sesión guarda su módulo y un solo `Session<S>`, no uno por módulo.
- El host tiene un mapa `module → { catálogos, dispatcher, estado inicial }`. El kind se busca solo en el catálogo de ese módulo. Sin prefijos, `params` ni `claims`.
- El renderer ya abre una sesión por pantalla de modo (`DraftSessionProvider`, `competition/season.ts`); solo tiene que decir cuál.
- **Kinds sobrecargados.** `series.summary` y `match.view` con `series` pasan a `season.seriesSummary` y `season.matchView`. Sin `series`, siguen siendo los del flujo de draft. `HUMAN_SERIES_QUERIES` y `isHumanSeriesOn` como regla de enrutado desaparecen: dentro de una temporada, un `draft.pick` sin serie en juego da `wrong-action`.
- **Contenido en la temporada.** Sus pantallas piden `series.options`, `content.database` y `draft.champion` en su propia sesión, así que la temporada también los responde, con el esquema del draft rápido (E4). Leen un estado de draft rápido sin serie, con el contenido empaquetado y el real; `draft.champion` lee la serie del usuario mientras exista (#766).
- **Dueño único (E3, E4).** Dentro de un módulo, un kind es una clave de objeto y no puede repetirse. El test comprueba que catálogo y handlers tienen las mismas claves y que los kinds compartidos entre módulos son el mismo esquema.

Alternativas en [P2](#p2-enrutado-del-host).

### Decisión 3: detalle de las series

Hasta #726, `season.playDay` emitía **todos** los hechos de cada serie de la IA (draft y `match.event`) y además la temporada los volvía a simular para leer su detalle. El ADR 0001 dice que los partidos antiguos no se vuelven a simular, y el `SIM_VERSION` cambia a menudo (va por el 22).

Datos de los goldens (contenido ficticio, `sim_version` 22):

| Pieza | Tamaño |
| --- | --- |
| Un game (`match/42.golden`) | 67,5 KB; `match.event` es el 96 % |
| Una serie Bo5 de 4 games (`draft/2026.golden`) | 186 KB; sin `match.event`, unos 21 KB (unos 5 KB por game) |

Con contenido real, un año tiene 994 series y 2.706 games, y guardarlo todo son 200 MB de hechos y 254 MB de fichero ([medidas](#7-medidas-720)). Las instantáneas del mapa por minuto (`SeriesState.maps`) ni siquiera son hechos.

Propuesta: **guardar siempre los hechos compactos y regenerar solo el timeline**.

| Qué | Series de la IA | Serie del usuario |
| --- | --- | --- |
| Hechos de draft, `match.started`, `match.ended` (líneas, oro, nota) y `competition.seriesRecorded` | Se guardan | Se guardan |
| `ai.decided`, `ai.sideDecided` y el `pool` de `series.started` (#1750) | No se guardan: nadie los lee y salen otra vez de la semilla. Las carreras anteriores conservan los suyos | Se guardan |
| `match.event` e instantáneas del mapa | No se emiten ni se guardan; se regeneran si `sim_version` y `content_version` de la carrera coinciden con los de la app | Se guardan |

`season.seriesSummary`, el resultado, las estadísticas y el palmarés leen solo hechos guardados. Solo `season.matchView` de una serie de la IA vuelve a simular, y si las versiones no coinciden contesta `replay-unavailable` y la pantalla lo dice en texto. La simula una vez por apertura: el núcleo guarda la última serie repetida de cada temporada y sirve de ahí cada mapa (#1776). `SeriesRecord.human` (un `SeriesState` entero, con referencias al contenido) desaparece: las instantáneas del mapa de la serie del usuario se derivan de sus `match.event` o se guardan en su registro (lo decide #726). De paso, un día de temporada deja de mandar por IPC el timeline de todas sus series. Alternativas en [P3](#p3-detalle-de-las-series).

#### Repetir una serie de otro año (#1595)

Repetir una serie de la IA usa el contenido con el que empezó la carrera, no el de hoy, porque los jugadores cambian de club y de atributos. Si algún jugador de la alineación era distinto ese día, el registro guarda en `starters` solo sus diferencias. Un registro sin `starters` es de una serie en la que nadie había cambiado.

- **Química:** hasta el primer movimiento de un jugador cuentan todas las parejas del contenido, también las de quien no es titular; después, solo las de la alineación. `lineupChemistry` marca las series jugadas con la química recortada. Sin la marca, el registro puede ser anterior a ella: se prueba con todas las parejas y, si no sale la misma serie, con la recortada.
- **Nunca se enseña otra serie:** la repetición se compara con lo guardado (ganador, duración y las cifras de cada jugador). Si no coincide, por lo que sea, la respuesta es `replay-unavailable`, como en #1302.
- **Sin migración:** los dos campos son opcionales y las carreras guardadas siguen valiendo.
- **Tamaño:** 0 bytes en la primera temporada. Desde la segunda, con las curvas de edad, 4,0 KB de media por serie (4,4 como mucho en 38 series medidas): unos 4 MB por año. Con los 54 MB de un año, cabe en los 64.
- **Con las curvas de edad (#1432):** `season.content.roster.original` sigue siendo la copia de la carrera. De ahí sale la diferencia.

**Hecho en #726** (`SIM_VERSION` 28):

- `playSeasonSeries` deja fuera los `match.event`; el estado final de la serie sigue entero. Desde #1751 solo se usa para ver una serie: al jugar la jornada, `simulateSeasonSeries` da los mismos hechos y resultado sin capturar las instantáneas del mapa, y su tipo no las tiene. La probabilidad de victoria (plan 37) tampoco las captura.
- Cada registro guarda `versions` (`sim` y `content`). `season.seriesSummary` lee las líneas de `match.ended` del registro, sin simular.
- **Instantáneas del mapa: se guardan.** No se pueden derivar de los `match.event`: los tiempos de hechizos, definitivas y reapariciones solo existen en el estado de la simulación. La serie del usuario guarda en su registro `timeline` (hechos de partido y mapa por minuto) en vez de `human`.

### Decisión 4: dispatcher y `useCoreQuery` tipados por catálogo

- `createDispatcher(catalogs, handlers)` recibe los catálogos de contratos. `handlers` es un tipo mapeado: cada kind del catálogo, con su payload inferido de Zod, y ninguno de más. Se quitan los dos `any` de `dispatcher.ts:19,28` y el de `host.ts:71`.
- Las vistas se declaran en contratos como un mapa de tipos `QueryViews` (`"season.overview": SeasonOverview`…). El handler de una consulta debe devolver esa vista o `QueryRejection`.
- En el renderer, `useCoreQuery` y `useCoreQueries` toman el kind y deducen params y vista del mapa; `useCoreCommand(módulo)` solo acepta los kinds del catálogo de ese módulo (`ModuleCatalogs` en contratos). Desaparece el genérico de `useCoreQuery<View>` y `useCoreQueries<View>`, que estaba escrito a mano en 31 sitios (#722).
- Las vistas no se validan con Zod en runtime: el núcleo es de confianza y algunas vistas son grandes. Alternativas en [P4](#p4-tipos-del-dispatcher-y-de-las-vistas).

### Persistencia (`packages/persistence`)

Paquete nuevo, solo para el `utilityProcess`. El núcleo sigue sin `fs`: el host pasa el resultado del dispatcher a la persistencia.

| Tabla | Contenido |
| --- | --- |
| `meta` | `schema_version`, `game_version`, `content_version`, `sim_version` y fecha del juego |
| `content` | La copia del contenido de la carrera, en el JSON del estado: conserva el orden de claves, que el núcleo usa al recorrer algunos objetos |
| `facts` | `position` (clave primaria), `type` y el hecho con los bytes de `encodeFact` |
| `state` | Una fila: posición, estado serializado y último comando (`expectedPosition`, clave y hechos) para el reintento |
| `series` | Una fila por registro de serie (id y registro), escrita al jugarse la serie; el estado guarda solo su orden (#727) |
| `projections_*` | Historial, estadísticas de jugadores y equipos, head-to-head y trayectoria. Se rehacen desde `facts` |

- **Flujo de un comando:** dispatcher puro, después `BEGIN IMMEDIATE`, hechos, estado, `COMMIT` y por último la respuesta. Si la escritura falla, la sesión en memoria vuelve al estado anterior.
- **Estado:** guardarlo entero en cada comando no cabía en 50 ms: al final del año eran 5,9 MB y 96 ms en el p95 ([medidas](#7-medidas-720)). Desde #727, los registros de las series, que son la mayor parte, van a la tabla `series` y se escriben solo al jugarse; el estado guarda la temporada sin el contenido ni los registros, y la serie del usuario sin su contenido. Al leerlo, la carrera pone su copia del contenido.
- **Formato del estado** (`core/career/state-json.ts`): JSON con `Map`, `Set` y `undefined` como etiquetas (`$map`, `$set`, `$undefined`). Conserva el orden de claves y de entradas, así que un estado leído se escribe con los mismos bytes. No es canónico como los hechos: ordenar las claves cambiaría el orden en que el núcleo recorre algunos objetos. Rechaza lo que JSON cambiaría sin avisar (funciones, clases, `NaN`).
- **Ids de serie sin año:** el id de una serie no lleva el año, así que en una segunda temporada repetiría los de la primera y su fila de `series` pisaría la anterior. **Resuelto en #1429** con el año en la clave de la fila, sin tocar ids, hechos ni goldens: el guardado que cierra una temporada mueve sus filas a `<año>:<id>` (esquema v13); el host las comprueba todas, exige las de cada temporada desde la primera que cuentan los hechos (`firstSeason`, #1835) y el núcleo solo lee las de la temporada en juego ([plan 14 §7](14-carrera.md#7-segunda-temporada-1429)).
- **Ficheros:** `userData/careers/<id>.sqlite`. El id lo genera el host y el renderer solo lo nombra (P9).
- **Migraciones:** SQL numerado por `schema_version` y funciones puras de estado por versión. Una base más nueva que la app no se abre.
- **Reinicio del núcleo:** una sesión de carrera perdida se reabre con `career.load` (plan 04).

**Hecho en #729:**

- La sesión `career` del host guarda cada comando aceptado en `userData/careers/<id>.sqlite` antes de responder. Main pasa la carpeta y la versión de la app al `utilityProcess` como argumentos.
- El id es un UUID que genera el host; `career.created` lo lleva, así el renderer lo conoce sin rutas. El esquema solo admite letras, números, `-` y `_` (hasta 64), así que `/`, `\` y `..` dan `invalid-command`.
- `career.load { id }` es un comando del catálogo de la sesión (`careerSessionCommands`), no del núcleo: lo responde el host leyendo el fichero. Solo vale en una sesión sin carrera (si no, `wrong-action`); un id sin fichero da `unknown-career`. Responde la posición guardada sin hechos, y la sesión recupera el último comando para el reintento (P3).
- Una carrera tiene una sola sesión: si otra sesión la carga, la anterior se cierra y sus mensajes dan `unknown-session`.
- Un fichero que no se puede leer o escribir lanza un error y el `utilityProcess` se reinicia; `career-too-new` llega con #730; `career-damaged` y `save-failed`, con el plan 28.
- La fecha del juego de `meta` es el último día jugado (o el día abierto), como fecha ISO.

**Hecho en #730:**

- **Migraciones** (`packages/persistence/schema.ts`): `MIGRATIONS[0]` lleva de v1 a v2, y así. Cada una tiene su SQL y, si cambia la forma del estado o de la copia del contenido, una función pura que reescribe su JSON (la del contenido llega con #901; la v4 añade a la copia las reglas de #904, sin las que una carrera vieja no acaba sus partidas). `SCHEMA_VERSION` es 1 más el número de migraciones.
- Al abrir, se aplican las que faltan en una sola transacción: si una falla, el fichero queda como estaba. Abrir una carrera ya migrada no escribe nada.
- Una carrera nueva se crea con el SQL v1 más el de cada migración, así que tiene el mismo esquema que una migrada.
- Una migración publicada no se edita. Al añadir una, se congela una carrera de la versión que deja en `test/fixtures/schema-v<N>.sql`; un test abre cada una con el esquema actual y otro, en el host, la juega un día, la cierra y la reabre (#968). Se garantizan los formatos desde la v2: la v1 es de juguete y no tiene temporada. Un test mata el proceso en cada escritura de crear, guardar, copiar, exportar, restaurar, importar y migrar (#975).
- **Carrera más nueva que la app:** si su esquema o su `sim_version` son mayores, `career.load` responde `career-too-new` y no escribe nada.
- **Subida de la simulación:** si la carrera se guardó con otro `sim_version`, `career.load` emite `career.upgraded` (versión de antes, la nueva y la de la app) tras su último hecho, lo guarda y lo devuelve en la respuesta. La carrera sigue con las reglas nuevas; sus hechos anteriores no cambian. `meta.sim_version` y `versions.sim` del estado pasan a la nueva.
- La subida cuenta como el último comando: reintentar el comando anterior a ella da `stale-position`.

**Hecho en #731:**

- `projectFacts` (`core/career/projections.ts`) pliega solo `season.created`, `match.ended`, `competition.seriesRecorded` y `competition.stageFinished`. Da, por temporada: el **palmarés** (campeón de cada competición: el primero de su última fase), las **estadísticas** por jugador y campeón (partidas, victorias, K/D/A, oro, daño, participación, visión, nota y segundos, como sumas) y el **head-to-head** por pareja de equipos (series y games). Una serie sin temporada (draft rápido) no cuenta.
- Tablas `projections_honours`, `projections_players` y `projections_head_to_head`, más `projections_meta` con la versión del pliegue, la posición y el contexto (año y última fase de cada competición). Cada guardado suma las filas de sus hechos en su misma transacción. Las pantallas consultan las filas que necesitan. Solo los tests leen el conjunto completo con `readProjections(db)` (#1754).
- **Fuera de las migraciones:** son una caché de los hechos. Al abrir, si faltan (un fichero de #729) o su versión no es la del código, se borran y se rehacen desde `facts`, de 1.000 en 1.000 hechos y en una sola transacción (#1837). Cambiar el pliegue es subir `PROJECTIONS_VERSION`, sin migración.
- **Copias, exportar e importar:** la copia mensual y la exportación las llevan tal cual. Al importar no se comparan con el esquema ni se fían: se borran en la copia ya comprobada y se rehacen al abrirla.
- Medido el 02-12 con la carrera real del bench (T1, semilla 9): sumar las proyecciones de un comando cuesta 0,13 ms de mediana y 0,67 ms en el p95; rehacer las de un año entero al abrir, unos 115 ms.
- **Lecturas selectivas (#1166):** `career.headToHead`, `career.playerRecords` y `career.trajectory` leen solo sus filas (`store.headToHead`, `store.playerStats`, `store.trajectoryRows`), con `WHERE` por año y equipos o por jugador. Índice `projections_players_by_player` (la caché, sin migración: `PROJECTIONS_VERSION` pasa a 3 y se rehacen al abrir). Antes cada consulta leía y validaba las cuatro tablas enteras.
- **Estadísticas pro (plan 42, E5, #1333):** `projections_players` guarda las sumas `StatSums` por (año, competición, jugador, rol, campeón), más `participation` y `rating`; `projections_teams`, nueva, las `TeamStatSums` por (año, competición, equipo). El pliegue de cada `match.ended` está en `packages/core/stats/sums.ts`. El rol sale de la posición en `players` (azul en orden de rol, después rojo). Cada game cuenta en la competición del `competition.seriesRecorded` que lo sigue: hasta entonces sus sumas esperan en el contexto (`pending`), así que da igual cómo se corten los comandos. Una fuente nueva de games (scrims, plan 20) tiene que registrar su propia serie o filtrarse en el pliegue. Un `match.ended` antiguo suma lo básico, pero no el detalle (`detailedGames`, línea, CS). El pliegue no estima nada: los guardianes de un game simulado los estima la simulación desde la visión y los escribe en `match.ended` (#1374). Una línea sin guardianes no suma muestra (`wardGames`), así que se ve «—», nunca 0. Sin las diez líneas, el game no da rol ni marcas de línea. `PROJECTIONS_VERSION` pasa a 4 y las tablas se rehacen al abrir; un test fija sus columnas junto a la versión, para que cambiar una obligue a subirla.
  - Medido el 10-12 con la carrera real del bench (T1, semilla 9), en el portátil con carga 7–14: 6.623 filas de jugador (0,73 MB más 0,25 MB del índice por jugador) y 96 de equipo (4 KB) por año. Las dos tablas son `WITHOUT ROWID`: ahorran el índice de la clave (≈ 17 % del espacio de jugadores). Rehacer las proyecciones de un año al abrir (12-12, mismo portátil con carga ≈ 1,5, carrera de `measureCareer`): 236 ms de mediana (leer los hechos, 62 ms; plegar, ≈ 120 ms), frente a 107 ms en `main` sin las sumas pro. El p95 de guardar un comando (`season-size.bench`) sube ≈ 1 ms: de 17,5–25,5 a 18,4–26,3 ms según el tipo de comando.

- **Historial ([plan 27 §3.2](27-historial.md#32-proyecciones-nuevas), #1716).** La caché v6 (la v5 añadió el [ranking](51-ranking-mundial.md)) añade `projections_placings`, `projections_rosters` y `projections_moves`. `projections_honours` guarda también la posición del cierre y el MVP de la final. Cada retirado conserva la posición del hecho colectivo del [plan 16](16-regens-y-retiradas.md), con una fila por persona.
  - En Windows, abrir y reconstruir un año con la caché invalidada tardó 441 ms de mediana al terminar cada una de las tres carreras de `measureCareer` (T1, semilla 9) y 297 ms al repetir tres veces sobre una copia. En el bench aislado, el p95 de guardado superó los 50 ms al cerrar el día (58,1 ms) y a mitad del día (61,3 ms).
- **Títulos por split ([plan 27](27-historial.md#32-proyecciones-nuevas), #1722).** La caché v9 añade `projections_titles` y separa por split `projections_rosters`, que suma también nota, kills, muertes y asistencias. `projections_honours` no cambia.
- **Correo ([plan 56](56-correo-del-manager.md#hecho-en-2122), #2122).** La caché v10 añade `projections_mail`: una fila por mensaje cerrado, con las posiciones de sus hechos. Es la única que también borra: si un asunto se vuelve a abrir, su fila se va.
- **Managers de la IA ([plan 52](52-ia-de-los-clubes.md#45-relevo-cuando-el-usuario-cambia-de-club), #1762).** La caché v7 añade `projections_managers` (quién llega a cada club y quién se va) y la posición del cierre en `projections_placings`, para saber quién dirigía al equipo.

## 4. Entregables

Un issue por fila, milestone «Fase 5 — Carrera v1». El usuario aprobó el troceado el 29-11.

| Issue | Entregable | Cierra | Depende de |
| --- | --- | --- | --- |
| [#720](https://github.com/nbfrodri/riftlegends/issues/720) | `perf(career)`: medir hechos por serie y por año real, y el coste de guardar el estado | D5 | |
| [#721](https://github.com/nbfrodri/riftlegends/issues/721) | `refactor(contracts)`: dispatcher tipado por catálogo y mapa `QueryViews` | T1, T2, E3 | |
| [#722](https://github.com/nbfrodri/riftlegends/issues/722) | `refactor(desktop)`: `useCoreQuery` y `useCoreCommand` tipados por kind | T3, T4 | #721 |
| [#723](https://github.com/nbfrodri/riftlegends/issues/723) | `refactor(core-host)`: sesión con módulo y enrutado sin prefijos ni `claims` | E1, E2, E4, E6 | #721 |
| [#724](https://github.com/nbfrodri/riftlegends/issues/724) | `refactor(competition)`: `season.seriesSummary` y `season.matchView` en vez de `series` opcional | E5 | #723 |
| [#726](https://github.com/nbfrodri/riftlegends/issues/726) | `feat(competition)`: hechos compactos de las series de la IA y timeline regenerable | D1, D3, D4 | #720, #724 |
| [#725](https://github.com/nbfrodri/riftlegends/issues/725) | `feat(persistence)`: paquete, esquema v1 y transacción de un comando | P1, P3, P4 | |
| [#727](https://github.com/nbfrodri/riftlegends/issues/727) | `feat(career)`: serialización del estado de ida y vuelta | P5 | #726 |
| [#728](https://github.com/nbfrodri/riftlegends/issues/728) | `feat(career)`: módulo `career` con `career.create` y los comandos de temporada | C1 a C4 | #723, #726 |
| [#729](https://github.com/nbfrodri/riftlegends/issues/729) | `feat(core-host)`: guardar y reabrir la carrera (`career.load`) | P2, P6, P9, D2 | #725, #727, #728 |
| [#730](https://github.com/nbfrodri/riftlegends/issues/730) | `feat(persistence)`: migraciones y subida de versiones | P7, P8 | #729 |
| [#731](https://github.com/nbfrodri/riftlegends/issues/731) | `feat(career)`: proyecciones de palmarés, estadísticas y head-to-head | R1, R2 | #729 |

Los issues #720 a #724 y #726 sirven ya a la temporada de exhibición y al torneo; se pueden hacer antes del resto. #721 a #724 no cambian hechos ni la versión de la simulación; #726 sí cambia los hechos que emite `season.playDay`.

## 5. Preguntas para el usuario

Resueltas el 29-11: ver la [sección 6](#6-decisiones-del-usuario-29-11-2026).

### P1. Un módulo `career`

| Opción | A favor | En contra |
| --- | --- | --- |
| **A. Un módulo `career` con un estado y una posición** que compone temporada, mercado, staff y finanzas | Atomicidad sin esfuerzo: un comando, una transacción. Un solo `expectedPosition`. Encaja con ADR 0003 | El estado crece; hay que mantener los submódulos pequeños |
| B. Un módulo por sistema, cada uno con su secuencia de hechos | Módulos independientes | Un día que juega y paga necesita una transacción entre módulos; varias posiciones que reintentar |
| C. Un estado con una secuencia de hechos por sistema | Hechos agrupados por sistema | Dos órdenes que conciliar al reabrir; sin ventaja real |

**Recomendación: A.** Es lo que ya hace `season-human.ts` con el draft, y es la única que da atomicidad sin código extra en el host.

### P2. Enrutado del host

| Opción | A favor | En contra |
| --- | --- | --- |
| **A. Módulo por sesión**: `open` dice el módulo y el kind se busca solo en su catálogo | Sin prefijos ni `claims`; los kinds del draft valen igual en todos los modos; el renderer ya abre una sesión por modo | Cambia `open` y su contrato |
| B. Mapa global kind → módulo con test de dueño único (lo que pedía la auditoría) | `open` no cambia | El flujo de draft de la serie del usuario necesitaría kinds propios (`season.draft.pick`…) o seguir con `claims`, y las pantallas del draft tendrían que saber en qué modo están |

**Recomendación: A.** Cumple lo que buscaba la auditoría (cada kind, un dueño, comprobado por test) sin duplicar el flujo de draft. En las dos opciones, `series.summary` y `match.view` con `series` se separan en kinds propios.

### P3. Detalle de las series

| Opción | A favor | En contra |
| --- | --- | --- |
| A. Guardar todos los hechos de todas las series | Fiel al ADR; nada se vuelve a simular | 254 MB de fichero por año (medido en #720); las instantáneas del mapa tendrían que pasar a hechos |
| B. Volver a simular, atado al `sim_version` de la carrera | Casi nada en disco | Con cada subida de `SIM_VERSION` se pierde el detalle de todas las series anteriores, también el resumen y las estadísticas si salen de la repetición |
| **C. Mixto**: hechos compactos de todas las series (15 KB por game, medido), timeline completo de las del usuario y timeline de la IA regenerable solo con las mismas versiones | Resumen, estadísticas y palmarés nunca se pierden; 58 MB de fichero por año | Tras actualizar, la repetición minuto a minuto de una serie de la IA antigua no está disponible |

**Recomendación: C**, con #720 como comprobación: A habría valido con unos 30 MB por año comprimido. La medición lo descarta: comprimido ocuparía 20 MB, pero P6 guarda los hechos sin comprimir y el fichero llega a 254 MB. La pregunta concreta: **¿aceptas que tras una actualización no se pueda ver minuto a minuto una serie antigua de la IA, si su resultado, draft y estadísticas siguen ahí?**

### P4. Tipos del dispatcher y de las vistas

| Opción | A favor | En contra |
| --- | --- | --- |
| **A. Tipos mapeados desde los catálogos y un mapa de tipos de vistas** | Errores al compilar; sin coste en runtime; quita los `any` | Las vistas no se comprueban en runtime |
| B. A más esquemas Zod de las vistas, validados en los tests | Detecta vistas mal formadas | Mucho esquema nuevo para un núcleo de confianza |

**Recomendación: A.** Las vistas ya son tipos en contratos; basta con atarlos a su kind.

### P5. Qué se guarda fuera de la carrera

¿El torneo y la temporada de exhibición se guardan en disco? **Recomendación: no en la Fase 5.** Siguen en memoria, como ahora; si hace falta, el plan 28 lo añade con el mismo paquete.

### P6. Formato de los hechos en disco

| Opción | A favor | En contra |
| --- | --- | --- |
| **A. JSON canónico en `TEXT`** | Mismos bytes que los goldens; se lee con cualquier visor de SQLite | Ocupa más |
| B. MessagePack o JSON comprimido | Menos disco | Otra librería y menos depuración |

**Recomendación: A**, y revisarlo solo si la medición de #720 lo pide.

## 6. Decisiones del usuario (29-11-2026)

El usuario acepta las seis recomendaciones.

| Pregunta | Decisión |
| --- | --- |
| P1 | Un módulo `career` con un estado y una posición que compone temporada, mercado, staff y finanzas |
| P2 | Cada sesión nombra su módulo al abrirse, sin prefijos, `params` ni `claims`. `series.summary` y `match.view` con `series` pasan a `season.seriesSummary` y `season.matchView` |
| P3 | Opción mixta: hechos compactos de todas las series, timeline completo de las del usuario y timeline de la IA regenerable solo con las mismas versiones. Se acepta perder el minuto a minuto de las series antiguas de la IA tras subir la simulación |
| P4 | Handlers y vistas tipados desde los catálogos, sin Zod en runtime para las vistas |
| P5 | Torneo y exhibición siguen en memoria en la Fase 5 |
| P6 | Hechos en JSON canónico en `TEXT` |

## 7. Medidas (#720)

Una temporada real IA contra IA (semilla 9, seis ligas, First Stand, MSI y Worlds, `SIM_VERSION` 22), escrita como la guardaría la carrera: un `BEGIN IMMEDIATE` por comando con sus hechos y el estado entero, en WAL con `synchronous=FULL`. Portátil del usuario, 29-11-2026. Se repite con `RIFT_BENCH=1 pnpm exec vitest run --project desktop season-size.bench --maxWorkers=1 --silent=false` (unos 8 min con las 3 pasadas de #1416 y el crecimiento; `--silent=false` muestra las cifras). Desde #1161 los corre solos el workflow `bench.yml`, cada semana.

| Medida | Con timeline (opción A) | Sin timeline (opción C) |
| --- | --- | --- |
| Hechos del año | 199,8 MB (283.320 filas) | 39,5 MB (138.408 filas) |
| Fichero SQLite al final | 254,1 MB | 58,3 MB |
| Comprimido con gzip (por comando) | 20,1 MB | 5,1 MB |
| Por serie (media) | 205,8 KB | 40,5 KB (la peor, 76 KB) |
| Por game (media) | 75,6 KB | 14,9 KB |
| Guardar un comando (estado y hechos), mediana y p95 | 61 y 99 ms | 53 y 96 ms |

Año: 163 días de partido, 164 comandos, 994 series y 2.706 games.

| Estado | Medida |
| --- | --- |
| Estado al final del año, sin la copia del contenido | 5,9 MB; la mayor parte son los registros de las series |
| Copia del contenido (tabla `content`, una vez) | 3,5 MB |
| Serializar el estado, mediana, p95 y peor | 28, 54 y 102 ms |

Qué cambia respecto a las estimaciones:

- **Un game compacto ocupa 15 KB, no 5 KB.** Los goldens usan el contenido ficticio. Con el real, `ai.decided` pesa 22,3 MB, el 56 % de los hechos compactos; le siguen `match.ended` (5,2 MB) y `draft.picked` y `draft.banned` (2,8 MB cada uno).
- **La opción C se confirma.** A ocupa 254 MB por año en el fichero.
- **El estado no puede guardarse entero en cada comando.** La mitad de los comandos ya pasa de 50 ms. Se parte en tablas en #727.

Desde #726 la temporada ya emite solo los hechos compactos, así que el bench mide un solo fichero; la columna «Con timeline» queda como medida de #720. Medida del 01-12 (`SIM_VERSION` 28): 992 series y 2.678 games, 39,1 MB de hechos (137.004 filas), estado final de 6,0 MB.

Con el estado partido (#727, 01-12): al final del año, la fila del estado ocupa 1,2 MB y las filas de las series, 4,9 MB. Serializar cuesta 10 ms de mediana y 15 ms en el p95; guardar, 12 y 19 ms. El bench juega cada día entero; la app lo juega por lotes, y mientras el día está abierto el estado guarda también sus hechos y sus series.

Como en la app (#729, 02-12): carrera real con T1 (semilla 9), días por lotes de dos series y la serie del usuario drafteada comando a comando, guardada con el `careerSnapshot` del host y el paquete de persistencia. Guardar (serializar y escribir), mediana y p95:

| Comando | Guardados | Mediana | p95 |
| --- | --- | --- | --- |
| Lote que deja el día a medias | 357 | 17,5 ms | 25,1 ms |
| Lote que cierra el día | 164 | 15,9 ms | 22,6 ms |
| Empezar o simular la serie del usuario | 41 | 9,2 ms | 18,9 ms |
| Cada comando del draft y de los games | 1.550 | 8,9 ms | 15,5 ms |

Serializar es la mayor parte (p95 de 14 a 21 ms). Con el portátil cargado por otros procesos (carga 10) el p95 sube a 60–100 ms; con poca carga cumple con margen.

Con WAL y `synchronous=FULL` (#845, 03-12, desde #857): misma carrera, portátil en reposo (carga 1,5), dos pasadas iguales. Para comparar, la misma máquina con el diario por defecto (rollback):

| Comando | WAL: mediana | WAL: p95 | Rollback: p95 |
| --- | --- | --- | --- |
| Lote que deja el día a medias | 28,5 ms | 43,8 ms | 48,6 ms |
| Lote que cierra el día | 28,4 ms | 40,2 ms | 43,3 ms |
| Empezar o simular la serie del usuario | 17,2 ms | 35,2 ms | 68,8 ms |
| Cada comando del draft y de los games | 17,7 ms | 29,4 ms | 34,2 ms |

- **WAL cumple y es más rápido que rollback**, sobre todo en el peor caso (rollback no cumple en la serie). Escribir cuesta de 15 a 22 ms en el p95, y serializar, de 16 a 25 ms.
- **Las cifras son más altas que las del 02-12** también con rollback, así que la diferencia es de la máquina, no de WAL. El margen es corto: el lote a medias queda a 6 ms del límite.
- Con carga 9 (otros procesos), el p95 sube a 94–141 ms; serializar, que no depende del diario, sube igual.

Presupuestos que comprueba `season-size.bench`:

| Presupuesto | Límite | Hoy |
| --- | --- | --- |
| Fichero de un año real con hechos compactos | 64 MB | 30,9 MB desde #1750 ([abajo](#lo-que-nadie-lee-1332-1750)), cumple |
| Guardar un comando (serializar y escribir estado y hechos), p95 | 50 ms | 19 ms desde #727 (60 ms antes, con el estado entero), cumple; en la carrera, 25 ms en el peor tipo de comando (#729) y 44 ms en WAL el 03-12 (#845). Se juzga sobre 3 pasadas desde #1416 (abajo) |

#### Lo que nadie lee (#1332, #1750)

Mismo año (semilla 9: 163 días, 990 series y 2.704 games), 28-12, `SIM_VERSION` 88. La simulación guarda más de cada game (plan 42) y las series de la IA dejan de guardar lo que nadie lee. El fichero queda en la mitad.

| Medida | Antes (87) | Con las marcas del plan 42 | Con las marcas y sin lo que nadie lee |
| --- | --- | --- | --- |
| Fichero | 59,2 MB | 66,4 MB | **30,9 MB** |
| Hechos | 41,7 MB (138.298 filas) | 46,1 MB (138.298) | 20,1 MB (78.810) |
| `match.ended` | 6,6 MB | 11,0 MB | 11,0 MB |
| Filas de las series | 6,3 MB | 10,5 MB | 4,6 MB |
| Guardar un día de la temporada, p95 (mediana de 3 pasadas) | 48,3 ms | 14,7 ms | 16,9 ms |

- **Las filas de las series** copiaban entera cada línea de `match.ended`. Ahora guardan solo los diez campos que leen el resumen, la ficha del equipo, el historial de picks y la comprobación al repetir una serie (`recorded-games.ts`). Las filas ya guardadas se leen igual.
- **Las series de la IA** ya no guardan `ai.decided`, `ai.sideDecided` ni el `pool`: eran 26 MB de hechos al año. La serie que juega el usuario no cambia; la que simula se guarda como una de la IA.
- **Los tiempos de guardar no se comparan entre sí:** el portátil estaba cargado, y más en la primera medida. En la carrera, la última da de 17,5 a 25,3 ms según el comando y 41,8 ms tras cuatro games de un Bo5.

#### Cómo se juzga el p95 de guardar (#1416)

**El bench juega 3 veces el mismo año y la misma carrera, y juzga la mediana de los p95 de las 3 pasadas** (`judgeRounds` en `save-p95.fixtures.ts`). El límite de 50 ms no cambia. La carrera es determinista, así que cada pasada hace el mismo trabajo; lo que cambia entre pasadas es la máquina (otros procesos y el disco del runner).

| | Antes | Desde #1416 |
| --- | --- | --- |
| Pasadas | 1 | 3 (la temporada y la carrera) |
| Qué se compara con 50 ms | El p95 de esa pasada | La mediana de los 3 p95 |
| Qué lo tumba | Una racha de ruido en cualquier momento | Un guardado lento en 2 de las 3 pasadas |
| Qué imprime | p95 y desglose (serializar y escribir) | Lo mismo de la primera pasada, el p95 de cada pasada y el juzgado |
| Tiempo del bench | ≈4 min | ≈8 min (+35 s por pasada de la temporada, +75 s por pasada de la carrera) |

- **A favor:** una pasada ruidosa ya no decide, y la cifra juzgada es un p95 real de una pasada, no un mínimo optimista. Cada pasada se imprime, así que la dispersión queda a la vista.
- **En contra:** un ruido que dure toda la ejecución (las 3 pasadas) sigue pasando el límite. Si es del disco, desde #2050 esa ejecución no se juzga ([abajo](#el-disco-del-runner-2050)). El disco de verdad se sigue midiendo: el `fsync` cuenta en cada pasada.
- **Medido el 12-12 en el portátil** (peor tipo de comando de la carrera, o la temporada si es peor; «antes» es la primera pasada, que es lo que medía el bench):

  | Ejecución | Antes | Por pasada | Juzgado | Veredicto antes / ahora |
  | --- | --- | --- | --- | --- |
  | Reposo 1 (carga 2–8) | mid-day 42,1 | 42,1, 55,3, 42,2 | 42,2 | cumple / cumple |
  | Reposo 2 | temporada 60,9 | 60,9, 30,8, 28,4 | 30,8 (mid-day 46,8) | falla / cumple |
  | Reposo 3 | mid-day 44,7 | 44,7, 58,0, 48,2 | 48,2 | cumple / cumple |
  | 4 procesos de CPU (carga 7–15) | mid-day 123,6 | 123,6, 97,3, 111,4 | 111,4 | falla / falla |
  | 4 procesos de CPU | mid-day 91,8 | 91,8, 103,3, 97,9 | 97,9 | falla / falla |
  | 4 procesos de CPU | mid-day 100,6 | 100,6, 99,9, 86,5 | 99,9 | falla / falla |

  En reposo, las pasadas sueltas de 55, 58 y 61 ms ya no tumban el bench. Con carga sostenida falla siempre, y lo que más sube es serializar (p95 de 19–20 a 62–81 ms; escribir, de 23–29 a 35–48 ms): es la CPU de la máquina, no el disco ni el código. El margen en reposo es corto en este portátil (el lote a medias, de 42 a 48 ms).
- **Descartado:** quedarse con la pasada más rápida o con el mínimo de cada comando (oculta latencias reales del disco); medir en un disco de memoria (deja de medir el `fsync`, que es la mitad del guardado); contar trabajo en vez de tiempo (el presupuesto protege lo que espera el jugador, que es tiempo).

**Copia mensual (V2 del plan 28, `backups.bench`, #1200).** Con `backup()`, el peor comando durante la copia de 64 MB iba de 470 a 650 ms más lento en el runner de `bench.yml` (límite 100 ms): el `fsync` del comando esperaba a que el disco escribiera la copia. Con la instantánea del worker escrita en partes de 1 MB sincronizadas, 5 ejecuciones del 10-12 dieron 3,7, 6,0, 6,1, 63 y 114 ms. La de 114 ms coincidió con un disco en el que guardar sin copia tenía un p95 de 190 ms. En #1470, una copia de unos 66 MB en `/dev/shm` añadió 142 MB de memoria, unas dos veces el tamaño del fichero. Medido con el pico del kernel (#1417), la copia sola son unas 1,05 veces; el resto era basura de los comandos durante la copia.

### Crecimiento en varias temporadas (#982)

Medida anterior a #1750, que deja cada temporada en la mitad ([medida](#lo-que-nadie-lee-1332-1750)).

`season-size.bench` encadena 5 temporadas reales IA contra IA (semillas 9 a 13) en un mismo fichero, con las mismas tablas de arriba. Lo corre `bench.yml` cada semana. El núcleo aún no encadena temporadas (Fase 6), así que cada una es una temporada nueva cuyos hechos y series siguen a los anteriores; el estado guarda solo la abierta, como si las cerradas no se compactaran. No incluye las proyecciones ni la copia del contenido (3,5 MB). Medido el 08-12-2026 (`SIM_VERSION` 32) en el runner de `bench.yml`, sin carga; los tiempos del portátil, cargado (carga 18), salieron de 112 a 193 ms al guardar y no valen.

| Temporadas | Fichero | Hechos | Series | Estado | Copias (×5) | Guardar, p95 | Abrir |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 53,9 MB | 45,9 MB | 5,7 MB | 1,2 MB | 270 MB | 20,6 ms | 16 ms |
| 2 | 105,8 MB | 92,0 MB | 11,4 MB | 1,2 MB | 529 MB | 23,8 ms | 27 ms |
| 3 | 158,3 MB | 138,8 MB | 17,2 MB | 1,2 MB | 792 MB | 24,4 ms | 40 ms |
| 4 | 210,0 MB | 184,8 MB | 22,9 MB | 1,2 MB | 1,05 GB | 22,9 ms | 55 ms |
| 5 | 262,0 MB | 231,0 MB | 28,6 MB | 1,2 MB | 1,31 GB | 20,7 ms | 68 ms |

- **Crece en línea recta: unos 52 MB por temporada.** Los hechos son el 88 % del fichero; las series, el 11 %; el estado no crece. Extrapolando, 10 temporadas son unos 520 MB y, con las 5 copias (3 mensuales, la de antes de restaurar y la de antes de migrar), unos 2,6 GB en disco.
- **Guardar no depende del tamaño** (p95 de 21 a 24 ms, dentro del límite de 50 ms): cada comando escribe solo sus hechos y el estado. **Abrir crece con las filas**, de 16 a 68 ms en 5 temporadas, porque la medida lee las series y cuenta los hechos.
- **Presupuesto (#1452, decisión del usuario del 30-12):** las temporadas cerradas se quedan enteras y cada una añade menos de 64 MB al fichero. Lo comprueba este bench: con las mismas semillas el fichero mide siempre lo mismo. Las copias van [comprimidas](#copias-comprimidas-1452).
- **Memoria de la copia mensual (#1417, medido el 16-12 con el pico del kernel):** unas 1,05 veces el fichero, no 2: 73 MB con 65 MB y 268 MB con 262 MB (5 temporadas). Los 142 MB de #1470 incluían la basura de los comandos durante la copia. Exportar suma hasta unos 64 MB más por el gzip. Con 10 temporadas serían unos 550 MB; se acepta y lo vigila `backups.bench` (V3 del plan 28).

### Copias comprimidas (#1452)

Medido el 30-12 con una copia de una carrera real de dos temporadas (`SIM_VERSION` 88), en el portátil y con otras tareas en marcha (carga de 13 a 22). Mediana de tres pasadas; la memoria es el pico del kernel, de la menor a la mayor.

| | Antes | Ahora |
| --- | --- | --- |
| Tamaño de una copia | 73,8 MB | 16,5 MB |
| Las cinco copias | 369 MB | 83 MB |
| Copia mensual, de la lectura al disco | 0,9 s | 2,8 s, con la comprobación |
| Memoria extra de la copia mensual | 74 a 82 MB | 33 a 114 MB |
| Comprimir una copia de seguridad ya escrita | no se hacía | 3,0 s y 13 a 31 MB |
| Descomprimir al restaurar | no se hacía | 1,0 s |

Con los benches, el mismo día: cinco temporadas suman 142,7 MB, unos 28 MB cada una, y sus cinco copias, 159 MB en vez de 713. `backups.bench` da +110 MB de memoria con una carrera de 74 MB y +306 MB con una de 270 MB, dentro de sus límites (124 y 370 MB). Frente a las 1,05 veces de #1417 son unos 35 MB más, que no crecen con la carrera.

El tiempo de más no lo espera nadie: ningún comando se detiene por la copia, y al restaurar solo cuenta la última fila. `backups.bench` anota el tamaño, el tiempo y la memoria, y exige que la copia ocupe menos de la mitad que la carrera, además de V2 y V3.

### Abrir una carrera larga (#1966)

Medido el 23-12 con una carrera real de T1 (semilla 9) jugada diez temporadas de verdad, cada una hasta su última parada, en el portátil con otras tareas en marcha (carga 4 a 13). En milisegundos. «En frío» es la primera apertura tras encender: el fichero no está en la memoria del sistema.

Qué costaba, antes del cambio (una pasada):

| Parte | 1 temporada (86 MB) | 2 (162 MB) | 5 (382 MB) | 10 (758 MB) |
| --- | --- | --- | --- | --- |
| Leer el fichero del disco, de principio a fin | 115 | 198 | 402 | 776 |
| `quick_check` en frío | 469 | 944 | 2.330 | 4.574 |
| `quick_check` en memoria | 70 | 82 | 277 | 588 |
| Contar los hechos | 16 | 22 | 76 | 144 |
| Leer las filas de las series | 30 | 25 | 67 | 180 |
| JSON de las series cerradas | 0 | 187 | 835 | 3.257 |
| JSON del contenido, del estado y de las series en juego | 258 | 264 | 287 | 501 |
| Zod de todo | 97 | 157 | 136 | 328 |
| Reconstruir el estado y leer los movimientos | 7 | 12 | 8 | 13 |
| Solo al restaurar o importar: posición de cada hecho | 160 | 563 | 970 | 2.289 |
| Solo al importar o tras cambiar de versión: rehacer las proyecciones | 307 | 1.672 | 3.800 | 3.719 |

Lo que crecía era leer el disco página a página y el JSON de las series cerradas. Zod no: lo domina el contenido. Abrir la lista de «Copias» de una carrera normal cuesta 3 a 8 ms, porque solo lee la `meta`; en ironman la lee entera.

Antes y después, medianas (cinco pasadas al abrir, tres al restaurar):

| | 1 temporada | 2 | 5 | 10 |
| --- | --- | --- | --- | --- |
| Abrir en frío | 749 → 434 | 1.543 → 589 | 6.717 → 1.025 | 6.790 → 2.139 |
| Abrir otra vez | 427 → 422 | 635 → 502 | 2.356 → 886 | 2.416 → 1.379 |
| Abrir por primera vez tras el cambio | 1.193 → 666 | 1.493 → 866 | 5.155 → 1.983 | 6.457 → 3.615 |
| Restaurar | 1.337 → 1.519 | 5.424 → 3.038 | 11.442 → 5.899 | 12.840 → 9.341 |

- **Repetido tras la revisión**, con más carga (7 a 10, frente a 3,5 a 10,5): en frío, 583, 793, 1.403 y 2.287 ms; otra vez, 450, 651, 1.065 y 1.508; restaurar, 2.155, 3.449, 6.461 y 11.754.
- **Qué queda por temporada cerrada:** unos 100 ms, casi todo `quick_check` (unos 55), contar los hechos y leer las series para comparar su huella. Bajar de ahí exige dejar de leer todo el fichero al abrir, y eso cambia L6 del [plan 28](28-gestor-de-carreras.md).
- **Restaurar sigue creciendo con la carrera**, casi 1 s por temporada con la máquina libre: copia el fichero dos veces y coteja cada hecho (#1551). Lo que era repetido lo quita [#1978](#restaurar-una-carrera-larga-1978). Con la máquina muy cargada, diez temporadas tardaron hasta 29 s, dentro del límite de 60 s.
- **Presupuesto (`long-career.bench`, cada semana):** abrir otra vez una carrera de diez temporadas cuesta menos de 5 s. Lo que añade cada temporada cerrada solo se anota (antes del cambio, cerca del 90 % de la temporada en juego; ahora, del 18 al 37 %), porque es una proporción entre dos tiempos cortos y cambia con la carga de la máquina. Que no se vuelva a leer ningún registro de una temporada cerrada lo cuenta un test en cada PR (`careers.test.ts`).
- **Límite aceptado:** una huella falsificada a mano en el fichero de la propia carrera oculta un registro roto. Quien puede escribirla ya puede cambiar cualquier resultado válido, y un fichero ajeno no la trae: importar quita la caché y valida todo.

### Restaurar una carrera larga (#1978)

Medido el 23-12 con las mismas carreras de #1966, en el portátil con otras tareas en marcha (carga 2,5 a 20). Restaurar lee y valida dos ficheros enteros: la carrera, para saber si se guarda, y la copia, antes de ponerla en su sitio.

Qué cuesta con diez temporadas (758 MB), ya con el cambio y poca carga (4,7), en milisegundos: 7.710 en total.

| Parte | ms |
| --- | --- |
| Cotejar la posición de cada hecho (1,4 millones), en los dos ficheros | 2.968 |
| Copia de seguridad (`VACUUM INTO`) | 1.320 |
| `quick_check` de los dos ficheros | 831 |
| Leerlos antes de principio a fin | 592 |
| Buscar los hechos de las directivas y contar los hechos | 445 |
| Sincronizar con el disco | 182 |
| El resto: contenido, estado y huellas de las series | unos 1.370 |

Antes, el `quick_check` de los dos costaba unos 8.000 ms con más carga: en Btrfs la copia comparte los bloques del original y no está en la memoria, así que se leía página a página.

Antes y después, medianas de seis pasadas alternas, en milisegundos:

| | 1 temporada | 5 | 10 |
| --- | --- | --- | --- |
| Restaurar, ficheros en memoria | 3.833 → 2.775 | 6.909 → 4.737 | 13.090 → 13.073 |
| Restaurar en frío | 5.353 → 2.284 | 9.241 → 5.422 | 17.567 → 12.187 |
| Restaurar una copia sin huellas y abrirla | 3.845 → 2.798 | 10.264 → 7.025 | 19.096 → 14.360 |
| Restaurar una ironman dañada | 4.295 → 1.233 | 13.014 → 4.515 | 28.498 → 12.636 |
| «Copias» en ironman | 879 → 794 | 1.685 → 1.853 | 3.462 → 3.304 |

- **Diez temporadas en memoria no mejoran de forma clara:** la mediana es igual. Las pasadas van de 10,1 a 16,2 s antes y de 7,4 a 22,7 s después, según la carga. La CPU tampoco baja: lo que se quita es espera del disco.
- **Sigue creciendo cerca de 1 s por temporada.** Es validación, no repetición: cada fichero se comprueba una vez y no se ha quitado ninguna comprobación.
- **«Copias» en ironman** lee la carrera entera para saber si está dañada. Los 3,9 s de #1966 eran sobre todo carga: con la máquina más libre son 2,8 s. No hay nada repetido que quitar.
- **Probado y descartado:** cotejar la posición con un solo operador JSON ahorra cerca del 5 %, dentro del ruido.
- **Presupuesto (`long-career.bench`):** restaurar una copia recién hecha de una carrera de diez temporadas cuesta menos de 20 s, un tercio de los 60 s que main espera antes de dar el núcleo por colgado. Fijado antes de medir el código final. Dio 9,0 s con una copia recién hecha, que ya trae sus huellas; una copia sin proyecciones ni huellas tardó 12,0 s. Las dos cumplen.
- **Tests en cada PR:** la copia se valida una vez y abrirla después no lee ningún registro de las temporadas cerradas (`careers.test.ts`); una ironman dañada hace dos `quick_check`, no tres (`restore.test.ts`).

### Guardar a mitad de un Bo5 del usuario (#1824)

Medido el 25-12 con `season-size.bench` (T1, semilla 9), en el portátil cargado. **No cumple con margen:** cada game terminado añade unos 0,25 a 0,3 MB por comando y unos 5 a 9 ms, casi todo serializar. A partir del segundo, el p95 pasó del límite de 50 ms en alguna pasada. Falta medirlo en reposo: lo imprime `bench.yml` cada semana.

La ejecución 1 es de antes de traer la simulación de #2065 (carga 12 a 20); la 2, de después (carga 7 a 15). En la 2 ningún Bo5 del usuario llega a cuatro games terminados.

| Games terminados | Escrito por comando (mediana) | Mediana | p95 por pasada, ejecución 1 | p95 por pasada, ejecución 2 | Juzgado (1 y 2) |
| --- | --- | --- | --- | --- | --- |
| 1 | 1,40 y 1,19 MB | 12,6 y 13,1 ms | 47,4, 23,6, 20,8 | 20,9, 16,9, 66,1 | 23,6 y 20,9 ms |
| 2 | 1,67 y 1,45 MB | 18,4 y 17,7 ms | 34,7, 30,2, 36,9 | 51,5, 18,8, 57,6 | 34,7 y 51,5 ms |
| 3 | 2,00 y 1,75 MB | 30,5 y 21,5 ms | 67,8, 48,9, 59,3 | 20,9, 34,4, 85,6 | 59,3 y 34,4 ms |
| 4 | 2,10 MB | 34,7 ms | 50,4, 93,6, 30,7 | sin datos | 50,4 ms |

**Desde #2050 los games terminados ya no se vuelven a escribir** (sección siguiente). Serializar la serie sigue creciendo con ellos.

Con cuatro games solo hay 25 comandos por pasada, así que su p95 es casi el peor. El bench imprime estas cifras sin juzgarlas: esos comandos ya cuentan en «cada comando del draft», que dio 41,9 y 26,4 ms.

### Escribir solo lo que cambia del estado (#2050)

Medido el 26-12 con la carrera de T1 (semilla 9), sus primeros 60 días y lotes de dos series: los mismos 352 comandos antes y después. **Un guardado escribe ahora 3,6 veces menos** (de 640 a 177 MB), sin migración ni cambio de formato.

Antes, cada comando reescribía el estado entero (1,5 MB a mitad de día); la mitad era la serie del usuario, ya terminada. Además, SQLite pasa el diario al fichero cada 1.000 páginas, y con guardados de 500 páginas le tocaba a uno de cada tres: esos eran los del p95.

| Escrito por comando, mediana y p95 | Antes | Después |
| --- | --- | --- |
| Lote que deja el día a medias | 2.043 y 6.028 KB | 498 y 2.735 KB |
| Lote que cierra el día | 1.726 y 5.421 KB | 1.000 y 4.578 KB |
| Cada comando del draft y de los games | 744 y 3.603 KB | 24 y 1.598 KB |

El peor guardado sigue en 7,2 MB: es uno en el que el estado se escribe entero o el diario pasa al fichero. Estos bytes no dependen de la máquina. Los tiempos sí; en el portátil cargado (carga 14 a 18), escribir el lote a medias pasó de 32,3 y 62,7 ms a 20,3 y 34,9 ms.

- **Cómo:** SQLite escribe una fila del mismo tamaño encima de la anterior y solo toca las páginas que cambian. El estado se guarda con espacios alrededor de su JSON para que su fila no cambie de tamaño; si no cabe, crece a 1,5 veces lo que ocupa y esa vez se escribe entero.
- **El orden importa:** en el JSON va primero lo que menos cambia (contratos, serie del usuario, temporada) y al final el día en juego. Los contratos y la serie se rellenan hasta 64 KB para no mover lo que les sigue.
- **Compatibilidad:** los espacios son JSON válido, así que las versiones anteriores del mismo esquema lo leen. El fichero crece unos 2 MB.
- **Durabilidad:** no cambia. Cada comando sigue siendo una transacción en WAL con `synchronous=FULL`.
- **Descartado:** pasar el diario al fichero cada 4.000 páginas. Escribe casi lo mismo (165 frente a 172 MB en los mismos 349 comandos) y su peor guardado escribe más (9,5 frente a 7,2 MB).
- **Tests en cada PR:** `save-pages.test.ts` cuenta las páginas que escribe cada guardado.

**En el mismo runner del CI, el p95 del lote a mitad de día baja de un 19 a un 46 %.** Tres ejecuciones del 26-12, cada una alternando `main` y la rama (`main`, rama, rama, `main`; tres pasadas cada vez). p95 de todos los guardados juntos, `main` y rama, en ms:

| Guardado | Runner 1 | Runner 2 | Runner 3 (disco muy lento) |
| --- | --- | --- | --- |
| Lote a mitad de día | 30,7 y 23,4 | 45,3 y 24,4 | 162,2 y 131,3 |
| Lote que cierra el día | 23,3 y 19,4 | 40,3 y 20,1 | 154,1 y 151,7 |
| Draft y games | 19,9 y 20,7 | 24,5 y 15,4 | 71,7 y 55,2 |
| Empezar o simular tu serie | 16,1 y 19,2 | 26,2 y 21,1 | 105,6 y 154,3 |

- **Lo que empeora:** solo empezarla (`season.playSeries`, 11 comandos: de 760 a 3.147 KB de mediana, y de 3,0 a 9,8 ms en un disco de memoria). Simularla escribe menos (de 4.970 a 956 KB) en un tiempo parecido. Causa: la serie terminada sale del estado, todo lo que va detrás se mueve y el texto antiguo se pisa con espacios. Se probó a encoger el hueco cuando pasa del doble de lo que ocupa el estado: empezar baja a 4,9 ms, pero suben los bytes totales y los de mitad de día, así que se queda como está.
- **Con el disco muy lento** ni `main` ni la rama caben en 50 ms.

#### El disco del runner (#2050)

**Los runners del CI tienen dos clases de disco**, y con uno lento el bench falla sin que cambie el código. En 24 trabajos del 26-12 con el mismo código, el guardado de la temporada pasó de 50 ms en 6. En 12 de ellos se midió además el disco solo, con escrituras sincronizadas de 512 KB entre los comandos:

| Disco solo, p95 (mediana de 3 pasadas) | Trabajos | Guardar la temporada, p95 juzgado |
| --- | --- | --- |
| Hasta 1,0 ms | 4 | 13 a 14 ms |
| De 3,2 a 23,4 ms | 8 | 21 a 118 ms; 3 pasan de 50 ms |

Por eso `season-size.bench` y `backups.bench` miden el disco en la misma ejecución (`disk-probe.ts`). Los límites de 50 y 100 ms no cambian:

- **Dentro del límite:** cumple, sea como sea el disco.
- **Fuera del límite con un disco normal** (p95 hasta 2 ms): falla.
- **Fuera del límite con un disco lento:** «no juzgado», con sus cifras. `bench.yml` lo repite en otro runner, como mucho dos veces; el tercero lento falla. Nunca sale en verde sin una ejecución que cumpla.
- **La carrera se juzga con el peor de los dos discos**, el suyo y el de la temporada. Casi todos sus comandos son pequeños y pueden no notar un disco lento: vio 1,0 y 1,2 ms donde la temporada vio 4,5 y 4,3.
- **Cuánto cambia el estado se juzga siempre**, sea como sea el disco. Se comparan los datos de un comando y el siguiente, no el fichero; lo que se escribe de verdad lo cuenta `save-pages.test.ts` en cada PR. Presupuesto del p95 por comando: 64 KB en el draft, 1 MB en los lotes de días y 1,5 MB al empezar o simular tu serie (hoy, 13, de 497 a 784 y 1.190 KB). Varía un poco entre ejecuciones, porque los lotes se adaptan a la máquina. Cuentan las páginas del estado que cambian, los hechos y las series.
- **Comprobado en el CI el 26-12:** tres ejecuciones cumplen a la primera, las tres con disco lento (p95 juzgado peor de 24,5 a 33,5 ms). Con los límites forzados a cero, repite dos veces y la tercera falla.
- **Descartado:** medir el disco solo antes de empezar. No distingue bien: una pasada con 4 ms guardó en 151 ms y otra, con 8 ms, en 27.

### CPU del año de competición (#2178)

`season-year.bench` mide en el mismo proceso, antes y después del año, 160 000 rondas idénticas de cálculo con enteros, objetos y mapas. Ninguna entra en el tiempo del año. La referencia normal es **1,2 s de CPU**, fija en el código y medida en el CI el 28-12:

| Runner | Referencia, antes y después | Año |
| --- | --- | --- |
| Normal | 1,15 y 1,18 s | 33,3 s |
| Lento | 1,77 y 1,79 s | 57,3 s |

No se recalibra con el tiempo del juego.

- Solo cumple un año por debajo de **60 s de CPU**. Los 35,7 y 58,9 s de #2178 cumplen directamente.
- Si llega al límite, se toma la referencia más rápida para descartar un pico aislado. Solo queda «no juzgado» si supera la base en más de un 25 % (margen para la variación local) y ese factor explica todo el exceso. Se repite como con [el disco](#el-disco-del-runner-2050), con dos intentos más como máximo.
- En cualquier otro caso falla a la primera. Por ejemplo, con la misma referencia, pasar de 35,7 a 60,69 s falla. SoloQ se comprueba siempre.

### Memoria con una carrera larga (#1837)

Medido el 25-12 con la misma carrera de T1 (semilla 9), jugada diez temporadas. **Lo que se tiene en memoria a la vez ya no crece con las temporadas** al comprobar las series cerradas, rehacer las proyecciones o importar.

Lo que se lee de una vez del fichero, antes y después:

| | 1 temporada (85 MB) | 5 (378 MB) | 10 (759 MB) |
| --- | --- | --- | --- |
| Registros de las series cerradas, al abrir por primera vez, importar o restaurar | 0 | 71,4 → 1,1 MB | 164,8 → 1,1 MB |
| Hechos al rehacer las proyecciones | 7,2 → 2,0 MB | 35,9 → 2,0 MB | 71,7 → 2,0 MB |

Cuánto sube la memoria del proceso (pico del kernel, una pasada; con una temporada, dos o tres). Incluye la basura que V8 aún no ha recogido, así que sigue subiendo algo con el tamaño:

| | 1 temporada | 5 | 10 |
| --- | --- | --- | --- |
| Importar | 181–194 → 88–180 MB | 803 → 215 MB | 1.622 → 338 MB |
| Abrir por primera vez | 109–112 → 109–110 MB | 298 → 182 MB | 541 → 341 MB |
| Abrir otra vez | 29–31 → 29–31 MB | 26 → 16 MB | 11 → 19 MB |
| Abrir y rehacer las proyecciones | 47–48 → 55–56 MB | 100 → 63 MB | 124 → 142 MB |

- **Abrir otra vez ya estaba acotado** desde #1966: no lee las series cerradas ya comprobadas.
- **Rehacer las proyecciones** lee menos de una vez, pero el pico del proceso no baja de forma clara: lo tapa la basura.
- **Los tiempos no valen:** la máquina estaba muy cargada (carga 13 a 29).
- **Tests en cada PR:** cuentan registros y hechos leídos a la vez, bytes de la importación en curso e instantáneas mensuales retenidas; ninguno mide el tiempo ni la memoria del proceso.

### Leer el pasado dentro de un comando (#2085)

Un comando puede leer del fichero los puntos del ranking mundial, los premios de un jugador y los años y títulos de un jugador o un manager en cada club (`career-past.ts`). Lee **lo que había al cerrar el día anterior**: jugar un día en uno o en varios comandos, o reabrir la carrera a mitad, da lo mismo.

- **Los años:** cuenta una temporada si la liga del club ya jugó algún día mientras estaba en él. De antes de la carrera solo se sabe desde cuándo estaba un jugador en su club inicial.
- **Los títulos y premios:** los de competiciones ya terminadas; los reales, solo hasta el año anterior a la primera temporada.
- **Un manager de la IA contratado hoy** no tiene pasado hasta el día siguiente. Tampoco el que hoy cambia de club por primera vez.
- **Sin migración ni trabajo nuevo** al guardar o abrir.

Medido el 26-12 con la carrera de T1 en su cuarta temporada (188 MB), con la máquina muy cargada (carga 14):

| Lectura | Mediana |
| --- | --- |
| Dónde empieza el día | 0,1–1,2 ms |
| Puntos de todos los clubes | 0,3–0,8 ms |
| Clubes de un manager o del usuario | 0,5–2 ms |
| Premios de un jugador, o sus clubes | 14–26 ms cada lectura |
| Las dos cosas para seis jugadores | 160–190 ms |

Lo de un jugador se busca por sus competiciones, así que no crece con las temporadas de los demás: con 16 temporadas en las tablas tarda lo mismo que con 4. Quien lo use debe elegir antes a los candidatos con el estado, no leer la plantilla entera en cada comando.
