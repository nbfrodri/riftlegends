# Plan 14: carrera, calendario, bucle diario y directiva

- **Estado:** hecho, también la [ampliación del despido](#6-ampliación-despido-y-cambios-de-club-1059); aprobado (01-12-2026) con las [decisiones del usuario](#5-decisiones-del-usuario-01-12-2026).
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
| Competición, calendario, mercado, campeones y base de datos leyendo la carrera | Editor de formatos al crear la carrera (Fase 10, [P5](#5-decisiones-del-usuario-01-12-2026)) |

**Ya decidido y no se reabre:** sin despido en la Fase 5, que pasa a ser una opción de la carrera ([§6](#6-ampliación-despido-y-cambios-de-club-1059), 05-12); la IA de cada equipo sale de su coach y no hay dificultad que elegir (21-11); antes de cada serie el usuario elige si draftea o delega (22-11); una serie empezada no se abandona (26-11); el avance se para en los sorteos (plan 33); un módulo `career` con un estado y una posición (plan 13).

## Cómo se le explica al jugador

Eres el manager de un equipo real y juegas su temporada. Al elegir equipo ves lo que espera la directiva, que depende del puesto del equipo en su liga: cuanto mejor es, más exige. Avanzas con «Continuar», que para solo cuando pasa algo tuyo: un sorteo, una reunión de la directiva, tu serie o el fin de la temporada. Antes de cada serie eliges jugar el draft tú o dejárselo al coach. Los objetivos no tienen consecuencias todavía: dan un veredicto (cumplido o no) en la reunión y en Inicio.

| Dónde | Qué ve |
| --- | --- |
| Nueva carrera | Ligas, clubes y lo que pide cada directiva, con plantilla, staff y dinero ([plan 28 §6](28-gestor-de-carreras.md#66-paso-1-el-club-2007)) |
| Barra lateral | Escudo, fecha del juego y «Continuar» (o el motivo por el que no se puede) |
| Inicio | Próxima serie con los dos equipos y sus últimas 5 series, avisos, objetivos con su estado y puesto, y la tabla o el cuadro de tu fase |

Guía: [carrera y directiva](../guia/carrera.md).

## 2. Lista de tests

### Menú principal y navegación (`apps/desktop/src/renderer`)

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| M1 | La app arranca en el menú principal: Carrera («Continuar», «Nueva carrera», «Cargar»), Draft rápido, Torneo y Sandbox, más Campeones, Base de datos, Ajustes y Salir (#862) | Sin carreras guardadas, «Continuar» y «Cargar» no aparecen |
| M2 | Fuera de la carrera no hay barra lateral; cada modo lleva un botón «Menú principal» que vuelve al menú ([P1](#5-decisiones-del-usuario-01-12-2026)). Va en una barra de la página bajo la barra de la ventana, con las secciones del modo como pestañas a la derecha (#833) | Un torneo en curso se conserva al volver al menú mientras la app está abierta, como hoy |
| M3 | «Mi club», debajo de Correo, abre la ficha del equipo actual y queda marcado. «Volver» recupera la pantalla anterior | Tras cambiar de club abre el nuevo. Sin club desaparece. La barra cabe plegada y desplegada a 1280×720 |
| M4 | La cabecera muestra la fecha. El escudo y el nombre abren la misma ficha que «Mi club» | Barra plegada: solo el escudo y el nombre en el tooltip |
| M5 | «Menú principal» desde la carrera cierra su sesión (ya guardada) y vuelve al menú; «Continuar» la reabre en el mismo punto | Con la serie del usuario a medias, confirma antes y dice por dónde seguirá; vuelve al mismo paso (plan 13, D2 y #2239) |
| M6 | Ajustes abierto desde la carrera vuelve a la carrera con «Volver»; abierto desde el menú, al menú | La pestaña se conserva (plan 32, P2). A mitad de una serie no pregunta y «Volver» deja en el mismo paso (#2239) |

### Elegir equipo (`packages/core/career`, pantalla)

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | `career.teams { content }` lista por liga los equipos que se pueden elegir (las ligas top del contenido), con logo, liga y los objetivos que les pondría su directiva | Contenido ficticio: sus ligas; una liga sin equipos no aparece |
| E2 | El selector muestra las ligas con su logo, los equipos de la liga elegida y, del elegido, lo que espera su directiva en una frase | La liga más grande cabe en 1280×720 sin scroll de página; teclado completo |
| E3 | Elegir un equipo lo pasa a `career.create` (plan 13, C1); un equipo que no está en el contenido da `invalid-format` y se muestra junto al selector | ES y EN |

### Avance del calendario

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | «Continuar» juega día a día, en lotes como hoy, hasta la siguiente parada: un sorteo, una reunión de la directiva, una petición de un jugador (desde #1886; [plan 17](17-decisiones-de-jugadores.md#peticiones)), tu serie o el fin de la temporada | Varias paradas el mismo día: sorteo, después directiva, después tu serie. Las series del día que van detrás de la tuya esperan a que la juegues (#1035). «Un día» (#1074), bajo «Continuar», juega solo el día actual con el modo `step` y para en tu serie y en un sorteo igual |
| A2 | Mientras avanza, la fecha de la cabecera sube y el botón pasa a «Parar», que detiene al acabar el lote en curso | Cerrar la app durante el avance: al reabrir, la carrera está en el último lote guardado (plan 13, P2) |
| A3 | Con «Al llegar tu serie: Simular» (plan 32), tu serie no para el avance: la juega el coach | El resultado sale en Inicio |
| A4 | Tras la última serie del año, parada «Temporada terminada» con el resumen de objetivos; desde #1429, «Continuar» abre la pretemporada del año siguiente ([§7](#7-segunda-temporada-1429)) | Reabrir una carrera terminada lleva a ese resumen |
| A5 | Misma semilla, equipo y decisiones dan los mismos hechos, se avance con «Continuar» o día a día (test del núcleo) | Lotes de distinto tamaño (`maxSeries`) |
| A6 | Dentro de la carrera, el hub de Competición no tiene controles de avance propios: solo se avanza con «Continuar» ([P2](#5-decisiones-del-usuario-01-12-2026)) | En Sandbox y Torneo los controles siguen como hoy |

### Inicio de la carrera

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| I1 | `career.overview` da fecha, próxima serie del equipo (rival, competición, fase, Bo y día), objetivos con su estado y las 5 últimas series | Sin próxima serie (eliminado o fin de temporada): `next: null` |
| I2 | Inicio lo muestra con el partido primero; un clic en el rival abre su página y uno en una serie jugada (tuya o del rival), su resultado. Todos los avisos van en una lista: primero lo que falló, luego lo que espera respuesta ([plan 56](56-correo-del-manager.md#hecho-en-2121)) y luego las novedades | Sin próxima serie o rival por decidir: lo dice en texto. Más de cuatro avisos: los cuatro primeros; lo que espera respuesta está entero en Correo (#2123) |
| I3 | Inicio cabe en 1280×720 y 1366×768 sin scroll de página | En inglés |
| I2b | En una eliminatoria, Inicio muestra tus cruces, el siguiente rival y adónde vas si ganas o pierdes. Cada resultado abre su serie y «Ver cuadro», la fase (#2232) | Rival por decidir, caída al cuadro inferior, perdedor que sigue en otra fase, eliminado, subcampeón y campeón de un split. Ganar una serie que solo ordena a los que ya están fuera sigue siendo «Eliminado» (LCP). La última fase jugada se queda hasta tu siguiente serie de liga |
| I2c | Con tabla, dice si estás en las plazas que siguen en el split, y si ya es definitivo, y marca el corte (#2232) | Antes de la primera serie, solo las plazas. Si todos los puestos dan lo mismo, nada. Corte fuera de las cinco filas: lo dice el número de plazas |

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
| Barra lateral (M3, M4) | Inicio, Correo, Mi club, Calendario, Plantilla, Staff, Mercado, Finanzas, Competición, Ranking, Campeones, Base de datos, Tu trayectoria, Entrenamiento, Noticias e Historial. Entrenamiento, «Próximamente». Pie: Ajustes y «Menú principal» (la barra de título no repite el suyo). Cabecera: escudo, nombre del equipo (de la copia del contenido) y fecha. Plegada, solo el escudo con el nombre en el tooltip. Lo seleccionado, con relleno. Alt+B pliega o despliega la barra, y plegada o no se recuerda (`riftlegends.sidebar.expanded`) |
| Salir (M5) | «Menú principal» manda `core.end(sessionId)` (canal `core:end`; main comprueba el marco y el host valida el id). El host olvida la sesión y cierra el fichero de la carrera, así que se puede borrar. «Continuar» la vuelve a abrir en el mismo punto, también a mitad del draft |

**Hecho en #814 (K2):** `career.overview` dice qué contenido copió la carrera (`content`) y `CareerSessionProvider` lo reparte. Dentro de la carrera, Mercado, Campeones y Base de datos usan su sesión (`BrowseSessionProvider`, sin abrir una de draft rápido ni leer su draft en curso), y los nombres de equipo de Competición y las series piden ese contenido (`useContentSet`). Fuera de la carrera siguen con el de la app. Así una carrera ficticia con la app en contenido real muestra sus equipos, jugadores y campeones.

### Menú principal

Pantalla completa con el estilo Caja. Cuatro entradas grandes (Carrera, Draft rápido, Torneo, Sandbox) y una fila secundaria (Campeones, Base de datos, Ajustes). Carrera abre «Continuar» (la última carrera jugada), «Nueva carrera» y «Cargar», que son pantallas del plan 28.

### Elegir equipo

`career.teams { content }` es una consulta del módulo `career` que responde sin carrera creada, con el contenido empaquetado. Devuelve las ligas top con sus equipos y, de cada uno, los objetivos que le pondría la directiva (la misma función que O1). Forma (#801): `{ year, leagues: [{ id, teams: [{ id, name, short?, leagueRank, leagueSize, objectives }] }] }`, con `year` el año de la primera temporada (#806), ligas en el orden de los formatos y equipos por `leagueRank`; las internacionales y las ligas sin equipos no salen. El selector (liga con logo y lista de equipos) es un componente que usa la pantalla «Nueva carrera» del plan 28.

**Pantalla:** el paso del club de «Nueva carrera» ([plan 28 §6.6](28-gestor-de-carreras.md#66-paso-1-el-club-2007), #2007) sustituye a `TeamPicker` (#803) y añade a `career.teams` la plantilla, el staff, el dinero y el puesto en el mundo de cada club. Al cambiar de liga se elige su primer club (usuario, 02-12).

### Avance: «Continuar» y sus paradas

Se reutiliza `useSeasonAdvance` con un modo nuevo, «hasta la siguiente parada». Las paradas salen de comparar `career.overview` y `season.overview` antes y después de cada lote, como hace ya el sorteo (plan 33):

| Parada | Cómo se detecta | Qué abre |
| --- | --- | --- |
| Sorteo | Un sorteo pasa a `ready` (plan 33, SV20) | La ceremonia |
| Reunión de la directiva | Un objetivo pasa a resuelto, o empieza la temporada | La reunión (O6) |
| Plaza en Worlds (#2034, [plan 12](12-plazas-extra-de-worlds.md)) | `season.overview` trae las plazas extra y una es de tu liga | El diálogo con las dos ligas que la ganan |
| Mercado (#1741, [plan 17](17-decisiones-de-jugadores.md#calendario-de-las-ventanas)) | `season.overview.stops` trae algo que no estaba al pulsar: abre la ventana, algo te toca o es el último día | Un diálogo con todo lo del mercado de ese día ([plan 17](17-mercado.md#hecho-en-1743)), antes de la previa |
| Tu serie | `competition.seriesPending` (como hoy) | La previa (S1) |
| Fin de la temporada | Todas las competiciones `finished` | El resumen (A4) |

No hace falta un comando nuevo ni un hecho de «visto»: si el usuario cierra en una reunión, el veredicto sigue en Inicio. El botón «Continuar» vive en la cabecera de la barra lateral, bajo la fecha, y se ve en todas las pantallas de la carrera ([P2](#5-decisiones-del-usuario-01-12-2026)).

### Inicio

El partido manda (elegido por el usuario el 24-12, [#1996](https://github.com/nbfrodri/riftlegends/issues/1996)). El teclado y el lector de pantalla siguen el mismo orden que la vista: partido, avisos, directiva, clasificación y ranking.

```
┌──────────────────────────────────────────────────────────────┐
│ [escudo] Gen.G              Hoy              T1 [escudo]     │
│ 3.º en la liga  1.º mundo   5 abr   3.º mundo  4.º en la liga│
│ [los cinco titulares]    LCK, Bo3      [los cinco titulares] │
│ Últimas series [][][][][]        Últimas series [][][][][]   │
├──────────────────────────────┬───────────────────────────────┤
│ Aviso                        │ Aviso                         │
├────────────────────────┬─────┴───────────┬───────────────────┤
│ La directiva           │ Clasificación   │ Ranking mundial   │
│ confianza, dinero y    │ 5 filas a tu    │ los 5 primeros    │
│ objetivos              │ alrededor       │ y tu puesto       │
└────────────────────────┴─────────────────┴───────────────────┘
```

Todo sale de `career.overview` (I1) más las consultas de temporada que ya existen. Forma (#801): `{ team, year, day, next, objectives, recent }`; `year` y `day` son los de `season.overview` (la fecha se pinta con `dayDate`), `next` es `{ series, competition, stage, day, bestOf?, round?, opponent }` o `null`, cada objetivo lleva `status` (`pending`, `met` o `missed`) y su `placement` o `qualified`, y `recent` son las 5 series de `team.profile`. Antes de `career.create` responde `null`.

**Hecho en #815:**

| Qué | Cómo |
| --- | --- |
| «Continuar» (A1, A2) | `useSeasonAdvance` tiene el modo `stop` y devuelve las paradas alcanzadas en orden: `draw`, `meeting`, `requests` (un jugador pide algo, #1618), `series` y `end`. La reunión se detecta por un `career.objectiveResolved` en los hechos del lote y, como el sorteo, para al cerrar el día. Varias paradas del mismo día llegan juntas. El avance vive en el layout de la carrera; el botón está bajo la fecha y, mientras juega, es «Parar». Con la barra plegada es un botón de icono con el nombre en el tooltip |
| Sorteo en la carrera | Es una parada: la ceremonia acaba en «Cerrar» y al cerrarla el avance no sigue (en Sandbox y Torneo sí sigue, plan 33) |
| Tu serie (A1, A3) | Con «Parar», «Continuar» para en la previa (#816) y, cerrada esta, la reabre y dice por qué espera («Tu serie contra T1 está pendiente.»). Con «Simular», también la que ya esperaba: la juega el coach y el avance sigue. Si la carrera se reabre en el día de tu serie, `season.playDay` responde `wrong-action` y la serie se toma del calendario de ese día |
| Fin (A4) | Con la temporada acabada, Inicio muestra el resumen («Temporada 2026 terminada» y los objetivos cumplidos) y «Continuar» abre la pretemporada del año siguiente ([§7](#7-segunda-temporada-1429)). Despedido, «Continuar» queda desactivado con el motivo en su tooltip y en su descripción. Las paradas que no son un sorteo llevan a Inicio |
| Inicio (I2, I3), rehecho en #1996 | `careers/home/`. **Partido** (`next-series.tsx`): los dos equipos con sus titulares, su puesto en la tabla y en el mundo y sus últimas 5 series; en el centro, «Hoy», «Mañana» o la fecha. Acabada la temporada, el resumen con el puesto en cada objetivo. **Avisos** (`alerts.tsx`): una lista con una sola forma; cada origen (`alert-sources.tsx`) solo añade los suyos. **Directiva** (`board.tsx`): confianza, lo que queda para fichar y para sueldos, y objetivos. La fase la elige `home-phase.ts`: la de la próxima serie, salvo que sea una tabla en la que aún no has jugado, o la última jugada. Una eliminatoria sale de `competition.bracket` (I2b); una tabla, con cinco filas alrededor de tu puesto y el estado de `competition.race` (I2c). Cabe en 1280×720 y 1366×768 (E2E) |
| Clasificado o eliminado (I2c) | `stage-race.ts` lee de los formatos qué da cada puesto dentro de su split: la fase que lo cierra, un play-in o nada. `rank-range.ts` calcula los puestos aún posibles. Con pocas series por jugar prueba todos los resultados con los criterios de la liga; antes, cuenta solo victorias y da el empate por no resuelto. En Swiss sigue los emparejamientos por balance. Es una consulta: sin hechos ni estado |
| Sorteos ya vistos | En una sesión nueva, los sorteos de fases ya empezadas cuentan como vistos: reabrir la carrera no repite sus ceremonias |

### Previa

Diálogo nativo (`<dialog>` modal, como la ceremonia del sorteo). Datos: `career.overview.next`, `team.profile` de los dos equipos (forma) y el head-to-head de la proyección de #731. Las dos acciones mandan comandos que ya existen (`season.playSeries` y `season.simulateSeries`). En la Fase 5 «el coach» es el del contenido; con el staff (plan 29) será el head coach contratado.

**Hecho en #816:**

| Qué | Cómo |
| --- | --- |
| Previa (S1) | `careers/pre-series.tsx`: se abre al parar en tu serie. Rival, competición y fase, Bo y fearless (`career.overview.next.fearless`, el del formato de su competición), forma de los dos (`team.profile`, «Sin series» si no hay) y el head-to-head de la temporada o «Primer enfrentamiento de la temporada.». «Cerrar» o Esc la cierran: «Continuar» la vuelve a abrir sin jugar nada y dice en su descripción que tu serie espera |
| Head-to-head | `career.headToHead { opponent }` lo responde el host (no el núcleo) desde `projections_head_to_head` del año de la temporada, con tu equipo primero; antes de la carrera, `null`. Catálogo `careerSessionQueries` |
| Balance en Roles (#764) | `career.playerRecords { players }` lo responde el host desde `projections_players`: victorias y derrotas de cada jugador con cada campeón sumadas en todas las temporadas; antes de la carrera, `null`. Roles lo pide por quinteto y lo muestra como «Carrera» |
| «Jugar el draft» (S2) | `season.playSeries` con el temporizador de Ajustes. El draft se juega dentro del layout de la carrera; mientras dura, «Continuar» y las secciones quedan desactivadas («Tu serie está en juego.»), y Ajustes y «Menú principal» siguen. El resultado sale con «Volver a Inicio» o por la barra lateral (#2239) |
| Reabrir a mitad | `season.seriesInPlay` (núcleo) da la serie en juego y sus hechos desde `series.started`, o `null`. El layout lo pide al abrir la sesión, así que la carrera vuelve al mismo paso del draft |
| «Que lo juegue el coach» (S3) | `season.simulateSeries`, una sola vez aunque se pulse dos (los botones esperan la respuesta; un reintento con la misma `expectedPosition` responde lo mismo, también tras reabrir). Abre `/carrera/serie/$series` y «Volver» lleva a Inicio |

**Hecho en #2239 (salir de una serie):**

| Qué | Cómo |
| --- | --- |
| Serie decidida | Al caer el último nexo en pantalla, la barra lateral queda libre. Ir a una sección o «Continuar» cierra la serie como «Volver a Inicio»; la reunión, la plaza en Worlds o el aviso del mercado salen una vez, sobre la sección elegida. Antes de ese momento sigue bloqueada, y su club, fecha y número de Correo son los de antes de la serie, para no desvelar el resultado |
| «Menú principal» a mitad | `careers/leave-series.tsx`: el diálogo de confirmar de la app. «Tu serie está guardada. Seguirás en el draft del mapa 2.», con «Seguir jugando» (foco inicial, también con Escape) y «Salir al menú». Con la serie decidida no pregunta, y al volver sigue en su resultado. Si el draft no se puede leer, sale sin preguntar |
| Reanudar | El núcleo ya ha jugado el mapa cuando ves su partida. `careers/series-mark.ts` guarda en los ajustes de la app, por carrera, si mirabas la partida o su resultado, y qué reuniones y plazas se habían contado ya: las que trae el último mapa salen una vez, después de verlo. Tras cerrar la carrera o la app, el mapa empieza de nuevo con el mismo resultado. La marca se descarta si no es de la última serie o si el guardado es anterior (copia restaurada), y se borra con la carrera; «Restablecer ajustes» la conserva. Sin ella, sigue en el paso siguiente |
| Ajustes | Sin preguntar. La partida sigue en el mismo segundo y en pausa; el segundo solo vive en memoria |
| Barra lateral en la serie | `careers/sidebar-expanded.ts`: se contrae sola al jugar o ver una serie (también en `/carrera/serie/$series`, entera, sin moverse al cambiar de pestaña) y al salir vuelve a como estaba. Lo que se cambie a mano (botón o Alt+B) vale para esa serie y no toca la preferencia guardada. Entra ya contraída, sin animación, para no recolocar el tablero ni el mapa a mitad |

### Directiva

Submódulo puro `career/objectives.ts`, sin RNG. Los objetivos dependen del puesto del equipo en su liga (por su `rank` entre los equipos de su liga, de 1 a N) y se fijan al crear la temporada, porque en la Fase 5 la plantilla no cambia.

**Cada liga real es una competición con tres splits** (`name.split`: winter, spring y summer), así que hay un objetivo de puesto **por split** (`LCK/winter`, la LCK Cup); una liga sin splits, como la ficticia, tiene uno solo (#800).

| Puesto en su liga | Objetivo de cada split | Objetivo de temporada |
| --- | --- | --- |
| 1.º | Llegar a la final (`final`) | Worlds |
| Hasta el primer cuarto, con 3 puestos como mínimo y 4 como máximo | Top 4 (`top4`) | Worlds si su puesto entra en las plazas de la liga; en el último que entra, MSI o Worlds |
| Resto de la mitad alta: `(rank − 1) × 2 < N` | Top 6 (`top6`), o playoffs si caben menos de 6 | Igual: solo si su puesto entra |
| Resto, con `rank` ≤ plazas de la última fase del split | Llegar a playoffs (`playoffs`) | Ninguno |
| Resto | No acabar último (`notLast`) | Ninguno |

**Cambiado en #2236** (usuario, 30-12): antes se pedía la final a todo el primer cuarto y se cumplía el 62 %. La regla vive en `career/objective-rules.ts` y solo lee datos de los formatos: plazas de playoffs y plazas internacionales al empezar la temporada (la extra de Worlds aún no se sabe). `askedByPlaceSince`, en el estado y opcional, dice desde qué temporada se usa: una ya empezada conserva la regla por cuartos (`BY_QUARTER`). Sin migración ni cambios en los hechos.

| Medido (336 temporadas de club, dos carreras reales) | Antes | Ahora | Banda |
| --- | --- | --- | --- |
| Objetivos cumplidos | 62 % | 72 % | |
| Por puesto: 1.º, 2.º, 3.º, 4.º, resto de la mitad alta, los demás | 78, 53, 50, 45, 43, 74 % | 78, 77, 65, 61, 68, 74 % | 60–80 % |
| Por liga: CBLOL, LCK, LCP, LCS, LEC, LPL | 68, 60, 64, 67, 62, 57 % | 77, 72, 72, 75, 71, 68 % | ≥ 65 % |
| Temporadas malas (más de la mitad fallada) y con todo fallado | 27 y 10 % | 15 y 4 % | |
| Despidos de la IA por temporada (58 clubes) | 12,8 | 2,5 (4,5 sin contar lo que queda) | |
| Veredictos sin despido que restan 80 puntos o más | | Ninguno de 684 (6 % sin contar lo que queda) | |
| Recorte del presupuesto por objetivos fallados | 19,2 % | 13,7 % | |

- El puesto en su liga (`rank`) es el sembrado el primer año. Después es su [prestigio](30-aficion-y-prestigio.md), que cambia cada pretemporada (#2015). Una temporada se juzga con el puesto con el que empezó.
- El objetivo de temporada solo nombra los internacionales a los que la liga tiene plaza; si no queda ninguno, no hay objetivo de temporada.
- **Puesto en el split:** quien llegó a una fase posterior del split va delante; dentro de la misma fase, su puesto en ella. Empatados, el mejor puesto. Se resuelve cuando todas las fases del split están terminadas, desempates incluidos.
- **Clasificación:** cumplido en cuanto el equipo tiene plaza en uno de sus internacionales; incumplido cuando su liga ha repartido todas sus plazas a ellos, o ha terminado.
- La carrera resuelve tras cada comando de la temporada y añade los veredictos al final del mismo bloque de hechos.

Hechos nuevos en el catálogo `career`:

| Hecho | Campos |
| --- | --- |
| `career.objectivesSet` | `leagueRank`, `leagueSize`, `objectives: [{ id, kind: "placement", competition, split?, target } \| { id, kind: "qualify", to: [...] }]` |
| `career.objectiveChanged` | `team`, `season`, `objective`, `target` y `dilemma`: una decisión del club deja un objetivo de split sin resolver en otro puesto (plan 55, #2086). Todos leen los objetivos de `clubObjectives`: los del puesto más estos cambios. Lo emite `dilemma.answer` (#2087) |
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
| Presupuesto (#1612) | La reunión de inicio, y la de un club nuevo, lleva al lado los dos números de la directiva con su desglose y «Pedir más» ([plan 30](30-finanzas.md#pretemporada-y-pedir-más-1612)). No se puede cerrar mientras se espera la respuesta. Desde #1622, Inicio dice lo que queda de los dos y abre [Finanzas](30-finanzas.md#pantalla-finanzas-1622) |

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
| P3 | Fin de la temporada | Parada final con el resumen de objetivos; la segunda temporada llega con la offseason (Fase 6). **Hecho en #1429:** desde la parada final, «Continuar» abre la pretemporada del año siguiente ([§7](#7-segunda-temporada-1429)) |
| P4 | Consecuencias de los objetivos | Solo el veredicto, en la reunión y en Inicio; las consecuencias llegan con el presupuesto (plan 30) |
| P5 | Editor de formatos al crear la carrera | En la Fase 10, con los ascensos (cambiado por el usuario el 26-12; antes, en la Fase 6). Hasta entonces, los formatos reales |
| P6 | Temporada de exhibición | Pasa a «Sandbox» en el menú principal: es el primer paso del Sandbox de la Fase 10 |

## 6. Ampliación: despido y cambios de club (#1059)

- **Estado:** decisiones del usuario del 06-12-2026 recogidas en [§6.4](#64-decisiones-del-usuario-06-12-2026); hecho (#1097–#1105, #1760 y #1604). **Hecho en #1099:** reputación derivada de los hechos (`career/reputation.ts`, R1 a R5), sin estado guardado ni migración; el nivel de liga sale de los sembrados de sus equipos y el techo de ofertas (`maxOfferLevel`) es la propia reputación en la escala de nivel. **Hecho en #1100:** `career/offers.ts` (O7 a O15, C6) con el flujo `SCOPES.offers = 11` (semilla, temporada, día), sin estado guardado ni migración; `maxOfferLevel(reputación, díasEsperados)` baja 50 por día sin club, con suelo de 2.500. El idioma de trabajo es la región del club y el nivel del club sale de su sembrado. **Hecho en #1101:** el enganche con la pretemporada y el cambio de club (ver §6.3). Las [vacantes de la IA](52-ia-de-los-clubes.md#44-despido-de-managers-de-la-ia-1604) ya generan ofertas durante la temporada. Las pantallas, en #1104 (ver §6.3).
- **Fase:** 6 (necesita la offseason y la segunda temporada, y los veredictos de la Fase 5).
- **Decidido por el usuario (05-12-2026):** opción **«Despido y cambios de club»** al crear la carrera, **activada por defecto**. Con ella, la directiva puede despedirte si incumples los objetivos de forma grave; otros clubes te ofrecen banquillo según tu reputación; aceptar cambia de club y conserva la carrera. Despedido y sin ofertas, **esperas ofertas**; si se acaba el plazo, fin de la carrera. Sin la opción, los veredictos solo informan, como en la Fase 5.

### 6.1 Cómo se le explica al jugador

Al crear la carrera decides si la directiva puede despedirte («Despido y cambios de club», activada por defecto). Si lo está, en Inicio ves la **confianza de la directiva**: sube con cada objetivo cumplido, baja con cada incumplido y se revisa tras cada veredicto. Si llega a cero, te despiden salvo en tu primer año con ese club. Otros clubes te ofrecen banquillo, sobre todo en la pretemporada, y mejores cuanto mayor sea tu reputación; si aceptas, cambias de club y tu historial se conserva. Si te despiden y nadie te llama, esperas ofertas hasta el inicio de la próxima temporada, aunque vengan de equipos peores; si entonces no tienes club, la carrera termina. «Tu trayectoria» reúne tus clubes, resultados, trofeos, despidos y reputación.

| Dónde | Qué ve |
| --- | --- |
| Nueva carrera | «Despido y cambios de club», activado, con una frase de lo que implica, en el paso «Ajustes de la carrera» ([plan 28 §6](28-gestor-de-carreras.md#6-ampliación-paso-ajustes-de-la-carrera-1506)) |
| Inicio | El medidor de confianza de la directiva, con lo que la subió o bajó |
| Reunión de la directiva | Tras el veredicto, «Seguirás en el cargo» o «La directiva te despide» y los objetivos que lo motivan |
| Ofertas | Club, liga, puesto, idioma de trabajo y plazo; «Aceptar» y «Rechazar». La reputación, con su desglose |
| Espera | Tras un despido sin ofertas, «Continuar» avanza hasta la siguiente oferta y se para en ella |
| Tu trayectoria | Clubes y fechas, resultados por temporada, trofeos, despidos y reputación |
| Fin de la carrera | Resumen del historial; la carrera se abre en solo lectura |

Guía: [carrera y directiva](../guia/carrera.md#despido-y-ofertas).

### 6.2 Lista de tests

#### Opción al crear la carrera (`packages/core/career`)

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | `career.create` acepta `sacking: boolean`, `true` por defecto; queda en el hecho de creación y en el estado | Campo ausente: `true`. Valor que no es booleano: `invalid-format` |
| D2 | **Sin la opción nunca hay despido ni ofertas**: ninguna temporada, con cualquier semilla y objetivos incumplidos, produce hechos `career.sacked` ni `career.offer*` | Todos los objetivos incumplidos, cinco temporadas seguidas (propiedad, fast-check) |
| D3 | La opción no cambia la simulación: con y sin ella, mismos hechos de temporada hasta el primer veredicto que cambie algo | Misma semilla y equipo |
| D4 | El paso «Ajustes de la carrera» muestra la opción activada y manda su valor; el texto dice qué implica (J2 y J3 del [plan 28](28-gestor-de-carreras.md#63-lista-de-tests)) | ES y EN; teclado completo |
| D11 | La opción es fija durante la carrera: no hay comando para cambiarla | Excepción: una carrera anterior a la opción puede activarla una sola vez (I6) |

#### Confianza de la directiva y despido

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| T1 | `boardTrust(career)` es una función pura de los veredictos (`career/sacking.ts`, sin RNG): sube con cada objetivo cumplido y baja con cada incumplido, con el desglose por objetivo. Misma entrada, mismo valor con cualquier semilla (propiedad) | Sin objetivos (liga sin splits y sin objetivo de temporada): no cambia |
| T2 | **Calibración:** la confianza solo llega a cero con un fallo grave (al menos dos objetivos resueltos en la temporada y todos incumplidos, ninguno por poco) o repetido (más de la mitad incumplidos dos temporadas seguidas, donde uno por poco cuenta medio), y solo cuando lo que queda ya no puede evitarlo; un fallo aislado, nunca (propiedad sobre todas las combinaciones de veredictos de una y dos temporadas) | Justo en el umbral: un incumplimiento menos no despide, uno más sí |
| T3 | Una temporada cumplida entre dos malas no las suma como seguidas | Cumplir solo el objetivo de temporada |
| T4 | Inicio muestra el medidor y lo que lo movió; el lector anuncia el valor | Opción desactivada: no hay medidor |
| D7 | **Cambiado el 16-12 ([plan 52](52-ia-de-los-clubes.md#44-despido-de-managers-de-la-ia-1604), P2):** la directiva mira la confianza en **cada veredicto de split**, igual para el usuario y los clubes de la IA. Con confianza a cero, `career.sacked { season, reason }` se emite una vez, en el mismo bloque que ese `career.objectiveResolved`; la reunión muestra veredicto y despido juntos. Lo pendiente de la temporada en curso cuenta como aún salvable (#2236), así que un fallo aislado nunca despide (T2) | Dos de tres objetivos incumplidos de lejos tras un año malo: despide a mitad de temporada, porque el tercero ya no lo arregla. Uno de tres: no |
| D8 | Despedido, el usuario no tiene club: no se puede jugar series ni avanzar la temporada sin su club hasta aceptar una oferta o acabar la espera | Cerrar y reabrir tras el despido: sigue despedido |
| D10 | **Sin despido en tu primera temporada de la carrera ni en la primera con un club nuevo**, aunque la confianza llegue a cero | Cambio de club a mitad de temporada: esa temporada también cuenta como primera |

#### Reputación

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | `reputation(career)` va de 0 a 10.000 en punto fijo: 40 % puestos de las últimas 3 temporadas, 30 % títulos e internacionales y 30 % nivel de la liga donde se lograron; da el desglose | Menos de 3 temporadas: pesa lo que hay |
| R2 | El valor inicial sale del club con el que arrancas (su puesto y el nivel de su liga) | Equipo último de una liga menor: valor bajo, nunca negativo |
| R3 | No se guarda: se recalcula desde los hechos y es la misma al reabrir en cualquier punto | Carrera de cinco temporadas |
| R4 | Más reputación nunca da peores ofertas: el nivel máximo de club ofrecible no baja al subir (propiedad) | Reputación en el mínimo y en el máximo |
| R5 | Un título en una liga fuerte pesa más que el mismo puesto en una débil | Mismo puesto en dos ligas |

#### Ofertas

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| O7 | La ventana principal es la **pretemporada**, tengas club o no: el núcleo genera 0 a N ofertas con un flujo de RNG propio (`career.offers`, derivado de semilla, temporada y día); mismas entradas, mismas ofertas | Otra semilla: otras ofertas. Con y sin cerrar la app en medio: las mismas |
| O12 | **A mitad de temporada** solo llegan ofertas de clubes con la vacante abierta, es decir, que acaban de despedir a su manager (`career.vacancyOpened`); con la opción desactivada no hay vacantes que ofrecer | Liga sin ningún despido de la IA: ninguna oferta |
| O13 | La calidad de los clubes ofrecidos depende de la reputación y baja cuanto más esperas despedido | Reputación máxima tras mucha espera: sigue habiendo ofertas |
| O8 | Cualquier liga y región del contenido, también segunda división; nunca el club actual ni el que acaba de despedirte | Contenido ficticio con una sola liga |
| O14 | En otra región, la oferta lleva el idioma de trabajo del club y aplica la regla ya decidida (IDEA §7): quien no lo habla, comunica peor hasta aprenderlo | Mismo idioma: sin penalización |
| O15 | Oferta de un equipo de segunda división: solo con ascensos activados en la carrera (decisión del 23-11) hay camino de ascenso; por defecto (franquicias), sigue en su liga | Carrera con franquicias: sin ascenso |
| O9 | Una oferta lleva `offerId`, `team`, `expires` y `kind` (`preseason` o `vacancy`); solo una por club | Dos del mismo club el mismo día: una |
| O11 | Una oferta caduca en su día (`career.offerExpired`) y sale de la lista | Caduca el mismo día que llega otra |
| C6 | **Con club, las ofertas se pueden ignorar** y caducan; «Continuar» no se para en ellas | Oferta que vence antes de la siguiente parada |

#### Cambiar de club

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | `career.acceptOffer { offerId }` cambia el equipo de la carrera y rechaza las demás ofertas (`career.offerExpired`) | Aceptar en pretemporada, a mitad de temporada o tras un despido: mismos hechos de cambio |
| C7 | **A mitad de temporada** sigues la temporada del club nuevo desde ese punto (sus series ya jugadas son de la IA) y su directiva te fija objetivos al llegar (`career.objectivesSet`), contando solo lo que queda | Llegar con un split a medias: su objetivo se muestra y, si se cumple, suma confianza; si no, no la baja (decisión del usuario del 16-12). Igual el de temporada (clasificarse) si la liga del club ya empezó. Los splits que empiezan después cuentan como siempre |
| C2 | **La carrera se conserva**: mismo fichero, id, fecha, palmarés y proyecciones; el historial lleva el club de cada temporada | Volver a un club en el que ya estuviste |
| C3 | El club anterior contrata un manager de la IA y el del nuevo pasa a la bolsa, en el mismo bloque de hechos ([plan 52 §4.5](52-ia-de-los-clubes.md#45-relevo-cuando-el-usuario-cambia-de-club)) | Serie del club anterior a medias: la oferta espera a que acabe |
| C4 | Comandos idempotentes por `expectedPosition`: aceptar dos veces no cambia dos veces | Oferta caducada: `offer-expired` |
| C5 | `career.declineOffer` quita la oferta; despedido, la espera sigue | Rechazar todas con club propio: la carrera sigue |

#### Espera tras el despido

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| W1 | Despedido sin ofertas, `career.waitingStarted { until }` con `until` = inicio de la próxima temporada | Despido con la pretemporada ya abierta: espera a la de la temporada siguiente |
| W2 | Durante la espera, «Continuar» avanza hasta la siguiente oferta y se para en ella; **tras un despido se para en cada oferta hasta responderla** | Varias ofertas el mismo día: una sola parada |
| W3 | Si al llegar `until` no tienes club, `career.ended { reason: "unemployed" }`: la carrera pasa a solo lectura (historial, palmarés, base de datos) | Aceptar una oferta el último día evita el fin; al día siguiente, `career-ended` |
| W4 | Mientras esperas, la temporada sigue sin ti (la IA juega todo) y pueden llegar vacantes de mitad de temporada y ofertas de pretemporada (O12, O7) | Pretemporada sin ninguna oferta: fin al inicio |
| W5 | Reabrir una carrera terminada lleva al resumen y a «Tu trayectoria» (como A4) | Ironman: igual |

#### Tu trayectoria

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| Y1 | `career.trajectory` (consulta del módulo `career`, proyección de los hechos) da por temporada el club, las fechas de llegada y salida, los resultados (puestos, objetivos cumplidos), los trofeos, los despidos y la reputación | Carrera sin cambios de club: un solo tramo |
| Y2 | Cambios de club a mitad de temporada: dos tramos en la misma temporada, cada uno con sus fechas y resultados | Cambio el mismo día de empezar la temporada |
| Y3 | La página enlaza con el historial del [plan 27](00-plan-general.md) (palmarés, partidos y perfiles) y funciona en carreras terminadas | Plan 27 sin implementar: sin enlaces rotos, solo la trayectoria |
| Y4 | La página cabe en 1280×720 y 1366×768; ES y EN; la reputación con su desglose | Cinco clubes en la lista: scroll solo de la lista |

#### Perfil del manager (posterior: se trocea aparte, no bloquea esta ampliación)

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | `career.create` acepta nombre, nacionalidad e idioma del manager, que se guardan en el hecho de creación y encabezan «Tu trayectoria»; el manager no tiene estadísticas ni atributos | Campos ausentes: valores por defecto; idioma o nacionalidad que no existen: `invalid-format` |
| P2 | El idioma del manager entra en la regla de idioma de trabajo de un club nuevo (O14) | Mismo idioma que el club: sin penalización |

#### Ironman, copias y carreras anteriores

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| I4 | Con ironman, despido y fin valen igual: no se restaura una copia para evitarlos, salvo para recuperar un fichero dañado (plan 28). Sin ironman se puede restaurar la de antes del despido | Copia mensual anterior al despido |
| I5 | Una carrera terminada se puede exportar, importar y borrar; importar crea una nueva, también terminada | Ironman: exportar sigue permitido |
| I6 | Una carrera guardada antes de la opción abre con `sacking = false` por una migración numerada (plan 13, M1) sin tocar sus hechos, y puede activarla **una sola vez** | Migración aplicada dos veces: sin efecto. Activada, no se vuelve a desactivar |
| I7 | Una carrera con la opción, abierta en una versión que no la conoce, da `career-too-new` | Versión intermedia con el esquema nuevo |

#### Pantallas

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | La reunión muestra el despido junto al veredicto y el lector lo anuncia | Despido y objetivos cumplidos a la vez: imposible (T2) |
| U2 | Ofertas: club, liga, puesto, idioma de trabajo, plazo y reputación con su desglose; «Aceptar» pide confirmación | 5 ofertas en 1280×720 y 1366×768 sin scroll de página; ES y EN |
| U3 | Tras un despido, «Continuar» se para en cada oferta pendiente y su tooltip lo dice | Espera sin ofertas: avanza |
| U4 | E2E (`_electron`): carrera ficticia con semilla fija e incumplimiento forzado, despido, espera, oferta aceptada; al reabrir se ve el club nuevo y «Tu trayectoria» con el anterior | Variante sin ofertas hasta el inicio de la temporada: fin de la carrera |

### 6.3 Diseño

**Hecho en #1097 (D1, D11, I6):** `sacking` en `career.create` (por defecto `true`), en `career.created` (opcional: las carreras antiguas no lo llevan) y en el estado guardado, junto a `sackingChosen` (falso en las carreras anteriores a la opción, que pueden llamar una vez a `career.enableSacking`; emite `career.sackingEnabled`). La migración v6 pone `sacking = false` y `sackingChosen = false` sin tocar los hechos. La columna de `meta` para `careers.list` se añade con la casilla y el estado «terminada» (#1104 y plan 28), cuando algo la lea.

**Hecho en #1103 (Y1 a Y3):** proyección `projections_trajectory` (caché de los hechos, versión 2 de las proyecciones: se rehace al abrir): filas «llegada a un club», «puesto en una fase», «objetivo resuelto» y «despido», con el día de la temporada, de `career.created`, `season.created`, `career.objectiveResolved`, `career.offerAccepted` y `career.sacked`. `trajectory(proyecciones)` (`career/trajectory.ts`) las une en tramos por temporada y club, con fechas, resultados, objetivos, trofeos (del palmarés; cada título, al tramo en que se ganó, y ninguno si ya no dirigías el club) y despido; los hechos de ofertas y despido aún no existen, así que solo los cubren los tests de la proyección. La consulta `career.trajectory` la responde el host desde la proyección (`null` antes de la carrera). La reputación no va: se recalcula de los hechos (R3, #1099). Y4 (página) es de #1104.

**Lo cerca que te quedas (#2236, usuario 30-12).** `career/verdict-grade.ts` gradúa cada veredicto de puesto con los hechos que ya había: `champion`, `onePlace` (un puesto) u `oneRound` (la ronda de playoffs justo por debajo). Los que caen en la misma ronda de dos cuadros gemelos, como los dos cruces del Knights Road de la LPL, reciben la misma: el puesto sigue el orden del formato, no lo lejos que llegó cada uno. Un fallo por poco cuenta medio y ser campeón suma media ganancia más si la temporada no es mala. Clasificarse sigue en sí o no. Acabar último es siempre un fallo entero: si no, un club que siempre acaba último nunca pasaría de la mitad y no habría despido. `board.steps` y los objetivos de `career.overview` dicen lo que movió cada veredicto (`moved`).

**Contar lo que queda (#2236, usuario 30-12).** Durante la temporada, un objetivo pendiente cuenta como aún salvable, igual para el usuario y la IA: ni suma ni resta, pero entra en el total. Antes solo contaban los resueltos, y fallar de lejos el primer split restaba un 90 %.

- **Ejemplo con tres objetivos fallados de lejos:** la confianza baja al 94 %, al 37 % y a 0.
- **Garantías (propiedades en `sacking.test.ts`):** cumplir nunca baja la confianza y fallar nunca la sube; ningún veredicto resta 80 puntos o más sin despedir, salvo si es el único objetivo de la temporada; no se despide por algo que lo pendiente aún puede evitar.
- **Un split al que ya no se llega no está pendiente** (`pendingObjectives`). Se sabe en cuanto acaba la última fase que podía llevar a él. En la LPL, el 5.º y el 6.º del grupo bajo de primavera ya no juegan el verano: si fallaron el invierno de lejos, el aviso de que otro fallo despide sale durante los playoffs de primavera, para ti y para los clubes de la IA.
- **La temporada en juego es una de las dos que cuentan desde que empieza**, no desde su primer veredicto, como ya pasaba en la IA. También en «Pedir más».

**Confianza y despido (#1098, #1159 y #1760).** `career/sacking.ts` calcula la confianza de 0 a 10.000 con enteros, sin azar. Empieza llena. Cada veredicto actualiza el balance de la temporada y se aplica T2 con la anterior. Al llegar a cero, `career.sacked { season, reason: "grave" | "repeated" }` se emite una sola vez en el mismo bloque del veredicto, aunque queden objetivos pendientes. Despedido, los comandos de temporada dan `wrong-action`. Con la opción activa, `career.overview` incluye `board { trust, steps }`.

`Career.history` y `Career.sacked` se guardan desde la migración v7. Al cerrar el primer año de cada club o un año con la opción apagada, `career.nextSeason` marca la temporada con `protected: true`. No cuenta para un fallo repetido. La [IA](52-ia-de-los-clubes.md#44-despido-de-managers-de-la-ia-1604) aplica la misma regla. Sin cambios de esquema en #1760.

**Hecho en #1101 (C1 a C5 y C7):** `career.nextSeason` guarda la temporada cerrada como la lee la reputación (`records`, las 3 últimas, iguales a las de los hechos), caduca las ofertas abiertas de la temporada cerrada y sortea las de pretemporada (`preseasonOffers`, día 0, con la reputación de `records`). Jugar días caduca las que vencen (`career.offerExpired`). `career.acceptOffer { offerId }` emite `career.offerAccepted { offerId, from, to }`, caduca las demás y `career.objectivesSet` del club nuevo sin los objetivos ya decididos; cambia `team` y `humanTeam`, quita el despido y vacía `history`: la directiva nueva no conoce al club anterior, así que esa temporada se cierra protegida (D10) sin un campo propio, también si no tuvo veredictos (llegada con todo decidido). Lo que ya está en juego al llegar lleva `inherited: true` (`inheritedOnArrival`): el objetivo de un split con alguna serie jugada y el de temporada (clasificarse) con alguna serie de la liga del club jugada (las ligas empiezan en semanas distintas). Incumplido, `currentSeason` lo deja fuera y no baja la confianza; cumplido, cuenta como cualquier otro. El guardado pone el club nuevo en `meta.team`, que leen la lista de carreras y la pantalla de carga. Con una serie tuya en juego, `wrong-action` (C3); oferta caducada o respondida, `offer-expired`. `career.declineOffer` emite `career.offerDeclined`. La reputación de los hechos sigue `career.offerAccepted`: la temporada es del club con el que acabas, con sus títulos, y el valor inicial es el del club que tienes en la primera. Esquema v14 (migración de estado: `offers: []`, `records: []`; carrera congelada `schema-v13.sql`).

**Hecho en #1102 y #1105 (W1 a W5, I4, I5):** `career/waiting.ts`, sin migración ni cambios de esquema.

- **Espera.** El bloque del despido termina con `career.waitingStarted { day, until }`: el día de la temporada y el año cuyo inicio la cierra. La temporada se queda sin equipo del usuario, así que `season.playDay` la juega entera con la IA; el club anterior no da más veredictos. Los comandos del club propio siguen en `wrong-action`.
- **Ofertas.** Con una oferta abierta, `season.playDay` y `career.nextSeason` dan `wrong-action` hasta responderla. El techo baja con los días desde `day`, también al pasar de año (O13).
- **Pretemporada y fin.** `career.nextSeason` ya funciona sin club: la temporada nueva no lleva `humanTeam` ni objetivos, solo sortea sus ofertas. Si en su primer `season.playDay` sigues sin club, no se juega nada (un día que no toca se rechaza como siempre): sale `career.ended { reason: "unemployed" }` y desde ahí todo comando da `career-ended`. Las consultas siguen.
- **Estado.** El plazo sale de `sacked.season`. El día en que empezó la espera y el fin salen de los hechos al abrir. En una carrera despedida antes de esta versión falta ese día, así que su espera no baja el techo de las ofertas.
- **Reputación y trayectoria.** Una temporada cuenta para el club con el que la acabas, y solo hasta el día en que lo dejas. El despido guarda en `records` la temporada si su liga ya había acabado, con los títulos de hasta ese día; lo que el club gane después no es tuyo. El tramo de la trayectoria termina el día del despido.
- **Carrera guardada.** Una oferta abierta de un equipo que no está en la temporada es `career-damaged`.
- **Consultas.** `career.offers` da las ofertas abiertas con liga, puesto, región, idioma y plazo, también al reabrir. `career.overview` lleva `ended` y, despedido, `next: null`.
- **Tests.** `career-waiting.test.ts` (núcleo) y `core-host/career-sacked.test.ts` (SQLite real, cerrando durante la espera, tras cambiar de club y al terminar), los dos en el grupo lento.

**Hecho en #1104 (U1 a U4, T4, Y4 y la pantalla de W5):** en `renderer/careers/`.

- **Inicio con club.** `board-trust.tsx`: la confianza con palabra (alta desde el 80 %, baja hasta el 50 %), porcentaje y lo que la movió cada temporada. En una carrera anterior a la opción, en su sitio va el control para activarla, con aviso. Con ofertas abiertas, uno de los [avisos](#inicio) por club.
- **Reunión.** Tras el veredicto, «Seguirás en el cargo.» o el despido con su motivo. La directiva de un club nuevo se presenta al llegar, también a mitad de temporada.
- **Ofertas.** `offers.tsx`: diálogo modal con la reputación y su desglose. Aceptar y rechazar piden confirmación en el mismo diálogo, con sus consecuencias. El idioma se nombra por la región, porque el núcleo no tiene nombres de idiomas.
- **Sin club.** `no-club-home.tsx`: la espera o el fin de la carrera, con la reputación y los clubes. «Continuar» gana las paradas `offers` y `ended`.
- **Tu trayectoria.** `trajectory.tsx`, en la barra lateral. Solo la lista tiene scroll. Cada trofeo abre su competición en el Historial ([plan 27](27-historial.md)).
- **Consultas.** `career.overview` lleva además `reputation` con sus partes (la misma con la que se sortean las ofertas), `board.protected` y `canEnableSacking`.
- **Pendiente.** El estado «terminada» en `careers.list` pide una columna en `meta`, es decir, una migración.

| Tema | Diseño |
| --- | --- |
| Opción | `sacking: boolean` en `career.create`, el hecho de creación y `meta` (para que `careers.list` no lea hechos). Por defecto `true` en el comando |
| Núcleo | Submódulos puros de `packages/core/career`: `sacking.ts` (confianza y despido desde los veredictos, sin RNG), `reputation.ts` (desde los hechos), `offers.ts` (ofertas y vacantes con el flujo `career.offers`, derivado por hash de semilla, temporada y día, plan 05) y `trajectory.ts` (proyección). Sin DOM, `fs` ni reloj; enteros o punto fijo |
| Hechos nuevos | `career.sacked { season, reason }`, `career.vacancyOpened { team }`, `career.offerReceived { offerId, team, expires, kind }`, `career.offerExpired`, `career.offerDeclined`, `career.offerAccepted { offerId, from, to }`, `career.waitingStarted { until }` y `career.ended { reason }`. Claves con nombre y forma canónica (plan 04) |
| Comandos | `career.acceptOffer` y `career.declineOffer`, idempotentes por `expectedPosition`; `career.enableSacking` (una vez, solo carreras anteriores) |
| Estado | El equipo actual, las ofertas abiertas, la espera y `ended` salen de plegar los hechos. Confianza y reputación se recalculan y no se guardan. Trayectoria: proyección `projections_trajectory` (caché, se rehace al abrir si falta, plan 13) |
| Despido y reuniones | El despido va en el mismo bloque que el `career.objectiveResolved` que deja la confianza a cero, en cualquier split (D7, cambiado el 16-12); la reunión (O6) muestra las dos cosas |
| Cambio de club | Un solo hecho cambia el equipo, también a mitad de temporada; sus objetivos se fijan al llegar (C7). Las proyecciones guardan el club por tramo de temporada |
| Idioma y ascensos | Reutiliza las reglas de idioma de trabajo (IDEA §7, plan 17) y de ascensos de la carrera (decisión del 23-11), sin reglas nuevas |
| Pantallas | `careers/offers.tsx` (diálogo modal como la reunión), el medidor en Inicio, la casilla de «Nueva carrera» y `careers/trajectory.tsx`; «Continuar» gana las paradas «Oferta» y «Fin de la carrera» |
| Fase | 6, tras la offseason y la segunda temporada, las reglas de importados (plan 21) y el presupuesto (plan 30): el despido es la primera consecuencia de los objetivos y el presupuesto, otra aparte |
| `SIM_VERSION` y goldens | Sin cambios: la simulación de partidas no cambia. Los flujos nuevos no se mezclan con los de la temporada |
| Efectos en otros planes | Plan 28 (casilla, `careers.list`, estado «terminada», ironman); plan 13 (migración y proyección); plan 17 (club anterior a la IA, idioma); plan 21 (plazas); plan 27 (historial) |

**Issues propuestos** (se crean al aprobar el plan, milestone de la Fase 6): `feat(career): sacking option stored with the career`, `feat(career): board trust and sacking from the season verdicts`, `feat(career): derive reputation from the facts`, `feat(career): preseason and vacancy offers with their own RNG stream`, `feat(career): accept an offer and change club, also mid-season`, `feat(career): wait for offers after sacking and end the career`, `feat(career): manager trajectory projection`, `feat(desktop): sacking checkbox, trust meter, offers dialog and trajectory page` y `test(career): sacked, wait and change of club survive reopen`.

### 6.4 Decisiones del usuario (06-12-2026)

| # | Tema | Decisión |
| --- | --- | --- |
| S1 | Despido | **Confianza de la directiva**, visible en Inicio: sube con cada objetivo cumplido, baja con cada incumplido y a cero hay despido. Calibrada para llegar a cero solo con un fallo grave (dos o más objetivos resueltos y todos incumplidos) o repetido (más de la mitad dos temporadas seguidas); uno aislado, nunca. Determinista, sin RNG. Desde el 30-12, un fallo por poco cuenta medio y lo pendiente, como aún salvable (#2236). **Desde el 16-12** ([plan 52](52-ia-de-los-clubes.md), P2) se mira en cada veredicto de split, también para la IA |
| S2 | Protección | Sin despido en tu primera temporada de la carrera ni en la primera con un club nuevo |
| S3 | Espera | Tras un despido sin ofertas, esperas **hasta el inicio de la próxima temporada**; si entonces no tienes club, fin de la carrera (solo lectura). Mientras esperas, «Continuar» avanza hasta la siguiente oferta |
| S4 | Ofertas | Ventana principal: la **pretemporada**, tengas club o no. A mitad de temporada, solo de clubes que acaban de despedir a su manager. Calidad según reputación, más baja cuanto más esperas. Se puede cambiar de club a mitad de temporada y su directiva te fija objetivos al llegar. Cualquier liga y región, también segunda división; en otra región aplica el idioma de trabajo (IDEA §7). El ascenso desde segunda, solo con ascensos activados (23-11); por defecto, franquicias |
| S5 | Reputación | 0 a 10.000: 40 % puestos de las últimas 3 temporadas, 30 % títulos e internacionales, 30 % nivel de la liga donde se lograron; valor inicial según el club con el que arrancas. Las carreras anteriores a la opción abren con `sacking = false` |
| S6 | Opción fija | No cambia durante la carrera (como el ironman); las carreras antiguas abren sin despido y pueden activarla una sola vez |
| S7 | Responder ofertas | Con club, se pueden ignorar y caducan; tras un despido, «Continuar» se para en cada oferta hasta responder |
| S8 | Tu trayectoria | Página del manager, enlazada con el historial del plan 27: clubes y fechas, resultados por temporada, trofeos, despidos y reputación |
| S9 | Perfil del manager | Sin estadísticas ni atributos propios: las mejoras vienen del staff (22-11). Como mucho, al crear la carrera, nombre, nacionalidad e idioma; el idioma cuenta para el idioma de trabajo (IDEA §7). «Tu trayectoria» es su ficha |

## 7. Segunda temporada (#1429)

**Hecho en #1429** (Fase 6, sin cambiar la partida ni `SIM_VERSION`):

| Tema | Cómo |
| --- | --- |
| Comando | `career.nextSeason {}`, solo en la parada final (si no, `wrong-action`); sin club, ver la espera en [§6.3](#63-diseño). Crea la temporada del año siguiente con `season.create`, los formatos y equipos que guardó la temporada cerrada (una versión nueva de la app con otros formatos no cambia una carrera en curso) y `career.team` como equipo del usuario, y emite `career.objectivesSet` con los objetivos del año. Es la **pretemporada**: la temporada creada, sin días jugados. Ahí los jugadores cumplen un año ([plan 16](16-curvas-de-edad.md#hecho-en-1432-y-1433)) y empieza la offseason (plan 17) |
| Semilla | `deriveSeed(semilla de la temporada cerrada, SCOPES.season, año)`, un flujo nuevo (`season: 15`; el 14 es de #1585); no cambia ningún flujo existente ni los goldens |
| Directiva | La temporada cerrada pasa a `history` con sus veredictos; la primera con cada club (o con la opción apagada) va con `protected: true` (D10, #1159), así que el despido de la segunda solo llega con un fallo grave. Los veredictos vuelven a empezar |
| Series | Los ids de serie no llevan el año ([plan 13](13-persistencia.md#persistencia-packagespersistence)): el guardado que cierra una temporada (`closedSeason` en el registro del comando) mueve sus filas de `series` a `<año>:<id>` en la misma transacción. Las de la temporada en juego siguen con el id tal cual. La carga lee todas: el host comprueba también las archivadas al abrir, importar y restaurar (registro válido, con el id de su clave y años seguidos desde la primera temporada hasta la anterior a la que está en juego), y el núcleo solo recibe las de la temporada en juego. Los formatos y equipos guardados de la temporada se comprueban igual, con el esquema de `season.create`, para que un fichero dañado no se descubra en la parada final; si aun así llegan mal, `career.nextSeason` responde `career-damaged` |
| Esquema | v13, migración vacía: una versión anterior de la app leería las filas archivadas como series de la temporada en juego, así que rechaza la carrera como más nueva (`career-too-new`). Carrera congelada `schema-v12.sql` (la v12 es de #1331) |
| Pantalla | En la parada final, «Continuar» envía `career.nextSeason` y abre la reunión de los objetivos del año nuevo en Inicio. La reunión y los sorteos vistos se guardan por año, así que los del año nuevo se abren otra vez. Despedido, «Continuar» sigue la espera y se para en cada oferta (#1102 y #1104, [§6](#6-ampliación-despido-y-cambios-de-club-1059)); solo se desactiva cuando la carrera termina |
| Series de temporadas cerradas (#1595) | `season.seriesSummary` y `season.matchView` aceptan `season` (el año). El host lee del fichero solo el registro de esa serie. Dan lo mismo que antes de cerrar la temporada, también al reabrir la carrera ([plan 13](13-persistencia.md#repetir-una-serie-de-otro-año-1595)) |
| Tests | `career/career-next-season.test.ts` (grupo lento, liga de cuatro equipos) y `next-season.test.ts` (núcleo); `persistence/test/series.test.ts` (filas de la temporada cerrada) y `crash.test.ts` (matar el proceso en cada escritura del cierre de temporada); `core-host/careers.test.ts` y `transfer.test.ts` (filas archivadas dañadas al abrir, restaurar e importar); `core-host/career-seasons.test.ts` (grupo lento): dos temporadas en SQLite real, sin perder ni pisar ninguna serie de la primera, y cerrar en la pretemporada y a mitad de la segunda da lo mismo que seguir sin cerrar. En pantalla, `career-home.test.tsx` y `e2e/career-home.spec.ts` |
