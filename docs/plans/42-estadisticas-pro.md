# Plan 42: estadísticas de pro play y comparador de jugadores

- **Estado:** aprobado por el usuario (10-12-2026), con las respuestas del [§8](#8-decisiones-del-usuario-10-12-2026). Hechos E1 (#1329), E2 (#1330), E3 (#1331), E4 (#1332 y #1374), E5 (#1333), E6 (#1334), E7 (#1335), E8 (#1336), E9 (#1337) y E10 (#1338). La copia de contenido de la carrera guarda la temporada anterior desde el esquema v12. Las carreras anteriores conservan su copia sin estadísticas.
- **Ampliación (26-12):** [GD@15 y solo kills](#10-ampliación-26-12-gd15-y-solo-kills-1301) (#1301).
- **Issue:** #1318. Absorbe la parte de temporada de #1300 y da los datos a #1301.
- **Fase:** 6. E4 entra en la cadena `sim:` de la Fase 3.5 cuando toque. El resto va en paralelo.
- **Depende de:** [plan 08](08-simulacion-de-partida.md) (estadísticas de la partida), [plan 11](11-datos-reales.md) (Leaguepedia), [plan 13](13-persistencia.md) (hechos compactos y proyecciones) y [plan 14](14-carrera.md).

## 1. Objetivo y alcance

El jugador ve las estadísticas que se usan en pro play y compara jugadores con ellas. **Las estadísticas son resultados**: cambian con cada partida simulada. Al empezar la carrera, cada jugador muestra las **reales de la temporada anterior** (Leaguepedia, con atribución). La temporada en curso se llena con las partidas simuladas desde la primera (decisión del usuario del 10-12).

| Entra | Queda fuera |
| --- | --- |
| Ventaja temprana: GD, CSD y XPD a los 10 y 15 min | Estadísticas por campeón en la ficha (ya están ganadas y perdidas, #764) |
| Economía y daño: GPM, CSPM, GOLD %, DPM, DMG % y daño recibido % | Gráficas de evolución por jornada |
| Peleas y visión: KDA, KP %, DTH %, solo kills, participación en primera sangre, VSPM, guardianes puestos y quitados por minuto, guardianes de control | Estadísticas en el panel del draft (no hay sitio, decisión del 02-12) |
| Equipo: % de primera torre, dragón, heraldo y Barón, control de dragones y duración media | Bloque de estadísticas en la página del equipo (después, si se pide) |
| Pestaña «Estadísticas» en la ficha, comparador de 2 a 4 jugadores, rueda de la ficha, tabla de líderes en Base de datos | Percentiles en internacionales (§8, P4) |
| Temporada anterior real desde el pipeline, también fuera de la carrera | Usar estas estadísticas en la partida, el MVP o la forma ([§10](#10-ampliación-26-12-gd15-y-solo-kills-1301)) |

### Criterios de aceptación

- **R1.** Cada línea de jugador de un `match.ended` nuevo guarda:
  - CS;
  - oro, CS y experiencia a las 10:00 y a las 15:00 (no aparecen si el mapa acaba antes de ese minuto);
  - daño recibido;
  - solo kills (si tiene alguna);
  - si mató o asistió en la primera sangre.

  Cada game guarda qué lado hizo la primera torre, el primer dragón, el heraldo y el primer Barón (o ninguno) y los dragones de cada lado. Los valores coinciden con las instantáneas y los eventos del mismo game.
- **R2.** Un `match.ended` antiguo, sin esos campos, se sigue leyendo. Su game cuenta en las estadísticas básicas y no en las que necesitan los campos nuevos.
- **R3.** Un año real con los campos nuevos ocupa 64 MB o menos en `season-size.bench`.
- **R4.** Las proyecciones guardan las sumas de cada estadística por (año, competición, jugador, rol, campeón) y por (año, competición, equipo). Rehacerlas desde los hechos da lo mismo que sumarlas guardado a guardado. `PROJECTIONS_VERSION` pasa a 4.
- **R5.** Cada estadística derivada sale de sus sumas en el núcleo, con enteros: las mismas sumas dan siempre la misma cifra. Su tooltip da la fórmula y la muestra.
- **R6.** El percentil se calcula por rol y liga entre los jugadores con 8 partidas o más (P3), si son al menos 5. Si no, no se muestra y se dice por qué.
- **R7.** Cada jugador con partidas reales en la temporada anterior tiene sus estadísticas reales, con la atribución a Leaguepedia. En LPL, las que salen de las timelines se ven como «—» con su motivo. Sin partidas, «Sin datos».
- **R8.** La temporada anterior queda congelada en la copia del contenido de cada carrera: una actualización de datos no la cambia.
- **R9.** La ficha tiene la pestaña «Estadísticas», con selector de temporada (la anterior real y las de la carrera), cifra y percentil. Cabe sin scroll a 1280×720.
- **R10.** El comparador acepta de 2 a 4 jugadores de cualquier equipo:
  - filas por grupo, con el mejor de cada fila resaltado (sabe qué estadísticas son mejores cuanto más bajas; marca los empates a la precisión visible; excluye SOLO y las cifras con menos de 8 partidas de muestra; exige dos valores válidos);
  - rueda de atributos o percentiles con una franja por jugador;
  - lista para el lector de pantalla;
  - cabe a 1280×720.
- **R11.** Base de datos tiene la pestaña «Líderes»: jugadores por rol, liga y temporada, en grupos de columnas, ordenables, con anchos fijos y virtualizados, sin scroll horizontal a 1280×720. Tiene también una vista de equipos.
- **R12.** Fuera de una carrera, Base de datos y el comparador solo ofrecen la temporada anterior.
- **R13.** Todos los textos están en los catálogos ES y EN.

## 2. Lista de tests

### Contratos (`packages/contracts`)

| # | Comportamiento | Caso límite | R |
| --- | --- | --- | --- |
| C1 | `matchEndedFact` acepta las líneas con los campos nuevos y sin ellos | Un `firstBlood` distinto de `kill`/`assist` se rechaza | R1, R2 |
| C2 | `StatSums` (jugador) y `TeamStatSums` son enteros no negativos, salvo las sumas de diferencias, que llevan signo | `games15 > games` se rechaza | R4, R7 |
| C3 | El contenido real acepta `previousSeason` opcional | Un contenido sin ella sigue siendo válido | R7, R8 |

### Simulación (`packages/core/match`, paso `sim:` E4)

| # | Comportamiento | Caso límite | R |
| --- | --- | --- | --- |
| S1 | `gold10`, `cs10` y `xp10` son el oro, el CS y la experiencia de la instantánea de las 10:00; lo mismo con las 15:00 | Un mapa de 14:59 no tiene campos de 15 | R1 |
| S2 | La diferencia `gold15` contra el rival de rol es igual a `goldDiffAt15` de #1300 con las mismas instantáneas | Lados cambiados entre mapas | R1 |
| S3 | `soloKills` cuenta las bajas del jugador sin asistencias ([PG2](#decisiones-1301)) | 0 no se escribe | R1 |
| S4 | `firstBlood` marca al autor (`kill`) y a sus asistentes (`assist`) de la primera baja con `firstBlood` | Un mapa sin bajas no tiene ninguno | R1 |
| S5 | `firsts` da el lado de la primera torre, el primer dragón, el heraldo y el primer Barón, y `null` si nadie lo tomó | Un mapa sin Barón | R1 |
| S6 | `dragons` por lado cuenta los dragones elementales tomados, sin el anciano | Alma y anciano en el mismo mapa | R1 |
| S7 | El daño recibido es entero y determinista y sale de la duración, el daño del rival, el rol, el tipo de campeón y las muertes; la primera línea recibe más | Un equipo sin muertes | R1 |
| S8 | Golden: con la misma semilla, los mismos bytes; sube `SIM_VERSION` | — | R1 |
| K60 | La cuota de daño recibido por rol (y por tipo con muestra suficiente) cae en P10–P90 del pro (timelines de 2026), con 4.000 partidas por pool | El top del pool de control, como en K6 | R1 |

### Pipeline (`tools/data-pipeline`, E1)

| # | Comportamiento | Caso límite | R |
| --- | --- | --- | --- |
| D1 | El resumen de la timeline guarda por participante oro, CS (súbditos más jungla) y experiencia en los frames de 10:00 y 15:00 | Partida de menos de 15 min: `null` | R7 |
| D2 | Cuenta por participante `WARD_PLACED`, `WARD_KILL` y los `CONTROL_WARD` puestos | Un `creatorId` 0 (sin dueño) no cuenta | R7 |
| D3 | Daño recibido = `damageStats.totalDamageTaken` del último frame | Un frame sin `damageStats` da `null` | R7 |
| D4 | Primera sangre (autor y asistentes), solo kills (baja sin asistentes) y primera torre, dragón, heraldo y Barón por equipo | Pausas (`PAUSE_*`) no mueven nada | R7 |
| D5 | Un resumen de caché con la forma anterior da `StaleCache`, como en #1113 | — | R7 |
| D6 | `player-stats.json`: sumas por (liga, jugador, rol) iguales a recalcularlas desde las líneas y los resúmenes | Un jugador con partidas en dos ligas tiene dos filas | R7 |
| D7 | LPL: estadísticas básicas sí; contadores de timeline a 0 | — | R7 |
| D8 | Guarda: el fichero no tiene ids de partida ni filas por partida | — | R7 |
| D9 | `team-stats.json`: primeras y dragones por equipo; dragones desde `Team1Dragons`/`Team2Dragons` también en LPL | — | R7 |
| D10 | `timelines.json` añade el reparto pro de guardianes por punto de visión, por rol (en bp; P1) y las bandas de GD@15 por rol para #1301 | — | R7 |

### Estadísticas derivadas y percentiles (`packages/core/stats`, E2)

| # | Comportamiento | Caso límite | R |
| --- | --- | --- | --- |
| P1 | Cada fórmula de la tabla del §3.2 da su cifra en enteros (décimas o por 10.000) con redondeo mitad hacia par | Divisor 0: sin cifra (`null`), nunca 0 | R5 |
| P2 | KDA con 0 muertes divide entre 1 | — | R5 |
| P3 | Las estadísticas de 10 y 15 min dividen entre `games10` y `games15`; las detalladas, entre `detailedGames` | Solo games antiguos: `null` | R2, R5 |
| P4 | Propiedad: el percentil está entre 0 y 100 y no depende del orden de la cohorte | Todos iguales: 50 | R6 |
| P5 | Propiedad: subir la cifra de un jugador nunca le baja el percentil; en las inversas (DTH %), al revés | Empates: mismo percentil | R6 |
| P6 | Menos de 8 partidas: `reason: "few-games"`; cohorte de menos de 5: `reason: "small-cohort"` | Exactamente 8 y exactamente 5 sí cuentan | R6 |
| P7 | El mejor de cada fila del comparador sigue la dirección de cada estadística | Daño recibido %: neutra, sin mejor | R10 |

### Proyecciones (`packages/core/career`, `packages/persistence`, E5)

| # | Comportamiento | Caso límite | R |
| --- | --- | --- | --- |
| J1 | Propiedad: partir los hechos en lotes cualesquiera da las mismas filas que plegarlos de una vez | — | R4 |
| J2 | Cada `match.ended` cuenta en la competición del `competition.seriesRecorded` que lo sigue | Serie del usuario y serie de la IA | R4 |
| J3 | Rol por posición en `players` (azul en orden de rol, después rojo) | — | R4 |
| J4 | Un `match.ended` antiguo suma `games` y `seconds`, pero no `detailedGames` | — | R2 |
| J5 | `PROJECTIONS_VERSION` 4: una carrera con la versión 3 rehace las tablas al abrir | Carreras congeladas de `schema-v<N>.sql` (#968) | R4 |
| J6 | `career.playerRecords` (#764) da lo mismo que antes | — | R4 |
| J7 | El draft rápido no cuenta | — | R4 |

### Host y consultas (`apps/desktop/src/core-host`, E6)

| # | Comportamiento | Caso límite | R |
| --- | --- | --- | --- |
| H1 | `career.stats` da, para una temporada y una lista de jugadores, cifras, muestra y percentil | Jugador sin partidas en esa temporada: `null` | R5, R6 |
| H2 | `career.leaders` filtra por rol, liga y temporada y solo da quien tiene el mínimo | Temporada empezada sin nadie con 8 partidas: vacío | R11 |
| H3 | La temporada anterior sale de la copia del contenido de la carrera | Carrera creada antes de E3: «Sin datos» | R8 |
| H4 | Sesión de consulta (fuera de la carrera): solo la temporada anterior, del contenido empaquetado | — | R12 |
| H5 | Lecturas con `WHERE` por año: se cuentan las filas leídas, no el tiempo (sin presupuestos de reloj) | — | R4 |

### UI (`apps/desktop/src/renderer`, E7–E10)

| # | Comportamiento | Caso límite | R |
| --- | --- | --- | --- |
| U1 | La ficha alterna «Atributos» y «Estadísticas»; el selector ofrece «Temporada anterior (2026)» y cada temporada de la carrera | Fuera de la carrera, solo la anterior | R9, R12 |
| U2 | Cada cifra lleva tooltip con fórmula y muestra; el percentil, «Mejor que el 72 % de los ADC de la LCK (10 con 8 partidas o más)» | «Pocas partidas: 3 de 8» | R5, R6 |
| U3 | «Sin datos» si no hay partidas; «—» en LPL con «Sin datos de línea en la LPL» | Regen | R7 |
| U4 | Comparador: añadir y quitar hasta 4; con 1 pide otro | El quinto no se puede añadir. Solo se desplaza el panel de la tabla | R10 |
| U5 | Barra de percentil o atributo en cada celda. Mejor de cada fila con relleno y negrita, nunca con línea inferior ni borde lateral; el lector oye «mejor» | Empate: todos | R10 |
| U6 | Una cuña por área y hasta cuatro medias. Probar cuñas, anillo y filas | Sin percentiles, motivo en la lista | R10 |
| U7 | Líderes: grupos de columnas con un control segmentado, orden por cabecera, anchos fijos, filas virtualizadas; un clic abre la ficha | Lista vacía con texto y botón «Ver la temporada anterior» | R11 |
| U8 | Vista de equipos de Líderes con las estadísticas de equipo | — | R11 |
| U9 | ES y EN: siglas pro iguales en los dos idiomas y nombre completo en el tooltip | — | R13 |
| E2E | A 1280×720, 1366×768 y 1920×1080: ficha, comparador con 4 jugadores y Líderes sin scroll de página ni horizontal | — | R9–R11 |

Todos los tests nuevos se repiten con la CPU cargada antes del PR (regla de tests no intermitentes).

## 3. Diseño

### 3.1 Qué se puede calcular hoy y qué falta

Las series de la IA guardan solo hechos compactos: `match.ended` sí; `match.event` e instantáneas no (plan 13, #726).

| Estadística | Hoy, desde `match.ended` | Falta |
| --- | --- | --- |
| KDA, KP %, DTH %, GPM, GOLD %, DPM, DMG %, VSPM, duración, victorias | Sí (K/D/A, oro, daño, participación, visión, duración, equipo) | — |
| CSPM | No: el CS se recuenta desde los eventos (#1174) | `cs` |
| GD, CSD y XPD a 10 y 15 | No: solo en las instantáneas | `gold10`, `cs10`, `xp10`, `gold15`, `cs15`, `xp15` |
| Solo kills, participación en primera sangre | No: solo en los eventos | `soloKills`, `firstBlood` |
| Daño recibido % | No: la simulación no lo calcula | `damageTaken` (estimado, P2) |
| Guardianes puestos, quitados y de control | No: la simulación solo da la puntuación de visión | `wardsPlaced`, `wardsCleared`, `controlWards` (estimados desde la visión, P1; #1374) |
| Primera torre, dragón, heraldo y Barón; control de dragones | No: solo en los eventos | `firsts`, `dragons` |

### 3.2 Campos nuevos de `match.ended` (E4, sube `SIM_VERSION`)

Todos son opcionales en el contrato («ausentes en registros antiguos»). Claves con nombre, sin tuplas (decisión del 20-11).

```ts
players[i]: {
  …,
  cs, gold10?, cs10?, xp10?, gold15?, cs15?, xp15?,
  damageTaken,
  wardsPlaced, wardsCleared, controlWards,
  soloKills?,                    // bajas sin asistencias, solo si > 0
  firstBlood?: "kill" | "assist",
}
firsts: { tower, dragon, herald, baron }   // "blue" | "red" | null
dragons: { blue, red }
```

- Se guardan valores absolutos, no diferencias: la diferencia sale del rival de rol del mismo hecho, igual que en #1300.
- La experiencia en un minuto se lee del estado al tomar la instantánea de ese minuto. La instantánea `minute: 15` es la de las 15:00, como el frame 15 de Riot.
- **Guardianes** (`wardsOf`, en `vision.ts`): la visión de la partida por el reparto pro del rol (D10), en enteros con redondeo mitad hacia par.
- **Daño recibido** (`damage-taken.ts`): el equipo recibe 16,69 por segundo (súbditos, monstruos y torres) más el 93,2 % del daño que hace el rival. Ese ajuste explica el 95 % de las diferencias entre los 3.406 equipos de las 1.703 partidas de 2026 con timeline y marcador. El total se reparte por la cuota pro del rol y del tipo de campeón, y sube para quien se lleva más muertes de su equipo que la media de su rol. Haber participado en más peleas no añadía nada, así que no cuenta.
- Nada de esto decide un resultado ni gasta azar: con las mismas semillas, 400 partidas (100 por pool) dan los mismos hechos salvo los campos nuevos.
- Las proyecciones ya sumaban estos campos (E5), así que `PROJECTIONS_VERSION` no sube. Las partidas anteriores siguen en «—».

**K60** compara el P10 y el P90 de la cuota de daño recibido con los del pro (`taken-bands.ts`). Por tipo, solo con campeones reales y 100 líneas o más. El top del pool de control se juzga contra los tops carry, como en K6.

El reparto parte de la media pro de cada rol y tipo, así que K60 casi se cumple por construcción:

- **Detecta** un reparto demasiado disperso o una media desplazada en un rol, por ejemplo si en la simulación un rol muere mucho más que en el pro.
- **No detecta** que las muertes dejen de contar (sin su efecto, cada cuota se queda en la media y la banda pasa) ni un total del equipo mal calculado. De eso se ocupan los tests de `damage-taken.test.ts`.

| Rol | Media pro | P10–P90 pro |
| --- | --- | --- |
| Top | 24,3 % | 17,3–31,6 % |
| Jungla | 27,8 % | 21,9–34,1 % |
| Mid | 18,1 % | 12,7–23,9 % |
| ADC | 15,7 % | 11,5–20,2 % |
| Support | 14,2 % | 9,1–19,3 % |

**Coste** (JSON canónico, media de 100 games del pool real):

| Pieza | Bytes por game |
| --- | --- |
| `cs` y las marcas de las 10:00 y las 15:00 | 820 |
| Guardianes | 518 |
| `damageTaken` | 200 |
| `firsts` y `dragons` | 100 |
| `firstBlood` y `soloKills` | 76 |
| **Total** | **≈ 1,7 KB** |

En un año real, `match.ended` pasa de 6,6 a 11,0 MB. El fichero habría llegado a 66,4 MB, por encima del límite de 64, así que en el mismo PR las filas de las series dejan de copiar la línea entera y las series de la IA dejan de guardar lo que nadie lee (#1750): queda en **30,9 MB** ([medidas](13-persistencia.md#lo-que-nadie-lee-1332-1750)).

### 3.3 Sumas y proyecciones (E2, E5)

Un solo tipo, `StatSums`, en `packages/contracts/stats.ts`, para las dos fuentes (la carrera y la temporada anterior real):

| Grupo | Campos |
| --- | --- |
| Base | `games`, `wins`, `seconds`, `kills`, `deaths`, `assists`, `gold`, `damage`, `vision`, `teamKills`, `teamDeaths`, `teamGold`, `teamDamage` |
| CS | `csGames`, `csSeconds`, `cs` (las partidas reales de la LPL tienen CS, pero no timeline) |
| Detalle | `detailedGames`, `detailedSeconds`, `damageTaken`, `teamDamageTaken`, `soloKills`, `firstBloodKills`, `firstBloodAssists` |
| Guardianes | `wardGames`, `wardSeconds`, `wardsPlaced`, `wardsCleared`, `controlWards` (muestra propia: un game simulado sin guardianes no suma) |
| Línea | `games10`, `goldDiff10`, `csDiff10`, `xpDiff10`, `games15`, `goldDiff15`, `csDiff15`, `xpDiff15` |

`TeamStatSums`: `games`, `wins`, `seconds`, `firstBloods`, `firstTowers`, `firstDragons`, `heralds`, `firstBarons`, `dragons`, `dragonsAgainst`, `dragonGames`, `detailedGames`.

- **Pliegue:** `packages/core/stats/sums.ts` suma una línea de `match.ended` a `StatSums`; las filas y los games pendientes van en `packages/core/career/stat-rows.ts`, para que `projections.ts` no pase de 300 líneas.
  - El pliegue no estima nada: los guardianes de un game simulado los estima la simulación desde la visión con el reparto pro del rol (D10) y los escribe en `match.ended` (#1374). En las partidas anteriores a E4, WPM, WCPM y CWPM salen «—».
  - La competición sale del `competition.seriesRecorded` siguiente del mismo lote (J2).
- **Tablas:**
  - `projections_players`: clave `(year, competition, player, role, champion)` y una columna por campo, `WITHOUT ROWID`.
  - `projections_teams` nueva: clave `(year, competition, team)`, `WITHOUT ROWID`.
  - El índice por jugador se mantiene.
  - `PROJECTIONS_VERSION` 4, sin migración: es una caché y se rehace al abrir (medida en el [plan 13](13-persistencia.md#persistencia-packagespersistence-1)).

### 3.4 Estadísticas derivadas (E2, `packages/core/stats/derive.ts`)

Todas se calculan con `idiv` y redondeo mitad hacia par. Las cuotas son proporción de totales (como Oracle's Elixir) y se guardan por 10.000. Las tasas por minuto, en décimas.

| Estadística | Fórmula | Mejor |
| --- | --- | --- |
| GD@10 / @15 | `goldDiff10 / games10` | Alta |
| CSD@10 / @15, XPD@10 / @15 | Igual con CS y experiencia | Alta |
| GPM | `gold × 60 / seconds` | Alta |
| CSPM | `cs × 60 / detailedSeconds` | Alta |
| GOLD % | `gold / teamGold` | Alta |
| DPM | `damage × 60 / seconds` | Alta |
| DMG % | `damage / teamDamage` | Alta |
| Daño recibido % | `damageTaken / teamDamageTaken` | Neutra |
| KDA | `(kills + assists) / max(deaths, 1)` | Alta |
| KP % | `(kills + assists) / teamKills` | Alta |
| DTH % | `deaths / teamDeaths` | Baja |
| Solo kills | Total y `soloKills / detailedGames` | Alta |
| Primera sangre % | `(firstBloodKills + firstBloodAssists) / detailedGames` | Alta |
| VSPM, WPM, WCPM, CWPM | `vision` × 60 / `seconds`; `wardsPlaced`, `wardsCleared`, `controlWards` × 60 / `wardSeconds` | Alta |
| Equipo: FB %, FT %, FD %, heraldo %, FBN % | `first… / detailedGames` | Alta |
| Control de dragones | `dragons / (dragons + dragonsAgainst)` | Alta |
| Duración media | `seconds / games` | Neutra |

**Percentil** (`packages/core/stats/percentile.ts`), sobre la cifra entera que se ve:

`P = idiv(100 × (2 × debajo + iguales − 1), 2 × (n − 1))`

- La cohorte son los jugadores del mismo rol, en la misma liga y temporada, con 8 partidas o más (P3). Hacen falta al menos 5. El primero da 100, el último 0 y si todos empatan, 50.
- En las estadísticas en las que bajo es mejor, se invierte la comparación.
- Las internacionales no cuentan para la liga (P4).
- Comprobado con datos reales (#1634): el 0 de Faker en KP % (59,18 %) y DTH % (21,56 %) es correcto, porque es el último de los 12 mid de la LCK 2026 en las dos (gol.gg también le da el KP más bajo). Lo fija `real-percentiles.test.ts`.

### 3.5 Temporada anterior real (E1, E3)

- **Fuente:** Leaguepedia, como el resto (CC BY-SA, ya en Créditos).
  - Las básicas salen de `ScoreboardPlayers` (campos que ya se piden) y de `ScoreboardGames` (se añaden `Team1Dragons` y `Team2Dragons`).
  - La línea, los guardianes, el daño recibido, la primera sangre, las solo kills y las primeras de equipo salen de las timelines que ya se descargan (`V5 data:…/Timeline`). He comprobado una partida de 2026: trae `WARD_PLACED`, `WARD_KILL` con `wardType`, y `xp`, `totalGold`, `minionsKilled`, `jungleMinionsKilled` y `damageStats.totalDamageTaken` en cada frame.
  - El resumen de la caché cambia de forma, así que las timelines de 2026 se vuelven a pedir (como en #1113).
  - **LPL no tiene timelines:** solo estadísticas básicas y control de dragones.
- **Ficheros:** `packages/core/content/real/player-stats.json` y `team-stats.json`, con una línea por fila como `lane-pressure.json`. Solo sumas por jugador y equipo, nunca filas por partida (D8). Cubren a todos los jugadores con partidas en las seis ligas, también a los que ya no están en el contenido, para que las cohortes estén completas.
- **Contenido:** `PackagedContent.previousSeason = { year, players, teams }`. Va en la copia de cada carrera al crearla, así que queda congelada. Una carrera creada antes no la tiene y muestra «Sin datos». La versión del paquete incluye las estadísticas. La exhibición calcula su versión solo con los datos que usa, así que `season.created` se mantiene y solo cambia `content_version` en la cabecera de los goldens reales (#656).
- **Sin datos:** regens, segundas divisiones y quien no jugó (`noGames`) muestran «Sin datos de la temporada anterior».
- **Temporada en curso:** las cifras salen desde la primera partida y el percentil desde la octava. Nunca se mezclan temporadas en una misma vista.

### 3.6 Consultas (E6)

| Consulta | Sesión | Da |
| --- | --- | --- |
| `career.stats { season, players }` | Carrera | Una línea por jugador, liga y rol de la temporada pedida: partidas, cifras, muestra y percentil (o motivo). Quien no jugó no tiene línea. `season: "previous"` lee la copia del contenido |
| `career.leaders { season, league, role?, view: "players" \| "teams" }` | Carrera | Líneas con el mínimo de partidas, ya derivadas; sin `role`, todos los roles. Con `view: "teams"`, `role` se rechaza |
| `content.previousStats { players }` y `content.previousLeaders { league, role?, view }` | Draft rápido (Base de datos fuera de la carrera) | Lo mismo, solo con la temporada anterior del contenido empaquetado |

- El host lee las sumas de una temporada con `WHERE` sobre la clave (`store.statSums`, `store.teamSums`), con los campeones sumados, y deriva con `packages/core/stats/lines.ts`.
- El percentil se calcula sobre la cohorte entera (rol y liga), que el host lee aparte. Las internacionales dan el motivo `international` (P4), salvo las estadísticas neutras o sin cifra, que mantienen el suyo.
- `year: null` dice que la carrera no tiene temporada anterior (creada antes de E3): «Sin datos».
- Un jugador con partidas en dos ligas o dos roles tiene una línea por cada una (6 de 399 en 2026).
- Las vistas van en `packages/contracts/stats-views.ts` y en `QueryViews`.

### 3.7 Pantallas (E7–E10)

- **[Ficha desde #2002](#la-ficha-desde-2002).** Desde «Estadísticas», «Comparar» abre la pestaña con el jugador, la temporada y la línea elegida. El selector de temporada real acredita a Leaguepedia.
- **Comparador:** pestaña «Comparar» de Base de datos. El buscador sugiere compañeros de rol como «Comparar con». La foto, el escudo y el nombre identifican cada columna.
  - Las filas que no caben hacen scroll en su panel (`scroll-edge`), nunca la página.
  - La temporada es común. Por defecto es la en curso si el primer jugador ya tiene el mínimo; si no, la anterior.
- **Rueda del comparador:** una cuña por área y una barra por jugador con la media de sus percentiles disponibles o de sus atributos. Sin percentiles se omite la barra y el lector explica el motivo. Señalar una fila ilumina su área y muestra las cifras bajo la rueda.
- **Líderes:** pestaña de Base de datos.
  - Usa `DataTable` (TanStack Virtual, anchos fijos, columnas numéricas centradas).
  - Filtros de rol, liga y temporada.
  - Un control segmentado elige el grupo de columnas para no pasar de 11 columnas: jugador 160, equipo 140, partidas 60 y 8 × 95 px.
  - Arriba, el texto «Jugadores con 8 partidas o más».
  - La vista «Equipos» muestra FB %, FT %, FD %, heraldo %, FBN %, control de dragones, duración y victorias.
- **GD y CSD con signo** (+/−), como el oro (excepción aprobada el 21-11). El resto, sin signo.

#### Hecho en E7 y E9 (#1335, #1337)

- **Cuatro grupos, no tres:** Línea, Oro y daño, Peleas y Visión, de 6 cifras como mucho. Son los mismos en la ficha y en Líderes, y así la tabla cabe junto a la barra lateral a 1280 px (jugador, rol, equipo, partidas y 6 × 84 px).
- **XPD también con signo**, como GD y CSD: las tres son diferencias con el rival de línea. Daño recibido es «DTK%».
- **Ficha:** «Comparar con» solo ofrece jugadores en «Estadísticas»: las medias del rol no tienen cifras.
- **Líderes:** abre en la temporada en curso y en la liga del equipo del usuario dentro de una carrera; fuera, en la real de la LCK. Las filas empiezan por las de más partidas. Un clic abre la ficha en «Estadísticas» y en la misma temporada.
- **Tokens nuevos:** `--color-series-3` y `--color-series-4` para la tercera y cuarta serie del comparador (E8). `DataTable` acepta tooltip en la cabecera, orden descendente primero y celdas sin cifra al final.
- **«Temporada real 2026»**, aprobado por el usuario (16-12): la temporada de los datos reales se llama así, con el año de los datos, en la ficha y en Líderes, en lugar de «Temporada anterior (2026)», porque la primera temporada de la carrera puede tener el mismo año. «Sin datos de la temporada real» y «Ver la temporada real» siguen el mismo nombre.
- **Selects dentro de la ficha:** el `Select` del ui-kit abre su lista dentro del `<dialog>` modal, como el `SearchSelect` (#858).

#### La ficha desde #2002

Diseño elegido por el usuario el 24-12 ([registro](../decisions/estilo-visual.md)). Código en `apps/desktop/src/renderer/database/card/`.

| Pieza | Qué hace |
| --- | --- |
| Retrato | Foto entera a la izquierda; sin foto, silueta con el escudo. Debajo, nivel, club, datos y posiciones o puestos |
| Perfil | Valor entre sus vecinos ([plan 17](17-mercado.md#hecho-en-1884-y-1677)), popularidad y palmarés ([plan 27](27-historial.md)), campeones y la rueda pequeña |
| Atributos | La rueda de 25 y las listas «Por encima» y «Por debajo» de la media de su posición y liga (staff: de su rol conocido) |
| Estadísticas | La misma rueda con el percentil de cada cifra, por grupos. Sin percentil no hay cuña, y se dice por qué |
| Comparar | Dos retratos y, en medio, barras o rueda (`riftlegends.cardCompare`) |

- **Señalar una cuña** (ratón o foco) la ilumina, pone su cifra en el centro y cambia las listas por su detalle. No hay ventana encima de la rueda. Los cambios duran 120 ms y ninguno con movimiento reducido.
- **Escala de la rueda:** empieza en 40 para los atributos, porque casi nadie baja de ahí, y en 0 para los percentiles. La cifra siempre es la real.
- **Teclado y lector:** la rueda es una sola parada (un `slider` nativo oculto); las flechas pasan de cuña en cuña y el lector oye nombre, cifra y detalle.
- **Puesto en Estadísticas:** «Mejor que el 72 % de los ADC de LCK». El puesto exacto no sale del percentil si hay empates.
- **Tamaño:** se dibuja a 1152×634 y se escala con la ventana; un E2E comprueba cada vista y cada detalle sin scroll ni textos cortados a los tres tamaños, en ES y EN.

### 3.8 Qué entra en MVP y forma

| Estadística | Uso |
| --- | --- |
| GD@15, solo kills | Solo se muestran: ni MVP ni forma (decisión del 26-12, [§10](#10-ampliación-26-12-gd15-y-solo-kills-1301)) |
| K/D/A, participación, oro, daño y visión | Ya están en la nota por rol (#348); no cambia |
| Todas las demás | Solo se muestran |

### 3.9 Relación con #1300 y #1301

- **#1300** se acota a las columnas GD@15 y Solo de cada mapa, que es lo que hace su rama: se leen de las instantáneas y los eventos, sin cambiar los hechos. La media por temporada en la ficha pasa a E5–E7, porque sin E4 las series de la IA no tienen esos datos. S2 asegura que las dos cuentas den lo mismo.
- **#1301** depende de E4 (lee `gold15` y `soloKills` de `match.ended`) y de D10 (bandas pro de GD@15 por rol para su banda nueva, K61).

## 4. Cómo se le explica al jugador

Cada jugador tiene sus estadísticas de pro play: cuánta ventaja saca a su rival de línea a los 10 y 15 minutos, cuánto oro y daño aporta a su equipo, cuánto participa en las bajas y cuánta visión da. Al empezar la carrera ves las reales de la temporada pasada, sacadas de Leaguepedia. Desde la primera partida, la temporada en curso se llena con lo que pasa en tus partidas y en las de la IA. La rueda indica qué parte de los jugadores de su rol y su liga hace menos, en cuanto lleva 8 partidas. Puedes poner hasta cuatro jugadores lado a lado, ver quién es mejor en cada fila y comparar sus percentiles, y en «Líderes» encontrar a los mejores de cada rol para decidir a quién fichar o cómo frenar a un rival.

| Dónde | Qué ve |
| --- | --- |
| Ficha, pestaña «Estadísticas» | Selector de temporada, rueda de cuatro grupos y detalle con fórmula, muestra y «Mejor que el 72 % de los ADC de la LCK» |
| Comparador | De 2 a 4 jugadores, el mejor de cada fila resaltado y la rueda compartida |
| Base de datos, «Líderes» | Tabla por rol, liga y temporada, con grupos de columnas; vista de equipos |
| Resultado del mapa | GD@15 y Solo por jugador (#1300) |
| Guía | Página nueva `docs/guia/estadisticas.md`: cada sigla, su fórmula, el percentil, la temporada anterior y que GD@15 y solo kills no cuentan para el MVP |

## 5. Troceado en issues

Milestone «Fase 6 — Jugadores, mercado y temporadas». Cada issue con la plantilla «Tarea de plan».

| # | Issue (título) | Área | Test que lo cierra | Commit | Depende de |
| --- | --- | --- | --- | --- | --- |
| E1 | `data-pipeline: publish last season player and team stats` | `area:data-pipeline` | D1–D10 | `feat(data-pipeline): publish last season player and team stats` | — |
| E2 | `core: derive pro stats and percentiles from stat sums` | `area:core` | C2, P1–P7 | `feat(core): derive pro stats and percentiles from stat sums` | — |
| E3 | `content: ship last season stats with the real content` | `area:content` | C3, H3, «Sin datos» con un regen ficticio | `feat(content): ship last season stats with the real content` | E1, E2 |
| E4 | `sim: record early marks, damage taken and firsts in match.ended` | `area:match` | C1, S1–S8, K60 en rango; `bench.yml` ≤ 64 MB | `sim: record early marks, damage taken and firsts in match.ended` | Cadena `sim:` |
| E5 | `persistence: project pro stat sums per competition and role` | `area:persistence` | J1–J7 | `feat(persistence): project pro stat sums per competition and role` | E2 (los campos son opcionales: no espera a E4) |
| E6 | `career: serve season stats, leaders and percentiles` | `area:career` | H1–H5 | `feat(career): serve season stats, leaders and percentiles` | E3, E5 |
| E7 | `ui: player stats tab with seasons and percentiles` | `area:ui` | U1–U3, U9, E2E de la ficha | `feat(ui): player stats tab with seasons and percentiles` | E6 |
| E8 | `ui: compare up to four players side by side` | `area:ui` | U4–U6, E2E a tres tamaños | `feat(ui): compare up to four players side by side` | E7 (rueda de la ficha) |
| E9 | `ui: stat leaders in the database` | `area:ui` | U7, E2E de Líderes | `feat(ui): stat leaders in the database` | E6 |
| E10 | `ui: team stats in the leaders table` | `area:ui` | U8, E2E a tres tamaños | `feat(ui): team stats in the leaders table` | E9 |

- **Orden:** E1, E2 y E4 en paralelo (E4 cuando le toque en la cadena) → E3 y E5 → E6 → E7 y E9 → E8 y E10.
- **E4 en la cadena:** no cambia ningún resultado (solo añade campos y una estimación de solo lectura). Se propone en el siguiente hueco libre.
- **Guía:** cada PR de UI actualiza `docs/guia/estadisticas.md`.

## 6. Documentación que cambia

- `docs/plans/00-plan-general.md`: fila 42 en el índice y E4 en la cadena.
- [Plan 13](13-persistencia.md): tablas y `PROJECTIONS_VERSION` 4; medida del fichero tras E4.
- [Plan 08](08-simulacion-de-partida.md): campos de `match.ended`, daño recibido y K60.
- `tools/data-pipeline/README.md`: `player-stats.json`, `team-stats.json` y el resumen ampliado de las timelines.
- Guía del jugador: `docs/guia/estadisticas.md` y su fila en el índice.
- Registro de decisiones: la fila del 10-12 (datos-reales) en el PR del plan; las del §8 al aprobarlas, en su área (simulación, datos-reales y estilo-visual).

## 7. Riesgos

- **Competición de cada game:** J2 supone que los hechos de una serie (también la del usuario, por `recordSeries`) llegan en el mismo lote que su `competition.seriesRecorded`. Si no fuera así, el contexto del pliegue guarda la competición del `competition.seriesPending`.
- **Volver a pedir las timelines** de 2026 alarga el workflow semanal la primera vez (como en #1113).
- **Estimaciones:** el daño recibido y los guardianes simulados son estimaciones (como el daño). Se dice en su tooltip y, en los guardianes, con «*», como los atributos estimados.
- **Comparar ligas:** un percentil 80 en la LCS no vale lo mismo que en la LCK. El tooltip nombra siempre la liga.
- **Densidad a 1280×720** en la ficha y el comparador: el E2E a tres tamaños lo vigila.

## 8. Decisiones del usuario (10-12-2026)

| # | Pregunta | Opciones | Elegida |
| --- | --- | --- | --- |
| P1 | Guardianes puestos, quitados y de control en la simulación | A) estimados desde la visión con el reparto pro de cada rol, con «*»; B) modelarlos en la simulación (paso `sim:` más, calibración); C) solo en la temporada anterior real, «—» en la simulada | A |
| P2 | Daño recibido en la simulación | A) estimado como el daño, con banda K60; B) solo en la temporada anterior real | A |
| P3 | Mínimo de partidas para percentil y Líderes | 5, 8 (unas 3 series) o 10 | 8 |
| P4 | Internacionales | A) fuera de la liga, como filtro propio en Líderes sin percentil; B) sumadas a la liga del jugador | A |
| P5 | Ejes del radar | Línea (GD@15), Farmeo (CSPM), Daño (DPM), Participación (KP %), Supervivencia (DTH %) y Visión (VSPM), o cambiar alguno | Esos seis |

## 9. Delegación (opcional, tras aprobar)

| Tarea | Agente | Ficheros | Modelo y effort |
| --- | --- | --- | --- |
| E1 | implementer | `tools/data-pipeline/*`, `packages/core/content/real/*-stats.json` | Más capaz, high: datos y licencia |
| E2 + E5 | implementer | `packages/contracts/stats.ts`, `packages/core/stats/*`, `core/career/projections.ts`, `packages/persistence/projections.ts` | Más capaz, high: invariantes de las proyecciones |
| E4 | implementer de la cadena | `packages/core/match/*`, `packages/contracts/draft/match.ts` | Más capaz, high: cadena `sim:` |
| E6 | implementer | `apps/desktop/src/core-host/*` | Más capaz, medium |
| E7–E10 | Codex para el diseño visual (el usuario elige modelo y effort) más implementer | `apps/desktop/src/renderer/database/*`, `attribute-radar.tsx`, `packages/i18n/locales/*` | Pantallas con estadísticas: modelo más capaz (política del 09-12) |

E1, E2 y E4 no comparten ficheros y pueden ir en paralelo.

## 10. Ampliación (26-12): GD@15 y solo kills (#1301)

- **Estado:** hecha (28-12-2026; [resultado](#resultado-1301)). Aprobada el 26-12, con estas [decisiones](#decisiones-1301). Issue [#1301](https://github.com/nbfrodri/riftlegends/issues/1301), Fase 6, cadena `sim:`.
- **Depende de:** E4 (#1332). Las bandas pro por rol ya están en `timelines.json` (#1329).

**Conclusión.** Medidas con los datos pro, GD@15 y solo kills **no mejoran ni el MVP de la serie ni la forma**. No cuentan: ya se ven en cada mapa y en la ficha. Lo que sí hace falta es arreglar la simulación: sus ventajas al minuto 15 son **la mitad** de las reales.

### Lista de tests (#1301)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| K61 | El P90 de GD@15 de cada rol queda a ±20 % del pro, en el pool real. El ±20 % es lo que se separan entre sí las cinco ligas con timelines | La media y el P10 no se miden: una ventaja es la desventaja del rival, así que siempre son 0 y −P90 |
| G1 | Un mapa que acaba antes de las 15:00 no cuenta en K61 | Mapa de 14:59 |
| G2 | `soloKills` cuenta las bajas sin asistencias, como los datos reales ([PG2](#decisiones-1301)); cambia S3 | Baja de una torre: no cuenta |
| G3 | El MVP y la nota no cambian: mismas líneas, mismo MVP que hoy | — |

### Qué se ha medido

Datos: 1.703 partidas de 2026 con timeline y sus marcadores (LCK, LEC, LCS, LCP y CBLOL; la LPL no tiene). La nota es la del juego sin la presión de línea del top ni los objetivos del jungla, que los marcadores no traen. Por eso lo que aportan aquí es, como mucho, lo que aportarían en el juego.

| Pregunta | Respuesta |
| --- | --- |
| ¿La nota ya las recoge? | En parte: su correlación con la nota de la partida es de 0,3–0,4 (GD@15) y de 0–0,2 (solo kills) |
| **MVP de la serie:** ¿acierta más con ellas? Acertar es elegir a alguien que los expertos pusieron en un equipo ideal de ese split (210 series en las que el ganador tiene de los dos tipos) | **No.** Sin ellas, 66 %. Con GD@15 al 10 %, 64 % (−2,4 ± 2,9) y cambia uno de cada nueve MVP; al 20 %, igual. Con 5 puntos por solo kill, 64 % (−1,9 ± 2,3) |
| ¿Y los MVP reales de las nueve finales con timeline? | La nota sola acierta 3; con GD@15 al 10 %, 2; al 20 %, 3. Es una muestra muy pequeña |
| **Forma:** sabiendo ya la nota de las tres últimas semanas, ¿predicen la siguiente? | **No.** GD@15 añade 0,007 (± 0,042) por punto y las solo kills, nada que se distinga de cero; la nota, 0,13 (± 0,05) |
| **Equipo ideal del split:** ¿ayudan a reconocer a los mejores de cada posición? | **GD@15, un poco.** Con nota y victorias se ordena bien el 87,4 % de las parejas de jugadores; con GD@15, el 89,6 %. Las solo kills no añaden nada más |

Lo más probable es que en un mapa suelto el oro al minuto 15 dependa también del enfrentamiento y de la jungla, y que solo al sumar un split entero diga algo del jugador.

**Con el [plan 57](57-forma-de-los-jugadores.md)** no hay choque: la forma se calcula con las notas, y así se queda.

### Qué hacía la simulación

Antes de #1301, en 600 partidas del pool real.

| Rol | P90 de GD@15 pro | Simulado | Solo kills por mapa, pro | Bajas sin asistencias, simulado | Marcadas `soloKill` |
| --- | --- | --- | --- | --- | --- |
| Top | 1.133 | 674 (59 %) | 0,30 | 0,31 | 0,10 |
| Jungla | 964 | 427 (44 %) | 0,13 | 0,16 | 0 |
| Mid | 1.024 | 688 (67 %) | 0,24 | 0,27 | 0,07 |
| ADC | 1.309 | 662 (51 %) | 0,11 | 0,12 | 0 |
| Support | 552 | 256 (46 %) | 0,02 | 0,04 | 0 |

- **GD@15:** se sacan ventajas más pequeñas que en la realidad. Agrandarlas hace pesar más el principio de la partida, así que hay que volver a medir remontadas, ritmo y favorito (K1 y K4) en el mismo paso.
- **Solo kills:** la simulación ya tiene las que tocan. Lo que falla es contarlas: el evento marca solo las de la fase de líneas y el dato real cuenta toda baja sin asistencias. Con la marca, un top pasaría de 0,30 en su temporada real a 0,10 en la simulada sin jugar peor.

### Resultado (#1301)

`SIM_VERSION` 89. La causa era el oro: una baja pagaba 100 y las asistencias 50, y en el LoL de 2026 son de 300 a 420, según el nivel de la víctima, y la mitad. Con el [oro del parche](38-estructuras-economia-y-cierre.md#oro-real-de-2601-1301-28-12-2026) y las primeras bajas [en los minutos de los pros](45-variedad-de-eventos.md#cuándo-llegan-las-primeras-bajas-1301), los cinco roles quedan dentro del ±20 %, sin ningún factor de ajuste. En 8.000 partidas del pool real (semillas 940.000 a 947.999, media de sus dos bloques):

| P90 de GD@15 | Pros | Antes (88) | Ahora (89) |
| --- | ---: | ---: | ---: |
| Top | 1.133 | 913 (81 %) | 1.172 (103 %) |
| Jungla | 964 | 454 (47 %) | 854 (89 %) |
| Mid | 1.024 | 833 (81 %) | 1.153 (113 %) |
| ADC | 1.309 | 836 (64 %) | 1.204 (92 %) |
| Support | 552 | 319 (58 %) | 562 (102 %) |
| Equipo, mediana | 1.611 | 1.432 | 2.064 |
| Equipo, P90 | 4.108 | 3.372 | 5.005 |

En 16.000 partidas nuevas (1.030.000 a 1.045.999), los roles dan del 86 al 115 %.

**Desde #2186**, con el [resto del oro de 26.1](38-estructuras-economia-y-cierre.md#placas-interiores-y-lo-que-vale-una-baja-2186), la del equipo queda en 1.806 y 4.134 (112 y 102 % de los pros). La jungla salía de K61 (757, el 79 %); lo arregla [#2247](#el-farmeo-de-la-jungla-2247). Las tres cifras son anteriores a él.

**La ventaja del equipo baja, pero aún se pasa.** Con el oro real llegó a 2.302 y 5.367, porque los cinco roles iban por delante a la vez demasiado a menudo. El usuario pidió el 29-12 corregirla en este paso, y ahora [el oro pesa menos antes del 20:00](08-simulacion-de-partida.md#el-oro-pesa-menos-antes-del-2000-1301), como en los pros. Entre equipos de la misma liga, en las 16.000 nuevas, el P90 queda en el 119 % de los pros y la mediana en el 130 %. No tiene banda.

- **G1:** un mapa que acaba antes de las 15:00 no cuenta.
- **G3:** el MVP y la nota no leen estas dos cifras; lo vigila un test.

### El farmeo de la jungla (#2247)

**Por qué.** Al 15:00, los dos junglas de una partida simulada llevan casi los mismos CS: la diferencia tiene una desviación típica de 2,7. En los pros es de 15,4. Con el oro real de #2186, el P90 de GD@15 de la jungla se queda por eso debajo de K61.

**Qué lo causa en los pros.** 1.703 partidas de 2026 con timeline; diferencia de CS entre los dos junglas a las 15:00. El efecto de cada causa descuenta las demás. Lo explicado se mide en partidas que no se usaron para ajustar.

| Causa | Efecto en la diferencia de CS | Explicado, con las anteriores |
| --- | --- | --- |
| Farmeo (atributo) | 0,28 ± 0,03 por punto de más que el rival | 8 % |
| Muertes del jungla | −3,6 ± 0,3 por muerte | 21 % |
| Dragones y heraldo, larvas | 2,8 ± 0,2 y 1,2 ± 0,1 por cada uno que toma su equipo | 29 % |
| Bajas y asistencias, oro de las líneas | Nada medible | 29 % |
| Tipo de campeón y enfrentamiento | Nada medible | — |

El campeón concreto explica un 4 % más (Skarner o Pantheon farmean menos; Jayce o Qiyana, más). Se queda fuera: pide un dato nuevo por campeón. El 67 % restante no sale de nada que guarden las timelines: rutas, campos robados o ganks que no acaban en baja. **No se rellena con azar.** Lo que las causas explican son 8,35 CS de desviación típica.

**Regla, escrita antes de medir la simulación:**

- Cada causa pesa lo que en los pros. No se ajusta ninguna para llegar a la banda.
- Lo que un jungla farmea de más por su atributo, su rival lo farmea de menos: la media no cambia.
- Un jungla muerto pierde hoy 2,7 CS por muerte, lo que dura abajo. Hasta los 3,6 de los pros faltan 7 segundos de farmeo: volver a sus campos.
- Un dragón, heraldo, barón o anciano suma 3 CS a quien lo remata, y cada larva, 1. Es lo que se mide arriba: el objetivo menos los campos que se dejan por él. Su oro no cambia.
- El CS por minuto de los campos baja a 7,16 para que, con objetivos y vueltas, la media siga en los 7,04 de los pros: (7,04 − 3 × 0,107 − 0,045) / (0,943 − 7/60 × 0,0935), con los objetivos, las larvas y las muertes por minuto de las mismas partidas.

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| K75 | La desviación típica de la diferencia de CS de los junglas a las 15:00, en el pool real y 4.000 partidas, va de 6,7 (lo que explican las causas, menos un 20 % como en K61) a 15,4 (la de los pros) | Un mapa que acaba antes de las 15:00 no cuenta |
| FJ1 | El jungla con más Farmeo que su rival gana más CS y más oro; la suma de los dos no cambia | Iguales: como hoy |
| FJ2 | El oro de un jugador es el mismo contado por el estado y desde los hechos | Muerto; partida que acaba a mitad de minuto o justo al empezar uno |
| FJ3 | Dragón, heraldo, barón y anciano dan 3 CS a quien los remata, y cada larva, 1 | Nadie los remata; larvas repartidas |
| FJ4 | Una partida de una simulación anterior conserva su CS | — |
| FJ5 | Una muerte del jungla le quita 7 segundos más de farmeo que lo que pasa abajo, en oro y en CS, en el minuto en que caen | Otro rol: como hoy. Vuelve a morir antes de llegar a sus campos: los segundos no se cuentan dos veces, y nunca pierde más de lo que farmea. La baja se cuenta en un minuto y cae en el siguiente: el final de la vuelta anterior también se descuenta |
| FJ6 | Los CS del jungla que farmea más rápido por su Farming dicen la causa, con el Farming de los dos y el porcentaje | Mismo Farming, otro rol o partida anterior: nada. En rojo, primero el suyo |

**Resultado.** Mismas partidas, pool real, dos bloques de 4.000 (0 y 4.000). Ninguna banda queda fuera.

| Medida | Antes | Con #2247 | Pros |
| --- | --- | --- | --- |
| K75, desviación de la diferencia de CS a las 15:00 | 2,7 | 8,1 y 8,1 | 15,4 |
| K61 de la jungla, P90 (771 a 1.157) | 850 y 865 | 905 y 925 | 964 |
| K61 de la jungla, con #2186 encima | 758 y 763 | 812 y 819 | 964 |
| CS por minuto del jungla | 7,08 y 7,08 | 7,11 y 7,10 | 7,04 |
| Ventaja final del ganador, mediana (K16) | 11.022 y 11.168 | 11.257 y 11.281 | 10.490 |

Cada causa pesa en la simulación lo que en los pros: 0,26 CS por punto de Farming, −3,3 por muerte, 3,0 por dragón o heraldo. Las larvas, 2,4 por cada vez que se toman, que suelen ser dos o tres (1,2 por larva en los pros). Con #2186 encima, en 12.000 partidas K61 da 808 ± 11: una serie de 4.000 caería fuera 1 vez de cada 1.000.

### Dónde lo ve el jugador

Del farmeo (#2247), los CS y el oro del cara a cara y del resultado, y la causa sobre los CS del jungla que limpia más rápido: «Farmea más rápido: Farming 80 contra 60 (+2,5 %)», texto aprobado por el usuario (30-12). `match.started` guarda para eso el Farming de los dos; en una partida anterior no sale. La guía dice las tres causas. De #1301, nada nuevo: GD@15 y Solo ya salen por mapa en el resultado (#1300) y por temporada en la ficha y en Líderes (E7 y E9), que dejan de estar vacíos en lo simulado con E4. Al no cambiar el rendimiento, no llevan línea en ningún desglose. La guía dirá que son información y no cuentan para el MVP.

### Qué puede leer #1301 desde E4

En cada línea de `match.ended`, también en las series de la IA, sin instantáneas ni eventos:

| Campo | Qué es |
| --- | --- |
| `gold15`, `cs15`, `xp15` | Valores absolutos a las 15:00, los de la instantánea 15. La ventaja sale de restar los del rival: la línea `i` contra la `i + 5` (los cinco azules y los cinco rojos van en el orden de los roles). Lo mismo a las 10:00 |
| `soloKills` | Bajas sin asistencias; ausente es 0 si la línea tiene `damageTaken`, y «sin dato» si no |

- Un mapa que acaba antes de las 15:00 no tiene campos de 15: G1 sale de su ausencia.
- K61 puede leerlos de los hechos de `playGameFacts`, sin construir el mapa. Las bandas pro por rol están en `timelines.json`.

### Troceado (#1301)

| Orden | Issue | Qué hace |
| --- | --- | --- |
| 1 | #1332 (E4) | Cuenta las solo kills como bajas sin asistencias (G2); la columna «Solo» de cada mapa, igual |
| 2 | #1301, que queda en «calibrate gold difference at 15 by role» | Ensancha GD@15 y añade K61 (K61, G1, G3). Paso `sim:` propio, con recalibración |

### Decisiones (#1301)

| # | Pregunta | Decisión | De quién |
| --- | --- | --- | --- |
| PG1 | ¿Cuentan GD@15 y solo kills en el MVP y en la forma? | **No; solo se muestran.** Sustituye a la petición del 09-12 | Usuario, 26-12 |
| PG2 | ¿Qué es una solo kill? | **Toda baja sin asistencias**, como en los datos reales. Cambia S3 | Técnica |
| PG3 | GD@15 sale a la mitad de lo real. ¿Cuándo se añade la banda? | **Junto con el arreglo del oro**, en un solo paso `sim:`, sin fallo esperado | Técnica |
| PG4 | ¿Entra GD@15 en el equipo ideal ([plan 27](27-historial.md))? | **No.** La mejora es pequeña (2 de cada 100 parejas) y en la simulación la nota ya recoge más de la línea | Técnica |
