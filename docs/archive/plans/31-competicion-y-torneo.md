# Plan 31 — Sección «Competición» y modo Torneo

- **Estado:** hecho (28-11-2026): #431, cerrado con #491. Aprobado el 25-11-2026 con las [decisiones del usuario](#5-decisiones-del-usuario-25-11-2026).
- **Fase:** 4 · Competición ([plan general](../../plans/00-plan-general.md#fase-4--competición)). Issue #431.
- **Depende de:** [plan 12](../../plans/12-formatos-de-competicion.md), sobre todo el entregable 10 (#428: temporada en el despachador y consultas) y el 9 (#427: formatos internacionales).

## 1. Objetivo y alcance

La app muestra una **temporada competitiva completa** (seis ligas, First Stand, MSI y Worlds) y deja jugar un **torneo suelto** (IDEA §6) con las mismas pantallas.

| Entra | Queda fuera |
| --- | --- |
| Resumen de la temporada de todas las ligas | Crear carrera, bucle diario y directiva (plan 14) |
| Clasificación de cada fase (liga, grupos y Swiss) con la explicación del desempate | Guardar la temporada o el torneo en disco (plan 13): viven en memoria |
| Calendario y resultados; abrir cualquier serie jugada | Historial de temporadas, palmarés y Hall of Fame (plan 27) |
| Cuadros de eliminación simple y doble | Editor completo de formatos al crear la carrera (plan 14) |
| Página de equipo de la temporada actual | Minimapa y partida animada de otros equipos (plan 23) |
| Modo Torneo: preset (First Stand, MSI, Worlds) o personalizado, con mi equipo o solo como espectador | Ascensos y descensos (plan 24) |

## 2. Lista de tests

### Consultas del núcleo (`packages/core/competition`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| Q1 | `season.overview` lista cada competición con sus fases y su estado (`pending`, `live`, `finished`), el día actual, el líder y, al terminar, el campeón | Antes del día 0: todo `pending`, sin líder |
| Q2 | `competition.standings` da la clasificación **en curso** de una fase, no solo la final | Sin series jugadas: todos a 0 y en orden de sembrado, explicación `none` |
| Q3 | `competition.bracket` da cada serie del cuadro con sus equipos, su origen («Ganador de SF1») y su resultado | Byes; huecos aún pendientes; final con `reset` |
| Q3b | El cuadro conserva el puesto de entrada en cada ronda (#2235) | Desempates, play-in, plaza extra, los tres internacionales y equipos sin dato |
| Q4 | `competition.schedule` filtra por competición, equipo y días; cada serie lleva su id para abrirla | Equipos pendientes como referencia, no como id; un día sin series no aparece |
| Q5 | `team.profile` da plantilla, últimas 5 series, racha, series de la temporada y estadísticas (series y games, duración media, K/D/A por jugador y campeones más jugados) | Equipo sin series: estadísticas vacías, sin error |
| Q6 | `series.summary` y `match.view` aceptan el id de una serie de la temporada y devuelven lo mismo que en el draft rápido | Una serie aún no jugada: error `unknown-series` traducido |
| Q7 | Con `humanTeam`, `season.playDay` juega todas las series del día salvo la del usuario y la devuelve como pendiente | El día no se cierra hasta jugarla; repetir el comando no la juega dos veces (`expectedPosition`) |
| Q8 | La serie del usuario se juega con el flujo del draft rápido y queda registrada con los mismos hechos que las de la IA (`competition.seriesRecorded`) | Misma semilla y mismas decisiones: mismo log de hechos (golden) |
| Q9 | `tournament.create` con un preset llena las plazas por región con los mejores sembrados de cada liga | El usuario cambia un equipo; dos veces el mismo equipo se rechaza |
| Q10 | Un torneo personalizado inválido se rechaza con los errores del plan 12 (`invalid-format`, `not-enough-teams`, `format-too-long`) | 3 equipos en una eliminatoria de 4: bye, no error |

### Pantallas (tests de componentes)

| # | Pantalla | Comportamiento | Caso límite |
| --- | --- | --- | --- |
| U1 | Resumen | Una tarjeta por competición: logo, fase actual, líder o campeón y próximo día; un clic la abre | Competición terminada: campeón con su logo; sin empezar: fecha de inicio |
| U2 | Avance | «Jugar día», «Hasta fin de fase» y «Toda la temporada» con progreso; desactivados mientras se juega | Si hay una serie del usuario, el avance se para y aparece «Jugar mi serie» |
| U3 | Clasificación | `DataTable` con puesto, logo, equipo, series, games y diferencia; columna «Destino» (playoffs, play-in, eliminado) con texto | El tooltip del puesto explica el desempate en palabras; un grupo = una tabla |
| U4 | Calendario | Vistas de día, semana y mes (#593), también en la sección «Calendario»; filtros por competición y equipo; ganador en negrita y marcador; un clic abre la serie | Rival pendiente en texto («Ganador de SF1»); día de hoy visible al abrir |
| U5 | Serie | Abre el resultado del draft rápido en modo lectura (marcador, games, MVP y gaps) | Volver deja el calendario o el cuadro donde estaba |
| U6 | Cuadro | Eliminación simple y doble con conectores; campeón destacado; un clic en una serie la abre | 6 equipos con byes; huecos pendientes; final con reset solo si se juega |
| U7 | Swiss | Columnas por balance (0-0, 1-0, 0-1…), clasificados y eliminados al final | Ronda con restricciones relajadas: aviso en palabras |
| U8 | Equipo | Cabecera (logo, liga, sembrado), plantilla con foto, forma (5 últimas, V/D con color y texto), racha, series y estadísticas | Sin foto: silueta; sin series: «Aún no ha jugado» |
| U9 | Torneo · configuración | Preset o personalizado, equipos, mi equipo o «Solo ver», fearless y semilla | Errores del núcleo traducidos junto al campo; no deja empezar con un formato inválido |
| U10 | Torneo · juego | Mismo hub que la competición; mi serie pasa por Lado y orden → Draft → Roles → Partida → Resultado y vuelve al hub | Eliminado: sigue como espectador; al final, pantalla de campeón |
| U11 | Teclado y lector | Cuadro y Swiss navegables con flechas; el lector lee cada serie («Ronda 2: T1 2–1 Gen.G») | Movimiento reducido: sin animación en los conectores |

### E2E, capturas y rendimiento

| # | Comportamiento |
| --- | --- |
| E1 | Playwright `_electron`: torneo personalizado de 4 equipos (eliminatoria simple Bo1) jugado con mi equipo de principio a fin, saltando las partidas |
| E2 | Capturas visuales (CI de Linux): resumen, clasificación, calendario, cuadro doble, Swiss y página de equipo |
| E3 | «Toda la temporada» no congela la UI: el progreso avanza por día y la ventana responde (el núcleo va en el `utilityProcess`) |
| E4 | Textos en ES y EN; guardas existentes en verde (sin subrayado, sin flechas, sin `title` nativo, cursor de mano) |

## 3. Diseño

### Cómo se le explica al jugador

En el cuadro puedes comparar los puestos de entrada de los dos equipos. La cifra se mantiene aunque cambien de ronda. Enfoca la serie o pasa el ratón para consultar el origen de la plaza. Ver [guía de competición](../../guia/competicion.md#clasificación-y-desempates).

`competition.bracket` calcula `entrySeeds` al leer los resultados de las fases de origen. En modo Torneo recupera las plazas del formato elegido.

### Navegación

La entrada «Competición» de la barra lateral (ya existe, sin ruta) se activa. Rutas en memoria (TanStack Router):

| Ruta | Pantalla |
| --- | --- |
| `/competicion` | Resumen de la temporada y controles de avance |
| `/competicion/$competition` | Hub de una competición con un control segmentado: **Clasificación · Calendario · Cuadro** (el cuadro solo si la fase lo tiene) y selector de fase |
| `/competicion/equipo/$team` | Página de equipo |
| `/competicion/serie/$series` | Resultado de una serie (lectura) |
| `/torneo` | Configuración del torneo; al empezar, el hub de su competición |

Un clic en cualquier logo o nombre de equipo abre su página.

### Consultas que consume

| Consulta | Origen | Uso |
| --- | --- | --- |
| `competition.standings` | Plan 12 (#428); aquí se pide en curso (Q2) y con `destinations` (#484) | Clasificación, grupos, Swiss y columna «Destino» |
| `competition.bracket` | Plan 12 (#428) | Cuadros |
| `competition.schedule` | Plan 12 (#428) + filtro `team` (Q4) | Calendario, página de equipo |
| `competition.qualified` | Plan 12 (#428) | Plazas internacionales ya ganadas |
| `season.overview` | **Nueva** (Q1) | Resumen |
| `team.profile` | **Nueva** (Q5), agregada de `competition.seriesRecorded` y `match.*` | Página de equipo |
| `series.summary`, `match.view` | Draft rápido, ampliadas con id de serie (Q6) | Resultado de una serie |
| `season.playDay` + `humanTeam` | Plan 12 + serie del usuario (Q7, Q8) | Avance y modo Torneo |
| `tournament.create` | **Nuevo** comando: crea una temporada de una sola competición con equipos `fixed` (Q9, Q10) | Torneo |

### Componentes que se reutilizan

| Pieza | De dónde |
| --- | --- |
| `DataTable` (virtualizada, filas alternas) | ui-kit · clasificación, calendario, estadísticas |
| `SegmentedControl`, `Select`, `SearchSelect`, `Tooltip` | ui-kit |
| Panel lateral de filtros y chips | Mercado (`market-filter-panel.tsx`) · calendario |
| `useTeamLogoSrc`, `LeagueLogo`, escudo propio | `assets/` |
| `PlayerPortrait`, `CountryFlag`, `GameRoleIcon`, `level-scale` | Draft y mercado · plantilla |
| `SeriesBanner`, `SeriesReport`, resultado del game | `draft/result-*` · serie en lectura |
| Flujo Lado y orden → Draft → Roles → Plan → Partida | Draft rápido · serie del usuario |

**Cuadro y Swiss:** componentes nuevos con CSS grid y conectores en SVG; sin librería nueva. Estilo Caja: series como casillas con borde, ganador en negrita, nada subrayado ni líneas inferiores de selección.

### Bocetos (1280×720)

Resumen:

```
┌ Temporada 2026 · día 34 ──────────── [Jugar día] [Hasta fin de fase] [Toda la temporada] ┐
│ ┌ LCK ──────────┐ ┌ LPL ──────────┐ ┌ LEC ──────────┐ ┌ LCP ──────────┐                   │
│ │ Rounds 1-2    │ │ Split 2       │ │ Spring        │ │ Split 2       │                   │
│ │ Líder: T1 9-1 │ │ Líder: BLG    │ │ Líder: G2     │ │ Líder: CFO    │                   │
│ └───────────────┘ └───────────────┘ └───────────────┘ └───────────────┘                   │
│ ┌ LCS ┐ ┌ CBLOL ┐ ┌ First Stand · campeón: HLE ┐ ┌ MSI · empieza el día 61 ┐              │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

Hub de competición (clasificación):

```
┌ LCK · [Rounds 1-2 ▾]      ( Clasificación | Calendario | Cuadro ) ┐
│ #  Equipo        Series  Games  Dif.  Destino                      │
│ 1  T1            9-1     19-5   +14   Grupo Legend                 │
│ 2ⓘ Gen.G         8-2     17-7   +10   Grupo Legend                 │
│ …                                                                  │
│ 6  KT            4-6     10-13  -3    Grupo Rise                   │
└────────────────────────────────────────────────────────────────────┘
ⓘ tooltip: «Empate a 8-2; gana Gen.G por enfrentamiento directo (2-0)»
```

Cuadro de doble eliminación:

```
Superior   R1            R2            Final sup.     Gran final
           T1  3 ─┐
           KT  1 ─┴─ T1  3 ─┐
           …                ├─ T1 ─┐
Inferior   R1            R2 │       ├─ Campeón: T1
           DK  2 ─┐         │       │
           NS  3 ─┴─ …  ────┴───────┘
```

Página de equipo:

```
┌ [logo] T1 · LCK · sembrado 1        Forma: V V D V V   Racha: 2 victorias ┐
│ Plantilla                      │ Series de la temporada                    │
│ [foto] Top    Zeus    nivel 86 │ D34  Rounds 1-2  T1 2–0 KT                │
│ [foto] Jungla Oner    nivel 84 │ D31  Rounds 1-2  T1 1–2 HLE               │
│ …                              │ Estadísticas: series 9-1 · games 19-5 …   │
└────────────────────────────────┴───────────────────────────────────────────┘
```

### Modo Torneo

1. **Configuración:** preset (First Stand, MSI o Worlds con su formato real) o personalizado; equipos rellenados por plazas y sembrado, editables; mi equipo o «Solo ver»; fearless (hard por defecto) y semilla.
2. **Juego:** el hub de la competición. «Jugar día» juega las series de la IA; si toca la mía, se para y abre el flujo del draft rápido. Al volver, el resultado ya está en la clasificación o el cuadro.
3. **Final:** pantalla de campeón (logo y MVP de la final) y «Nuevo torneo».

El torneo vive en memoria; salir de la pantalla lo conserva mientras la app esté abierta.

#### `tournament.create` y configuración (#489)

| Pieza | Diseño |
| --- | --- |
| `tournament.preset` | Lista las plazas del preset (fase, liga, puesto) con el mejor sembrado de esa liga |
| `tournament.create` | Preset o editor, `teams` en orden de sembrado (en un preset, uno por plaza; sin `teams`, las plazas llenas), `humanTeam` opcional, `fearless` (hard por defecto), `seed` y `year`. Crea una temporada de una competición (`msi`, `worlds`, `first-stand` o `custom`) con entrantes `fixed` |
| `tournament.check` | Responde el error que daría `tournament.create`, o `null`, sin crear nada; la pantalla lo usa para marcar el campo y desactivar «Empezar torneo» |
| Editor simple | Fase 1: liga (una vuelta), grupos (2 o 4), Swiss (3 victorias o derrotas, menos con pocos equipos) o eliminación simple o doble, con un Bo; juega con todos los equipos. Fase 2 opcional, solo tras liga, grupos o Swiss: eliminación simple o doble con los mejores 2, 4, 8 o 16 y su Bo. La doble solo con 4, 8, 16 o 32 equipos. Ventanas fijas: 8 semanas la fase 1 y 3 la fase 2 |
| Errores | Los del plan 12. Un equipo repetido es `invalid-format` en `teams.N`; un equipo desconocido, `unknown-team`. Con un torneo en curso, `format-locked`: uno nuevo abre otra sesión |
| Pantalla `/torneo` | Sesión propia. Reglas (formato, editor, fearless, semilla) a la izquierda; equipos (mi equipo o «Solo ver» y las plazas o la lista editable) a la derecha. Cada error va bajo su campo |

## 4. Entregables (un issue por fila · milestone «Fase 4 — Competición»)

| Orden | Entregable | Labels | Test que lo cierra |
| --- | --- | --- | --- |
| 1 | Consultas de vista: `season.overview`, clasificación en curso, `schedule` por equipo, `team.profile`, `series.summary` y `match.view` por serie | `type:task`, `area:competition` | Q1–Q6 |
| 2 | Serie del usuario dentro de la temporada (`humanTeam`) | `type:task`, `area:competition` | Q7, Q8 |
| 3 | Ruta «Competición»: resumen de la temporada y controles de avance | `type:task`, `area:ui` | U1, U2, E3 |
| 4 | Clasificación de liga y grupos con explicación y destino | `type:task`, `area:ui` | U3 |
| 5 | Calendario, resultados y serie en lectura | `type:task`, `area:ui` | U4, U5 |
| 6 | Cuadro de eliminación simple y doble | `type:task`, `area:ui` | U6, U11 |
| 7 | Vista Swiss | `type:task`, `area:ui` | U7, U11 |
| 8 | Página de equipo | `type:task`, `area:ui` | U8 |
| 9 | Torneo: `tournament.create` y pantalla de configuración | `type:task`, `area:competition` | Q9, Q10, U9 |
| 10 | Torneo: jugar con mi equipo de principio a fin | `type:task`, `area:ui` | U10, E1 |
| 11 | Capturas visuales y cierre del plan | `type:test`, `area:ui` | E2, E4 |

1 y 2 dependen de #428; 3 de 1; 4–8 de 3 y van en paralelo; 9 de 1 (los presets, también de #427); 10 de 2 y 9; 11 cierra el plan.

## 5. Decisiones del usuario (25-11-2026)

| # | Tema | Decisión |
| --- | --- | --- |
| 1 | Temporada antes de la carrera (plan 14) | **Temporada de exhibición** IA contra IA que se crea al entrar en «Competición», con «Jugar día», «Hasta fin de fase» y «Toda la temporada» |
| 2 | Entrada al modo Torneo | **Entrada propia** «Torneo» en la barra lateral, junto a «Draft» |
| 3 | Editor del torneo personalizado | **Editor simple**: hasta dos fases con los bloques del plan 12 (liga, grupos, Swiss → eliminación simple o doble), tamaño y Bo. El editor completo llega con el plan 14 |
| 4 | Equipos de un preset | **Plazas por región rellenadas con los mejores sembrados** de cada liga, editables |
| 5 | Página de equipo | **Solo la temporada actual** (plantilla, forma, racha, series y estadísticas). El historial es del plan 27 |
| 6 | Vista Swiss | **Columnas por balance**, como la retransmisión de Worlds |

## Detalle movido del registro de decisiones

Detalle de implementación y cifras que estaban en el [registro de decisiones](../../decisions/README.md) hasta el 28-11-2026 (#658). La decisión vigente sigue en el registro; aquí queda el detalle.

### Registro: Consultas de vista de la temporada (#481)

2026-11-26. Consultas de vista de la temporada (#481): `season.overview`, `team.profile`, `competition.schedule` con `team`, y `series.summary` y `match.view` con `series` (el id del calendario; el host las enruta a la temporada si lo llevan). La temporada guarda un registro por serie jugada (resultado y líneas por game) y, al pedir su detalle, la **vuelve a jugar** con su semilla en vez de guardar los mapas. Sin series jugadas, la clasificación sigue el orden de sembrado y no sortea. El cuadro añade `from` (origen de cada equipo). Errores nuevos `unknown-series` y `unknown-team`

Fuente: [plan 31](31-competicion-y-torneo.md#3-diseño), [#481](https://github.com/nbfrodri/riftlegends/issues/481).

### Registro: Serie del usuario en la temporada (#482)

2026-11-26. Serie del usuario en la temporada (#482): `season.create` admite `humanTeam`; `season.playDay` juega las series de la IA y anuncia la del usuario con el hecho `competition.seriesPending` (el día no avanza hasta jugarla; repetir el comando se rechaza). `season.playSeries {series, timer}` la empieza con `ai: [coach, null]`; mientras dura, los comandos del draft (`side.choose` a `match.play`) y las consultas `draft.view`, `match.plan`, `series.summary` y `match.view` sin `series` se enrutan a la temporada. Al acabar registra `competition.seriesRecorded` con el mismo código que las de la IA; después el resultado se lee con `series`. **Fearless por competición** (`fearless`, hard por defecto, configurable) para todas las series de la temporada, de la IA y del usuario. **Temporizador** solo en la serie del usuario, según Ajustes (apagado por defecto; `timer` en `season.playSeries`); las de la IA, sin él. Una serie empezada no se puede abandonar. Decisión del usuario

Fuente: [plan 31](31-competicion-y-torneo.md#3-diseño), [#482](https://github.com/nbfrodri/riftlegends/issues/482).

### Registro: Jugar un torneo (#490)

2026-11-27. **Jugar un torneo (#490)**, aprobado por el usuario (27-11): temporizador de la serie apagado; en un Swiss, el equipo eliminado figura «en el torneo» hasta que acaba la fase; con el torneo terminado, los botones de avance siguen visibles y desactivados. Las fases del torneo personalizado usan nombres del catálogo: la eliminatoria es «Eliminatoria» (EN «Playoffs») y la liga, «Liga». tras «Empezar torneo», `/torneo` muestra el **mismo hub** que «Competición» (clasificación y calendario) con los controles de avance («Todo el torneo» en vez de «Toda la temporada») y una línea de estado en texto: «Juegas con X», «X queda fuera del torneo. Sigues el resto como espectador» o «Sigues el torneo como espectador». «Jugar mi serie» la empieza con `season.playSeries` (temporizador apagado) y abre el flujo del draft rápido (Lado y orden → Draft → Roles → Plan → Partida → Resultado) con «Torneo» en la miga; el resultado de la serie ofrece «Volver al torneo». Al acabar, **pantalla de campeón**: logo, final con su marcador, MVP de la final, «Nuevo torneo» y «Ver el torneo». El torneo, la serie pendiente y la serie a medias se conservan al salir de la pantalla mientras la app está abierta. **La serie del usuario ya terminada se sigue leyendo** (`draft.view`, `match.plan`, `match.view` y `series.summary` sin `series`) hasta que empieza la siguiente; sus comandos se cierran al acabar

Fuente: [plan 31](31-competicion-y-torneo.md#modo-torneo), [#490](https://github.com/nbfrodri/riftlegends/issues/490).

### Registro: El detalle de la serie del usuario es la serie que jugó (#649)

2026-11-28. **El detalle de la serie del usuario es la serie que jugó** (#649): su registro guarda el estado final del draft y `series.summary` y `match.view` con `series` lo leen; las series de la IA se siguen volviendo a jugar con su semilla. Sin hechos nuevos ni cambio de `SIM_VERSION`; persistir el detalle se decide en el plan 13 (#657)

Fuente: [#649](https://github.com/nbfrodri/riftlegends/issues/649).

### Registro: Cuadro de eliminación (#486)

2026-11-26. **Cuadro de eliminación** (#486): columnas por ronda (cuadro superior arriba e inferior debajo) y una columna final con la gran final, su reset debajo y el campeón al pie, para caber en unos 1.000 px. Cada serie es una casilla Caja con dos filas: logo real del equipo (escudo propio sin logo), **nombre corto** del contenido (HLE, NS, T1; el nombre completo si no lo tiene) y games. El ganador va en negrita, el perdedor atenuado y la serie aún sin equipos con borde discontinuo y el origen abreviado («Ganador SF1», «Perdedor U1-2», «Sembrado 3»; los códigos de ronda son iguales en ES y EN). Cada columna lleva el nombre de la ronda y, aparte y atenuado, su «Bo3»; sin separadores «·». Los sembrados que se saltan la primera ronda llevan la etiqueta «Bye». Conectores SVG solo del ganador hacia su serie siguiente (las caídas al inferior se leen en el origen); al jugarse una serie, su conector se dibuja en 400 ms (`bracketDrawMs`), sin animación con movimiento reducido. **El reset solo aparece si se va a jugar.** Flechas para moverse entre series, una sola en el orden de tabulación; el lector y el tooltip Caja leen la serie con los nombres completos y el origen entero («Semifinal 2: Gen.G 3–0 Hanwha Life Esports», «Final: Ganador de Semifinal 1 contra Gen.G»). `competition.bracket` da a cada serie jugada su marcador y el id que la abre

Fuente: [#486](https://github.com/nbfrodri/riftlegends/issues/486).

### Registro: Cuadro en el hub (#605)

2026-11-26. **Cuadro en el hub** (#605), aprobado por el usuario (27-11): el control del hub es «Clasificación», «Calendario» y, solo si la fase elegida es de eliminación simple o doble, «Cuadro». El selector de fase lo comparten Clasificación y Cuadro; fase y vista van en la búsqueda de la ruta (`view=bracket`). Un enlace al cuadro de una fase sin cuadro muestra su clasificación. Antes de conocer sus equipos, la fase dice «Esta fase aún no ha empezado». Un clic en una serie jugada abre su resultado. `season.overview` dice cómo se juega cada fase (`play`)

Fuente: [#605](https://github.com/nbfrodri/riftlegends/issues/605).

### Registro: Calendario con vistas de día, semana y mes (#593)

2026-11-26. **Calendario con vistas de día, semana y mes** (#593), aprobado por el usuario: un solo componente sin librerías (`Intl` y los días enteros del núcleo) en la sección **«Calendario»** de la barra lateral (todas las competiciones; en la carrera sumará scrims, entrenamientos y fichajes) y en la pestaña «Calendario» de cada competición, que sustituye a la lista por días y conserva sus filtros. **Semana por defecto**, de lunes a domingo; «Hoy», «Anterior» y «Siguiente» en texto, sin salir del año de la temporada. Semana: siete columnas con un bloque por serie (competición si se ven todas, logo, nombre corto y resultado o «Bo3»). Mes: cada día muestra hasta 3 series en una línea y, si hay más, 2 y «N más», que abre el día. Día: una fila por serie con competición, fase, logos y nombres completos. Hoy se marca con un fondo algo más claro y la palabra «Hoy», sin puntos ni pastillas. Ganador en negrita; una serie jugada se abre en modo lectura. Teclado: rejilla de días con una sola parada de tabulación (flechas, Inicio, Fin, Re Pág y Av Pág; Intro abre el día) y, en el día, flechas entre series. Vista, día y filtros viven en la ruta, así que «Volver» deja el calendario como estaba. Cabe en 1280×720 sin scroll de página; la rejilla y la lista hacen scroll dentro de su panel

2026-11-29. **Desde #679**, las series de cada día **se agrupan por competición y fase** (decisión del usuario del 29-11, «Agrupar por competición»). En la semana, cada grupo es una caja con una cabecera que dice una sola vez la competición con su logo (solo con todas a la vista), la fase, la ronda («Jornada 4», «Semifinal 1»; sin ronda si la fase es una sola serie) y el Bo; debajo, una línea por serie con logo y nombre corto de cada equipo en espejo y el resultado o «vs», con el ganador en negrita y el perdedor atenuado, como en el mes. El mes muestra el primer grupo del día con su primera serie y «N más» junto al número. El día es una fila por serie: solo la primera de cada grupo repite competición, fase, ronda y Bo, y todas dicen su orden entre las de su competición ese día («Serie 2 de 4»), que en la semana y el mes queda en el tooltip y el lector. El lector oye la frase entera, y `competition.schedule` trae `round`, `order` y el Bo de las series pendientes. Las casillas del calendario ya no llevan el marcador de ganador del cuadro (#487): con los equipos en espejo, solo cambia el color del texto

2026-12-03. **Desde #990** (petición del usuario), el mes ya no muestra el primer grupo: cada día lleva, bajo su número, los logos de las ligas que juegan ese día (con su nombre en el tooltip y el lector) y una línea por serie con los equipos en espejo, tantas como quepan en su fila (2 en 1280×720 y 5 en 1920×1080, `month-fit.ts`); el resto, «N más». Competición, fase, ronda y Bo quedan en el tooltip de cada serie. Dentro de una competición no hay línea de ligas y cabe una serie más

Fuente: [#593](https://github.com/nbfrodri/riftlegends/issues/593), [#679](https://github.com/nbfrodri/riftlegends/issues/679), [#990](https://github.com/nbfrodri/riftlegends/issues/990).

### Registro: Página de equipo (#488, #640)

2026-11-26. **Página de equipo** (#488), aprobada por el usuario (26-11): `/competicion/equipo/$team` con cabecera (logo, nombre, liga y sembrado), una línea de resultados en texto (forma de las 5 últimas series con V/D en verde o rojo, **la más reciente a la izquierda**, y el resultado entero en el tooltip y el lector; racha, series, games y duración media), la plantilla en una `DataTable` con filas altas que llenan la página (foto o silueta, bandera, posición, nivel con la escala de color, partidas y K/D/A de la temporada), los 5 campeones más jugados y la lista de series (fase con su nombre real), de la más reciente a la más antigua, con scroll en su panel, que abre la serie en lectura. Sin scroll de página. Sin series: «Aún no ha jugado». Se abre con un clic en una fila de la clasificación y en el logo de cada equipo de la serie en lectura. **Ficha de jugador** (petición del usuario del 28-11): un clic o Intro en una fila de la plantilla abre la misma ficha grande de la Base de datos (`size="dialog"`, #544), con datos de `content.database`; Escape o un clic fuera la cierran y el foco vuelve a la fila

Fuente: [#488](https://github.com/nbfrodri/riftlegends/issues/488), [#640](https://github.com/nbfrodri/riftlegends/issues/640).

### Registro: Clasificación (#484)

2026-11-26. **Clasificación** (#484), aprobada por el usuario: pestaña «Clasificación» del hub (por defecto, junto a «Calendario») con un selector de fase (por defecto la que está en juego; la elegida va en la búsqueda de la ruta, `stage`) y una `DataTable` por tabla, sin buscador (`filterable={false}`): puesto, equipo con su logo, series, games, diferencia con signo («+4», «−1») y «Destino». El destino sale de los formatos: `competition.standings` trae `destinations` (fases que toman equipos por su puesto y plazas internacionales de la fase); un puesto sin destino dice «Eliminado» y una fase sin destinos no tiene la columna. Un puesto empatado lleva un icono de información y un tooltip Caja con el desempate en palabras («Empate con BNK FEARX. Lo decide la diferencia de games: T1 +4, BNK FEARX +3»). Los grupos cruzados (LCK Cup) son dos tablas: «Grupo ganador» y «Grupo perdedor», con sus puntos de grupo

Fuente: [#484](https://github.com/nbfrodri/riftlegends/issues/484).

### Registro: Ruta «Competición» (#483)

2026-11-26. **Ruta «Competición»** (#483), pendiente de aprobar: la temporada de exhibición sale de la consulta `season.exhibition` (formatos reales de las seis ligas, First Stand, MSI y Worlds con sus equipos; con el contenido ficticio, una liga de 8 equipos) con semilla aleatoria; se crea en la primera visita y se conserva mientras la app está abierta («Nueva temporada» al terminar). **Una fila por competición**, agrupadas en Ligas e Internacionales, como una tabla: logo y nombre; fase con «Jornada N de M» y una barra fina; líder con su balance o campeón; fecha y número del próximo día (o del inicio). **El estado es texto, nunca una insignia** (sin chips, puntos ni brillos; «Por empezar» y «Terminada» en texto atenuado); sin «·» en los textos nuevos. Un clic abre el hub, que de momento lista sus fases. El avance pide un día cada vez y muestra «Jugando el día N, fecha», hasta dónde llega y una barra fina, con «Parar». «Hasta fin de fase» juega hasta que acaba la fase en curso que termina antes. Si llega `competition.seriesPending`, para y muestra «Tu serie» con «Jugar mi serie» (sin conectar hasta U10)

Fuente: [plan 31](31-competicion-y-torneo.md#3-diseño), [#483](https://github.com/nbfrodri/riftlegends/issues/483).

### Registro: Vista Swiss (#487)

2026-11-27. **Vista Swiss** (#487), aprobado por el usuario (27-11): en una fase Swiss, la pestaña «Cuadro» del hub la muestra como la retransmisión de Worlds. Una columna por ronda; sus series se agrupan por balance (0-0; 1-0 y 0-1; 2-0, 1-1 y 0-2…) y cada columna se centra en vertical, así que quien gana sube y quien pierde baja. Cada balance es un bloque (borde y fondo de panel sutiles, el balance como cabecera dentro) con sus series como casillas separadas; «Clasificados» y «Eliminados» son bloques iguales. Las líneas van siempre de bloque a bloque, en codo como en el cuadro: los ganadores salen de la parte alta del bloque con línea continua y los perdedores de la baja con línea discontinua, y entran por la cabecera del bloque de destino (dos bloques que llegan al mismo comparten la entrada). Quien se clasifica en una ronda abre la columna siguiente arriba («Clasificados» con su balance, 3-0, 3-1…) y quien queda eliminado la cierra abajo («Eliminados», 0-3, 1-3…); la última columna solo tiene los últimos. El estado lo dicen el título y el sitio, sin insignias; una caja aún vacía dice «Por decidir». Las rondas aún sin emparejar ya muestran sus balances con un hueco discontinuo «Por emparejar». Cada serie es una casilla Caja como las del cuadro (logo real o escudo propio, nombre corto, games y ganador en negrita); un clic en una jugada la abre. Las columnas reparten el ancho disponible (136 a 200 px). Si una ronda tuvo que relajar restricciones, lo dice en palabras bajo su título («Cruce de la misma región: no había otro posible», «Revancha: no había otro cruce posible»). Flechas entre series (a los lados, la más cercana en altura), una sola en el orden de tabulación; el lector oye «Ronda 2, 1-0: T1 2–1 Gen.G». `competition.standings` de una fase Swiss trae `swiss`: rondas con sus series, el balance previo, las restricciones relajadas, el máximo de rondas y el estado de cada equipo

Fuente: [#487](https://github.com/nbfrodri/riftlegends/issues/487).
