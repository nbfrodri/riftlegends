# Plan 51: ranking mundial de equipos

- **Estado:** hecho (#1731–#1736); aprobado por el usuario (16-12-2026), con las [decisiones de §4](#4-decisiones-del-usuario-16-12-2026); troceado en [§5](#5-troceado). Petición del usuario del 16-12: en la carrera, una sección con el ranking mundial de todos los equipos y las flechas de siempre, verde si sube y roja si baja.
- **Fase:** 6. Solo lee resultados: no toca la partida, ni `SIM_VERSION`, ni los goldens de partida.
- **Depende de:** proyecciones de la carrera ([plan 13](13-persistencia.md#persistencia-packagespersistence), #731), formatos y fases ([plan 12](12-formatos-de-competicion.md)), calendario y segunda temporada ([plan 14](14-carrera.md#7-segunda-temporada-1429)), perfil del equipo (`competition/team-profile.ts`) y las flechas de la tier list ([#1580](https://github.com/nbfrodri/riftlegends/issues/1580)).
- **Ya decidido y no se reabre:** las proyecciones son una caché de los hechos que se rehace al abrir y no va en el `.rlcareer` (02-12, 08-12); flecha verde si sube y roja si baja, con tooltip, solo en lo que cambió (#1580, 15-12); lo elegido con logo va enmarcado (15-12); sin raya de color en un lado (02-12); sin signos ni «Δ» en la UI.

## 1. Objetivo y alcance

Un ranking de todos los equipos de la carrera, comparable entre regiones, que se mueve con los resultados y dice por qué se movió.

| Entra | Queda fuera |
| --- | --- |
| Puntos tipo Elo por serie oficial, con peso por fase y por Bo, en el núcleo | Que la IA lo use: aquí solo los ganchos ([§3.6](#36-ganchos-para-la-ia)) |
| Calibración entre regiones por los internacionales | Ranking de jugadores o de coaches |
| Pantalla «Ranking» con filtro por región | Ranking en draft rápido y Torneo |
| Gráfica del puesto de un equipo en su perfil | Récords como «semanas en el n.º 1» ([plan 27](https://github.com/nbfrodri/riftlegends/pull/1698), Fase 8) |

## Cómo se le explica al jugador

Cada equipo tiene unos puntos de ranking. Al ganar una serie, los gana el vencedor y los pierde el vencido: más si gana al favorito, si la serie es más larga o si es un internacional. Por eso los internacionales ponen a cada región en su sitio. El ranking se actualiza cada lunes; la flecha verde dice que el equipo subió desde la semana anterior y la roja que bajó. Al pasar el ratón por un equipo ves qué series le movieron los puntos.

| Dónde | Qué ve |
| --- | --- |
| Barra lateral de la carrera | «Ranking», tras «Competición» ([D1](#4-decisiones-del-usuario-16-12-2026)) |
| Inicio | Tarjeta «Ranking mundial»: tu puesto con su flecha y el top 5; un clic abre el Ranking |
| Ranking | Tabla: puesto, flecha y puestos que cambió, escudo y nombre, región, puntos, cambio de puntos, forma (5 últimas series) y mejor puesto. Filtro de región; tu equipo resaltado |
| Tooltip de la flecha | «Subió del 8.º al 5.º esta semana» |
| Tooltip de los puntos | Las series de la semana: «Ganó 3–1 a T1 en Worlds, eliminatorias: 41 puntos» |
| Perfil del equipo | Gráfica del puesto semana a semana y sus últimos cambios con el desglose |
| Guía | Página nueva `docs/guia/ranking.md`, al implementar |

## 2. Lista de tests

### Cálculo (`packages/core/career/ranking.ts`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| G1 | **Suma cero:** en cada serie, lo que gana el vencedor es exactamente lo que pierde el vencido (enteros, fast-check) | Diferencia de puntos enorme: el favorito gana 0 o 1, nunca negativo |
| G2 | **Ganar nunca resta y perder nunca suma** (fast-check) | Ratings iguales |
| G3 | **Sorpresa paga más:** a igual resto, ganar al más fuerte da más puntos que ganar al más débil | Diferencia más allá del tope de la tabla (±800) |
| G4 | **Peso:** a igual resto, Worlds > MSI = First Stand > playoffs de liga > fase regular; Bo5 > Bo3 > Bo1; una barrida da algo más que un 3–2 | Serie de desempate: pesa como su fase |
| G5 | **Esperado en punto fijo:** la tabla entera del esperado (escala 10.000) coincide con `1/(1+10^(−d/400))` con un error de 1 punto en toda la tabla (el test usa `Math`; el núcleo, solo la tabla) | d = 0: 5.000 exacto |
| G6 | **Determinista:** las mismas series en el mismo orden dan los mismos puntos en Linux y Windows; sin RNG ni reloj | Dos series del mismo día: orden de los hechos |
| G7 | **Pretemporada:** al crear la temporada siguiente, cada equipo se acerca un 25 % a la media de su liga ([D2](#4-decisiones-del-usuario-16-12-2026)); la media de cada liga no cambia (con el redondeo, como mucho 1 punto) | Liga de un solo equipo |
| G8 | **Puestos:** orden por puntos; empate por puesto anterior, después sembrado del contenido y después id | Todos empatados al empezar |
| G9 | **Calibración entre regiones:** con hechos sintéticos, la región que gana sus series internacionales sube su media y la que las pierde la baja; sin internacionales, las medias de región no cambian | Internacional entre dos equipos de la misma región |
| G10 | **Inicio:** cada equipo empieza con el rating del contenido (prior de liga + % de victorias real, [plan 11](11-datos-reales.md)); una carrera cuya copia del contenido no lo trae lo deduce del sembrado global, en el mismo orden | Carrera creada antes de este plan |

### Proyección (`packages/core/career/projections.ts`, `packages/persistence`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | Cada `competition.seriesRecorded` oficial deja una fila por equipo con rival, competición, fase, marcador, puntos antes y cambio | Draft rápido, Torneo, exhibición y scrims (plan 20) no suman |
| P2 | **Semana cerrada:** al acabar cada semana del calendario con alguna serie en el mundo, una fila por equipo con puntos y puesto | Semana sin series (offseason): sin fila, y la siguiente compara con la última que hubo |
| P3 | Plegar de una vez o por bloques da las mismas filas (fast-check sobre los cortes, como el plan 27 P8), y cerrar y reabrir también | Corte entre dos series del mismo día |
| P4 | Subir `PROJECTIONS_VERSION` rehace el ranking al abrir, sin migración | Carrera de una versión anterior |
| P5 | **Dos temporadas** (grupo lento, SQLite real): la pretemporada aplica G7 una sola vez; exportar e importar rehace lo mismo | Cerrar la app en la pretemporada |
| P6 | Golden del ranking de un año real con semilla fija (grupo lento), con cabecera `content_version`; si solo cambia `content_version`, se regenera sin subir `SIM_VERSION` (#656) | — |
| P7 | **Sensatez** (grupo lento, semillas fijas): tras un año real, el orden final se parece al nivel medio de los titulares (correlación por rangos dentro de una banda a fijar al implementar) | Campeón del mundo de una liga menor |

### Consultas (`apps/desktop/src/core-host`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| H1 | `career.ranking { region?, limit? }`: la última semana cerrada, con puesto, puestos que cambió frente a la anterior (o «nuevo»), puntos, cambio de puntos, forma y mejor puesto; con `limit`, los primeros más la fila de tu equipo | Primera semana de la carrera: sin flechas; tu equipo dentro del top 5: no se repite |
| H2 | `career.teamRanking { team }`: puesto de cada semana de todos los años y las últimas series con su desglose | Equipo sin series: sus semanas cerradas y ninguna serie. Sin semanas cerradas: solo su puesto inicial |
| H3 | La vista nunca devuelve signos: dirección (`up`, `down`, `same`, `new`) y valor absoluto | Cambio de 0 puntos con cambio de puesto |
| H4 | Lecturas selectivas (como #1166): por semana o por equipo, con `WHERE` | Cinco temporadas |

### UI (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | «Ranking» activo en la barra lateral; filtro de región con logos (lo elegido, enmarcado) y «Mundial» por defecto | Región filtrada: el puesto sigue siendo el mundial |
| U2 | Flecha verde si sube y roja si baja, con el mismo componente que la tier list (#1580); sin flecha si no cambia; «Nuevo» si no estaba. Colores `good` y `bad`, no los de lado (daltonismo intacto) | Sube 20 puestos de golpe |
| U3 | El lector oye «Sube 3 puestos, del 8.º al 5.º» y «Gana 41 puntos» | ES y EN |
| U4 | Una fila abre el perfil del equipo; la gráfica pone el 1 arriba, separa las temporadas y su tooltip dice semana y puesto | Una sola semana |
| U5 | Cabe sin scroll horizontal a 1280×720, 1366×768 y 1920×1080 (`DataTable` con anchos fijos); capturas visuales | 60 equipos |
| U7 | Tarjeta de Inicio: tu puesto con su flecha y el top 5 con las suyas; un clic abre el Ranking | Tu equipo en el top 5: resaltado en la lista, sin fila aparte; despedido sin club: solo el top 5 |
| U6 | E2E (`_electron`): carrera ficticia hasta cerrar dos semanas; el ranking muestra flechas, y al reabrir se ve igual | Repetido con la CPU cargada (`--repeat-each`) |

## 3. Diseño

### 3.1 Qué existe hoy

| Dato | Dónde | Sirve para |
| --- | --- | --- |
| Rating tipo Elo de cada equipo (prior de liga + % de victorias real) | `tools/data-pipeline/player-team-content.ts` | Hoy solo ordena el sembrado global (`seed`) y se tira. Se guarda en el contenido como `rating` (sube `content_version`) |
| Sembrado global y región de cada equipo | `season.created` (`teams[].rank`, `region`) | Desempate (G8) y respaldo sin `rating` (G10) |
| Resultado de cada serie: competición, fase, día, marcador y ganador | `competition.seriesRecorded` | Todo el cálculo. El Bo sale del marcador (2·victorias del ganador − 1) |
| Tipo de cada fase y competición | Formatos (plan 12) | El peso K |
| Probabilidad de victoria del plan 37 | Monte Carlo por serie | **No sirve:** es cara y no es una medida por equipo. Se reutiliza la idea del rating del pipeline, no el plan 37 |

### 3.2 Puntos

- **Rating entero.** Empieza en 1.500 + `rating` del contenido (de unos 1.000 a 2.000).
- **Esperado** del ganador `E`, en punto fijo (escala 10.000), de una tabla constante por pasos de 25 puntos de diferencia hasta ±800, con interpolación entera (G5).
- **Cambio:** `round(K × M × (10.000 − E) / 10.000)`, mitad hacia par ([plan 05](05-rng-determinismo.md)); el ganador suma y el perdedor resta lo mismo (G1).
- **K por fase** (a calibrar con P7): fase regular de liga 16; playoffs de liga 24; First Stand y MSI 32; Worlds, fase previa 32 y eliminatorias 40. Desempates, como su fase.
- **M por formato:** Bo1 1; Bo3 1,25; Bo5 1,5; barrida ×1,2. En décimas, sin decimales.
- **Pretemporada** (`season.created` de un año posterior): `R = media de la liga + 3/4 × (R − media de la liga)`. La distancia entre regiones que dieron los internacionales se conserva; la de dentro de cada liga se encoge un poco, porque las plantillas cambian ([D2](#4-decisiones-del-usuario-16-12-2026)).
- **Desglose:** cada fila de P1 guarda esperado, K y M, así que el tooltip explica cada cambio sin recalcular.

### 3.3 Cuándo se actualiza y qué comparan las flechas

- Los puntos se mueven tras cada serie (P1), pero el ranking que se ve es el de la **última semana cerrada**: se actualiza cada lunes ([D3](#4-decisiones-del-usuario-16-12-2026)).
- La semana se cierra en cuanto la fecha de la carrera (el día que muestra el resumen de la temporada) pasa de su domingo, sin esperar a la siguiente serie. Cada guardado lleva ese día y `projections_meta` lo guarda para rehacer las tablas igual; si falta alguna tabla, se rehacen todas al abrir.
- La flecha y «puestos que cambió» comparan con la semana cerrada anterior que tuvo series. Así, en la offseason no hay flechas vacías.
- Forma: las 5 últimas series oficiales (victoria o derrota), de las filas de P1. Mejor puesto: el mínimo de las filas de P2 de toda la carrera.

### 3.4 Hechos o proyección

**Solo proyección, sin hechos nuevos.** Dos tablas nuevas, con `PROJECTIONS_VERSION` + 1; no van en el `.rlcareer`:

| Tabla | Clave | Campos |
| --- | --- | --- |
| `projections_ranking_series` | año, posición del hecho, equipo | rival, competición, fase, marcador, puntos antes, esperado, K, M, cambio |
| `projections_ranking_weeks` | año, semana, equipo | puntos, puesto |

El contexto del pliegue guarda los puntos actuales de cada equipo (unos 60 enteros). Los puntos iniciales se leen de la copia del contenido de la carrera; si no los trae, del sembrado (G10). Unas 2.700 filas por año de semanas y 1.200 de series: nada frente a los 64 MB del presupuesto.

### 3.5 Pantalla

- **Ranking:** `DataTable` virtualizada, columnas numéricas centradas y anchos fijos. La fila de tu equipo lleva fondo resaltado, sin raya lateral. Orden fijo por puesto.
- **Filtro de región:** selector con el logo de cada liga, como el de la Base de datos (#1008); filtra filas sin renumerar.
- **Flechas:** el componente de la tier list (#1580). Si este plan llega antes, se crea en `packages/ui-kit` y la tier list lo usa.
- **Inicio:** tarjeta con tu puesto, su flecha y el top 5 (U7), con `career.ranking { limit: 5 }`; el puesto del rival de la próxima serie sale de `career.teamRanking`.
- **Perfil del equipo:** vista «Ranking», junto a «Plantilla» y «Staff», solo en la carrera, con la gráfica del puesto (recharts, ya en el catálogo) y sus últimas series con el desglose. Cada temporada es una línea, sin hueco por el parón. Las flechas del teclado recorren las semanas y una tabla las da al lector de pantalla.

### 3.6 Ganchos para la IA

Ninguno se conecta aquí. Todos leerían una sola función, `rankingAt(año, semana)`. Los tres primeros ya no esperan al ranking: los cubre el prestigio del club (#2014 y #2015) ([plan 30](30-aficion-y-prestigio.md)).

| Uso futuro | Plan | Qué leería |
| --- | --- | --- |
| Objetivos de la directiva del segundo año en adelante | [14](14-carrera.md) | Puesto en su liga por ranking en vez del sembrado del contenido |
| Ambición de los jugadores al decidir | [17](17-decisiones-de-jugadores.md) | «Equipo candidato a Worlds» desde el puesto mundial |
| Presupuesto y patrocinadores | [30](30-finanzas.md) | Puesto mundial al cerrar la temporada |
| Invitaciones a plazas de franquicia | 24 | Puesto dentro de la segunda división |
| Noticias y récords | 22 y [27](https://github.com/nbfrodri/riftlegends/pull/1698) | Cambios grandes, semanas en el n.º 1 |

El sembrado de los internacionales sigue la regla real de cada liga (plan 12): el ranking no lo toca.

### 3.7 Qué no cambia

Ni la partida, ni `SIM_VERSION`, ni los hechos. El pipeline guarda el `rating` que ya calcula: sube `content_version` y regenera solo la cabecera de los goldens con datos reales (#656), permitido entre dos PR `sim:` (15-12).

## 4. Decisiones del usuario (16-12-2026)

El usuario aceptó las tres recomendaciones.

| # | Pregunta | Decisión |
| --- | --- | --- |
| D1 | ¿Dónde va el ranking? | Sección propia «Ranking» en la barra lateral, tras «Competición», más una tarjeta en Inicio con tu puesto, su flecha y el top 5 |
| D2 | ¿Qué pasa en la pretemporada? | Solo resultados: cada equipo se acerca un 25 % a la media de su liga. El ajuste por la plantilla llega con los traspasos (plan 17), en una ampliación |
| D3 | ¿Cada cuánto se actualiza? | Cada semana, el lunes; las flechas comparan con la semana anterior que tuvo series |

## 5. Troceado

Issues del milestone de la Fase 6, en el tablero. Ninguno cambia la partida, así que ninguno espera al cierre de la 3.5.

| # | Issue | Tests | Depende de |
| --- | --- | --- | --- |
| 1 | [#1731](https://github.com/nbfrodri/riftlegends/issues/1731) `data`: keep each team's starting rating in the content | §3.1, G10 (contenido) | — |
| 2 | [#1732](https://github.com/nbfrodri/riftlegends/issues/1732) `core`: world ranking points from official series | G1–G10 | G10, tras #1731 |
| 3 | [#1733](https://github.com/nbfrodri/riftlegends/issues/1733) `persistence`: world ranking projections by series and week | P1–P7 | #1732 |
| 4 | [#1734](https://github.com/nbfrodri/riftlegends/issues/1734) `career`: world ranking and team ranking queries | H1–H4 | #1733 |
| 5 | [#1735](https://github.com/nbfrodri/riftlegends/issues/1735) `ui`: world ranking section and home card | U1–U3, U5–U7 | #1734; flechas con #1580 |
| 6 | [#1736](https://github.com/nbfrodri/riftlegends/issues/1736) `ui`: ranking chart in the team profile | U4 | #1734; en paralelo con #1735 |
