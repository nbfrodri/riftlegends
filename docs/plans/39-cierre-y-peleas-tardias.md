# Plan 39: cierre y peleas tardías

> **Corregido el 23-12 ([§10](#10-corrección-del-23-12)):** D1, R1 y R4 se sustituyen por los ritmos pro de `pro-base.json` ([#1951](https://github.com/nbfrodri/riftlegends/issues/1951)).
>
> **#1192 está cerrado:** lo que este plan dejó aparcado el 09-12 se calibró en la [cadena de la Fase 3.5](00-plan-general.md#orden-de-trabajo). Lo probado y medido entonces, en [este comentario de #1192](https://github.com/nbfrodri/riftlegends/issues/1192#issuecomment-7537108784).

- **Estado:** aprobado por el usuario (09-12-2026): el plan, los tres cambios de decisión de §5 y las bandas K44–K46. Sale del diagnóstico de [#1192](https://github.com/nbfrodri/riftlegends/issues/1192).
- **Fase:** 3.5 (simulación). Paso de la cadena en serie justo después de #906 ([PR #1215](https://github.com/nbfrodri/riftlegends/pull/1215)).
- **Depende de:** el [plan 08](08-simulacion-de-partida.md) (bandas K1–K22 y la [recalibración de #1133](08-simulacion-de-partida.md#recalibración-de-k21-y-k16-1133-08-12-2026)) y el [plan 38](38-estructuras-economia-y-cierre.md) (asedios, empujes y cierre). Cambia las decisiones 3 y 10 del plan 38 y la fórmula de bajas de la pelea (#366, #529).

## 1. Objetivo y alcance

Cada paso de la cadena deja K16 P90 y K21 «cierre tras ace» en el límite, y con otras semillas se salen. No es mala suerte: hay **tres causas**, medidas contra las 1.721 timelines pro.

1. **El nexo cae demasiado rápido al final.** Del último inhibidor al nexo, el pro tarda unos 25 s a cualquier minuto. El sim tarda de 9 a 5 s, porque el asedio de las torres del nexo y del nexo se acelera con el minuto.
2. **Con la base abierta, se farmean estructuras.** Los empujes tiran torres del nexo e inhibidores con los cinco defensores vivos, sin cerrar la partida. La cola alta de K16 son inhibidores retomados (1.400 de oro cada uno).
3. **Las peleas tardías son intercambios, no peleas de un solo lado.** Las bajas no dependen de lo desigual que sea la pelea, así que casi no hay peleas limpias ni aces de cinco. Las partidas necesitan las dos válvulas anteriores para acabar.

Arreglar 1 y 2 sin 3 no sirve. Con las dos primeras juntas, K2 P95 sube a 53–57 min y K40 a 250–290 s (§6). Las tres van juntas.

| Entra | Queda fuera |
| --- | --- |
| Segundos de asedio de las torres del nexo y del nexo | Ritmo de las torres de calle y del inhibidor (cuadran con el pro) |
| Empujes contra la base con defensores vivos (sustituye a E9) | Backdoor ([plan 36](36-backdoor.md)) |
| Bajas de cada lado según el margen de la pelea, y frecuencia de peleas desde el minuto 14 | Autor, asistentes y víctimas de cada baja: siguen como hoy (#346) |
| Agregados pro nuevos y bandas K44–K46 | Posiciones en el mapa y tiempo de viaje |
| Migración de la copia de las reglas de las carreras guardadas | Cambios de UI: la partida se ve igual |

## Cómo se le explica al jugador

Las peleas tardías se parecen a las del pro. Si un equipo es claramente mejor en la pelea, gana limpio: pierde poco o nada y a veces elimina a los cinco rivales. Si las fuerzas están igualadas, la pelea se convierte en un intercambio. Romper la base lleva su tiempo: tirar las dos torres del nexo y el nexo cuesta unos 25 segundos a cualquier minuto, así que una pelea ganada por poco no siempre basta para cerrar. Con un inhibidor caído, el equipo que ataca puede asediar el nexo aunque haya defensores, pero con los cinco vivos y sin barón es muy raro: lo normal es que haya que ganarles una pelea.

| Dónde | Qué ve |
| --- | --- |
| Registro y resultado | Más peleas limpias y más aces de cinco; partidas que acaban justo tras una pelea en la base |
| Guía | [Oro, objetivos y estructuras](../guia/partida.md#oro-objetivos-y-estructuras): cierre y súbditos grandes; [Qué decide una disputa](../guia/partida.md#qué-decide-una-disputa): bajas según el margen |

## 2. Datos pro y del sim hoy

Pro: las 1.721 timelines de 2026 en caché. Sim: `SIM_VERSION` 33, pool real, bloque 4.000 (4.000 partidas). Los otros pools y bloques dan lo mismo con diferencias de 1 a 2 puntos.

| Medida | Pro | Sim |
| --- | --- | --- |
| Del último inhibidor al nexo, con dos torres del nexo después: mediana por minuto de partida (<25 / 25–29 / 30–34 / 35–39 / 40+) | 28 / 25 / 24 / 25 / 24 s | 9 / 8 / 6 / 6 / 5 s |
| De la torre de inhibidor al inhibidor, mediana | 5–6 s | 6–9 s |
| Ace tardío con el inhibidor en pie: de la pelea al nexo, P10 / P50 | 28 / 40 s | 19 / 23 s |
| Ace tardío con el inhibidor en pie y menos de 40 s hasta que el rival se iguala: cierra | 33 % | 61 % |
| Ace tardío según las bajas propias del ganador (0 / 1 / 2 / 3): cierra | 76 / 61 / 37 / 18 % | 79 / 77 / 72 / 59 % |
| Partidas de 30–34 min con 3 o más inhibidores del ganador | 12,9 % | 44 % |
| Tras el primer inhibidor (si faltan 3 min o más): inhibidores y torres por minuto | 0,13 y 0,29 | 0,30 y 0,78 |
| Tras el primer inhibidor: duración media y partidas en las que pasa | 3,6 min y 22 % | 5,5 min y 38 % |
| Muertos del perdedor al caer el nexo (0 / 1 / 2 / 3 / 4 / 5) | 0,8 / 6,9 / 13,2 / 23,3 / 29,8 / 26,0 % | 8,7 / 1,2 / 12,6 / 58,6 / 17,6 / 1,3 % |
| Peleas por minuto, 14–25 / 25+ | 0,46 / 0,52 | 0,31 / 0,31 |
| Peleas desde el minuto 25: limpias (el ganador no pierde a nadie) / 4+ muertos / 5 muertos / intercambios | 67 / 23 / 9,9 / 25 % | 30 / 15 / 1,5 / 71 % |
| Peleas de 14 a 25 min: limpias / 4+ / 5 / intercambios | 74 / 10 / 3,7 / 18 % | 28 / 16 / 1,5 / 72 % |
| K16, ventaja del ganador a 30–34 min por duración (P90) | Baja: 17.400 a los 24 min, 14.000 a los 34 | Sube: 13.500 a los 24 min, 21.700 a los 34 |

Una pelea son las muertes separadas por 15 s como mucho (la definición de K20 y K21). Un intercambio es una pelea en la que mueren jugadores de los dos lados. Los scripts y los volcados están en `~/.cache/rift-tmp/1192/` (no se versionan). Los agregados nuevos entran en `timelines.json` con el issue de datos (§7).

**Las bandas están bien derivadas.** K16, recalculado desde las timelines (30–34 min), da 6.156 / 10.606 / 15.013 (Cargo: 5.896 / 10.557 / 14.954). K21 da 61,77 % y 79,08 %, igual que `timelines.json`. Los límites de K16 son tolerancias del #353, no errores. El sim filtra la duración por `state.minute`, que cuenta desde 1 (minuto 30 = de 29:00 a 29:59). Medido con esa misma ventana, el pro cambia menos de 200 de oro, así que no se toca.

## 3. Lista de tests

### Línea del nexo (`packages/core/match`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| N1 | **Los segundos de una torre del nexo y del nexo no dependen del minuto.** Con lo demás igual, dan lo mismo en el minuto 22 que en el 45 (fast-check). Las torres de calle, la de inhibidor y el inhibidor siguen acelerándose con el minuto (E2) | Torre del nexo reconstruida: el 40 %. Minutos 21 y 60 |
| N2 | **Dos torres del nexo enteras y el nexo suman el P50 pro** (`timelines.json`, ≈ 25 s) con las reglas nuevas | Sin torres del nexo (ya caídas): solo el nexo |
| N3 | **E3 sigue igual:** una ventana que no puede acabar la torre o el nexo antes de `until` no empieza el asedio | Acaba justo en `until`: no empieza |

### Súbditos grandes y defensores (`packages/core/match`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | **Sustituido por §10 (23-12).** Sustituía a E9. Con un inhibidor del rival caído y desde el minuto 21, un empuje puede tomar torres del nexo, el nexo y otro inhibidor. Su probabilidad es la de siempre multiplicada por la parte de defensores que no están vivos: (5 − vivos) / 5 | Con los cinco vivos, nada cae; con cero, la probabilidad de siempre |
| D2 | **El primer inhibidor no cambia sin barón** (E8): solo cae cerca de cerrar, como hoy. Con barón, lo cambia R4 (§9) | Minutos 20 y 21 |
| D3 | **Sin tiradas nuevas:** un empuje consume las mismas tiradas que hoy; solo cambia la probabilidad (E7) | Golden de la semilla 42 regenerado, mismo número de tiradas |

### Peleas (`packages/core/match/contests/fights.ts`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| F1 | **Las bajas del perdedor crecen con el margen** de la pelea (distancia de la probabilidad del edge al 50 %) y con los vivos que tiene: con lo demás igual, más margen nunca da menos bajas de media (fast-check) | Margen 0: como un intercambio igualado. Perdedor con un solo vivo |
| F2 | **Las bajas del ganador bajan con el margen:** con margen grande la pelea es casi siempre limpia; con margen pequeño, un intercambio | El ganador nunca pierde más jugadores que el perdedor |
| F3 | **Un ace de cinco es posible** cuando el perdedor tiene a los cinco vivos y el margen es grande | Con cuatro vivos, como mucho cuatro bajas |
| F4 | **Frecuencia de peleas desde el minuto 14** según el pro (0,46 por minuto de 14 a 25 y 0,52 desde el 25), sumando las bajas de línea y de gank | Minuto de partida con un lado sin vivos: no hay pelea |
| F5 | **Mismas tiradas por pelea que hoy** (8 tiradas de intercambio): solo cambia la probabilidad de cada una. Autor, asistentes y víctimas, igual que hoy (#346) | Golden regenerado; los flujos de atribución no se mueven |
| F6 | **El desglose explica las bajas:** el evento dice el margen y si la pelea fue limpia, un intercambio o un ace | Ace de cinco con multikill |

### Persistencia (`packages/persistence`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | **Siguiente migración libre** de la copia de las reglas: los segundos de la línea del nexo y las constantes nuevas de la pelea, siempre, con las constantes congeladas en la migración | Copia ya migrada o sin reglas: no cambia |
| P2 | Una carrera migrada juega igual que una nueva con la misma semilla | Serie empezada antes de migrar: sus hechos no cambian |

### Calibración (Monte Carlo, 4.000 partidas por pool)

**Sin ensanchar ninguna banda ni reducir muestras.** Las bandas K16, K18 y K21 tienen que pasar en los bloques de semillas 0, 4.000 y 8.000 de los cuatro pools (el test cierra #1192). Los tests siguen con el bloque 0.

| Banda | Límite | Hoy (peor de 12 bloques) | Causa que la mueve |
| --- | --- | --- | --- |
| K21 cierre tras ace tardío | 61,8 ± 12 | 75,8 | 1 y 3 |
| K21 3+ muertos al caer el nexo | 79,1 ± 10 | 72,3 | 2 y 3 |
| K16 ventaja del ganador P90 / P10 | ≤ 20.000 / ≥ 2.000 | 20.816 / 1.959 | 2 (P90), 1 y 3 (P10) |
| K16 ganadores por detrás | ≤ 5 % | 4,5 | 1 y 3 |
| K18 pentakills (cuota del ADC) | 1,2–3 % de partidas, ADC ≥ 0,5 | ADC 0,49 en packaged, bloque 4.000 | 3 |
| K2 mediana / P95 | 28–34 / ≤ 45 | 31 / 44 | 1, 2 y 3 |
| K40 del primer inhibidor del ganador al final, P50 | ≤ 120 s | 105 | 1, 2 y 3 |
| K19 barón, inhibidor y torre | ≤ 10 % con menos vivos; ± 10 pp del pro con más | En verde | 2 |
| K20 margen 1 / 2 / 3+ | ± 10 pp del pro | En verde | 3 |
| K6 cuota de bajas, participación, asistencias por baja | Plan 08 | En verde | 3 |
| K3, K4, K22, K35 | Plan 08 y plan 35 | Como estén (anciano de K35 en `test.fails` desde #905) | Vigilar: ninguna empeora |

### Bandas nuevas (aprobadas el 09-12)

| Banda | Qué mide | Límite |
| --- | --- | --- |
| K44 Forma de las peleas | Peleas desde el minuto 25: limpias y con 4+ muertos, pool real | A ≤ 10 pp del pro (67 / 23 %) |
| K45 Línea del nexo | P50 del último inhibidor al nexo con dos torres del nexo después, pool real | A ≤ 5 s del pro (≈ 25 s) |
| K46 Final con la base defendida | Partidas en que el perdedor acaba con 0 o 1 muertos | A ≤ 3 pp del pro (7,7 %) |

## 4. Diseño

### Causa 1: línea del nexo sin acelerar con el minuto

- Hoy `turrets.ts` multiplica todo asedio por `SIEGE_MINUTE / minuto` (decisión 3 del plan 38). En el minuto 30 eso es el 27 % de los segundos del minuto 8: dos torres del nexo y el nexo caen en unos 8 s.
- **Nuevo:** las torres del nexo (`siegeSeconds` de nivel 4) y el nexo (`structureSeconds` de `nexus`) usan sus segundos base, sin el factor del minuto. `cost.tower` y `cost.nexus` se fijan con el dato pro (N2: ≈ 25 s las dos torres y el nexo), no con una banda.
- Razón de juego: el pro tarda lo mismo a cualquier minuto. Las torres del nexo pegan más con el tiempo y los atacantes esperan a sus súbditos para que reciban los disparos.
- Ya medido (experimento A, `cost` de la línea del nexo con la duración del minuto 11): K21 ace pasa a 59,7–62,0 en los cuatro pools, K16 P10 sube a 3.500–4.100 y «por detrás» baja a 2,7–3,0 %. Solo, alarga la base abierta (K40 a 200 s, P90 a 20.300–21.300): necesita las causas 2 y 3.

### Causa 2: los defensores vivos frenan a los súbditos grandes

- Hoy (E9, decisión 10 del plan 38), con un inhibidor del rival caído, un empuje toma torres del nexo y otros inhibidores con cualquier número de defensores vivos. Son 1,04 torres del nexo por partida con los cinco vivos, y el 80 % no acaba la partida. En la cola P90 de K16, el ganador tira 5,1 inhibidores.
- **Nuevo (D1):** la probabilidad de esos empujes contra la base se multiplica por (5 − defensores vivos) / 5. Con los cinco vivos, los súbditos no rompen nada: hay que ganarles una pelea. La válvula del nexo (`NEXUS_PERCENT` y su rampa) se queda, con el mismo factor.
- Razón de juego: los súbditos solos no tiran una base defendida, porque los defensores limpian las oleadas. El pro casi nunca acaba con 0 muertos (0,8 %), y tras el primer inhibidor tira 0,13 inhibidores por minuto, no 0,30.
- Ya medido (experimento B): K16 P90 baja a 17.500–19.800, «3+ muertos» sube a 85–87 y ninguna partida acaba con 0 muertos. Pero P10 cae a 1.100–1.800 y K2 P95 sube a 48–52: sin la válvula, las partidas solo acaban con una pelea, y hoy las peleas no deciden (causa 3).

### Causa 3: bajas según el margen de la pelea y más peleas

- Hoy (`contests/fights.ts`):
  - El perdedor pierde 1 + `extraKills`: 4 tiradas con la misma probabilidad (intercambio + agresividad − posicionamiento).
  - El ganador pierde otras 4 tiradas, limitadas por las del perdedor.
  - El margen del edge (lo desigual de la pelea) no cuenta. Las peleas grandes salen siempre sangrientas: el 71 % son intercambios (pro 25 %) y casi no hay aces de cinco (1,5 % frente a 9,9 %).
- **Nuevo:**
  - **Probabilidad de cada tirada:** las mismas 8, con una probabilidad que depende del margen `m` = |probabilidad del edge − 50 %|. Las del perdedor suben con `m`; las del ganador bajan con `m`. A `m` = 0 la pelea queda como un intercambio igualado. Lo que suman la agresividad y el posicionamiento se queda.
  - **Calibración de la forma:** sale de la distribución pro de (muertos del perdedor, muertos del ganador) por tramo de partida (§2), no de una banda.
  - **Frecuencia:** `fightChance` sube hasta la del pro desde el minuto 14 (F4). Con peleas más limpias, K3 (bajas por partida) vigila que el total no se dispare.
  - **Ace de cinco:** se quita el tope implícito. Un perdedor con los cinco vivos y margen grande puede perderlos todos (F3).
- Razón de juego: en el pro, el equipo claramente mejor en una pelea la gana limpia, y la mayoría de las partidas acaba con un ace (4 o 5 muertos en el 56 %).
- Riesgo: es lo que más bandas mueve (K6, K18, K19 y K20). Va después de 1 y 2, en la misma rama, midiendo cada paso.

### `SIM_VERSION`, goldens y RNG

- Sube `SIM_VERSION` a la siguiente libre al fusionar. Se regeneran goldens, el digest de la temporada y las capturas con `pnpm goldens:update`.
- Sin flujos ni tiradas nuevas (D3, F5). Cambia `content_version` por `rules.json`.

## 5. Decisiones aprobadas que cambian

Los tres cambios, aprobados por el usuario (09-12-2026).

| Decisión | Antes → después |
| --- | --- |
| Plan 38, decisión 3 (asedio por minuto) | Todo asedio se acelera con el minuto → todos menos las torres del nexo y el nexo, que tardan lo mismo a cualquier minuto (pro ≈ 25 s) |
| Plan 38, decisión 10 (E9, súbditos grandes) | Con un inhibidor caído, un empuje toma la base con cualquier número de defensores vivos → solo en proporción a los defensores muertos; con los cinco vivos, nada. **Desde el 23-12, al ritmo pro (§10)** |
| Plan 08, fórmula de bajas de la pelea (#366, #529) | Bajas de cada lado con tiradas fijas, independientes del margen → bajas según el margen del edge: peleas limpias y aces de cinco como en el pro, y frecuencia de peleas del pro desde el minuto 14 |

Las demás se quedan: C1 (barón con cinco contra tres), E8 (primer inhibidor cerca de cerrar), E10 (la ventana sigue con la base abierta), oro por torre e inhibidor, y autor, asistentes y víctimas de cada baja.

## 6. Efecto esperado por banda

| Banda | Esperado | Por qué |
| --- | --- | --- |
| K21 cierre tras ace | 58–66 (hoy 71–76) | Línea del nexo pro: menos cierres en ventanas cortas. Peleas limpias: los aces limpios cierran más y los intercambios, menos |
| K21 3+ muertos | 78–86 (hoy 72–78) | Sin finales con la base defendida y con más aces de 4 y 5. **Riesgo:** el experimento B dio 85–87, cerca del techo de 89,1 |
| K16 P90 | ≤ 19.000 (hoy hasta 20.816) | Sin farmeo de inhibidores ni torres del nexo con defensores vivos |
| K16 P10 y por detrás | P10 ≥ 3.000; por detrás ≤ 4 % | Un solo ace igualado ya no cierra sin ventaja; quien acaba suele llevar las estructuras |
| K2 P95 | ≤ 45 (hoy 42–44) | **Riesgo principal:** 1 y 2 sin 3 dan 53–57. Lo devuelven las peleas decisivas y más frecuentes |
| K40 | ≤ 120 s (hoy 92–105) | **Riesgo:** 1 y 2 sin 3 dan 250–290 s. Con la base abierta, la siguiente pelea decide |
| K6 | En banda | Cambian las bajas por pelea; las asistencias por baja (2,0–2,6) son lo primero que vigilar |
| K18 | 1,2–3 % y ADC ≥ 0,5 | Más aces de cinco suben las pentakills; el reparto por rol de #366 no cambia |
| K19 | En banda | «Con más vivos» sube: la base cae con defensores muertos |
| K20 | En banda | Más peleas de margen 3+; la conversión por margen se vigila |
| K35 anciano | Vigilar (ya en `test.fails` desde #905) | Las partidas largas lo suben; 1 y 2 sin 3 lo dejaron en 35–43 % |

## 7. Orden y troceado en issues

| # | Issue | Área | Test que lo cierra | Depende de |
| --- | --- | --- | --- | --- |
| 1 | data: fight shape, nexus line and loser dead at the end from the 2026 pro timelines | `area:data-pipeline` | Agregados de K44–K46 en `timelines.json`, reproducibles desde la caché, sin datos por partida | — |
| 2 | [#1192](https://github.com/nbfrodri/riftlegends/issues/1192) sim: close-out and late fight kills | `area:match` | N1–N3, D1–D3, F1–F6, P1–P2; bandas de §3 en verde en los bloques 0, 4.000 y 8.000 de los cuatro pools; K44–K46; `SIM_VERSION`; guía y plan 08 al día | 1, #906 |

El issue 1 va en paralelo (sin `SIM_VERSION`). El 2 es el paso de la cadena justo después de #906 ([PR #1215](https://github.com/nbfrodri/riftlegends/pull/1215)) y antes de #338. Dentro de la rama se aplica en este orden, midiendo cada paso: causa 3 (peleas), causa 2 (súbditos) y causa 1 (línea del nexo). Las dos últimas solas rompen K2 y K40.

## 8. Riesgos

- **K2 P95 y K40 dependen de la causa 3.** Si las peleas por margen no bastan para acabar las partidas, se para y se vuelve al usuario con las medidas, sin ensanchar bandas.
- **K21 «3+ muertos» puede pasarse por arriba** (techo 89,1).
- **La fórmula de bajas toca K6, K18 y K20,** calibradas desde la Fase 3. Si una se sale, se busca la causa en la forma pro de las peleas, no se ajusta una constante a la banda.

## 9. Ampliación 09-12: por qué la base se queda abierta

- **Estado:** aprobada por el usuario (09-12-2026): R1–R4 y el issue de datos.
- **De dónde sale:** con los tres cambios de §4 (rama `sim/1192-close-out`, seis commits), K21 ace queda en 63–65. Pero K40 sube a 170–182 s y K16 P90 a 21.800–24.200, con un P50 de 13.600–15.000. La mejora de las peleas y los súbditos no compensa la línea del nexo más lenta (§8, primer riesgo).
- **Datos:** 1.721 partidas pro de 2026 y 4.000 partidas por configuración del sim (pool real, bloque 4.000; control en el bloque 0 da lo mismo).

### Hallazgos

Momento de referencia: cae el primer inhibidor del ganador. «Rama» es `sim/1192-close-out`.

| Qué se mide | Pro | Sim `main` | Rama |
| --- | --- | --- | --- |
| La partida acaba en ≤ 30 s / ≤ 60 s | 41 / 60 % | 41 / 44 % | 9 / 12 % |
| Minuto del primer inhibidor, P10 / P50 | 24 / 30 | 21 / 25 | 21 / 24 |
| Primer inhibidor en el minuto 22 o antes | 2,5 % | 24 % | 30 % |
| Torres del ganador en el minuto 25, P50 / P75 | 3 / 4 | 5 / 7 | 6 / 8 |
| Defensores vivos: 0–2 / 3 / 4–5 | 53 / 12 / 35 % | 61 / 36 / 3 % | 52 / 46 / 2 % |
| Acaba en ≤ 30 s con 0 / 1 / 2 / 3 defensores vivos | 90 / 77 / 44 / 18 % | 83 / 71 / 59 / 9 % | 37 / 20 / 10 / 2 % |
| Con 4 muertos, segundos hasta tener 3 defensores vivos (P50) | 22 | 19 | 19 |
| De los primeros inhibidores contra 4–5 defensores (35 % del total en el pro), los tomados con barón | 82 % | — | — |
| Barón que acaba en inhibidor antes de perder el buff | 51 % | 34 % | 38 % |
| Acaba en 60 s con ventaja de oro < 3.000 / ≥ 10.000 | 49 / 73 % | 46 / 48 % | 14 / 8 % |

Dos datos del pro que fijan las reglas de abajo:

- **Línea del nexo** (P50 entre caídas): inhibidor → 1.ª torre del nexo 9 s, 1.ª → 2.ª torre 4 s, 2.ª torre → nexo 10 s. En total, 26 s.
- **Defensores vivos cuando cae el nexo:** 3 vivos en el 13 % de las partidas y 4–5 en el 7,7 % (K46).

En la rama, de los primeros inhibidores que caen con 0–1 defensores vivos, solo el 34 % acaba en 30 s:

- **26 %:** la ventana se corta porque han vuelto 3–4 defensores (cerrar exige 2 o menos en cada intento).
- **33 %:** el inhibidor lo tomó un empuje, y la ventana no estaba abierta o fue a otras estructuras.

**Conclusión:** el pro tira la base de un tirón aunque vaya volviendo el tercer defensor. El sim tumba inhibidores pronto y lejos del cierre: torres de calle a casi el doble de ritmo y primeros inhibidores de 5 contra 3. Después se para en cuanto vuelve un defensor.

### Reglas propuestas (de los datos pro, no de las bandas)

| # | Regla | Dato pro | Experimento (2.000 partidas, real y control) |
| --- | --- | --- | --- |
| R1 | **Un cierre empezado sigue (corregida en §10).** Si la ventana ya va contra la base abierta (inhibidor caído y ventana empezada), sigue hacia el nexo contra 3 defensores vivos como mucho (`closeWithUp` + 1), no solo 2. E3 no cambia | Cierra el 77–90 % con 0–1 vivos aunque a los 22 s haya 3 vivos; el nexo cae con 3 vivos en el 13 % | Con R2: K40 92–103 s ✓, 3+ muertos 70–71 ✓, ace 73,5–75,2 (límite 73,8), K16 P90 19.100–21.400 (real ✗), K2 P95 40–45 ✓ |
| R2 | **Torre del nexo de 8 s**, regla nueva `cost.nexusTower`, sin el factor del minuto. `cost.tower` (11) se queda para las torres de calle | (26 − 10) / 2 = 8; dos torres y el nexo suman 2 × 8 + 9 = 25 s | Sola: K40 138–146 s; K16 P50 12.600–13.900 |
| R3 | **Torres de calle al ritmo pro entre los minutos 16 y 25.** Se recalibra la probabilidad de toma del empuje (`TAKE`, E4 y E5) contra el agregado pro de torres por minuto, no contra K16 | Antes del minuto 25 caen 5,4 torres en el pro y 9,1 en la rama (5,7 de empujes y 3,3 de ventanas) | Sin medir. Retrasa el primer inhibidor y quita oro de torres (850 cada una): es la palanca que falta para K16 P90 |
| R4 | **Asedio con barón (corregida en §10).** Con el buff del barón, el empuje puede tomar el primer inhibidor y la base contra más defensores. Su probabilidad se ajusta para que «barón → inhibidor en el buff» dé el 51 % pro | 35 % de los primeros inhibidores son contra 4–5 defensores, el 82 % con barón; el 7,7 % de los nexos cae con 4–5 vivos | Sin medir. Sin R4, K46 queda en el 0,1 % (pro 7,7 %) |

Lo que **no** se propone:

- **Quitar el 5 contra 3 de E8.** El sim toma el 46 % de los primeros inhibidores con 3 defensores vivos (pro 12 %). Pero el experimento sin él sube K2 P95 a 46–51. Se vuelve a medir después de R3.
- **Una regla por ventaja de oro.** El sim no tiene un mecanismo claro para ella.

### Decisiones aprobadas que cambiarían

| Decisión | Antes → después |
| --- | --- |
| Plan 38, E6 y C1 (alcance del cierre) | Cerrar exige 2 defensores vivos o menos en cada intento, o 3 con barón, cinco atacantes vivos y más de un minuto de buff (C1) → C1 sigue igual y puede empezar un cierre; además, un cierre empezado con la base abierta sigue contra 3 aunque no haya barón (R1) |
| Plan 39, N2 | Las torres del nexo usan `cost.tower` → regla propia de 8 s (R2) |
| Plan 38, E4 y E5 (ritmo de los empujes) | `TAKE` calibrada con K39 y K11 → además, con las torres por minuto pro de los minutos 16–25 (R3) |
| Plan 38, E8, y plan 39, D1 (con barón) | Ni con barón cae un inhibidor contra 4–5 defensores → con barón, sí, al ritmo pro (R4) |

Las constantes de las peleas (causa 3) se repasan al final. Con la base abierta, las peleas desde el minuto 25 con 4+ muertos subieron al 40,6 % (K44 pide 22,9 ± 10).

### Efecto esperado

| Banda | Rama hoy | Con R1–R4 |
| --- | --- | --- |
| K40 | 170–182 s | ≤ 110 s (R1 y R2 ya dan 92–103) |
| K16 P90 / P50 | 21.800–24.200 / 13.600–15.000 | ≤ 20.000 / ≤ 13.000, sobre todo por R3 |
| K21 ace | 63–65 | 68–74: **al límite** (R1 lo sube) |
| K21 3+ muertos | 94 | 70–80 (R1 y R4 lo bajan) |
| K46 (0–1 muertos al final) | 0,1 % | Cerca del 7,7 % por R4 |
| K2 P95 | 41–45 | ≤ 45; vigilar |
| K11 y K39 | En verde | **Riesgo** por R3 |

### Riesgos y orden

- **K21 ace al límite con R1.** Si se pasa, se mide en el pro qué cierres tras ace sobran; no se toca el límite de 3 defensores para encajarlo.
- **R3 toca todo el ritmo de estructuras** (K11, K19 y K39) y se mide sobre la cadena ya fusionada (#1199, #1215, #338, #907, #350 y #1174).
- **Datos:** las torres por minuto de los minutos 14–25, el barón → inhibidor, el desglose de la línea del nexo y los defensores en el primer inhibidor del ganador están en `timelines.json` (`base`, #1220). Son referencias, sin bandas nuevas salvo que el usuario las apruebe.
- **Orden en la rama:** R2 + R1, R3 y R4, midiendo cada paso en los bloques 0, 4.000 y 8.000 de los cuatro pools, como en §3.

## 10. Corrección del 23-12

Decisiones del usuario del 23-12 ([#1951](https://github.com/nbfrodri/riftlegends/issues/1951)). Medido con las timelines, el juego atacaba la base nada más matar el barón (en el 54 % de los barones caía algo en 30 s; en el pro, en el 15 %) y la rompía demasiado con los cinco defensores vivos.

| Regla | Antes → después |
| --- | --- |
| R4, asedio con barón | Probabilidad ajustada para que el 51 % de los barones acabe en inhibidor → 30 s para volver a la base y después el ritmo pro por minuto según las calles abiertas. El 51 % deja de ser un objetivo |
| D1, base contra defensores vivos | Proporción de defensores muertos, y con los cinco vivos nada (esa regla nunca llegó al juego) → asedios al nexo al ritmo pro según los vivos y el barón. Con los cinco y sin barón, 3,7 por cada 100 minutos con la base abierta |
| R1, un cierre empezado sigue | Sigue contra 3 defensores como mucho → el asedio que empieza con ventaja acaba la partida tantas veces como en el pro: 98 % si la ventaja dura hasta el nexo y 77 % si no |

Diseño, constantes y medidas, en el [plan 08](08-simulacion-de-partida.md#barones-inhibidores-y-nexo-al-ritmo-de-los-pros-1951-1982-1896).
