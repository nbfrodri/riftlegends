# Plan 27: historial, premios y perfiles de carrera

- **Estado:** propuesto (16-12-2026), pendiente de las [preguntas de §7](#7-preguntas-para-el-usuario). Petición del usuario del 16-12: en la carrera, una sección para ver los ganadores de cada temporada (equipos, su plantilla y su coach, MVP de cada torneo) y la ficha de cada jugador con sus logros. El usuario aprobó adelantar la parte básica a la Fase 6, porque lee datos ya guardados y no toca la partida.
- **Fase:** 6 (historial por temporada, premios, carrera del jugador e historial del equipo) y 8 (Hall of Fame, récords, Title Playground, historial de partidos y head-to-head histórico). Reparto en [§4](#4-qué-va-en-la-fase-6-y-qué-en-la-8).
- **Depende de:** proyecciones de la carrera ([plan 13](13-persistencia.md#persistencia-packagespersistence), #731), segunda temporada y series archivadas ([plan 14 §7](14-carrera.md#7-segunda-temporada-1429)), abrir las series de temporadas cerradas ([#1595](https://github.com/nbfrodri/riftlegends/issues/1595)), estadísticas pro ([plan 42](42-estadisticas-pro.md), #1602, #1631), palmarés real ([#1686](https://github.com/nbfrodri/riftlegends/issues/1686)) y popularidad ([#1687](https://github.com/nbfrodri/riftlegends/issues/1687)) de la ampliación del plan 16 ([#1685](https://github.com/nbfrodri/riftlegends/pull/1685), en revisión), y los hechos de traspasos ([plan 17](17-decisiones-de-jugadores.md)) y de puestos del staff ([plan 29](29-staff.md)).
- **Ya decidido y no se reabre:** toda la historia sale de lo que pasó en la partida guardada ([IDEA §10](../../IDEA.md#10-lecciones-de-draftsim)); palmarés, estadísticas y head-to-head son proyecciones, una caché de los hechos que se rehace al abrir y no va en el `.rlcareer` (02-12 y 08-12); una serie que ya no se puede reproducir muestra su resumen y su MVP (#1302); el MVP de una serie sale del equipo ganador (#437); la ficha de jugador es una sola pieza en toda la app (22-11); popularidad y su desglose, en la ampliación del plan 16 (D12).

## 1. Objetivo y alcance

El jugador puede repasar lo que ha pasado en su carrera: quién ganó cada competición, con qué plantilla y qué coach, quién fue el mejor y cómo le ha ido a cada jugador y equipo. Todo se calcula desde los hechos guardados, sin hechos nuevos y sin cambiar la partida.

| Entra | Queda fuera |
| --- | --- |
| Sección «Historial» de la carrera: por temporada y competición, campeón, plantilla, coach, subcampeón, puestos finales y MVP | Noticias de premios y titulares ([plan 22](00-plan-general.md#fase-8--narrativa-e-historial)) |
| Premios con su regla y su desglose: MVP de la competición, MVP de la final y equipo ideal de cada liga | Rookie of the Year y notas de temporada (plan 22) |
| Pestaña «Carrera» en la ficha del jugador: palmarés, premios, clubes por temporada y totales | Cómo se calcula la popularidad ([#1687](https://github.com/nbfrodri/riftlegends/issues/1687)); aquí solo se muestra |
| Palmarés real anterior a la carrera, desde Leaguepedia | Pedir los datos a Leaguepedia (#1686); aquí, solo cómo llegan a la carrera |
| Historial del equipo en su perfil | Hall of Fame, récords, Title Playground, historial de partidos y head-to-head histórico (Fase 8, [§4](#4-qué-va-en-la-fase-6-y-qué-en-la-8)) |

## Cómo se le explica al jugador

En «Historial» eliges una temporada y ves cada competición que ha terminado: el campeón con su plantilla y su coach, el subcampeón, los puestos de todos los equipos y los premios. El MVP de la competición es quien más veces fue el mejor jugador de un partido ganado, y el de la final, el mejor del equipo campeón en la final; el tooltip dice por qué lo ganó. Al cerrar el año, cada liga elige su equipo ideal: el mejor jugador de cada rol por su nota media. En la ficha de cualquier jugador, la pestaña «Carrera» reúne sus títulos (también los reales de antes de la carrera, marcados como de Leaguepedia), sus premios, sus clubes año a año y sus números totales.

| Dónde | Qué ve |
| --- | --- |
| Barra lateral de la carrera | «Historial», hoy «Próximamente» (`shell.nav.history`) |
| Historial, lista | Selector de año; competiciones agrupadas (internacionales primero, después las ligas en el orden de siempre), cada una con su logo, el campeón y el MVP; las que siguen en juego, «En juego» |
| Historial, detalle | Campeón con su plantilla (rol, partidas y «Jugador del partido») y su head coach; subcampeón; tabla de puestos finales; MVP de la competición y de la final con su desglose; «Ver la final» |
| Historial, premios del año | Equipo ideal de cada liga, un jugador por rol, con su nota media y sus partidas |
| Ficha del jugador, «Carrera» | Palmarés (año, competición, club; los reales con la etiqueta «Leaguepedia»), premios, clubes por temporada y totales de carrera |
| Perfil del equipo, «Historial» | Títulos y puesto final en cada competición de cada año, con el head coach de cada título |
| Guía | Página nueva `docs/guia/historial.md`, al implementar |

## 2. Lista de tests

### Proyecciones (`packages/core/career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | Cada `competition.stageFinished` deja el puesto de cada equipo en esa fase | Fase sin series jugadas por un equipo (bye): no tiene fila |
| P2 | **Puesto final de la competición:** primero quien llegó a una fase más avanzada del grafo de fases (plan 12) y, dentro de ella, su puesto. Equipos de fases paralelas con el mismo puesto comparten tramo («5.º–6.º») | Eliminado en grupos frente a eliminado en play-in; las dos escaleras paralelas de la LPL |
| P3 | Campeón = puesto 1 y subcampeón = puesto 2 de la última fase; coincide con el palmarés que ya existe | Competición del año en juego sin terminar: ni campeón ni premios |
| P4 | **Jugador del partido:** uno por game, el del equipo ganador con la nota más alta; empate por participación, después rol y después lado azul (el orden de #437) | Dos notas iguales en el ganador |
| P5 | **Plantillas jugadas:** por competición, equipo, jugador y rol, las partidas, victorias y veces «Jugador del partido» | Traspaso entre fases: una fila con cada equipo; cambio de rol: una fila por rol |
| P6 | **Movimientos:** `market.transferred`, `contract.expired`, `staff.assigned`, `staff.promoted` y `players.retired` dejan una fila con su posición en los hechos | Hechos que aún no existen: tests con hechos sintéticos, como #1103 |
| P7 | **Plantilla y coach del campeón** = los del contenido de la carrera más los movimientos anteriores a la final, según [P1 de §7](#7-preguntas-para-el-usuario) | Traspaso el día de la final, después de ella: no cuenta; puesto de head coach cambiado ese día antes de la final: cuenta |
| P8 | Plegar de una vez o por bloques da las mismas filas (fast-check sobre cortes de los comandos), y cerrar y reabrir da lo mismo (plan 13, R1) | Corte entre el último game y su `competition.seriesRecorded` |
| P9 | Draft rápido, Torneo y exhibición no suman nada | — |
| P10 | **Dos temporadas** (grupo lento, SQLite real): jugar la segunda no cambia el historial de la primera; exportar e importar rehace lo mismo | Cerrar en la pretemporada |

### Premios (`packages/core/career/awards.ts`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | **Determinista:** las mismas filas en cualquier orden dan los mismos premios (fast-check); sin RNG ni decimales: las medias se comparan multiplicando en cruz | Todos empatados en todo: gana el id menor |
| A2 | **MVP de la competición** (con [P2](#7-preguntas-para-el-usuario) = A): más veces «Jugador del partido» entre quienes jugaron al menos la mitad de las partidas de su equipo; empate por nota media, después victorias, después puesto final del equipo | Nadie llega al mínimo: sin MVP y el motivo en la pantalla |
| A3 | **Monótono:** un «Jugador del partido» más nunca le quita el MVP a quien lo tenía (fast-check, a igual resto) | Empate que pasa a ventaja |
| A4 | **MVP de la final:** el MVP de la serie final con la regla de #437; es el mismo que muestra el resultado de esa serie | Última fase sin serie final (liga a una vuelta): sin MVP de la final |
| A5 | **Equipo ideal** de cada liga y año (con [P3](#7-preguntas-para-el-usuario) = A): por rol, la mejor nota media en las competiciones de esa liga del año, con al menos la mitad de las partidas del jugador de ese rol que más jugó; se da al terminar la última competición de la liga en el año | Jugador que cambió de liga a mitad de año: cuenta en cada una por separado; jugador en dos roles: solo en el de más partidas |
| A6 | Internacionales: MVP de la competición y de la final; sin equipo ideal | Equipo eliminado en el play-in con un jugador con muchas notas altas |
| A7 | El desglose suma lo que muestra: partidas, «Jugador del partido», nota media, KDA y puesto del equipo | ES y EN |
| A8 | Golden de premios de un año real con semilla fija (grupo lento), con cabecera `content_version` | Cambio solo de `content_version`: se regenera sin subir `SIM_VERSION` (#656) |

### Palmarés real anterior a la carrera (`tools/data-pipeline`, `packages/core/content`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | El contenido lleva, por jugador, sus títulos reales (año, competición y club), finales y premios que traiga #1686; la copia del contenido de la carrera los congela, como la temporada anterior del plan 42 (R8) | Jugador sin Leaguepedia o regen: lista vacía |
| R2 | El palmarés de la ficha separa lo real de lo de la carrera, y el total cuenta los dos con su etiqueta | Mismo club real y de la carrera |
| R3 | Carrera creada antes de este cambio: «Sin datos anteriores a la carrera»; lo de la carrera se ve igual | Carrera importada de una versión anterior |

### Consultas (`apps/desktop/src/core-host`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| H1 | `career.history { year }`: competiciones terminadas del año con campeón, plantilla, coach, subcampeón, puestos y premios; las que siguen, `inPlay` | Año que no existe: rechazo `unknown-year` |
| H2 | `career.playerCareer { player }`: palmarés (real y de la carrera), premios, clubes por temporada y totales; los totales son la suma de las líneas de `career.stats` de cada temporada | Retirado (plan 16): igual, con su año de retirada; regen sin partidas: vacío |
| H3 | `career.teamHistory { team }`: puesto final y títulos por año y competición, con el head coach de cada título | Equipo que no jugó una competición del año: no sale en ella |
| H4 | **Lecturas selectivas** (como #1166): cada consulta lee solo sus filas con `WHERE` por año, jugador o equipo; filas ilegibles de otro año o jugador no se leen | Un año con todas sus competiciones |
| H5 | «Ver la final» de una temporada cerrada abre su resultado (#1595); tras un cambio de `SIM_VERSION`, el resumen sin mapas de #1302 | Final del año en juego |
| H6 | Una carrera terminada (despido sin club, plan 14 W3) sirve el historial | Ironman |
| H7 | Fuera de la carrera (Base de datos del menú principal), la ficha solo muestra el palmarés real | Sin contenido real: vacío |

### UI (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | «Historial» activo en la barra lateral; abre el último año con alguna competición terminada | Primera temporada sin nada terminado: texto y año en juego |
| U2 | Detalle de la competición: campeón, plantilla, coach, subcampeón, puestos y premios con desglose en el tooltip; cada nombre abre su ficha o perfil | Suplente sin partidas: «Sin partidas» (si P1 = B) |
| U3 | Ficha, pestaña «Carrera»: palmarés, premios, clubes y totales; la popularidad la pone #1695 en la cabecera | Sin títulos: «Sin títulos» |
| U4 | Perfil del equipo, pestaña «Historial» | Equipo nuevo por ascenso (Fase 10) |
| U5 | «Tu trayectoria» (#1104) enlaza cada trofeo con su competición en el Historial (plan 14, Y3) | Plan 27 sin hacer: sin enlaces rotos |
| U6 | Cabe sin scroll de página a 1280×720, 1366×768 y 1920×1080; ES y EN; capturas visuales | Competición con 14 equipos |
| U7 | E2E (`_electron`): carrera ficticia con semilla fija hasta terminar una competición; el Historial muestra campeón y MVP, la ficha del MVP muestra el premio, y al reabrir se ve igual | Repetido con la CPU cargada (`--repeat-each`) |

## 3. Diseño

### 3.1 Qué existe hoy

| Dato | Dónde | Sirve para |
| --- | --- | --- |
| Campeón de cada competición y año | `projections_honours` (`career/projections.ts`) | Campeón; «Tu trayectoria» ya lo usa |
| Sumas por jugador, rol y campeón, y por equipo | `projections_players`, `projections_teams` (plan 42, E5) | Totales de carrera y notas medias de los premios |
| Head-to-head por año | `projections_head_to_head` | Perfil del equipo (ya); histórico en la Fase 8 |
| Puestos del equipo del usuario | `projections_trajectory` (#1103) | Solo el equipo del usuario: no da los puestos de los demás |
| Líneas de cada game de cada serie | Registro de la serie (`SeriesRecord.games`), archivado como `<año>:<id>` al cerrar la temporada | MVP de la serie (#437) sin volver a simular; las de años cerrados no se abren hasta #1595 |
| Puestos de cada fase de todos los equipos | Hecho `competition.stageFinished` | Puestos finales y subcampeón (hoy nadie los guarda) |
| Nota y participación de cada jugador en cada game | Hecho `match.ended` | «Jugador del partido» |
| **Historial real** | `packages/core/content/real/history.json`, entrada del pipeline | Por jugador y año, de 2019 a 2025: partidas en liga principal, cuántos internacionales jugó, cuántas ligas y cuántos internacionales ganó. **Son solo cuentas:** sin competición, club, finales ni premios, nada antes de 2019 ni de la temporada del contenido (2026). No llega a la app: solo calcula la fuerza de carrera que sube el nivel (`career.ts`, `careerStrength`) |

No se guarda quién estaba en la plantilla ni quién era head coach en cada momento: el contenido da los de partida y los cambios llegarán como hechos (plan 17 y plan 29).

### 3.2 Proyecciones nuevas

Son caché, como las de #731: sin migración del esquema. Cambiarlas es subir `PROJECTIONS_VERSION`, y se rehacen al abrir. No van en el `.rlcareer`.

| Tabla | Clave y campos | De qué hechos |
| --- | --- | --- |
| `projections_placings` | (año, competición, fase, equipo) → puesto | `competition.stageFinished` |
| `projections_rosters` | (año, competición, equipo, jugador, rol) → partidas, victorias, «Jugador del partido» | `match.ended`, contado en la competición de su `competition.seriesRecorded` (como J2 del plan 42) |
| `projections_moves` | (posición) → año, día, persona, tipo (jugador o staff), de, a, puesto | `market.transferred`, `contract.expired`, `staff.assigned`, `staff.promoted`, `players.retired` |
| `projections_honours` (amplía) | + posición del hecho que cierra la final, MVP de la final con sus cifras | `competition.stageFinished` de la última fase; el MVP, de las líneas de la última serie de esa fase, guardadas en el contexto del pliegue hasta que termina |

- **Puesto final** (P2): se calcula al leer, desde `projections_placings` y el grafo de fases de la temporada.
- **Plantilla y coach en la final** (P7): la consulta parte de la plantilla y el staff de la copia del contenido de la carrera (o del estado migrado del plan 29, M1) y aplica los movimientos con posición anterior a la de la final. Hasta que existan traspasos y puestos del staff, son los del contenido.
- **Tamaño** (estimado para un año real): unas 700 filas de puestos, 1.500 de plantillas y unos cientos de movimientos con el mercado. Se mide con `measureCareer` como en el plan 13, sin presupuesto de tiempo en los tests.

### 3.3 Premios

Funciones puras en `packages/core/career/awards.ts`, que leen las filas de §3.2 y las de `projections_players`. Sin RNG ni hechos nuevos: **se derivan al leer**, así que el historial nunca guarda un premio que no salga de los hechos.

| Premio | Quién | Regla (valores de partida) | Desglose |
| --- | --- | --- | --- |
| Jugador del partido | Cada game | La nota más alta del ganador; empates como #437 | — |
| MVP de la competición | Cada competición terminada | Más «Jugador del partido» con al menos la mitad de las partidas de su equipo; empate: nota media, victorias, puesto final del equipo, id | Veces «Jugador del partido», partidas, nota media, KDA y puesto del equipo |
| MVP de la final | Cada competición que acaba en una serie | El MVP de esa serie (#437): mejor nota media del equipo campeón | Campeones jugados, nota media y KDA de la serie |
| Equipo ideal | Cada liga y año, al terminar su última competición del año | Por rol, la mejor nota media en la liga con al menos la mitad de las partidas del jugador de su rol que más jugó; empate: «Jugador del partido», partidas, id | Nota media, partidas y «Jugador del partido» |

- **Estabilidad:** como se derivan, cambiar una regla cambia los premios pasados. Por eso la regla la fija el golden A8 y cambiarla lo decide el usuario. Si la narrativa del plan 22 necesita premios congelados, se escriben como hecho en la Fase 8, por la cadena `sim:`.
- **Popularidad:** #1687 suma los premios desde esta función («MVP de liga» es el MVP de una competición de liga; «MVP de una final» y «equipo ideal», tal cual).

### 3.4 Palmarés real anterior a la carrera

- **Fuente:** la ampliación de `history.json` de #1686 (títulos por torneo y club, finales y premios si constan). Este plan le pide dos cosas: que traiga la **lista** de títulos (año, competición y club), no solo cuentas, y la ventana de [P4](#7-preguntas-para-el-usuario).
- **Contenido:** `PackagedContent.honours` por jugador, en la copia de cada carrera al crearla (congelada, como `previousSeason`). Solo cambia `content_version`: los goldens reales regeneran su cabecera sin subir `SIM_VERSION` (#656).
- **Atribución:** Leaguepedia, CC BY-SA, como el resto de los datos reales (ya en Créditos).

### 3.5 Consultas

| Consulta | Sesión | Da |
| --- | --- | --- |
| `career.history { year }` | Carrera | Lista de competiciones del año; por cada una terminada, campeón, plantilla, coach, subcampeón, puestos finales y premios; equipo ideal de cada liga cuando toca |
| `career.playerCareer { player }` | Carrera; fuera, solo el palmarés real | Palmarés, premios, clubes por temporada (de `projections_rosters` y los movimientos) y totales (suma de `projections_players` derivada con `stats/derive.ts`) |
| `career.teamHistory { team }` | Carrera | Puesto final y títulos por año y competición, con el head coach de cada título |

Lecturas con `WHERE` y los índices que ya hay (`projections_players_by_player`), más uno por equipo en las tablas nuevas.

### 3.6 Pantallas

- **Historial** (`careers/history/*.tsx`, ruta `/carrera/historial`): selector de año arriba; a la izquierda, las competiciones del año en una lista con scroll; a la derecha, el detalle de la elegida. El equipo ideal va al final del grupo de su liga. Lo elegido va enmarcado, porque lleva logo (15-12).
- **Ficha del jugador:** tercera opción del control «Atributos | Estadísticas | Carrera» (#1631).
- **Perfil del equipo:** pestaña «Historial».
- Los nombres de jugador y equipo abren su ficha o perfil, como en el resto de la app.

### 3.7 Versión y efectos en otros planes

| Tema | Efecto |
| --- | --- |
| `SIM_VERSION` y goldens de partida | Sin cambios: ni hechos nuevos ni cambios en la partida |
| `PROJECTIONS_VERSION` | Sube (tablas nuevas); se rehacen al abrir |
| `content_version` | Sube con el palmarés real (§3.4) |
| Plan 14 (Y3) y #1104 | «Tu trayectoria» enlaza con el Historial |
| Ampliación del plan 16 | La retirada (#1688) y la popularidad (#1687) leen el palmarés y los premios de aquí; el retirado sale en el historial con su año |
| Plan 49 (personalidad, en redacción) | No cambia el historial; lee el palmarés como la retirada |
| Plan 22 | Noticias de premios, Rookie of the Year y notas de temporada usan estos premios |
| [Inventario de DraftSim](../research/draftsim-inventario.md) | MVP y equipo ideal pasan del plan 22 a este |

## 4. Qué va en la Fase 6 y qué en la 8

| Fase | Entregable | Tests |
| --- | --- | --- |
| **6** | Proyecciones de puestos, plantillas y movimientos; final con su MVP | P1–P10 |
| **6** | Premios: «Jugador del partido», MVP de la competición y de la final, equipo ideal | A1–A8 |
| **6** | Palmarés real en el contenido (sobre #1686) | R1–R3 |
| **6** | Consultas `career.history`, `career.playerCareer`, `career.teamHistory`; abrir la final de años cerrados (#1595) | H1–H7 |
| **6** | Pantalla Historial, pestaña «Carrera» de la ficha e historial del equipo | U1–U7 |
| **8** | **Hall of Fame:** al retirarse (`players.retired`, plan 16), con una regla que parta de la popularidad (#1687); se decide al llegar a la Fase 8 | — |
| **8** | **Récords:** de carrera (títulos, MVP, «Jugador del partido», partidas, kills) y de un game o serie (más kills, game más corto, racha de series), con una proyección de máximos | — |
| **8** | Title Playground: títulos por equipo, jugador o región, con filtros de años y competición, línea acumulada y tarta | — |
| **8** | Historial de partidos de cualquier equipo y head-to-head histórico (todas las temporadas) | — |
| **8** | Compañeros más frecuentes, plantillas por fase, dinastías y rivalidades (con el plan 22) | — |
| **8** | Premios congelados como hecho, si la narrativa los necesita (§3.3) | — |

## 5. Riesgos

- **Premios que cambian:** si cambia la nota del partido (cadena `sim:`) o la regla, los premios de una carrera vieja se recalculan al abrir. El golden A8 lo hace visible; la nota de los games ya guardados no cambia, porque está en sus hechos.
- **Plantillas antes de los traspasos:** hasta que exista el mercado (plan 17), la plantilla del campeón es la del contenido. Los tests de movimientos con hechos sintéticos (P6, P7) cubren lo que llegará.
- **Rehacer al abrir:** las tablas nuevas suman tiempo al abrir (hoy, 236 ms por año). Se mide en la carrera del bench antes de cerrar el issue de las proyecciones.
- **Densidad a 1280×720:** competición con 14 equipos y plantilla de 7: el E2E a tres tamaños lo vigila.

## 6. Documentación que cambia

- [Plan general](00-plan-general.md): la fila 27 del índice.
- [Inventario de DraftSim](../research/draftsim-inventario.md): la fila de premios.
- Al implementar: `docs/guia/historial.md`, la guía de estadísticas (totales de carrera) y el plan 13 (tablas nuevas).

## 7. Preguntas para el usuario

| # | Pregunta | Opciones | Recomendación |
| --- | --- | --- | --- |
| P1 | ¿Quién cuenta como campeón? | **A.** Solo quien jugó alguna partida de la competición con el equipo campeón. **B.** La plantilla del día de la final, haya jugado o no (como Leaguepedia). **C.** A más B: también quien jugó y se fue antes de la final | **B**: es como cuenta Leaguepedia los títulos reales, así que lo real y lo de la carrera se leen igual; el suplente sale con «Sin partidas» |
| P2 | ¿Cómo se elige el MVP de una competición? | **A.** Más veces «Jugador del partido» (el mejor del ganador de cada game), como la LCK. **B.** Mejor nota media con un mínimo de partidas. **C.** Nota media con un plus por el puesto del equipo | **A**: se explica en una frase («fue el mejor de 9 partidos ganados») y premia ganar, como en el pro |
| P3 | ¿Cuántos equipos ideales? | **A.** Uno por liga y año. **B.** Tres por liga y año (primero, segundo y tercero, como la LCK). **C.** Uno por liga y split | **A** en la Fase 6: pocos premios y que valgan; B se puede añadir en la Fase 8 |
| P4 | ¿Cuánto palmarés real antes de la carrera? | **A.** La ventana de `history.json` (2019–2025). **B.** Todos los títulos y premios desde 2011 más la temporada del contenido, y la ventana de 7 años solo para partidas y nivel. **C.** Sin palmarés real: solo lo de la carrera | **B**: son pocas filas y sin ellas a Faker le faltan los Worlds de 2013, 2015 y 2016, y a todos los títulos de 2026 |
