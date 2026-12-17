# Plan 53: segundas divisiones, academias, leyendas y agentes libres reales

- **Estado:** propuesto (17-12-2026), pendiente de las [preguntas de §9](#9-preguntas-para-el-usuario). El usuario pidió el 17-12 empezar ya este punto de la Fase 6, y ese mismo día que los jugadores reales sin equipo estén en el mundo como agentes libres desde el primer día (§4.7). Los issues se trocean cuando estén las respuestas.
- **Fase:** 6. **No toca la partida:** ni `core/match`, ni goldens de partida, ni bandas, ni el contenido que lee la simulación de los equipos top. Los pasos que cambian hechos de una carrera siguen la regla del 15-12: esperan al cierre de la 3.5 o van por la cadena `sim:`.
- **Depende de:** pipeline del [plan 11](11-datos-reales.md), [curvas de edad](16-curvas-de-edad.md) (#1430–#1435), [regens y retiradas](16-regens-y-retiradas.md) (#1686–#1696), [decisiones de los jugadores](17-decisiones-de-jugadores.md) (agentes libres y ventanas), [scouting](19-scouting.md) (conocimiento y SoloQ), [finanzas](30-finanzas.md) (reglas de liga y valor de mercado), [roles](50-roles-del-jugador.md) y [clubes de la IA](52-ia-de-los-clubes.md).
- **Ya decidido y no se reabre:** segundas divisiones reales desde Leaguepedia, con atributos por liga, que son también la liga de las academias; leyendas como agentes libres al empezar la carrera, que la IA también ficha, con su prime mezclado con su edad actual ([IDEA §8](../../IDEA.md#8-novedades-respecto-a-draftsim), 23-11). Conocimiento inicial de un jugador de segunda: 30 ([plan 19](19-scouting.md#conocimiento)). Una segunda división hereda el estilo de su región (#996). La referencia «Su región» de la ficha ya incluye la segunda división (#865). Ascensos y descensos en la Fase 10, con franquicias por defecto (#1517).

## 1. Objetivo y alcance

El mundo de la carrera crece por debajo de las ligas top: los jugadores reales de las segundas divisiones existen, se pueden ojear y fichar, y los clubes top tienen su **academia**. Al empezar la carrera vuelven unas cuantas **leyendas** como agentes libres, con su mejor versión envejecida hasta su edad de hoy. Y los jugadores reales que hoy no tienen equipo (exprofesionales, exacademia, ex-ERL) están en el mundo desde el primer día como agentes libres. Los regens siguen siendo inventados: son chavales de 16 a 19 años que aún no existen.

| Entra | Queda fuera |
| --- | --- |
| Equipos, jugadores y staff de las segundas divisiones de 2026 en el contenido real | Jugar las segundas divisiones y los ascensos (plan 24, Fase 10, #1517), salvo que la [pregunta P2](#9-preguntas-para-el-usuario) diga otra cosa |
| Atributos de segunda en la misma escala que las ligas top | Elegir un equipo de segunda al crear la carrera u ofertas de sus clubes al manager (plan 14, O8): llegan cuando su liga se juegue |
| Academias: vínculo con su club, subir y bajar jugadores | Equipos de segunda en Draft rápido y Torneo (con el plan 24) |
| Leyendas: selección, prime, edad actual, mercado y retirada | Ligas sin datos oficiales en 2026 (§3) como ligas del juego; sus jugadores sí pueden ser agentes libres reales |
| Agentes libres reales sin equipo, en el mundo desde el primer día | Regens reales: siguen inventados (plan 16), porque el talento futuro del SoloQ aún no existe |
| Paridad con la IA, tamaño y CPU | Noticias de una leyenda que vuelve (plan 22): aquí, solo el hecho |

## Cómo se le explica al jugador

Por debajo de cada liga top hay una segunda división con jugadores reales: LCK CL en Corea, NACL en Norteamérica, el Circuito Desafiante en Brasil y las ligas regionales de Europa. Muchos de sus equipos son la **academia** de un club top: si tu club tiene una, es tuya, y puedes subir o bajar jugadores en las ventanas de fichajes para que los jóvenes jueguen. De los jugadores de segunda sabes poco al principio (su rango es ancho), pero tienen sus estadísticas reales del año anterior. Al empezar la carrera, algunas **leyendas** retiradas vuelven como agentes libres: conservan la lectura y la experiencia de su mejor año, pero sus manos han envejecido; cualquiera, también la IA, puede ficharlas. En el SoloQ de cada región hay también jugadores reales sin equipo, que se pueden fichar desde el primer día.

| Dónde | Qué ve |
| --- | --- |
| Base de datos y Mercado | Las segundas divisiones en el filtro «Liga», con su logo; filtro «Leyendas»; columna «Liga» |
| Ficha de jugador | Su liga («LCK CL»), «Academia de T1» si es el caso, estadísticas reales del año anterior y su rango según lo que sabes |
| Ficha de club | «Academia: T1 Esports Academy» con enlace; en la academia, «Filial de T1» |
| Plantilla | Sección «Academia» con sus jugadores y los botones «Subir al primer equipo» y «Bajar a la academia»; fuera de ventana, desactivados con el motivo en el tooltip |
| Ficha de una leyenda | Etiqueta «Leyenda que vuelve»; tooltip «Mejor año: 2018 con su club; ahora 29 años»; por grupo de atributos, icono y frase: «Lectura: como en su mejor año», «Mecánicas: perdió 6 por la edad» |
| Inicio, al crear la carrera | Tarjeta «Vuelven las leyendas» con cada una, su rol y su bandera; después, quién ficha a cada una |
| Ficha de un agente libre real | Su foto si la hay, bandera, «Agente libre desde 2025», su último equipo y año reales en la trayectoria, su rango del SoloQ y su rango de atributos según lo que sabes |
| Base de datos, Mercado y fichas | Un icono por estado, como en Leaguepedia: agente libre, suplente (con su rol), coach y streamer; va en un issue aparte del coordinador, fuera de este plan |
| Mercado, movimientos | Las subidas, bajadas y fichajes de la IA con su motivo en una línea («Subió a X: hueco de ADC») |
| Guía | Página nueva `docs/guia/segundas-divisiones-y-leyendas.md`, al implementar |

Sin signos ni «Δ»: los cambios se dicen con icono y palabras.

## 2. Lista de tests

### Pipeline: segundas divisiones (`tools/data-pipeline`, solo en desarrollo)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | `pnpm data:snapshot` genera un snapshot por segunda división con las reglas P1–P4 del plan 11: procedencia, bytes idénticos con fixtures, una petición a la vez | Sin cambios: no abre PR |
| D2 | Las ligas salen de una lista en `scope.ts` con su nombre en Leaguepedia, su región y su liga top; el torneo se descubre por año como en #288 (`TournamentLevel = Secondary`, oficial, sin clasificatorios) | Liga sin torneos ese año (LDL en 2026): se salta y el resumen del PR lo dice, sin error |
| D3 | Los equipos siguen la regla J4a (último split regular) | Circuito Desafiante con 29 equipos en Leaguepedia por los clasificatorios: quedan los del último split regular |
| D4 | **Prioridad de la liga top:** un jugador que jugó en su liga top y en segunda la misma temporada sigue en su equipo top, igual que hoy | Suplente de LCK que acabó el año en LCK CL: sigue en LCK |
| D5 | Atributos con las mismas recetas (J1), percentiles dentro de su liga y **puntos de liga** propios en `league-strength.ts` | Muestra pequeña: hacia la media de su rol y liga, como hoy |
| D6 | **Banda de nivel:** la mediana de los titulares de cada segunda división queda entre M − 12 y M − 4, con M la mediana de su liga top | El mejor de una segunda puede superar a titulares de otra liga top; no se recorta |
| D7 | **Jugadores puente:** los que jugaron 10 o más partidas en las dos ligas de una región en el mismo año dan un informe de la diferencia entre sus dos estimaciones; el resumen del PR lo muestra | Región sin jugadores puente: el informe lo dice |
| D8 | Sembrado: los equipos de segunda van **después** de todos los equipos top, ordenados por su rating | Un equipo de segunda con más rating que uno de CBLOL: sigue detrás |
| D9 | Academias: tabla editable `academies.ts` más la regla de nombre; cada vínculo tiene los dos equipos, la misma región y una academia por club | Equipo renombrado (BRION Challengers a HANJIN BRION Challengers): un solo equipo; vínculo dudoso: no se adivina, va a la tabla |
| D10 | Staff de los equipos de segunda con la regla de #1437 | Equipo sin staff en Leaguepedia: puestos vacíos |
| D11 | Ids y handles únicos entre ligas top y de segunda (#545), todos de 64 caracteres o menos | Dos «Smash» en ligas distintas: huella como hoy |
| D12 | **Guarda de la partida:** con y sin segundas divisiones, los bytes de jugadores, equipos, sembrado, campeones, matchups, sinergias, estilos por región, timelines, objetos y estadísticas de los equipos top son idénticos | El mapa `leagues` de `region-styles.json` gana entradas; los estilos no cambian |
| D13 | La calibración y los cruces pro (`real-bank.ts`, `pro-crossings.ts`) solo importan las seis ligas top | Un import nuevo de un snapshot de segunda: el test falla |

### Pipeline: leyendas (`pnpm data:legends`, a mano, como `data:items`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| L1 | Lee la lista `legends.ts` y comprueba cada candidato: sin partidas oficiales la temporada del snapshot ni la anterior, fecha de nacimiento conocida, 34 años o menos al empezar la carrera y un año con 30 o más partidas en una liga top | Candidato que falla: el comando lo lista con el motivo y no escribe nada |
| L2 | Fuera si está en el staff del contenido o en una plantilla de 2026 | Exjugador que hoy es coach: fuera |
| L3 | **Prime:** el año con más nivel entre los que tienen 30 o más partidas en liga top; empate, el más reciente | Un solo año válido: ese |
| L4 | Atributos del prime con las recetas de J1 y los percentiles de **esa liga y ese año**, desde una consulta agregada por liga y año (solo sumas por jugador) | Liga con otro nombre entonces: EU LCS se lee como LEC, NA LCS como LCS, LMS y PCS como LCP |
| L5 | Pool y maestría: sus campeones más jugados en el prime y su último año; maestría −5 por año retirado, mínimo 40; todo marcado como estimado | Campeón que ya no está en el contenido: fuera del pool |
| L6 | `legends.json` lleva procedencia y atribución como el resto | Sin procedencia: la validación lo rechaza |

### Agentes libres reales (`tools/data-pipeline` y `packages/core/players`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | `data:content` publica `free-agents.json` con los jugadores que en Leaguepedia no tienen equipo ni están retirados y cumplen las reglas de [P7](#9-preguntas-para-el-usuario): partidas mínimas en ligas que traemos, años sin jugar como máximo, fecha de nacimiento, edad y tope por región | Fecha de nacimiento desconocida: fuera (sin edad no hay curva) |
| R2 | Mandan las plantillas y el staff del snapshot: nadie que esté en una plantilla top o de segunda, en el staff o entre las leyendas | Campo `Team` vacío en Leaguepedia pero jugador en una plantilla de 2026: fuera |
| R3 | Cada uno lleva región (la de su última liga), rol, nacionalidad, fecha de nacimiento, último equipo y año, y los atributos de su último año con 20 o más partidas, con las recetas de J1 en esa liga y ese año | Liga que no es del juego (LJL, VCS, Academy): los puntos de su escalón (§4.7) |
| R4 | Al crear la carrera se envejecen desde su último año con la misma función que las leyendas (C2), con la bajada de agente libre por los años sin jugar, y entran como agentes libres en el SoloQ de su región con `freeSince` en su último año real | Último año = temporada del snapshot: sin envejecer |
| R5 | Conocimiento inicial (plan 19): el de la liga donde jugó por última vez (top 60, segunda 30); si no es una liga del juego, 15 | — |
| R6 | Retirada y listón como cualquier agente libre (plan 16 y plan 17), contando los años sin equipo desde su último año real | Agente libre de 29 con dos años sin equipo: puede retirarse en el primer cierre |
| R7 | Misma semilla, mismos jugadores con los mismos atributos; los regens del plan 16 nunca toman su nick (N2 amplía su lista) | Otra semilla: otros picos propios, mismos jugadores |
| R8 | Tope por región y orden fijo: si hay más candidatos, quedan los de más nivel estimado; empate, el más joven y después el id | Región con menos candidatos que el tope: todos |

### Núcleo y carrera (`packages/core`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | El contenido de la carrera incluye segundas divisiones y leyendas; Draft rápido y Torneo, no | Contenido ficticio: sin segundas ni leyendas |
| C2 | **Edad de una leyenda:** al crear la carrera, su prime se envejece año a año con la función de las curvas del plan 16 (con su pico propio por semilla) y con la bajada de agente libre (L3 del plan 16) por los años retirado; nada nuevo que calibrar | Prime el año pasado: un solo paso; misma semilla, mismos atributos |
| C3 | El desglose por grupo se guarda en el estado y se ve en la ficha (U5) | Grupo sin cambio: «como en su mejor año» |
| C4 | Una leyenda es agente libre desde el inicio de la carrera (`freeSince`), está en el SoloQ de su región y su listón del plan 17 no baja por los años retirado | Nadie la ficha: al cierre se aplica la retirada del plan 16 contando desde el inicio de la carrera |
| C5 | **Subir y bajar** entre club y academia: solo dentro de una ventana de su liga, sin coste, con el mismo contrato; respeta mínimos y máximos de las dos plantillas (M2 del plan 17) y el bloqueo de un internacional (W3) | Bajar al último ADC: `roster-minimum` |
| C6 | Un regen o un joven titular en la academia cuenta como **titular** en los minutos del crecimiento (plan 16, ×1,25) | Suplente del primer equipo: ×1,0 |
| C7 | **Paridad:** cada club de la IA con academia sube y baja con la misma función que el usuario y su desglose (plan 52) | Club sin academia: no hace nada |
| C8 | Los clubes de segunda sin vínculo fichan, venden y renuevan como cualquier club de la IA, con las reglas de su liga (plan 30); sin despidos mientras su liga no se juegue | Su liga sin reglas propias: las de su liga top con los topes de §4.4 |
| C9 | La IA ficha leyendas como a cualquier agente libre (W5, P7 del plan 17) | Dos clubes la quieren: elige ella, con su desglose |
| C10 | El golden de la temporada real (3 primeros días) solo cambia su cabecera `content_version` (excepción de #656) | — |
| C11 | Las carreras guardadas siguen igual: la migración de la copia del contenido les da segundas divisiones y leyendas vacías | Carrera de cada esquema congelado: abre, juega y reabre |

### Tamaño y CPU (grupo lento y `bench.yml`)

| # | Comportamiento | Límite |
| --- | --- | --- |
| B1 | Contenido nuevo empaquetado (jugadores, equipos, staff, estadísticas, leyendas y agentes libres reales) | 2 MB sin comprimir (estimado: unos 1,2 MB) |
| B2 | `season-size.bench` con segundas divisiones y leyendas | 64 MB por año (hoy 58 MB) y 50 ms de p95 al guardar, con la regla de #1416 |
| B3 | Año IA en `bench.yml` | 60 s de CPU (hoy 36 s); objetivo del plan, +3 % como mucho |
| B4 | Evolución anual con unos 900 jugadores | Una pasada por jugador y atributo, por conteo (E15 del plan 16) |

### Interfaz (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | Filtro «Liga» de Base de datos y Mercado con las segundas divisiones, cada una con su logo de `getLeagues` | Liga sin logo: el trofeo genérico (#1008) |
| U2 | Ficha de club con su academia o su club, con enlace | Club sin academia: nada |
| U3 | Plantilla: sección «Academia» y los dos botones; fuera de ventana, desactivados con el motivo | Club sin academia: la sección no sale |
| U4 | Filtro «Leyendas» en el Mercado y la Base de datos de la carrera | Leyenda ya fichada: sigue en el filtro con su club |
| U5 | Ficha de leyenda: etiqueta, tooltip del prime y frase por grupo con icono | Lector de pantalla: lee la frase entera |
| U6 | Inicio: tarjeta «Vuelven las leyendas» al crear la carrera | Contenido ficticio: no sale |
| U7 | Textos en los catálogos ES y EN; capturas de U1–U6 | — |

## 3. Datos: lo que hay en Leaguepedia para 2026

Consultado el 17-12-2026 en Cargo (`Tournaments` y `ScoreboardPlayers`, solo recuentos). Equipos y jugadores cuentan todos los torneos de la liga, clasificatorios incluidos; la regla J4a deja menos.

| Región | Segunda división (nombre en Leaguepedia) | Oficial | Equipos | Jugadores | Partidas 2026 |
| --- | --- | --- | --- | --- | --- |
| Corea | LCK Challengers League (LCK CL) | Sí | 12 (10 tras renombres) | 69 | 491 |
| China | LoL Development League (LDL) | — | **No hay en 2026**; la última fue en 2025 (15 equipos, 901 partidas) | — | — |
| EMEA | La Ligue Française (LFL) | Sí | 22 | 131 | 273 |
| EMEA | Liga Española de League of Legends (antes SuperLiga) | Sí | 8 | 54 | 193 |
| EMEA | Prime League Pro Division | En parte | 13 | 87 | 312 |
| EMEA | Turkish Championship League (TCL) | Sí | 11 | 100 | 208 |
| Norteamérica | North American Challengers League (NACL) | Sí | 18 | 102 | 306 |
| Brasil | Circuito Desafiante | Sí | 29 | 152 | 279 |
| LCP | Vietnam Championship Series, LoL Japan League, Pacific Championship Series | Sí | 8, 21 y 14 | 68, 144 y 75 | 156, 363 y 86 |
| Latinoamérica | Liga Regional Norte y Liga Regional Sur | Sí | 10 y 10 | 100 y 91 | 176 y 187 |

- El resto de ligas regionales de Europa (NLC, Hitpoint, Liga Portuguesa, Arabian League y la polaca, que se llama «Rift Legends») no son oficiales en 2026 en Leaguepedia. Quedan fuera; la polaca, además, por el nombre.
- **Academias en 2026:** los 10 equipos de LCK CL son academias de los 10 de LCK. En las demás, solo algunos (p. ej. paiN Gaming Academy, Karmine Corp Blue, Team Heretics Academy, G2 NORD). `Teams.OrganizationPage` casi nunca está relleno, así que el vínculo sale de la tabla editable y de la regla de nombre (D9).
- **Jugadores sin equipo** (medido el 17-12 con el cliente del pipeline, su caché y su límite de 6 consultas por minuto; `Players` sin equipo ni retirada, roles de las cinco posiciones, y sus partidas oficiales desde 2022). «Ligas que traemos»: las seis top con sus nombres de 2022 a 2026 (LTA, PCS, VCS, LJL), los internacionales, las segundas divisiones de §3 y sus antecesoras (LDL, NA Academy, CBLOL Academy, EMEA Masters). Edad a 1-1-2026.

| Región (residencia) | Sin equipo | Con partidas desde 2022 | 20 o más en ligas que traemos | … y con nacimiento | ≤ 21 | 22–25 | 26–29 | 30 o más | … última partida en 2024 o después y ≤ 29 años |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EMEA | 2.526 | 612 | 187 | 170 | 27 | 85 | 55 | 3 | 157 |
| Norteamérica | 525 | 178 | 48 | 40 | 2 | 23 | 11 | 4 | 31 |
| Brasil | 456 | 203 | 52 | 52 | 15 | 25 | 10 | 2 | 47 |
| Asia-Pacífico (LCP) | 392 | 269 | 112 | 94 | 19 | 47 | 26 | 2 | 90 |
| Corea | 234 | 196 | 114 | 112 | 26 | 73 | 12 | 1 | 109 |
| China | 231 | 145 | 123 | 67 | 13 | 45 | 9 | 0 | 64 |
| **Total** | **4.364** | **1.603** | **636** | **535** | **102** | **298** | **123** | **12** | **498** |

  - El campo `Team` no siempre está al día: parte de los 498 tienen hoy equipo en una segunda división y R2 los saca. El número final sale del primer PR del paso 3b.
  - En China falta la fecha de nacimiento de casi la mitad (67 de 123): sin ella no entran.
  - La mayoría de las partidas de estos jugadores son de LDL, LCK CL, EMEA Masters, LFL, LCK Academy Series, PCS y TCL.
- **Medianas de nivel de los titulares top hoy:** LCK 82, LPL 80, LEC 77, LCP 74, LCS 74 y CBLOL 69.
- **Atribución:** Leaguepedia, CC BY-SA 3.0, como el resto del snapshot; Créditos no cambia. Logos de liga desde `getLeagues`, como hoy.

## 4. Diseño

### 4.1 De dónde salen

- `scope.ts` gana una lista `secondDivisions` con id corto, nombre de Leaguepedia, región y liga top. El snapshot de cada una va en su propio fichero, como `lck.json`, y **la app no lo importa**: solo lo leen los comandos del pipeline.
- `data:content` escribe los derivados en ficheros propios (`second-division-players.json`, `second-division-teams.json` y su parte de estadísticas y staff). Así los ficheros que lee la partida no cambian (D12) y la calibración no ve a nadie nuevo (D13).
- El mapa `secondDivisions` de `region-styles.ts` se completa con las ligas elegidas (hoy tiene `CBLOL Academy`, que ya no existe, y le falta el Circuito Desafiante).

### 4.2 Atributos de segunda frente a las ligas top

Se reutiliza la fórmula del plan 11: percentil por rol dentro de su liga, banda 55–88 y **puntos de liga**. Los de segunda son negativos y quedan por debajo de su liga top. Valores de partida, a calibrar con D6 y D7:

| Liga | Puntos | Prior de sembrado |
| --- | --- | --- |
| LCK CL | −4 | −200 |
| LFL | −6 | −260 |
| Liga Española | −7 | −280 |
| Prime League | −8 | −290 |
| TCL | −9 | −300 |
| NACL | −10 | −320 |
| Circuito Desafiante | −12 | −360 |

- Mismos atributos estimados y marcados que en las ligas top (plan 11, decisión 3). Trayectoria (#287) solo con sus partidas; un jugador top no gana nada por sus años de academia (D12).
- La banda D6 (de M − 12 a M − 4) deja a un titular típico de LCK CL hacia 74, como uno de LCS, y por encima de los regens, que nacen hacia M − 18 (plan 16).
- **Estadísticas del año anterior** ([plan 42](42-estadisticas-pro.md)): las reales de su liga, con su nombre al lado. Los percentiles del comparador se calculan solo dentro de la misma liga. Cambia la línea «Sin datos: … segundas divisiones» del plan 42.

### 4.3 ¿Se juegan las segundas divisiones? ([P2](#9-preguntas-para-el-usuario))

| Opción | Qué da | Coste |
| --- | --- | --- |
| **A. No hasta el plan 24 (recomendada)** | Equipos y jugadores reales que se ojean, se fichan y evolucionan; estadísticas del año anterior | Sin partidas: nada en el fichero ni en la CPU |
| B. Resultados rápidos | Clasificación y campeón por series, sin games, desde la fuerza de cada equipo, en `core/competition` y con un ámbito RNG nuevo | Unas 900 series al año, menos de 1 MB; formatos de 7 ligas más que mantener |
| C. Partidas completas | Todo, como las ligas top | Unas 2.000 partidas más al año: unos +45 MB (pasa de 64) y unos +30 s de CPU (pasa de 60). Además cambia lo que lee la simulación: espera al cierre de la 3.5 |

Con A, la forma de un jugador de segunda no cambia en la temporada y los minutos del crecimiento salen de su papel (titular o suplente), no de partidas jugadas (C6).

### 4.4 Academias ([P3](#9-preguntas-para-el-usuario))

- **Filial del club:** la misma caja y el mismo manager. El usuario con un club que tiene academia la gestiona; un club de la IA, su manager.
- **Subir y bajar** solo dentro de una ventana de su liga (plan 17), sin coste y con el mismo contrato (C5). No es un traspaso ni una cesión.
- **Sueldos:** los de la academia cuentan en el tope de sueldos de la directiva, no en el tope de la liga top. Topes y mínimos de la liga de segunda: los de su liga top × 0,25 mientras no haya datos (marcados como estimados en el plan 30).
- **Para qué sirve:** que un joven sea titular (crece más, C6), tener recambios baratos y guardar a quien no cabe en la plantilla top sin perderlo.

### 4.5 Leyendas: selección y versión actual

- **Lista curada** en `legends.ts` (unos 20, 3–4 por región; [P4](#9-preguntas-para-el-usuario)), que el pipeline comprueba con las reglas de L1 y L2. Nunca una persona en activo ni en el staff.
- **Prime:** el año de más nivel con 30 o más partidas en liga top (L3), con sus atributos calculados como entonces (L4). Una consulta agregada por liga y año; unas 20 consultas, a 6 por minuto.
- **Versión actual ([P5](#9-preguntas-para-el-usuario)):** el núcleo envejece el prime año a año con las curvas del plan 16 al crear la carrera (C2). Así Lectura y Veteranía quedan como en su mejor año o suben, y Mecánicas y Línea bajan con la edad. Los años retirado suman la bajada de agente libre del plan 16 (Comunicación, Trabajo en equipo, Liderazgo y Control de objetivos). Diferencia con la IDEA: Constancia está en Veteranía desde el plan 16 (11-12), así que no baja con la edad.
- Popularidad (plan 16) desde su palmarés real, ya en `history.json` o en la consulta de L4. Conocimiento inicial: 45, porque su carrera es pública pero no cuánto ha perdido (valor a calibrar con el plan 19).

### 4.6 Leyendas: coste y mercado ([P6](#9-preguntas-para-el-usuario))

- Agentes libres normales (C4): sueldo desde su valor de mercado (plan 30 §8), que ya cuenta títulos y edad. Sin precio de traspaso.
- Su listón del plan 17 cuenta los años sin equipo desde el inicio de la carrera, no desde su retirada real.
- Si nadie la ficha, las reglas de retirada del plan 16 se aplican al cierre igual que a cualquier agente libre.

### 4.7 Agentes libres reales ([P7](#9-preguntas-para-el-usuario))

Petición del usuario (17-12): los jugadores reales sin equipo (exprofesionales, exacademia, ex-ERL) están en el mundo desde el primer día como **agentes libres**. Los regens siguen siendo inventados: son chavales de 16 a 19 años, y el talento futuro del SoloQ aún no existe.

- **Quién (R1, R2, R8):** sin equipo ni retirada en Leaguepedia, fuera de toda plantilla del snapshot, con partidas recientes en ligas que traemos, fecha de nacimiento y un tope por región. Recomendación de P7: 20 o más partidas desde 2022, última en 2024 o después, 29 años o menos, y como mucho 60 por región. Con la tabla de §3 eso da **unos 320** (60 en EMEA, Asia-Pacífico, Corea y China; 47 en Brasil; 31 en Norteamérica), menos los que R2 saque.
- **Atributos (R3, R4):** los de su último año con muestra, con las recetas de siempre y los puntos de su liga. Una liga que no es del juego usa los de su escalón: segunda de su región − 2 (LJL, VCS, PCS, academias) o − 4 si es de tercer nivel. Después, la misma función que las leyendas: curvas del plan 16 desde aquel año hasta hoy y la bajada de agente libre por los años sin jugar. Pool y maestría como en L5. Sin potencial oculto: son pros, no regens.
- **Lo que saben de él (R5):** conocimiento según su última liga, así que su rango de atributos es ancho.
- **Mercado y retirada (R6):** agentes libres normales. Su listón y su probabilidad de retirarse cuentan los años sin equipo desde su último año real.
- **Con los regens (plan 16):** cuentan como activos en la fórmula de la hornada, así que el primer cierre trae menos regens. La regla D4 no cambia.
- **Cómo se ven:** como cualquier jugador real: foto si la hay, bandera, trayectoria real y su último equipo, «Agente libre desde 2025». Los iconos de estado (agente libre, suplente por rol, coach y streamer, como en Leaguepedia) van en un issue aparte del coordinador.
- **Determinismo (R7):** la lista y su orden los fija el pipeline; la carrera solo envejece con el pico propio (`agePeak`, ámbito ya registrado). Sin ámbito RNG nuevo.

### 4.8 Paridad con la IA

| Decisión del usuario | Cómo la toma la IA |
| --- | --- |
| Subir o bajar entre club y academia | La misma función, con desglose (C7). Sube si el de la academia supera al titular o cubre un hueco; baja a quien no juega y es joven |
| Fichar en segunda o fichar una leyenda | El mercado del plan 17 con el perfil del manager (plan 52); los de segunda y las leyendas son candidatos como cualquiera (C9) |
| Gestionar un club de segunda | Solo la IA hasta el plan 24 (C8) |
| Fichar agentes libres reales | Como a cualquier agente libre, con el mercado del plan 17 (P7, W5) y el perfil del manager (plan 52) |

### 4.9 Hechos, estado, versión y migración

| Hecho | Campos |
| --- | --- |
| `academy.moved` | `club`, `player`, `to` (`club` o `academy`), `day` |
| `legends.returned` | `season`, `legends`: [{`player`, `primeYear`, `groups` en centésimas}] |

- **Estado:** jugadores y equipos de segunda y leyendas van en el estado de la carrera como los del contenido, porque evolucionan.
- **Contenido:** sube `content_version`. La copia del contenido de las carreras guardadas recibe listas vacías por migración, con su `schema-vN.sql` congelado (#934); se coordina con cualquier PR de esquema abierto en ese momento.
- **`SIM_VERSION`:** sube solo en los pasos con los que una misma carrera da otros hechos (la IA que sube y baja, las leyendas en el mercado). Siguen la regla del 15-12.

### 4.10 Tamaño y coste

| Medida | Estimación | Límite |
| --- | --- | --- |
| Jugadores nuevos | Unos 420 de segunda, unas 20 leyendas y unos 320 agentes libres reales (hoy 385) | — |
| Estado de la carrera | Unos 760 jugadores más que evolucionan; es lo que más pesa al guardar | 50 ms de p95 al guardar (B2) |
| Contenido empaquetado nuevo | Unos 1,3 KB por jugador como hoy: unos 1,0 MB (0,4 MB de agentes libres reales) | 2 MB (B1) |
| Snapshots de partidas de segunda en el repo | Unos 5 MB, nunca en la app | Solo los importa el pipeline (D13) |
| Fichero de un año | Con A, solo el estado más grande y `players.developed` | 64 MB (B2) |
| CPU de un año IA | Mercado con unos 65 clubes más: menos de 0,5 s | +3 % (B3) |
| Workflow semanal | Unas 7 ligas más que consultar; las leyendas, a mano | Si pasa de 30 min, se separa como `data:items` |

## 5. Troceado previsto (se crea tras las respuestas)

| Paso | Issue previsto | Tests | Depende de |
| --- | --- | --- | --- |
| 1 | `data`: descubrir y guardar las segundas divisiones | D1–D4, D11, D13 | — |
| 2 | `data`: atributos, puntos de liga, sembrado, staff y academias | D5–D10, D12, B1 | 1 |
| 3 | `data`: leyendas y su prime | L1–L6 | — |
| 3b | `data`: agentes libres reales | R1–R3, R8 | 1 |
| 4 | `core`: contenido de la carrera con segundas, leyendas y agentes libres reales, y migración | C1, C10, C11 | 2, 3, 3b |
| 5 | `core`: versión actual de las leyendas y de los agentes libres reales | C2–C4, R4–R7 | 4, curvas del plan 16 (#1431) |
| 6 | `core`: academias y su IA | C5–C7 | 4, ventanas del plan 17 |
| 7 | `core`: clubes de segunda y leyendas en el mercado de la IA | C8, C9 | 4, plan 52 |
| 8 | `ui`: Base de datos, Mercado, fichas, Plantilla e Inicio | U1–U7 | 4–7 |
| 9 | `bench`: tamaño y CPU, guía del jugador | B2–B4 | 5–7 |

Los pasos 1–4 no cambian hechos de ninguna carrera y pueden ir ya. Los pasos 6 y 7 cambian hechos: siguen la regla del 15-12.

## 6. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Los puntos de liga dejan a la segunda demasiado alta o baja | D6 y el informe de jugadores puente (D7); valores en un solo fichero |
| Un cambio del pipeline toca sin querer a los equipos top y cambia la partida | Guarda de bytes D12 y de imports D13 |
| Leaguepedia cambia el nombre de una liga (SuperLiga a Liga Española) | Lista en `scope.ts` con su nombre por año; D2 avisa si una liga desaparece |
| Una leyenda poco creíble (atributos de hace ocho años) | Lista curada que se revisa en el PR del paso 3, con el prime y la versión actual en el resumen |
| El estado de la carrera crece y guardar va más lento | B2 con el límite de 50 ms de p95 |
| Un agente libre real con datos viejos parece mejor de lo que sería hoy | Edad y años sin jugar bajan sus atributos (R4); su rango es ancho (R5) |
| El campo `Team` de Leaguepedia no está al día | Mandan las plantillas del snapshot (R2) y se exigen partidas recientes (R1) |
| Datos personales de exjugadores | Solo nick, fecha de nacimiento y nacionalidad, como los pros de hoy; huella para los desambiguadores |

## 7. Qué cambia en otros planes

| Plan | Cambio |
| --- | --- |
| [11](11-datos-reales.md) | «Queda fuera: ligas menores» pasa a enlazar este plan |
| [14](14-carrera.md) | O8 y O15: ofertas de clubes de segunda solo cuando su liga se juegue (plan 24) |
| [16](16-regens-y-retiradas.md) | Riesgo «sin segundas divisiones»: los regens pueden ir a la academia; las leyendas usan las curvas (C2). Los agentes libres reales cuentan como activos en la fórmula de la hornada (D4), así que el primer cierre trae menos regens; la regla no cambia |
| [19](19-scouting.md) | Conocimiento inicial de un agente libre real: el de la última liga en la que jugó, 15 si no es del juego (R5) |
| [17](17-decisiones-de-jugadores.md) | Fila «Cesión»: subir y bajar a la academia no es cesión (§4.4) |
| [42](42-estadisticas-pro.md) | Los de segunda muestran sus estadísticas reales del año anterior (§4.2) |
| [52](52-ia-de-los-clubes.md) | Inventario: fila nueva «Subir y bajar entre club y academia» (§4.8) |

## 8. Fuentes

- Recuentos de §3: consulta a Cargo de Leaguepedia del 17-12-2026 (`Tournaments`, `ScoreboardPlayers` y `Teams`, agrupados por liga).
- Fórmulas y reglas que se reutilizan: [plan 11](11-datos-reales.md#diseño), [pipeline](../../tools/data-pipeline/README.md#jugadores-y-equipos), [plan 16](16-curvas-de-edad.md#4-grupos-y-curvas).

## 9. Preguntas para el usuario

| # | Pregunta | Opciones | Recomendación |
| --- | --- | --- | --- |
| P1 | ¿Qué segundas divisiones entran? China no tiene en 2026 (la LDL acabó en 2025) | **a)** LCK CL, NACL, Circuito Desafiante y las cuatro europeas oficiales (LFL, Liga Española, Prime League y TCL). **b)** Lo anterior más las de LCP (VCS, LJL y PCS) y Latinoamérica (LRN y LRS). **c)** Solo LCK CL, NACL y Circuito Desafiante | **a)**: es la lista de la IDEA con los datos que hay; b) añade 5 ligas sin liga top propia en el juego y unos 300 jugadores más |
| P2 | ¿Se juegan en la Fase 6? (§4.3) | **a)** No: existen, se ojean, se fichan y evolucionan; se juegan con los ascensos (plan 24). **b)** Resultados rápidos por serie, sin games. **c)** Partidas completas | **a)**: no toca la partida ni los presupuestos; b) se puede añadir después sin rehacer nada |
| P3 | ¿Qué es una academia en la carrera? (§4.4) | **a)** Filial: misma caja y manager; subir y bajar en ventana, sin coste y con el mismo contrato. **b)** Club aparte con su IA; el club top solo puede igualar las ofertas por sus jugadores. **c)** Sin academias en la Fase 6: todos los de segunda, clubes independientes | **a)**: es como funcionan en LCK y da un uso claro a los jóvenes |
| P4 | ¿Cuántas leyendas y cómo se eligen? (§4.5) | **a)** Lista curada de unas 20 (3–4 por región) que el pipeline comprueba con reglas. **b)** Automática: todo retirado de 34 años o menos con popularidad «Estrella» o más. **c)** Solo unas 8 muy conocidas | **a)**: evita elecciones raras y deja revisar la lista en el PR |
| P5 | ¿Cómo se calcula su versión actual? (§4.5) | **a)** Su prime envejecido año a año con las curvas del plan 16, más la bajada de agente libre por los años retirado. **b)** El prime con una bajada fija por año retirado en Mecánicas y Línea. **c)** Al pie de la IDEA: experiencia, temple y lectura del prime; mecánicas y constancia de la media de su rol a su edad | **a)**: reutiliza reglas aprobadas y se explica igual que la evolución; la constancia no baja, como decide el plan 16 |
| P6 | ¿Cuánto cuestan y qué pasa si nadie las ficha? (§4.6) | **a)** Agentes libres normales: sueldo por valor de mercado; su listón cuenta desde el inicio de la carrera; si nadie las ficha, retirada del plan 16 al cierre. **b)** Solo firman contratos de un año y se retiran al acabar. **c)** Piden además una prima de fichaje | **a)**: sin reglas especiales; la IA y el usuario compiten por ellas igual |
| P7 | ¿Qué agentes libres reales entran? (§3, §4.7) | **a)** 20 o más partidas desde 2022 en ligas que traemos, última en 2024 o después, 29 años o menos y como mucho 60 por región: unos 320. **b)** Sin tope por región y hasta 3 años sin jugar (última en 2023 o después): unos 520. **c)** Solo quien jugó en 2025 o 2026, con 30 o más partidas y sin tope: unos 400 | **a)**: da donde elegir en cada región sin llenar el mundo de jugadores que nadie fichará, y cabe de sobra en B1 y B2 |
