# Plan 14: carrera, calendario, bucle diario y directiva

- **Estado:** propuesta (01-12-2026), pendiente de las [preguntas](#5-preguntas-para-el-usuario).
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
| Competición, calendario, mercado, campeones y base de datos leyendo la carrera | Editor de formatos al crear la carrera ([P5](#p5-editor-de-formatos-al-crear-la-carrera)) |

**Ya decidido y no se reabre:** sin despido (19-11); la IA de cada equipo sale de su coach y no hay dificultad que elegir (21-11); antes de cada serie el usuario elige si draftea o delega (22-11); una serie empezada no se abandona (26-11); el avance se para en los sorteos (plan 33); un módulo `career` con un estado y una posición (plan 13).

## 2. Lista de tests

### Menú principal y navegación (`apps/desktop/src/renderer`)

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| M1 | La app arranca en el menú principal: Carrera («Continuar», «Nueva carrera», «Cargar»), Draft rápido, Torneo y Sandbox, más Campeones, Base de datos y Ajustes | Sin carreras guardadas, «Continuar» y «Cargar» no aparecen |
| M2 | Fuera de la carrera no hay barra lateral; cada modo lleva un botón «Menú principal» que vuelve al menú ([P1](#p1-qué-hay-fuera-de-la-carrera)) | Un torneo en curso se conserva al volver al menú mientras la app está abierta, como hoy |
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
| A1 | «Continuar» juega día a día, en lotes como hoy, hasta la siguiente parada: un sorteo, una reunión de la directiva, tu serie o el fin de la temporada | Varias paradas el mismo día: sorteo, después directiva, después tu serie |
| A2 | Mientras avanza, la fecha de la cabecera sube y el botón pasa a «Parar», que detiene al acabar el lote en curso | Cerrar la app durante el avance: al reabrir, la carrera está en el último lote guardado (plan 13, P2) |
| A3 | Con «Al llegar tu serie: Simular» (plan 32), tu serie no para el avance: la juega el coach | El resultado sale en Inicio |
| A4 | Tras la última serie del año, parada «Temporada terminada» con el resumen de objetivos; «Continuar» queda desactivado y su tooltip dice por qué ([P3](#p3-fin-de-la-temporada)) | Reabrir una carrera terminada lleva a ese resumen |
| A5 | Misma semilla, equipo y decisiones dan los mismos hechos, se avance con «Continuar» o día a día (test del núcleo) | Lotes de distinto tamaño (`maxSeries`) |
| A6 | Dentro de la carrera, el hub de Competición no tiene controles de avance propios: solo se avanza con «Continuar» ([P2](#p2-dónde-se-avanza)) | En Sandbox y Torneo los controles siguen como hoy |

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
| O1 | Al crear la temporada, la directiva fija un objetivo por cada competición de la liga del equipo (puesto final) y otro de temporada (clasificarse a un internacional), según el puesto del equipo en su liga. Hecho `career.objectivesSet` | Equipo último de su liga; liga sin plaza directa para Worlds |
| O2 | Los objetivos no tiran dados: mismo contenido y equipo, mismos objetivos con cualquier semilla (propiedad) | |
| O3 | Al terminar cada competición del equipo, `career.objectiveResolved` dice si se cumplió y el puesto real, en el mismo bloque de hechos del día | Competición con serie de desempate: se resuelve al terminar de verdad |
| O4 | El objetivo de clasificación se resuelve cuando se conocen los equipos del internacional | Clasificado por un camino indirecto (Road to MSI, play-in) |
| O5 | No cumplir no cambia nada más que el veredicto: sin despido ni otros efectos en la Fase 5 ([P4](#p4-consecuencias-de-los-objetivos)) | Todos incumplidos: la carrera sigue |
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
/sandbox/...            temporada de exhibición (hoy /competicion, P1)
/carrera/...            layout de la carrera: barra lateral de la carrera y su sesión
  inicio, calendario, competicion/..., mercado, campeones, base-de-datos
/ajustes                fuera del layout; «Volver» regresa a donde estaba
```

- **Layout de la carrera.** Una ruta padre `/carrera` abre una sesión `career`, manda `career.load` con el id (plan 13, P9) y monta `SeasonScopeProvider` con esa sesión. Las pantallas de Competición ya leen la temporada del ámbito (`useActiveSeason`), así que solo cambia quién la da (K1).
- **Contenido de la carrera.** Mercado, Campeones y Base de datos piden `content.database` y `draft.champion` en la sesión de la carrera, que los responde con su copia (K2). Hoy abren su propia sesión de draft rápido.
- **Fecha.** `gameDate` deja de ser una constante: en la carrera sale de `career.overview`; fuera, se queda la fija (K3).
- **Barra lateral.** Un solo componente con dos listas de secciones: la de la carrera y ninguna fuera (M2, M3). La cabecera usa el equipo y la fecha de la carrera (M4).

### Menú principal

Pantalla completa con el estilo Caja. Cuatro entradas grandes (Carrera, Draft rápido, Torneo, Sandbox) y una fila secundaria (Campeones, Base de datos, Ajustes). Carrera abre «Continuar» (la última carrera jugada), «Nueva carrera» y «Cargar», que son pantallas del plan 28.

### Elegir equipo

`career.teams { content }` es una consulta del módulo `career` que responde sin carrera creada, con el contenido empaquetado. Devuelve las ligas top con sus equipos y, de cada uno, los objetivos que le pondría la directiva (la misma función que O1). El selector (liga con logo y lista de equipos) es un componente que usa la pantalla «Nueva carrera» del plan 28.

### Avance: «Continuar» y sus paradas

Se reutiliza `useSeasonAdvance` con un modo nuevo, «hasta la siguiente parada». Las paradas salen de comparar `career.overview` y `season.overview` antes y después de cada lote, como hace ya el sorteo (plan 33):

| Parada | Cómo se detecta | Qué abre |
| --- | --- | --- |
| Sorteo | Un sorteo pasa a `ready` (plan 33, SV20) | La ceremonia |
| Reunión de la directiva | Un objetivo pasa a resuelto, o empieza la temporada | La reunión (O6) |
| Tu serie | `competition.seriesPending` (como hoy) | La previa (S1) |
| Fin de la temporada | Todas las competiciones `finished` | El resumen (A4) |

No hace falta un comando nuevo ni un hecho de «visto»: si el usuario cierra en una reunión, el veredicto sigue en Inicio. El botón «Continuar» vive en la cabecera de la barra lateral, bajo la fecha, y se ve en todas las pantallas de la carrera ([P2](#p2-dónde-se-avanza)).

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

Todo sale de `career.overview` (I1) más las consultas de temporada que ya existen. La clasificación es un recorte de la de tu fase alrededor de tu puesto.

### Previa

Diálogo nativo (`<dialog>` modal, como la ceremonia del sorteo). Datos: `career.overview.next`, `team.profile` de los dos equipos (forma) y el head-to-head de la proyección de #731. Las dos acciones mandan comandos que ya existen (`season.playSeries` y `season.simulateSeries`). En la Fase 5 «el coach» es el del contenido; con el staff (plan 29) será el head coach contratado.

### Directiva

Submódulo puro `career/objectives.ts`, sin RNG. Los objetivos dependen del puesto del equipo en su liga (`rank` entre los equipos de su liga, de 1 a N) y se fijan al crear la temporada, porque en la Fase 5 la plantilla no cambia.

| Puesto en su liga | Objetivo de cada competición de la liga | Objetivo de temporada |
| --- | --- | --- |
| Primer cuarto | Llegar a la final | Clasificarse a Worlds |
| Segundo cuarto | Top 4 | Clasificarse a MSI o Worlds |
| Mitad de abajo, con plaza de playoffs posible | Llegar a playoffs | Ninguno |
| Resto | No acabar último | Ninguno |

Las cifras exactas se ajustan en el issue con tests sobre las ligas reales. Hechos nuevos en el catálogo `career`:

| Hecho | Campos |
| --- | --- |
| `career.objectivesSet` | `objectives: [{ id, kind: "placement" \| "qualify", competition, target }]` |
| `career.objectiveResolved` | `objective`, `met`, `placement` (o `qualified`) |

Las dos reuniones son el mismo diálogo: al empezar, la lista de objetivos; tras resolver, el veredicto en una frase («Objetivo cumplido: top 4 en la LCK Cup. Acabasteis terceros»).

### Efectos

| Tema | Efecto |
| --- | --- |
| `SIM_VERSION` y goldens | Sin cambios: los objetivos no tocan la simulación ni el RNG. Los hechos `career.*` solo existen en la carrera |
| Persistencia (plan 13) | Los hechos nuevos se guardan como los demás; nada aparte |
| Exhibición y Torneo | Siguen en memoria (plan 13, P5) |
| Registro de decisiones | Las respuestas a las preguntas van al índice (producto) y a `competicion.md` (avance), en el PR que las aplique |

## 4. Troceado en issues

Milestone «Fase 5 — Carrera v1». Se crean al aprobar el plan.

| # | Issue | Área | Tests | Depende de |
| --- | --- | --- | --- | --- |
| 1 | `feat(career): set board objectives from the team's league rank and resolve them` | `area:career` | O1 a O5 | #728 |
| 2 | `feat(career): add career.overview and career.teams queries` | `area:career` | E1, I1 | #1 |
| 3 | `feat(desktop): main menu outside the career` | `area:ui` | M1, M2, M6 | — |
| 4 | `feat(desktop): career layout with its own sidebar and session` | `area:ui` | M3, M4, M5, K1, K3 | #3, #729, crear carrera del plan 28 |
| 5 | `feat(desktop): career screens read the career content` | `area:ui` | K2 | #4 |
| 6 | `feat(desktop): team picker with the board's expectations` | `area:ui` | E2, E3 | #2 |
| 7 | `feat(desktop): career home and Continue to the next stop` | `area:ui` | A1 a A4, A6, I2, I3 | #2, #4 |
| 8 | `feat(desktop): pre-series choice between playing the draft and delegating` | `area:ui`, `area:draft` | S1 a S3 | #7, #731 |
| 9 | `feat(desktop): board meetings at season start and after each competition` | `area:ui` | O6 | #1, #7 |
| 10 | `test(career): play a split and its playoffs and reopen with the same result` | `area:career`, `area:persistence` | A5, X1, X2 | #8, #9, cargar carrera del plan 28 |

El 3 no depende de la carrera y puede ir ya: con él, «Carrera» aparece en el menú hasta que lleguen las pantallas del plan 28.

## 5. Preguntas para el usuario

### P1. Qué hay fuera de la carrera

| Opción | A favor | En contra |
| --- | --- | --- |
| **A. Menú principal a pantalla completa, sin barra lateral.** Cada modo lleva «Menú principal». Campeones, Base de datos y Ajustes, como accesos secundarios del menú | Separa del todo carrera y modos sueltos, como pide la decisión del 26-11 | Para ir de Draft rápido a Torneo se pasa por el menú |
| B. Barra lateral también fuera, con los modos sueltos | Un clic entre modos | Dos barras laterales distintas que se parecen y confunden |

**Recomendación: A.**

### P2. Dónde se avanza

| Opción | A favor | En contra |
| --- | --- | --- |
| **A. Un solo botón «Continuar»** en la cabecera de la barra lateral, visible en toda la carrera, que avanza hasta la siguiente parada | Un solo gesto, como los juegos de gestión; nunca se salta una reunión ni una previa | Sin «Jugar día» suelto (con paradas no hace falta) |
| B. Los tres botones actuales («Jugar día», «Hasta fin de fase», «Toda la temporada») en Inicio | Ya existen | Tres formas de avanzar que paran en los mismos sitios |

**Recomendación: A.** En Sandbox y Torneo los tres botones siguen.

### P3. Fin de la temporada

| Opción | A favor | En contra |
| --- | --- | --- |
| **A. Parada final** con el resumen de objetivos; la segunda temporada llega con la offseason (Fase 6) | Sin trabajo que la Fase 6 tenga que rehacer | La carrera de la Fase 5 dura un año |
| B. Crear el año siguiente con las mismas plantillas y formatos | Se puede seguir jugando | Un año sin mercado ni evolución, que la Fase 6 cambia entero |

**Recomendación: A.**

### P4. Consecuencias de los objetivos

| Opción | A favor | En contra |
| --- | --- | --- |
| **A. Solo el veredicto** en la reunión y en Inicio; las consecuencias llegan con el presupuesto (plan 30) | Nada inventado que la Fase 6 tenga que rehacer; cumple «sin despido» | Incumplir no pesa todavía |
| B. Además, una confianza de la directiva de 0 a 100 que sube y baja | Se nota algo ya | Un número sin efecto hasta la Fase 6 |

**Recomendación: A.**

### P5. Editor de formatos al crear la carrera

La decisión del 22-11 deja cambiar los formatos al crear la carrera. ¿Entra en la Fase 5?

| Opción | A favor | En contra |
| --- | --- | --- |
| A. Sí, con el editor simple del Torneo por competición | Cumple la decisión ya | Mucha pantalla para una carrera de un año; los cambios a mitad solo valen para años futuros, que no existen hasta la Fase 6 |
| **B. Fase 6**, con la segunda temporada; en la Fase 5, los formatos reales | La Fase 5 se centra en jugar; el editor llega cuando hay años futuros | Hasta entonces, solo los formatos reales |

**Recomendación: B.**

### P6. La temporada de exhibición

Hoy «Competición» muestra una temporada IA contra IA antes de la carrera. Con el menú principal:

| Opción | A favor | En contra |
| --- | --- | --- |
| **A. Pasa a «Sandbox»** en el menú: es el primer paso del Sandbox de la Fase 10 (simular temporadas IA contra IA) | La entrada Sandbox hace algo desde ya; nada se pierde | Sandbox no edita meta ni plantillas hasta la Fase 10 |
| B. Desaparece; Sandbox sale como «Próximamente» | Menos rutas | Se pierde una función que ya funciona |
| C. Entrada propia en el menú | Nombre claro | Cinco modos en el menú, uno de ellos provisional |

**Recomendación: A.**
