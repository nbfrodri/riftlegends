# Plan 45 — Variedad de eventos de la partida

- **Estado:** aprobado por el usuario (10-12-2026; [decisiones](#9-decisiones-del-usuario-10-12-2026)). Hechos #1394–#1401; sigue la recalibración, con su orden en el [plan general](00-plan-general.md#orden-de-trabajo). Issue [#1391](https://github.com/nbfrodri/riftlegends/issues/1391).
- **Fase:** 3.5 (simulación). Amplía el [plan 08](08-simulacion-de-partida.md) y absorbe [#356](https://github.com/nbfrodri/riftlegends/issues/356) y [#1040](https://github.com/nbfrodri/riftlegends/issues/1040).
- **Depende de:** la cadena `sim:` ya preparada (#1227, #363). El backdoor sigue en su [plan 36](36-backdoor.md) (#917–#919).

## 1. Objetivo y marco

La partida tiene pocos **tipos** de evento y varios salen siempre el mismo número de veces. Este plan añade tipos y hace variables los conteos fijos, medido contra las timelines pro.

**Marco aprobado por el usuario (10-12):**

| Regla | Qué dice |
| --- | --- |
| Objetivo | Unos **18–20 tipos** en total (hoy 11). Más añade ruido al registro y demasiadas bandas que calibrar |
| Tres filtros por tipo nuevo | **F1** el jugador lo ve y lo entiende, en el registro y en el minimapa. **F2** cambia algo: oro, un objetivo, el ritmo o la ventaja de un lado. **F3** se mide en las timelines pro, así que se calibra y no se inventa. El que falla un filtro se queda fuera, y el plan dice por qué |
| Prioridad sugerida | Alta: cazada fuera de pelea (`kill`), asedio (`siege`), dive, robo de objetivo. Media: invasión de nivel 1, roam del mid, placas, presión lateral. Baja: robo de campamento, cangrejo, TP de flanco, backdoor (#917) |
| Conteos fijos | Hacer variables ganks, larvas, heraldo y línea también es variedad; se planifica junto a los tipos nuevos |

## 2. Medida

### 2.1 Pro: 1.721 timelines de 2026

Fuente: la caché de timelines de `pnpm data:timelines` (LCK, LEC, LCS, LCP y CBLOL de 2026; Leaguepedia, CC BY-SA 3.0). Un **momento de bajas** es un grupo de muertes separadas por 15 s o menos, la misma pelea de K20. Medias por partida, con P10–P90.

| Medida | Pro | Nota |
| --- | --- | --- |
| Duración (min) | 32,7 (26,2–39,9) | |
| Muertes | 28,3 (18–39) | |
| Momentos de bajas | 13,3 (9–18) | 2,12 muertes por momento |
| Momentos antes del 14:00 | 4,25 (2–7) | Línea, ganks, invasiones, roams y dives juntos |
| Momentos de una sola muerte | 7,0 (4–11) | |
| … antes del 14:00 | 2,8 (1–5) | Bajas en solitario, ganks con una baja |
| … desde el 14:00 (**cazadas**) | 4,2 (2–7) | Víctima: top 27,7 %, mid 21,5 %, jungla 20,7 %, apoyo 18,1 %, ADC 12,1 % (7.220 muertes) |
| Muertes a nivel 1 (**invasión de nivel 1**) | 0,06; en el **4,5 %** de las partidas | 98 muertes: apoyo 31, ADC 23, mid 17, jungla 15, top 12 |
| **Placas** | 55,1 (44–69) | Hasta 15 por calle y equipo: en 26.01 las tres torres de calle tienen 5 placas (el reparto da escalones en 5, 10 y 15) |
| **Heraldo** | 1 en el 98,3 %; 0 en el 1,7 % | |
| **Barones** | 1,40: 0 (4,1 %), 1 (59,8 %), 2 (30,0 %), 3 (4,7 %), 4+ (1,4 %) | |
| Dragones | 4,62 (3–6) | |
| Torres | 11,8 (9–15) | |
| Backdoor (aproximación K38) | 1,34 % de las partidas | Ya medido en el [plan 36](36-backdoor.md) |

Del piloto de 317 timelines completas de #508 (plan 08): bajas en solitario 1,79 por partida (top y mid 1,19), primera sangre P10/P50/P90 2,2 / 4,5 / 8,8 min y con asistente en el 89 %.

### 2.2 Lo que el dato pro no enseña

La caché guarda un **resumen** por partida, no la timeline: segundo y víctima de cada muerte, niveles, objetivos grandes, torres, placas (sin segundo) y oro. La timeline de Riot sí tiene más (comprobado en una timeline de Leaguepedia el 10-12): autor, asistentes y posición de cada baja, el segundo y la posición de cada placa, y las larvas (`HORDE`).

| Jugada | Con la caché de hoy | Con la timeline completa (paso E0) | Nunca |
| --- | --- | --- | --- |
| Ganks | No: falta quién mata | Bajas antes del 14:00 con el jungla como autor o asistente sobre un rival de línea | Ganks sin baja |
| Roams | No | Bajas antes del 14:00 en otra línea con el mid (o el apoyo fuera del bot) como autor o asistente | Roams sin baja |
| Dives | No: falta la posición | Bajas junto a una torre en pie del lado de la víctima; muertes del atacante con daño de torre | |
| Invasiones | Solo las de nivel 1 | Bajas en la jungla de la víctima antes del 14:00 | Invasiones sin baja |
| Larvas | No: el resumen no guarda `HORDE` | Todas para un equipo, repartidas o sin tomar | |
| Placas por minuto | Solo el total | Placas por tramo de 5 minutos | |
| Robos de objetivo | — | — | Riot no los marca (ya visto en #508); el del barón tras una pelea se mide de forma indirecta ([#1924](08-simulacion-de-partida.md#robar-el-barón-tras-una-pelea-1924)) |
| Robos de campamento, cangrejo | — | — | Los campamentos normales y el cangrejo no son eventos de la timeline |
| TP de flanco | — | — | La timeline no registra hechizos de invocador |

**Hecho en E0 (#1394).** Se volvieron a descargar las 1.721 timelines; el bloque `variety` de `timelines.json` publica estas medidas (cifras en §7). Las ejecuciones (muertes sin campeón que mate; 98 en 2026) están en `kills` y cuentan para zonas, invasiones y dives. Solo quedaría fuera una muerte sin posición, y en 2026 no hay ninguna (48.687 muertes, todas con posición).

**Autores de cazadas, peleas y ganks (#1396, 11-12).** Del mismo resumen, sin descargar de nuevo (`pnpm data:timelines --offline --through 2026-12-06`), `pro-plays.json` publica quién mata, sin contar las ejecuciones: en las cazadas (`killers.hunt`), en las peleas (`killers.fight`: momentos de 2 o más muertes desde el 14:00) y en los ganks de cada línea (`killers.gank`). Estas jugadas van en su propio fichero, con su contrato y su test de tamaño, para que `timelines.json` no pase de su límite:

| Rol | Cazadas | Peleas | Gank en top | Gank en mid | Gank en bot |
| --- | --- | --- | --- | --- | --- |
| Top | 18,1 % | 19,6 % | 33,2 % | 2,3 % | 2,3 % |
| Jungla | 22,4 % | 19,1 % | 50,9 % | 50,3 % | 45,9 % |
| Mid | 26,9 % | 24,3 % | 9,2 % | 36,1 % | 10,1 % |
| ADC | 28,0 % | 33,1 % | 4,8 % | 6,3 % | 34,1 % |
| Apoyo | 4,5 % | 3,9 % | 1,9 % | 5,0 % | 7,6 % |

Y quién asistió a la vez en esas mismas bajas, solo en las que todo el equipo del autor podía asistir (vivo, o muerto hace 10 s o menos; 24.183 de las 29.884 bajas de pelea): `assistSets` da, por jugada y por el rol del autor, 16 cuentas, una por conjunto de asistentes (el bit `i` del índice es el `i`-ésimo de los otros cuatro roles). Resumidas en la participación (autor o asistente) de cada rol:

| Rol | Cazadas | Peleas | Gank en top | Gank en mid | Gank en bot |
| --- | --- | --- | --- | --- | --- |
| Top | 50,0 % | 65,2 % | 87,0 % | 5,9 % | 5,1 % |
| Jungla | 71,6 % | 76,1 % | 100,0 % | 100,0 % | 100,0 % |
| Mid | 63,1 % | 74,0 % | 23,1 % | 92,2 % | 26,2 % |
| ADC | 58,2 % | 77,0 % | 11,3 % | 14,7 % | 86,0 % |
| Apoyo | 67,2 % | 84,1 % | 26,0 % | 45,5 % | 85,4 % |
| Conjuntos con alguna baja | 80 | 80 | 40 | 39 | 40 |
| Bajas | 6.254 | 24.183 | 900 | 851 | 1.376 |

Decisión del usuario del 11-12:

- **Autor:** cazadas, peleas y ganks lo eligen con los autores pro de esa jugada, multiplicados por el factor propio de cada jugador (su campeón y sus atributos).
- **Asistentes:** se sortea el conjunto entero con las bajas pro de cada conjunto para ese autor, sin factor propio. Así salen a la vez cuántos asisten y quiénes; sortear uno a uno con pesos por rol igualaba a todos en las peleas.
- **Quien no puede ayudar:** del conjunto sorteado se quitan los jugadores que no pueden asistir (muertos hace más de `ASSIST_WINDOW`, o fuera de la jugada: en un gank solo el jungla y los de esa línea). Un conjunto de cuatro con uno caído da tres. Sustituye a «descartar los conjuntos y renormalizar los que quedan», que daba pocas asistencias con algún caído (1,74 por baja con uno fuera; pro 2,31). En un gank, el jungla asiste siempre.
- **Fuente:** `attribution/pro-plays.ts` lee `pro-plays.json`, así que cualquier cambio de ese fichero (autores, intercambios, orden, ritmo de peleas o inhibidores) cambia la simulación y sube `SIM_VERSION`.
- Los duelos de línea y el dúo del bot siguen con los pesos del equipo (plan 08, R1).

**Cuándo va el ganador a por el objetivo (K20, #1396).** Del mismo resumen, `pro-plays.json` (`conversionDelays`) da para cada margen de K20, de las peleas convertidas, los segundos desde la última muerte al primer objetivo del ganador (60 cuentas: el índice 0 es 1 s):

| Margen | Peleas convertidas | P10 / P50 / P90 | En 20 s o menos |
| --- | --- | --- | --- |
| 1 | 5.396 | 5 / 25 / 48 s | 40 % |
| 2 | 2.172 | 5 / 24 / 43 s | 41 % |
| 3+ | 2.676 | 4 / 18 / 36 s | 57 % |

Decisión del usuario del 11-12: el primer intento de la ventana de conversión llega tras un retraso sorteado de esa distribución, según el margen de la pelea (muertes del perdedor menos las del ganador; 3 o más juntas), con su propio flujo (ID 52). Sustituye al retraso fijo de 15 s (`conversion.delay` sale de `rules`; el contrato lo sigue aceptando, sin uso, para que abran las carreras guardadas con él). Con el retraso fijo, la simulación tomaba algo en los 20 s siguientes en el 91 % de las peleas convertidas por 2 (pro 41 %) y convertía el 75,6 % (pro 58,4 %). La decisión de ir (`commit`) no cambia.

**Cuántos pierde el ganador de una pelea (#1396).** La simulación hacía las peleas más sangrientas que las pro: el ganador perdía a alguien casi siempre (si el perdedor perdía 2, el ganador perdía 1 en el 76 %; pro 31 %), nunca había peleas igualadas y el 82 % de las bajas del ganador llegaban con un compañero ya muerto (pro 33 %), así que la jungla y el support salían de los asistentes. `pro-plays.json` (`trades`) da las peleas desde el 14:00 por cuántos perdió el lado que más perdió (1 a 5) y cuántos perdió el otro (0 a tantos como él; las igualadas, en la diagonal):

| Pierde el perdedor | Peleas | El ganador pierde 0 / 1 / 2 / 3+ |
| --- | --- | --- |
| 1 | 8.161 | 88,5 / 11,5 (1–1) |
| 2 | 2.993 | 62,0 / 30,8 / 7,2 (2–2) |
| 3 | 2.016 | 47,7 / 33,6 / 14,7 / 4,0 |
| 4 | 1.466 | 44,0 / 33,6 / 16,2 / 6,3 |
| 5 | 1.009 | 39,4 / 36,6 / 17,7 / 6,3 |

Decisión del usuario del 11-12: las muertes del ganador salen de esa tabla según las del perdedor, con su propio flujo (ID 53), y caben las peleas igualadas (no abren la ventana de conversión, porque el ganador no queda con más jugadores). El orden y el espaciado de las muertes salen de los pros desde #1467 (abajo). El sorteo anterior del ganador se sigue tirando y se descarta, para que el resto de la pelea no se mueva.

**El estilo inclina la tabla un poco.** Cada muerte de más del ganador pesa por la inclinación de los dos equipos: la probabilidad de que caiga un jugador con su agresividad (de los dos) y el posicionamiento del ganador, la del sorteo anterior (`2300 + 25 × agresividad − 30 × posicionamiento`), dividida por la de dos equipos en el centro de los jugadores reales (agresividad y posicionamiento medios de los 270 titulares: 72,5 y 72,1; se toma 72). No se ajusta a las bandas: es el mismo cambio relativo que hacía el sorteo anterior. En los 44 equipos reales la inclinación va de 0,85 a 1,16 (media 1,004); las peleas limpias cuando el perdedor pierde 2 van del 57,7 % al 66,3 % según el cruce, y la media de todos los cruces se aparta de la tabla pro menos de 0,1 errores estándar en cada casilla. El pool de control, con todos los atributos a 60, inclina 0,94: sus peleas limpias suben 1–2 puntos.

**Orden y espaciado de las muertes de una pelea (#1467).** En la simulación las muertes del ganador iban siempre primero (95 % de las peleas con intercambio; pro 34 %) y cada baja seguía a la anterior de 1 a 12 s al azar (mediana 6 s; pro 3 s). `pro-plays.json` da, desde el 14:00:

- `deathOrder`: de las peleas en que el ganador también pierde jugadores, según las muertes del perdedor (2, 3 y 4–5), si las del ganador llegan primero, entre las del perdedor o al final.
- `deathGaps`: los segundos de una muerte a la siguiente en todas las peleas (0 a 15 s).

| Pierde el perdedor | Peleas | Primero / entre medias / al final |
| --- | --- | --- |
| 2 | 921 | 39,8 / 40,0 / 20,2 |
| 3 | 974 | 23,9 / 66,9 / 9,1 |
| 4–5 | 1.407 | 15,8 / 81,7 / 2,5 |

Entre dos muertes: 0 s en el 8,7 %, mediana 3 s, P90 9 s.

Decisión del usuario del 11-12: el orden sale de esa tabla con su propio flujo (ID 54); entre medias, cualquier orden mezclado con la misma probabilidad. Los segundos salen de `deathGaps` en el flujo de tiempos de la pelea. Cada baja la marca quien sigue vivo en ese momento, y asiste quien vive o cayó hace 10 s o menos; tras un ace, nadie del perdedor queda para matar, así que su última muerte cierra la pelea. Un rampage sigue como antes: las muertes del ganador primero y sus bajas a 10 s o menos, para que la cadena no se rompa. Las bajas salen en orden de tiempo, y dos pueden caer en el mismo segundo, como en el pro.

**Ritmo de las peleas por fase (#1465).** La simulación peleaba igual cada minuto desde el 13:00 (solo pesaban el ritmo de los planes y los vivos), y antes casi no había peleas de dos o más muertes. Con menos bajas por partida que el pro (12,0–13,0 por equipo; pro 14,1), el daño por minuto (K47) salía bajo. `pro-plays.json` (`fightRate`) da las peleas de dos o más muertes (las de K20) que empiezan en cada fase, las que tienen todas sus muertes en una línea y los segundos jugados:

| Fase | Peleas cada 10 min | Todas en una línea |
| --- | --- | --- |
| 2:00–14:00 | 1,18 | 0,41 |
| 14:00–25:00 | 2,18 | 0,45 |
| Desde 25:00 | 3,23 | 0,43 |

Decisión del usuario del 11-12: la probabilidad de pelea se multiplica por la tasa pro de su fase sobre la de todo lo jugado desde el 14:00, donde se ajustó la base; se mantienen el ritmo de los planes y los vivos al cuadrado. Las peleas empiezan a las 2:00. Antes del 14:00 se cuentan solo las que no son todas en una línea: las de las líneas ya salen de las líneas y los ganks (la simulación tenía 0,35–0,40 cada 10 minutos; el pro, 0,41), y esta disputa sale en la jungla y los fosos. La tabla de bajas por pelea sigue siendo la del 14:00 en adelante. Un test lento compara las peleas de cada fase en 600 partidas del pool real con el pro, a cuatro errores estándar. Desde #2005 la tasa tiene tres tramos desde el 14:00 (14:00, 22:00 y 28:00), porque dentro de cada fase los pros no pelean igual ([plan 08](08-simulacion-de-partida.md#barones-torres-exteriores-y-peleas-2005)).

**Primer inhibidor con el barón (K19).** La simulación tomaba los inhibidores con más jugadores vivos que el rival en el 84,5 % (pro 67,7 %): el primero solo caía con el rival a dos vivos o con cinco contra tres (E8, #1133), así que casi nunca cinco contra cinco (0,5 %; pro 23,5 %). `pro-plays.json` (`firstInhibitors`) da el primer inhibidor de cada equipo con el buff del barón (hasta 180 s tras tomarlo) o sin él, por vivos: con el buff, 63,7 % con más, 34,0 % con los mismos y 2,3 % con menos; sin él, 88,4 / 8,8 / 2,8 %. Decisión del usuario del 11-12: con el buff del barón un equipo presiona el primer inhibidor contra cualquier número de defensores. El test lento compara el 34 % con el de la simulación a cuatro errores estándar. El tiempo de la ventana no era la causa (mediana desde la última muerte: 21 s; pro 18 s), así que el retraso de la conversión sigue contando desde la última muerte. Medido en más partidas, sigue sobrando el cinco contra cinco: 43,5 % en E24 y 45,1 % en E25 (6.000 partidas), frente al 34,0 % del pro (362 de 1.065). Desde E25 se juzga con las 4.000 partidas del pool real y es fallo esperado hasta #1951 (decisión del usuario del 22-12).

**Primeros inhibidores antes del 25:00 (K19).** Con el barón, la simulación tomaba el 37 % de sus primeros inhibidores antes del 25:00 (pro 11,1 %) y 2,28 inhibidores por partida (pro 1,69). `pro-plays.json` (`firstInhibitorMinutes`) da los primeros inhibidores de cada equipo en cada minuto del 20:00 al 29:59 y los segundos jugados en cada uno. Decisión del usuario del 11-12: antes del 25:00, un equipo va a por su primer inhibidor en un minuto con la probabilidad de la tasa pro de ese minuto sobre la del 25:00 al 29:59 (del 1,3 % en el 20:00 al 61 % en el 24:00), con un sorteo por lado y minuto (ID 55); desde el 25:00, sin freno. E19 (#1848) cambia esta regla: ya no cuenta el minuto, sino las calles abiertas desde el 20:00. Un test lento compara la cuota antes del 25:00 con el pro a cuatro errores estándar. El resto del exceso de inhibidores (los segundos y siguientes: 1,2 por partida; pro 0,63) queda fuera.

**Bajas de las escaramuzas antes del 14:00 (K20).** Con las peleas desde las 2:00, la simulación tenía el triple de peleas tempranas ganadas por 3 o más (0,41 por partida; pro 0,14), que se convierten poco (18 %; pro 31,5 %), y K20 margen 3+ bajaba del 71 %. Por fases, la conversión del 14:00 al 25:00 ya era la pro (83,0 %; pro 83,6 %). El tamaño de esas peleas venía de la tabla del 14:00. `pro-plays.json` (`earlyTrades`) da, como `trades`, las peleas de dos o más muertes del 2:00 al 14:00 que no son todas en una línea (1.597): 1–1 el 20,6 %, 2–0 el 27,1 %, 2–1 el 20,1 %, 3 o más de margen el 13 %. Decisión del usuario del 11-12: antes del 14:00 el marcador de la pelea (muertes del perdedor y del ganador) sale de esa tabla, con el flujo de las bajas del ganador (ID 53).

### 2.3 Simulación de hoy (300 partidas, pool real, `SIM_VERSION` 43)

Mismas definiciones (momento a 15 s, desde el segundo de cada baja).

| Medida | Sim | Pro |
| --- | --- | --- |
| Eventos por partida | 49,3 (40–60) | — |
| Tipos distintos por partida | 10,1; 11 en total (`kill` y `siege` nunca salen) | — |
| Línea / gank / larvas / heraldo | **12 / 6 / 1 / 1 en todas** | Heraldo 1 en el 98,3 % |
| Muertes | 28,1 (20–37) | 28,3 (18–39) |
| Momentos de bajas | 13,2 (11–16) | 13,3 (9–18) |
| Momentos antes del 14:00 | **7,9 (6–9)** | 4,25 (2–7) |
| Una sola muerte antes del 14:00 | **6,7 (5–8)** | 2,8 (1–5) |
| Una sola muerte desde el 14:00 | **0,9 (0–2)** | 4,2 (2–7) |
| Primera baja (s) | 177 (132–227) | 270 (132–528), K23 del piloto de #508 |
| Barones | **1,89** (1–3) | 1,40 (1–2) |
| Torres | 13,9 (9–20) | 11,8 (9–15) |

**Lo que dice la medida:**

- El total de bajas y de momentos ya es el pro. Falla **cuándo** pasan: el sim pone el doble de bajas antes del 14:00 y casi ninguna cazada después. Las cazadas no se pueden añadir sin quitar bajas tempranas.
- Las bajas tempranas del sim salen de 12 líneas y 6 ganks a minutos fijos: muy pocas partidas se salen de 6–9 momentos.
- La invasión de nivel 1 es rara en el pro (4,5 % de las partidas), pero explica la primera sangre temprana de K23, que el sim no da nunca.
- El heraldo casi siempre se toma: su conteo fijo ya es el pro. Los barones sobran (1,89 frente a 1,40), pero eso es ritmo del barón ([#1254](https://github.com/nbfrodri/riftlegends/issues/1254)), no variedad.

### 2.4 Cómo se mide

```sh
# Pro: variedad por partida en la caché de timelines (desde cualquier carpeta, con jq).
cat > /tmp/variety.jq <<'EOF'
def roles: ["top","jungle","mid","bot","support"];
def role($pid): roles[($pid - 1) % 5];
def level($g; $pid; $s): 1 + ([$g.levels[$pid - 1][] | select(. <= $s)] | length);
# Momentos: muertes separadas por 15 s o menos (la pelea de K20).
def moments: reduce .deaths[] as $d ([];
  if length > 0 and ($d[0] - .[-1].last) <= 15
  then .[-1].last = $d[0] | .[-1].deaths += [$d]
  else . + [{first: $d[0], last: $d[0], deaths: [$d]}] end);
def pct($p): sort as $s | $s[((($s | length) - 1) * $p / 100 | floor)];
def summary: {mean: ((add / length) * 100 | round / 100), p10: pct(10), p50: pct(50), p90: pct(90)};
def objs($k): [.objectives[] | select(.[1] == $k)] | length;
def single: (.deaths | length) == 1;
[inputs.body.digest | select(. != null)]
| map(. as $g | moments as $m | {
    deaths: (.deaths | length), moments: ($m | length),
    early: ([$m[] | select(.first < 840)] | length),
    singleEarly: ([$m[] | select(single and .first < 840)] | length),
    singleLate: ([$m[] | select(single and .first >= 840)] | length),
    singleLateRoles: [$m[] | select(single and .first >= 840) | role(.deaths[0][1])],
    level1: ([.deaths[] | select(level($g; .[1]; .[0]) == 1)] | length),
    plates: (.plates | length), herald: objs("herald"), baron: objs("baron")})
| length as $n | {
    games: $n,
    deaths: (map(.deaths) | summary), moments: (map(.moments) | summary),
    momentsBefore14: (map(.early) | summary),
    singleBefore14: (map(.singleEarly) | summary), singleFrom14: (map(.singleLate) | summary),
    singleFrom14ByRole: (map(.singleLateRoles[]) | group_by(.) | map({(.[0]): length}) | add),
    gamesWithLevel1Death: ((map(select(.level1 > 0)) | length) * 1000 / $n | round / 10),
    plates: (map(.plates) | summary),
    heralds: (map(.herald) | group_by(.) | map({(.[0] | tostring): length}) | add),
    barons: (map(.baron) | group_by(.) | map({(.[0] | tostring): length}) | add)}
EOF
jq -n -f /tmp/variety.jq "${RIFT_LEGENDS_TIMELINES_CACHE:-$HOME/.cache/rift-legends/data-pipeline/timelines}"/*.json
```

La simulación, con un test temporal en `packages/core/match/calibration/` (grupo lento: `pnpm exec vitest run <fichero> --project core-slow`), que no se commitea:

```ts
import { writeFileSync } from "node:fs";
import { test } from "vitest";
import { MATCH_CONTESTS, playMatch } from "../loop";
import { scenario } from "./scenarios";

const EARLY = 14 * 60;

/** Kills within 15 s of the previous one form one moment, as in K20. */
function moments(seconds: readonly number[]) {
	const result: { first: number; last: number; deaths: number }[] = [];
	for (const second of seconds) {
		const current = result.at(-1);
		if (current && second - current.last <= 15) {
			current.last = second;
			current.deaths++;
		} else result.push({ first: second, last: second, deaths: 1 });
	}
	return result;
}

test("event variety", () => {
	const games = Array.from({ length: 300 }, (_, seed) => {
		const { events } = playMatch(scenario(0, seed, "real"), MATCH_CONTESTS);
		const kinds: Record<string, number> = {};
		for (const event of events) kinds[event.kind] = (kinds[event.kind] ?? 0) + 1;
		const deaths = events
			.flatMap((e) =>
				e.kills.map((k) => (e.minute - 1) * 60 + e.second + (k.fightSecond ?? 0)),
			)
			.sort((a, b) => a - b);
		const grouped = moments(deaths);
		const single = grouped.filter((m) => m.deaths === 1);
		return {
			kinds,
			deaths: deaths.length,
			moments: grouped.length,
			early: grouped.filter((m) => m.first < EARLY).length,
			singleEarly: single.filter((m) => m.first < EARLY).length,
			singleLate: single.filter((m) => m.first >= EARLY).length,
			firstKill: deaths[0] ?? -1,
		};
	});
	writeFileSync("/tmp/sim-variety.json", JSON.stringify(games));
}, 600_000);
```

## 3. Qué tipos entran

Hoy salen 11: `lane`, `gank`, `fight`, `tower`, `inhibitor`, `grub`, `dragon`, `herald`, `baron`, `elder` y `nexus`. Con el plan, **16**. Cada candidato frente a los tres filtros:

| Candidato | F1 lo ve | F2 cambia algo | F3 se mide | Decisión |
| --- | --- | --- | --- | --- |
| Cazada fuera de pelea (`kill`) | Sí: fila y punto en la banda o la jungla | Oro y un vivo menos (sin ventana para un objetivo, 11-12; solo puede llevar al barón, 23-12) | Sí, ya: 4,2 por partida desde el 14:00, víctima por rol | **Entra** (E2) |
| Asedio (`siege`): poke antes de un objetivo y presión lateral | Sí: fila con las placas | Oro de placas y prioridad en el foso | Sí: placas por partida ya; por minuto con E0 | **Entra** (E3), los dos disparadores en un solo tipo |
| Dive (`dive`) | Sí: punto en la torre | Bajas en los dos lados; sin placas (usuario, 11-12) | Con E0 | **Entra** (E4) |
| Invasión (`invade`), también a nivel 1 | Sí: punto en la jungla rival | Baja, primera sangre y oro de jungla del rival | Nivel 1 ya (4,5 %); el resto con E0 | **Entra** (E5), solo cuando hay baja |
| Roam del mid (`roam`) | Sí: punto en la línea a la que va | Baja en otra línea a cambio del farmeo de la suya | Con E0 | **Entra** (E6), solo cuando hay baja |
| Placas | Sí | Oro | Sí, ya | **Campo** `plates` de `lane`, `siege`, `dive` y `tower`, no tipo: 55 filas por partida serían ruido |
| Robo de objetivo | Sí (ya tiene su nota) | Sí | **No**: Riot no lo marca | Se queda como campo `steal` de hoy; #1040 añade el Flash. Sin banda pro |
| Robo de campamento | Poco | Poco oro | **No** | Fuera |
| Cangrejo | Poco | Poco | **No** | Fuera |
| TP de flanco | Sí | Sí | **No** | Fuera. El TP sigue como recurso en peleas (#374) |
| Backdoor | Sí | Acaba la partida | Aproximado (K38) | Ya tiene su plan: campo `backdoor` en `tower`, `nexus` y `kill` (#917) |

**Conteos fijos:**

| Conteo | Hoy | Con el plan | Banda |
| --- | --- | --- | --- |
| Ganks | 6, minutos 4 a 14 pares | Cada minuto del 3 al 14, con una probabilidad por minuto | K62, K63 y K65 |
| Línea | 12, minutos 3, 6, 9 y 12 a la vez | Cada línea, una vez por tramo de 3 minutos, en un minuto propio de ese tramo | K62 y K63; placas, K66 (aparte desde [#2028](#placas-antes-del-1500-2028)) |
| Larvas | 1 evento siempre, repartidas al 15 % | Se pueden quedar sin tomar; todas para un equipo o repartidas, como en el pro | K67 |
| Heraldo | 1 siempre | Igual | Pro 98,3 %: no merece una banda propia |
| Barones | 1,89 | Fuera de este plan | Conteo pro (1,40) a [#1254](https://github.com/nbfrodri/riftlegends/issues/1254) |

Con 16 tipos el objetivo de 18–20 queda por debajo; el usuario lo aceptó ([decisión 5](#9-decisiones-del-usuario-10-12-2026)).

## 4. Cómo se le explica al jugador

La partida ya no sigue un guion fijo: no siempre hay seis ganks ni las tres líneas pelean en el mismo minuto. En el registro aparecen jugadas nuevas con su minuto y su porqué: cazadas («Cazaron a su top en la banda sin visión»), asedios con placas, dives bajo torre, invasiones (a veces a nivel 1) y roams del mid. Cada una cambia algo que se ve: una baja, oro, una torre o la prioridad para el siguiente objetivo. En el minimapa cada jugada se marca en su sitio: la cazada en la banda o en la jungla, el dive en la torre y la invasión en la jungla rival. Tu plan y tus jugadores deciden cuántas salen: un jungla agresivo gankea más y un equipo sin visión se deja cazar más.

| Dónde | Qué ve |
| --- | --- |
| Registro de eventos | Fila por jugada nueva con su texto en ES y EN, «Ventaja por…» y las placas tomadas |
| Minimapa | Marca de cada jugada en su zona (línea, torre o cuadrante de jungla) en su segundo |
| Resultado | Las jugadas nuevas pueden salir entre las tres decisivas |

La [guía de la partida](../guia/partida.md) se actualiza en el PR de cada paso.

**Hecho en #1401 (V22).** Cada jugada nueva lleva un icono de Lucide en su fila y una marca en el minimapa: círculo relleno del color del ganador (unos 26 px a 1280×720) con un punto en su sitio, durante 30 s de partida desde su segundo, desvaneciéndose en los 10 últimos (sin fundido con movimiento reducido). A ×16 el reloj avanza 48 s por muestra, así que la marca dura dos muestras (96 s) para verse entera al menos una vez. Cazada, dive e invasión muestran el retrato del primero que murió en el lado que perdió la jugada; en un intercambio, nunca el del ganador (el icono, sin contenido real, sin retrato o si no se sabe el lado). La cazada, la invasión y el roam van al punto de su zona; el asedio y el dive, a la torre atacada (la del lado que no empezó la jugada), si el hecho trae `tier`. La marca va al lado de su punto, hacia el centro del mapa; en las torres exteriores e interiores de las calles laterales, en la jungla azul superior, la roja inferior y los fosos, a lo largo del camino, porque hacia el centro caía sobre un muro. El centro de mid, las dos bases y la torre interior de la calle superior roja también la cambian, para no tapar la marca de una torre cercana. Comprobado sobre el minimapa real: un test fija cada sitio y otro comprueba que ninguna de las 31 marcas tapa a otra. Una marca por sitio: la más reciente. Los logs antiguos sin `tier` caen en el punto de su zona. Solo UI: sin `SIM_VERSION`.

**Hecho en #2142.** La marca bajo el puntero o el foco se queda entera hasta que se van: a ×1 vivía 2,5 s y a ×16 medio segundo, y su tooltip tarda 0,4 s en abrirse. Una jugada más nueva en el mismo sitio espera. El tooltip añade quién murió o las placas; las estructuras caídas y los fosos dicen quién los tomó y cuándo, con los mismos hechos que el registro.

## 5. Lista de tests

### Estructura y azar

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| V1 | La misma semilla da la misma partida byte a byte (M1) | Golden por semilla tras cada paso |
| V2 | Cada disputa nueva tira de su propio flujo `(semilla, match, game, minuto, id)`: no mueve ninguna tirada de las disputas que ya existen | Con la disputa nueva apagada (probabilidad 0), los hechos son los del paso anterior byte a byte |
| V3 | El calendario variable de ganks, líneas y larvas tira de flujos nuevos; el flujo de la disputa no cambia | Con el calendario forzado al de hoy, la partida es la de hoy byte a byte (el golden se regenera con E2, que cambia autores, asistentes y retraso en toda partida; con E3, que da a cada torre de calle sus placas, y con E4, que marca bajas bajo torre) |
| V4 | Cada evento nuevo lleva zona coherente con su tipo, segundo de 0 a 59 y al menos una causa con puntos | Dive en la línea de su torre; invasión en la jungla del rival; roam en otra línea que la del roamer |
| V5 | Oro, bajas, placas y estructuras del estado cuadran con la suma de los hechos (M4) | Propiedad sobre miles de partidas |
| V6 | Las bajas de los tipos nuevos cuentan en KDA, primera sangre, rachas, shutdowns y participación | La primera sangre puede ser de una invasión de nivel 1 |
| V7 | Ningún evento después del nexo | Un dive en el segundo en que cae el nexo no se registra |

### Reglas de cada jugada

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| V8 | Gank: solo con el jungla vivo, del minuto 3 al 14; el número varía de una partida a otra | Partida sin ganks; gank sin baja (se registra); dos minutos seguidos |
| V9 | Línea: cada línea pelea una vez por tramo de 3 minutos y el oro esperado por línea no cambia | Los dos laners muertos: no hay disputa (como hoy) |
| V10 | Placas: nunca más de 5 por torre ni de una torre ya caída | La torre cae con placas por tomar: dejan de contar |
| V11 | Larvas: se pueden quedar sin tomar hasta que se van; todas para un equipo o repartidas | Nada después de su segundo de salida |
| V12 | Cazada: solo desde el 14:00, víctima y autor vivos; no abre la ventana de conversión (decisión del usuario del 11-12: con ella, K19 y K20 se pasaban). Desde #1982 (usuario, 23-12), mientras quien caza tiene más vivos, 60 s como mucho, puede ir al barón al ritmo pro de ese minuto, y solo al barón. Si persigue con dos o más vivos de ventaja, puede matar a más de uno (#1983) | Todos los rivales muertos: no hay cazada; barón tras una pelea de equipo: cuenta solo su ventana |
| V13 | Asedio, desde el 15:00: solo sobre una torre en pie con placas o antes de un objetivo vivo | Torre sin placas y sin objetivo: no hay asedio |
| V14 | Dive: solo con una torre del defensor en pie en esa línea; el defensor puede ganarlo y matar | Dive con la torre a punto de caer; atacante que muere por la torre |
| V15 | Invasión: nivel 1 solo en los minutos 1 y 2; después, hasta el 14:00, solo con la baja | Jungla invasor muerto: no hay invasión |
| V16 | Roam: solo antes del 14:00, con el mid vivo; su línea farmea menos ese minuto | Mid sin prioridad de línea: roam menos probable, nunca imposible |

### Factores (a igual resto, empujan en su sentido)

| # | Factor |
| --- | --- |
| V17 | Visión y Anticipación del lado cazado bajan la probabilidad de cazada; Agresividad del cazador la sube |
| V18 | Una torre en pie baja el éxito del dive; nivel y objetos de más lo suben |
| V19 | Roaming y Presión de línea del mid suben la frecuencia del roam; Escaramuzas, la del gank y la invasión |
| V20 | #1267 (antes #1040, Fase 7): tener Flash nunca baja la probabilidad de su lado en línea, robo y objetivos; el Flash rival en recarga la sube en línea; gastarlo lo pone en recarga (300 s) y se ve en el desglose |

### Contrato y UI

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| V21 | Los hechos de antes se siguen leyendo; los campos nuevos son opcionales | Log sin `initiator`, `plates` ni `roamer` |
| V22 | El registro pinta cada tipo nuevo en ES y EN y el minimapa lo pone en su zona | 1280×720 sin scroll; lector de pantalla |
| V22a (#2227) | Cada calle enfrenta a sus jugadores por posición. El color marca al ganador y el logo junto al escudo indica quién tomó las placas | Bot incluye al support. Sin placas se omite el indicador. Las de una fila propia no se repiten. Frase completa en ES y EN |

### Datos (E0)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | El resumen de cada timeline guarda autor, asistentes y posición de cada baja, el segundo de cada placa y las larvas | Timeline sin posiciones: la partida se cuenta en lo demás |
| D2 | Solo se publican agregados de muchas partidas: ninguna partida, equipo ni jugador | Test de forma sobre `timelines.json` y `pro-plays.json` |
| D3 | Una caché con el resumen viejo se vuelve a descargar (`StaleCache`); dos ejecuciones sin red dan los mismos bytes | |

### Calibración

K62 a K71 en el grupo lento, con la muestra de cada banda (ver §7). Regresión de K1–K61 sin ensanchar ninguna banda; vigilar K3, K6, K16, K20, K21, K23, K24 y K44.

## 6. Diseño

### 6.1 Hechos y contrato

| Cambio | Detalle |
| --- | --- |
| `MATCH_EVENTS` | Añade `dive`, `invade` y `roam`. `kill` y `siege` ya están |
| `initiator` (opcional) | El lado que empezó la jugada. `side` sigue siendo el que la ganó (un dive que sale mal lo gana el defensor) |
| `plates` (opcional) | Placas que toma cada lado (`perSide`) en `lane` y `siege`, y las que le quedan a una torre de calle en su `tower` (E3, aprobado por el usuario el 11-12). El oro va en `gold`, como hoy |
| `roamer` (opcional) | Rol que deja su línea en un `roam` |
| `tier` | Ya existe; lo usan también `siege` y `dive` |
| Causas nuevas | `turret` («Bajo su torre») y `diver` («Uno de más», el jugador de más del que bucea; `numbers` queda para los jugadores caídos, #529). El resto se reutiliza: `vision`, `anticipation`, `positioning`, `aggression`, `numbers`, `roaming`, `lanePressure`, `skirmishing`, `tempo`, `waves`, `identity` |
| Decisivas | Peso de `kill` 0,3 (ya está) y `siege` 0,7 (ya está); `dive` 0,4; `invade` y `roam` 0,3 |
| Zonas | Bastan las de hoy. Sin río: el cangrejo se queda fuera |

### 6.2 Presupuesto de bajas

Antes de E1 el total ya era el pro (28 muertes en 13 momentos), pero mal repartido: el doble antes del 14:00 y casi ninguna cazada después.

- **Antes del 14:00** (pro 4,25 momentos): línea, gank, invasión, roam y dive comparten el presupuesto. E1 lo baja de 7,9 al pro; E4–E6 toman su parte de lo que dejan línea y gank.
- **Desde el 14:00:** las cazadas (pro 4,2) **suman** bajas nuevas. E1 solo quita unas 5 bajas tempranas y descuadra K6, K8, K20 y K47, así que **E1 y E2 van en un solo PR** y las cazadas devuelven el total cerca del pro (decisión del usuario del 11-12).

### 6.3 Pasos

Cada paso `sim:` sube `SIM_VERSION`, regenera goldens y añade sus textos (ES y EN) y su sección de la guía. Los ID 40–44 son los que el plan 08 reservó para #356; el 45 es quién empieza una pelea (#355).

| Paso | Qué | Flujo (ID) | Hechos, zona y segundo | Causas | Bandas |
| --- | --- | --- | --- | --- | --- |
| **E0** `data:` (en paralelo, sin `SIM_VERSION`) | Resumen de la timeline con autor, asistentes y posición de cada baja, segundo de las placas y larvas; bloque `variety` en `timelines.json` | — | — | — | Datos de K65, K67–K70 |
| **E1** | Ganks, líneas y larvas variables; placas en la línea; menos bajas tempranas | Calendario de ganks **49**, de líneas **50**, de larvas **51** (nuevos); los flujos 1–4 y 14 no cambian | `gank`, `lane` y `grub` como hoy; `plates` en `lane`; segundo con la primera tirada del flujo de su disputa | Las de hoy, más `tempo` y `lanePressure` en el calendario del gank | K62, K63 (antes del 14), K65, K66 (parte de línea), K67 |
| **#1267** (antes #1040) | Flash en línea, robos y objetivos (Fase 7, desde el triaje del 11-12) | Sin flujos nuevos: el Flash es un recurso más de `edge` | `spent` y `onCooldown` como hoy | `flash` | Regresión; sin banda nueva |
| **E2** | Cazada (`kill`) desde el 14:00 | **40** | Zona por la víctima: top y bot en su banda, mid en `lane-mid`, jungla y apoyo en el cuadrante de su lado hacia el próximo objetivo (con E0, reparto pro por zona). Víctima con `matchVictim` (12) y el peso pro por rol | `vision`, `anticipation`, `positioning`, `aggression`, `numbers`, `identity` | K63 (desde el 14), K64 |
| **E3** | Asedio (`siege`): presión lateral y poke antes de un objetivo | **41** (poke) y **43** (presión lateral) | `lane-*` de la torre, `tier` y `plates`; prioridad en el foso junto a su línea hasta el final del minuto siguiente | `waves`, `lanePressure`, `structures`, `identity` | K66 (placas por partida y por tramo) |
| **E4** | Dive (`dive`) y bajas bajo torre | **42**; la marca bajo torre, ámbito propio (13) | `lane-*` de la torre, `tier`, `initiator`; bajas de los dos lados; sin placas | `turret` y `diver`, más las de la línea (`levels`, `items`, `mechanics`…) | K68 |
| **E5** | Invasión (`invade`), con nivel 1 | **44** | Cuadrante de la jungla del rival; minutos 1–2 para nivel 1, hasta el 14:00 el resto; solo con baja | `tempo`, `skirmishing`, `vision`, `numbers`, `jungler` | K69 |
| **E6** | Roam (`roam`) | **48** (nuevo) | Línea a la que va; `roamer`; su línea farmea menos ese minuto; solo con baja | `roaming`, `lanePressure`, `anticipation`, `numbers` | K70 |

Al final, **K71** (variedad) con todos los tipos.

**Dives (E4, #1398).** Del mismo resumen (`pnpm data:timelines --offline --through 2026-12-06`), `pro-plays.json` (`dives`) publica los dives pro. Una **baja de dive** es una baja junto a una torre exterior o interior en pie del lado de la víctima; una **muerte de atacante**, una junto a la del asesino con daño de torre (K68: 3,04 bajas de dive y 0,35 muertes de atacante por partida, éxito 89,7 %).

Decisiones del usuario (11-12):

- **K68 como en el pro (opción A).** Cuenta las bajas de ganks, líneas, cazadas, peleas y dives bajo la torre exterior o interior en pie de la víctima. Los hechos `dive` son solo las jugadas que faltan, fuera de una pelea (el 57 % de las bajas de dive desde el 14:00 cae en peleas). Su tasa sale de las jugadas pro sin el jungla del que bucea, porque antes del 14:00 su parte la llevan los ganks bajo torre. Las bajas totales siguen en el pro y K65 no cambia.
- **El jungla en los dives (12-12, sustituye al «sin jungla» del 11-12).** En el pro, el jungla del atacante mata o asiste en el 64,4 % de las bajas de dive antes del 14:00 (el 100 % de las de gank y el 12 % del resto) y en el 68,0 % desde el 14:00 (66,8 % fuera de pelea). Sin él, la nota media del jungla bajaba y K8 se salía en los pools packaged y de campeones reales. Ahora, en un dive que gana el atacante, su jungla, si está vivo, asiste con probabilidad 1.200 por 10.000 antes del 14:00 (la cuota pro de las bajas de dive que no son de gank) y 6.680 desde el 14:00 (`JUNGLER_HELP`), con la última tirada del flujo. Nunca mata ni muere, y el oro de la baja no cambia. Solo desde el 14:00, la nota media del jungla de campeones reales seguía corta: K8 daba 5,05 y 5,06 (1.000 y 4.000 partidas).
- **Cuota bajo torre por tipo de jugada.** Las bajas de la simulación no tienen sitio, así que un gank, una línea, una cazada o una pelea se marca bajo la torre del que pierde con la cuota pro de su tipo, de un flujo propio. Sustituye a las cuotas de las bajas en zona de línea (50 / 39 / 28 / 16 %), que no servían porque las peleas del sim nunca son en una línea.
- **Sin placas en los dives:** no hay dato pro y K66 ya va algo por encima.
- **Los dives tempranos toman su parte de las bajas de línea (opción A; cifra del 12-12):** la probabilidad de baja en solitario de un duelo de línea baja de 15 % a 13 %, medida con 1.000 semillas por pool, para que las muertes solitarias antes del 14:00 (K63) sigan en banda. Sustituye al 11,5 % del 11-12, que dejaba fuera la P10 de participación del top (K6) en el pool de campeones reales (9,09 frente a 9 en 4.000 partidas).
- **Causa propia del que bucea (12-12):** el jugador de más del atacante es la causa `diver` («Uno de más» / «Extra diver»), no `numbers`, que en #529 solo explica jugadores caídos y lleva su `down`.
- **Muestras de 4.000 partidas (12-12):** la cuota de bajas del mid tanque del pool de campeones reales cae en un escalón (3,61 pp en 1.000 partidas, 2,04 en 4.000) y K40 del pool real da 120 s en 1.000 y 121 en 4.000: las dos se miden en 4.000 partidas; K40 sigue como fallo esperado hasta #1484.
- **Los dives también toman bajas de cazadas de un laner (opción 1, 12-12):** para que la cuota de bajas del jungla (K6) no baje, el calendario variable descarta el 10 % de las cazadas que gana un laner (`DIVE_HUNTS`, 1.000 por 10.000; nunca las del jungla, que no entra en los dives). K68 sigue con la definición pro. La baja en solitario de la línea se queda en 13 %: con 12 % o 11,5 % se sale la P90 de la cuota de bajas del mid del pool control (6,56 frente a 6,5).

| Medida pro (1.721 partidas) | Valor |
| --- | --- |
| Jugadas de dive (sin jungla, fuera de pelea; muertes a 15 s o menos) | 669 del 2:00 al 14:00 y 394 desde el 14:00 |
| Por minuto de una calle con su torre exterior o interior en pie | 0,0054 antes del 14:00; 0,0024 después |
| Resultado | El atacante gana el 85,3 %, hay muertes de los dos lados en el 4,3 % y el defensor gana el 10,3 % |
| Bajas bajo torre fuera de esas jugadas: de dive / del lado que perdió el momento con torre en pie | Gank 1.632 / 3.088 (53 %); línea 277 / 3.261 (8,5 %); pelea antes del 14:00 188 / 3.458 (5,4 %); cazada 625 / 5.966 (10,5 %); pelea desde el 14:00 1.507 / 19.644 (7,7 %) |

Diseño:

- **Dive** (flujo 42): desde el 2:00. Cada minuto, la tasa pro de su fase por las calles con torre exterior o interior en pie. Una disputa de pelea decide quién bucea; la línea sale al azar entre las del rival con esa torre y un jugador suyo vivo; la víctima, como en la línea (`laneVictim`); el autor y los asistentes, entre los vivos del atacante sin el jungla, con las cazadas pro; el jungla puede sumarse como asistente en los dives ganados (12 % antes del 14:00, 66,8 % después). Lo decide la disputa de la línea con `diver` del atacante (una línea de jugadores de más, con los puntos que `numbers` da a un jugador en pie) contra `turret` («Bajo su torre») del defensor: nivel, objetos y el resto de la línea pesan como siempre (V18). Si gana el atacante, muere la víctima y, con la cuota pro de jugadas con muertes de los dos lados, también un atacante; si gana el defensor, muere el atacante. `initiator` es el que bucea y `side`, el que gana.
- **Constante.** `TURRET_POINTS` (3.800.000) se fijó en el pool real con las semillas 0–999 para que el defensor gane como en el pro (10,0 %; pro 10,3 %). Desde #1347 es `rules.plays.diveTurret`.
- **Marca bajo torre** (ámbito 13, por partida, minuto y disputa): solo añade `tier` (1 si la exterior sigue en pie, 2 si no) a un gank, una línea, una cazada o una pelea con bajas cuyo perdedor tiene la torre exterior o interior en pie en su línea (en cualquiera, fuera de las líneas). Así ninguna tirada se mueve (V2). En K68, las muertes del lado de la torre son bajas de dive y las del otro, muertes de atacante; la torre es del lado que no empezó la jugada (`initiator`, o el perdedor si no lo hay).

Medida local (semillas 0–999, `SIM_VERSION` 48 → paso E4):

| Medida | E3 | E4 | Pro |
| --- | --- | --- | --- |
| K68 bajas de dive por partida (real) | — | 2,98 | 3,04 |
| K68 muertes de atacante / éxito (real) | — | 0,33 / 90,2 % | 0,35 / 89,7 % |
| Dives por partida / frustrados (real) | — | 0,54 / 10,0 % | 0,62 / 10,3 % |
| K63 muertes solitarias antes del 14:00 (real / real-champions / packaged / control) | 3,19 / 2,92 / 2,92 / 3,02 | 3,32 / 3,03 / 3,04 / 3,15 | 2,8 (banda hasta 3,4) |
| K62 momentos antes del 14:00 (ídem) | 4,59 / 4,32 / 4,26 / 4,38 | 4,73 / 4,43 / 4,39 / 4,52 | 4,25 |
| K63 muertes solitarias desde el 14:00 (ídem) | 4,67 / 4,16 / 4,25 / 4,25 | 4,71 / 4,19 / 4,30 / 4,31 | 4,2 |
| K23 primera sangre, mediana / P90 (minuto, real) | 4 / 7 | 4 / 7 | 4,5 / 8,8 |
| K24 bajas sin asistencia de top o mid (real / real-champions / packaged / control) | 1,23 / 1,25 / 1,24 / 1,38 | 1,09 / 1,08 / 1,07 / 1,21 | 1,19 (banda 0,9–1,5) |
| Bajas por partida (real) | 27,4 | 27,7 | 28,3 |

Cuota media de bajas del jungla en 4.000 partidas (control / real / packaged / real-champions; banda a 3,5 pp del pro):

| Paso | Cuota | Bajas por equipo (real) |
| --- | --- | --- |
| E3 | 19,48 / 20,49 / 20,18 / 19,82 | — |
| E4 sin quitar cazadas | 19,19 / 20,19 / — / — | — |
| E4, 5,6 % de las cazadas de un laner (solo los dives tardíos) | 19,32 / 20,30 / 20,03 / 19,68 | 13,80 |
| **E4, 10 %** | **19,43 / 20,41 / 20,16 / 19,82** | **13,75** |

Con 5,6 % la media del jungla del pool control salía de banda en 1.000 partidas (3,61 pp); con 8 % y 9 %, también. Con 10 % pasan K6 (todos los roles y pools), K23, K24, K62, K63, K65, K68 y K16 sin fallos esperados nuevos. Los dives tempranos (0,36 por partida) se compensan solo en parte con la baja en solitario de la línea (0,25 por partida menos); el 10 % cubre también ese resto.

Sin bajar la baja en solitario de la línea, los dives subían las muertes solitarias antes del 14:00 del pool real a 3,47 (banda hasta 3,4) y la mediana de la primera sangre al minuto 3 (banda desde 3,5). Con 11,5 % volvían a 3,21, pero la P10 de participación del top del pool de campeones reales salía de K6; con 13 % pasan las dos.

**Invasiones (E5, #1399).** Del mismo resumen (`pnpm data:timelines --offline --through 2026-12-06`), `pro-plays.json` (`invades`) publica las **bajas sueltas** (la única muerte de su momento) en la jungla de la víctima del 2:00 al 14:00, por minuto, con víctimas y autores por rol, y las **muertes a nivel 1** por rol.

| Medida pro (1.721 partidas) | Valor |
| --- | --- |
| K69: bajas en la jungla de la víctima antes del 14:00 (cualquier jugada) | 0,77 por partida: 0,29 sueltas y 0,48 en momentos de 2 o más |
| Bajas sueltas en la jungla de la víctima, del 2:00 al 14:00 | 489 (0,28 por partida). Víctimas: jungla 36 %, apoyo 30 %, mid 18 %, top 9 %, ADC 7 %. Autores: jungla 36 %, mid 27 %, ADC 20 %, top 10 %, apoyo 7 % |
| Muertes a nivel 1 | 98 en 77 partidas (4,5 %): apoyo 31, ADC 23, mid 17, jungla 15, top 12; solo 18 en una jungla |
| Muertes antes del 2:00 | 5,6 % de las partidas |
| Peleas tempranas fuera de línea: dónde mueren | río 38 %, línea 22 %, jungla propia 18 %, jungla rival 12 %, foso 9 % |

Antes de E5 la simulación ya daba 1,21 bajas en la jungla de la víctima antes del 14:00 (pool real), todas de peleas, porque las peleas tempranas iban siempre a un cuadrante de jungla o a un foso. También daba alguna muerte antes del 2:00 en el 14,2 % de las partidas, por los duelos de línea del minuto 2.

Decisiones del usuario (13-12):

- **K69 como en el pro (D1).** Cuenta las bajas de cualquier jugada en la jungla de la víctima antes del 14:00, como K68. Las peleas antes del 14:00 sacan su zona con la cuota pro de jungla (30,2 %, repartida entre los cuatro cuadrantes) y el resto va a los fosos, porque el mapa no tiene río. Desde el 14:00, lo mismo con la cuota pro de entonces, el 22,3 % ([#1898](08-simulacion-de-partida.md#muertes-y-farmeo-como-en-el-pro-1869-1577-1898-1916)).
- **Nivel 1 = muertes antes del 2:00 (D2).** Los niveles de la simulación van por minuto, así que K69 mide las partidas con una muerte antes del 2:00. Los duelos de línea del minuto 2 ya no matan (la tirada se sigue haciendo, para no mover otras). Se descartó retrasar el primer tramo de línea al minuto 3, porque cambiaría el calendario de líneas y sus placas.
- **Hechos `invade` solo con baja (D1, D3).** Bajas sueltas en la jungla rival del 2:00 al 14:00, a la tasa pro de cada minuto, y las de nivel 1 en los minutos 1 y 2 (en el 4,5 % de las partidas entre los dos), también en la jungla rival. El jungla invasor tiene que estar vivo.
- **Presupuesto (D4).** Primero lo que libera D2. Con la baja en solitario de línea al 12 %, K24 del pool empaquetado sale de banda (0,89; mínimo 0,9), así que se queda en 13 %.
- **Mid del pool control (13-12).** El P90 de su cuota de bajas da 6,56 pp en 4.000 partidas (límite 6,5): las invasiones dan al mid el 27 % de sus bajas, como en el pro, y todos los campeones del pool son carry. Pasa a fallo esperado hasta #1402 y el tope sube de 19 a 20; banda, límite, muestra y reparto no cambian.

Diseño:

- **Invasión** (flujo 44), cada minuto del 1 al 14. La probabilidad es la pro del minuto (por nivel 1: la mitad de las partidas pro con muerte a nivel 1 en el minuto 1 y el resto en el 2). Se mueve con las Escaramuzas de los dos junglas (50 por 10.000 por punto, centrado en 72, la media de los junglas titulares reales: 71,5) y con el ritmo del plan (±1.000), como los ganks (V19).
- **Quién gana:** la disputa de jungla (el jungla, sus Escaramuzas y el ritmo temprano), más la Visión de cada equipo contra que le pillen en su jungla, con los mismos puntos que en las cazadas. Causas: `jungler`, `skirmishing`, `tempo`, `vision` y `numbers`, todas con sus textos de antes.
- **Víctima** por las víctimas pro (las de nivel 1 en los minutos 1 y 2); **autor** por los autores pro por el factor propio de cada jugador, y **asistentes** con los conjuntos de las cazadas. Zona: el cuadrante de la jungla de la víctima (top arriba, ADC y apoyo abajo, el resto hacia el siguiente objetivo). Pesa 0,3 en las disputas decisivas.

Medida local (semillas 0–999 por pool, `SIM_VERSION` 52 → 53):

| Medida | E4 | E5 | Pro |
| --- | --- | --- | --- |
| K69 partidas con una muerte antes del 2:00 (real), % | 14,2 | 3,8 | 4,5 (banda ±2 pp) |
| K69 bajas en la jungla de la víctima antes del 14:00 (real) | 1,21 | 0,84 | 0,77 (banda ±15 %) |
| K63 muertes sueltas antes del 14:00 (real / real-champions / packaged / control) | 3,32 / 3,03 / 3,04 / 3,15 | 3,41 / 3,10 / 3,10 / 3,21 | 2,82 (techo 3,42) |
| K62 momentos antes del 14:00 (ídem) | 4,73 / 4,43 / 4,39 / 4,52 | 4,84 / 4,52 / 4,47 / 4,58 | 4,25 (techo 5,0) |
| K24 bajas sin asistencia de top o mid (ídem) | 1,09 / 1,08 / 1,07 / 1,21 | 0,98 / 0,97 / 0,96 / 1,09 | 1,19 (banda 0,9–1,5) |
| K65 bajas de gank (real) | 1,92 | 1,92 | 1,90 |
| K23 primera sangre, mediana / P90 (real) | 4 / 7 | 4 / 7 | 4,5 / 8,8 |

**Roams (E6, #1400).** Del mismo resumen (`pnpm data:timelines --offline --through 2026-12-06`), `pro-plays.json` (`roams`) publica los roams pro del 2:00 al 14:00 por línea. Una **baja de roam** cae en otra línea con el mid (top o bot) o el apoyo (top o mid) del autor como autor o asistente; una **jugada de roam**, un momento con una baja de roam sin el jungla.

| Medida pro (1.721 partidas) | Valor |
| --- | --- |
| K70: bajas de roam antes del 14:00 (cualquier jugada) | 1,27 por partida: 0,85 con el jungla (ganks) y 0,42 sin él |
| Jugadas de roam sin jungla, top / mid / bot | 280 / 150 / 221 (0,38 por partida) |
| Bajas en la línea sin su roamer (situaciones), top / mid / bot | 979 / 803 / 2.060: una jugada por cada 3,5 / 5,4 / 9,3 |
| Roamer en top: mid / solo el apoyo | 175 / 105 |
| Autores de las bajas de roam sin jungla | mid 375, top 130, ADC 113, apoyo 103, jungla 0 |
| Tasa por tipo del campeón del roamer frente a la del rol, por 100 (encantador, tanque, carry, engage, mago, asesino; 100 con menos de 100 partidas) | mid 100 / 123 / 80 / 67 / 118 / 152; apoyo 63 / 126 / 100 / 72 / 91 / 383 |

Decisiones del usuario (13-12):

- **K70 como en el pro (D1).** Cuenta las bajas de roam de cualquier jugada: con el jungla son ganks a los que se suma el roamer.
- **El roamer entra en los ganks (D2).** Los roles de un gank son el jungla, los de la línea y sus roamers (top: jungla, top, mid y apoyo; mid: jungla, mid y apoyo; bot: jungla, mid, ADC y apoyo), con los conjuntos pro de los ganks completos. Cambia el reparto de bajas de cada partida, también con el calendario de antes de E1 (el golden de V3 se regenera).
- **Hechos `roam` a la tasa pro de las jugadas sin jungla (D3, opción a).** El roamer remata a un segundo rival en los 15 s siguientes a una baja que ya ocurre en la línea; sin rival en pie no hay roam. Así no suma muertes sueltas antes del 14:00 (K63 estaba a 3,41 con techo 3,42).
- **K71 sin larvas (D4, opción a).** Excluye `grub` como `herald` (decisión 6): el pro las toma en el 99 % de las partidas. Las líneas quedan cerca del 95 % (93,5 %): se informa, no se ajusta.
- **El tipo del campeón del roamer (13-12).** La tasa se multiplica por la del tipo de su campeón en el pro (tabla de arriba).
- **Referencias de la nota (13-12).** Las bajas de roam son sin jungla y suben al mid: K8 se salía en los pools real (5,68) y de campeones reales (5,76). Se refijan con el método de #348 (seeds 0–799 de los pools real y de control) la KP del jungla (6.683 → 6.124) y las bajas del mid (1.780 → 2.042).
- **K31 (13-12).** Compara la primera línea del mid solo en los pares sin un roam antes en ninguna de las dos partidas: la Presión de línea del mid mueve sus roams (V19). Quedan 587 de 600 pares y la banda no cambia.
- **Fallos esperados (13-12).** Pasan a fallo esperado hasta #1536 la media de la cuota de bajas del jungla del pool control (3,60 pp; límite 3,5), la del mid tanque del pool real (4,38 pp; en el pro los mid tanque roamean más), K30 (−0,29 frente a −0,295) y las peleas de dos o más muertes antes del 14:00 (1,47 por 10 minutos frente a 1,18 del pro; el roam convierte una muerte suelta en una pelea de dos). K8 del pool control (#1255) y el P90 del mid del pool control (#1402) vuelven a pasar. El tope pasa de 20 a 22.
- La cuota de ganks con una sola muerte (90 % en el sim, 55 % en el pro) va a #1535.

Diseño:

- **Roam** (flujo 48, por partida, minuto y disputa de la baja que sigue): después de una línea, un gank o un dive con una baja del lado S en la línea L antes del 14:00. El roamer de S (el mid hacia top o bot; el apoyo hacia top o mid; en top, uno de los dos con el reparto pro) tiene que estar vivo, en pie desde 30 s antes y fuera de esa jugada. En esos 30 s no puede tomar parte en otra baja (tampoco en un roam anterior) ni tener una jugada en su propia línea (#1539).
- **Cuándo llega:** de 1 a 15 s después de la baja, con los huecos pro entre las muertes de un momento.
- **Probabilidad:** la pro de la línea (jugadas entre situaciones) × `ROAM_SCALE` × la tasa del tipo de su campeón, movida un 0,5 % por punto de Roaming y de Presión de línea sobre 72 (la media de los mids y apoyos titulares reales). Se reduce a la mitad si su equipo perdió la prioridad de su propia línea, y nunca llega a 0 (V16, V19).
- **Quién gana:** la disputa de jungla tras la primera baja, con `roaming` y `lanePressure` del roamer para S y `anticipation` (la media del rival) para el otro; `numbers` sale de los que quedan en pie. Si gana S, muere un segundo rival: las víctimas pro de su línea, sin las de la primera baja. El autor sale de los autores pro y el roamer siempre entra. Si pierde S, no hay hecho.
- **Farmeo:** el roamer pierde su oro pasivo de los 30 s que está fuera (`ROAM_AWAY`) en ese minuto. Pesa 0,3 en las disputas decisivas.
- **Constante.** `ROAM_SCALE` (8.700) se fijó en el pool real con las semillas 0–999 para que los roams salgan como en el pro (0,372; pro 0,378), antes de sumar el tipo de campeón. Con el tipo da 0,385 y no se reajusta. Desde #1347 es `rules.plays.roam`.

Medida local (semillas 0–999 por pool, `SIM_VERSION` 53 → 54):

| Medida | E5 | E6 | Pro |
| --- | --- | --- | --- |
| K70 bajas de roam antes del 14:00 (real) | 0,21 (300 semillas) | 1,32 | 1,27 (banda ±15 %) |
| Roams por partida (real / real-champions / packaged / control) | — | 0,385 / 0,304 / 0,355 / 0,286 | 0,378 |
| K63 muertes sueltas antes del 14:00 (ídem) | 3,41 / 3,10 / 3,10 / 3,21 | 3,07 / 2,83 / 2,80 / 2,96 | 2,82 (techo 3,42) |
| K62 momentos antes del 14:00 (ídem) | 4,84 / 4,52 / 4,47 / 4,58 | 4,84 / 4,51 / 4,46 / 4,58 | 4,25 (techo 5,0) |
| K24 bajas sin asistencia de top o mid (ídem) | 0,98 / 0,97 / 0,96 / 1,09 | 0,98 / 0,97 / 0,96 / 1,09 | 1,19 (banda 0,9–1,5) |
| K65 bajas de gank (real) | 1,92 | 1,92 | 1,90 |
| K8 distancia entre roles (ídem) | — / 4,60 / — / 5,17 | 4,27 / 2,47 / 2,35 / 3,02 | ≤ 5 |
| K71 tipos distintos en la partida mediana (real) | 12 | 13 | ≥ 13 |

En el CI (tres bloques de 4.000 partidas por pool): K70 da 1,27 / 1,28 / 1,28 en el pool real, y K71, 13 tipos en la partida mediana en todos los pools. Las líneas son el tipo más repetido: entre el 93,2 y el 94,5 % de las partidas tienen el mismo número, cerca del límite del 95 %.

**Roamer libre (#1539, `SIM_VERSION` 55 → 56).** En el CI, K70 baja de 1,27 / 1,28 / 1,28 a 1,23 / 1,25 / 1,24 en el pool real (banda 1,08–1,46) y K63 (real) sube de 3,11 a 3,13 (techo 3,42). Solo cambia un veredicto del informe: la P10 de participación del top del pool packaged en el bloque 4.000 (8,7 → 9,1; límite 9). El test la mide en el bloque 0 (7,7) y pasa. El usuario aprobó el 14-12 exigir que el roamer salga libre (en vez de recortar su ausencia) y dejar esa fila sin fallo esperado; se vigila en #1536.

**Respuestas a los ganks (#1535, `SIM_VERSION` 56 → 57).** En el pro (1.721 timelines), el 54,5 % de las bajas de gank (contadas como K65 del pro: laner muerto en una línea antes del 14:00 con el jungla del asesino) es la única muerte de su momento; en el sim era el 81 %. De los 2.875 momentos de gank, 1.126 (39 %) tienen una baja de roam: son de los roams de E6, que ya dan K70. Opción elegida por el usuario (14-12, opción A, junto con el ritmo temprano de #1536):

- **Datos.** `pro-ganks.json` (`gankTrades`, con su contrato y su test de tamaño: menos de 1.400 caracteres; ocupa 1.372) publica los momentos de gank **sin baja de roam** (1.749; el 70,6 % es un 1-0) por bajas del lado cazado y del que gankea, el rol de las demás muertes de cada lado por línea del gank y rol de su primera víctima, y dónde caen. Va aparte de `pro-plays.json`, que no pasa de 6.000 caracteres (usuario, 14-12). Tras un gank al ADC, la siguiente muerte del lado cazado es casi siempre su support (92 de 132), y al revés (82 de 117). `earlyTrades` ya no cuenta los momentos con baja de gank. `timelines.json` (`variety.loneGanks`) da el valor pro de K72.
- **Respuesta.** Tras un gank con baja antes del 14:00, el flujo 56 saca el marcador del momento y añade peleas (`fight`) en los segundos siguientes, con los huecos pro entre muertes. Cada muerte cae donde caen las de esos momentos pro (`gankTrades.zones`, desde el lado de la víctima): su línea 64 %, río 19 %, foso 1 %, jungla propia 8 % y rival 7 %. El río va al foso de su mitad, porque el mapa no tiene río (como en E5); las muertes seguidas en una zona son una pelea (usuario, 14-12). Un laner de otra línea cae en la suya, en su mitad del mapa (usuario, 14-12). No hay respuesta si en el momento ya hay un roam o un mid o support fuera de su línea. En una muerte en una línea solo matan o asisten los laners de esa línea y los junglas (usuario, 14-12); en el río, un foso o la jungla, cualquiera salvo un mid o support que estaría de roam (fuera de la línea de esa muerte). Cada pelea ve las muertes y los recursos gastados de las anteriores, y cada muerte llega en un segundo posterior a la anterior, dentro del minuto (revisión del PR #1557). Solo con el calendario real; la respuesta no cambia el evento inicial.
- **Peleas tempranas.** Su tasa antes del 14:00 sale de las escaramuzas pro fuera de las líneas y sin baja de gank (1.167 momentos), en vez de las 1.597 de antes.
- **Tests de zona.** La prueba de zona de las peleas tempranas (E5: 3 de cada 10 en la jungla, el resto en los fosos) mide las partidas sin respuestas, y la de `fights.test.ts` admite la línea antes del 14:00 (aceptado por el usuario el 14-12).
- **Dive cambiado.** En un dive ganado y cambiado, la víctima moría y después mataba al que buceaba (#528). Ahora el que bucea cae un segundo después de su baja, a manos de un defensor en pie, y esa baja paga también la bolsa de sus asistentes.

En el CI (tres bloques de 4.000 partidas por pool; bloques 0 / 4.000 / 8.000, pool real salvo donde se dice):

| Medida | `main` (56) | #1535 (57) | Pro / banda |
| --- | --- | --- | --- |
| K72 bajas de gank solas en su momento | — | 61,6 / 62,2 / 62,1 % | 54,5 % (±10 pp) |
| K70 bajas de roam antes del 14:00 | 1,23 / 1,25 / 1,24 | 1,25 / 1,27 / 1,26 | 1,08–1,46 |
| K69 bajas en la jungla de la víctima antes del 14:00 | 0,84 / 0,80 / 0,80 | 0,71 / 0,69 / 0,67 | 0,65–0,89 |
| K62 momentos antes del 14:00 | 4,81 / 4,79 / 4,77 | 4,54 / 4,51 / 4,51 | 4,25 (±0,75) |
| K63 muertes sueltas antes del 14:00 | 3,13 / 3,11 / 3,13 | 2,96 / 2,96 / 2,96 | 2,82 (techo 3,42) |
| K65 bajas de gank | 1,90 / 1,89 / 1,89 | 1,90 / 1,89 / 1,90 | 1,90 (±15 %) |
| K71 partidas con el número de líneas más repetido, todos los pools | 93,2–94,5 % | — | Fuera de K71 (usuario, 14-12) |
| K18 partidas con pentakill, bloque 0: control / packaged / real-champions | 1,32 / 1,32 / 1,30 % | 1,13 / 1,18 / 1,10 % | ≥ 1,2 %: fallo esperado hasta #1536 |
| K47 mediana del daño por minuto del ADC, real-champions (bloques 4.000 y 8.000) | 703 / 701 | 693 / 694 | 732 ±5 %: fallo esperado hasta #1536 |
| K47 P10 del daño por minuto del jungla, real-champions | 229 / 226 / 228 | 227 / 225 / 228 | 248 ±10 %; con 4.000 partidas (10,006 % en las 1.000 del test; usuario, 14-12) |

En local (semillas 0–999), las muertes antes del 14:00 bajan de 7,77 a 7,28 por partida (pro 6,71) y las peleas de dos o más muertes antes del 14:00, de 1,73 a 1,68 (pro 1,42). Sin respuesta tras un gank a un jungla, el test lento de su ritmo (fight-rate, cuatro errores estándar) vuelve a pasar y el tope baja a 20. Vuelven a pasar los tres fallos esperados de #1536 que dejaron los roams: la media de bajas del jungla del pool control, el mid tanque del pool real y lo que pierde el equipo del mid de poca compostura (K30, medido en 2.400 pares: 1,08 pp; 0,83 en 600). El tope del [inventario](../audits/2026-12-09-fallos-esperados.md) baja de 22 a 21 (usuario, 14-12).

**Movilidad y alcance (E10, #1548, `SIM_VERSION` 57 → 58).** En el pro (1.703 timelines con sus picks), un laner con movilidad 7–10 muere menos por pick que uno de 0–6, y un support melee muere más en las peleas. Son razones de tasas por pick, estratificadas por rol y por el otro atributo (`timeline-mobility.ts`, publicadas en `pro-champions.json`). Aprobado por el usuario (14-12): solo lo que muestra el pro.

| Comparación (pro) | Razón por pick (IC 95 %) |
| --- | --- |
| Movilidad 7–10 frente a 0–6, bajas de gank antes del 14:00 | 0,86 (0,79–0,93) |
| 7–10 frente a 0–6, muertes bajo la torre propia, toda la partida | 0,87 (0,80–0,91) |
| … de ellas, bajas de gank | 0,90 (0,81–1,01) |
| … de ellas, las demás | 0,85 (0,78–0,92) |
| Support melee frente a ranged, muertes en peleas (momentos de 2 o más), toda la partida | 1,38 (1,32–1,45) |
| 4–6 frente a 0–3 en ganks (por eso el corte en 7) | 1,01 (0,92–1,11) |
| Movilidad en peleas; melee en los demás roles | 1,01 y 1,00: sin efecto |

Diseño:

- **Melee:** campo `melee` de cada campeón (alcance de ataque de Riot ≤ 250), con migración v11 de la copia del contenido de las carreras guardadas (`schema-v10.sql`).
- **Pesos por pick:** cada efecto es un peso sobre quién muere, no una probabilidad nueva. Sobre los picks pro de cada rol el peso medio es el de antes, así que el total del rol no cambia. El jungla no cambia.
- **Ganks:** desde #1577 la línea sale al azar y el gank sigue o no según la movilidad de su víctima. Antes elegía la línea con laners menos móviles por la media de los dos lados, y eso diluía el peso de cada uno. El calendario de hoy no cambia.
- **Bajo la torre (revisión del 15-12, decisión del usuario):** gank y dive no se suman sobre la misma muerte. Una baja de gank ya pesa por movilidad en el gank, así que `markUnderTower` la marca bajo torre con la cuota pro sin peso: en el pro, las bajas de gank bajo la torre mantienen la razón del gank (0,90). Las demás bajas bajo torre pesan con la razón pro de esas bajas (`towerOther`, 0,85). Una jugada con varios muertos pesa el producto de sus pesos, así que cada laner mantiene su razón muera con quien muera. El dive elige línea y víctima como antes (al azar, y en bot por las muertes pro de ADC y support) y sigue con el peso de la víctima frente al de su equipo (sus laners, cada uno por su probabilidad de salir en el sorteo, desde el draft); la tasa sube en el mayor cociente posible, así que contra cualquier equipo el total de dives es el pro, también en los pools sin la mezcla pro (opción B, 15-12). Antes, el peso por línea y la media de los muertos diluían la razón (dive 0,96, peleas 0,94) y la doble cuenta bajaba la de los ganks (0,75): el total salía en banda solo porque los errores se compensaban.
- **Peleas:** el support melee pesa más al sortear quién muere, también en las respuestas a los ganks (#1535). Como el sorteo es sin repetición, con 2 o más muertos un peso mueve menos las muertes por pick. Por eso el peso de un sorteo (`fight-draw.ts`) se calcula una vez, en enteros, a partir de los momentos pro de 2 o más muertes (`trades`, `earlyTrades`) y `FIGHT_DEATHS`, para que el support melee muera 1,38 veces más por pick que el ranged. Sale 1,56 frente a 0,78 (razón 2,0). Ninguna semilla interviene. Desde #1869 el sorteo apunta a 1,43 para que la pelea entera dé 1,38 (1,64 frente a 0,76, razón 2,16), y pesa también en las cazadas.
- **Desglose:** una baja de gank o dive de un laner de movilidad 0–6 lleva la causa «Poca movilidad», y una pelea en la que murió el support melee del perdedor, «Support melee». Las dos valen 0 puntos, como el ace: explican quién murió, no quién ganó.
- **Flash y alcance en asedios:** sin cambio. El pro no los muestra.

Medida (pool real, bloques 0 / 4.000 / 8.000 de 4.000 partidas en Actions, con todo #1548):

| K73 | Sin pesos | Con pesos | Pro (IC 95 %) |
| --- | --- | --- | --- |
| Bajas de gank por pick, móvil frente a inmóvil | 1,03 | 0,90 / 0,93 / 0,88 | 0,86 (0,79–0,93) |
| Muertes bajo la torre propia por pick, móvil frente a inmóvil | 1,05 | 0,88 / 0,90 / 0,84 | 0,87 (0,80–0,91) |
| … de ellas, bajas de gank | — | 0,90 / 0,92 / 0,86 | 0,90 (0,81–1,01) |
| … de ellas, las demás | — | 0,87 / 0,89 / 0,83 | 0,85 (0,78–0,92) |
| Muertes en peleas por pick, support melee frente a ranged | 1,03 | 1,38 / 1,36 / 1,44 | 1,38 (1,32–1,45) |

K68: 2,90 / 2,89 / 2,84 bajas de dive por partida (pro 3,04) y 90,2 / 91,0 / 90,6 % de éxito (pro 89,7). K72: 62,1 / 61,7 / 62,9 %.

Con solo el peso en la disputa de dive y el de la pelea igual a la razón pro, salían 0,95 y 1,15. La mayoría de las muertes bajo torre no son de la disputa de dive, y el sorteo sin repetición diluía el peso (decisión del usuario, 14-12, opción B).

**Torres del mismo minuto (#1548).** Las cazadas, los asedios y los dives se resuelven después de las estructuras de su minuto. Antes, una baja en el 23:42 se marcaba bajo la torre interior si la exterior caía en el 23:43 (semilla 28). Ahora cada lado guarda el segundo en que cayó cada torre (`towerSeconds`), y la marca solo cuenta las caídas hasta el segundo de la baja.

**Bandas de la serie lenta con E10 (decisiones del usuario, 14-12).** El mid tanque del pool real cae en un escalón (3,59 pp en 1.000 partidas): se mide en 4.000, como el de campeones reales. Los fallos esperados que pasan en el bloque medido vuelven a `holds` y el tope del [inventario](../audits/2026-12-09-fallos-esperados.md) baja de 20 a 19:

| Banda | Bloque 0 / 4.000 / 8.000 | Límite |
| --- | --- | --- |
| K18 partidas con pentakill, pools control y empaquetado | 1,20 / 1,60 / 1,35 y 1,20 / 1,57 / 1,38 % | ≥ 1,2 |
| K16 P90 de la ventaja del ganador, campeones reales (4.000 partidas) | 19.994 / 19.653 / 19.562 | ≤ 20.000 |
| K6 jungla asesino, campeones reales | 3,33 / 3,13 / 3,33 pp | ≤ 3,5 |
| K40 del primer inhibidor del ganador al final, pool real | 2,0 / 2,1 / 2,0 min | ≤ 2 |

K18 sigue fallando en campeones reales (1,13), en el mismo sitio. **El P90 de K16 se mide en 12.000 partidas** (decisión del usuario, 15-12): en 4.000 cambiaba de veredicto con cada paso. Las partidas de las semillas 4.000 a 11.999 se juegan en partes de 500, cada una un test. Da 19.425 (control), 19.543 (empaquetado), 19.789 (campeones reales) y 19.823 (real): pasa en todos y #1390 se cierra. **La cuota de muertes del support del pool control** baja al 18,0 % (3,53 pp; límite 3,5) porque sus supports son todos carries ranged y el peso melee es el de la mezcla pro: fallo esperado hasta #1571. El tope queda en 19. La comparación de notas de K30 (el mid de poca compostura frente a sus compañeros) pasa a fallo esperado hasta #1568: en 2.400 pares la diferencia es +0,01 ± 0,07, y cambia de signo con cualquier cambio en quién muere.

**Primera víctima y recuento de ganks (#1567, `SIM_VERSION` 59, decisión del 15-12).** Si no queda un laner vivo de esa línea, el gank se registra sin baja. En bot, si ambos viven, el flujo de víctimas pondera las primeras bajas pro de ADC y support (668 y 404) por la movilidad de cada uno, y el calendario conserva el peso de movilidad de la línea. Eso fue así hasta [#1577](08-simulacion-de-partida.md#muertes-y-farmeo-como-en-el-pro-1869-1577-1898-1916): ahora la movilidad decide si el gank sigue. El jungla puede caer en la respuesta.

K65 y K72 cuentan las mismas bajas de cualquier jugada antes del 14:00 en una línea, con víctima distinta del jungla y con el jungla rival como autor o asistente. El informe conserva aparte las bajas etiquetadas como gank. De los 2.875 momentos pro, se toma la primera baja que cumple K65, aunque antes muera otro jugador. Para `firstBot` cuentan también los momentos con roam. El reparto de respuestas sigue excluyéndolos.

**Temple (#1568, decisión del 15-12).** La comparación con los compañeros se sustituye por la caída de nota del propio mid y la comprobación directa de la probabilidad por línea de [K30](08-simulacion-de-partida.md). En 7.200 pares, el equipo pierde 1,25 pp (23, 29 y 38 victorias menos por bloque). La nota del mid cambia −0,265 (IC del 95 % de −0,332 a −0,198). K30 y K42 del jungla real vuelven a pasar.

**Calibración de E11 (decisión del 15-12).** En el pool control pasan a fallo esperado la cuota de muertes del mid (K6) y las partidas con pentakill (K18) hasta [#1571](https://github.com/nbfrodri/riftlegends/issues/1571). El [inventario](../audits/2026-12-09-fallos-esperados.md) queda en 19.

En K73, la razón de muertes por gank de laners móviles frente a inmóviles pasa en el bloque del test y supera el límite de 0,93 solo en los bloques 4.000 y 8.000 (0,93 / 0,94 / 0,93 redondeados). Se aceptó en E11 y lo arregla [#1577](08-simulacion-de-partida.md#muertes-y-farmeo-como-en-el-pro-1869-1577-1898-1916): la movilidad pesa en si el gank sigue, no en qué línea ni en qué laner se elige.

**Dives con las torres de su segundo (E12, #1570, `SIM_VERSION` 60).** La disputa de dive usa la regla de #1548: cuenta solo las torres caídas hasta su segundo (`towersDownAt`, común con la marca bajo torre). Una torre que cae más tarde en el mismo minuto sigue en pie: abre su calle, entra en la tasa y da el `tier` del dive. Pasaba cuando un empuje resuelto antes en el minuto tiraba la torre en un segundo posterior (semilla 1.723 del montaje ficticio: dive en el 34:44 bajo la torre interior de bot, con la exterior cayendo en el 34:54), en 1 de cada 1.567 dives. En la calibración de tres bloques ninguna banda cambia de veredicto.

**Asedios con las torres de su segundo (E13, #1588, `SIM_VERSION` 61).** El asedio aplica la regla de E12: la tasa, el `tier` y las calles que puede asediar cuentan solo las torres caídas hasta su segundo (`towersDownAt`). Si la torre en pie cae más tarde en el mismo minuto, no se asedia. Su caída, resuelta antes, ya pagó todas sus placas. Pasaba cuando un empuje resuelto antes en el minuto tiraba la torre en un segundo posterior. Por ejemplo, en la semilla 4 del montaje ficticio, un asedio del 17:07 quitó placas a la torre interior de bot de red, y la exterior cayó en el 17:11. Eran 21 asedios en 300 partidas.

**Torres del nexo e inhibidores de su segundo (E14, #1597, `SIM_VERSION` 62).** La regla de #1548 llega a lo que quedaba: la ventaja por estructuras abiertas (`edge`), el alcance de un empuje o una ventana (`reach`), el objetivo de una conversión (`target`) y el compromiso de la ventana con un inhibidor caído. Cada torre del nexo y cada inhibidor guardan su última caída y cuándo volvían antes de ella (`LastFall`), así que uno que cae más tarde en el mismo minuto sigue en pie. Pasaba cuando un empuje resuelto antes en el minuto tiraba la estructura en un segundo posterior. Por ejemplo, en la semilla 62 del montaje ficticio, un asedio del 28:16 contó la torre del nexo que cayó en el 28:19. Eran 23 de las 469 jugadas con ventaja por estructuras en 300 partidas. `towersDownAt` resta ahora las torres que caen después de su segundo: con el estado de una partida da lo mismo.

**Segundos inhibidores y torres de base como los pros (E15, #1474, `SIM_VERSION` 63).** Con los primeros inhibidores ya en el ritmo pro (K19), los siguientes caían el doble (1,23 por partida; pro 0,63). La causa estaba antes: las torres de base caían pronto y a menudo, así que la base quedaba abierta mucho tiempo. Cambia esto:

- **Torre de base camino de su inhibidor:** un empuje solo tira la torre de base si presiona (el mismo alcance que el inhibidor), y si la tira sigue a por el inhibidor de esa calle. En el pro, el 96 % de las torres de base cae en el mismo empuje que su inhibidor.
- **El siguiente inhibidor con la base abierta:** con el alcance de un empuje (defensores para cerrar, uno más con dos de ventaja o el barón) cae como antes. Sin ese alcance, un bando va a por él en un minuto con la probabilidad con que el pro lo toma (y aún tiene que ganar el empuje): 0,11 por minuto de base abierta sin alcance (`openBase` en `pro-plays.json`: 202 inhibidores en 105.438 s).
- **Un inhibidor por bando y minuto** en los empujes, y una ventana con la base abierta va a por las torres del nexo antes que a por un barón.

| Real, 1.000 partidas | Antes | E15 | Pro |
| --- | --- | --- | --- |
| Inhibidores por partida | 2,24 | 1,84 | 1,69 |
| Segundos o posteriores | 1,23 | 0,83 | 0,63 |
| Torres de base por partida | 2,57 | 1,68 | 1,76 |
| Torres de base antes del 25:00 | 47 % | 12 % | 12 % |
| Barones con la base abierta | 0,26 | 0,16 | 0,10 |
| K19, inhibidores con más vivos | 70,7 % | 75,8 % | 67,7 % |

Las bandas nuevas (inhibidores por partida, segundos inhibidores, torres de base por partida y antes del 25:00) comparan 600 partidas del pool real con el pro a 4 errores estándar.

Probado y descartado: ir a por el nexo con la base abierta según cuántas partidas pro acabaron en 60 s tras su primer inhibidor. Cerraba partidas con los cinco defensores vivos y K21 (perdedor con 3 o más muertos al final) bajaba de 70–75 % a 59–63 % (pro 79,1). Con E15 cambian los fallos esperados, aprobados por el usuario (16-12). Salen K40 del pool real (133 s en 4.000 partidas, máximo 120; ya fuera en `main` en los bloques 4.000 y 8.000; #1673) y K18 del pool empaquetado (1,175 %, mínimo 1,2; #1536). Vuelven a pasar K18 de control y de campeones reales y la mediana del daño del ADC de campeones reales. El tope baja a 18. K4 de la partida suelta con contenido ficticio pasa de 4.900 a 5.400 partidas: con 4.900 solo 1.413 iban 3.000 abajo en el 20:00 (mínimo 1.500); con 5.400 son 1.568 y la tasa es 27,2 %. En el informe, K4 de control y empaquetado queda en 30,3–30,9 % (máximo 30) en los bloques de 4.000 (#1672); con las torres de base camino de su inhibidor, el que va por delante ya no gana oro tirándolas sin alcance.

**Segundo de cada calle tras un inhibidor encadenado (E16, #1682, `SIM_VERSION` 64).** Desde E15, el inhibidor al que sigue un empuje contaba como un empuje más: la calle siguiente tomaba un segundo posterior del minuto, o el 59 si no quedaban. Ahora cada calle que toma una estructura toma el siguiente segundo, y el inhibidor encadenado cae en el de su torre de base. En la calibración de tres bloques ningún veredicto cambia: K40 del pool real (#1673) y K4 de control y empaquetado (#1672) siguen igual, así que no salen de este fallo.

**Torres interiores al ritmo pro (E17, #1478, `SIM_VERSION` 65).** La torre interior caía antes que la exterior, de 4 a 6 veces el ritmo pro entre el 15:00 y el 25:00. Un empuje la toma ahora como a la exterior y cada bando va a por ella en un minuto con la proporción pro por tramo. Detalle y cifras en la [ampliación del plan 38](38-estructuras-economia-y-cierre.md#ampliación-torres-interiores-al-ritmo-pro-1478). El barón presiona ahora la base sus 3 minutos enteros, para que K19 siga en banda. Vuelven a pasar la mediana del daño del jungla del pool de campeones reales (K47), K18 del empaquetado, K31, K35 de alma y K6 de control; K40 sigue en #1673 y K25 del pool real pasa de #1471 a #540 (usuario, 18-12).

**Peleas por fase (E18, #1471, `SIM_VERSION` 66).** Por minuto el sim ya mataba como el pro, pero el tamaño de las peleas no crecía con la partida: el perdedor perdía 1 + Binomial(4, p) en toda ella. Ahora una pelea desde el 14:00 toma el marcador de las peleas pro de dos o más muertes de su tramo, hasta el 25:00 o después (`pro-fights.json`), inclinado por la agresividad y el posicionamiento de cada lado. Como ya no acaba 1–0, su probabilidad baja al 86,4 % de la de antes (la parte de dos o más muertes que daba el binomio), y se mantiene la tasa pro de esas peleas. Un ace es pentakill tantas veces como los aces pro (277 pentakills en 13.607 partidas sobre 0,59 aces por partida: 3,4 %).

| 4.000 partidas, pool real | Antes | Ahora | Pro |
| --- | --- | --- | --- |
| Muertes por pelea (2+): 14–25 / 25+ | 3,49 / 3,49 | 3,41 / 3,87 | 3,31 / 3,77 |
| Muertes cada 10 min: 14–25 / 25+ | 10,77 / 13,79 | 10,24 / 14,33 | 9,59 / 14,34 |
| Peleas de 2+ cada 10 min: 14–25 / 25+ | 2,35 / 3,18 | 2,33 / 3,12 | 2,18 / 3,23 |
| Aces de una pelea por partida | 0,10 | 0,48 | 0,59 |
| Muertes sueltas desde el 14:00 (K63) | 4,76 | 4,11 | 4,20 |

K40 del pool real vuelve a pasar (1,7, 1,8 y 1,9 min en los tres bloques; #1673) y K26 (aces) sube de 0,05 a 0,26–0,30 por partida (pro 0,94; sigue en #540). Con peleas tardías más grandes, K4 (remontadas) sale del 30 % en el pool real (32,9 % en las 1.000 partidas del test) y vuelve a pasar en control y en el empaquetado; sigue en #1672 (decisión del usuario del 20-12). En las 1.000 partidas del test, tres cuotas de K6 caen en su borde y pasan a medirse con 4.000, bloque 0, como el P90 del mid y del jungla: el P90 de bajas del top en control (7,15 frente a 4,3 en 4.000; límite 6,5), la media de muertes del mid en control (3,60 y 3,0; límite 3,5) y las bajas del jungla asesino en campeones reales (3,65 y 3,2; límite 3,5). K42 del jungla (#1812) y K47 del support (#1813) del pool real vuelven a pasar (decisión del usuario del 20-12). K19, torres de base por partida, cae a 1,47 (pro 1,76): pasaba por compensación, con 0,61 tras el primer inhibidor del ganador frente a 0,45 pro; E18 arregla ese tramo y lo que falta antes del primer inhibidor (1,01 frente a 1,20) sigue en #1848.

**Calles de la base e inhibidores como los pros (E19, #1848, `SIM_VERSION` 67).** El sim rompía la base casi siempre por una sola calle y las torres de base no llegaban al pro. Cada probabilidad sale de `pro-towers.json`, salvo `NEXT_TAKEN`, que se mide en el sim:

- **Primer inhibidor según las calles abiertas:** un bando con alcance va a por él tantas veces como los pros tras una pelea con tres o más muertos, frente a tenerlas abiertas las tres: 30 % con una calle abierta, 60 % con dos y 79 % con tres. Desde #2073 va por minuto ([plan 08](08-simulacion-de-partida.md#cerrar-la-partida-y-el-primer-barón-2073)).
- **Torre de base sin alcance:** antes del primer inhibidor, un bando sin alcance toma una en el 1,8 % de los minutos que está expuesta (`baseWithoutReach`). Cambia la regla de E15, que la ataba al alcance. Desde #1951 depende de las calles abiertas: 0,9, 1,9 y 2,9 % con una, dos y tres.
- **De la torre de base a su inhibidor:** el empuje sigue el 59 % de las veces, como los pros sin una pelea ganada en el minuto anterior, y no siempre (`baseTurretChain`). Desde #1951, sin alcance sigue el 43 %.
- **Ventana tras una pelea:** si da tiempo a acabar la partida, va a por el nexo. El tiempo se cuenta paso a paso: cada estructura, con el segundo en que se ataca y las anteriores ya caídas; no prevé a un defensor que reaparece por el camino (#1869). Si no da tiempo, va a por las torres del nexo si están a tiro y después a por un objetivo libre (barón, dragón anciano, dragón o heraldo). Entre las demás estructuras, toma primero una torre exterior en pie: en el pro, el 92 % de las primeras torres lo son.
- **Tras un inhibidor, desde el 25:00:** durante 30 s hay peleas al ritmo pro, 2,4 veces el normal (`inhibitorFights`). Un inhibidor caído antes del 25:00 no cuenta, como en la muestra pro. Una pelea ganada con la base rival abierta se convierte antes (`openBaseDelays`).
- **Siguiente inhibidor sin alcance:** la probabilidad de perder el empuje se aplicaba dos veces. Un bando va ahora a por él en la mitad de los minutos y lo toma en el 11 %, el ritmo pro. `NEXT_TAKEN` (22,5 % de los intentos lo toman) se mide en 8.000 partidas.

| Pool real | Antes | E19 | Pro |
| --- | --- | --- | --- |
| Torres de base por partida (8.000 partidas) | 1,50 | 1,61 | 1,76 |
| Inhibidores por partida (8.000 partidas) | 1,67 | 1,56 | 1,69 |
| Calles con la torre interior caída al primer inhibidor del ganador: 1 / 2 / 3 | 64 / 29 / 6 % (600 partidas) | 31 / 44 / 25 % (8.000) | 17 / 38 / 44 % |
| Del primer inhibidor del ganador al final, P50 (4.000 partidas) | 1,7 min | 1,0 min | 0,7 min |

Las torres de base por partida vuelven a su banda en el test. De 13 bloques de 600 partidas pasan 9, y los inhibidores, 11.

**Fallos esperados de E19 (decisión del usuario, 21-12), hasta [#1869](https://github.com/nbfrodri/riftlegends/issues/1869).** El tope queda en 19: salen de la lista las torres de base y K4 del pool real, y entran seis.

| Prueba | Pool | Medido | Límite |
| --- | --- | --- | --- |
| K19, barón tomado con más vivos (a pp del pro) | control / empaquetado | 10,42 / 10,20 | 10 |
| K6, P90 de la cuota de bajas del jungla (pp) | control / campeones reales | 9,53 / 7,57 | 7,5 |
| K8, distancia entre notas medias por rol | real | 5,10 | 5 |
| K42, media de CS por minuto del jungla (% bajo el pro) | real | 5,22 | 5 |

Probado y descartado:

- **Torres interiores desde el 20:00 según el alcance** (con pocos defensores o el barón, o sin ellos): se detalla en el [plan 38](38-estructuras-economia-y-cierre.md#ampliación-torres-interiores-al-ritmo-pro-1478).
- **Empuje final** que tira las torres de base de otras calles: contaba dos veces las que ya caían y K19 se pasaba por arriba (1,91).

**Efectos de los dives tras E10 y E11 (#1514, decisión del usuario del 15-12).** Medido en E12. El pro sale de la caché de timelines (1.721 partidas) y el sim, de 2.000 partidas por pool.

- **Orden de muertes en un dive con intercambio:** el que bucea cae 1 s después de su baja (`fightSecond`), ya desde la revisión de #1557.
- **K6, cuotas por tipo:** la participación del top del pool empaquetado está en banda en los bloques 0, 4.000 y 8.000 (3,3 / 6,1 / 0,0; 3,7 / 6,1 / 0,0; 3,5 / 6,1 / 0,0 pp). El support asesino de campeones reales da 8,8 / 10,1 / 9,5 % (pro 12,31; límite 8,81): sale solo en el bloque 0 del informe, por unas 0,01 pp, y E12 no lo mueve. Se acepta y la fila queda como está.
- **Atacante por calle:** el pro reparte los dives según las torres de los dos lados, como el sim. Casi nadie bucea al equipo que va por delante. No cambia nada.

| Dives por minuto de calle desde el 14:00 (calles con torre del defensor / del atacante) | Sim (real) | Pro |
| --- | --- | --- |
| 3 / 3 | 0,0024 | 0,0030 |
| 3 / 0 | 0,0004 | 0,0007 |
| 1 / 3 | 0,0051 | 0,0051 |

- **El jungla en las bajas de dive (K68), sin banda:**

| Bajas de dive con el jungla del atacante, % | Sim real / campeones reales | Pro |
| --- | --- | --- |
| Antes del 14:00, total | 72,8 / 69,5 | 64,4 |
| … de gank | 100 / 100 | 100 |
| … de pelea | 82 / 83 | 20 |
| … de línea | 0 / 0 | 34 |
| … de dive (`JUNGLER_HELP`) | 13 / 13 | 0 (el pro define el dive sin jungla) |
| Desde el 14:00, total | 70,8 / 70,8 | 68,0 |
| … de pelea | 71 / 72 | 70 |
| … de cazada | 71 / 70 | 100 |
| … de dive | 71 / 67 | 0 |

La ayuda del jungla en los dives (decisión del 12-12) mantiene su nota (K8). El exceso antes del 14:00 viene sobre todo de las peleas tempranas bajo torre.

**Asedios (E3, #1397).** Del mismo resumen (`pnpm data:timelines --offline --through 2026-12-06`), `pro-plays.json` (`sieges`) publica los asedios pro: las placas que un equipo quita a una torre de calle, cada una a 30 s o menos de la anterior, desde el 15:00 (hasta #2028, desde el 14:00) y sin que la torre caiga. Las de antes son las [placas de las líneas](#placas-antes-del-1500-2028).

| Medida pro | Valor |
| --- | --- |
| Torres de calle que caen con sus 5 placas quitadas | 99 %; la última cae con la torre en el 97 % |
| Placas por partida: en la caída de su torre / en torres que no caen | 48,5 / 6,6 |
| Asedios por partida | 11,1 (19.184) |
| Asedios por minuto de una calle con torre en pie: desde 15:00 / 20:00 / 25:00 / 30:00 / 35:00 | 0,160 / 0,101 / 0,084 / 0,077 / 0,069 |
| Placas por asedio: 1 / 2 / 3 / 4+ | 60,3 / 24,5 / 10,9 / 4,3 % |
| Pokes (el objetivo de un foso junto a su línea cae en los 90 s siguientes) | 28,3 %; el equipo que asedia lo toma en el 61,7 % |

Diseño:

- **Placas de la torre.** Una torre de calle cae con las placas que le quedan (campo `plates` del hecho `tower`). Cada placa paga una vez: la torre da `economy.tower` (850) menos 120 por placa ya quitada. El oro plano por torre de 26.01 (850 ≈ 250 global + 5 placas de 120) no cambia en total. Desde [#2270](38-estructuras-economia-y-cierre.md#las-placas-exteriores-pierden-valor-2270), las de la exterior valen menos con el tiempo.
- **Asedio** (`siege`): dos disputas, presión lateral (flujo 43) y poke (flujo 41, solo con un objetivo vivo en un foso junto a la línea). Cada minuto desde el 15:00 (hasta #2028, desde el 14:00), la probabilidad es la tasa pro de su tramo por las calles con torre en pie, repartida entre las dos con la cuota pro de pokes. La disputa `siege` (Gestión de oleadas, estructuras, composición y la Presión de línea media de los de línea) decide quién asedia; la línea sale al azar entre las del rival con 2 placas o más (el poke, solo junto al foso vivo). Toma de 1 a 4 placas con el reparto pro, deja siempre la última y paga 120 por placa. Sin nadie vivo en los dos lados no hay asedio.
- **Prioridad en el foso.** Un asedio da a su equipo la causa `lanePressure` (`SIEGE_PRIORITY_POINTS`, 1.500.000 puntos, aprobado por el usuario el 11-12) en el objetivo del foso junto a su línea (bot y mid: dragón y anciano; top y mid: heraldo y barón) hasta que acaba el minuto siguiente.
- **Cómo se midió la constante.** Pool real, semillas 0–999 (no una semilla): de los asedios seguidos en 90 s por el objetivo de un foso junto a su línea, el porcentaje que toma el equipo que asedia, como el pro (61,1 %). Con 1.000.000, 57,6 %; con 1.500.000, 60,2 %. La fila «E3 pokes» del informe de `pnpm calibrate:match` lo mide.
- Las constantes nuevas (`SIEGE_PRIORITY_POINTS` y los 1.500 puntos por punto de Presión de línea del asedio) están en `rules.plays.siege` desde #1347.
- **Aprobado por el usuario (11-12):** placas en el hecho `tower` con el oro neto de la torre, y 120 de oro nuevo por placa de asedio.

Medida local (pool real, semillas 0–999, `SIM_VERSION` 48 → paso E3):

| Medida | Antes | Después | Pro |
| --- | --- | --- | --- |
| K66 placas por partida (P10–P90) | 10,1 (7–12) | 57,7 (42–74) | 55,1 (44–69) |
| K66 por tramo: 0 / 5 / 10 / 15 / 20 / 25 / 30 / 35+ | 3,3 / 4,2 / 2,5 / 0 / 0 / 0 / 0 / 0 | 3,4 / 4,2 / 3,6 / 15,6 / 16,8 / 10,5 / 3,0 / 0,6 | 0,8 / 3,8 / 7,7 / 12,5 / 10,4 / 10,4 / 6,4 / 3,1 |
| Asedios por partida | — | 7,5 | 12,4 |
| Pokes / tomados por quien asedia | — | 39 % / 60,2 % | 30,0 % / 61,1 % |
| K16 ventaja del ganador a 30–34 min, P50 / P90 | — | 11.490 / 19.212 | ≤ 13.000 / ≤ 20.000 |

**K16 P90 del pool real vuelve a `holds` (decisión del usuario, 12-12):** con E3 la ventaja P90 del ganador queda bajo 20.000 en las 4.000 partidas del test, así que deja de ser fallo esperado y el tope del [inventario](../audits/2026-12-09-fallos-esperados.md) baja de 20 a 19. La P90 de la cuota de bajas del top del pool control también vuelve a pasar y se marca `holds` (12-12), pero comparte sitio con su media, que sigue fallando. **K30 en la final** (1,7 pp; 1,2 en 2.400 pares) y **la cuota de bajas del mid tanque** del pool de campeones reales (3,28 pp; 1,88 en 4.000 partidas) también vuelven a pasar y se marcan `holds` (12-12): K30 era su propio sitio, así que el tope baja a 18; el mid tanque comparte sitio con el jungla asesino, que sigue fallando.

**Cuota de bajas del jungla P90, pool control, en 4.000 partidas (aprobado por el usuario, 12-12).** Con E3 cae en un escalón: 35,29 % en 1.000 partidas (7,57 pp del pro, límite 7,5) frente a 36,00 % en 4.000 (6,86 pp). Los asedios no bajan la cuota del jungla: su media pasa de 19,50 a 19,48 % en 4.000 partidas y sus bajas por tipo de jugada no cambian. Se mide en 4.000 partidas, como la P10 del jungla y la P90 del mid.

**Otras bandas de la serie lenta con E3 (decisiones del usuario, 12-12).** Sin asedios (con placas), E3 da exactamente los números de la base: todo lo que cambia viene de los asedios.

| Banda | Base (1.000 / 4.000) | E3 (1.000 / 4.000) | Qué se hace |
| --- | --- | --- | --- |
| K6–K7 cuota de bajas del jungla engage, campeones reales (límite 3,5 pp) | 3,35 / 2,42 | 3,55 / 2,49 | Escalón: se mide en 4.000 partidas |
| K9 front-to-back sobre engage (banda 0–1,7 pp; pares) | 1,5 / 1,45 | 1,9 / 1,43 | Escalón: se mide en 4.000 pares |
| K4 partidas 3.000 abajo en el minuto 20, de 4.500 (mínimo 1.500) | 1.620 | 1.405 | Real (los asedios reparten el oro): 4.900 partidas; la tasa, 26,1 % en las dos |
| K40 del primer inhibidor del ganador al final, pool real (límite 120 s) | 120 / 120 | 121 / 123 | Real: fallo esperado hasta #1484. Ni sin prioridad en el foso (126 en 4.000) ni con «el lado sin inhibidor no asedia» (121 / 123) vuelve |

K66 por partida (media a ±5, P10 y P90 a ±6) es banda en el pool real. **Por tramo queda solo en el informe, sin banda (decisión del usuario, 11-12):** con ±5 por tramo falla el 20–25 (+6,4), porque las torres del sim caen antes que las pro entre el 15 y el 25 y sus placas caen con ellas. Hay menos asedios que en el pro por lo mismo, y porque las placas de la línea dejan muchas torres exteriores con una sola antes del 14:00.

#### Placas antes del 15:00 (#2028)

Aprobado por el usuario (27-12): las placas caen al ritmo de los pros, la quinta tira la torre y cada una paga su oro. `SIM_VERSION` 86, sin migración.

**Causa.** Antes del 15:00 caía una exterior en el 2 % de las partidas (pro 36 %) porque nada podía tirarla: los empujes empiezan en el 15:00, un asedio deja siempre una placa y las de la línea eran solo una etiqueta sobre su oro. En los pros no hay un empuje aparte: 789 de 797 caen con su quinta placa.

**Regla** (`contests/early-plates.ts`):

- **Cuándo.** Del 2:00 al 15:00, cada minuto y en cada calle puede caer una tanda de placas de la exterior. La probabilidad y el tamaño son las cuentas de los pros (`pro-plates.json`) por minuto, placas ya quitadas y calle, con mid aparte. Desde el 15:00 siguen los empujes y los asedios de E3, que antes empezaban en el 14:00.
- **Quién.** Quien gana la disputa de esa línea (desde el 14:00, la de asedio), con su desglose. Flujos propios, 64 a 66. Sin nadie vivo de la línea en los dos lados, no caen.
- **La quinta** tira la torre: es un hecho `tower` con las placas que quedaban. Las demás son un hecho `siege` con sus `plates`. Las de una línea ya no salen de su oro.
- **Oro.** 120 por placa, nuevo, para los de esa línea, como el oro local de 26.01 ([plan 38](38-estructuras-economia-y-cierre.md)). La torre paga 850 menos lo ya pagado: las placas que caen con ella, también para los de la línea, y el resto, mitad para la línea y mitad para los cinco, como cualquier torre. Repartido entre los cinco, K7 (cuota de oro del top) salía de su banda.
- **No son asedios.** Antes del 14:00 no dan prioridad en el foso (desde el 14:00, sí, como hasta ahora). Al elegir la jugada clave del resultado, y lo que aprende el entrenador que pierde, pesan como la línea y no como un asedio.
- **Ocupan a los de la línea.** Son una jugada de su línea en ese minuto, así que quien está en ella no hace un roam: 140 roams en 600 partidas, frente a 148 sin esa regla.
- **Asedios desde el 15:00.** Su tasa pro se cuenta también desde ahí: en el primer tramo, 0,160 por minuto y calle (con el minuto 14:00, más movido, 0,167).
- **Lo que ya caía.** De las caídas del 14:00 al 15:00 se resta la parte que ya tiran las ventanas tras una pelea ganada: 144 de 2.138 por 10.000 partidas, medido en 8.000. Antes del 14:00 son 17 y no se resta nada. Las 144 son de nuestra simulación, no del pro: hay que volver a medirlas si cambian esas ventanas, las peleas de antes del 15:00 o lo que cuesta una torre. #2073 las mide otra vez.

Nada se ajusta a una banda ni a una semilla. Con 8.000 partidas por pool (semillas 520.000 a 527.999):

| | Pro | Antes (84, otras semillas) | Pool real | Pool de control |
| --- | ---: | ---: | ---: | ---: |
| Exteriores antes del 15:00, por partida | 0,463 ± 0,017 | 0,019 | **0,479 ± 0,008** | 0,465 ± 0,008 |
| Partidas con alguna (%) | 35,9 | 1,9 | **40,7** | 39,8 |
| De ellas, en mid, por partida | 0,030 | | 0,032 | 0,031 |
| Primera torre, P10 / P25 / P50 | 12:50 / 14:18 / 15:46 | 15:10 / 15:27 / 15:52 | 12:21 / 14:04 / 15:18 | 12:21 / 14:06 / 15:20 |
| Placas por tramo: 0 / 5 / 10 / 14 a 15 | 0,81 / 3,79 / 5,62 / 2,09 | 3,33 / 4,16 / 2,50 / 0,97 | 0,87 / 3,79 / 5,59 / 2,09 | 0,87 / 3,80 / 5,61 / 2,11 |
| Ventaja de oro al 15, P50 / P90 | 1.611 / 4.108 | 1.064 / 2.572 | 1.444 / 3.353 | 1.104 / 2.561 |
| Ventaja de oro al 20, P50 / P90 | 2.736 / 6.700 | 2.412 / 5.194 | 2.766 / 5.875 | 2.239 / 4.922 |

Quedan dos diferencias: hay alguna torre temprana en más partidas que en el pro (40,7 frente a 35,9 %), con las mismas caídas en total, y la primera cae unos 28 s antes en la mediana (K39 admite 2 minutos).

**Calibración en el CI** (tres bloques, cuatro pools; [85](https://github.com/nbfrodri/riftlegends/actions/runs/52107609283), [86](https://github.com/nbfrodri/riftlegends/actions/runs/52108407833)): K5 del control vuelve a su banda en el bloque 4.000 (54,0 → 53,3) y sale una fila, K27 del control, [por azar](08-simulacion-de-partida.md#k27-en-el-control-2028). La de tempo contra escalado de K9, que no tiene banda, da −0,17 en un bloque y 0,23 con 2.000 parejas.

**K4 del control ya salía** en un bloque fuera del CI (532.000 a 535.999, máximo 15 %): 15,8 % con 84 y 15,2 % ahora.

**Carreras guardadas.** Sus hechos no cambian. En las partidas ya jugadas, un asedio del 14:00 al 15:00 se lee ahora como placas de la línea, también en el reparto del oro.

#### Cuándo llegan las primeras bajas (#1301)

Aprobado por el usuario (28-12). `SIM_VERSION` 89, sin migración.

**Causa.** Cada gank, escaramuza y pelea de línea tenía la misma probabilidad en todos los minutos del 2:00 al 14:00. En los pros los ganks y las escaramuzas van a más y las bajas en solitario, a menos, así que en el juego moría demasiada gente antes del 5:00. Con las bajas a 300 de oro, esas muertes de más ensanchaban las ventajas.

**Regla** (`early-minutes.ts`). `pro-early.json` cuenta cada tipo por minuto en las 1.721 timelines. Cada jugada se multiplica por lo que pesa su minuto frente a la media de los doce. El total de cada tipo no cambia, y nada se ajusta a una banda.

Con 8.000 partidas del pool real (semillas 940.000 a 947.999):

| | Pros | Antes (88) | Ahora (89) |
| --- | ---: | ---: | ---: |
| Muertes del 2:00 al 5:00, por partida | 1,06 | 1,63 | 1,27 |
| Del 2:00 al 10:00 | 3,73 | 4,38 | 3,97 |
| Del 2:00 al 14:00 | 6,59 | 6,56 | 6,60 |
| Exteriores antes del 15:00, por partida | 0,463 | 0,485 | 0,489 |

**Quedan más bajas que en los pros antes del 5:00**, unas 0,2 por partida. Los dives, los roams y las invasiones siguen saliendo igual en todos los minutos; el resto no se ha estudiado.

#### Calendario e identidades

**Ganks variables (E1).** Cada minuto del 3 al 14, el flujo 49 decide si hay gank y en qué línea, con una probabilidad base que da la media pro de E0 y se mueve con Escaramuzas y Presión de línea del jungla y el ritmo del plan. Si hay gank, su disputa tira de su flujo de siempre (4).

**Líneas variables (E1).** Cada línea pelea una vez en cada tramo (minutos 2–4, 5–7, 8–10 y 11–13); el flujo 50 elige el minuto. La probabilidad de baja en solitario baja hasta K63 y K24. Las placas salían del oro de presión de #907, sin oro nuevo; desde [#2028](#placas-antes-del-1500-2028) caen aparte.

**Larvas variables (E1).** El flujo 51 decide, cada minuto que están vivas, si se disputan, como el dragón de #1197; la parte de partidas con todas para un equipo o repartidas sale de E0.

**Identidades.** Los pasos usan tasas base del pro con todas las identidades neutras. Desde E20 (#355, `SIM_VERSION` 68), los [planes por identidad](08-simulacion-de-partida.md#la-composición-decide-las-jugadas) mueven la mezcla (más cazadas con pick, más asedios con poke, más dives con dive) sin cambiar los totales pro. Sustituye a la tabla «Disputa nueva» del plan 08 donde difiera.

### 6.4 Versión, carreras y rendimiento

- Cada paso sube `SIM_VERSION`: las carreras guardadas siguen con `career.upgraded` (plan 13), sin migrar hechos.
- Las probabilidades base nuevas fueron constantes en código, como las del dragón de #1197 (decisión del usuario del 11-12). Desde [#1347](https://github.com/nbfrodri/riftlegends/issues/1347) están en `rules.plays`, con migración de las carreras guardadas.
- Una disputa nueva por minuto como mucho por tipo: el coste de `match.play` lo mide el bench semanal, no un test con reloj.

## 7. Bandas nuevas

Los límites son una propuesta: cada paso los fija con el ruido de su muestra (1.000 partidas por pool; 4.000 si la banda cae cerca de un escalón, como K6 en #1197).

| Banda | Qué mide | Pro | Límite propuesto | Paso |
| --- | --- | --- | --- | --- |
| K62 | Momentos de bajas antes del 14:00 y en toda la partida | 4,25 (2–7); 13,3 (9–18) | Media a ±0,75; P10 y P90 a ±1 (toda la partida, ±2) | E1 |
| K63 | Momentos de una sola muerte antes y desde el 14:00 | 2,8 (1–5); 4,2 (2–7) | Media a ±0,6 y ±0,8; P90 a ±1 | E1, E2 |
| K64 | Víctimas de las cazadas por rol | Top 27,7, mid 21,5, jungla 20,7, apoyo 18,1, ADC 12,1 % | Cada rol a ±4 pp | E2 |
| K65 | Bajas de gank por partida | 1,90 (0–4) | Media a ±15 % | E1 |
| K66 | Placas por partida y por tramo de 5 minutos | 55,1 (44–69); por tramo de 5 min desde el 0: 0,8, 3,8, 7,7, 12,5, 10,4, 10,4, 6,4 y 3,1 (35 o más) | Media a ±5; P10 y P90 a ±6 | E1, E3 |
| K67 | Larvas: todas para un equipo, repartidas y sin tomar | 75,6 %, 23,4 % y 1,0 %; 2,94 tomadas por partida | Cada reparto a ±5 pp | E1 |
| K68 | Bajas en dive por partida y éxito del atacante | 3,04 (1–6), 1,61 antes del 14:00; 0,35 muertes del atacante; éxito 89,7 % | Media a ±15 %; éxito a ±8 pp | E4 |
| K69 | Partidas con una muerte antes del 2:00 (nivel 1); bajas en la jungla de la víctima antes del 14:00, de cualquier jugada | 4,5 % (98 muertes en 77 partidas); 0,77 (0–2) | ±2 pp; media a ±15 % | E5 |
| K70 | Bajas de roam antes del 14:00 | 1,27 (0–3) | Media a ±15 % | E6 |
| K71 | Variedad: ningún tipo sale el mismo número de veces en el 95 % de las partidas, salvo `nexus`, `herald` y `grub` (D4 de E6, usuario 13-12) y `lane` (usuario 14-12, #1535); mediana de tipos distintos por partida ≥ 13 | Suelo de diseño, no pro | — | Tras E6 |
| K72 | Bajas de gank (como K65 del pro) que son la única muerte de su momento | 54,5 % | ±10 pp | #1535 |
| K73 | Muertes por pick según el campeón: bajas de gank y bajo la torre propia de los laners móviles (7–10) frente a los inmóviles (0–6), estas también separadas en bajas de gank y las demás, y muertes en peleas del support melee frente al ranged | 0,86; 0,87 (0,90 y 0,85); 1,38 | Dentro del IC 95 % pro (0,79–0,93; 0,80–0,91, 0,81–1,01 y 0,78–0,92; 1,32–1,45), en 4.000 partidas | #1548 |

## 8. Troceado

Issues «Tarea de plan» del 10-12, milestone «Fase 3.5 — Simulación por composiciones». Los `sim:` van en serie en la cadena, tras #1227 y #363.

| # | Issue | Área | Test que lo cierra | Tras |
| --- | --- | --- | --- | --- |
| 1 | [#1394](https://github.com/nbfrodri/riftlegends/issues/1394) `data:` resumen de la timeline (E0) | `area:data-pipeline` | D1–D3; `variety` publicado | En paralelo |
| 2 | [#1395](https://github.com/nbfrodri/riftlegends/issues/1395) ganks, líneas y larvas variables (E1) | `area:match` | V1–V11, K62, K63 (antes del 14), K65–K67 | #1227, #363, #1394 |
| 3 | [#1396](https://github.com/nbfrodri/riftlegends/issues/1396) cazadas (E2) | `area:match` | V12, V17, K63 (desde el 14), K64 | #1395 |
| 4 | [#1397](https://github.com/nbfrodri/riftlegends/issues/1397) asedios con placas (E3) | `area:match` | V13, K66 | #1396 |
| 5 | [#1398](https://github.com/nbfrodri/riftlegends/issues/1398) dives (E4) | `area:match` | V14, V18, K68 | #1397 |
| 6 | [#1399](https://github.com/nbfrodri/riftlegends/issues/1399) invasiones (E5) | `area:match` | V15, V19, K69 | #1398 |
| 7 | [#1400](https://github.com/nbfrodri/riftlegends/issues/1400) roams (E6) | `area:match` | V16, V19, K70, K71 | #1399 |
| 8 | [#1401](https://github.com/nbfrodri/riftlegends/issues/1401) marcas del minimapa | `area:ui` | V22 | En paralelo, desde #1396 |
| 9 | [#1471](https://github.com/nbfrodri/riftlegends/issues/1471) bajas por equipo (K47 jungla, K25) | `area:match` | K47 y K25 sin fallo esperado | #1400 |
| 10 | [#1472](https://github.com/nbfrodri/riftlegends/issues/1472) cuota de bajas por tipo (K6–K7) | `area:match` | K6–K7 del jungla asesino y del mid tanque sin fallo esperado | #1400 |
| 11 | [#1473](https://github.com/nbfrodri/riftlegends/issues/1473) presión K30 y K31 | `area:match` | K30 y K31 sin fallo esperado | #1400 |
| 12 | [#1474](https://github.com/nbfrodri/riftlegends/issues/1474) segundos inhibidores | `area:match` | Inhibidores por partida a 4 errores estándar del pro | #1400 |

**Fallos esperados de E1–E2** (usuario, 11-12): E1, E2, #1465 y #1467 van en un PR y dejan 9 bandas fuera, cada una con su issue: K47 mediana del jungla (campeones reales) y K25 (real), #1471; K6–K7 del jungla asesino y del mid tanque, #1472; K6 top P90 y participación P10 y K8 del pool control, #1255; K30 y K31, #1473. Las bandas que vuelven a pasar (K23 mediana y P90 y K24 de #540, #1402 y #1403) vuelven a `holds`, como pide el inventario, así que el tope sube de 19 a 20 ([inventario](../audits/2026-12-09-fallos-esperados.md)).

#356 se cerró en el triaje del 11-12, sustituido por #1396 a #1399. #1040 (V20) pasó a #1267, en la Fase 7, por el mismo triaje. El conteo de barones va como banda a #1254 ([comentario](https://github.com/nbfrodri/riftlegends/issues/1254#issuecomment-7597804574)).

## 9. Decisiones del usuario (10-12-2026)

El usuario aprobó las ocho recomendaciones tal como estaban:

| # | Pregunta | Decisión |
| --- | --- | --- |
| 1 | ¿Descargar otra vez las timelines para E0? | **Todas** (1.721) con `pnpm data:timelines`, sin piloto |
| 2 | ¿Esperan E2–E5 a los planes por identidad (#355)? | **No**: tasas pro con identidades neutras; #355 mueve la mezcla después sin cambiar los totales |
| 3 | Líneas sin nada que contar en el registro | Se muestran las que tienen baja, placas o Flash; el resto, **una fila por tramo** («Líneas igualadas»). Los hechos no cambian |
| 4 | Robos de objetivo, sin dato pro | Siguen como hoy (campo `steal` con su nota), **sin banda**; #1040 añade el Flash |
| 5 | ¿Cuántos tipos? | **16**; robo y backdoor siguen como nota de su evento |
| 6 | Heraldo | Se queda **fijo** (el pro lo toma en el 98,3 %) y K71 lo excluye. K71 excluye también las larvas (el pro las toma en el 99 %; D4 de E6, usuario 13-12) |
| 7 | Barones de más (1,89 frente a 1,40) | Banda de conteo en **#1254** |
| 8 | Asedio de poke y presión lateral | **Un solo tipo `siege`** con dos disparadores |
