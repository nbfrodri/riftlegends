# Plan 13: persistencia, hechos, proyecciones y migraciones

- **Estado:** aprobado (29-11-2026) con las [decisiones del usuario](#6-decisiones-del-usuario-29-11-2026) (#657).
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
| D5 | Volumen: bytes por serie y por año real dentro del presupuesto que se fije con la medición (benchmark fuera del CI, como `season-year.bench`) | |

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

### Decisión 2: enrutado por módulo de la sesión

Hoy `host.ts` (líneas 106-119 y 177-226) elige módulo por prefijo, por `params` (`series` en `series.summary` y `match.view`) y por `claims` según el estado. La propuesta:

- `open` lleva `module`. La sesión guarda su módulo y un solo `Session<S>`, no uno por módulo.
- El host tiene un mapa `module → { catálogos, dispatcher, estado inicial }`. El kind se busca solo en el catálogo de ese módulo. Sin prefijos, `params` ni `claims`.
- El renderer ya abre una sesión por pantalla de modo (`DraftSessionProvider`, `competition/season.ts`); solo tiene que decir cuál.
- **Kinds sobrecargados.** `series.summary` y `match.view` con `series` pasan a `season.seriesSummary` y `season.matchView`. Sin `series`, siguen siendo los del flujo de draft. `HUMAN_SERIES_QUERIES` y `isHumanSeriesOn` como regla de enrutado desaparecen: dentro de una temporada, un `draft.pick` sin serie en juego da `wrong-action`.
- **Dueño único (E3, E4).** Dentro de un módulo, un kind es una clave de objeto y no puede repetirse. El test comprueba que catálogo y handlers tienen las mismas claves y que los kinds compartidos entre módulos son el mismo esquema.

Alternativas en [P2](#p2-enrutado-del-host).

### Decisión 3: detalle de las series

Hoy `season.playDay` emite **todos** los hechos de cada serie de la IA (draft y `match.event`) y además la temporada los vuelve a simular para leer su detalle (`season-records.ts:185`). El ADR 0001 dice que los partidos antiguos no se vuelven a simular, y el `SIM_VERSION` cambia a menudo (va por el 22).

Datos de los goldens (contenido ficticio, `sim_version` 22):

| Pieza | Tamaño |
| --- | --- |
| Un game (`match/42.golden`) | 67,5 KB; `match.event` es el 96 % |
| Una serie Bo5 de 4 games (`draft/2026.golden`) | 186 KB; sin `match.event`, unos 21 KB (unos 5 KB por game) |

Con unas 1.000 a 1.500 series al año entre seis ligas e internacionales (estimación, se mide en #720), guardarlo todo serían del orden de 100 a 200 MB por año en JSON. Las instantáneas del mapa por minuto (`SeriesState.maps`) ni siquiera son hechos.

Propuesta: **guardar siempre los hechos compactos y regenerar solo el timeline**.

| Qué | Series de la IA | Serie del usuario |
| --- | --- | --- |
| Hechos de draft, `match.started`, `match.ended` (líneas, oro, nota) y `competition.seriesRecorded` | Se guardan | Se guardan |
| `match.event` e instantáneas del mapa | No se emiten ni se guardan; se regeneran si `sim_version` y `content_version` de la carrera coinciden con los de la app | Se guardan |

`season.seriesSummary`, el resultado, las estadísticas y el palmarés leen solo hechos guardados. Solo `season.matchView` de una serie de la IA vuelve a simular, y si las versiones no coinciden contesta `replay-unavailable` y la pantalla lo dice en texto. `SeriesRecord.human` (un `SeriesState` entero, con referencias al contenido) desaparece: las instantáneas del mapa de la serie del usuario se derivan de sus `match.event` o se guardan en su registro (lo decide #726). De paso, un día de temporada deja de mandar por IPC el timeline de todas sus series. Alternativas en [P3](#p3-detalle-de-las-series).

### Decisión 4: dispatcher y `useCoreQuery` tipados por catálogo

- `createDispatcher(catalogs, handlers)` recibe los catálogos de contratos. `handlers` es un tipo mapeado: cada kind del catálogo, con su payload inferido de Zod, y ninguno de más. Se quitan los dos `any` de `dispatcher.ts:19,28` y el de `host.ts:71`.
- Las vistas se declaran en contratos como un mapa de tipos `QueryViews` (`"season.overview": SeasonOverview`…). El handler de una consulta debe devolver esa vista o `QueryRejection`.
- En el renderer, `useCoreQuery` y `useCoreCommand` toman el kind y deducen params y vista del mapa. Desaparece el genérico de `useCoreQuery<View>` y `useCoreQueries<View>`, hoy escrito a mano en 31 sitios.
- Las vistas no se validan con Zod en runtime: el núcleo es de confianza y algunas vistas son grandes. Alternativas en [P4](#p4-tipos-del-dispatcher-y-de-las-vistas).

### Persistencia (`packages/persistence`)

Paquete nuevo, solo para el `utilityProcess`. El núcleo sigue sin `fs`: el host pasa el resultado del dispatcher a la persistencia.

| Tabla | Contenido |
| --- | --- |
| `meta` | `schema_version`, `game_version`, `content_version`, `sim_version` y fecha del juego |
| `content` | La copia del contenido de la carrera, en JSON canónico |
| `facts` | `position` (clave primaria), `type` y el hecho con los bytes de `encodeFact` |
| `state` | Una fila: posición, estado serializado y último comando (`expectedPosition`, clave y hechos) para el reintento |
| `projections_*` | Palmarés, estadísticas y head-to-head; se rehacen desde `facts` |

- **Flujo de un comando:** dispatcher puro, después `BEGIN IMMEDIATE`, hechos, estado, `COMMIT` y por último la respuesta. Si la escritura falla, la sesión en memoria vuelve al estado anterior.
- **Estado:** se guarda entero en cada comando (unos pocos MB al año de registros de series, estimado). Si el benchmark de D5 lo pone por encima de 50 ms por comando, se parte en tablas.
- **Ficheros:** `userData/careers/<id>.sqlite`. El id lo genera el host y el renderer solo lo nombra (P9).
- **Migraciones:** SQL numerado por `schema_version` y funciones puras de estado por versión. Una base más nueva que la app no se abre.
- **Reinicio del núcleo:** una sesión de carrera perdida se reabre con `career.load` (plan 04).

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
| A. Guardar todos los hechos de todas las series | Fiel al ADR; nada se vuelve a simular | Del orden de 100 a 200 MB por año en JSON (estimación); las instantáneas del mapa tendrían que pasar a hechos |
| B. Volver a simular, atado al `sim_version` de la carrera | Casi nada en disco | Con cada subida de `SIM_VERSION` se pierde el detalle de todas las series anteriores, también el resumen y las estadísticas si salen de la repetición |
| **C. Mixto**: hechos compactos de todas las series (unos 5 KB por game), timeline completo de las del usuario y timeline de la IA regenerable solo con las mismas versiones | Resumen, estadísticas y palmarés nunca se pierden; unos 12 a 25 MB por año | Tras actualizar, la repetición minuto a minuto de una serie de la IA antigua no está disponible |

**Recomendación: C**, con #720 como comprobación: si la medición da que A cabe en un presupuesto razonable (por ejemplo, 30 MB por año comprimido), se puede elegir A. La pregunta concreta: **¿aceptas que tras una actualización no se pueda ver minuto a minuto una serie antigua de la IA, si su resultado, draft y estadísticas siguen ahí?**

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
