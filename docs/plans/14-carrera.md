# Plan 14: carrera, calendario, bucle diario y directiva

- **Estado:** aprobado (01-12-2026) con las [decisiones del usuario](#5-decisiones-del-usuario-01-12-2026).
- **Fase:** 5, Carrera v1 ([plan general](00-plan-general.md#fase-5--carrera-v1)).
- **Depende de:** [plan 13](13-persistencia.md) (módulo `career`, #728; guardar y reabrir, #729; proyecciones, #731), [plan 28](28-gestor-de-carreras.md) (crear y cargar), [plan 33](33-sorteo-en-vivo.md) (parada en los sorteos) y [plan 32](32-ajustes.md) («Al llegar tu serie», `season.simulateSeries`).

## 1. Objetivo y alcance

El usuario **elige un equipo y juega su temporada día a día**: avanza hasta el siguiente evento, prepara y juega (o delega) cada serie y la directiva le pone objetivos y los evalúa. Fuera de la carrera hay un **menú principal**; dentro, la barra lateral solo tiene lo de la carrera (decisión del 26-11).

**Salida de la Fase 5:** jugar un split completo y sus playoffs; cerrar y reabrir la carrera da el mismo resultado que seguir sin cerrar.

| Entra | Queda fuera |
| --- | --- |
| Menú principal y barra lateral solo de la carrera | Crear, cargar, autoguardado, ironman, copias y export/import (plan 28) |
| Elegir equipo: ligas, equipos y lo que espera su directiva | Plantilla, ficha de jugador en todas partes y pantallas densas (plan 15) |
| «Continuar» hasta la siguiente parada | Palmarés, estadísticas y head-to-head como proyecciones (plan 13, #731) |
| Inicio de la carrera: fecha, próxima serie, objetivos y resultados | Offseason, segunda temporada, mercado real, staff, finanzas y presupuesto (Fase 6) |
| Previa de cada serie: jugar el draft o delegar en el coach | Entrenamiento, scrims, scouting y moral (Fase 7) |
| Objetivos de la directiva y sus reuniones, sin despido | Noticias y prensa (Fase 8) |
| Competición, calendario, mercado, campeones y base de datos leyendo la carrera | Editor de formatos al crear la carrera ([P5](#5-decisiones-del-usuario-01-12-2026)) |

**Ya decidido y no se reabre:** sin despido en la Fase 5, que pasa a ser una opción de la carrera ([§6](#6-ampliación-despido-y-cambios-de-club-1059), 05-12); la IA de cada equipo sale de su coach y no hay dificultad que elegir (21-11); antes de cada serie el usuario elige si draftea o delega (22-11); una serie empezada no se abandona (26-11); el avance se para en los sorteos (plan 33); un módulo `career` con un estado y una posición (plan 13).

## Cómo se le explica al jugador

Eres el manager de un equipo real y juegas su temporada. Al elegir equipo ves lo que espera la directiva, que depende del puesto del equipo en su liga: cuanto mejor es, más exige. Avanzas con «Continuar», que para solo cuando pasa algo tuyo: un sorteo, una reunión de la directiva, tu serie o el fin de la temporada. Antes de cada serie eliges jugar el draft tú o dejárselo al coach. Los objetivos no tienen consecuencias todavía: dan un veredicto (cumplido o no) en la reunión y en Inicio.

| Dónde | Qué ve |
| --- | --- |
| Nueva carrera | Ligas, equipos y la frase de la directiva («La directiva espera llegar a la final en todos los splits y clasificarse para Worlds») |
| Barra lateral | Escudo, fecha del juego y «Continuar» (o el motivo por el que no se puede) |
| Inicio | Próxima serie, objetivos con su estado y puesto, últimas 5 series y la clasificación alrededor de tu puesto |

Guía: [carrera y directiva](../guia/carrera.md).

## 2. Lista de tests

### Menú principal y navegación (`apps/desktop/src/renderer`)

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| M1 | La app arranca en el menú principal: Carrera («Continuar», «Nueva carrera», «Cargar»), Draft rápido, Torneo y Sandbox, más Campeones, Base de datos, Ajustes y Salir (#862) | Sin carreras guardadas, «Continuar» y «Cargar» no aparecen |
| M2 | Fuera de la carrera no hay barra lateral; cada modo lleva un botón «Menú principal» que vuelve al menú ([P1](#5-decisiones-del-usuario-01-12-2026)). Va en una barra de la página bajo la barra de la ventana, con las secciones del modo como pestañas a la derecha (#833) | Un torneo en curso se conserva al volver al menú mientras la app está abierta, como hoy |
| M3 | Dentro de la carrera la barra lateral muestra Inicio, Calendario, Plantilla, Mercado, Competición, Campeones, Base de datos, Entrenamiento, Noticias e Historial; en el pie, Ajustes y «Menú principal». Ni Draft ni Torneo | Las secciones sin pantalla salen como «Próximamente», como hoy |
| M4 | La cabecera de la barra lateral muestra el escudo, el nombre del equipo y la fecha de la carrera, no el club de ejemplo | Barra plegada: solo el escudo y el nombre en el tooltip |
| M5 | «Menú principal» desde la carrera cierra su sesión (ya guardada) y vuelve al menú; «Continuar» la reabre en el mismo punto | Con la serie del usuario a medias, vuelve al mismo paso del draft (plan 13, D2) |
| M6 | Ajustes abierto desde la carrera vuelve a la carrera con «Volver»; abierto desde el menú, al menú | La pestaña se conserva (plan 32, P2) |

### Elegir equipo (`packages/core/career`, pantalla)

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | `career.teams { content }` lista por liga los equipos que se pueden elegir (las ligas top del contenido), con logo, liga y los objetivos que les pondría su directiva | Contenido ficticio: sus ligas; una liga sin equipos no aparece |
| E2 | El selector muestra las ligas con su logo, los equipos de la liga elegida y, del elegido, lo que espera su directiva en una frase | La liga más grande cabe en 1280×720 sin scroll de página; teclado completo |
| E3 | Elegir un equipo lo pasa a `career.create` (plan 13, C1); un equipo que no está en el contenido da `invalid-format` y se muestra junto al selector | ES y EN |

### Avance del calendario

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | «Continuar» juega día a día, en lotes como hoy, hasta la siguiente parada: un sorteo, una reunión de la directiva, tu serie o el fin de la temporada | Varias paradas el mismo día: sorteo, después directiva, después tu serie. Las series del día que van detrás de la tuya esperan a que la juegues (#1035) |
| A2 | Mientras avanza, la fecha de la cabecera sube y el botón pasa a «Parar», que detiene al acabar el lote en curso | Cerrar la app durante el avance: al reabrir, la carrera está en el último lote guardado (plan 13, P2) |
| A3 | Con «Al llegar tu serie: Simular» (plan 32), tu serie no para el avance: la juega el coach | El resultado sale en Inicio |
| A4 | Tras la última serie del año, parada «Temporada terminada» con el resumen de objetivos; «Continuar» queda desactivado y su tooltip dice por qué ([P3](#5-decisiones-del-usuario-01-12-2026)) | Reabrir una carrera terminada lleva a ese resumen |
| A5 | Misma semilla, equipo y decisiones dan los mismos hechos, se avance con «Continuar» o día a día (test del núcleo) | Lotes de distinto tamaño (`maxSeries`) |
| A6 | Dentro de la carrera, el hub de Competición no tiene controles de avance propios: solo se avanza con «Continuar» ([P2](#5-decisiones-del-usuario-01-12-2026)) | En Sandbox y Torneo los controles siguen como hoy |

### Inicio de la carrera

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| I1 | `career.overview` da fecha, próxima serie del equipo (rival, competición, fase, Bo y día), objetivos con su estado y las 5 últimas series | Sin próxima serie (eliminado o fin de temporada): `next: null` |
| I2 | Inicio lo muestra; un clic en la próxima serie abre la página del rival y uno en una serie jugada, su resultado | Sin próxima serie: lo dice en texto |
| I3 | Inicio cabe en 1280×720 y 1366×768 sin scroll de página | En inglés |

### Previa de la serie

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| S1 | Al parar en tu serie, la previa muestra rival, competición, fase, Bo, fearless, la forma de los dos (5 últimas) y el head-to-head de la temporada, con dos acciones: «Jugar el draft» y «Que lo juegue el coach» | Primer enfrentamiento: lo dice en texto |
| S2 | «Jugar el draft» manda `season.playSeries` con el temporizador de Ajustes, sigue el flujo del draft rápido y al acabar vuelve a Inicio | Cerrar a mitad del draft y reabrir vuelve al mismo paso |
| S3 | «Que lo juegue el coach» manda `season.simulateSeries`, abre el resultado y después vuelve a Inicio | Un reintento con la misma `expectedPosition` no la juega dos veces |

### Directiva (`packages/core/career/objectives.ts`)

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| O1 | Al crear la temporada, la directiva fija un objetivo por cada split de la liga del equipo (puesto final) y otro de temporada (clasificarse a un internacional), según el puesto del equipo en su liga. Hecho `career.objectivesSet` | Equipo último de su liga; liga sin plaza directa para Worlds |
| O2 | Los objetivos no tiran dados: mismo contenido y equipo, mismos objetivos con cualquier semilla (propiedad) | |
| O3 | Al terminar cada split del equipo, `career.objectiveResolved` dice si se cumplió y el puesto real, en el mismo bloque de hechos del día | Competición con serie de desempate: se resuelve al terminar de verdad |
| O4 | El objetivo de clasificación se resuelve cuando se conocen los equipos del internacional | Clasificado por un camino indirecto (Road to MSI, play-in) |
| O5 | No cumplir no cambia nada más que el veredicto: sin despido ni otros efectos en la Fase 5 ([P4](#5-decisiones-del-usuario-01-12-2026)) | Todos incumplidos: la carrera sigue |
| O6 | La reunión se abre al empezar la temporada (objetivos) y tras cada resolución (veredicto); el lector la anuncia | Dos resoluciones el mismo día: una sola reunión con las dos |

### La carrera en las demás pantallas

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| K1 | Competición, Calendario, página de equipo y series leen la temporada de la carrera, no la de exhibición | Serie de la IA tras subir la simulación: `replay-unavailable` en texto (plan 13, D4) |
| K2 | Mercado, Campeones y Base de datos leen la copia del contenido de la carrera | Contenido empaquetado distinto: se ve el de la carrera (plan 13, P6) |
| K3 | Las edades salen de la fecha de la carrera, no de la fecha fija de `game-date.ts` | Un jugador que cumple años durante la temporada |

### Salida de la fase

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| X1 | Test lento del núcleo: carrera con contenido real que delega todas sus series y juega el primer split y sus playoffs; cerrarla y reabrirla en puntos al azar (fast-check, pocas muestras) da los mismos hechos y estado que sin cerrar | Cierre en la previa, a mitad del draft y en una reunión |
| X2 | E2E (`_electron`): crear carrera (contenido ficticio, semilla fija), jugar una serie con el draft, delegar el resto hasta el final de los playoffs del primer split, cerrar la app, abrirla y «Continuar» muestra la misma clasificación y el mismo campeón | 1280×720 |

## 3. Diseño

### Navegación

```
/                       menú principal (sin barra lateral)
/draft, /torneo         modos sueltos, con «Menú principal»
/sandbox/...            temporada de exhibición (hoy /competicion, P6)
/carrera/...            layout de la carrera: barra lateral de la carrera y su sesión
  inicio, calendario, competicion/..., mercado, campeones, base-de-datos
/ajustes                fuera del layout; «Volver» regresa a donde estaba
```

- **Layout de la carrera.** Una ruta padre `/carrera` recibe en `session` la sesión `career` que «Abrir» o «Continuar» ya cargaron con `career.load` (plan 28, #807; así un rechazo se ve en la fila de «Cargar») y monta `SeasonScopeProvider` con esa sesión. Las pantallas de Competición ya leen la temporada del ámbito (`useActiveSeason`), así que solo cambia quién la da (K1).
- **Contenido de la carrera.** Mercado, Campeones y Base de datos piden `content.database` y `draft.champion` en la sesión de la carrera, que los responde con su copia (K2).
- **Fecha.** `gameDate` deja de ser una constante: en la carrera sale de `career.overview`; fuera, se queda la fija (K3).
- **Barra lateral.** Un solo componente con dos listas de secciones: la de la carrera y ninguna fuera (M2, M3). La cabecera usa el equipo y la fecha de la carrera (M4).

**Hecho en #813:**

| Qué | Cómo |
| --- | --- |
| Rutas | `/carrera` es el layout (`careers/career-layout.tsx`) y guarda `session` en el search de sus hijas (`retainSearchParams`): `/carrera` (Inicio provisional hasta #815), `calendario`, `competicion`, `competicion/$competition`, `serie/$series`, `equipo/$team`, `mercado`, `campeones` y `base-de-datos`. Ajustes queda fuera y «Volver» regresa a la misma pantalla |
| Temporada (K1) | `SeasonScope` lleva las rutas de su temporada (`routes`: Sandbox, Torneo o carrera), así que calendario, competición, serie y equipo abren las suyas. En la carrera, Competición dice «Temporada 2026» y no tiene los botones de avance: avanza «Continuar» (P2, #815). El `SeasonHandle` de la carrera, con su posición, lo guardan «Abrir», «Continuar» y «Empezar» en la caché mientras dura la sesión |
| Fecha (K3) | El próximo día que se juega según `season.overview` o, con la temporada acabada, su último día. `CareerSessionProvider` la da a `useGameDate`: ficha, tabla y filtros de edad del mercado |
| Barra lateral (M3, M4) | Inicio, Calendario, Plantilla, Mercado, Competición, Campeones, Base de datos, Entrenamiento, Noticias e Historial; Plantilla, Entrenamiento, Noticias e Historial, «Próximamente». Pie: Ajustes y «Menú principal» (la barra de título no repite el suyo). Cabecera: escudo, nombre del equipo (de la copia del contenido) y fecha. Plegada, solo el escudo con el nombre en el tooltip. Lo seleccionado, con relleno. Alt+B vuelve, y plegada o no se recuerda (`riftlegends.sidebar.expanded`) |
| Salir (M5) | «Menú principal» manda `core.end(sessionId)` (canal `core:end`; main comprueba el marco y el host valida el id). El host olvida la sesión y cierra el fichero de la carrera, así que se puede borrar. «Continuar» la vuelve a abrir en el mismo punto, también a mitad del draft |

**Hecho en #814 (K2):** `career.overview` dice qué contenido copió la carrera (`content`) y `CareerSessionProvider` lo reparte. Dentro de la carrera, Mercado, Campeones y Base de datos usan su sesión (`BrowseSessionProvider`, sin abrir una de draft rápido ni leer su draft en curso), y los nombres de equipo de Competición y las series piden ese contenido (`useContentSet`). Fuera de la carrera siguen con el de la app. Así una carrera ficticia con la app en contenido real muestra sus equipos, jugadores y campeones.

### Menú principal

Pantalla completa con el estilo Caja. Cuatro entradas grandes (Carrera, Draft rápido, Torneo, Sandbox) y una fila secundaria (Campeones, Base de datos, Ajustes). Carrera abre «Continuar» (la última carrera jugada), «Nueva carrera» y «Cargar», que son pantallas del plan 28.

### Elegir equipo

`career.teams { content }` es una consulta del módulo `career` que responde sin carrera creada, con el contenido empaquetado. Devuelve las ligas top con sus equipos y, de cada uno, los objetivos que le pondría la directiva (la misma función que O1). Forma (#801): `{ year, leagues: [{ id, teams: [{ id, name, short?, leagueRank, leagueSize, objectives }] }] }`, con `year` el año de la primera temporada (#806), ligas en el orden de los formatos y equipos por `leagueRank`; las internacionales y las ligas sin equipos no salen. El selector (liga con logo y lista de equipos) es un componente que usa la pantalla «Nueva carrera» del plan 28.

**Hecho en #803:** `TeamPicker` (`renderer/career/team-picker.tsx`) recibe las ligas de `career.teams`, el equipo elegido y el error de `career.create`. Ligas en un control segmentado con su logo; equipos de la liga en dos columnas por `leagueRank`, con escudo; debajo, el equipo elegido y la frase de su directiva («La directiva espera llegar a la final en todos los splits y clasificarse para Worlds»; los splits con otro objetivo se nombran). Al cambiar de liga se elige su primer equipo (usuario, 02-12). Radios nativos, así que las flechas mueven dentro de cada grupo. `invalid-format` sale bajo los equipos, enlazado con `aria-describedby`. Abrir la sesión `career`, pedir `career.teams` y mandar `career.create` es de #806. La LPL (14 equipos) cabe en 1280×720 con sitio de sobra.

### Avance: «Continuar» y sus paradas

Se reutiliza `useSeasonAdvance` con un modo nuevo, «hasta la siguiente parada». Las paradas salen de comparar `career.overview` y `season.overview` antes y después de cada lote, como hace ya el sorteo (plan 33):

| Parada | Cómo se detecta | Qué abre |
| --- | --- | --- |
| Sorteo | Un sorteo pasa a `ready` (plan 33, SV20) | La ceremonia |
| Reunión de la directiva | Un objetivo pasa a resuelto, o empieza la temporada | La reunión (O6) |
| Tu serie | `competition.seriesPending` (como hoy) | La previa (S1) |
| Fin de la temporada | Todas las competiciones `finished` | El resumen (A4) |

No hace falta un comando nuevo ni un hecho de «visto»: si el usuario cierra en una reunión, el veredicto sigue en Inicio. El botón «Continuar» vive en la cabecera de la barra lateral, bajo la fecha, y se ve en todas las pantallas de la carrera ([P2](#5-decisiones-del-usuario-01-12-2026)).

### Inicio

```
┌──────────────────────────────────────────────────────────────┐
│ Próxima serie                     │ Objetivos                │
│ [T1] contra [GEN]                 │ LCK Cup: top 4   En curso│
│ LCK Cup, fase de grupos, Bo3      │ Clasificarse a MSI  ...  │
│ 18 de enero                       │                          │
├───────────────────────────────────┼──────────────────────────┤
│ Últimas series                    │ Clasificación (tu fase)  │
│ 2-1 contra HLE  ...               │ 3. T1  ...               │
└──────────────────────────────────────────────────────────────┘
```

Todo sale de `career.overview` (I1) más las consultas de temporada que ya existen. Forma (#801): `{ team, year, day, next, objectives, recent }`; `year` y `day` son los de `season.overview` (la fecha se pinta con `dayDate`), `next` es `{ series, competition, stage, day, bestOf?, round?, opponent }` o `null`, cada objetivo lleva `status` (`pending`, `met` o `missed`) y su `placement` o `qualified`, y `recent` son las 5 series de `team.profile`. Antes de `career.create` responde `null`. La clasificación es un recorte de la de tu fase alrededor de tu puesto.

**Hecho en #815:**

| Qué | Cómo |
| --- | --- |
| «Continuar» (A1, A2) | `useSeasonAdvance` tiene el modo `stop` y devuelve las paradas alcanzadas en orden: `draw`, `meeting`, `series` y `end`. La reunión se detecta por un `career.objectiveResolved` en los hechos del lote y, como el sorteo, para al cerrar el día. Varias paradas del mismo día llegan juntas. El avance vive en el layout de la carrera; el botón está bajo la fecha y, mientras juega, es «Parar». Con la barra plegada es un botón de icono con el nombre en el tooltip |
| Sorteo en la carrera | Es una parada: la ceremonia acaba en «Cerrar» y al cerrarla el avance no sigue (en Sandbox y Torneo sí sigue, plan 33) |
| Tu serie (A1, A3) | Con «Parar», «Continuar» para en la previa (#816) y, cerrada esta, la reabre y dice por qué espera («Tu serie contra T1 está pendiente.»). Con «Simular», también la que ya esperaba: la juega el coach y el avance sigue. Si la carrera se reabre en el día de tu serie, `season.playDay` responde `wrong-action` y la serie se toma del calendario de ese día |
| Fin (A4) | Con la temporada acabada, «Continuar» queda desactivado con el motivo en su tooltip y en su descripción, e Inicio muestra el resumen («Temporada 2026 terminada» y los objetivos cumplidos). Las paradas que no son un sorteo llevan a Inicio |
| Inicio (I2, I3) | Próxima serie (un clic abre la página del rival), objetivos con su estado y su puesto, las 5 últimas series (abren su resultado) y la clasificación de la fase de tabla más reciente, recortada a 5 filas alrededor de tu puesto. Cabe en 1280×720 y 1366×768 (E2E) |
| Sorteos ya vistos | En una sesión nueva, los sorteos de fases ya empezadas cuentan como vistos: reabrir la carrera no repite sus ceremonias |

### Previa

Diálogo nativo (`<dialog>` modal, como la ceremonia del sorteo). Datos: `career.overview.next`, `team.profile` de los dos equipos (forma) y el head-to-head de la proyección de #731. Las dos acciones mandan comandos que ya existen (`season.playSeries` y `season.simulateSeries`). En la Fase 5 «el coach» es el del contenido; con el staff (plan 29) será el head coach contratado.

**Hecho en #816:**

| Qué | Cómo |
| --- | --- |
| Previa (S1) | `careers/pre-series.tsx`: se abre al parar en tu serie. Rival, competición y fase, Bo y fearless (`career.overview.next.fearless`, el del formato de su competición), forma de los dos (`team.profile`, «Sin series» si no hay) y el head-to-head de la temporada o «Primer enfrentamiento de la temporada.». «Cerrar» o Esc la cierran: «Continuar» la vuelve a abrir sin jugar nada y dice en su descripción que tu serie espera |
| Head-to-head | `career.headToHead { opponent }` lo responde el host (no el núcleo) desde `projections_head_to_head` del año de la temporada, con tu equipo primero; antes de la carrera, `null`. Catálogo `careerSessionQueries` |
| «Jugar el draft» (S2) | `season.playSeries` con el temporizador de Ajustes. El draft se juega dentro del layout de la carrera; mientras dura, «Continuar» y las secciones quedan desactivadas («Tu serie está en juego.»), y Ajustes y «Menú principal» siguen. El resultado sale con «Volver a Inicio» |
| Reabrir a mitad | `season.seriesInPlay` (núcleo) da la serie en juego y sus hechos desde `series.started`, o `null`. El layout lo pide al abrir la sesión, así que la carrera vuelve al mismo paso del draft |
| «Que lo juegue el coach» (S3) | `season.simulateSeries`, una sola vez aunque se pulse dos (los botones esperan la respuesta; un reintento con la misma `expectedPosition` responde lo mismo, también tras reabrir). Abre `/carrera/serie/$series` y «Volver» lleva a Inicio |

### Directiva

Submódulo puro `career/objectives.ts`, sin RNG. Los objetivos dependen del puesto del equipo en su liga (por su `rank` entre los equipos de su liga, de 1 a N) y se fijan al crear la temporada, porque en la Fase 5 la plantilla no cambia.

**Cada liga real es una competición con tres splits** (`name.split`: winter, spring y summer), así que hay un objetivo de puesto **por split** (`LCK/winter`, la LCK Cup); una liga sin splits, como la ficticia, tiene uno solo (#800).

| Puesto en su liga | Objetivo de cada split | Objetivo de temporada |
| --- | --- | --- |
| Primer cuarto: `(rank − 1) × 4 < N` | Llegar a la final (`final`) | Clasificarse a Worlds |
| Segundo cuarto: `(rank − 1) × 2 < N` | Top 4 (`top4`) | Clasificarse a MSI o Worlds |
| Resto, con `rank` ≤ plazas de la última fase del split | Llegar a playoffs (`playoffs`) | Ninguno |
| Resto | No acabar último (`notLast`) | Ninguno |

- El objetivo de temporada solo nombra los internacionales a los que la liga tiene plaza; si no queda ninguno, no hay objetivo de temporada.
- **Puesto en el split:** quien llegó a una fase posterior del split va delante; dentro de la misma fase, su puesto en ella. Empatados, el mejor puesto. Se resuelve cuando todas las fases del split están terminadas, desempates incluidos.
- **Clasificación:** cumplido en cuanto el equipo tiene plaza en uno de sus internacionales; incumplido cuando su liga ha repartido todas sus plazas a ellos, o ha terminado.
- La carrera resuelve tras cada comando de la temporada y añade los veredictos al final del mismo bloque de hechos.

Hechos nuevos en el catálogo `career`:

| Hecho | Campos |
| --- | --- |
| `career.objectivesSet` | `leagueRank`, `leagueSize`, `objectives: [{ id, kind: "placement", competition, split?, target } \| { id, kind: "qualify", to: [...] }]` |
| `career.objectiveResolved` | `objective`, `met` y `placement` (puesto en el split) o `qualified` (internacional o `null`) |

El estado de la carrera guarda los objetivos y los ya resueltos; guardarlos en disco llega con #729.

Las dos reuniones son el mismo diálogo: al empezar, la lista de objetivos; tras resolver, el veredicto en una frase («Objetivo cumplido: top 4 en la LCK Cup. Acabasteis terceros»).

**Hecho en #817 (O6):**

| Qué | Cómo |
| --- | --- |
| Diálogo | `careers/board-meeting.tsx`, `<dialog>` modal como la previa. Al empezar: «Objetivos de la temporada 2026» y la lista (objetivo y split). Tras resolver: una frase por veredicto («Objetivo cumplido: llegar a la final en LCK Winter Split. Acabasteis en el puesto 1.»). «Cerrar» o Esc. El nombre y la descripción del diálogo lo anuncian al lector |
| Inicio de temporada | El primer «Continuar» de una carrera sin ningún día jugado para en la reunión, antes de jugar nada; el siguiente ya juega |
| Veredictos | Tras cada lote, y antes de jugar si hay alguno pendiente, la carrera compara `career.overview` con lo ya visto. Los del mismo día van en una sola reunión, que sale antes de la previa de tu serie. Si tu serie, jugada con el draft o por el coach, da un veredicto, la reunión se abre al volver a Inicio, sin esperar a «Continuar» (usuario, 02-12) |
| Visto | Sin hecho nuevo: la sesión lo guarda en la caché de consultas. Al reabrir, la temporada empezada y los veredictos anteriores cuentan como vistos |
| Textos | Inicio y la reunión comparten cómo se dice cada objetivo (`careers/objective-text.ts`) |

### Salida de la fase

**Hecho en #818:**

| Test | Cómo |
| --- | --- |
| X1 y A5 | `career/split-reopen.test.ts` (grupo lento, unos 25 s): T1 con contenido real juega la LCK Cup hasta el final del día de su veredicto. Draftea su primera serie, para poder cerrar a mitad del draft, y delega las demás. La referencia juega días enteros sin cerrar; fast-check (3 muestras) elige lotes de 1 a 4 series y puntos de cierre, y siempre cierra en la reunión inicial, la primera previa, el primer punto a mitad del draft y la reunión del veredicto. Cerrar es `saveCareer` y `readCareer` sin contenido empaquetado. Mismos hechos, mismo estado guardado y mismo `career.overview` |
| X2 | `e2e/career-split.spec.ts` (unos 20 s), a 1280×720: carrera ficticia con la semilla fijada en `career.create`, una serie con el draft y el resto con «Simular» hasta la reunión del veredicto de la Liga Rift (su único split). Tras cerrar y abrir la app, «Continuar» muestra la misma clasificación de Inicio, el mismo campeón y las mismas clasificaciones de playoffs y fase regular |

### Efectos

| Tema | Efecto |
| --- | --- |
| `SIM_VERSION` y goldens | Sin cambios: los objetivos no tocan la simulación ni el RNG. Los hechos `career.*` solo existen en la carrera |
| Persistencia (plan 13) | Los hechos nuevos se guardan como los demás; nada aparte |
| Exhibición y Torneo | Siguen en memoria (plan 13, P5) |
| Registro de decisiones | Las decisiones del 01-12 están en el índice (producto) y en `competicion.md` (Sandbox) |

## 4. Troceado en issues

Milestone «Fase 5 — Carrera v1». Creados el 01-12-2026.

| # | Issue | Área | Tests | Depende de |
| --- | --- | --- | --- | --- |
| #800 | `feat(career): set board objectives from the team's league rank and resolve them` | `area:career` | O1 a O5 | #728 |
| #801 | `feat(career): add career.overview and career.teams queries` | `area:career` | E1, I1 | #800 |
| #802 | `feat(desktop): main menu outside the career` | `area:ui` | M1, M2, M6 | — |
| #813 | `feat(desktop): career layout with its own sidebar and session` | `area:ui` | M3, M4, M5, K1, K3 | #802, #729 y #806 (plan 28) |
| #814 | `feat(desktop): career screens read the career content` | `area:ui` | K2 | #813 |
| #803 | `feat(desktop): team picker with the board's expectations` | `area:ui` | E2, E3 | #801 |
| #815 | `feat(desktop): career home and Continue to the next stop` | `area:ui` | A1 a A4, A6, I2, I3 | #801, #813 |
| #816 | `feat(desktop): pre-series choice between playing the draft and delegating` | `area:ui`, `area:draft` | S1 a S3 | #815, #731 |
| #817 | `feat(desktop): board meetings at season start and after each competition` | `area:ui` | O6 | #800, #815 |
| #818 | `test(career): play a split and its playoffs and reopen with the same result` | `area:career`, `area:persistence` | A5, X1, X2 | #816, #817 y #807 (plan 28) |

El #802 no depende de la carrera y puede ir ya: con él, «Carrera» aparece en el menú hasta que lleguen las pantallas del plan 28.

## 5. Decisiones del usuario (01-12-2026)

El usuario aceptó las seis recomendaciones.

| # | Tema | Decisión |
| --- | --- | --- |
| P1 | Fuera de la carrera | Menú principal a pantalla completa, sin barra lateral. Cada modo lleva «Menú principal»; Campeones, Base de datos, Ajustes y Salir son accesos secundarios del menú; «Salir» cierra la app sin confirmación por el mismo camino que la X (#862) |
| P2 | Dónde se avanza | Un solo botón «Continuar» en la cabecera de la barra lateral, visible en toda la carrera, hasta la siguiente parada. Sandbox y Torneo conservan sus tres botones |
| P3 | Fin de la temporada | Parada final con el resumen de objetivos; la segunda temporada llega con la offseason (Fase 6) |
| P4 | Consecuencias de los objetivos | Solo el veredicto, en la reunión y en Inicio; las consecuencias llegan con el presupuesto (plan 30) |
| P5 | Editor de formatos al crear la carrera | En la Fase 6, con la segunda temporada; en la Fase 5, los formatos reales |
| P6 | Temporada de exhibición | Pasa a «Sandbox» en el menú principal: es el primer paso del Sandbox de la Fase 10 |

## 6. Ampliación: despido y cambios de club (#1059)

- **Estado:** propuesta, a la espera de que el usuario apruebe las [preguntas abiertas](#64-preguntas-abiertas).
- **Fase:** 6 (necesita la offseason y la segunda temporada, y los veredictos de la Fase 5).
- **Decidido por el usuario (05-12-2026):** opción **«Despido y cambios de club»** al crear la carrera, **activada por defecto**. Con ella, la directiva puede despedirte si incumples los objetivos de forma grave; otros clubes te ofrecen banquillo al acabar la temporada o tras un despido, según tu reputación; aceptar cambia de club y conserva la carrera. Despedido y sin ofertas, **esperas ofertas** unas semanas del juego (pueden venir de equipos peores); si se acaba el plazo, fin de la carrera. Sin la opción, los veredictos solo informan, como en la Fase 5.

### 6.1 Cómo se le explica al jugador

Al crear la carrera decides si la directiva puede despedirte («Despido y cambios de club», activada por defecto). Si lo está, un mal año tiene consecuencias: tras el veredicto del último split, la directiva puede despedirte. También puedes recibir ofertas de otros clubes, y cuanto mejor sea tu reputación, mejores serán. Si aceptas una oferta, cambias de club y tu historial se conserva. Si te despiden y nadie te llama, esperas ofertas unas semanas del juego, aunque vengan de equipos peores; si pasa el plazo sin aceptar ninguna, la carrera termina.

| Dónde | Qué ve |
| --- | --- |
| Nueva carrera | La casilla «Despido y cambios de club», marcada, con una frase de lo que implica |
| Reunión de la directiva | Tras el veredicto, «Seguirás en el cargo» o «La directiva te despide» con los objetivos que lo motivan |
| Ofertas | Lista de clubes con su liga, puesto y plazo para responder; «Aceptar» y «Rechazar». Tu reputación, con el desglose de lo que la forma |
| Espera | Tras un despido sin ofertas: días que quedan y «Continuar» para esperar; «Continuar» se desactiva con una oferta pendiente que hay que responder |
| Fin de la carrera | Resumen del historial; la carrera se abre en solo lectura |

Guía: [carrera y directiva](../guia/carrera.md#despido-y-ofertas-próximamente).

### 6.2 Lista de tests

#### Opción al crear la carrera (`packages/core/career`)

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | `career.create` acepta `sacking: boolean`, `true` por defecto; queda en el hecho de creación y en el estado | Campo ausente: `true`. Valor que no es booleano: `invalid-format` |
| D2 | **Sin la opción nunca hay despido ni ofertas**: ninguna temporada, con cualquier semilla y objetivos incumplidos, produce hechos `career.sacked` ni `career.offer*` (propiedad, fast-check) | Todos los objetivos incumplidos, cinco temporadas seguidas |
| D3 | La opción no cambia la simulación: con y sin ella, mismos hechos de temporada hasta el primer veredicto que cambie algo | Misma semilla y equipo |
| D4 | La pantalla «Nueva carrera» muestra la casilla marcada y manda su valor; el texto dice qué implica | ES y EN; teclado completo |

#### Despido

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| D5 | El despido es una función pura de los veredictos de la temporada (`career/sacking.ts`, sin RNG): mismos veredictos y umbrales, misma decisión con cualquier semilla (propiedad) | Sin veredictos (liga sin splits y sin objetivo de temporada): no hay despido |
| D6 | Con los umbrales de [S1](#64-preguntas-abiertas), un incumplimiento grave despide y uno leve no | Justo en el umbral: no despide un objetivo menos, sí uno más |
| D7 | La decisión se toma una vez, al resolverse el último objetivo de la temporada, en el mismo bloque de hechos, y la reunión muestra el veredicto y el despido juntos | Objetivo de temporada que se resuelve después del último split: se espera a él |
| D8 | Despedido, `career.sacked { season, missed, reason }` deja al usuario sin club hasta que acepte una oferta; no se puede avanzar la temporada ni jugar series | Cerrar y reabrir tras el despido: sigue despedido |
| D9 | Una racha de temporadas con incumplimientos leves se acumula según [S1](#64-preguntas-abiertas) | Una temporada cumplida entre medias reinicia la cuenta |
| D10 | El despido no ocurre en la primera temporada si [S2](#64-preguntas-abiertas) lo protege | Carrera que empieza a mitad de contenido: cuenta desde su primera temporada |

#### Reputación y ofertas

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | `reputation(career)` es una función pura de los hechos (puestos finales, títulos, internacionales y nivel de la liga) en punto fijo (escala 10.000) y da el desglose por conceptos | Primera temporada: parte del puesto del equipo en su liga |
| R2 | La reputación no se guarda: se recalcula desde los hechos y es la misma al reabrir (como las proyecciones) | Carrera de cinco temporadas reabierta en un punto cualquiera |
| R3 | Más reputación nunca da peores ofertas: el nivel máximo de club ofrecible no baja al subir la reputación (propiedad) | Reputación en el mínimo y en el máximo |
| O7 | Al acabar cada temporada, con la opción, el núcleo genera 0 a N ofertas con un flujo de RNG propio (`career.offers`, derivado de la semilla, la temporada y el día); mismas entradas, mismas ofertas | Otra semilla: otras ofertas. Misma semilla con y sin cerrar la app en medio: las mismas |
| O8 | Cada oferta es de un club distinto del tuyo, de una liga que existe en el contenido y con plaza posible por las reglas de importados (plan 21) | Liga con plazas de importados llenas; contenido ficticio con una sola liga |
| O9 | Una oferta lleva `club`, `expires` (día) y `offerId`; solo puede haber una por club | Dos ofertas del mismo club el mismo día: una |
| O10 | Un equipo que no tiene sentido ofrecer (el actual, o uno que acaba de despedirte) no sale | El único otro club posible: sale una oferta |
| O11 | Una oferta caduca en su día: `career.offerExpired` y desaparece de la lista | Caduca el mismo día que llega otra |

#### Cambiar de club

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | `career.acceptOffer { offerId }` cambia el equipo de la carrera, rechaza las demás ofertas (`career.offerExpired`) y fija los objetivos del club nuevo (O1) al empezar su temporada | Aceptar durante la temporada o tras un despido: mismos hechos |
| C2 | **La carrera se conserva**: mismo fichero, mismo id, misma fecha, palmarés y proyecciones anteriores; el historial lleva el club de cada temporada | Volver a un club en el que ya estuviste |
| C3 | Con el cambio, el club anterior pasa a ser un equipo de la IA y el nuevo deja de serlo en el mismo bloque de hechos; sus series pendientes las juega el usuario | Cambio con una serie del club anterior a medias: no se permite, la oferta espera a que acabe |
| C4 | Comandos idempotentes por `expectedPosition` (plan 04): aceptar dos veces no cambia dos veces | Aceptar una oferta ya caducada: `offer-expired` |
| C5 | `career.declineOffer` quita la oferta; rechazarlas todas con club propio sigue la carrera | Rechazar estando despedido: sigue la espera |
| C6 | Quien tiene un club y recibe una oferta puede ignorarla; la carrera no se para en una oferta que no vence | Oferta que vence antes de la siguiente parada |

#### Espera tras el despido

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| W1 | Despedido y con alguna oferta, hay que responderla; sin ofertas empieza la espera: `career.waitingStarted { until }`, con el plazo de [S3](#64-preguntas-abiertas) | Ofertas que llegan el mismo día del despido: no hay espera |
| W2 | Durante la espera, «Continuar» avanza los días; cada día puede traer una oferta con su RNG | El plazo acaba el mismo día que llega una oferta: la oferta cuenta |
| W3 | Con la espera, el nivel de los clubes ofrecibles baja a medida que pasan los días ([S4](#64-preguntas-abiertas)), así que las ofertas pueden venir de equipos peores que el anterior | Reputación máxima: sigue habiendo ofertas, de mejor nivel |
| W4 | Si acaba el plazo sin aceptar, `career.ended { reason: "unemployed" }`: la carrera pasa a solo lectura (historial, palmarés, base de datos) y no admite comandos de temporada | Reabrir una carrera terminada lleva al resumen (como A4) |
| W5 | Mientras se espera, la temporada del contenido sigue avanzando sin el usuario (la IA juega todo) y la espera nunca cruza el inicio de la temporada siguiente salvo que [S3](#64-preguntas-abiertas) lo permita | Plazo que acaba en pleno año |
| W6 | Una oferta aceptada el último día del plazo evita el fin | Aceptar el día siguiente: `career-ended` |

#### Ironman, copias y carreras anteriores

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| I4 | Con ironman, despido y fin de la carrera valen igual: no se restaura una copia para evitarlos, salvo para recuperar un fichero dañado (plan 28). Sin ironman, se puede restaurar la copia de antes del despido | Copia mensual anterior al despido |
| I5 | Una carrera terminada se puede exportar, importar y borrar; importar crea una carrera nueva, también terminada | Ironman: exportar sigue permitido |
| I6 | Una carrera guardada antes de la opción abre con `sacking` = valor de [S5](#64-preguntas-abiertas) por una migración numerada (plan 13, M1) y no cambia sus hechos | Migración aplicada dos veces: sin efecto; carrera con `sim_version` anterior: sube sin tocar hechos |
| I7 | Una carrera con la opción, abierta en una versión que no la conoce, da `career-too-new`: no se pierden los hechos nuevos | Versión intermedia sin el despido pero con el esquema nuevo |

#### Pantallas

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | La reunión muestra el despido junto al veredicto y el lector lo anuncia | Despido y objetivos cumplidos a la vez: no puede pasar (D6) |
| U2 | La pantalla de ofertas muestra el club, su liga y puesto, el plazo y la reputación con su desglose; «Aceptar» pide confirmación | 1280×720 y 1366×768 sin scroll con 5 ofertas; ES y EN |
| U3 | «Continuar» no avanza con una oferta obligatoria sin responder y su tooltip dice por qué | Espera sin ofertas: «Continuar» avanza |
| U4 | E2E (`_electron`): carrera ficticia con semilla fija e incumplimiento forzado, despido, espera, oferta aceptada, cerrar y abrir muestra el club nuevo y el historial del anterior | Variante sin ofertas hasta el plazo: fin de la carrera |

### 6.3 Diseño

| Tema | Diseño |
| --- | --- |
| Opción | `sacking: boolean` en `career.create` y en el hecho de creación; también en `meta` de la carrera para que `careers.list` no tenga que leer hechos. Valor por defecto `true` en el comando, no en el estado |
| Núcleo | Submódulos puros de `packages/core/career`: `sacking.ts` (decisión desde los veredictos, sin RNG), `reputation.ts` (desde los hechos) y `offers.ts` (ofertas con el flujo `career.offers`, derivado por hash de semilla, temporada y día, como el resto de flujos del plan 05). Sin DOM, `fs` ni reloj; enteros o punto fijo |
| Hechos nuevos | `career.sacked { season, missed, reason }`, `career.offerReceived { offerId, team, expires }`, `career.offerExpired { offerId }`, `career.offerDeclined { offerId }`, `career.offerAccepted { offerId, from, to }`, `career.waitingStarted { until }` y `career.ended { reason }`. Claves con nombre y forma canónica (plan 04) |
| Comandos | `career.acceptOffer { offerId }` y `career.declineOffer { offerId }`, idempotentes por `expectedPosition` |
| Estado | El equipo actual, las ofertas abiertas, el plazo de espera y `ended` salen de plegar los hechos; el equipo deja de ser constante de la carrera. La reputación se recalcula y no se guarda |
| Despido y reuniones | El despido va en el mismo bloque que el último `career.objectiveResolved` (D7); la reunión (O6) muestra las dos cosas |
| Cambio de club | Un solo hecho cambia el equipo; los objetivos del club nuevo (O1) se fijan al empezar su temporada. Las proyecciones guardan el club por temporada |
| Migración | Una migración numerada añade `sacking` a `meta` y al estado con el valor de S5; sin tocar los hechos |
| Pantallas | `careers/offers.tsx` (diálogo modal como la reunión) y la casilla de «Nueva carrera»; la espera reutiliza «Continuar» con un modo nuevo de parada («Oferta» y «Fin de la carrera») |
| Fase | 6. Depende de la offseason y la segunda temporada, de las reglas de importados (plan 21) y de que exista el presupuesto (plan 30) para no solapar consecuencias: el despido es la primera consecuencia de los objetivos y el presupuesto, otra aparte |
| `SIM_VERSION` y goldens | Sin cambios: la simulación de partidas no cambia. Los flujos nuevos no se mezclan con los de la temporada |
| Efectos en otros planes | Plan 28 (casilla, `careers.list`, estado «terminada», ironman); plan 13 (migración); plan 17 (el club anterior pasa a la IA); plan 21 (plazas) |

**Issues propuestos** (se crean al aprobar el plan, milestone de la Fase 6): `feat(career): sacking option stored with the career`, `feat(career): decide sacking from the season verdicts`, `feat(career): derive reputation from the facts`, `feat(career): club offers with their own RNG stream`, `feat(career): accept an offer and change club`, `feat(career): wait for offers after sacking and end the career`, `feat(desktop): sacking checkbox, offers dialog and end of career` y `test(career): sacked, wait and change of club survive reopen`.

### 6.4 Preguntas abiertas

| # | Pregunta | Recomendación |
| --- | --- | --- |
| S1 | **Umbrales del despido.** Qué es «grave» | Despedir si incumples **todos** los objetivos de split de la temporada y el de temporada (si lo hay); o si incumples más de la mitad dos temporadas seguidas. Un incumplimiento aislado, nunca. Solo se despide con una función pura de los veredictos |
| S2 | ¿Protección en la primera temporada? | No hay despido en la primera temporada del equipo, ni al cambiar de club: ganas un año de margen. Evita despidos por un equipo recién heredado |
| S3 | **Duración de la espera** | 28 días del juego desde el despido, sin pasar del inicio de la siguiente temporada; con uno de menos de 28 días, el resto. Pasado el plazo, fin de la carrera |
| S4 | **Qué clubes pueden ofrecerte** | El tope de nivel baja con la espera: al día 0 hasta el nivel que da tu reputación; cada semana sin aceptar, un cuarto de la tabla menos. Ofertas por temporada: 0 a 3 con club y 1 a 3 tras el despido |
| S5 | **Reputación** y valor para las carreras anteriores | Reputación de 0 a 10.000: 40 % puestos finales de las últimas 3 temporadas, 30 % títulos e internacionales, 30 % nivel de la liga del club; solo hechos, con desglose visible. Las carreras anteriores a la opción abren con `sacking = false`: se crearon sin ese riesgo y el usuario puede activarlo al cargarlas, una vez |
| S6 | ¿Se puede cambiar la opción durante la carrera? | No, salvo activar la de una carrera anterior (S5). Fijarla al crear evita que se use para esquivar un despido |
| S7 | Si hay una oferta con club, ¿es obligatorio responder? | No: se puede ignorar hasta que caduque. Solo es obligatorio responder tras el despido |
