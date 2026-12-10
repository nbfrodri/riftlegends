# Plan 42: invariantes de coherencia con fast-check

- **Estado:** en curso ([#1292](https://github.com/nbfrodri/riftlegends/issues/1292)). Plan corto que pide el issue; su contenido sale del issue.
- **Por qué:** al usuario le preocupan los fallos tontos que no se ven (09-12), como el marcador que rellenaba el hueco del perdedor (#1284).
- **Alcance:** propiedades con datos aleatorios y semilla fija sobre el núcleo, los contratos y los lectores puros del renderer. Lo que solo se ve pintando la interfaz queda fuera: se comprueba en la capa que le da los datos.

## 1. Lista de tests

Cada invariante dice la propiedad, el generador y dónde vive. «Ya cubierto» apunta a una propiedad que ya existía y que este plan no duplica.

### Series y marcadores

| Id | Propiedad | Generador | Dónde |
| --- | --- | --- | --- |
| S1 | En cada momento de la serie, `draft.view.wins[i]` = mapas que ganó `teams[i]` según los `game.finished` | semilla, Bo1/3/5, fearless, lados al azar y orden de equipos invertido o no | `packages/core/draft/consistency.test.ts` (lento) |
| S2 | `series.finished.wins` = victorias por mapa; el ganador es quien llega a las necesarias y hay tantos mapas como victorias sumadas | el mismo | el mismo |
| S3 | El carril del marcador de cada equipo (`winsOf`) = mapas que ganó ese equipo, aunque la serie lo liste segundo | el mismo | `apps/desktop/test/result-consistency.test.ts` (lento) |
| S4 | Ganador mostrado = ganador simulado: `game.finished.winner` = `match.ended.winner` = `readGame().winner` | el mismo | los dos anteriores |

### Estadísticas

| Id | Propiedad | Generador | Dónde |
| --- | --- | --- | --- |
| T1 | K/D/A de cada línea de `match.ended` = bajas, muertes y asistencias que le dan los `match.event` | serie al azar, como S1 | `packages/core/draft/consistency.test.ts` |
| T2 | Cada carril de `series.summary` = línea azul menos línea roja de `match.ended` (rating y oro) | el mismo | el mismo |
| R1 | Las filas del resultado (`readGame`) = las de `match.ended`, con su lado, rol y equipo; CS = el del último mapa | el mismo | `apps/desktop/test/result-consistency.test.ts` |
| R2 | Bajas por lado del resultado = suma de sus filas = muertes del rival; dragones y barones = eventos que ganó cada lado | el mismo | el mismo |
| — | Oro de los cinco = oro del lado; bajas de un equipo = muertes del otro | partidas reales | ya cubierto: `packages/core/match/stats.test.ts` (M4) |

### Competición

| Id | Propiedad | Generador | Dónde |
| --- | --- | --- | --- |
| C1 | Cada serie jugada del calendario tiene dos equipos distintos, un marcador que la cierra según su Bo y su ganador es quien más mapas ganó | semilla de la temporada; dos formatos: liga ficticia (round robin + eliminación simple) y Swiss de 8 + doble eliminación | `packages/core/competition/consistency.test.ts` (lento) |
| C2 | Ningún equipo juega dos veces el mismo día ni dos veces en la misma ronda de una fase | el mismo | el mismo |
| C3 | Cada fila de la clasificación = suma de sus series en la fase (victorias + derrotas = series jugadas, mapas a favor y en contra); victorias totales = derrotas totales; puestos 1..n | el mismo | el mismo |
| C4 | Cuadro: el ganador y el perdedor son los dos equipos del cruce, el marcador es el del calendario, ningún equipo dos veces en una ronda y el campeón es el ganador del último cruce | el mismo | el mismo |
| C5 | Swiss: ningún equipo dos veces en una ronda; su balance = sus series; clasificado o eliminado según el balance | el mismo | el mismo |
| C6 | Plazas: los equipos que entran en el cuadro = los puestos de la tabla que llevan a él; el campeón de la competición = el de su última fase | el mismo | el mismo |
| C7 | Marcador del calendario = ganadores de cada mapa de la serie según `season.matchView` (el registro guardado) | el mismo | el mismo |
| C8 | Registro de picks antes de una serie: victorias y derrotas por campeón suman 5 por lado y mapa de las demás series de la competición, y cada campeón = suma de sus jugadores | el mismo | el mismo |
| — | La clasificación es una permutación con puestos 1..n para cualquier resultado | resultados al azar | ya cubierto: `standings.test.ts` (D7) |
| — | Swiss: cualquier secuencia de resultados empareja y termina | resultados al azar | ya cubierto: `swiss.test.ts` (S7) |

### Carrera y persistencia

| Id | Propiedad | Generador | Dónde |
| --- | --- | --- | --- |
| — | Cerrar y abrir la carrera en puntos al azar juega la temporada como si no se hubiera cerrado | puntos de corte al azar | ya cubierto: `apps/desktop/src/core-host/career-reopen.test.ts` (P2) |
| — | Guardar y leer cualquier estado de una temporada devuelve el mismo estado | orden de juego al azar | ya cubierto: `packages/core/career/saved-season.test.ts` (P5) y `state-json.test.ts` |
| — | Las proyecciones guardadas = un pliegue de todos los hechos, con cualquier secuencia de comandos y reaperturas | comandos al azar | ya cubierto: `packages/persistence/test/projections.test.ts` (R1) |

### Draft

| Id | Propiedad | Generador | Dónde |
| --- | --- | --- | --- |
| D1 | El tablero (`draft.view`) de cada mapa tiene los vetos, elecciones y roles que registraron sus hechos, por equipo y en orden | serie al azar, como S1 | `packages/core/draft/consistency.test.ts` |
| D2 | El resultado del mapa nombra los equipos del tablero en su lado y, por rol, los campeones que el tablero asignó | el mismo | el mismo |
| — | Diez campeones distintos por mapa y fearless respetado | serie al azar | ya cubierto: `packages/core/draft/properties.test.ts` (P1) |

## 2. Diseño

- **Una serie al azar:** `playSeriesSession` (en `packages/core/test/play-series.ts`) juega la serie entera por el dispatcher con decisiones legales sacadas de la semilla y devuelve los hechos y la sesión, para consultar `match.view` y `series.summary`. Acepta el orden de los equipos y da los hechos hasta ese momento a la sonda de cada paso.
- **Una temporada al azar:** `season.create` con la semilla generada y `season.playDay` hasta el final; las comprobaciones leen solo las vistas (`competition.schedule`, `competition.standings`, `competition.bracket`, `season.overview`), como la interfaz.
- **Grupo lento:** los tres ficheros simulan partidas enteras, así que van a los proyectos `*-slow` con `numRuns` acotado (3 temporadas por formato, 30 y 20 series). Sin reloj ni esperas: todo sale de la semilla.
- **Fallos reales:** si una propiedad encuentra uno, no se arregla aquí; se marca con `test.fails` y su issue, dentro del tope del [trinquete](../audits/2026-12-09-fallos-esperados.md).

## 3. Resultado

Ninguna propiedad encontró un fallo, así que no hay `test.fails` nuevos y el tope del trinquete no cambia. Los tres ficheros pasan 3 veces seguidas con la CPU cargada (de 24 a 37 s en total).
