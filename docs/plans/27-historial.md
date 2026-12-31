# Plan 27: historial, premios y perfiles de carrera

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §7](#7-decisiones-del-usuario-16-12-2026); troceado en [§8](#8-troceado). Hecha la parte de la Fase 6 (#1595, #1714, #1716 y #1720–#1724); las plantillas reales enteras son de #2220 y #2133. Siguen #1725–#1728, en la 8. Petición del usuario del 16-12: en la carrera, una sección para ver los ganadores de cada temporada (equipos, su plantilla y su coach, MVP de cada torneo) y la ficha de cada jugador con sus logros. El usuario aprobó adelantar la parte básica a la Fase 6, porque lee datos ya guardados y no toca la partida.
- **Fase:** 6 (historial por temporada, premios, carrera del jugador e historial del equipo) y 8 (Hall of Fame, récords, Title Playground, historial de partidos y head-to-head histórico). Reparto en [§4](#4-qué-va-en-la-fase-6-y-qué-en-la-8).
- **Depende de:** proyecciones de la carrera ([plan 13](13-persistencia.md#persistencia-packagespersistence), #731), segunda temporada y series archivadas ([plan 14 §7](14-carrera.md#7-segunda-temporada-1429)), abrir las series de temporadas cerradas ([#1595](https://github.com/nbfrodri/riftlegends/issues/1595)), estadísticas pro ([plan 42](42-estadisticas-pro.md), #1602, #1631), palmarés real ([#1686](https://github.com/nbfrodri/riftlegends/issues/1686)) y popularidad ([#1687](https://github.com/nbfrodri/riftlegends/issues/1687)) de la ampliación del plan 16 ([#1685](https://github.com/nbfrodri/riftlegends/pull/1685), en revisión), y los hechos de traspasos ([plan 17](17-decisiones-de-jugadores.md)) y de puestos del staff ([plan 29](29-staff.md)).
- **Ya decidido y no se reabre:** toda la historia sale de lo que pasó en la partida guardada ([IDEA §10](../../IDEA.md#10-lecciones-de-draftsim)); palmarés, estadísticas y head-to-head son proyecciones, una caché de los hechos que se rehace al abrir y no va en el `.rlcareer` (02-12 y 08-12); una serie que ya no se puede reproducir muestra su resumen y su MVP (#1302); el MVP de una serie sale del equipo ganador (#437); la ficha de jugador es una sola pieza en toda la app (22-11); popularidad y su desglose, en la ampliación del plan 16 (D12).

## 1. Objetivo y alcance

El jugador puede repasar lo que ha pasado en su carrera: quién ganó cada competición, con qué plantilla y qué coach, quién fue el mejor y cómo le ha ido a cada jugador y equipo. Todo se calcula desde los hechos guardados, sin hechos nuevos y sin cambiar la partida.

| Entra | Queda fuera |
| --- | --- |
| Sección «Historial» de la carrera: por temporada y competición, campeón, plantilla, coach, subcampeón, puestos finales y MVP | Noticias de premios y titulares ([plan 22](00-plan-general.md#fase-8--narrativa-e-historial)) |
| Premios con su regla y su desglose: MVP de la competición, MVP de la final y los tres equipos ideales de cada liga | Rookie of the Year y notas de temporada (plan 22) |
| Pestaña «Carrera» en la ficha del jugador: palmarés, premios, clubes por temporada y totales | Cómo se calcula la popularidad ([#1687](https://github.com/nbfrodri/riftlegends/issues/1687)); aquí solo se muestra |
| Palmarés real anterior a la carrera, desde Leaguepedia | Pedir los datos a Leaguepedia (#1686); aquí, solo cómo llegan a la carrera |
| Historial del equipo en su perfil | Hall of Fame, récords, Title Playground, historial de partidos y head-to-head histórico (Fase 8, [§4](#4-qué-va-en-la-fase-6-y-qué-en-la-8)) |

## Cómo se le explica al jugador

En «Historial» eliges un año y ves a los campeones: el de una competición en la portada, con las fotos de sus cinco jugadores y el MVP en el centro, y los de las demás al lado. Si una liga tiene varios splits, cada uno es un título y se dice cuál decide al campeón del año. «Palmarés» pone todos los títulos desde 2011 en un tapiz e ilumina los de un club, y «Equipos ideales» enseña los tres mejores de cada rol de cada liga por su nota media, con un plus por el puesto de su equipo. La ficha de cada jugador tiene la vista «Carrera», con sus trofeos, premios y clubes año a año, y la de cada club, «Historial», con su puesto, sus trofeos y sus mejores equipos. Lo anterior a la carrera es real, sale atenuado y su tooltip dice qué consta.

| Dónde | Qué ve |
| --- | --- |
| Historial, «Por año» | Tira de años con el campeón de Worlds de cada uno; portada con el campeón, el marcador, los splits, los puestos finales y «Ver la final»; a la derecha, el campeón y el MVP de las demás, «En juego» o la fecha en que empiezan |
| Historial, «Palmarés» | Una fila por competición y una columna por año, el selector de club y sus títulos. Una casilla abre su año |
| Historial, «Equipos ideales» | Los tres equipos de una liga y un año, con la nota y de dónde sale en el tooltip |
| Ficha del jugador, «Carrera» | Títulos, MVP y veces en un equipo ideal; sus años con trofeos y premios, sus clubes, los compañeros del año elegido y sus totales en la carrera |
| Perfil del equipo, «Historial» | Su puesto año a año con los trofeos encima y sus head coaches; los cinco del año elegido y sus mejores equipos |
| Tu trayectoria | Cada trofeo abre su competición en el Historial |
| Guía | [`docs/guia/historial.md`](../guia/historial.md) |

## 2. Lista de tests

### Proyecciones (`packages/core/career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | Cada `competition.stageFinished` deja el puesto de cada equipo en esa fase | Fase sin series jugadas por un equipo (bye): no tiene fila |
| P2 | **Puesto final de la competición:** primero quien llegó a una fase más avanzada del grafo de fases (plan 12) y, dentro de ella, su puesto. Equipos de fases paralelas con el mismo puesto comparten tramo («5.º–6.º») | Eliminado en grupos frente a eliminado en play-in; las dos escaleras paralelas de la LPL |
| P3 | **Cada split ganado es un título** ([D5](#7-decisiones-del-usuario-16-12-2026)): campeón = puesto 1 de la última fase del split y subcampeón = quien perdió su final. El último de la competición coincide con el palmarés que ya existe | Split sin final (Road to MSI de la LCK): puestos y MVP, sin campeón. Split sin terminar: no sale |
| P4 | **Jugador del partido:** uno por game, el del equipo ganador con la nota más alta; empate por participación, después rol y después lado azul (el orden de #437) | Dos notas iguales en el ganador |
| P5 | **Plantillas jugadas:** por competición, equipo, jugador y rol, las partidas, victorias y veces «Jugador del partido» | Traspaso entre fases: una fila con cada equipo; cambio de rol: una fila por rol |
| P6 | **Movimientos:** `market.transferred`, `contract.expired`, `contract.released`, `staff.signed`, `staff.assigned`, `staff.promoted` y `players.retired` dejan una fila con su posición en los hechos. `contract.renewed` del staff también, pero no mueve a nadie | Hechos que aún no existen: tests con hechos sintéticos, como #1103 |
| P7 | **Plantilla y coach del campeón** = los del contenido de la carrera más los movimientos anteriores a la final; quien estaba en la plantilla sin jugar ninguna partida de la competición sale como «Suplente» ([D1](#7-decisiones-del-usuario-16-12-2026)) | Traspaso el día de la final, después de ella: no cuenta; puesto de head coach cambiado ese día antes de la final: cuenta |
| P8 | Plegar de una vez o por bloques da las mismas filas (fast-check sobre cortes de los comandos), y cerrar y reabrir da lo mismo (plan 13, R1) | Corte entre el último game y su `competition.seriesRecorded` |
| P9 | Draft rápido, Torneo y exhibición no suman nada | — |
| P11 | **Título:** lo suman al palmarés (y a la popularidad, #1687) solo los jugadores del campeón con al menos una partida en ese split, aunque se fueran antes de la final; un suplente sin partidas no ([D1](#7-decisiones-del-usuario-16-12-2026)) | Jugó solo en la fase regular y se fue; entró para la final sin jugar ninguna partida |
| P10 | **Dos temporadas** (grupo lento, SQLite real): jugar la segunda no cambia el historial de la primera; exportar e importar rehace lo mismo | Cerrar en la pretemporada |

### Premios (`packages/core/career/awards.ts`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | **Determinista:** las mismas filas en cualquier orden dan los mismos premios (fast-check); sin RNG ni decimales: las medias se comparan multiplicando en cruz | Todos empatados en todo: gana el id menor |
| A2 | **MVP de la competición** ([D2](#7-decisiones-del-usuario-16-12-2026)): más veces «Jugador del partido» entre quienes jugaron al menos la mitad de las partidas de su equipo; empate por nota media, después victorias, después id | Nadie llega al mínimo: sin MVP y el motivo en la pantalla |
| A3 | **Monótono:** un «Jugador del partido» más nunca le quita el MVP a quien lo tenía (fast-check, a igual resto) | Empate que pasa a ventaja |
| A4 | **MVP de la final:** el MVP de la serie final con la regla de #437; es el mismo que muestra el resultado de esa serie | Última fase sin serie final (liga a una vuelta): sin MVP de la final |
| A5 | **Tres equipos ideales** de cada liga y año ([D3](#7-decisiones-del-usuario-16-12-2026)): por rol, los tres con mejor puntuación (nota media más el plus por el puesto de su equipo, §3.3), con al menos la mitad de las partidas del jugador de ese rol que más jugó; primero, segundo y tercero en ese orden; se dan al terminar la última competición de la liga en el año | Jugador que cambió de liga a mitad de año: cuenta en cada una por separado; jugador en dos roles: solo en el de más partidas |
| A6 | Internacionales: MVP de la competición y de la final; sin equipos ideales | Equipo eliminado en el play-in con un jugador con muchas notas altas |
| A7 | El desglose suma lo que muestra: partidas, «Jugador del partido», nota media, KDA y puesto del equipo | ES y EN |
| A8 | Golden de premios de un año real con semilla fija (grupo lento), con cabecera `content_version` | Cambio solo de `content_version`: se regenera sin subir `SIM_VERSION` (#656) |
| A9 | **El puesto nunca resta:** a igual nota, un mejor puesto del equipo nunca baja la puntuación del equipo ideal (fast-check) | Campeón con un jugador de nota media baja |

### Palmarés real anterior a la carrera (`tools/data-pipeline`, `packages/core/content`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | El contenido lleva, por jugador, sus títulos reales desde 2011 más la temporada del contenido (año, competición y club), finales y premios ([D4](#7-decisiones-del-usuario-16-12-2026)); la copia del contenido de la carrera los congela, como la temporada anterior del plan 42 (R8). **Dentro de una carrera** solo cuentan los de antes de su primera temporada: los de ese año salen de jugarlo | Jugador sin Leaguepedia o regen: lista vacía |
| R2 | El palmarés de la ficha separa lo real de lo de la carrera, y el total cuenta los dos con su etiqueta | Mismo club real y de la carrera |
| R4 | Un título real cuenta solo a quien jugó alguna partida de ese torneo según `ScoreboardPlayers` ([D1](#7-decisiones-del-usuario-16-12-2026)); dos ejecuciones sin red dan los mismos bytes | Suplente inscrito sin partidas: sin título |
| R3 | Carrera creada antes de este cambio: «Sin datos anteriores a la carrera» en la ficha; lo de la carrera se ve igual | Carrera importada de una versión anterior |
| R5 | Cada título real tiene sus cinco titulares, uno por posición, con el nick y la posición de esa competición, y quien más la jugó (#2220). Los cinco que más jugaron se reparten las posiciones entre ellos, aunque dos las compartieran. Hay un Worlds por año desde 2011 y ninguna competición se salta un año (#2133). Las carreras guardadas lo ven igual | Hoy en un staff, o cambió de posición: la de entonces. MSI 2020, cancelado. LJL 2014, sin marcadores en la fuente |
| R6 | Cada título real trae la clasificación final: un puesto por club, con los dos finalistas delante | Club que cambia de nombre antes de los playoffs: un solo puesto |
| R7 | La foto de un campeón o finalista solo se enlaza si un equipo suyo la confirma | Mismo nick en otro equipo, o dos con ese nick en el club: sin foto |
| R8 | Una foto de Commons lleva autor, licencia CC BY o CC BY-SA y página, y solo es de quien jugó una final y no tiene otra | Sin alguno de esos datos: no se descarga |

### Consultas (`apps/desktop/src/core-host`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| H1 | `career.history { year }`: cada split terminado del año con campeón, alineación de la final, suplentes, coach, subcampeón, marcador, puestos y MVP; los equipos ideales, y las que siguen, `inPlay`. `career.titles {}`: todos los campeones desde el primer año real, en corto | Año sin nada: rechazo `unknown-year`. Año real: campeón, finalista, la plantilla entera que lo jugó y el MVP de la final |
| H2 | `career.playerCareer { player }`: año a año, clubes, puesto en la liga, partidas, nota, títulos, finales, premios, compañeros y coach; además, los tramos en cada club y los totales de la carrera | Retirado (plan 16): igual, con su año de retirada; regen sin partidas: vacío |
| H3 | `career.teamHistory { team }`: año a año, puesto en su liga, títulos, finales, coach y los cinco que más jugaron; además, sus mejores años | Equipo que no jugó una competición del año: no sale en ella |
| H4 | **Lecturas selectivas** (como #1166): cada consulta lee solo sus filas con `WHERE` por año, jugador o equipo; filas ilegibles de otro año o jugador no se leen | Un año con todas sus competiciones |
| H5 | «Ver la final» de una temporada cerrada abre su resultado (#1595); tras un cambio de `SIM_VERSION`, el resumen sin mapas de #1302 | Final del año en juego |
| H6 | Una carrera terminada (despido sin club, plan 14 W3) sirve el historial | Ironman |
| H7 | Fuera de la carrera (Base de datos del menú principal), la ficha solo muestra el palmarés real, con la temporada del contenido | Sin contenido real: vacío |

### UI (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | «Historial» activo en la barra lateral; abre el último año con alguna competición terminada | Primera temporada sin nada terminado: texto y año en juego |
| U2 | Detalle de la competición: campeón, plantilla, coach, subcampeón, puestos y premios; cada nombre o foto abre su ficha, y cada club, su perfil | Suplente: «Suplente» y sin título en su ficha |
| U3 | Ficha, pestaña «Carrera»: palmarés, premios, clubes y totales; la popularidad la pone #2002 en la cabecera | Sin títulos: «Sin títulos» |
| U4 | Perfil del equipo, pestaña «Historial» | Equipo nuevo por ascenso (Fase 10) |
| U5 | «Tu trayectoria» (#1104) enlaza cada trofeo con su competición en el Historial (plan 14, Y3) | Plan 27 sin hacer: sin enlaces rotos |
| U6 | Cabe sin scroll de página a 1280×720, 1366×768 y 1920×1080; ES y EN; capturas visuales | Competición con 14 equipos |
| U7 | E2E (`_electron`): carrera ficticia ya jugada y congelada, con una competición terminada (la prueba visual juega una hasta su primer título); el Historial muestra campeón y MVP, la ficha del MVP muestra el premio, y al reabrir se ve igual | Repetido con la CPU cargada (`--repeat-each`) |

## 3. Diseño

### 3.1 Qué existe hoy

| Dato | Dónde | Sirve para |
| --- | --- | --- |
| Campeón de cada competición y año | `projections_honours` (`career/projections.ts`) | Campeón; «Tu trayectoria» ya lo usa |
| Sumas por jugador, rol y campeón, y por equipo | `projections_players`, `projections_teams` (plan 42, E5) | Totales de carrera y notas medias de los premios |
| Head-to-head por año | `projections_head_to_head` | Perfil del equipo (ya); histórico en la Fase 8 |
| Puestos del equipo del usuario | `projections_trajectory` (#1103) | Solo el equipo del usuario: no da los puestos de los demás |
| Líneas de cada game de cada serie | Registro de la serie (`SeriesRecord.games`), archivado como `<año>:<id>` al cerrar la temporada | MVP de la serie (#437) sin volver a simular; las de años cerrados se abren con su año (#1595) |
| Puestos de cada fase de todos los equipos | Hecho `competition.stageFinished` | Puestos finales y subcampeón (hoy nadie los guarda) |
| Nota y participación de cada jugador en cada game | Hecho `match.ended` | «Jugador del partido» |
| **Historial real** | `packages/core/content/real/history.json`, entrada del pipeline | Por jugador y año, de 2019 a 2025: partidas en liga principal, cuántos internacionales jugó, cuántas ligas y cuántos internacionales ganó. Desde #1686, `honours` añade títulos y finales con año, evento y club, premios y años de titular; de una liga no dice cuál. Nada antes de 2019 ni de la temporada del contenido (2026). No llega a la app: solo calcula la fuerza de carrera que sube el nivel (`career.ts`, `careerStrength`) |

No se guarda quién estaba en la plantilla ni quién era head coach en cada momento: el contenido da los de partida y los cambios llegarán como hechos (plan 17 y plan 29).

### 3.2 Proyecciones nuevas

Son caché, como las de #731: sin migración del esquema. Cambiarlas es subir `PROJECTIONS_VERSION`, y se rehacen al abrir. No van en el `.rlcareer`.

| Tabla | Clave y campos | De qué hechos |
| --- | --- | --- |
| `projections_placings` | (año, competición, fase, equipo) → puesto | `competition.stageFinished` |
| `projections_titles` | (año, competición, split) → campeón, subcampeón, marcador, día y MVP de la final (#1722) | `competition.stageFinished` de la última fase del split y su última serie |
| `projections_rosters` | (año, competición, equipo, jugador, rol, split) → partidas, victorias, «Jugador del partido», nota, kills, muertes y asistencias | `match.ended`, contado en la competición de su `competition.seriesRecorded` (como J2 del plan 42) |
| `projections_moves` | (posición) → año, día, persona, tipo (jugador o staff), de, a, puesto | `market.transferred`, `contract.expired`, `contract.released`, `staff.signed`, `staff.assigned`, `staff.promoted`, `players.retired`; `contract.renewed` solo del staff, con `de` igual a `a` y sin puesto: no es un movimiento y la vista de Movimientos debe saltarla; `career.offerAccepted` y `career.sacked` devuelven el head coach de la IA al club que dejas |
| `projections_honours` (amplía) | + posición del hecho que cierra la final, MVP de la final con sus cifras | `competition.stageFinished` de la última fase; el MVP, de las líneas de la última serie de esa fase, guardadas en el contexto del pliegue hasta que termina |

- **Puesto final** (P2): se calcula al leer, desde `projections_placings` y el grafo de fases de la temporada.
- **Plantilla y coach en la final** (P7): la consulta parte de la plantilla y el staff de la copia del contenido de la carrera (o del estado migrado del plan 29, M1) y aplica los movimientos con posición anterior a la de la final. Hasta que existan traspasos y puestos del staff, son los del contenido.
- **Quién suma el título** (P11): los jugadores con fila en `projections_rosters` para el campeón en esa competición; el resto de la plantilla de la final, «Suplente».
- **Tamaño** (estimado para un año real): unas 700 filas de puestos, 1.500 de plantillas y unos cientos de movimientos con el mercado. Se mide con `measureCareer` como en el plan 13, sin presupuesto de tiempo en los tests.

### 3.3 Premios

Funciones puras en `packages/core/career/awards.ts`, que leen las filas de §3.2 y las de `projections_players`. Sin RNG ni hechos nuevos: **se derivan al leer**, así que el historial nunca guarda un premio que no salga de los hechos.

| Premio | Quién | Regla (valores de partida) | Desglose |
| --- | --- | --- | --- |
| Jugador del partido | Cada game | La nota más alta del ganador; empates como #437 | — |
| MVP de la competición | Cada competición terminada | Más «Jugador del partido» con al menos la mitad de las partidas de su equipo; empate: nota media, victorias, id | Veces «Jugador del partido», partidas, nota media, KDA y puesto del equipo |
| MVP de la final | Cada competición que acaba en una serie | El MVP de esa serie (#437): mejor nota media del equipo campeón | Campeones jugados, nota media y KDA de la serie |
| Equipos ideales (primero, segundo y tercero) | Cada liga y año, al terminar su última competición del año | Por rol, la mejor puntuación con al menos la mitad de las partidas del jugador de su rol que más jugó. **Puntuación** = nota media (0–100, la del game) + plus por puesto: en cada competición de la liga, el puesto final de su equipo da 1.º +5, 2.º +3, 3.º–4.º +2, 5.º–6.º +1 y el resto 0, ponderado por sus partidas en ella (valores de partida; los fija el golden A8). Empate: «Jugador del partido», partidas, id | Nota media, plus por puesto, partidas y «Jugador del partido» |

- **Estabilidad:** como se derivan, cambiar una regla cambia los premios pasados. Por eso la regla la fija el golden A8 y cambiarla lo decide el usuario. Si la narrativa del plan 22 necesita premios congelados, se escriben como hecho en la Fase 8, por la cadena `sim:`.
- **Popularidad:** #1687 suma los premios desde esta función («MVP de liga» es el MVP de una competición de liga; «MVP de una final» y «equipo ideal», tal cual; #1687 decide cuánto vale cada uno de los tres). El palmarés que lee es el de P11.

### 3.4 Palmarés real anterior a la carrera

- **Fuente:** la ampliación de `history.json` de #1686 (títulos por torneo y club, finales y premios si constan). Este plan añade, en su propio issue sobre #1686: la **lista** de títulos (año, competición y club), no solo cuentas; **todos los años desde 2011 más la temporada del contenido** para títulos, finales y premios (la ventana de 7 años sigue solo para partidas y nivel); y quién jugó cada torneo, desde `ScoreboardPlayers`, para dar el título solo a quien jugó ([D1 y D4](#7-decisiones-del-usuario-16-12-2026)).
- **Hecho en #1714:** `player-honours.json`, aparte de `history.json`, que no cambia. Reglas en el [pipeline](../../tools/data-pipeline/README.md#palmarés-real-desde-2011-plan-27).
- **Hecho en #1721:** el fichero guarda cada competición una vez y suma los años de titular desde 2011, el staff que jugó y las leyendas. `careerRecord` ([player-record.ts](../../packages/core/career/player-record.ts)) da de un jugador lo real, lo de la carrera y el registro que piden la popularidad y la retirada (plan 16, F3 y F4). La consulta `career.playerHonours` da lo real y lo de la carrera por separado, cada título con su competición de hoy (la EU LCS, como LEC), y la popularidad. La ficha lo enseña desde [#2002](https://github.com/nbfrodri/riftlegends/issues/2002) (R2 y R3): el logo de cada competición ganada y cuántas veces, con lo real y lo de la carrera por separado al señalarlo. La lista completa, con la pestaña «Carrera».
- **Hecho en #2220 y #2133:** `past-titles.json`, con todos los títulos desde 2011, sus dos plantillas y la clasificación final. **Vive en el contenido de la app, no en la copia de la carrera:** el Historial lo lee de ahí ([past-titles.ts](../../packages/core/content/past-titles.ts)), así que las carreras guardadas lo ven sin migración y ni `content_version` ni los goldens cambian. Es solo para enseñar: títulos, popularidad, valor y retirada siguen saliendo de `player-honours.json`.
- **Clasificación final:** los datos están (unos 85 KB); la pantalla es [#2243](https://github.com/nbfrodri/riftlegends/issues/2243).
- **Fotos:** muchas de campeones de otros años están en equipos archivados de lolesports.com, ya recortadas (R7). Quien no tiene ahí, si hay un buen retrato suyo en Wikimedia Commons, sale con ese, enmarcado y con su fondo (`commons-photos.json`); autor y licencia, en Créditos. El resto, con la silueta.
- **Lo que falta en Leaguepedia:** el MVP de Worlds de 2012, 2013, 2015, 2016, 2018, 2019 y 2020. No se añade a mano: esos premios cuentan 0.
- **Reglas de la carrera:** título, para quien jugó con el campeón; final perdida, solo si la competición acaba en una final. El MVP de una liga y el de cualquier final son premios; el MVP de un internacional entero, no, porque los datos reales no lo tienen. Lo real llega hasta el año anterior a la primera temporada de la carrera (2025 hoy) y se filtra al leerlo: la copia guarda el contenido entero. Así ningún torneo sale dos veces.
- **Carreras anteriores:** el campo es opcional en la copia, así que no hay migración.
- **Contenido:** `PackagedContent.honours` por jugador, en la copia de cada carrera al crearla (congelada, como `previousSeason`). Solo cambia `content_version`: los goldens reales regeneran su cabecera sin subir `SIM_VERSION` (#656).
- **Atribución:** Leaguepedia, CC BY-SA, como el resto de los datos reales (ya en Créditos).

### 3.5 Consultas

| Consulta | Sesión | Da |
| --- | --- | --- |
| `career.titles {}` | Carrera | Todos los splits ganados desde el primer año real, con campeón, subcampeón y marcador, y lo que sigue en juego. Sirve para el tapiz, la tira de Worlds y los títulos por club |
| `career.history { year }` | Carrera | Los splits del año con todo (H1) y los tres equipos ideales de cada liga |
| `career.playerCareer { player }` | Carrera; fuera, solo el palmarés real | El jugador año a año (H2) |
| `career.teamHistory { team }` | Carrera | El club año a año (H3) |

- **Contrato:** [`contracts/career/history.ts`](../../packages/contracts/career/history.ts). La final se abre con `season.seriesSummary { series, season }` (#1595).
- **Años reales:** solo títulos y finales. Sin puestos, coach, marcador ni partidas (`null`).
- **MVP:** el del split sale con la regla A2 aplicada a ese split. En la carrera del jugador cuentan los de liga y los de cualquier final. Los equipos ideales siguen siendo uno por liga y año.
- **Mejores años de un club:** por lo que pesan sus títulos y finales, como en la popularidad; empate por el puesto en la liga y después el más reciente.
- **Lecturas:** `store.historyRows` lee solo lo del año, club o jugador. Medido el 26-12 con un año real y con diez iguales (T1, semilla 9): `career.history` tarda 21 y 17 ms; `career.titles`, 1 y 2 ms; `career.teamHistory`, 2 y 5 ms; `career.playerCareer`, 3 y 20 ms, porque lee las competiciones de cada año que jugó. Las filas nuevas suman unos 0,1 MB por año.

**Quién cuenta títulos.** Los splits solo cuentan en el historial. Lo demás lee `projections_honours`, un campeón por liga y año, y no ha cambiado:

| Quién | Hoy | Si contara cada split |
| --- | --- | --- |
| Valor de mercado | Cada liga, una vez al año, también lo real | Nada: ya lo limita su regla |
| Popularidad y legado | Lo real, por split; lo de la carrera, una vez al año | Subirían para quien gana varios splits, hasta tres veces lo de la liga |
| Retirada | El palmarés de la popularidad | Cambiaría con ella |
| Afición | Solo la última fase del año | Subiría para quien gana los primeros splits |
| Reputación del manager y «Tu trayectoria» | Solo el campeón del año | Más trofeos y más reputación |
| Objetivos de la directiva | El puesto de cada split, sin títulos | Nada |
| Sueldo y valor del staff | No cuentan títulos | Nada |

### 3.6 Pantallas

Diseño aprobado por el usuario el 26-12 ([#1723](https://github.com/nbfrodri/riftlegends/issues/1723), [#1724](https://github.com/nbfrodri/riftlegends/issues/1724)). Todo vive en `careers/history/`:

- **Historial** (`history-screen.tsx`, ruta `/carrera/historial`): tres vistas, «Por año», «Palmarés» y «Equipos ideales». Lo elegido va en la búsqueda de la ruta, así que al volver de una final o de una ficha sigue igual.
- **Ficha del jugador:** la vista «Carrera» (`player-history.tsx`), también en la Base de datos del menú principal, donde solo hay años reales.
- **Perfil del equipo:** la vista «Historial» (`club-history.tsx`), solo dentro de una carrera.
- **Abrir fichas** (`card-link.tsx`): el nombre o la foto de un jugador o de un coach abre su ficha, y el escudo o el nombre de un club, su perfil. Quien ya no está en el contenido de la carrera se ve igual, pero no se pulsa. Desde «Carrera», la ficha elegida sustituye a la abierta. En la columna de al lado, el tapiz y las tarjetas de splits, la pulsación sigue cambiando la portada.
- **De las consultas a la pantalla:** solo `from-queries.ts` y `player-life.ts` conocen la forma de las respuestas.
- **Series de otra temporada:** la pantalla de la serie recibe el año. Sus equipos, fecha y marcador salen de la final en `career.history`.

| Caso | Qué se ve |
| --- | --- |
| Primera temporada, sin nada terminado | El año en juego: «Todavía no ha acabado ninguna competición» y cuándo empieza cada una |
| Temporada recién empezada | Se abre el último año con un campeón |
| Año real | Sin marcador, coach ni puestos. Siempre los cinco titulares; quien más jugó sale al lado, con sus partidas. |
| Año real del que no consta nada | Su hueco en la gráfica del club y del jugador, vacío |
| Jugador sin foto | La silueta con el escudo de su club |
| Ligas que la carrera no juega (LMS, PCS, VCS o LJL) | No salen en el Historial, pero sí cuentan en los títulos de un club o de un jugador |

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
| [Inventario de DraftSim](../research/draftsim-inventario.md) | MVP y equipos ideales pasan del plan 22 a este |

## 4. Qué va en la Fase 6 y qué en la 8

| Fase | Entregable | Tests |
| --- | --- | --- |
| **6** | Proyecciones de puestos, plantillas y movimientos; final con su MVP | P1–P11 |
| **6** | Premios: «Jugador del partido», MVP de la competición y de la final, tres equipos ideales | A1–A9 |
| **6** | Palmarés real en el contenido (sobre #1686) | R1–R4 |
| **6** | Consultas `career.history`, `career.playerCareer`, `career.teamHistory`; abrir la final de años cerrados (#1595) | H1–H7 |
| **6** | Pantalla Historial, pestaña «Carrera» de la ficha e historial del equipo | U1–U7 |
| **8** | **Hall of Fame:** al retirarse (`players.retired`, plan 16), con una regla que parta de la popularidad (#1687); se decide al llegar a la Fase 8 | F1 |
| **8** | **Récords:** de carrera (títulos, MVP, «Jugador del partido», partidas, kills) y de un game o serie (más kills, game más corto, racha de series), con una proyección de máximos | F2 |
| **8** | Title Playground: títulos por equipo, jugador o región, con filtros de años y competición, línea acumulada y tarta | F3 |
| **8** | Historial de partidos de cualquier equipo y head-to-head histórico (todas las temporadas) | F4 |
| **8** | Compañeros más frecuentes, plantillas por fase, dinastías y rivalidades (con el plan 22) | — |
| **8** | Premios congelados como hecho, si la narrativa los necesita (§3.3) | — |

Tests de la Fase 8 (se amplían al llegar):

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| F1 | Entrar en el Hall of Fame es determinista y monótono: más popularidad al retirarse nunca deja fuera a nadie | Retirado sin títulos |
| F2 | Cada récord coincide con recalcularlo desde los hechos; reabrir da lo mismo | Récord empatado: los dos, el más antiguo primero |
| F3 | Los títulos del Title Playground suman lo mismo que el palmarés con los mismos filtros | Filtro sin títulos: vacío con texto |
| F4 | El historial de partidos y el head-to-head de todas las temporadas suman lo mismo que las proyecciones de cada año | Equipo que no jugó un año |

## 5. Riesgos

- **Premios que cambian:** si cambia la nota del partido (cadena `sim:`) o la regla, los premios de una carrera vieja se recalculan al abrir. El golden A8 lo hace visible; la nota de los games ya guardados no cambia, porque está en sus hechos.
- **Plantillas antes de los traspasos:** hasta que exista el mercado (plan 17), la plantilla del campeón es la del contenido. Los tests de movimientos con hechos sintéticos (P6, P7) cubren lo que llegará.
- **Rehacer al abrir:** las tablas nuevas suman tiempo al abrir (hoy, 236 ms por año). Se mide en la carrera del bench antes de cerrar el issue de las proyecciones.
- **Densidad a 1280×720:** competición con 14 equipos y plantilla de 7: el E2E a tres tamaños lo vigila.

## 6. Documentación que cambia

- [Plan general](00-plan-general.md): la fila 27 del índice.
- [Inventario de DraftSim](../research/draftsim-inventario.md): la fila de premios.
- Al implementar: `docs/guia/historial.md`, la guía de estadísticas (totales de carrera) y el plan 13 (tablas nuevas).

## 7. Decisiones del usuario (16-12-2026)

| # | Pregunta | Decisión |
| --- | --- | --- |
| D1 | ¿Quién cuenta como campeón? | **Solo quien jugó al menos una partida de la competición** suma el título (palmarés y popularidad). Los suplentes salen en la plantilla del campeón como «Suplente», sin título. En lo real, quién jugó sale de `ScoreboardPlayers` (P7, P11, R4) |
| D2 | ¿Cómo se elige el MVP de una competición? | **Más veces «Jugador del partido»**; empate por nota media (A2) |
| D3 | ¿Cuántos equipos ideales? | **Tres por liga y año** (primero, segundo y tercero), por nota media con un plus por el puesto del equipo (A5, A9) |
| D4 | ¿Cuánto palmarés real antes de la carrera? | **Todos los títulos y premios desde 2011 más la temporada del contenido** (R1). Dentro de una carrera, solo hasta el año anterior a su primera temporada ([decisión del 24-12](../decisions/README.md#producto-y-alcance)) |
| D5 (26-12) | ¿Ganar un split cuenta como título? | **Sí, cada split es un título** en el historial, como en el palmarés real (P3) |

## 8. Troceado

Issues en el tablero, con el milestone de su fase.

| # | Issue | Tests | Depende de (paso o issue) | Fase |
| --- | --- | --- | --- | --- |
| 1 | [#1714](https://github.com/nbfrodri/riftlegends/issues/1714) `data`: real titles and awards since 2011 with the players who played | R1 (datos), R4 | #1686 | 6 |
| 2 | [#1716](https://github.com/nbfrodri/riftlegends/issues/1716) `history`: placings, rosters played and moves projections | P1–P11 | — | 6 |
| 3 | [#1720](https://github.com/nbfrodri/riftlegends/issues/1720) `history`: competition awards and the three all-pro teams | A1–A9 | 2 | 6 |
| 4 | [#1721](https://github.com/nbfrodri/riftlegends/issues/1721) `content`: real honours in the career content copy | R1; R2 y R3 en la ficha, #2002 | 1 | 6 |
| 5 | [#1722](https://github.com/nbfrodri/riftlegends/issues/1722) `history`: serve season history, player career and team history | H1–H7 | 2, 3, 4, #1595 | 6 |
| 6 | [#1723](https://github.com/nbfrodri/riftlegends/issues/1723) `ui`: career history screen | U1, U2, U6, U7 | 5 | 6 |
| 7 | [#1724](https://github.com/nbfrodri/riftlegends/issues/1724) `ui`: career tab in the player card and team history | U3, U4, U5 | 5, #1104, #1695 | 6 |
| 8 | [#1725](https://github.com/nbfrodri/riftlegends/issues/1725) `history`: hall of fame | F1 | 5, #1693, #1687 | 8 |
| 9 | [#1726](https://github.com/nbfrodri/riftlegends/issues/1726) `history`: career and single-game records | F2 | 2 | 8 |
| 10 | [#1727](https://github.com/nbfrodri/riftlegends/issues/1727) `ui`: title playground | F3 | 5 | 8 |
| 11 | [#1728](https://github.com/nbfrodri/riftlegends/issues/1728) `history`: match history and all-time head-to-head of any team | F4 | 2, #1595 | 8 |
| 12 | [#2220](https://github.com/nbfrodri/riftlegends/issues/2220) `history`: whole real line-ups with every champion's position, y [#2133](https://github.com/nbfrodri/riftlegends/issues/2133), Worlds 2012 | R5–R7 | 5, 6 | 6 |

La popularidad (#1687) y la retirada (#1688) leen el palmarés y los premios de los pasos 2 y 3. Ningún paso sube `SIM_VERSION`.
