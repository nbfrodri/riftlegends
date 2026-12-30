# Snapshot de datos reales

Desde la raíz, con las dependencias del repositorio instaladas:

```sh
mise exec -- pnpm data:snapshot
mise exec -- pnpm data:snapshot --offline
```

El comando escribe un JSON por liga en `packages/core/content/real/`, tras validar las seis ligas. Descubre los torneos principales con Cargo y usa el catálogo EN de Data Dragon fijado en [scope.ts](scope.ts). Descarga datos y metadatos de los logos. Los logos de la app salen de `data:logos`.

## Cambio de temporada

[season.ts](season.ts) consulta los torneos de las seis ligas por `League` y `Year` (año UTC) y cuenta las partidas agrupadas por torneo. Entran los torneos oficiales de nivel principal, con fecha de inicio en ese año y alguna partida. Se excluyen exhibiciones, ascensos, descensos y clasificatorios externos. [season-exceptions.ts](season-exceptions.ts) permite corregir páginas concretas si Cargo las clasifica mal.

El snapshot pasa al año nuevo cuando las seis ligas han disputado al menos una partida válida. Hasta entonces se conserva la temporada anterior. Los equipos y plantillas se reconstruyen a partir de los torneos seleccionados, incluidas las altas, bajas y cambios de nombre.

Mientras una liga tenga menos de **150 partidas**, cada jugador de su plantilla puede completar una muestra de **30 partidas** con las más recientes de la temporada anterior en esa liga. La mezcla solo alimenta los atributos. Las consultas de los marcadores previos se guardan en la caché de temporadas cerradas y comparten el límite de Cargo con el resto del pipeline.

| Opción | Uso |
| --- | --- |
| `--offline` | Lee solo la caché y aborta si falta una respuesta. La fecha de cada consulta viene de la caché, así que esos mismos datos dan los mismos bytes. |
| `--cache-dir <ruta>` | Usa una carpeta fuera del repositorio. También se puede indicar con `RIFT_LEGENDS_DATA_CACHE`. La ruta por defecto es `$XDG_CACHE_HOME/rift-legends/data-pipeline` o `~/.cache/rift-legends/data-pipeline`. |
| `--max-attempts <n>` | Número máximo de intentos por petición recuperable. Por defecto, 5. |

Para consultar datos nuevos, usa una caché vacía. En una descarga completa hay al menos 11 s entre peticiones Cargo, con páginas de hasta 500 filas. Los fallos recuperables esperan con retroceso exponencial de hasta 120 s o el `Retry-After` si es mayor. El tiempo de descarga depende de esa espera y de la API.

Los JSON separan el historial de plantillas de `seasonPlayers`, que asigna cada jugador a su último equipo por fecha e ID de partida. Sin partidos, se usa la última plantilla por fecha de torneo. `sub` indica que el jugador no inició más de la mitad de las partidas del equipo en ese rol. Los IDs de Leaguepedia con paréntesis conservan el handle y sustituyen el desambiguador por una huella, ya que puede incluir el nombre real. Los IDs que solo difieren en mayúsculas (o en el desambiguador) y comparten equipo se fusionan en uno ([canonical-players.ts](canonical-players.ts)): gana la variante con más partidas y, en empate, la primera por orden léxico. Los enlaces que Leaguepedia redirige a otra página (`Van (Kim Seung-hoo)` a `Van1`) son la misma persona aunque el handle cambie: `PlayerRedirects` los une ([player-aliases.ts](player-aliases.ts)).

<a id="quién-es-titular-2143"></a>**Quién es titular (#2143).** El snapshot marca suplente (`sub`) a quien jugó la mitad de las partidas del club en la temporada o menos. Una posición repartida entre varios se quedaba sin titular. `data:content` deja uno por posición, el primero de su lista ([club-starters.ts](club-starters.ts)): el marcado; si no hay, quien más jugó con el club en su último torneo y, si empatan, en el anterior. Los suplentes van en ese mismo orden. La alineación, la química, el líder y el nivel que usa el staff salen de esos cinco.

**Roles vacíos.** `seasonPlayers` deja a cada jugador en su último equipo, así que un equipo cuyo titular se fue después de su último split (Ultra Prime y su ADC, Oh My God y su support) se queda sin nadie en ese rol. El snapshot lo cubre con un jugador real de la plantilla actual de Leaguepedia (tabla `Players`: mismo equipo y rol, sin retirar y sin equipo en el snapshot; el primero por id) y lo marca `noGames`. **Titulares oficiales (#568).** El snapshot consulta también `getTeams` de lolesports.com (misma caché y ritmo que logos y fotos, con cliente propio para que la procedencia siga siendo solo de Leaguepedia) como **desempate y respaldo**. Esa API no marca titulares: lista la plantilla completa de cada posición, sin orden útil. Por eso: (1) si un equipo tiene varios candidatos en una posición y **solo uno** sigue en la lista de lolesports de esa posición, ese pasa a titular (`sub: false`) y los demás a suplentes ([official-starters.ts](official-starters.ts)); con varios listados o ninguno no se cambia nada y vale la regla de [quién es titular](#quién-es-titular-2143). (2) Un hueco de rol se cubre, por este orden, con el candidato de la plantilla de Leaguepedia que lolesports lista; con el jugador listado por lolesports, emparejado por handle con su página de Leaguepedia (consulta `Players` por `ID`; si el handle es ambiguo, el de la plantilla del equipo, o ninguno); y, si no, el primero por id. Atributos, estadísticas, nacionalidad y nacimiento siguen saliendo solo de Leaguepedia. Si no hay nadie, lo cubre el agente libre (sin equipo en `Players`, sin retirar) que ocupaba ese hueco en el snapshot publicado de la liga (#785). Si sigue vacío, esa liga **conserva su fichero publicado** y las demás se actualizan: `pnpm data:snapshot` lo avisa nombrando equipo y rol y, con `RIFT_LEGENDS_SNAPSHOT_WARNINGS`, lo escribe en ese fichero, que el workflow añade al resumen del job y al PR. Sin fichero previo de esa liga, falla ([roster-gaps.ts](roster-gaps.ts)). En los drafts, `null` indica un hueco, y `draftOrder: false` identifica listas de marcador cuyo orden de selección se desconoce.

## Segundas divisiones (plan 53)

`pnpm data:snapshot` escribe también un JSON por segunda división en `packages/core/content/real/second-divisions/` (`lck-cl.json`, `nacl.json`…), con la misma forma, procedencia y reglas que las ligas top. Solo los lee el pipeline: ni la app ni la calibración los importan (lo vigila `second-divisions.test.ts`).

| Regla | Detalle |
| --- | --- |
| Lista | `secondDivisions` en [scope.ts](scope.ts): id (nombre corto de Leaguepedia), `League` de Leaguepedia y liga top de su región |
| Temporada | La de las ligas top ya publicadas. Torneos con `TournamentLevel = Secondary`, oficiales, sin clasificatorios ni ascensos, como en [Cambio de temporada](#cambio-de-temporada). La Prime League entra aunque Leaguepedia marca sus splits como no oficiales |
| Liga sin temporada | Se salta sin error (la LDL en 2026) y el resumen del PR la lista en «Segundas divisiones sin temporada» |
| Liga top primero (D4) | Quien está en la temporada de una liga top sigue allí: sale de `seasonPlayers` de la segunda (no de sus partidas ni plantillas) y no puede cubrir un rol vacío |
| Traspasos y homónimos (D11) | Entre segundas gana la última partida del jugador. Si dos personas comparten nombre, se distingue a la segunda con su id de Leaguepedia con huella. Los registros históricos se conservan |
| Roles vacíos | La segunda no se juega. Si no hay sustituto real, el comando muestra el equipo y el rol y guarda la plantilla incompleta. La liga top sigue exigiendo cinco titulares reales |
| Equipos sin página | Se conserva el nombre del marcador, sin logo |
| Mezcla con el año anterior | Como en las ligas top: con menos de 150 partidas, los torneos de la temporada anterior alimentan solo los atributos |

`pnpm data:content` escribe su contenido en ficheros propios, para que el de las ligas top no cambie ni un byte (D12, lo vigila `second-division-content.real.test.ts`):

| Fichero | Detalle |
| --- | --- |
| `second-division-players.json`, `second-division-teams.json` | Las recetas de las ligas top ([Jugadores y equipos](#jugadores-y-equipos)), con percentiles dentro de su liga. Sin trayectoria ni presión de línea medida. Un rol vacío no es error: el equipo queda con su plantilla real, sin química en esa pareja. Ids y handles no repiten los de las ligas top. Sembrado después de todos los equipos top, por su rating (D8) |
| `second-division-points.json` | Los puntos de liga de cada segunda, calculados en cada ejecución ([league-points.ts](league-points.ts), reglas en el [plan 53 §4.2](../../docs/plans/53-segundas-divisiones-y-leyendas.md#42-atributos-de-segunda-frente-a-las-ligas-top)): con 8 o más jugadores puente del mismo rol, los que los igualan en las dos ligas; si no, los que dejan la mediana de titulares en M − 8. Con su regla, sus puentes y el valor que logran |
| `second-division-staff.json` | El staff con la regla de las ligas top ([Staff](#staff-plan-29)), desde `second-division-staff-roles.json`, que `data:snapshot` y `data:staff` piden aparte. Quien está en un staff top se queda allí; un equipo sin staff en Leaguepedia, sin nadie (D10) |
| `academies.json` | Club top y su academia (D9): la regla de nombre (el nombre del club más una palabra, en la segunda de su región) y la tabla `academyTable` de [academies.ts](academies.ts) para lo que el nombre no dice. Dos candidatos para un club no se adivinan: van a la tabla. Cada fila de la tabla nombra su división: sin el snapshot de esa división se omite |

El resumen del PR semanal añade «Jugadores puente» (D7, [bridge-players.ts](bridge-players.ts)): el nivel, sin trayectoria, de quien jugó 10 o más partidas en el mismo rol en las dos ligas de su región, en cada una. `data:content` y el resumen fallan si una segunda tiene otra temporada que las ligas top.

## Jugadores y equipos

```sh
mise exec -- pnpm data:content
```

Lee solo los JSON de `packages/core/content/real/` (sin red) y escribe `players.json`, `teams.json` y `provenance.json` en la misma carpeta, con la forma del contenido ficticio. Los equipos de cada liga son los que jugaron su **último split** o **más de la mitad de los splits** regulares de la temporada (sin playoffs, play-ins, «Road to» ni Grand Finals), así que los invitados de un solo split quedan fuera (LEC: Los Ratones y Karmine Corp Blue). Un equipo que cambia de nombre conserva su ID. Sus jugadores siguen en los snapshots y el historial, pero no forman plantilla. [league-members.ts](league-members.ts) tiene la lista de excepciones (`include` y `exclude` por liga e ID de equipo). Dos ejecuciones dan los mismos bytes; un test comprueba que los ficheros del repo están al día.

| Pieza | Dónde | Resumen |
| --- | --- | --- |
| Atributos (J1, P4) | [attributes.ts](attributes.ts) | Cada atributo medible sale del percentil de una métrica por minuto dentro de su rol y liga, con 12 partidas previas que acercan las muestras pequeñas a la media (65). Los que no se miden (temple, resistencia, concentración, shotcalling, comunicación, conocimiento de matchups, escaramuzas, ética de trabajo y trabajo en equipo) y los proxies parten de esa media, ajustada por experiencia y resultados; van en `estimated`. La presión de línea se mide con las timelines ([Timelines de partida](#timelines-de-partida)); en LPL y sin partidas con timeline queda un proxy estimado (oro y CS por minuto 0,6 y bajas por minuto 0,4). Sin partidas: todo estimado |
| Trayectoria (J1) | [career.ts](career.ts), [history.ts](history.ts) | `history.json` guarda, por jugador del snapshot, una fila por temporada previa: partidas en ligas principales, eventos internacionales jugados (Worlds, MSI, First Stand), títulos de liga e internacionales. `careerStrength` suma por temporada (partidas/80 con tope 1 + 0,5 por evento + 1 por título + 2 por título internacional), la pondera 0,85 por cada año de antigüedad y satura como p/(p+4). Esa fuerza (0–1) suma hasta +20 a experiencia, +6 a temple, +5 a resistencia, +4 a constancia y cierra hasta la mitad de la distancia entre el nivel y el techo de 94 (los atributos con trayectoria no pasan de 95). Sin historial, nada cambia |
| Fuerza de liga (J2) | [league-strength.ts](league-strength.ts) | Puntos de liga para los atributos (LCK +4 · LPL +3 · LEC 0 · LCP −2 · LCS −3 · CBLOL −6) y prior Elo para el sembrado global (LCK +150 … CBLOL −190), editables; ver [plan 11](../../docs/plans/11-datos-reales.md) |
| Pools y maestría (J3) | [player-team-content.ts](player-team-content.ts) | Mains: el más jugado y los de ≥3 partidas y ≥20 %. Con menos de 3 campeones, el resto sale de los más jugados del rol (maestría 30) |
| Posiciones secundarias (plan 50) | [secondary-roles.ts](secondary-roles.ts) | `roles` de `players.json`: las posiciones con 5 o más partidas entre `history.json` y la temporada actual, sin la principal, que es la del contenido. Dominio = 40 + 55 × w / (w + 20), con `w` = partidas ponderadas por año como en la trayectoria. Sin secundarias, sin `roles`; las segundas divisiones no lo llevan. No cambia niveles ni partidas, y queda fuera de la versión de contenido de las exhibiciones |
| Equipos (J4) | [player-team-content.ts](player-team-content.ts) | Sembrado global: % de victorias suavizado (6 victorias y 6 derrotas previas) por la fuerza de su liga. Coach: el head coach de su última plantilla; sin coach, «—» y `balanced`. Nunca se publica un relleno: un rol sin nadie real deja la liga sin actualizar (ver «Roles vacíos») |
| Coach (J5) | [coach-style.ts](coach-style.ts) | Personalidad = la señal de draft que más sube sobre la media de su liga (mínimo 8 drafts con orden conocido; si no, `balanced`). Usa una tabla mínima de arquetipos (TODO #249) |
| Naturalezas (plan 40) | [natures.ts](natures.ts), [nature-scores.ts](nature-scores.ts), [nature-stats.ts](nature-stats.ts) | **Medidas** con 8 partidas o más en el rol: cada partida da cuotas del equipo (oro, bajas, muertes, CS), KP, daño por oro y tipo de campeón, menos la media de su rol y liga; los términos del minuto 14 salen de `nature-timelines.json`. Cada eje del §3 del plan es la z entre los jugadores del rol con 20+ partidas × su fiabilidad en el rol × n / (n + 12). Principal, la mayor; secundaria, la mejor de otro eje desde 0,5. Lado débil exige no morir más que su rol cuando va por detrás en el 14. **Estimadas** (y en `estimated`) con menos partidas o sin ningún eje positivo: los atributos más parecidos a cada eje, en z dentro del rol |
| Personalidades (plan 17) | [personalities.ts](personalities.ts), [player-careers.ts](player-careers.ts) | `personality` de `players.json`, siempre marcada en `estimated`. Lee los años, regiones y clubes de `player-careers.json`, las finales de `history.json` y la temporada actual. Umbrales y reparto en el [plan 17](../../docs/plans/17-decisiones-de-jugadores.md#4-troceado). Un club que cambia de nombre, o una academia cuyo nombre no acaba en «Academy», «Challengers» o similar, se añade a [club-names.ts](club-names.ts). Queda fuera de la versión de contenido de las exhibiciones; las segundas divisiones no la llevan |

Los valores que el snapshot no mide quedan por defecto: química 40–80 según partidas juntos, estrategia equilibrada, adaptación 50 y valoración de coach 2,5.

Datos de los colaboradores de Leaguepedia, **CC BY-SA 3.0 Unported**. El [aviso de licencia](../../packages/core/content/real/LICENSE) explica la atribución. Las [capturas de prueba](fixtures/leaguepedia/README.md) se completan con filas y respuestas sintéticas etiquetadas en los tests.

## Trayectoria de los jugadores

`pnpm data:snapshot` también escribe `packages/core/content/real/history.json` para los siete años anteriores a la temporada del snapshot. La ventana avanza con la temporada y consulta cuatro agregados por año con `GROUP BY` (partidas por jugador y posición, eventos internacionales, finales y premios).

`gamesByRole` cuenta las partidas por posición según `IngameRole` y, si falta o no se reconoce, según `Role`. Si se desconocen ambas, la partida solo suma a `games`, el total que usa `careerStrength`. El desglose se omite si no hay posiciones conocidas. Los snapshots anteriores siguen siendo válidos.

### Palmarés (F3 del plan 16)

Cada jugador lleva `honours` ([honours.ts](honours.ts), [plan 16](../../docs/plans/16-regens-y-retiradas.md)), que hoy no lee ni la app ni el nivel:

| Campo | Qué es |
| --- | --- |
| `titles`, `lostFinals` | Año, club y evento: `worlds`, `msi`, `firstStand` o `league` (playoffs de una liga principal). Sin play-ins, clasificatorios ni «Road to», y sin lo ganado como coach. Cuentan los suplentes que constan en la plantilla. Quien consta en los dos finalistas se queda solo con el título |
| `awards` | Cuántos MVP de liga (`leagueMvp`), MVP de una final (`finalsMvp`) y equipos ideales (`allPro1` a `allPro3`) constan en `IndividualAchievements` |
| `starterYears` | Temporadas de `seasons` con 20 o más partidas en ligas principales; `parseHistory` rechaza el fichero si no coinciden |
| `estimated` | Premios que no constan: valen 0, pero no es un 0 comprobado |

- **Club:** la página del equipo en Leaguepedia, igual que el id de los equipos. Un cambio de nombre en la misma página se sigue (DWG KIA es Dplus Kia); un club con página nueva conserva la antigua (SK Telecom T1 no es T1). Estas consultas van en la caché general, porque los nombres cambian.
- **MVP en la página de unos playoffs:** es el de la final, salvo que esa página también tenga MVP de la final o equipo ideal; entonces es el de liga.
- **No cuentan:** la LCK Cup 2025 (Leaguepedia no la marca como playoffs) ni los «Qualifying Series» de la LCP 2025. La ventana es la de la trayectoria. La lista completa desde 2011, solo de quien jugó y con esos torneos, es [`player-honours.json`](#palmarés-real-desde-2011-plan-27).

La caché de años cerrados va aparte (`RIFT_LEGENDS_HISTORY_CACHE`, por defecto `<caché>/history`). El workflow restaura la última y guarda una nueva cuando incorpora consultas. La caché sustituye los desambiguadores personales por huellas y el historial publicado contiene solo los IDs de los jugadores del snapshot.

## Leyendas (plan 53)

`pnpm data:legends` genera `packages/core/content/real/legends.json` a mano. Guarda la selección, el mejor año y las decisiones de los 24 casos de control del [plan 53](../../docs/plans/53-segundas-divisiones-y-leyendas.md#45-leyendas-selección-y-versión-actual). La carrera todavía no lee este fichero.

- Sin `--season` se usa el año del snapshot. `pnpm data:legends --season 2026` fija el año de corte de las partidas y de la edad. El equipo y el rol actuales salen de la consulta de jugadores guardada para esa temporada. Se cruzan con las plantillas y el staff publicados.
- [Consultas de selección](legend-queries.ts). Desde 2011 se guardan por año cerrado los totales y las finales. La última partida oficial incluye todas las ligas, pero no los showmatches ni los eventos sin liga. Los enlaces se comparan sin mayúsculas, como hace Cargo («imp» es Imp). De Worlds solo puntúa el evento principal, una vez por año, sin clasificatorios, finales regionales ni play-in. Las [excepciones](legend-exceptions.ts) respetan la elegibilidad.
- El cliente guarda los agregados en `<RIFT_LEGENDS_HISTORY_CACHE>/legends`. Las consultas de Cargo y sus fechas quedan en `provenance.queries`. No se envían nombres de jugadores y los desambiguadores se sustituyen por huellas antes de guardar. Con las respuestas y el catálogo de Data Dragon en caché, `pnpm data:legends --offline` reproduce el fichero.
- J1 compara el rol y la liga principales del año. Las tasas usan la duración media de la muestra. Para calcular la cuota de daño de un suplente se estima el daño de su equipo con la media por partida, resultado y fase. Sin datos se usa la estimación de J1. La maestría sale de los campeones del mejor año y del último, una sola vez si coinciden.

El mismo comando escribe `player-careers.json`: por jugador de `players.json` y año, las regiones donde compitió y sus clubes ([player-careers.ts](player-careers.ts)). Si cambian las plantillas, ejecuta `data:legends` y después `data:content`.

- **Años en el club (#2052):** `data:content` saca de él, sin red, `club-years.json`: cada club en el que jugó la última temporada y desde qué año está en él sin interrupción ([club-years.ts](club-years.ts)). El núcleo lo lee aparte, así que no cambia `content_version` ni los goldens. Un test falla si no está al día.
- **Consulta:** una por año desde 2011, con la temporada en juego: cada enlace y equipo con partidas oficiales en cualquier liga, sin showmatches y sin nombrar a ningún jugador. Son unas 80 páginas: la primera descarga tarda más de 15 minutos por la espera de Cargo. Se guardan en `<RIFT_LEGENDS_HISTORY_CACHE>/careers` y constan en su propio `provenance.queries`.
- **Enlaces antiguos:** cada fila trae la página a la que redirige su enlace, así que las partidas de Knight como `Knight9` son suyas. Solo vale para los clubes y las regiones; el historial y los niveles esperan a [#1911](https://github.com/nbfrodri/riftlegends/issues/1911).
- **Año sin club:** lleva `unknown`: `no-team` (Leaguepedia no da equipo) o `event-side` (solo jugó en un equipo montado para un evento, como el Scouting Grounds). El esquema exige un club o un motivo.

## Agentes libres reales (plan 53)

`pnpm data:free-agents` escribe a mano `free-agents.json`: los jugadores reales sin equipo que cumplen R1–R3 del [plan 53](../../docs/plans/53-segundas-divisiones-y-leyendas.md#47-agentes-libres-reales-decidido-du6-y-du7). Solo datos deportivos: último club y último año, sin decir por qué no hay más. La carrera todavía no lee este fichero ([#1800](https://github.com/nbfrodri/riftlegends/issues/1800)).

- **Antes:** usa las plantillas, el staff, las leyendas y los puntos de las segundas divisiones publicados. Si alguien ficha después, `data:content` lo quita sin red.
- **Consultas** ([ex-pro-queries.ts](ex-pro-queries.ts)): las personas vivas sin equipo y, por año desde 2011, las sumas por liga, jugador, rol, equipo y resultado. Ninguna nombra a un jugador. Se guardan en `<RIFT_LEGENDS_HISTORY_CACHE>/free-agents`; los clubes y las finales salen de las cachés de `data:legends`. La primera descarga tarda unos 45 minutos por la espera de Cargo; con la caché, `--offline` da los mismos bytes.
- **Ligas** ([ex-pro-leagues.ts](ex-pro-leagues.ts)): a qué liga o región de hoy corresponde cada una.

## Palmarés real desde 2011 (plan 27)

`pnpm data:honours` se ejecuta a mano y escribe dos ficheros. El primero, `player-honours.json`, tiene lo que ganó cada persona y es lo que cuenta para popularidad, valor y retirada: títulos (`titles`), finales perdidas (`lostFinals`), premios (`awards`) y años de titular (`starterYears`) desde 2011, con la temporada del contenido. Es de quien está o puede estar en una carrera: `players.json`, `staff.json` (lo que ganaron como jugadores) y `legends.json`. Quien no tiene nada no sale.

Cada competición va una sola vez en `competitions`, con su año, evento, campeón y subcampeón; los jugadores la citan por su puesto en la lista. Los nombres de competición y equipo son los de entonces («EU LCS 2018 Spring», «SK Telecom T1»), y `id` es el club actual ([club-names.ts](club-names.ts)), que coincide con el id de `teams.json` si sigue en una liga principal. La app copia esos datos en cada carrera nueva, sin la procedencia (#1721).

| Regla | Detalle |
| --- | --- |
| Quién cuenta (D1, R4) | Quien jugó al menos una partida de la competición con ese equipo, según `ScoreboardPlayers`. Vale cualquier fase: temporada regular, grupos o play-in. Un suplente sin partidas no suma nada. Quien jugó con los dos finalistas se queda con el título |
| Competición | [competitions.ts](competitions.ts) junta las páginas de sus fases por el split de Leaguepedia. Dos splits de un año son dos competiciones. Los clasificatorios y finales regionales no son ninguna |
| Compartida o con otro nombre | Una tabla corta en el mismo fichero: la LTA de 2025 que compartieron North y South, la LCK de un solo split desde 2025 y los Lock In de la LCS |
| Título | El ganador de la final de la última fase. Los «Qualifying Series» de la LCP 2025 son sus playoffs y las copas (LCK Cup) tienen final: cuentan |
| Sin final | El primero de una tabla no suma título: todos los que constan son fases de algo que se decidió después (LJL 2014). Tampoco una competición cancelada (MSI 2020). El comando las lista |
| Ligas | Las principales de `history.json`, también con sus nombres anteriores (EU LCS, NA LCS, Champions, LMS). Fuera, como allí, las de otras regiones (LLA, TCL, OPL, LCL, GPL) y las segundas |
| Año de titular | 20 o más partidas en ligas principales ese año, desde 2011. `history.json` solo cuenta sus siete temporadas |
| Premios | Los cinco de `honours`. Lo que no consta no sale; no se estima: Leaguepedia no tiene el MVP de Worlds de 2012, 2013, 2015, 2016 ni de 2018 a 2020 |

- **Consultas:** cuatro por año (fases, puestos, quién jugó y premios), sin nombrar a ningún jugador. La caché de los clubes no sirve: no dice el torneo. La primera descarga tarda una media hora por la espera de Cargo. Se guardan en `<RIFT_LEGENDS_HISTORY_CACHE>/honours` y constan en su `provenance.queries`; para actualizar la temporada en juego, usa una caché vacía.
- **`past-titles.json` (#2220, #2133):** el segundo fichero, solo para el Historial. Lleva todas las competiciones con campeón desde 2011, también las que `player-honours.json` no cita porque solo guarda las de su lista de personas (faltaba, por ejemplo, Worlds 2012). Lo monta [past-titles.ts](past-titles.ts) y pesa unos 225 KB.

| Dato | Regla |
| --- | --- |
| Plantilla del campeón y del subcampeón | Todo el que jugó, con el nick, la posición más jugada y las partidas de esa competición. En cada posición, primero quien más jugó en la fase que decidió el título |
| MVP | El de la final, si consta |
| Clasificación final (`places`) | Nombre de entonces, club actual y puesto. Manda la fase que decide; quien no llegó va detrás, según la fase anterior. Son unos 85 KB; la pantalla es #2243 |
| Sin marcadores en la fuente | Solo las Grand Finals de la LJL 2014, sin plantilla: un test lo vigila |

- **Enlaces antiguos:** como en los clubes, lo que consta bajo un enlace que redirige a la página del jugador es suyo.
- **`history.json` no cambia:** sus `honours` siguen siendo los de los niveles, con los suplentes incluidos.

## Nacionalidad

`pnpm data:snapshot` guarda `nationalities.json` junto a las ligas. Consulta la tabla `Players` de Leaguepedia para quienes aparecen en los marcadores o en las plantillas de los torneos del snapshot, y para los jugadores sin partidas añadidos por equipo. Cada enlace se cruza por su página y por la página a la que redirige (`PlayerRedirects`): el marcador puede decir `Ahn (An Shan-Ye)` y la página con el país ser `Ahn`. Usa la misma caché, paginación y espera de Cargo. Solo guarda IDs del snapshot y conserva la huella de los desambiguadores.

`pnpm data:content` cruza ese fichero por ID y añade `nationality` a `players.json` cuando hay un código válido. Para actualizar ambos ficheros, ejecuta desde la raíz:

```sh
mise exec -- pnpm data:snapshot && mise exec -- pnpm data:content
```

## Staff (plan 29)

`pnpm data:snapshot` también escribe `staff-roles.json`; `pnpm data:staff` lo rehace solo, desde los snapshots publicados. El staff de cada equipo son los coaches de su última plantilla del snapshot ([staff-roles.ts](staff-roles.ts)). Las consultas filtran por torneo, nunca por persona, así que ningún enlace con desambiguador llega a una URL, a la caché ni a la procedencia ([staff-acquire.ts](staff-acquire.ts)).

| Dato | De dónde |
| --- | --- |
| Rol conocido | `RosterChanges`: la última incorporación al equipo hasta el final del torneo de esa plantilla. Solo cuenta un rol concreto (head coach, assistant, analista, coach de posición con su línea o psicólogo); «Coach» a secas no |
| Orden en la plantilla | `TournamentPlayers.N_PlayerInTeam` |
| Primer año en un staff | La primera incorporación con un rol de staff, en cualquier equipo |
| Títulos | Playoffs de liga e internacionales ganados, como jugador o en el staff, hasta la temporada anterior y en las mismas ligas que el palmarés de los jugadores ([history.ts](history.ts)); sin clasificatorios ni «Road to» |
| Nacionalidad y nacimiento | La consulta de `Players` de las nacionalidades |

`pnpm data:content` escribe `staff.json` con la forma de `staffMember` ([staff-content.ts](staff-content.ts)). Todo lo que no consta va en `estimated`:

- **Rol sin dato:** por orden de la plantilla, head coach y assistant si nadie los tiene; el resto, analistas. Un equipo cuyos roles conocidos no incluyen head coach se queda sin él (la IA asciende al crear la carrera).
- **Idiomas:** el de su país; sin país, el de su liga.
- **Atributos:** el nivel del equipo es la media de sus titulares. Draft: ese nivel más hasta ±15 por el % de victorias suavizado (6 y 6 previas) y hasta +10 por su señal de draft sobre la media de la liga (lectura del meta: `meta`; preparación: `star-ban` o `pool-drain`; gestión de pools: `comfort`; creatividad: `pocket` o `flex`), ±4 por persona. Experiencia: 35 + 3 por año + 3 por título + 6 por título internacional. Reputación: 25 + 2 por año + 5 por título + 10 por título internacional. Ambas con tope de 95. El resto: el nivel del equipo ±8 por persona. La variación sale de un hash del id, así que dos ejecuciones dan los mismos bytes.

El staff aún no cambia ninguna partida: solo entra en la versión de contenido de la carrera.

## Fin de los contratos (plan 30)

```sh
mise exec -- pnpm data:contracts
mise exec -- pnpm data:contracts --offline
```

Escribe `contract-ends.json`: la última temporada del contrato de cada jugador y miembro del staff de las ligas top y de las segundas divisiones, con su procedencia. Se ejecuta después de `data:content`, porque parte de sus jugadores, staff y academias. No cambia `content_version` ni los goldens.

- Sale de la tabla `Contracts` de Leaguepedia, que copia la Global Contract Database de Riot. Las consultas filtran por fecha y por equipo, nunca por persona.
- Vale el contrato con su equipo, con cualquiera de sus nombres; si no hay, el del club de su academia o al revés. Con varios, el que acaba más tarde.
- Un fin en enero cuenta como la temporada anterior. De un texto como «Day After Worlds 2027» sale el año.
- Una respuesta vacía, o que pierde más de la mitad de los contratos en vigor de jugadores o de staff, falla y deja el fichero publicado. La actualización semanal de datos se para ahí, y seguirá parándose cada semana hasta que se resuelva. Si la bajada es real, borra `packages/core/content/real/contract-ends.json` y repite `data:contracts`: sin fichero anterior no hay con qué comparar y se acepta (una respuesta vacía sigue fallando). Después sube el fichero nuevo en un PR.
- Quien no está en el fichero no tiene fecha conocida (todo el staff de la LPL, y la LRN, la LRS y la LJL enteras).
- **Sueldos y buyouts no se generan aquí:** los calcula el núcleo desde el valor de mercado ([plan 30](../../docs/plans/30-finanzas.md#cifras-de-cada-liga-1609)).

## Logos de equipos

```sh
mise exec -- pnpm data:logos
mise exec -- pnpm data:logos --offline
```

Lee los equipos de los JSON del snapshot, los empareja con la API web pública de lolesports.com (`getTeams`) y escribe `packages/core/content/real/logos.json` con la URL, el SHA-256, el tamaño y el tipo de cada logo. Acepta las mismas opciones y la misma caché que `data:snapshot`. Pausa de 1 s entre peticiones, sin redirects. Los equipos sin logo se listan en la salida. Si la API deja de listar un equipo o su imagen falla, conserva el logo del `logos.json` anterior y lo avisa igual (#1136). Los bytes de los logos no se guardan. Detalles y capturas: [plan 11](../../docs/plans/11-datos-reales.md#logos-de-equipos-en-la-caché-252-284) y [fixtures/lolesports](fixtures/lolesports/README.md).

El mismo comando escribe después `past-logos.json` (#2109), con la misma forma, para los clubes de otros años por su nombre de entonces. No se emparejan por nombre, porque lolesports.com reutiliza la ficha de un club para su marca siguiente: [past-clubs.ts](past-clubs.ts) dice qué imagen, ya revisada a ojo, enseña cada uno.

| Tabla | Qué hacer |
| --- | --- |
| `pastImages` | Nombre → fichero de imagen de `getTeams`. Mira la imagen antes de añadirla. |
| `laterBrands` | Nombre sin logo propio en la fuente → equipo actual de la misma organización. |
| `clubsWithoutLogo` | Campeones y finalistas sin logo: la app dibuja sus iniciales. |

Un test falla si un campeón o finalista de `past-titles.json` no está en ningún sitio o está en dos.

## Fotos de jugadores

```sh
TMPDIR=/home/phobos/.cache/rift-tmp mise exec -- pnpm data:photos
```

Ejecuta el comando desde la raíz con acceso a los servidores de Riot. Reutiliza la respuesta `getTeams` de `data:logos` y lee `teams.json` y `players.json` del snapshot. Descarga cada URL válida para calcular sus metadatos y escribe `packages/core/content/real/photos.json`, ordenado por id de jugador. La caché solo guarda metadatos. El comando lista los jugadores que quedan sin foto. Si una descarga falla o el club no aparece en la respuesta, el jugador conserva la foto que ya tenía y el comando lo dice (`kept the last photo`).

Después añade las de campeones y finalistas de `past-titles.json` que aún no tienen ([champion-photos.ts](champion-photos.ts), #2220). Busca su nick en todos los equipos de `getTeams`, también los archivados, y solo acepta la foto si el equipo lo confirma: un club con el que jugó una final o el equipo de leyendas de su liga (este último, solo si nadie más usa ese nick). El mismo nick en otro equipo no vale.

Las de Wikimedia Commons (`commons-photos.json`, #2220) **se eligen a mano** y ningún comando las cambia: un retrato claro, con licencia CC BY o CC BY-SA, de una categoría de la persona y con un club suyo en el título, la descripción o las categorías. Cada fila lleva la URL reducida (330, 500 o 960 px), SHA-256, tamaño, `head` con el encuadre del retrato y el crédito.

Al descargar cada foto mide dónde está la cabeza, pelo incluido, por la silueta de su transparencia, y lo guarda en `head`: tamaño de la imagen y caja `x, y, ancho, alto` en píxeles, y la fila donde acaba la persona (`end`). La app encuadra con eso cada foto en cualquier hueco ([plan 11](../../docs/plans/11-datos-reales.md#fotos-de-jugadores-en-la-caché-360)). Si sale `no head found`, la app enseña esa foto entera y más pequeña, y un test falla hasta que se añade su caja en `photo-heads.ts`, con el SHA-256 de la foto. Mira también las fotos nuevas en la app. Si cambia la forma de medir, sube `headVersion` para que se vuelvan a leer.

Admite `--cache-dir`, `--max-attempts` y `--offline`. En modo offline solo puede regenerar el manifiesto cuando la caché ya tiene todos los metadatos de las imágenes válidas. [Plan 11](../../docs/plans/11-datos-reales.md#fotos-de-jugadores-en-la-caché-360).

## Logos de ligas y torneos internacionales

```sh
mise exec -- pnpm data:leagues
mise exec -- pnpm data:leagues --offline
```

Consulta `getLeagues` y escribe `packages/core/content/real/leagues.json` con procedencia y metadatos ordenados por id. Usa las mismas opciones, caché y límites que `data:logos`. `--offline` necesita la respuesta y los metadatos de imagen ya cacheados. El comando lista las competiciones que quedan sin logo.

## Formatos de liga

`mise exec -- pnpm data:league-formats` genera los seis formatos de liga de 2026
en `packages/core/content/real/formats/` con el snapshot local y los equipos
del juego. El comando imprime los motivos de las reglas provisionales.
El [plan 12](../../docs/plans/12-formatos-de-competicion.md#ligas-de-2026-en-el-juego-426)
recoge las adaptaciones y el resultado del calendario.

## Torneos internacionales

```sh
mise exec -- pnpm data:internationals
mise exec -- pnpm data:internationals --offline
```

Lee la temporada de los snapshots de las seis ligas y trae de Leaguepedia, con el mismo cliente, límite y caché que `data:snapshot`, los torneos oficiales de First Stand, MSI y Worlds (`Tournaments`) y sus series (`MatchSchedule`: equipos, marcador, Bo y fecha). Las clasificatorias regionales que Leaguepedia archiva bajo Worlds (`LPL/2026 Season/Regional Finals`) quedan fuera. Escribe `packages/core/content/real/internationals.json` (validado con [real-internationals](../../packages/contracts/draft/real-internationals.ts)) y los formatos en `packages/core/content/real/formats/`.

Los formatos están curados en [international-formats.ts](international-formats.ts) (estructura) y las ventanas salen de las fechas reales. [international-check.ts](international-check.ts) reproduce cada serie real contra su formato (R1): equipos por fase, series, Bo por ronda y cruces con los cuadros del núcleo, y el Swiss por balance, revanchas, Bo de las series decisivas y una ronda 1 que respete bombos y región. Un test lo ejecuta con los datos del repo, así que si Riot cambia un formato, el PR del workflow semanal falla en `verify`. Los tres son `verified: true` (fuentes en `formatSources`, #427). Las rutas que dependen de eventos anteriores se escriben con el resultado de 2026, y `seating` dice de qué fase salen cada año: la región que salta el play-in del MSI, de First Stand; las plazas extra y los bombos de Worlds, del MSI. El generador conserva las referencias a plazas y resultados de fases del #424. Dos ejecuciones dan los mismos bytes.

## Timelines de partida

```sh
mise exec -- pnpm data:timelines [--offline] [--through AAAA-MM-DD]
```

Lee las timelines de Riot que Leaguepedia guarda por partida (`PostgameJsonMetadata.TimelinePage`, páginas `V5 data:<id>/Timeline`) de la temporada de los snapshots en LCK, LEC, LCS, LCP y CBLOL (LPL no tiene). Publica **solo agregados** en `packages/core/content/real/timelines.json` (validado con [real-timelines](../../packages/contracts/draft/real-timelines.ts)): las bandas K19 a K22 del [plan 08](../../docs/plans/08-simulacion-de-partida.md), la referencia K35 del plan 35, la referencia K38 del plan 36, las referencias K44 a K46 del [plan 39](../../docs/plans/39-cierre-y-peleas-tardias.md) (#1217), la curva de nivel mediana por rol y minuto, el `pace` del [plan 38](../../docs/plans/38-estructuras-economia-y-cierre.md) (#1113) y la `variety` del [plan 45](../../docs/plans/45-variedad-de-eventos.md) (#1394). No se guarda ninguna partida, equipo ni jugador. Aparte, `lane-pressure.json` guarda **solo el percentil de presión de línea** de cada jugador (liga, rol, partidas y percentil en puntos básicos; #903), que `pnpm data:content` lleva al atributo. `nature-timelines.json` guarda, por jugador y rol, los agregados de las naturalezas (plan 40): cuota de oro en el 14 y muertes antes del 14 frente a la media de su rol y liga, y partidas por detrás en el 14 con su cuota de muertes en ellas. Incluye los totales de bajas, asistencias y bajas de su equipo antes del 14:00, sin ejecuciones (#1230). También escribe las **estadísticas de la temporada anterior** (plan 42, #1329): ver abajo.

- **Caché:** `~/.cache/rift-legends/data-pipeline/timelines` (`RIFT_LEGENDS_TIMELINES_CACHE`), fuera del repo. Cada página (unos 1,2 MB) se reduce a unos kilobytes (segundos, oro de cada participante en el minuto 14, placas por línea y oro de cada equipo cada 5 min y en el último fotograma) y se guarda con clave estable: una partida terminada no se vuelve a pedir. Desde #1394 guarda también autor, asistentes y posición de cada baja (y si una torre dañó a la víctima), el segundo de cada placa, las larvas tomadas y las torres de calle que caen (equipo, línea y nivel). Desde #1329 guarda también el detalle por participante del plan 42 (abajo). Una caché anterior a #1113 (sin el oro por equipo), a #1329 (sin ese detalle) o a #1394 (sin bajas, larvas ni torres) se detecta como vieja y esa página se vuelve a pedir y se sustituye; con `--offline` es un error. Las timelines de 2026 se pidieron de nuevo con `--through 2026-12-06`, la misma lista de partidas de antes. La lista de partidas guarda también el `GameId` de Leaguepedia, para unir cada timeline con los jugadores del snapshot. La lista de partidas lleva el día UTC (`--through`, hoy por defecto), así que cambia a diario.
- **Actualización semanal (#1415).** El [workflow](../../.github/workflows/data-snapshot.yml) ejecuta `data:timelines` entre `data:snapshot` y `data:content`. Las 1.721 timelines de 2026 requieren unos 58 min en frío (2 s por partida y 11 s por página de índice). El paso dispone de 90 min y el job de 150.
- **Recuperación.** Si falla o agota su tiempo, el workflow restaura todos los agregados publicados, incluidos los `pro-*.json`, y avisa en el resumen y en el PR. Siempre que crece la caché, guarda las páginas completas para reanudar la descarga. Las referencias de la simulación (`timelines.json` y `pro-*.json`) no cambian en el PR semanal: se actualizan a mano en un PR `sim:`, que sube `SIM_VERSION` y recalibra.
- **Medidas:** vivos al tomar barón, inhibidor y torre (K19); conversión de una pelea en objetivo en 60 s según el margen de bajas, con peleas de bajas separadas por 15 s como máximo (K20); peleas desde el 25:00 con 4 o más bajas que cierran la partida en 60 s y perdedor con 3 o más muertos al caer el nexo (K21); tiempos de muerte P10, P50 y P90 con el nivel de cada jugador al morir (K22). La fórmula es la de la wiki y se calcula con la misma función que la simulación (`respawnTime` de `packages/core/match/death-timer.ts`, con `rules.deathTimer`; #654). Segundo del primer dragón y del primer barón (P10, P50 y P90, sobre las partidas en que cayeron) y partidas con alma y con anciano (K35, #902). Tiempo que cada dragón está vivo antes de caer, desde que sale (o reaparece 300 s después del anterior) hasta que cae o acaba la partida, con el primero aparte del resto y hasta el alma, y la probabilidad de que caiga en un minuto vivo sin una pelea ganada antes, `1 − exp(−tomas × 60 / segundos)` (K35, #1197 y #1347), sin los 60 s tras la última muerte de cada pelea ganada (la ventana de K20). `censored` es lo que queda fuera: las tomas de los dos equipos en esas ventanas y los segundos que el dragón está vivo en ellas, cada uno una sola vez aunque se solapen. `converted` son, de esas tomas, las del ganador de la pelea, que la simulación suma aparte. La caché no distingue el anciano: es el dragón que cae después de que un equipo tenga el alma, porque desde entonces no salen dragones elementales. **Presión de línea** (plan 34, N20): por jugador, la ventaja media de oro en el minuto 14 frente a su rival de línea (peso 0,6) y las placas medias que su equipo toma en su línea (0,4; bot y support comparten la de abajo y la jungla cuenta las tres), cada una en percentil de rol y liga con 12 partidas previas hacia la mitad (`shrunkPercentile`). Los participantes 1 a 5 son el lado azul en orden top, jungla, mid, bot y support, como en la curva de nivel. Se saltan las partidas sin fotograma del minuto 14 y las que no están en el snapshot. La curva es la mediana de nivel en décimas mientras queden 30 partidas; en 2026 el nivel llega a 20, y la fórmula de muerte usa el valor del nivel 18 para 19 y 20 (la tabla de la wiki acaba ahí).
- **Ritmo y oro (`pace`, plan 38, #1113):** solo agregados, ninguna partida. Oro por equipo en el minuto 5, 10, ... (mientras lo alcanzan 30 partidas) y en el último fotograma, P10, P50 y P90 de los dos equipos juntos, del ganador y del perdedor. Torres e inhibidores por partida (por 100 partidas) en tramos de 5 min, el último abierto desde el 35. Torres por partida (P10, P50 y P90) y torres del ganador y del perdedor por 100 partidas. Segundo de la primera torre y del primer inhibidor, y segundos desde el primer inhibidor del ganador hasta el final (P10, P50 y P90, sobre las partidas en que hubo). Lo usa el informe de diagnóstico de la calibración (#1114). **Remontadas (`comebacks`, K4, #1672):** partidas con los equipos separados por 3.000 o más de oro total en el fotograma del 20:00, y cuántas gana el que va por detrás.
- **Caída del nexo (K38, plan 36):** vivos de cada lado en el segundo de `GAME_END`, con el mismo tiempo de muerte. La banda es el % de partidas en que el ganador tiene menos vivos que el perdedor; como informe, el ganador con 3 o menos frente a 4 o más, y el perdedor con los 5 vivos y ninguna muerte en los últimos 60 s. Son techos del backdoor: incluyen carreras de bases y rendiciones.
- **Cierre y peleas tardías (plan 39, #1217):** solo agregados. **K44, forma de las peleas** (la pelea de K20), por el tramo de su primera muerte (14:00 a 25:00 y desde 25:00): peleas por 100 minutos de partida en el tramo y % de limpias (un lado no pierde a nadie), intercambios (los dos pierden, en distinto número), igualadas (los dos pierden lo mismo) y con 4+ y 5+ muertos en el lado que más pierde. **K45, línea del nexo:** segundos del último inhibidor del ganador al nexo cuando entre medias solo caen dos torres del ganador (las del nexo) y nada más; P10, P50 y P90 en total y por duración (menos de 25, 25–29, 30–34, 35–39 y 40+ min). **K46, final con la base defendida:** % de partidas con 0, 1, 2, 3, 4 y 5 muertos del perdedor al caer el nexo, con el tiempo de muerte de K38.
- **Ritmo de la base (`base`, plan 39 §9, #1220):** referencias, no bandas; solo agregados. **Torres por minuto** del 14 al 25 (cada minuto de mm:00 a mm:59), por 100 partidas que llegan a ese minuto, de los dos equipos y del ganador; cuenta todas las torres, porque la caché no distingue las de calle (antes del 25 casi no caen torres del nexo). **Torres del ganador** antes de los minutos 20, 22 y 25: P25, P50 y P75 sobre las partidas que llegan. **Barón:** barones por 100 partidas y % de barones tras los que su equipo toma un inhibidor o gana en los 180 s siguientes (lo que dura el buff). **Línea del nexo por tramos**, en las partidas de K45: segundos del último inhibidor a la 1.ª torre del nexo, de la 1.ª a la 2.ª y de la 2.ª al nexo (P10, P50 y P90). **Primer inhibidor del ganador:** % de partidas con 0 a 5 defensores vivos (tiempo de muerte de K38) y, para cada número, % que acaba en 30 y en 60 s.

- **Barón (`k35.baron`, #1254):** reparto de partidas por número de barones. `won` (#1982): las peleas ganadas con el barón libre (una sola muerte, o dos o más) y los barones que toma su ganador en los 60 s siguientes, cada barón una vez, para la última de ellas.
- **Peleas de cinco contra cinco (`k10`, #1898):** las peleas de dos o más muertes desde el 14:00 que empiezan con los diez vivos, sin las de la jungla antes del 20:00: su suma y la de sus cuadrados por liga, para la media por partida y su error. Y cuántas de todas las peleas desde el 14:00 (`zones`) tienen su primera muerte en un cuadrante de jungla.
- **Persecuciones (`k26.chases`, #1983):** las peleas desde el 14:00 que su ganador empieza con dos vivos más, o con tres o más, y al menos dos rivales en pie: cuántas hay y en cuántas mata a dos o más.
- **Variedad de jugadas (`variety`, plan 45, #1394):** solo agregados, ninguna partida. Por partida, en total por 100 partidas y P10, P50 y P90: **momentos de bajas** (la pelea de K20) en toda la partida y antes del 14:00 (K62); **momentos de una sola muerte** antes y desde el 14:00, con el rol y la zona de la víctima de estos últimos, las cazadas (K63, K64); **bajas de gank**: un rival de línea muerto en una línea antes del 14:00 con el jungla del otro equipo como autor o asistente (K65); **placas** por partida y por 100 partidas en tramos de 5 min (K66); **larvas** tomadas por 100 partidas y % de partidas con todas para un equipo, repartidas o ninguna (K67); **dives**: defensores muertos al alcance (900 unidades) de una torre exterior o interior suya en pie, en toda la partida y antes del 14:00, y atacantes muertos con daño de torre junto a una torre en pie del otro equipo, con la cuota de los primeros (K68); **invasiones**: bajas en la jungla de la víctima antes del 14:00 y muertes a nivel 1 (K69); **roams**: bajas antes del 14:00 con el mid en top o bot, o con el apoyo en top o mid (K70). Las zonas salen de la posición con límites aproximados del mapa (`timeline-zones.ts`); las torres, de sus posiciones reales en las timelines.
- **Asedios (`pro-plays.json`, `sieges`, plan 45, E3, #1397):** solo agregados. Un asedio son las placas que un equipo quita a una torre de calle, cada una a 30 s o menos de la anterior, desde el 15:00, sin que la torre caiga (en 2026 la última placa cae con la torre: ese grupo es de la torre). Por tramo (desde el 15:00, 20:00, 25:00, 30:00 y 35:00): asedios y segundos que la calle de un equipo tuvo una torre en pie. Asedios con 1, 2, 3 y 4 o más placas. **Pokes:** asedios seguidos en 90 s del objetivo de un foso junto a su calle (dragón: bot y mid; barón y heraldo: top y mid), y cuántos tomó el equipo que asediaba.
- **Dives (`pro-plays.json`, `dives`, plan 45, E4, #1398):** solo agregados. Baja de dive y muerte de atacante como en `variety` (K68). **Jugadas de dive:** esas bajas y muertes a 15 s o menos, sin el jungla del equipo que bucea (ni de autor o asistente ni como el atacante muerto) y sin otras muertes en su momento. Por fase (del 2:00 al 14:00 y desde el 14:00): jugadas y segundos que la calle de un equipo tuvo en pie su torre exterior o interior. Jugadas que el atacante solo ganó, con muertes de los dos lados y que solo perdió. **Bajas bajo torre fuera de esas jugadas**, por tipo (gank; antes del 14:00, peleas fuera de las líneas y el resto; desde el 14:00, cazadas y peleas): bajas de dive y bajas del lado que perdió el momento con su torre exterior o interior en pie en la línea de la baja (en cualquiera, fuera de las líneas).
- **Invasiones (`pro-plays.json`, `invades`, plan 45, E5, #1399):** solo agregados. **Bajas sueltas** (la única muerte de su momento) en la jungla de la víctima del 2:00 al 14:00, por minuto de la partida, con víctimas y autores por rol (una ejecución no tiene autor). **Muertes a nivel 1**, en cualquier sitio, por el rol de la víctima, y partidas con alguna.
- **Roams (`pro-plays.json`, `roams`, plan 45, E6, #1400):** solo agregados, del 2:00 al 14:00 por línea (top, mid, bot). **Jugadas de roam:** momentos con una baja en otra línea con el mid (top o bot) o el apoyo (top o mid) del autor y sin su jungla; **situaciones:** las bajas de esa línea sin su roamer. Roamer de las jugadas de top, autores por rol, víctimas por línea (de los momentos de 2 o más muertes) y la tasa de cada tipo del campeón del mid y del apoyo frente a la del rol, por 100, con los picks de las instantáneas de liga y `champions/champions.json` (100 con menos de 100 partidas de equipo).
- **Bajas de línea (`pro-plays.json`, `laneKills`, #540):** solo agregados. Bajas del 2:00 al 14:00 en las que la víctima, el autor y todos los asistentes son de la misma línea: top, mid y bot (ADC y apoyo). Cuenta por el rol de los que participan, no por dónde cae la víctima. Las ejecuciones no cuentan.
- **Bajas especiales (`kills`, K24 a K27, #540 y #1927):** solo agregados. `unassisted`: bajas sin asistencias de un top o un mid, en cualquier momento y sitio. `shutdowns`: bajas a quien llevaba 3 o más sin morir, y % de partidas con alguna. Usa la regla de la simulación (`spreeBounty`) y no el `shutdownBounty` de Riot, que también paga por oro. `aces`: bajas de un rival que dejan muertos a los cinco de un lado en ese segundo, y % de partidas con alguno. Como el resumen no trae las reapariciones, cada muerte dura lo que da la fórmula de la simulación con el nivel y el minuto. `streaks`: % de partidas en las que alguien llega a 5 y a 7 bajas sin morir. `weights.kills`: cuántas veces más remata la siguiente baja de su equipo quien lleva de 0 a 7 o más, por 1.000 y frente a quien no lleva ninguna; la cuenta sube tras cada baja, también dentro de una pelea. `weights.shares`: la cuota de las bajas de cada rol, por 10.000, sin descontar nada. La simulación se compara con los dos en los mismos términos.
- **Torres de calle (`pro-towers.json`, `laneTowers`, #1478):** solo agregados, en su propio fichero (menos de 1.000 caracteres). Para las exteriores (expuestas desde el inicio) y las interiores (expuestas desde que cae la exterior de su calle), cuántas caen y los segundos que pasan expuestas en cada tramo de 5 min desde el 15:00; el último tramo, desde el 35:00, queda abierto.
- **Placas antes del 15:00 (`pro-plates.json`, #2028):** solo agregados, en su propio fichero, con mid aparte de top y bot. Una tanda son las placas que un equipo quita a una exterior, cada una a 30 s o menos de la anterior; la quinta cae con la torre. `rate`: por tramo (desde el 2:00, 5:00, 8:00, 11:00 y 14:00) y placas ya quitadas (0 a 4), las tandas y los segundos que una torre estuvo así. `plates`: cuántas de esas tandas quitaron 1, 2... placas, por tramo (2:00, 11:00 y 14:00) y placas ya quitadas.
- **Base e inhibidores (`pro-towers.json`, #1848):** solo agregados. `baseTurretChain`: torres de base seguidas de un inhibidor en 15 s y todas las que cayeron, en los 60 s tras una pelea ganada y en el resto. `inhibitorFights`: peleas de dos o más muertes en los 30 s tras caer un inhibidor desde el 25:00 con sus defensores vivos, y los segundos mirados. `openBaseDelays`: en las peleas ganadas con la base rival abierta, segundos hasta el primer objetivo, en tramos de 5 s hasta 60.
- **Asedios a la base (`pro-base.json`, #1951):** solo agregados, en su propio fichero (menos de 2.000 caracteres). «Ventaja» es tener dos defensores vivos como mucho, o tres con dos jugadores más. `baseWithoutReach`: torres de base tomadas desde el 20:00 hasta el primer inhibidor sin ventaja ni barón, por calles abiertas (1, 2 o 3), los segundos que estuvieron expuestas y a cuántas siguió ese inhibidor en 15 s. `baronSieges`: primeros inhibidores con barón desde 30 s después de tomarlo, por calles abiertas, sin ventaja y con ella. `baronTowers` (#2027): con el barón desde 30 s después de tomarlo, torres exteriores e interiores tomadas sin ventaja por segundo expuestas (las interiores, con 0, 1 y 2 calles abiertas, y aparte desde el 20:00, el 25:00 y el 30:00, sin ventaja y con ella) y peleas ganadas de dos o más muertes a las que siguen una torre interior en 60 s, o dos. `nexusSieges`: un asedio al nexo empieza con una torre del nexo sin otra en los 60 s antes; cuántos empiezan sin ventaja por segundo con la base abierta (3, 4 y 5 defensores, sin barón y con él), cuántos traen una pelea en 30 s y cuántos acaban la partida en 60 s tras ganarla, sin pelea o con ventaja (si le dura 14 s más o menos). `pits`: barones y ancianos tomados mientras quien ganó una pelea tiene más vivos, con la base rival abierta o cerrada. `stolenBarons` (#1924): de los barones que caen en ese momento con el jungla rival vivo desde que acabó la pelea, cuántos se lleva el rival. Riot no marca los robos: en inferioridad y tras perder la pelea, se cuenta como uno. `outerWithoutReach` (#2005): torres exteriores tomadas sin ventaja ni barón y los segundos que estuvieron en pie, desde el 15:00, el 20:00 y el 25:00.
- **Cómo se toma el barón (`pro-barons.json`, #2005):** solo agregados, en su propio fichero (menos de 2.000 caracteres). Cada barón cuenta una vez, como mucho (#2073): es de la última elección de los 60 s de antes o, si no hay ninguna, de `quiet`. Elige el lado que, con el barón libre, gana una pelea de equipo o hace una baja suelta y queda con más vivos en la última muerte. Una baja suelta en el minuto de una de esas peleas es parte de ella, la haga quien la haga. Si el barón lo toma el otro lado, no cuenta para nadie (59 de 2.402). `fights`: las peleas de equipo que eligen con la base rival cerrada, y en cuántas lo toma su ganador; por ventaja (1, 2 y 3 o más) y, el primero, por tramo (20:00, 21:00, 24:00, 25:00 y 30:00). Quedan fuera las que acaban la partida en esos 60 s sin él. `quiet`: barones y segundos libres fuera de los 60 s de toda elección (#1982, #2073); los siguientes barones, hasta el 30:00 y desde ahí. `gold.quiet` (#2069): cuánto pesa el oro (logit por cada 1 % de ventaja, el de la última marca de 5 minutos sobre el de los dos) en quién se lleva uno de esos, el primer barón aparte de los siguientes. `sameTeam`: segundos barones que son del equipo del primero, y todos. `holder` (#2069): las peleas con ganador y dos muertes o más mientras un equipo tiene el barón, de 16 a 180 s después de tomarlo. `edge` es cuánto suma tenerlo (logit por 10.000) con el oro igualado y los mismos vivos, y `perPercent`, cuánto suma cada 1 % de ventaja de oro.
- **Qué se hace con lo ganado (`pro-leads.json`, #2073):** solo agregados, en su propio fichero (menos de 2.000 caracteres). `closings`: de las peleas ganadas de dos o más muertes desde el 25:00 y desde el 30:00, con dos jugadores más vivos o más, sin ningún inhibidor rival caído y con una torre exterior rival caída, cuántas acaban la partida en 60 s; por vivos de más (2, 3 y 4 o más) y calles abiertas (de 0 a 3), ajustado con un efecto por cada cosa, porque hay casillas con pocas peleas. `perSecondBp` es por cuánto se multiplican las opciones de acabar (por 10.000) con cada segundo por encima de 40 que le queda al tercer caído del rival. `closingDefenders`: en las que acaban, cuántos defensores mueren entre la pelea y el nexo (de 0 a todos), por cuántos había al caer la primera torre del nexo, vivos o muertos desde la pelea. `firstInhibitors` e `innerTowers`: primeros inhibidores con ventaja y torres interiores con ella y sin ella, sin el barón y por segundo expuestos; quedan fuera los 60 s de las peleas que acaban la partida. `baronAfterFight`: cuánto sube tomar el primer barón tras una pelea ganada con cada 1 % de oro de ventaja, sobre las casillas de `fights` de `pro-barons.json`. `baronAfterPick`: de las bajas sueltas que eligen (como en `pro-barons.json`), en cuántas lo toma ese lado en 60 s, aunque el rival mate después a uno o ya estén igualados. `first` y `later` van por tramo, `seconds` son los decenios en que cae, `gold` es por cuánto se multiplican las opciones con el oro igualado (`levelBp`) y con cada 1 % de ventaja (`perPercentBp`), y `junglerBp`, con el jungla rival muerto. `elder`: lo que suma el anciano en una pelea (logit), con el barón, el oro, los vivos y el alma aparte.
- **Peleas por fase (`pro-fights.json`, `scores`, #1471):** solo agregados, en su propio fichero (menos de 1.000 caracteres). Las peleas de dos o más muertes desde el 14:00 (los momentos de K20), por el segundo de su primera muerte: hasta el 25:00 y desde el 25:00. En cada tramo, por las muertes del lado que perdió más (1 a 5) y las del otro (0 a tantas): un empate cuenta en la diagonal. Sumadas, son `trades` sin sus muertes sueltas (1–0); como en `trades`, queda fuera un lado con más de 5 muertes (un respawn dentro de la pelea). `rate` (#2005): esas peleas y los segundos jugados desde el 14:00, el 22:00 y el 28:00: contadas cada dos minutos, su ritmo no cambia dentro de cada tramo.
- **Minuto de las jugadas tempranas (`pro-early.json`, #1301):** solo agregados, en su propio fichero. Por minuto, del 2:00 al 13:59: las muertes (`deaths`), los momentos con una baja de gank (`ganks`, K65), las escaramuzas de `earlyTrades` (`skirmishes`) y las bajas de línea de `laneKills`, las tres líneas juntas (`laneKills`).
- **Peso del oro por minuto (`pro-gold.json`, #1301):** solo agregados, en su propio fichero (menos de 1.000 caracteres). Cuánto suben las opciones de llevarse una disputa (logit por 10.000) con cada 1 % de ventaja de oro en la última marca de 5 minutos, sin contar el nivel de los equipos. `fight`: peleas de dos o más muertes con ganador; `siege`: placas y torres; `objective`: dragones, larvas y barones. Del 5:00 al 15:00, del 15:00 al 20:00 y desde el 15:00, con cuántas disputas (`takes`) cada una. `matched`: partidas con los dos equipos conocidos. El núcleo no lo lee: de aquí sale `EARLY_WEIGHT` ([plan 08](../../docs/plans/08-simulacion-de-partida.md#el-oro-pesa-menos-antes-del-2000-1301)).
- **Respuestas a los ganks (`pro-ganks.json`, `gankTrades`, plan 45, #1535):** solo agregados, en su propio fichero (con su contrato y su límite de tamaño) para que `pro-plays.json` no pase de 6.000 caracteres. El campo `firstBot` cuenta al ADC y al apoyo cuando son la primera víctima de K65 en un momento de bot, también si hubo roam. El resto describe momentos de gank (muertes separadas por 15 s o menos con alguna baja de K65) sin baja de roam, por bajas del lado cazado y del que gankea; el rol de las demás muertes de cada lado por línea del gank y rol de su primera víctima, y dónde caen desde el lado de la víctima (línea, río, foso, jungla propia o rival).

### Estadísticas de la temporada anterior (plan 42, #1329)

`pnpm data:timelines` escribe dos ficheros más, con una línea por fila como `lane-pressure.json`. Son **solo sumas** por jugador o equipo, nunca una fila por partida ni un id de partida. Cubren a todos los jugadores con partidas en las seis ligas, también a los que ya no están en el contenido.

| Fichero | Clave | Qué suma |
| --- | --- | --- |
| `player-stats.json` | liga, jugador y rol | Las claves de `StatSums` (`packages/contracts/stats.ts`, #1330): K/D/A, oro, daño, visión y totales del equipo de los marcadores; CS de los marcadores (`csGames`); daño recibido, solo kills, primera sangre y diferencias a 10 y 15 min de las timelines (`detailedGames`); guardianes de las timelines que los traen, con su propia muestra (`wardGames`, `wardSeconds`) |
| `team-stats.json` | liga y equipo | Las claves de `TeamStatSums`: partidas, victorias, segundos; primeras (sangre, torre, dragón, heraldo y Barón) de las timelines; dragones de cada lado de `ScoreboardGames` (`Team1Dragons`, `Team2Dragons`, también en LPL; `dragonGames`) |

- **Detalle de cada timeline:** oro, CS (súbditos más jungla) y experiencia de cada participante en el primer fotograma desde las 10:00 y las 15:00 (nada si la partida acaba antes); CS del último fotograma; `WARD_PLACED`, `WARD_KILL` y guardianes de control puestos, solo de guardianes (`YELLOW_TRINKET`, `SIGHT_WARD`, `CONTROL_WARD` y `BLUE_TRINKET`; sin setas de Teemo ni `UNDEFINED`) y con dueño (`creatorId` o `killerId` distinto de 0); `damageStats.totalDamageTaken` del último fotograma. La primera sangre (autor y asistentes de la primera baja) y las solo kills (bajas sin asistentes) salen de las bajas del resumen (#1394), no de un detalle aparte. Las pausas no cambian nada.
- **Quién jugó cada rol:** los participantes 1 a 5 son el lado azul y 6 a 10 el rojo, normalmente en orden de rol. Cada lado se comprueba con el CS del marcador (2 de margen): si no cuadra, se recoloca por CS cuando solo hay una forma; si no, ese lado se queda sin detalle de timeline y su rival sin diferencias a 10 y 15 min. `pnpm data:timelines` imprime cuántos lados se recolocaron y cuántos se descartaron.
- **Primera sangre:** la primera baja con un campeón como autor. Si fue una ejecución, nadie la cuenta: ni el equipo ni sus asistentes.
- **Diferencias a 10 y 15 min:** la marca de las 15:00 solo cuenta si cuenta la de las 10:00, así que `games15` ≤ `games10`.
- **Totales del equipo:** suman todas sus líneas del marcador, también las que no tienen rol.
- **LPL:** sin timelines, así que sus contadores de timeline quedan a 0; tiene las básicas, el CS y los dragones.
- **Referencia por rol en `timelines.json` (`roles`, D10):** guardianes puestos, quitados y de control por punto de visión (puntos básicos), para estimar los de una partida simulada, y P10, P50 y P90 de la ventaja de oro a las 15:00 sobre el rival de línea (#1301).
- Los datos de 2026 se generaron con `mise exec -- pnpm data:timelines --offline --through 2026-12-06`, a partir de las 1.721 timelines ya cacheadas y los marcadores publicados de las seis ligas.

## Hechizos de invocador y recarga de definitivas

```sh
mise exec -- pnpm data:summoners [--offline] [--through AAAA-MM-DD]
```

Publica en `packages/core/content/real/summoners.json` (validado con [real-summoners](../../packages/contracts/draft/real-summoners.ts)) lo que necesitan #339 y #374 del [plan 08](../../docs/plans/08-simulacion-de-partida.md):

- **Recargas:** los nueve hechizos de la Grieta (modo `CLASSIC`) de `summoner-spells.json` de CommunityDragon, del parche fijado en [champions.ts](champions.ts). Solo id y recarga en segundos; los iconos no se guardan (la caché guarda esos dos datos, no la respuesta entera). La recarga de Castigo (15 s) es la de su carga.
- **Par habitual por campeón y rol:** de los marcadores de Leaguepedia (`ScoreboardPlayers.SummonerSpells`, CC BY-SA) de las seis ligas de la temporada. La consulta pide solo campeón, rol y hechizos: ninguna partida, equipo ni jugador llega a la caché ni al repo. Se publica el par más usado (`pairGames`) con las partidas del campeón en ese rol (`games`), mínimo 20; empate, el primero por orden alfabético. Se descartan las filas sin par válido y las que rompen la regla de Castigo (solo en jungla, y siempre en jungla). `roleDefaults` es el par más usado por rol, de respaldo para el resto.
- **Caché:** la de los snapshots (`RIFT_LEGENDS_DATA_CACHE`), fuera del repo. Una página de 500 filas cada 11 s; la consulta lleva el día UTC (`--through`, hoy por defecto) y cambia a diario. No está en el workflow semanal.
- **Recarga de la definitiva:** sale de `kits.json` (#340) y se publica como `ultCooldownTenths` (décimas de segundo, rangos 1, 2 y 3; décimas porque Kassadin, Kog'Maw o Teemo las tienen y los hechos solo guardan enteros) en `champions.json`, con `traitSources.ultCooldownTenths`: `source` si viene del juego, `rule` cuando aplica la regla `chargeRecharge` y `estimated` (1.200, 1.000, 800) cuando no hay dato (Udyr, Shyvana, Tahm Kench). **Regla `chargeRecharge`:** si la definitiva usa cargas (`mAmmoRechargeTime`) y una carga tarda más que la espera entre usos, se guarda la recarga de una carga y no esa espera (Teemo 35, 30 y 25 s en vez de 0,3 s; Corki 20 s); Kayn y LeBlanc llevan ese campo para otra cosa y no se tocan. Quedan por debajo de 10 s solo las que cambian de forma o acumulan por diseño (Anivia, Belveth, Elise, Jayce, Kassadin, Kog'Maw, Nidalee, Quinn, Samira, Zoe), listadas en `champions.real.test.ts`.
- **Usos por partida (K29):** las timelines no traen los lanzamientos de hechizos y no se ha medido ninguna otra fuente; K29 sigue como banda estimada.

## Objetos del pro por campeón y rol

```sh
mise exec -- pnpm data:items [--offline] [--through AAAA-MM-DD]
```

Publica en `packages/core/content/real/item-builds.json` (validado con [real-item-builds](../../packages/contracts/draft/real-item-builds.ts)) los objetos que más compran los pros, para que la app dibuje objetos reales en vez de los genéricos ([plan 46](../../docs/plans/46-objetos-reales.md)). La simulación no lo usa y el núcleo no lo importa.

- **Consulta:** la de `data:summoners` ([scoreboards.ts](scoreboards.ts)), con `SP.Items` (inventario final, nombres separados por `;`). Las dos órdenes piden la misma consulta, así que la segunda sale de la caché sin peticiones extra. Solo campeón, rol, hechizos y objetos: ninguna partida, equipo ni jugador llega a la caché ni al repo.
- **Catálogo:** `v1/items.json` de CommunityDragon, del parche fijado en [champions.ts](champions.ts). Solo sirve para pasar nombres a ids y clasificar; la caché guarda id, nombre, receta, categorías y si aplica Heridas graves, sin iconos ni descripciones. El repo solo recibe ids y categorías.
- **Nombre a id:** sin distinguir mayúsculas ni el tipo de apóstrofo; el menor id en tienda por debajo de 100.000 (los duplicados de ARAM y Arena no cuentan). Un nombre sin id se cuenta en `provenance.builds.unmatched`, se lista en la salida y no entra; si más de un 5 % de las filas tienen uno, el comando avisa.
- **Objeto terminado:** sin mejora (`to` vacío), botas desde el segundo nivel y objetos de apoyo terminados. Fuera componentes, consumibles, trinkets y objetos iniciales de línea o jungla (los que no se fabrican desde otro).
- **Categorías** (las 9 de [items.ts](../../packages/core/match/items.ts)): `boots` (`Boots`; unas botas son solo botas, para que un jugador no dibuje dos pares), `crit` (`CriticalStrike`), `fighter` (`Damage` sin crítico), `mage` (`SpellDamage`), `tank` (vida con armadura o resistencia mágica, sin daño), `utility` (`Aura`, objeto de apoyo o regeneración de maná sin daño físico ni crítico), `armor` (`Armor`), `magicResist` (`SpellBlock`) y `antiHeal` (la descripción aplica Heridas graves). Lo que la regla no decide va en [item-manual.ts](item-manual.ts), con la wiki de LoL como fuente.
- **Listas:** por campeón y rol, con 10 partidas o más, los 12 objetos más comprados (empate por id). Por tipo de campeón (`championKind` del núcleo, repetido en `kindOf` y comprobado por un test) y rol, y por rol: todas las filas, los 12 más comprados más los 4 primeros de cada categoría. `champions` lista todos los campeones reales con su tipo.
- **Tamaño:** como máximo 64 KB, lo comprueba un test. Se ejecuta a mano, tras `data:champions`; no está en el workflow semanal. Una página de 500 filas cada 11 s (unos 9 minutos en frío).

## Actualización semanal

El [workflow](../../.github/workflows/data-snapshot.yml) se ejecuta los lunes a las 05:23 UTC y también se puede lanzar desde **Actions → Real data snapshot → Run workflow** en la rama por defecto. Las respuestas crudas viven en `actions/cache` (privada del repositorio, con clave por fecha UTC): no se suben como artefacto ni se commitean, porque los desambiguadores de `Link` pueden incluir nombres reales. Un día nuevo consulta de nuevo la fuente. Si solo cambian las fechas de consulta, se conservan los bytes y la procedencia de la última versión publicada.

El workflow regenera el snapshot, los jugadores, los equipos, el fin de los contratos, los logos, los torneos internacionales y, sin red, los formatos de liga y los estilos regionales que salen de ellos (#1513). Los goldens con contenido real se regeneran a mano en el PR (`pnpm goldens:update`). Si cambia algún fichero, abre o actualiza el PR de `chore/data-snapshot`. El resumen compara con la rama por defecto y avisa del cambio de temporada. Incluye fichajes, equipos nuevos, campeones nuevos en las partidas y recuentos por liga. La revisión y la fusión son manuales.

En **Settings → Actions → General**, el repositorio debe permitir que GitHub Actions cree pull requests. El CI de ese PR queda en espera y se [aprueba a mano](../../scripts/README.md#ci-de-los-pr-automáticos).

## Campeones reales

```sh
mise exec -- pnpm data:champions [--offline] [--prior-games <n>] [--cache-dir <ruta>]
```

Lee los snapshots de las seis ligas y el `champion-summary.json` de CommunityDragon (parche fijado en [champions.ts](champions.ts), solo ids, claves y clases). Descarga además los datos de juego de cada campeón (`characters/<id>/<id>.bin.json` y `lol.stringtable.json`, a la subcarpeta `kits` de la caché; ver [rasgos desde los datos del juego](../../docs/plans/11-datos-reales.md#rasgos-desde-los-datos-del-juego-340)). Escribe `champions.json`, `matchups.json`, `counters.json`, `synergies.json`, `kits.json`, `traits.json` y `provenance.json` en `packages/core/content/real/champions/`. Sin caché de los kits en modo offline, los rasgos pasan a estimados y la procedencia lo registra. `--prior-games` fija cuántas partidas dan el mismo peso al kit y a los resultados pro (20 por defecto).

El tier es relativo a cada rol (#401): se ordena por la presencia con su prior y se reparte por cupos (S+ 3 %, S 8 %, A 17 %, B 27 %, C 30 %, D 15 %); con menos de 8 picks ponderados en el rol, como máximo B: cede su plaza por encima de B al siguiente con muestra, así que los cupos se cumplen. Junto al tier se publica `power` (#992): la puntuación de presencia en punto fijo (10.000 = 100 %), ajustada por los mínimos puntos necesarios para que ordenarla por cupos (empates por id) dé exactamente el tier publicado y conserve el orden dentro de cada tier. Las vistas del draft solo muestran el tier. Aprovecha dos temporadas anteriores con agregados de Cargo en la subcarpeta `history` de la caché. En modo offline el catálogo es obligatorio. Si faltan agregados históricos, el comando avisa, registra los años que faltan en la procedencia y genera con las temporadas disponibles. Las reglas, la mezcla y los mínimos de cobertura están en el [plan 11](../../docs/plans/11-datos-reales.md#base-de-reglas-y-mezcla-con-los-datos-pro-321).

## Estilos regionales

```sh
mise exec -- pnpm data:region-styles
```

Sin red: lee los snapshots de las seis ligas y `champions/champions.json` y escribe `packages/core/content/real/region-styles.json` (validado con [region-styles](../../packages/contracts/meta/region-styles.ts)), con la procedencia CC BY-SA del snapshot. Es el estilo regional del [plan 18](../../docs/plans/18-meta-y-parches.md); dos ejecuciones dan los mismos bytes y un test comprueba que el fichero del repo está al día. Los sesgos van en punto fijo y ninguno pasa de `regionCap` (10.000).

| Sesgo | Cómo se mide |
| --- | --- |
| Campeón y rol | Presencia en la liga (picks en el rol más vetos repartidos por su reparto de roles) frente a la media de las seis. Se compara su **puesto** en el rol, en pasos de tier con fracción (un puesto dentro de un tier es una fracción de paso). Se encoge con `n / (n + 20)`, donde `n` es lo que la liga lo juega o, si es más, lo que lo jugaría con la media: no jugarlo también cuenta. Solo se publican los distintos de 0. Lo que ya es lo mejor de su rol en la media no puede leerse más alto (Nautilus en la LEC) |
| Identidad | Identidad principal de cada draft con el detector del plan 08 (`detectIdentities`). Sesgo = desviación relativa de su cuota frente a la media, encogida igual. Una identidad que ninguna liga juega no se publica |
| Curva de poder | 0 salvo que las kills por minuto de la liga se alejen de la media un 10 % o más; entonces early y late en sentidos opuestos. En 2026 todas quedan en 0 (0,79 a 0,91 kills por minuto) |

Una segunda división hereda el estilo de su región (`leagues`); el contenido ficticio y las ligas desconocidas son neutros ([`regionStyleFor`](../../packages/core/meta/region-style.ts)).

## Edad de los jugadores

`pnpm data:snapshot` pide `Players.Birthdate` en las mismas consultas de nacionalidad y escribe `packages/core/content/real/birthdates.json` (id y fecha, con procedencia). `data:content` la publica como `birthDate` en `players.json`: `AAAA-MM-DD` o solo `AAAA`. Leaguepedia guarda el año suelto como 1 de enero, así que esa fecha se publica como año. Fechas imposibles o fuera de 1960-2020 se descartan. La edad se calcula en el juego con la fecha del juego ([`ageOn`](../../packages/contracts/age.ts)), no con el reloj.

## Detalle movido del registro de decisiones

Detalle de implementación y cifras que estaban en el [registro de decisiones](../../docs/decisions/README.md) hasta el 28-11-2026 (#658). La decisión vigente sigue en el registro; aquí queda el detalle.

### Registro: Timelines de Riot desde Leaguepedia, solo agregados (#527)

2026-11-25. **Timelines de Riot desde Leaguepedia, solo agregados** (#527, plan 08 #523): `pnpm data:timelines` lee las páginas `V5 data:<id>/Timeline` de LCK, LEC, LCS, LCP y CBLOL (LPL no tiene) y publica en `timelines.json` las bandas K19 a K22 y la curva de nivel por rol y minuto; nunca datos por partida. Caché fuera del repo con clave estable, una página cada 2 s y agente genérico. Aparece en Ajustes > Créditos (tarjeta de Leaguepedia)

Fuente: [pipeline](README.md#timelines-de-partida), [plan 08](../../docs/plans/08-simulacion-de-partida.md), [#527](https://github.com/nbfrodri/riftlegends/issues/527).

### Registro: Nada de jugadores de relleno en los datos reales (#562)

2026-11-25. **Nada de jugadores de relleno en los datos reales** (#562): si un equipo se queda sin nadie en un rol porque su titular fichó por otro tras el último split, el snapshot toma a un jugador real de su plantilla actual de Leaguepedia (marcado `noGames`); si no hay nadie, el pipeline falla. Los enlaces que la wiki redirige a otra página (`Van (Kim Seung-hoo)` a `Van1`) son la misma persona, y la nacionalidad se cruza también por esa página de destino. Un guard sobre los datos publicados exige cinco titulares reales por equipo y nacionalidad en todos

Fuente: [pipeline](README.md#nacionalidad), [#562](https://github.com/nbfrodri/riftlegends/issues/562).

El 30-11-2026 (#785, aprobado por el usuario) cambia el final: sin nadie en la plantilla actual, el hueco lo cubre el agente libre que lo ocupaba en el snapshot publicado; si sigue vacío, solo esa liga conserva su fichero y el workflow avisa en el resumen y en el PR. Motivo: en pretemporada Oh My God (support) y Ultra Prime (ADC) se quedaron sin nadie en ninguna fuente y el snapshot entero dejaba de actualizarse.

### Registro: Enfriamiento de la definitiva y hechizos de invocador como datos (#622)

2026-11-27. **Enfriamiento de la definitiva y hechizos de invocador como datos** (#622): `ultCooldownTenths` por rango en cada campeón, en décimas de segundo porque los hechos solo guardan enteros (CommunityDragon; 3 estimados y marcados en `traitSources`). **Con cargas** (Teemo, Corki) vale la recarga de una carga y no la espera entre usos: regla `chargeRecharge`, marcada `rule` en `traitSources` (decisión del usuario, 28-11) y `summoners.json` con los 9 hechizos y su enfriamiento (CommunityDragon 16.23), más los pares de hechizos por campeón y rol agregados de los marcadores de Leaguepedia (mínimo 20 partidas, sin datos por partida ni por jugador) y los pares por defecto de cada rol. Solo datos: la simulación aún no los usa, así que no cambia `SIM_VERSION` (los usará #339 y #374). `pnpm data:summoners`

Fuente: [pipeline](README.md), [#622](https://github.com/nbfrodri/riftlegends/issues/622).

### Registro: Trayectoria en los atributos reales

2026-11-22. **Trayectoria en los atributos reales** (#287): `history.json` con 7 años previos (partidas, eventos internacionales, títulos) por consultas agregadas de Cargo, caché de años cerrados con clave estable; sube experiencia, temple, resistencia, constancia y el nivel cierra hasta la mitad de la distancia al techo 94 (atributos ≤ 95), con peso 0,85 por año de antigüedad. Faker pasa de 74 a 82; techo de nivel 94

Fuente: [pipeline](README.md#trayectoria-de-los-jugadores), [plan 11](../../docs/plans/11-datos-reales.md).

### Registro: Edad de los jugadores (#559)

2026-11-25. **Edad de los jugadores** (#559): el pipeline lee `Players.Birthdate` de Leaguepedia junto a las nacionalidades y escribe `birthdates.json`; `players.json` lleva `birthDate` opcional (`AAAA-MM-DD`, o `AAAA` si solo hay año; el 1 de enero de Leaguepedia se trata como solo año). La edad sale de la **fecha del juego** (hoy la del lateral), nunca del reloj del sistema, con la función pura `ageOn` de `packages/contracts/age.ts`. Se ve en la ficha (Base de datos y draft) y en la columna «Edad» ordenable; sin fecha, «—» con tooltip «Edad desconocida». Cobertura real: 376 de 386 jugadores (97 %); el test exige ≥ 90 %

Fuente: [pipeline](README.md#edad-de-los-jugadores), [#559](https://github.com/nbfrodri/riftlegends/issues/559).
