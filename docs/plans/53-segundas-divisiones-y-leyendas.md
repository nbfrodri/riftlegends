# Plan 53: segundas divisiones, academias, leyendas y agentes libres reales

- **Estado:** aprobado por el usuario (17-12-2026), con las [decisiones de §9](#9-decisiones-del-usuario-17-12-2026); troceado en [§5](#5-troceado). Hechos #1796–#1800; siguen #1801–#1806. Petición del usuario del 17-12: empezar ya este punto de la Fase 6 y que los jugadores reales sin equipo estén en el mundo desde el primer día (§4.7).
- **Fase:** 6. **No toca la partida:** ni `core/match`, ni goldens de partida, ni bandas, ni el contenido que lee la simulación de los equipos top. Ningún paso sube `SIM_VERSION` ni va por la cadena `sim:` ([cuándo sube](05-rng-determinismo.md#cuándo-sube-sim_version); corregido el 26-12).
- **Depende de:** pipeline del [plan 11](11-datos-reales.md), [curvas de edad](16-curvas-de-edad.md) (#1430–#1435), [regens y retiradas](16-regens-y-retiradas.md) (#1686–#1696), [decisiones de los jugadores](17-decisiones-de-jugadores.md) (agentes libres y ventanas), [scouting](19-scouting.md) (conocimiento y SoloQ), [finanzas](30-finanzas.md) (reglas de liga y valor de mercado), [roles](50-roles-del-jugador.md) y [clubes de la IA](52-ia-de-los-clubes.md).
- **Ya decidido y no se reabre:** segundas divisiones reales desde Leaguepedia, con atributos por liga, que son también la liga de las academias; leyendas como agentes libres al empezar la carrera, que la IA también ficha, con su prime mezclado con su edad actual ([IDEA §8](../../IDEA.md#8-novedades-respecto-a-draftsim), 23-11). Conocimiento inicial de un jugador de segunda: 30 ([plan 19](19-scouting.md#conocimiento)). Una segunda división hereda el estilo de su región (#996). La referencia «Su región» de la ficha ya incluye la segunda división (#865). Ascensos y descensos en la Fase 10, con franquicias por defecto (#1517).

## 1. Objetivo y alcance

El mundo de la carrera crece por debajo de las ligas top: los jugadores reales de las segundas divisiones existen, se pueden ojear y fichar, y los clubes top tienen su **academia**. Al empezar la carrera vuelven unas cuantas **leyendas** como agentes libres, con su mejor versión envejecida hasta su edad de hoy. Y los jugadores reales que hoy no tienen equipo (exprofesionales, exacademia, ex-ERL) están en el mundo desde el primer día como agentes libres. Los regens siguen siendo inventados: son chavales de 16 a 19 años que aún no existen.

| Entra | Queda fuera |
| --- | --- |
| Equipos, jugadores y staff de las 12 segundas divisiones de 2026 en el contenido real | Jugar las segundas divisiones y los ascensos (plan 24, Fase 10, #1517) |
| Atributos de segunda en la misma escala que las ligas top | Elegir un equipo de segunda al crear la carrera u ofertas de sus clubes al manager (plan 14, O8): llegan cuando su liga se juegue |
| Academias: vínculo con su club, subir y bajar jugadores | Equipos de segunda en Draft rápido y Torneo (con el plan 24) |
| Leyendas: selección, prime, edad actual, mercado y retirada | Ligas sin datos oficiales en 2026 (§3) como ligas del juego; sus jugadores sí pueden ser agentes libres reales |
| Agentes libres reales sin equipo, en el mundo desde el primer día | Regens reales: siguen inventados (plan 16), porque el talento futuro del SoloQ aún no existe |
| Exjugadores del staff que vuelven a jugar ([DU10](#9-decisiones-del-usuario-17-12-2026)) | Jugadores que pasan al staff: ya en el plan 16 |
| Paridad con la IA, tamaño y CPU | Noticias de una leyenda que vuelve (plan 22): aquí, solo el hecho |

## Cómo se le explica al jugador

Por debajo de cada liga top hay una segunda división con jugadores reales: LCK CL en Corea, NACL y la Liga Regional Norte en Norteamérica, el Circuito Desafiante y la Liga Regional Sur en Brasil, VCS, LJL y PCS en el Pacífico y las ligas regionales de Europa. China no tiene: la LDL acabó en 2025. Muchos de sus equipos son la **academia** de un club top: si tu club tiene una, es tuya, y puedes subir o bajar jugadores en las ventanas de fichajes para que los jóvenes jueguen. De los jugadores de segunda sabes poco al principio (su rango es ancho), pero tienen sus estadísticas reales del año anterior. Al empezar la carrera, algunas **leyendas** retiradas vuelven como agentes libres: conservan la lectura y la experiencia de su mejor año, pero sus manos han envejecido; cualquiera, también la IA, puede ficharlas. En el SoloQ de cada región hay también jugadores reales sin equipo, que se pueden fichar desde el primer día.

| Dónde | Qué ve |
| --- | --- |
| Base de datos y Mercado | Las segundas divisiones en el filtro «Liga», con su logo; filtro «Leyendas»; columna «Liga» |
| Ficha de jugador | Su liga («LCK CL»), «Academia de T1» si es el caso, estadísticas reales del año anterior y su rango según lo que sabes |
| Ficha de club | «Academia: T1 Esports Academy» con enlace; en la academia, «Filial de T1» |
| Plantilla | Sección «Academia» con sus jugadores y los botones «Subir al primer equipo» y «Bajar a la academia»; fuera de ventana, desactivados con el motivo en el tooltip |
| Ficha de una leyenda | Etiqueta «Leyenda que vuelve»; tooltip «Mejor año: 2018 con su club; ahora 29 años»; por grupo de atributos, icono y frase: «Lectura: como en su mejor año», «Mecánicas: perdió 6 por la edad» |
| Inicio, al crear la carrera | Tarjeta «Vuelven las leyendas» con cada una, su rol y su bandera; después, quién ficha a cada una |
| Ficha de staff de un exjugador | «Puede volver a jugar: Mid», con su rango estimado en el tooltip, y el botón «Ofrecer contrato de jugador»; en el Mercado, filtro «Exjugadores en el staff» |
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
| D4 | **Prioridad de la liga top:** un jugador que jugó en su liga top y en segunda la misma temporada sigue en su equipo top, igual que hoy. Un equipo invitado (KCB en la LEC) no cuenta como equipo top | Suplente de LCK que acabó el año en LCK CL: sigue en LCK |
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
| L1 | **Puntuación** de cada exjugador con la regla de §4.5 (títulos, finales, internacionales y años en liga top); entra quien llega al umbral y cumple la elegibilidad | Empate en el umbral: entran los dos |
| L2 | **Elegibilidad:** sin partidas oficiales en la temporada del snapshot ni en la anterior; fuera de toda plantilla y del staff del contenido; sin equipo en Leaguepedia salvo como streamer o caster; fecha de nacimiento conocida; 36 años o menos al empezar la carrera | Exjugador que hoy es coach, mánager o dueño de un club: fuera |
| L2a | **Excepciones:** `legend-exceptions.ts` añade o quita a alguien con un motivo escrito; añadir no se salta la elegibilidad | Excepción que ya no es elegible (vuelve a jugar): el comando lo avisa y no la incluye |
| L3 | **Prime:** el año con más nivel entre los que tienen 30 o más partidas en liga top; empate, el más reciente | Un solo año válido: ese |
| L4 | Atributos del prime con las recetas de J1 y los percentiles de **esa liga y ese año**, desde una consulta agregada por liga y año (solo sumas por jugador) | Liga con otro nombre entonces: EU LCS se lee como LEC, NA LCS como LCS, LMS y PCS como LCP |
| L5 | Pool y maestría: sus campeones más jugados en el prime y su último año; maestría −5 por año retirado, mínimo 40; todo marcado como estimado | Campeón que ya no está en el contenido: fuera del pool |
| L6 | `legends.json` lleva procedencia y atribución como el resto | Sin procedencia: la validación lo rechaza |
| L7 | La lista de control de §4.5 (24 nombres) da para cada uno «entra», «excepción» o el motivo de la regla que lo deja fuera | Un nombre de la lista que la regla deja fuera sin motivo de elegibilidad: el test falla |

### Agentes libres reales (`tools/data-pipeline` y `packages/core/players`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | `data:free-agents`, a mano como `data:legends`, publica `free-agents.json` con los jugadores vivos sin equipo en Leaguepedia que cumplen las reglas de [DU7](#9-decisiones-del-usuario-17-12-2026): 20 o más partidas en ligas que traemos, última partida oficial desde 2016, fecha de nacimiento y nivel estimado de hoy al menos la mediana de la segunda división de su región. `IsRetired` no los saca ni se publica: el fichero solo dice su último año | Fecha de nacimiento desconocida: fuera (sin edad no hay curva) |
| R2 | Mandan las plantillas y el staff del snapshot: nadie que esté en una plantilla top o de segunda, en el staff o entre las leyendas | Campo `Team` vacío en Leaguepedia pero jugador en una plantilla de 2026: fuera |
| R3 | Cada uno lleva región (la de su última liga), rol, nacionalidad, fecha de nacimiento, último equipo y año, y los atributos de su último año con 20 o más partidas en una liga, con las recetas de J1 en esa liga y ese año | Año sin daño (antes de 2021) o sin visión (antes de 2019): esos atributos, estimados y marcados; liga antigua con otro nombre: la de hoy (§4.7) |
| R4 | Al crear la carrera se envejecen desde su último año con la misma función que las leyendas (C2), con la bajada de agente libre por los años sin jugar (contados desde el año valorado, sin que nada suba), y entran como agentes libres en el SoloQ de su región con `freeSince` en su último año real | Último año = temporada del snapshot: sin envejecer |
| R5 | Conocimiento inicial (plan 19): el de la liga donde jugó por última vez (top 60, segunda 30); si no es una liga del juego, 15 | — |
| R6 | Retirada y listón como cualquier agente libre (plan 16 y plan 17), contando los años sin equipo desde su último año real | Agente libre de 29 con dos años sin equipo: puede retirarse en el primer cierre |
| R7 | Misma semilla, mismos jugadores con los mismos atributos; los regens del plan 16 nunca toman su nick (N2 amplía su lista) | Otra semilla: otros picos propios, mismos jugadores |
| R8 | Orden fijo en el fichero: por región, nivel estimado, edad y id | Dos ejecuciones con la misma caché: mismos bytes |

### Staff que vuelve a jugar ([DU10](#9-decisiones-del-usuario-17-12-2026))

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| S1 | El pipeline publica el perfil de jugador de cada miembro del staff que cumple la regla de R1 (20 o más partidas, última desde 2016, nacimiento y nivel de hoy ≥ mediana de segunda de su región), con el mismo id de persona que su ficha de staff | Mismo nick que otro jugador: se empareja por la página de Leaguepedia, nunca por el nick |
| S2 | Una oferta de contrato de jugador a alguien del staff sigue el plan 17 (utilidad, listón y negociación); si es de otro club, se paga su buyout de staff (plan 30) | Club que no tiene presupuesto para el buyout: `budget` |
| S3 | Si acepta, deja su puesto de staff vacío y su aporte sale del desglose del equipo desde ese día; pasa a ser jugador con su versión actual (C2) | Head coach que vuelve a jugar: el equipo queda sin head coach hasta que contrate o ascienda a alguien (plan 29) |
| S4 | **Paridad:** la IA lo hace con la misma función, cuando necesita un jugador de ese rol y es su mejor opción con su presupuesto | Club de la IA sin ese hueco: no lo hace |
| S5 | Solo dentro de una ventana de fichajes (W2 del plan 17) | Fuera de ventana: `window-closed` |
| S6 | Al retirarse otra vez, las reglas del plan 16 pueden devolverlo al staff | — |

### Núcleo y carrera (`packages/core`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | El contenido de la carrera incluye segundas divisiones y leyendas; Draft rápido y Torneo, no | Contenido ficticio: sin segundas ni leyendas |
| C2 | **Edad de una leyenda:** al crear la carrera, su prime se envejece año a año con la función de las curvas del plan 16 (con su pico propio por semilla) y con la bajada de agente libre (L3 del plan 16) por los años retirado, en los que nada sube; nada nuevo que calibrar | Prime el año pasado: un solo paso; misma semilla, mismos atributos |
| C3 | El desglose por grupo se guarda en el estado y se ve en la ficha (U5) | Grupo sin cambio: «como en su mejor año» |
| C4 | Una leyenda es agente libre desde el inicio de la carrera (`freeSince`), está en el SoloQ de su región y su listón del plan 17 no baja por los años retirado | Nadie la ficha: al cierre se aplica la retirada del plan 16 contando desde el inicio de la carrera |
| C5 | **Subir y bajar** entre club y academia: solo dentro de una ventana de su liga, sin coste, con el mismo contrato; respeta mínimos y máximos de las dos plantillas (M2 del plan 17) y el bloqueo de un internacional (W3) | Bajar al último ADC: `roster-minimum` |
| C5b | **Renovar y vender desde la academia** ([DU11](#9-decisiones-del-usuario-17-12-2026)): las mismas funciones, reglas y topes que con un jugador del primer equipo, sin subirlo antes. El vendido sale de la academia; el renovado sigue en ella | Renovar sin sitio en el tope de la directiva: `over-budget`; vender a quien deja a la academia bajo su mínimo: `roster-minimum` |
| C6 | Un regen o un joven titular en la academia cuenta como **titular** en los minutos del crecimiento (plan 16, ×1,25) | Suplente del primer equipo: ×1,0 |
| C7 | **Paridad:** cada club de la IA con academia sube, baja, renueva y vende con la misma función que el usuario y su desglose (plan 52) | Club sin academia: no hace nada |
| C8 | Los clubes de segunda sin vínculo fichan, venden y renuevan como cualquier club de la IA, con las reglas de su liga (plan 30); sin despidos mientras su liga no se juegue | Su liga sin reglas propias: las de su liga top con los topes de §4.4 |
| C9 | La IA ficha leyendas como a cualquier agente libre (W5, P7 del plan 17) | Dos clubes la quieren: elige ella, con su desglose |
| C10 | El golden de la temporada real (3 primeros días) solo cambia su cabecera `content_version` (excepción de #656) | — |
| C11 | Las carreras guardadas siguen igual: la migración de la copia del contenido les da segundas divisiones y leyendas vacías | Carrera de cada esquema congelado: abre, juega y reabre |

### Tamaño y CPU (grupo lento y `bench.yml`)

| # | Comportamiento | Límite |
| --- | --- | --- |
| B1 | Contenido nuevo empaquetado (jugadores, equipos, staff, estadísticas, leyendas y agentes libres reales) | 3,5 MB sin comprimir (estimado: unos 3,2 MB, §4.11) |
| B2 | `season-size.bench` con segundas divisiones y leyendas | 64 MB por año (hoy 30,9 MB) y 50 ms de p95 al guardar, con la regla de #1416 |
| B3 | Año IA en `bench.yml` | 60 s de CPU (hoy 36 s); objetivo del plan, +3 % como mucho |
| B4 | Evolución anual con unos 1.765 jugadores | Una pasada por jugador y atributo, por conteo (E15 del plan 16) |

### Interfaz (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | Filtro «Liga» de Base de datos y Mercado con las segundas divisiones, cada una con su logo de `getLeagues` | Liga sin logo: el trofeo genérico (#1008) |
| U2 | Ficha de club con su academia o su club, con enlace | Club sin academia: nada |
| U3 | Plantilla: sección «Academia» con los botones de subir y bajar, y «Renovar» y «Poner en venta» como en la vista Contratos; los que no se pueden usar, desactivados con el motivo | Club sin academia: la sección no sale |
| U4 | Filtro «Leyendas» en el Mercado y la Base de datos de la carrera | Leyenda ya fichada: sigue en el filtro con su club |
| U5 | Ficha de leyenda: etiqueta, tooltip del prime y frase por grupo con icono | Lector de pantalla: lee la frase entera |
| U6 | Inicio: tarjeta «Vuelven las leyendas» al crear la carrera | Contenido ficticio: no sale |
| U7 | Textos en los catálogos ES y EN; capturas de U1–U6 | — |

## 3. Datos: lo que hay en Leaguepedia para 2026

Consultado el 17-12-2026 en Cargo (`Tournaments` y `ScoreboardPlayers`, solo recuentos). Equipos y jugadores cuentan todos los torneos de la liga, clasificatorios incluidos; la regla J4a deja menos. Entran las 12 ligas de la tabla salvo la LDL, que no existe en 2026 ([DU1](#9-decisiones-del-usuario-17-12-2026)).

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
- **Medianas de nivel de los titulares top hoy:** LCK 82, LPL 80, LEC 77, LCP 74, LCS 74 y CBLOL 69. La mediana de segunda de cada región se toma como M − 8: Corea 74, China 72, EMEA 69, LCP 66, Norteamérica 66 y Brasil 61.
- **Atribución:** Leaguepedia, CC BY-SA 3.0, como el resto del snapshot; Créditos no cambia. Logos de liga desde `getLeagues`, como hoy.

### 3.1 Qué estadísticas hay cada año

Partidas de las ligas `Primary` con cada campo relleno (`ScoreboardPlayers`). Las recetas de J1 necesitan bajas, muertes, asistencias, CS, oro, daño y visión.

| Año | Partidas por jugador | CS | Oro | Daño a campeones | Visión |
| --- | --- | --- | --- | --- | --- |
| 2013 | 12.030 | 96 % | 39 % | 0 | 0 |
| 2015 | 32.470 | 100 % | 59 % | 0 | 0 |
| 2016–2018 | 120.200 | 100 % | 92–100 % | 0 | 0–4 % |
| 2019 | 37.680 | 100 % | 100 % | 0 | 81 % |
| 2020 | 35.990 | 100 % | 99 % | 24 % | 82 % |
| 2021 | 37.330 | 100 % | 100 % | 100 % | 89 % |
| 2022–2026 | 157.200 | 100 % | 100 % | 100 % | 100 % |

Las recetas funcionan con datos antiguos: lo que falta (daño antes de 2021, visión antes de 2019) se estima desde la media de su rol y liga y se marca, como ya se hace con los atributos no medibles. Antes de 2016 falta también el oro.

### 3.2 Agentes libres reales: cuántos hay

Medido el 17-12 con el cliente del pipeline (su caché y su límite de 6 consultas por minuto): jugadores de `Players` sin equipo y con alguna partida oficial, por el año de su **última partida oficial**. «Ligas que traemos»: las 12 segundas divisiones, las seis top y sus nombres antiguos (NA y EU LCS, LMS, OGN, LTA), las antiguas ligas top de regiones menores (GPL, OPL, LCL, CLS, LLN, LLA, TCL y VCS, LJL y PCS de antes de 2025), las antecesoras de segunda (LDL, LSPL, Challengers Korea, NA Academy, NA Challenger Series, CBLOL Academy, Europe Challenger Series, EU Masters) y los internacionales. Edad a 1-1-2026.

| Última partida | Sin equipo | Con `IsRetired` | 20+ en ligas que traemos | … con nacimiento | Edad media hoy | Con nivel estimado | Hoy ≥ mediana de segunda de su región |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2014 o antes | 306 | 306 | 62 | 40 | 34 | 32 | 16 |
| 2015 | 293 | 287 | 72 | 43 | 31 | 31 | 24 |
| 2016 | 290 | 288 | 98 | 59 | 31 | 51 | 36 |
| 2017 | 283 | 283 | 114 | 77 | 30 | 70 | 39 |
| 2018 | 333 | 327 | 127 | 70 | 29 | 65 | 48 |
| 2019 | 476 | 441 | 121 | 76 | 28 | 70 | 46 |
| 2020 | 497 | 448 | 164 | 108 | 28 | 97 | 58 |
| 2021 | 633 | 540 | 151 | 97 | 27 | 88 | 59 |
| 2022 | 640 | 527 | 174 | 117 | 26 | 100 | 78 |
| 2023 | 496 | 328 | 190 | 135 | 26 | 120 | 77 |
| 2024 | 475 | 207 | 220 | 164 | 25 | 145 | 114 |
| 2025 | 515 | 48 | 240 | 179 | 25 | 162 | 120 |
| 2026 | 568 | 45 | 386 | 349 | 23 | 326 | 237 |
| **Total** | **5.805** | **4.075** | **2.119** | **1.514** | — | **1.357** | **952** |

- **Nivel estimado:** aproximación para dimensionar, no el valor del juego. Percentil de KDA y oro por partida en su liga, año y rol, más los puntos de liga, ajustado a los niveles del contenido de 2026 (278 titulares top: nivel ≈ 30,3 + 0,63 × aproximación, error típico 4,8). Después se envejece hasta 2026 con la tabla del plan 16 (pesos iguales, ética media) y la bajada de agente libre por los años sin jugar. El valor real sale de las recetas en el paso 3b.
- **Fichables:** todos los que tienen nivel estimado superan al titular más flojo de una liga top (54). La columna de la derecha es el filtro útil: los que hoy jugarían al menos como un titular medio de segunda.
- **2026:** casi todos tienen plantilla en una segunda división del contenido (el campo `Team` de Leaguepedia no está al día) y R2 los saca; no cuentan en las opciones.
- **`IsRetired`:** lo llevan 4.075 de 5.805, también muchos que jugaron en 2023 o 2024. Que vuelvan es parte del juego, así que no se filtra por él. Quitarlos dejaría unos 200 con 2016.
- **Por opción** (última partida desde ese año hasta 2025, 20+ partidas, nacimiento y nivel de hoy ≥ mediana de segunda; unos 1,55 KB por jugador sin estadísticas del año anterior):

| Desde | Jugadores | Con `IsRetired` | Corea | China | EMEA | LCP | Norteamérica | Brasil | Contenido |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **2016 (elegido)** | **677** | **475** | **100** | **147** | **131** | **135** | **89** | **70** | **1,05 MB** |
| 2019 | 554 | 354 | 77 | 120 | 106 | 114 | 73 | 59 | 0,86 MB |
| 2021 | 450 | 258 | 51 | 94 | 90 | 100 | 62 | 48 | 0,70 MB |
| 2023 | 313 | 140 | 34 | 64 | 54 | 78 | 45 | 33 | 0,49 MB |

  Cinco jugadores sin región conocida no se cuentan por región.

## 4. Diseño

### 4.1 De dónde salen

- `scope.ts` gana una lista `secondDivisions` con id corto, nombre de Leaguepedia, región y liga top. El snapshot de cada una va en su propio fichero, como `lck.json`, y **la app no lo importa**: solo lo leen los comandos del pipeline.
- `data:content` escribe los derivados en ficheros propios (`second-division-players.json`, `second-division-teams.json` y su parte de estadísticas y staff). Así los ficheros que lee la partida no cambian (D12) y la calibración no ve a nadie nuevo (D13).
- El mapa `secondDivisions` de `region-styles.ts` se completa con las 12 ligas (hoy tiene `CBLOL Academy`, que ya no existe, y le faltan el Circuito Desafiante y las nuevas). VCS, LJL y PCS heredan el estilo de LCP; la Liga Regional Norte, el de LCS, y la Sur, el de CBLOL, que es la región en la que Leaguepedia las pone en 2026.

### 4.2 Atributos de segunda frente a las ligas top

Se reutiliza la fórmula del plan 11: percentil por rol dentro de su liga, banda 55–88 y **puntos de liga**. Los valores de partida del plan (de −4 a −12) dejaban todas las medianas por debajo de la banda D6, porque los de segunda no tienen trayectoria (#287). **Decisión del usuario (20-12, #1797):** los puntos salen de los datos en cada `data:content` (`league-points.ts`), no de una tabla:

1. **Jugadores puente** (D7): 10 o más partidas **en el mismo rol** en la segunda y en su liga top el mismo año, valorados sin trayectoria en cada liga. Con **8 o más**, los puntos son el entero con el que la mediana de sus diferencias (segunda menos top) queda más cerca de 0.
2. **Sin bastantes puentes:** el entero con el que la mediana de titulares queda más cerca de M − 8 (M, la de su liga top).
3. **Redondeo y empate:** se busca entre −30 y +20; gana el entero más cercano al objetivo y, empatados, el más bajo.
4. **Mínimo de 8:** en 2026 las diferencias de los 42 puentes se separan 4,3 niveles de la media de su división; con n puentes la mediana se conoce a 1,25 × 4,3 / √n niveles, y pedir 2 como mucho (1,5 puntos) da n ≥ 8.
5. **Comprobación dura:** la mediana de titulares de una segunda nunca pasa de la de su liga top. La banda D6 (M − 12 a M − 4) queda como comprobación de la regla 2 (M − 9 a M − 7); en la regla 1 solo se informa.

Resultado en 2026 (`second-division-points.json`):

| Liga | Puntos | Regla | Puentes | Mediana de titulares (M) | Prior de sembrado |
| --- | --- | --- | --- | --- | --- |
| LCK CL | 0 | Puentes | 9 | 72 (82) | −200 |
| LFL | −4 | Mediana | 5 | 69 (77) | −260 |
| Liga Española | −2 | Mediana | 2 | 69,5 (77) | −280 |
| Prime League | −3 | Mediana | 1 | 69 (77) | −290 |
| TCL | −3 | Mediana | 3 | 68 (77) | −300 |
| NACL | −6 | Mediana | 3 | 65 (73) | −320 |
| Circuito Desafiante | −9 | Puentes | 11 | 60 (69) | −360 |
| VCS | −5 | Mediana | 6 | 66 (74) | −290 |
| PCS | −4 | Mediana | 1 | 66 (74) | −320 |
| LJL | −6 | Mediana | 0 | 66 (74) | −360 |
| Liga Regional Norte | −5 | Mediana | 0 | 64,5 (73) | −360 |
| Liga Regional Sur | −11 | Mediana | 1 | 60 (69) | −360 |

Los puentes de las divisiones con la regla 2 apuntan más abajo (por ejemplo, los 5 de la LFL valoran entre 2 y 7 niveles más en la segunda, y los 3 de la TCL, 12 o 13), pero son pocos y casi todos suplentes de su liga top. China no tiene.

- Mismos atributos estimados y marcados que en las ligas top (plan 11, decisión 3). Trayectoria (#287) solo con sus partidas; un jugador top no gana nada por sus años de academia (D12).
- La banda D6 (de M − 12 a M − 4) deja a un titular típico de LCK CL hacia 74, como uno de LCS, y por encima de los regens, que nacen hacia M − 18 (plan 16).
- **Estadísticas del año anterior** ([plan 42](42-estadisticas-pro.md)): las reales de su liga, con su nombre al lado. Los percentiles del comparador se calculan solo dentro de la misma liga. Cambia la línea «Sin datos: … segundas divisiones» del plan 42.

### 4.3 ¿Se juegan las segundas divisiones? (decidido, [DU2](#9-decisiones-del-usuario-17-12-2026))

| Opción | Qué da | Coste |
| --- | --- | --- |
| **A. No hasta el plan 24 (elegida)** | Equipos y jugadores reales que se ojean, se fichan y evolucionan; estadísticas del año anterior | Sin partidas: nada en el fichero ni en la CPU |
| B. Resultados rápidos | Clasificación y campeón por series, sin games, desde la fuerza de cada equipo, en `core/competition` y con un ámbito RNG nuevo | Unas 1.300 series al año, menos de 1,5 MB; formatos de 11 ligas más que mantener |
| C. Partidas completas | Todo, como las ligas top | Unas 3.000 partidas más al año: más que las ligas top; el fichero y la CPU pasarían de sus límites. Además cambia lo que lee la simulación: espera al cierre de la 3.5 |

Con A, la forma de un jugador de segunda no cambia en la temporada y los minutos del crecimiento salen de su papel (titular o suplente), no de partidas jugadas (C6).

### 4.4 Academias (decidido, [DU3](#9-decisiones-del-usuario-17-12-2026))

- **Filial del club:** la misma caja y el mismo manager. El usuario con un club que tiene academia la gestiona; un club de la IA, su manager.
- **Subir y bajar** solo dentro de una ventana de su liga (plan 17), sin coste y con el mismo contrato (C5). No es un traspaso ni una cesión.
- **Renovar y vender** se hace desde la academia, sin subir antes al jugador ([DU11](#9-decisiones-del-usuario-17-12-2026)). Es el mismo contrato y el mismo mercado (plan 17), así que también se le puede ofertar desde otro club (C5b).
- **Sueldos:** los de la academia cuentan en el tope de sueldos de la directiva, no en el tope de la liga top. Topes y mínimos de la liga de segunda: los de su liga top × 0,25 mientras no haya datos (marcados como estimados en el plan 30).
- **Para qué sirve:** que un joven sea titular (crece más, C6), tener recambios baratos y guardar a quien no cabe en la plantilla top sin perderlo.

### 4.5 Leyendas: selección y versión actual

**Selección automática con una tabla de excepciones** (decisión del usuario del 17-12). La mide el mismo cliente del pipeline sobre `TournamentResults`, `TournamentPlayers`, `ScoreboardPlayers` y `Players`.

| Pieza | Puntos |
| --- | --- |
| Título de Worlds / de MSI o First Stand / de liga top (playoffs o final de temporada) | 10 / 5 / 3 |
| Final perdida | La mitad |
| Cada año con 20 o más partidas en una liga top (también con su nombre antiguo) | 1 |
| Cada internacional jugado (Worlds, MSI, First Stand) | 1 |
| Premios (MVP) | Leaguepedia no los tiene en `TournamentResults`; se buscan en el paso 3 y, si hay tabla, MVP de liga 3 (plan 16) |

En Worlds solo cuenta el evento principal para títulos, finales y participación (decisión del 21-12). Quedan fuera las finales regionales, los clasificatorios y el play-in. Cada internacional suma una sola participación por año.

Es la popularidad del plan 16 sin el término de nivel máximo, que aún no se puede medir para años antiguos.

- **Elegibilidad (L2):** no jugó partidas oficiales en la temporada del snapshot ni en la anterior; no está en una plantilla ni en el staff del contenido; en Leaguepedia, sin equipo o con equipo solo como streamer o caster (no coach, mánager ni dueño); fecha de nacimiento; 36 años o menos.
- **Umbral (decidido, [DU9](#9-decisiones-del-usuario-17-12-2026)): 25 puntos**, con los que entran 21 (con 30 serían 16; con 20, 40). Medido el 21-12, sin las finales regionales.
- **Excepciones (L2a):** `legend-exceptions.ts`, con el motivo. Cargo compara los enlaces sin distinguir mayúsculas, y la selección también: Imp tiene partidas y su título de Worlds 2014 enlazados como «imp», así que entra por la regla y deja de ser excepción. En la misma tabla están las competiciones fuera de la lista cuyos campeones cuentan para el último año (el All-Star de la LPL de 2022, fechado en 2023).
- **Prime (L3, L4):** el año de más nivel con 30 o más partidas en liga top, con las recetas de entonces (§3.1: antes de 2019, visión y daño estimados). Una consulta agregada por liga y año.
- **Versión actual (decidido, [DU8](#9-decisiones-del-usuario-17-12-2026)):** el núcleo envejece el prime año a año con las curvas del plan 16 al crear la carrera (C2). Lectura y Veteranía quedan como en su mejor año o suben mientras compite; Mecánicas y Línea bajan con la edad. Los años retirado suman la bajada de agente libre del plan 16. Diferencia con la IDEA: Constancia está en Veteranía desde el plan 16 (11-12), así que no baja con la edad.
- Conocimiento inicial: 45, porque su carrera es pública pero no cuánto ha perdido (a calibrar con el plan 19).

**Con umbral 25 (21 jugadores, medido el 21-12):**

| Región | Jugadores y puntos |
| --- | --- |
| Corea (10) | Bang 65, Wolf 62, Bengi 47,5, Khan 40, Blank 31,5, GorillA 31,5, PraY 31,5, Imp 26, MaRin 25,5, Ambition 25 |
| Norteamérica (5) | Xmithie 41,5, Bjergsen 41, WildTurtle 35,5, Jensen 32,5, Svenskeren 30 |
| China (3) | Uzi 42, Mlxg 27,5, Lwx 26 |
| LCP (2) | SwordArt 42,5, Hanabi 32,5 |
| EMEA (1) | YellOwStaR 33 |
| Brasil (0) | — |

**Lista de control** (24 nombres que un aficionado esperaría, escrita antes de mirar la regla) frente a la regla con umbral 25:

| Jugador | Puntos | Resultado | Motivo |
| --- | --- | --- | --- |
| Uzi, Bang, Bjergsen, MaRin, Mlxg, Imp | 42, 65, 41, 25,5, 27,5, 26 | Entra | — |
| Smeb | 24,5 | **Excepción** | Justo por debajo del corte de 25 sin las finales regionales (decisión del usuario, 21-12) |
| Ning | 22,5 | **Excepción** | Campeón y MVP de Worlds 2018; pocos años en liga top |
| Froggen | 12 | **Excepción** | Icono de la LEC sin títulos grandes |
| Faker, TheShy, Rookie, Doinb, Rekkles, Jankos, Doublelift, Maple, Levi | — | Fuera | Jugaron partidas oficiales en 2025 o 2026 |
| Deft | — | Fuera | Leaguepedia lo tiene en la plantilla de Nongshim RedForce |
| Mata, Clearlove, Perkz | — | Fuera | Están en el staff del contenido |
| xPeke, brTT | — | Fuera | Dueño de Astralis y mánager de paiN Gaming |

Con las tres excepciones, **24 leyendas**. Ningún nombre de la lista queda fuera sin un motivo de elegibilidad (L7).

### 4.6 Leyendas: coste y mercado (decidido, [DU4](#9-decisiones-del-usuario-17-12-2026))

- Agentes libres normales (C4): sueldo desde su valor de mercado (plan 30 §8), que ya cuenta títulos y edad. Sin precio de traspaso.
- Su listón del plan 17 cuenta los años sin equipo desde el inicio de la carrera, no desde su retirada real.
- Si nadie la ficha, las reglas de retirada del plan 16 se aplican al cierre igual que a cualquier agente libre.

### 4.7 Agentes libres reales (decidido, [DU6 y DU7](#9-decisiones-del-usuario-17-12-2026))

Petición del usuario (17-12): los jugadores reales sin equipo (exprofesionales, exacademia, ex-ERL), también los que ya no juegan, están en el mundo desde el primer día como **agentes libres**. Que vuelvan es parte del juego. Los regens siguen siendo inventados: son chavales de 16 a 19 años, y el talento futuro del SoloQ aún no existe.

- **Quién (R1, R2):** sin equipo en Leaguepedia, fuera de toda plantilla y staff del contenido y de las leyendas, con 20 o más partidas en ligas que traemos, última partida oficial desde el año elegido, fecha de nacimiento y nivel de hoy al menos la mediana de segunda de su región. `IsRetired` no cuenta. Desde 2016: **unos 680** (§3.2); en los años sin daño ni visión, esos atributos se estiman y se marcan.
- **Atributos (R3, R4, [DU8](#9-decisiones-del-usuario-17-12-2026)):** los de su último año con muestra, con las recetas de siempre y los puntos de su liga; lo que no traía ese año (§3.1), estimado y marcado. Una liga antigua usa la de hoy (EU LCS como LEC, LMS como LCP); una antigua liga top de región menor (GPL, OPL, LCL, LLA) usa los puntos de segunda de su región. Después, la misma función que las leyendas: curvas del plan 16 hasta hoy y la bajada de agente libre por los años sin jugar. Pool y maestría como en L5. Sin potencial oculto: son pros, no regens.
- **Lo que saben de él (R5):** conocimiento según su última liga, así que su rango de atributos es ancho.
- **Mercado y retirada (R6):** agentes libres normales. Su listón y su probabilidad de retirarse cuentan los años sin equipo desde su último año real.
- **Con los regens (plan 16):** cuentan como activos en la fórmula de la hornada, así que el primer cierre trae menos regens. La regla D4 no cambia.
- **Cómo se ven:** como cualquier jugador real: foto si la hay, bandera, trayectoria real y su último equipo, «Agente libre desde 2021». Los iconos de estado (agente libre, suplente por rol, coach y streamer, como en Leaguepedia) van en un issue aparte del coordinador.
- **Determinismo (R7, R8):** la lista y su orden los fija el pipeline; la carrera solo envejece con el pico propio (`agePeak`, ámbito ya registrado). Sin ámbito RNG nuevo.

**Hecho en #1799** (`free-agents.json`; la carrera lo copia desde #1800):

- **Salen 778**, 743 hasta 2025: LCK 51, LPL 228, LEC 130, LCP 186, LCS 95 y CBLOL 88. Son más que los 680 estimados: las redirecciones de Leaguepedia suman partidas con enlaces antiguos y se valoran más ligas antiguas.
- **Un año con muestra:** 20 o más partidas en una misma liga de las que valoran a alguien. Los internacionales y EMEA Masters no valoran: mezclan ligas.
- **Rol:** el de más partidas en sus dos últimos años jugados, valorado en su última temporada con muestra en ese rol. Sin ninguna, no hay con qué valorarlo: rol y atributos de su última temporada con muestra (7 casos).
- **Último año:** el de la fecha de su última partida, no el del torneo. Si Leaguepedia solo da la temporada, ese.
- **Nadie mejora sin competir** (corrección técnica del 26-12, por realismo; L3 del [plan 16](16-regens-y-retiradas.md)): el año siguiente al valorado cuenta como jugado; después no sube ningún atributo y las bajadas siguen. Los años sin competir se cuentan desde el año valorado. Es una estimación aceptada: 61 jugadores tienen 20 o más partidas oficiales en un año posterior que no cuenta, y a 49 les cuesta hasta 6 puntos de nivel.
- **Puntos de una liga antigua sin equivalente** (Challengers Korea, NA Academy, GPL, OPL…): la mediana de los puntos de las segundas de su región. La LLA y la antigua Latinoamérica Norte van con Norteamérica; Latinoamérica Sur, con Brasil; Oceanía, con LCP, y la LCL, con EMEA.
- **China**, sin segunda desde 2025: la regla de la mediana (M − 8) sobre la última LDL da los puntos de la LDL y la LSPL, y M − 8 es su corte.
- **Corte de cada región:** la mediana de los titulares de todas sus segundas divisiones juntas.
- **Nivel de hoy:** `currentVersion` (`packages/core/players`), la función de C2 y R4, sin el pico propio, que depende de cada carrera. La carrera la usará con el suyo (#1801).
- **Datos incompletos:** si oro, daño o visión constan en la mitad de sus partidas o más, se usa la media de esas; con menos, se estima y se marca.
- **Una persona con varios enlaces** (#1911) es una sola: cuenta la página a la que llevan. `data:content` quita sin red a quien ya esté en una plantilla o en el staff.

### 4.8 Staff que vuelve a jugar (decidido, [DU10](#9-decisiones-del-usuario-17-12-2026))

Petición del usuario (17-12): «¿Perkz se podría reasignar de mid con estadísticas reales?». Exjugadores que hoy son staff en el contenido (Perkz, Mata, Clearlove…) pueden volver a jugar.

- **Cuántos:** de los 149 del staff del contenido, 85 tienen un nick con 20 o más partidas en ligas que traemos (cota superior: el emparejamiento final es por página de Leaguepedia). Última partida: 79 desde 2016, 62 desde 2019. El filtro de nivel de R1 deja menos.
- **Quién (S1):** la misma regla que los agentes libres reales, así que no hay otra que aprender. Edad: sin tope aparte, la curva y la bajada por años sin jugar ya lo dejan fuera si ha perdido demasiado.
- **Cómo (S2, S5):** una oferta de contrato de jugador en ventana, con la negociación del plan 17. Si trabaja en otro club, se paga su buyout de staff.
- **Atributos:** los de su último año (o el mejor, como las leyendas, si es elegible como leyenda), envejecidos como en DU8. El pipeline los guarda junto a su ficha de staff, unos 80 perfiles (0,12 MB).
- **Su puesto (S3):** queda vacío y su aporte sale del desglose; el club lo cubre como cualquier vacante (plan 29). La química con el staff (plan 21) pierde esa relación.
- **IA (S4):** la misma función; el manager de la IA lo considera como un candidato más, con su coste (buyout y sueldo).

### 4.9 Paridad con la IA

| Decisión del usuario | Cómo la toma la IA |
| --- | --- |
| Subir, bajar, renovar o vender desde la academia | Las mismas funciones, con desglose (C5b y C7). Sube si el de la academia supera al titular o cubre un hueco; baja a quien no juega y es joven |
| Fichar en segunda o fichar una leyenda | El mercado del plan 17 con el perfil del manager (plan 52); los de segunda y las leyendas son candidatos como cualquiera (C9) |
| Gestionar un club de segunda | Solo la IA hasta el plan 24 (C8) |
| Fichar agentes libres reales | Como a cualquier agente libre, con el mercado del plan 17 (P7, W5) y el perfil del manager (plan 52) |
| Ofrecer contrato de jugador a alguien del staff | La misma función (S4) |

### 4.10 Hechos, estado, versión y migración

| Hecho | Campos |
| --- | --- |
| `academy.moved` | `club`, `player`, `to` (`club` o `academy`), `day` |
| `staff.returnedToPlay` | `club`, `person`, `fromClub`, `slot`, `day` |
| `legends.returned` | `season`, `legends`: [{`player`, `primeYear`, `groups` en centésimas}] |

- **Estado:** jugadores y equipos de segunda y leyendas van en el estado de la carrera como los del contenido, porque evolucionan.
- **Contenido:** sube `content_version`. La copia del contenido de las carreras guardadas recibe listas vacías por migración, con su `schema-vN.sql` congelado (#934); se coordina con cualquier PR de esquema abierto en ese momento.
- **`SIM_VERSION`:** no sube. La IA que sube y baja jugadores y las leyendas en el mercado cambian quién juega, no cómo se juega.

**Hecho en #1800** (contenido de la carrera y esquema v31):

- **Sección propia.** La copia del contenido guarda en `people` las segundas divisiones (equipos, jugadores, staff y academias), las leyendas y los agentes libres reales, sin procedencia. Los clubes y jugadores de la temporada siguen en `content` y `match`, así que nada de lo que juega, clasifica, ficha o muestra la carrera ve todavía a los nuevos. Cada paso siguiente los lee cuando llegan sus reglas.
- **Va en la copia, no en el estado.** La copia se escribe una vez, al crear la carrera; el estado, en cada comando, y no crece. Cuando los nuevos evolucionen (#1801), sus cambios irán en el estado, como los de los demás.
- **Draft rápido y Torneo** no los cargan y conservan su `content_version`. Solo sube el de las carreras nuevas; de los goldens cambia una cabecera, la de `player-years` (#656), y ningún hecho.
- **Aún sin envejecer ni contrato:** hacerlo cambiaría hechos, y eso toca desde #1801.
- **Carreras guardadas:** la migración v31 les da la sección con sus listas vacías (C11). Siguen igual, sin estas personas.
- **Tamaño (B1):** el contenido nuevo ocupa 2,0 MB, por debajo de los 3,5 MB.

### 4.11 Tamaño y coste

Medido en #1800 con 1.932 jugadores (385 de hoy, 745 de segunda, 24 leyendas y 778 agentes libres), jugando un año entero de T1 en un portátil cargado. MB de 1.048.576 bytes, como en `season-size.bench`:

| Medida | Antes | Con #1800 | Límite |
| --- | --- | --- | --- |
| Copia del contenido (una vez por carrera) | 4,1 MB | 6,1 MB | — |
| Fichero al crear la carrera | 5,0 MB | 7,0 MB | — |
| Crear la primera carrera tras abrir la app (medido en la revisión) | 0,14 s | 0,48 s | — |
| Fichero tras el año | 50,5 MB | 52,8 MB | 64 MB (B2) |
| Estado al final | 2,3 MB | 2,3 MB | — |
| Guardar un día, p95 | 28,4 ms | 27,1 ms | 50 ms (B2) |
| Abrir la carrera, mediana | 400 ms | 360 ms (ruido) | — |
| CPU del año | 98,5 s | 96,2 s (ruido) | — |
| Evolución anual, si todos envejecen | 20 ms | 119 ms | Una pasada (B4) |

La CPU es la de una carrera con series del usuario, no la del año IA de B3, que no se ha vuelto a medir. Lo que tarda de más en crearse es leer y validar a estas personas (unos 0,3 s de CPU), una vez por sesión de la app.

**Aviso para #1801 y #1803 (B2).** Al evolucionar y firmar contratos, el estado crecerá. Con una carga simulada (todos envejecen y hay 912 contratos más) llega a 2,9 MB y el fichero, a **62,3 MB de los 64** en un año con más series del usuario: cabe, casi sin margen. Cada uno repite `season-size.bench`; si se pasa, se resuelve allí guardando menos, sin subir el límite.

Estimación inicial del plan:

| Medida | Estimación | Límite |
| --- | --- | --- |
| Jugadores nuevos | Unos 680 de segunda (unos 104 equipos), 24 leyendas y unos 680 agentes libres reales: unos 1.765 en total con los 385 de hoy | — |
| Estado de la carrera | Unos 1.400 jugadores más que evolucionan (×4,6); es lo que más pesa al guardar. Si B2 no cabe, el estado guarda solo los atributos que cambiaron frente al contenido | 50 ms de p95 al guardar (B2) |
| Contenido empaquetado nuevo | Medido sobre el contenido de hoy: 2,2 KB por jugador con estadísticas del año anterior, 1,55 KB sin ellas y 4,1 KB por equipo con su staff. Segundas, 1,9 MB; agentes libres, 1,05 MB; leyendas, unos 150 KB con la procedencia; perfiles de jugador del staff, 0,12 MB: **unos 3,2 MB** | 3,5 MB (B1) |
| Snapshots de partidas de segunda en el repo | Unos 7 MB, nunca en la app | Solo los importa el pipeline (D13) |
| Fichero de un año | Con A, solo el estado más grande y `players.developed` | 64 MB (B2) |
| CPU de un año IA | Mercado con unos 100 clubes más y 1.250 candidatos más: menos de 1 s | +3 % (B3) |
| Workflow semanal | 11 ligas más que consultar; leyendas y agentes libres, a mano como `data:items` (cambian poco) | Si pasa de 30 min, se separa como `data:items` |

## 5. Troceado

| Paso | Issue | Tests | Depende de |
| --- | --- | --- | --- |
| 1 | [#1796](https://github.com/nbfrodri/riftlegends/issues/1796) `data`: descubrir y guardar las segundas divisiones | D1–D4, D11, D13 | — |
| 2 | [#1797](https://github.com/nbfrodri/riftlegends/issues/1797) `data`: atributos, puntos de liga, sembrado, staff y academias | D5–D10, D12, B1 | 1 |
| 3 | [#1798](https://github.com/nbfrodri/riftlegends/issues/1798) `data`: leyendas y su prime | L1–L7 | — |
| 3b | [#1799](https://github.com/nbfrodri/riftlegends/issues/1799) `data`: agentes libres reales | R1–R3, R8 | 1 |
| 4 | [#1800](https://github.com/nbfrodri/riftlegends/issues/1800) `core`: contenido de la carrera con segundas, leyendas y agentes libres reales, y migración | C1, C10, C11 | 2, 3, 3b |
| 5 | [#1801](https://github.com/nbfrodri/riftlegends/issues/1801) `core`: versión actual de las leyendas y de los agentes libres reales | C2–C4, R4–R7, B2 | 4, curvas del plan 16 (#1431) |
| 6 | [#1802](https://github.com/nbfrodri/riftlegends/issues/1802) `core`: academias y su IA | C5, C5b, C6 y C7 | 4, ventanas del plan 17 |
| 7 | [#1803](https://github.com/nbfrodri/riftlegends/issues/1803) `core`: clubes de segunda y leyendas en el mercado de la IA | C8, C9, B2 | 4, plan 52 |
| 7b | [#1804](https://github.com/nbfrodri/riftlegends/issues/1804) `core`: staff que vuelve a jugar | S1–S6 | 5, plan 29 |
| 8 | [#1805](https://github.com/nbfrodri/riftlegends/issues/1805) `ui`: Base de datos, Mercado, fichas, Plantilla e Inicio | U1–U7 | 4–7b |
| 9 | [#1806](https://github.com/nbfrodri/riftlegends/issues/1806) `bench`: tamaño y CPU, guía del jugador | B2–B4 | 5–7 |

Los pasos 1–4, 8 y 9 no cambian hechos de ninguna carrera; 1–4 pueden ir ya. Los pasos 5, 6, 7 y 7b cambian los hechos de las carreras nuevas, pero no la versión de la simulación. Los iconos de estado van en #1791.

## 6. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Los puntos de liga dejan a la segunda demasiado alta o baja | D6 y el informe de jugadores puente (D7); valores en un solo fichero |
| Un cambio del pipeline toca sin querer a los equipos top y cambia la partida | Guarda de bytes D12 y de imports D13 |
| Leaguepedia cambia el nombre de una liga (SuperLiga a Liga Española) | Lista en `scope.ts` con su nombre por año; D2 avisa si una liga desaparece |
| Una leyenda poco creíble (atributos de hace ocho años) | Excepciones con motivo y lista de control (L7); el PR del paso 3 muestra el prime y la versión actual |
| Datos antiguos incompletos (títulos de 2013–2015, daño y visión) | Excepciones (L2a); atributos sin dato, estimados y marcados (§3.1) |
| El estado de la carrera crece y guardar va más lento | B2 con el límite de 50 ms de p95 |
| Un agente libre real con datos viejos parece mejor de lo que sería hoy | Edad y años sin jugar bajan sus atributos (R4); su rango es ancho (R5) |
| El campo `Team` de Leaguepedia no está al día | Mandan las plantillas del snapshot (R2) |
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
| [52](52-ia-de-los-clubes.md) | Inventario: filas nuevas «Subir y bajar entre club y academia» y «Ofrecer contrato de jugador a alguien del staff» (§4.9) |
| [29](29-staff.md) | Un puesto queda vacío si su ocupante vuelve a jugar (§4.8) |

## 8. Fuentes

- Recuentos de §3, §3.1, §3.2 y §4.5: consultas a Cargo de Leaguepedia del 17-12-2026 con el cliente del pipeline (`Tournaments`, `ScoreboardPlayers`, `Players`, `TournamentResults`, `TournamentPlayers` y `Teams`), solo recuentos y sumas por jugador.
- Fórmulas y reglas que se reutilizan: [plan 11](11-datos-reales.md#diseño), [pipeline](../../tools/data-pipeline/README.md#jugadores-y-equipos), [plan 16](16-curvas-de-edad.md#4-grupos-y-curvas).

## 9. Decisiones del usuario (17-12-2026)

| # | Pregunta | Decisión |
| --- | --- | --- |
| DU1 | ¿Qué segundas divisiones entran? | **Las 12:** LCK CL, NACL, Circuito Desafiante, LFL, Liga Española, Prime League, TCL, VCS, LJL, PCS, Liga Regional Norte y Liga Regional Sur. China no tiene en 2026 |
| DU2 | ¿Se juegan en la Fase 6? | **No:** existen, se ojean, se fichan y evolucionan; se juegan con los ascensos (plan 24) |
| DU3 | ¿Qué es una academia? | **Filial del club:** misma caja y manager; subir y bajar en ventana, sin coste y con el mismo contrato |
| DU4 | ¿Cuánto cuestan las leyendas? | **Agentes libres normales:** sueldo por valor de mercado; su listón cuenta desde el inicio de la carrera; si nadie las ficha, retirada del plan 16 al cierre |
| DU5 | ¿Cómo se eligen las leyendas? | **Automático por reglas** (títulos, internacionales, años en liga top y premios) **más una tabla de excepciones** para añadir o quitar; comprobado con una lista de control (§4.5) |
| DU6 | Petición: jugadores reales sin equipo | **Agentes libres en el mundo desde el primer día**, también los que ya no juegan o están marcados como retirados; con atributos de sus últimos datos reales, la curva de edad y los años sin jugar. Los regens siguen inventados |
| DU7 | ¿Desde qué año entran los agentes libres reales? | **Desde 2016** (última partida oficial): unos 680; lo que no traen esos años (daño, visión), estimado y marcado |
| DU8 | ¿Cómo se calcula la versión actual? | **El mejor año** (el último, para los agentes libres) **envejecido con las curvas del plan 16** y la bajada de agente libre por los años sin jugar |
| DU9 | ¿Con qué umbral entran las leyendas? | **25 puntos:** 45 por la regla más 3 excepciones (Imp, Ning y Froggen), 48. Desde el 21-12, sin finales regionales: 24, con Smeb como excepción en lugar de Imp, que entra por la regla (§4.5) |
| DU10 | ¿Pueden volver a jugar los exjugadores del staff? | **Sí, cualquiera del staff de cualquier club** que cumpla la regla de los agentes libres: oferta de contrato de jugador en ventana, con su buyout de staff si es de otro club; su puesto queda vacío; la IA hace lo mismo |
| DU11 (26-12) | ¿Se renueva y se vende a un jugador desde la academia? | **Sí,** sin subirlo antes al primer equipo. Su sueldo ya cuenta en el tope de la directiva |
