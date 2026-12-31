# Plan 38: estructuras, economía y cierre del parche 26.01

- **Estado:** aprobado por el usuario (07-12-2026; [decisiones](#8-decisiones-del-usuario-07-12-2026)). Opción 1 tras [#1109](https://github.com/nbfrodri/riftlegends/issues/1109): ritmo de las estructuras, oro y cierre se calibran a la vez. Issues [#1113](https://github.com/nbfrodri/riftlegends/issues/1113), [#1114](https://github.com/nbfrodri/riftlegends/issues/1114) y [#1115](https://github.com/nbfrodri/riftlegends/issues/1115). Hecho en #1115 (`SIM_VERSION` 32); lo que quedó fuera de banda se recalibró en el [#1133](https://github.com/nbfrodri/riftlegends/issues/1133) (`SIM_VERSION` 33; [«Recalibración de #1133»](#recalibración-de-1133)).
- **Fase:** 3.5 (simulación).
- **Depende de:** el [plan 08](08-simulacion-de-partida.md) (bandas K1–K22 y la [prueba de #1109](08-simulacion-de-partida.md#ritmo-de-las-estructuras-del-parche-2601-no-sale-sin-tocar-la-economía-1109-07-12-2026)), el [plan 13](13-persistencia.md) (migraciones de la copia del contenido) y el [plan 35](35-objetivos-del-parche.md) (objetivos al segundo). Absorbe [#935](https://github.com/nbfrodri/riftlegends/issues/935).

## 1. Objetivo y alcance

Hoy las torres caen el doble de rápido que en el pro y la base se abre hacia el minuto 19. Eso infla K11 (19 torres por partida frente a 12) y K20 (conversión tras pelea ganada por 2: 70 % frente a ≤ 68 %). La prueba de #1109 arregla las dos con las torres del parche 26.01, pero rompe K16: el oro de la simulación salía de tirar muchas torres a 1.500 cada una. Y deja a la vista un cierre lento: con la base abierta, el pro acaba en 0,7 min y la simulación en 4,9.

| Entra | Queda fuera |
| --- | --- |
| Ritmo de las torres (vida, resistencias, Bulwark y empujes desde el 15:00) | Oro de los objetivos de 26.1: sigue en [#893](https://github.com/nbfrodri/riftlegends/issues/893), después de este plan |
| Oro de las torres por nivel y oro de farmeo | Placas como hecho propio de la partida (hechas después: plan 45, E3, y [#2028](45-variedad-de-eventos.md#placas-antes-del-1500-2028)) |
| Cierre rápido con la base abierta | Backdoor ([plan 36](36-backdoor.md)) y torres del nexo con cualquier inhibidor ([#915](https://github.com/nbfrodri/riftlegends/issues/915)) |
| Migración de las reglas de las carreras guardadas | Más bandas nuevas que las dos estimadas de la [decisión 4](#8-decisiones-del-usuario-07-12-2026) |
| Agregados pro de ritmo y de oro por minuto | Cambiar la UI: la partida se ve igual |

## Cómo se le explica al jugador

Las torres exteriores aguantan hasta el minuto 15, como en el parche 26.01: antes casi nunca caen, ni empujando ni tras ganar una pelea. Una pelea ganada solo tira una torre si al equipo le da tiempo antes de que vuelvan los rivales, y cada torre tarda según su vida; más tarde en la partida, con más daño, los asedios son más rápidos. Un inhibidor solo cae cuando el equipo está cerca de cerrar la partida, y cuando un equipo rompe la base, normalmente acaba enseguida. El oro sale sobre todo de farmear; una torre de calle da bastante, casi todo por sus placas (las interiores y de inhibidor, desde #2186); las del nexo y el inhibidor, poco (#1301).

| Dónde | Qué ve |
| --- | --- |
| Registro y resultado | Lo mismo de siempre: menos torres por partida (unas 12), la primera hacia el minuto 15 y las interiores más tarde, sobre todo desde el 20:00 (#1478) |
| Guía | [Oro, objetivos y estructuras](../guia/partida.md#oro-objetivos-y-estructuras): ritmo de las torres, oro por torre y cierre |

## 2. Reglas del parche, con fuentes

[Wiki «Turret»](https://wiki.leagueoflegends.com/en-us/Turret), consultada el 06-12-2026 (V26.01). El oro, comprobado otra vez el 28-12 (#1301).

| Regla | Valor |
| --- | --- |
| Vida | Exterior 9.000, interior 5.000, de inhibidor 4.750, del nexo 3.500 |
| Resistencias | 60 de armadura y 60 de resistencia mágica |
| Decadencia de la exterior | Del 11:00 al 15:00 pierde 10 de armadura y 15 de resistencia mágica por minuto (quedan 20 y 0) |
| Bulwark (torres de calle) | Una pila al bajar al 90, 75, 55 y 30 % de vida, 20 s; cada pila da 30–50 de armadura y de resistencia mágica según los rivales cerca (hasta 200) |
| Placas | 5 placas de 120 de oro local en las torres de calle (exterior, interior y de inhibidor). Las de la exterior bajan a 80 del 11:00 al 15:00 (#2270); desde V26.01 ya no se quitan en el 14:00 |
| Recompensa global | 50 de oro por jugador (exterior y del nexo), 25 (interior y de inhibidor) |
| Torres del nexo | Vuelven a los 3 min con el 40 % de vida (ya en el sim: #883, #904) |

**Dudas de la fuente, resueltas el 28-12:** el historial de V26.01 dice que el oro local de las torres pasa a 0, que las interiores y las de inhibidor «ahora tienen placas» y que la primera torre vuelve a dar 300.

## 3. Datos pro

Las 1.721 timelines de 2026 en caché (LCK, LEC, LCS, LCP y CBLOL; la fuente de K19–K22).

| Medida | Pro | Sim hoy (pool real) |
| --- | --- | --- |
| Torres por partida (P10 / P50 / P90) | 9 / 12 / 15 | — / 19 / — |
| Torres por partida y tramo: 10–15 / 15–20 / 20–25 / 25–30 / 30–35 / 35+ | 0,46 / 2,61 / 2,52 / 2,87 / 2,09 / 1,28 | 3,31 / 5,52 / 4,78 / 2,70 / 1,44 / 0,94 |
| Inhibidores por partida y tramo: 20–25 / 25–30 / 30–35 / 35+ | 0,15 / 0,53 / 0,58 / 0,42 | 1,10 / 1,01 / 0,76 / 0,64 (y 0,64 en 15–20) |
| Primera torre (P10 / P50 / P90) | 12:50 / 15:46 / 18:20 | 11:11 / 11:52 / 13:44 |
| Primer inhibidor (P10 / P50 / P90) | 24:43 / 30:19 / 36:47 | 16:03 / 19:23 / 24:57 |
| Del primer inhibidor del ganador al final (P50 / P90) | 0,7 / 5,1 min | 4,9 / 14,6 min (con la candidata de #1109) |
| Torres del ganador / del perdedor (media) | 9,1 / 2,7 | — |
| K20 margen 2 por tramo: 10–15 / 15–20 / 20–25 / 25–30 / 30–35 / 35+ | 30,9 / 64,2 / 75,5 / 78,0 / 76,4 / 72,4 | 68,4 / 92,3 / 80,5 / 81,7 / 83,1 / 81,1 |
| Duración (P5 / P50 / P95) | 25,0 / 32,0 / 42,8 min | 22 / 31 / 44 |

**Oro por equipo y minuto (#1113, hecho el 07-12):** el resumen guarda el oro de cada equipo cada 5 min y al final, y `timelines.json` publica `pace` (solo agregados, ver el [pipeline](../../tools/data-pipeline/README.md#timelines-de-partida)). Se volvieron a pedir las 1.721 timelines (58 min). Oro de un equipo, mediana: 8.567 / 16.877 / 26.294 / 36.383 / 46.087 / 56.127 a 5 / 10 / 15 / 20 / 25 / 30 min; al final, 62.763 (ganador 67.307, perdedor 56.669). Las cifras de torres y primera torre de la tabla coinciden con `pace`.

## 4. Lista de tests

### Torres y asedios (`packages/core/match`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | **Vida efectiva** de cada torre: vida × (1 + resistencias / 100), con la decadencia de la exterior por minuto entero desde el 11:00 y Bulwark completo en las de calle; la del nexo sin Bulwark. Valores de la tabla de §2 | 10:59, 11:00, 14:59 y 15:00. Torre del nexo reconstruida: el 40 % |
| E2 | **Segundos de asedio** en la ventana: proporcionales a la vida efectiva, con `cost.tower` como la torre del nexo; más minuto de partida nunca los sube (fast-check) | Redondeo hacia abajo. Inhibidor y nexo también escalan con el minuto |
| E3 | **Un asedio que no acaba** antes de que el rival vuelva a estar igualado (`until`) no se empieza y la ventana se cierra sin hecho | Acaba justo en `until`: no se empieza |
| E4 | **Empujes desde el 15:00:** ningún hecho de empuje antes del minuto 16 (propiedad sobre semillas) | Minuto 16, segundo 0 |
| E5 | **Probabilidad del empuje** inversa a la vida efectiva: con lo demás igual, la interior cae como la exterior (#1478) y una torre del nexo reconstruida más que una entera (fast-check) | Probabilidad tope de 10.000 |
| E6 | **Torres del nexo solo si se puede cerrar:** una ventana que no cierra no elige una torre del nexo; sí el resto | Base abierta con el rival en 3 vivos |
| E7 | **J4, sin desplazar tiradas:** cada disputa consume las mismas tiradas en el mismo orden que hoy; un asedio que no se empieza (E3) no tira la disputa | Golden de la semilla 42 |

### Oro (`packages/core/match`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| G1 | Cada torre paga el mismo oro plano (`economy.tower`, [decisión 7](#8-decisiones-del-usuario-07-12-2026)); la del nexo reconstruida, `rebuiltNexusTower` como hoy | Torre del nexo que cae por primera vez y por segunda |
| G2 | El farmeo de cada minuto es el nuevo `economy.passive`, repartido por rol como hoy y descontando los segundos muerto (#528) | Jugador muerto todo el minuto |
| G3 | Estado, oro y estadísticas cuadran con los hechos (M4) | Partida que acaba en el segundo 0 de un minuto |

### Cierre (`packages/core/match`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | Con el **barón** activo (con más de un minuto de buff) y cinco jugadores contra tres, la ventana cierra con un defensor vivo más (`closeWithUp` + 1); sin buff o con el anciano, no ([decisión 2](#8-decisiones-del-usuario-07-12-2026), recortada por la [10](#8-decisiones-del-usuario-07-12-2026)) | Con barón y cuatro contra tres no cierra; en el último minuto del buff, tampoco |
| C2 | Un empuje sigue sin tirar el nexo salvo por la válvula de siempre (`NEXUS_PERCENT` y su rampa) | Minuto 30 y 31 |
| E8 | **Inhibidor solo si se está cerca de cerrar** ([decisión 8](#8-decisiones-del-usuario-07-12-2026)): una ventana **y un empuje** lo toman con como mucho `closeWithUp` defensores vivos, y con `closeWithUp` + 1 solo con cinco jugadores contra tres ([decisión 10](#8-decisiones-del-usuario-07-12-2026)); con un inhibidor ya caído, el siguiente cae sin esa condición; ninguno antes del minuto 21 | Con `closeWithUp` + 1 y cuatro jugadores o con `closeWithUp` + 2 no cae; con uno caído sí; minutos 20 y 21 |
| E9 | **Súbditos grandes** ([decisión 10](#8-decisiones-del-usuario-07-12-2026)): con un inhibidor del rival caído en ese segundo y desde el minuto 21, un empuje puede tomar las torres del nexo y el nexo con cualquier número de defensores vivos (con la probabilidad de siempre del empuje y su rampa). Una ventana no cambia | Con los inhibidores en pie no; con uno ya de vuelta, no; minutos 20 y 21 |
| E10 | **La ventana sigue con la base abierta** ([decisión 10](#8-decisiones-del-usuario-07-12-2026)): con un inhibidor del rival caído, el ganador siempre sigue (no tira el compromiso de su ventaja) | Con la base cerrada, tira el compromiso de siempre |

### Persistencia (`packages/persistence`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | **Migración v5** de la copia del contenido, como la v4 (`rules.ts`): `economy.passive`, `economy.tower`, `economy.inhibitor`, `goldLeadPoints`, `goldMaxPoints` y `conversion.commit[0]` pasan a los valores nuevos, siempre ([decisión 5](#8-decisiones-del-usuario-07-12-2026)), con constantes congeladas en la migración | Copia de v4 congelada en `test/fixtures/schema-v4.sql` |
| P2 | Migrar dos veces no cambia nada | Copia ya migrada |
| P4 | **Migración v8** (#1133): `economy.inhibitor` pasa a 1.400 (antes 1.300), siempre, con la constante congelada; carrera de v7 congelada en `test/fixtures/schema-v7.sql` | Copia ya migrada y copia sin reglas: no cambian |
| P3 | Una carrera migrada juega con las reglas nuevas: misma semilla, mismos hechos que una carrera nueva | Serie empezada antes de migrar: sus hechos guardados no cambian |

### Calibración (Monte Carlo)

Límites de hoy, **sin ensanchar ninguno**; 1.000 partidas por pool salvo donde se indica. Valores pro en el [plan 08](08-simulacion-de-partida.md) y en `content/real/timelines.json`.

| Banda | Límite | Hoy | Objetivo del plan |
| --- | --- | --- | --- |
| K11 torres (mediana, real) | 8–15 | 19 (`test.fails`) | Verde: pasa a `test` |
| K20 margen 1 / 2 / 3+ | A ≤ 10 pp del pro (38,8 / 58,4 / 81,2) y creciente con el margen | Margen 2: 70,3–72,0 (`test.fails`) | Los tres en verde en los 4 pools |
| K16 oro total a 30–34 min | ≤ 10 % del pro (123.359): 111.023–135.695 | 113–115 mil | Verde |
| K16 ventaja del ganador a 30–34 min | Mediana 7.500–13.000; P90 ≤ 20.000; P10 ≥ 2.000 | En verde | Verde |
| K16 ganadores por detrás en oro | ≤ 5 % | Real 5,3 % (`test.fails`) | Verde en los 4 pools |
| K21 cierre tras ace tardío / 3+ muertos al caer el nexo | ± 12 pp de 61,8 / ± 10 pp de 79,1 | En verde | Verde |
| K2 duración | Mediana 28–34; P5 ≥ 22; P95 ≤ 45 | P95 44–45 | Verde |
| K4 remontadas desde −3.000 en el minuto 20 | 15–30 % (4 pools y el pool ficticio de 4.000 partidas) | 16–18 % | Verde |
| K19 tomas con menos vivos / con más vivos | ≤ 10 % / ± 10 pp de 61,8 / 67,7 / 44,9 (barón, inhibidor, torre) | En verde | Verde |
| K6 cuota de bajas y participación por rol | Media ± 3,5 / ± 6 pp; P10 y P90 ± 6,5 pp (jungla 7,5) / ± 9 pp; 2,0–2,6 asistencias por baja | Real: P10 del jungla y del top (`test.fails`) | Verde; las dos pasan a `test` |
| Regresión | K1, K3, K5, K7, K8, K17, K18, K22, K23–K27, K35 y los demás como estén | — | Ninguna empeora; las `test.fails` no aumentan |

### Bandas nuevas (estimadas, decisión 4)

Entran con #1115, después de calibrar las de arriba:

| Banda | Qué mide | Límite |
| --- | --- | --- |
| K39 Primera torre | P50 del segundo de la primera torre, pool real | A ≤ 2 min del pro (15:46) |
| K40 Cierre con la base abierta | P50 de los minutos del primer inhibidor del ganador al final, pool real | ≤ 2 min (pro 0,7) |

### Diagnóstico (no son bandas)

Hecho en [#1114](https://github.com/nbfrodri/riftlegends/issues/1114): `pnpm calibrate:match` juega las semillas de la calibración (0 a 999 por pool, lados equilibrados) y imprime, por pool, las bandas K2, K4, K6, K11, K16, K19, K20 y K21 con su límite y si cumplen, y el ritmo frente al pro de §3: torres e inhibidores por tramo de 5 min, primera torre y primer inhibidor (P10 / P50 / P90), minutos del primer inhibidor del ganador al final, torres del ganador y del perdedor, torres del nexo por partida, K20 margen 2 por tramo y oro por equipo cada 5 min. `CALIBRATION_GAMES` y `CALIBRATION_POOLS` (lista separada por comas) lo acortan para iterar. `CALIBRATION_FROM` elige la primera semilla del bloque y `CALIBRATION_K9=1` añade los cruces pareados de K9; los usa el workflow de calibración ([#1253](https://github.com/nbfrodri/riftlegends/issues/1253), [scripts/README.md](../../scripts/README.md#calibración-de-la-simulación)). No cambia la simulación (sin `SIM_VERSION`, goldens intactos). El K20 por tramo agrupa cada pelea por el segundo en que acaba. Va en el plan 08 con cada calibración.

## 5. Diseño

### Ritmo de las estructuras

Lo probado en #1109, con su razón de juego:

| Cambio | Razón de juego | Dónde |
| --- | --- | --- |
| Asedio en la ventana: segundos ∝ vida efectiva (E1–E2), con `cost.tower` (11 s) como la torre del nexo. Exterior 50 s antes del 11:00 y 41 s desde el 15:00; interior 27 s; de inhibidor 26 s | Las torres de calle de 26.01 aguantan mucho más que la del nexo, y más si las asedia el equipo entero (Bulwark) | `match/turrets.ts` (nuevo), `contests/conversion.ts` |
| Los segundos de todo asedio (también inhibidor y nexo) se multiplican por `SIEGE_MINUTE / minuto` (8; [decisión 3](#8-decisiones-del-usuario-07-12-2026)) | El daño de los campeones crece con niveles y objetos; la vida de las torres no. Por minuto y no por oro: el oro del equipo no mejoró K16 y premia de más al que va delante | `turrets.ts` |
| Un asedio que no acaba antes de `until` no se empieza (E3) | Los defensores vuelven y paran el asedio | `contests/conversion.ts` |
| Empujes desde el 15:00 (`PUSH_FROM` 16) y probabilidad ∝ 1 / vida efectiva, con la interior de referencia; `TAKE` a calibrar (2.000 en la prueba) | La exterior tiene sus resistencias enteras hasta el 15:00; la primera torre pro cae a las 15:46 | `contests/structures.ts` |
| La ventana solo va a las torres del nexo si puede cerrar (E6) | Vuelven a los 3 min: el pro no las tira si no va a acabar | `contests/conversion.ts` |

### Oro

**Sustituido por el [oro real de 26.01](#oro-real-de-2601-1301-28-12-2026) (#1301).** Lo de abajo es lo que había hasta entonces; solo sigue el oro pasivo.

- **Oro plano por torre** ([decisión 7](#8-decisiones-del-usuario-07-12-2026), que sustituye a la 1): `economy.tower` es el mismo para todas, 850 en vez de 1.500. Las proporciones de 26.01 (la exterior paga seis veces la interior) hacían que el oro siguiera a las torres exteriores y no al ganador: K16 no cerraba con ninguna escala.
- `economy.inhibitor` sube a 1.300 (antes 500): lo cobra casi siempre el que cierra, así que asegura que el ganador acabe por delante. `economy.passive` sube a 1.520 para mantener el oro total (#1113) y el oro del equipo pesa más en las peleas (`goldLeadPoints` y `goldMaxPoints`). Los pesos de farmeo por rol (`FARM_SHARE`) se recalibran con K7.
- `rebuiltNexusTower` (250) se queda. El reparto por rol (`farmed`) no cambia.

### Cierre con la base abierta

Hoy el nexo solo cae en una ventana con el rival en 2 vivos o menos (`closeWithUp`) desde el minuto 21, o por la válvula del empuje. Probado en #1109 sin éxito: cerrar con 3 o 5 vivos (K21 de muertos al final −30 a −35 pp), supersúbditos en el empuje (K2 −1 min, K21 de muertos al final fuera), menos inhibidores por empuje y empujes sin torres del nexo. **Regla aprobada (decisión 2):** con barón o anciano activo, la ventana cierra con un defensor vivo más (`closeWithUp` + 1). Razón de juego: la Mano del Barón potencia a los súbditos y el anciano ejecuta; es cómo suele acabar el pro. **Recortada en #1133** (decisión 10): solo el barón, solo con cinco contra tres y no en el último minuto del buff.

**Opción B ([decisión 8](#8-decisiones-del-usuario-07-12-2026)):** con solo lo anterior el P50 del primer inhibidor del ganador al final era 2,2 min (pro 0,7), porque los inhibidores caían en empujes y ventanas que no podían cerrar. Ahora el primer inhibidor solo cae con el rival a `closeWithUp` vivos o menos, o a `closeWithUp` + 1 con cinco contra tres, en una ventana y en un empuje (#1133); el resto caen sin esa condición (módulo `contests/reach.ts`). Sin cambio en el resto: los empujes no tiran el nexo salvo por la válvula, y con la base cerrada el equipo derriba las torres de calle como hoy. Probado y descartado: que la ventana siga cerrando cuando reaparecen defensores si el ganador sigue con más vivos (K21 de muertos al final cae a 60 %, sin acelerar K40).

### Orden de aplicación

Se calibra en una sola rama, midiendo cada paso con el informe de diagnóstico; solo se fusiona el resultado final.

1. Ritmo de las estructuras (la candidata de #1109): K11 y K20 en verde.
2. Oro de las torres por nivel y farmeo: K16 total y P90 en verde.
3. Cierre: K2, K21, K16 P10 y ganadores por detrás en verde.
4. Repaso de K4, K19 y K6; ajuste fino de `TAKE`, `SIEGE_MINUTE`, `passive` y la escala de `towers`, sin ajustar a una semilla.

### Riesgo por banda

| Banda | Riesgo | Qué lo mueve |
| --- | --- | --- |
| K16 | Alto: P10 y ganadores por detrás no entraron en ninguna prueba | Menos oro de torres hace la ventaja más pequeña; el cierre rápido la corta antes |
| K21 | Alto: el cierre tras ace tardío se pasó (+12,3 a +13,2) en tres pools | Asedios rápidos al final y la regla de cierre |
| K2 | Medio: P95 en el límite (44–45) | El cierre lento la alarga; uno muy rápido baja la mediana |
| K4 | Medio: subió de 16–18 % a 22–26 % | Bases que se abren más tarde dejan más remontadas |
| K19 | Bajo | Más tomas en ventanas sube «con más vivos» |
| K6 | Bajo: la participación del top bajó a 5,8 de 6 en el pool real | Menos empujes, menos peleas en su calle |

### `SIM_VERSION`, goldens y RNG

- El issue de simulación sube `SIM_VERSION` a la siguiente libre al fusionar (hoy 31) y regenera goldens, el digest de la temporada y las capturas con `pnpm goldens:update`. Va solo en la cadena en serie.
- Sin flujos ni tiradas nuevas (E7). Cambia `content_version` por `rules.json`.
- Las series guardadas conservan sus hechos; con otro `sim_version`, `career.load` emite `career.upgraded` como siempre.

### Dónde vive cada cosa

| Pieza | Ubicación |
| --- | --- |
| Vida efectiva y segundos de asedio | `packages/core/match/turrets.ts` (nuevo) |
| Ventana y cierre | `packages/core/match/contests/conversion.ts` |
| Empujes | `packages/core/match/contests/structures.ts` |
| Reglas y esquema | `packages/core/content/rules.json`, `packages/contracts/draft/match.ts` |
| Migración v5 | `packages/persistence/rules.ts`, `schema.ts`, `test/fixtures/schema-v4.sql` |
| Agregados pro | `tools/data-pipeline/timelines.ts`, `content/real/timelines.json` |
| Bandas | `packages/core/match/calibration/` |

## 6. Riesgos

- **K16 puede no entrar:** el sim genera la ventaja de oro sobre todo con estructuras. Si con el cierre elegido P10 y ganadores por detrás siguen fuera, se para y se vuelve al usuario, como en #1109.
- **Datos de oro incompletos:** sin el oro pro por minuto, el reparto entre farmeo y torres se calibra solo con K16 a 30–34 min (#1113).
- **Carreras guardadas:** la migración cambia el oro de las partidas que se jueguen después; los resultados ya jugados no cambian.
- **#893 detrás:** el oro de los objetivos de 26.1 se calibra después, con estas bandas ya en verde.

## 7. Troceado en issues

| # | Issue | Área | Test que lo cierra | Depende de |
| --- | --- | --- | --- | --- |
| 1 | [#1113](https://github.com/nbfrodri/riftlegends/issues/1113) data: team gold every 5 minutes and structure pace from the 2026 pro timelines | `area:data-pipeline` | Agregados reproducibles desde la caché (el resumen guarda el oro por equipo cada 5 min y al final), sin datos por partida | — |
| 2 | [#1114](https://github.com/nbfrodri/riftlegends/issues/1114) test(match): pace diagnostics report for the calibration | `area:match` | Un comando (`pnpm calibrate:match`) imprime las bandas de §4 y el diagnóstico; no cambia la simulación | #1113 |
| 3 | [#1115](https://github.com/nbfrodri/riftlegends/issues/1115) sim: structures, gold and closing at the pace of patch 26.01 | `area:match` | E1–E7, G1–G3, C1–C2, P1–P3; bandas de §4 en verde y las `test.fails` de K11, K20, K16 y K6 a `test`; después K39 y K40; `SIM_VERSION`; guía y plan 08 al día. Cierra #1109 y #935 | #1113, #1114 |

#1113 y #1114 van en paralelo a la cadena (sin `SIM_VERSION`). #1115 entra en la cadena en serie en el sitio de #935 (paso 1). #893 queda después de #1115.

## 8. Decisiones del usuario (07-12-2026)

Plan aprobado con las recomendaciones.

| # | Decisión |
| --- | --- |
| 1 | **Oro por torre:** las proporciones de 26.01 (850, 125, 125 y 250) con una escala calibrada con K16, no los valores exactos |
| 2 | **Cierre:** con barón o anciano activo se cierra con un defensor vivo más (`closeWithUp` + 1) |
| 3 | **El asedio se acelera con el minuto de partida**, no con el oro del equipo |
| 4 | **Dos bandas nuevas estimadas** tras calibrar las de hoy: K39 (primera torre, P50 a ≤ 2 min del pro) y K40 (del primer inhibidor del ganador al final, P50 ≤ 2 min) |
| 5 | **Carreras guardadas:** la migración v5 las pasa siempre al oro nuevo |
| 6 | **Se vuelven a pedir las 1.721 timelines** para guardar el oro por equipo y minuto |
| 7 | **Oro plano por torre** (opción B, 07-12 tras la primera calibración): sustituye a la decisión 1; el peso del oro del equipo en las peleas y el oro del inhibidor se calibran con K16. Sustituida por la 11 |
| 8 | **Cierre más rápido tras el primer inhibidor** (opción B): el inhibidor solo cae con el rival cerca de cerrar (E8) |
| 9 | **Bandas en `test.fails`** (opción 1 del usuario, 07-12): K21 «3+ muertos» y el anciano de K35 hasta el [#1133](https://github.com/nbfrodri/riftlegends/issues/1133); después (opción 2) se miden con 4.000 partidas ([plan 08](08-simulacion-de-partida.md#muestra-de-las-bandas-cercanas-al-límite-1133-07-12-2026)). Superada por la 10: K21 pasa a `test` en los cuatro pools |
| 10 | **Recalibración de K21 y K16 (#1133)**, aprobada por el usuario el 08-12 tras medir con 4.000 partidas (recorta la decisión 2): barón solo con cinco contra tres, primer inhibidor con un defensor más solo con cinco contra tres, súbditos grandes con un inhibidor caído, ventana que sigue con la base abierta e inhibidor a 1.400 de oro. El oro del inhibidor lo sustituye la 11; el resto sigue |
| 11 | **Oro real de 26.01** (#1301, 28-12): bajas, asistencias, torres por nivel e inhibidores pagan lo del parche; sustituye a la 7 y al oro de la 10. Las placas de las torres interiores y de inhibidor, desde [#2186](#placas-interiores-y-lo-que-vale-una-baja-2186) |

## Recalibración de #1133

Con 4.000 partidas por pool, K21 «3+ muertos al caer el nexo» quedaba en 67 a 68 % (suelo 69,1) y K21 «cierre tras ace» en 74,3 % en control (límite 73,8). Causa: C1 hacía que una de cada tres partidas acabase con tres defensores vivos (barón y un solo jugador más), y el pro acaba así una de cada cinco.

Quitar C1 del todo arregla K21 (80 % de partidas con 3+ muertos) pero rompe otras dos bandas: del primer inhibidor al final (K40) pasa de 110 a 181 s (límite 120), y la participación del top (K6, P10) pasa de 8,0 a 9,1 pp (límite 9). Las dos dependen de que la partida acabe pronto con ventaja, justo lo que C1 daba. Cualquier palanca que solo acorte K40 con defensores vivos baja K21, y al revés; hay que sumar varias que no tiren de lo mismo.

| Regla | Razón de juego | Efecto medido (pool real, 1.000 partidas) |
| --- | --- | --- |
| C1 solo con el barón, cinco contra tres y no en su último minuto | La Mano del Barón ayuda cuando se tiene toda la ventaja, no con cuatro contra tres, y se agota | K21 «3+ muertos» 80,5 a 69,4 %, K40 181 a 123 s |
| E8: un defensor más para el primer inhibidor solo con cinco contra tres | Un equipo no tira un inhibidor con tres rivales en pie si no los supera por dos | K40 181 a 140 s, K21 «3+ muertos» +2 pp |
| E9: con un inhibidor caído, los empujes abren el nexo | Los súbditos grandes del carril, sin que nadie los pare | Sin ella, K2 P95 52 min y anciano 26 % |
| E10: con un inhibidor caído, la ventana siempre sigue | Con la base abierta, el ganador no se para | K40 −13 s, K21 «3+ muertos» +1 pp |
| Inhibidor a 1.400 de oro | Partidas más cortas dejan menos ventaja al ganador; K16 P10 lo pedía | K16 P10 +130 por cada 100 de oro |

Probado y descartado: exigir dos jugadores más para el barón (K2 49 min), más peleas con un inhibidor caído (K19 y K21 «ace» fuera), más letalidad al final (K16 P10 cae 500 en otros bloques), ir antes a la base que al objetivo (K21 «ace» sube a 79), la válvula del nexo con súbditos (K19 y K21 fuera), abrir la ventana con súbditos (K21 «3+ muertos» a 40 a 53 %) y un retraso mayor al abrir la ventana (K2 y anciano se disparan).

`SIM_VERSION` 33 y migración v8 de la copia de las reglas de las carreras guardadas (solo `economy.inhibitor`, constante congelada). Resultados con 4.000 partidas en el [plan 08](08-simulacion-de-partida.md#recalibración-de-k21-y-k16-1133-08-12-2026).

## Oro real de 26.01 (#1301, 28-12-2026)

Decisión del usuario. Con las bajas a 100 y las asistencias a 50, las ventajas al 15:00 eran la mitad de las de los pros ([plan 42 §10](42-estadisticas-pro.md#10-ampliación-26-12-gd15-y-solo-kills-1301)); las torres y el inhibidor pagaban de más para que el ganador acabase por delante.

| Qué | Antes | Ahora | Fuente (consultada el 28-12-2026) |
| --- | ---: | ---: | --- |
| Baja | 100 | 300 hasta el nivel 6 de la víctima y 10 más por nivel, hasta 420 en el 18 | [Wiki «Champion gold bounties»](https://wiki.leagueoflegends.com/en-us/Champion_gold_bounties), cambio de V25.09 (mirada otra vez el 29-12) |
| Asistencias, a repartir a partes iguales | 50 | La mitad de la baja: de 150 a 210 | La misma |
| Primera sangre | 100 más, y 50 a repartir entre quienes asisten | Igual | La misma, V26.01: 100 más a quien mata. Los 50 de las asistencias ya estaban y no constan en la wiki |
| Torre exterior | 850 | 850 | [Wiki «Turret»](https://wiki.leagueoflegends.com/en-us/Turret): 50 a cada uno y 5 placas de 120, que valen menos desde el 11:00 ([#2270](#las-placas-exteriores-pierden-valor-2270)) |
| Torre interior | 850 | 125 (725 desde [#2186](#placas-interiores-y-lo-que-vale-una-baja-2186)) | La misma: 25 a cada uno y 5 placas de 120 |
| Torre de inhibidor | 850 | 125 (725 desde #2186) | La misma |
| Torre del nexo | 850 (250 reconstruida) | 250 | La misma: 50 a cada uno, cada vez que cae |
| Inhibidor | 1.400 | 50 | [Wiki «Inhibitor»](https://wiki.leagueoflegends.com/en-us/Inhibitor): 50 a quien da el último golpe |

**Lo que no se copia, a propósito:**

- **La rebaja de las asistencias al principio.** Pagan el 50 % hasta el 0:55 y suben hasta el 100 % en el 2:55 ([V26.01](https://wiki.leagueoflegends.com/en-us/V26.01)). Aquí pagan siempre el 100 %: casi no hay bajas antes del 3:00.
- **Las bajas de un nivel mayor que 18.** La wiki no da cifra. Aquí ningún campeón pasa del 18.

**El nivel de la víctima** (decisión del usuario del 29-12, en lugar de 300 y 150 fijos). Sin él, una ventaja del 20:00 crecía muy poco hasta el 25:00 (K74 1.191; mínimo 1.224). Es el nivel que tiene cuando empieza la jugada, el mismo que decide cuánto tarda en volver. Lo que añade va en la propia baja (`levelGold`), como las recompensas por cortar una racha.

**Regla.** `economy.killLevel` dice desde qué nivel sube la baja y cuánto. `economy.tower` pasa a cuatro valores: exterior, interior, de inhibidor y del nexo. Desde #2186, las tres de una calle restan las placas ya pagadas. `rebuiltNexusTower` desaparece: toda torre del nexo paga 250.

**Carreras guardadas.** La migración pone siempre estos valores, con constantes congeladas.

**Dónde lo ve el jugador.** En el oro de cada suceso del registro, en las ventajas de oro del resultado y en la [guía](../guia/partida.md#oro-objetivos-y-estructuras).

## Placas interiores y lo que vale una baja (#2186)

30-12-2026, `SIM_VERSION` 91, justo después de [#2247](42-estadisticas-pro.md#el-farmeo-de-la-jungla-2247). Completa el [oro real de 26.01](#oro-real-de-2601-1301-28-12-2026): lo que quedaba fuera, porque con las placas solas el ganador acababa con demasiada ventaja (K16).

| Regla | Antes | Ahora | Fuente |
| --- | --- | --- | --- |
| Torre interior y de inhibidor | 125, y las placas de un asedio aparte | 725: 125 y 5 placas de 120. Al caer paga lo que quede; ninguna placa se paga dos veces | [Notas de 26.1](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/): 600 en cinco placas |
| Oro de un muerto | Perdía todo su oro pasivo | Sigue cobrando el de ambiente, 122 por minuto. Cambia la [decisión 4 de #528](08-simulacion-de-partida.md#decisiones-del-usuario-25-11-2026) | Medido en los pros, abajo |
| Baja sin asistencias | Fuera de las líneas pagaba 150 a repartir entre los cinco | No paga asistencias | [Wiki «Champion gold bounties»](https://wiki.leagueoflegends.com/en-us/Champion_gold_bounties) |
| Precio de quien muere mucho | Siempre su base (de 300 a 420) | Baja 1 de oro por cada 2,5 que pagó su última muerte, asistencias incluidas, con un mínimo de 50. Sube 1 por cada 5 que farmea y 1 por cada 3 que gana en bajas y asistencias. Las asistencias, la mitad del precio | Notas de 26.1 (0,2 a 0,4 por muerte y 0,1 a 0,2 al ganar oro) y la wiki |
| Baja en solitario en top o mid | 50 de oro de más, solo de la simulación | Nada de más. Conserva sus 60 de experiencia | El juego no lo paga |

- **Con racha no baja.** Quien lleva tres bajas seguidas paga su base y la recompensa, y al morir vuelve a la base.
- **Lo que no se copia:**
  - El oro de las disputas de línea no devuelve precio, solo el farmeo de cada minuto. Medido: no cambia ninguna cifra de abajo.
- **Las notas se contradicen en la bajada.** Dicen 0,4 por cada oro que paga la muerte, y su ejemplo resta 75 por una de 300, que serían 120. Se sigue el 0,4.
- **26.3 suavizó la bajada** (3,5 y 7 en lugar de 2,5 y 5). Se queda la de 26.1, el parche del resto del oro. Con la de 26.3, la mediana de K16 sería 10.891.

**El oro de ambiente, medido antes de decidir.** 1.721 timelines de 2026, del 14:00 al 15:00, jugadores sin baja ni asistencia en ese minuto. Nadie gana menos de 122. De 717 muertos al menos 20 s, 83 ganan de 120 a 129 y ninguno menos. Si el oro de ambiente parase al morir, habría cifras de 60 a 70.

**El precio, contrastado con los pros.** Oro que gana en ese minuto quien hace una sola baja, frente al precio de la regla: pendiente de 1,00 ± 0,20 sin asistencias (44 casos) y de 1,15 ± 0,25 con ellas (63). Con una víctima sin rebaja gana 736 y con una rebajada en 120 o más, 538.

**Causa de K16, medida antes de #2247 y con los 50 de la baja en solitario.** El ganador ya hacía las mismas bajas, placas, torres y CS que los pros. Lo que sobraba era oro por baja y oro perdido por muerte. Pool real, 8.000 partidas (bloques 2.000.000 y 2.004.000), partidas de 30 a 34 min:

| Ventaja final del ganador | P10 | Mediana | P90 | Ventaja al 15:00 en la misma liga, mediana y P90 |
| --- | ---: | ---: | ---: | ---: |
| Pros | 5.862 | 10.490 | 14.934 | 1.606 y 4.069 |
| Antes (#1301) | 3.420 | 11.132 | 18.071 | 2.069 y 4.710 |
| Solo las placas | 4.904 | 13.290 | 20.415 | 2.069 y 4.710 |
| Placas y oro de ambiente | 4.365 | 12.219 | 18.940 | 1.957 y 4.528 |
| Placas y sin bolsa vacía | 4.867 | 13.198 | 20.292 | 1.994 y 4.667 |
| Placas y precio que baja | 4.444 | 12.415 | 18.842 | 1.982 y 4.523 |
| **Las cuatro** | **3.664** | **10.560** | **16.108** | **1.806 y 4.134** |

El precio que baja explica 87 de los 463 que sobraban en la mediana al 15:00 y 187 de los 641 del P90; el oro de ambiente, 112 y 182. No hay ningún factor de ajuste.

**Resultado.** Pool real, dos bloques de 4.000 partidas (0 y 4.000). Las 807 filas del informe cumplen en los dos.

| Medida | Límite | Antes (#1301) | Con #2247 | Con #2186 | Pros |
| --- | --- | ---: | ---: | ---: | ---: |
| Ventaja final del ganador, mediana (K16) | 7.500 a 13.000 | 11.022 y 11.168 | 11.257 y 11.281 | 10.488 y 10.632 | 10.490 |
| Ventaja final del ganador, P90 (K16) | hasta 20.000 | 18.155 y 17.881 | 18.587 y 18.226 | 16.268 y 16.312 | 14.934 |
| Oro que añade del 20:00 al 25:00 quien va por delante (K74) | 1.224 a 2.060 | 1.325 y 1.301 | 1.390 y 1.359 | 1.316 y 1.397 | 1.642 |
| Ventaja de la jungla al 15:00, P90 (K61) | 771 a 1.157 | 850 y 865 | 905 y 925 | 812 y 819 | 964 |
| Gana el azul, % (K5) | 50 a 54 | 50,0 y 50,7 | 50,4 y 50,6 | 50,0 y 50,5 | — |

**Por qué va después de #2247.** Sin él, K61 de la jungla quedaba fuera (758 y 763). El oro de las bajas ya separaba a los junglas como en los pros (desviación de 510 frente a 514), pero los dos farmeaban casi lo mismo. Una baja y una muerte que movían demasiado oro lo tapaban.

**Carreras guardadas.** La migración v31 pone siempre las torres y `blueSide`, con constantes congeladas.

**Dónde lo ve el jugador.** En el oro de cada suceso del registro, en las ventajas del resultado y en la [guía](../guia/partida.md#oro-objetivos-y-estructuras).

## Las placas exteriores pierden valor (#2270)

31-12-2026, `SIM_VERSION` 92, justo después de [#2186](#placas-interiores-y-lo-que-vale-una-baja-2186).

| Minuto | Hasta el 11:59 | 12:00 | 13:00 | 14:00 | Desde el 15:00 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Una placa exterior | 120 | 110 | 100 | 90 | 80 |
| Torre exterior que cae con las cinco | 850 | 800 | 750 | 700 | 650 |

- **Fuente.** [Notas de 26.1](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/), apartado de las torres exteriores: 10 de oro menos por minuto desde el minuto 11, hasta 40 menos. No dicen si la primera bajada es en el 11:00 o en el 12:00. La [wiki «Turret»](https://wiki.leagueoflegends.com/en-us/Turret) sí da el final: baja del 11:00 al 15:00. Con cuatro bajadas de 10, la primera es en el 12:00.
- **Regla.** Cuenta el segundo en que se quita la placa, también las que caen con la torre. Los 250 propios de la torre no bajan. Las placas interiores y de inhibidor valen siempre 120.
- **Sin sorteos nuevos.** Solo cambia el oro del suceso.
- **Carreras guardadas.** Sin migración: las reglas guardadas no cambian. Las partidas ya jugadas conservan su oro, y lo que cobró cada jugador sale del propio suceso.
- **Dónde lo ve el jugador.** En el oro de cada suceso del registro, en el oro de cada jugador y en la [guía](../guia/partida.md#oro-objetivos-y-estructuras).

## Ampliación: torres interiores al ritmo pro (#1478)

**Prueba.** La tabla «Lane towers per 5 min» de `pnpm calibrate:match` compara las caídas por partida del pool real con las de los pros. Separa exteriores e interiores desde el 15:00, deja abierto el último tramo y excluye las torres de base y del nexo. K66 por tramo y los asedios se leen en la tabla de variedad, sin banda nueva.

**Causa.** E5 hacía la probabilidad del empuje inversa a la vida efectiva, con la interior de referencia. Desde el 15:00 la exterior tiene más vida efectiva que la interior (unos 20.700 frente a 14.000), así que la interior caía antes que la exterior: unas 6 veces el ritmo pro del 15:00 al 20:00 y 4 veces del 20:00 al 25:00. En el pro es al revés: la interior aguanta mucho más hasta el 25:00.

**Regla.** Un empuje toma la interior como la exterior. Además, cada bando decide una vez por minuto si va a por las interiores, con la probabilidad del pro: torres interiores tomadas por segundo expuestas entre las exteriores tomadas por segundo, en el mismo tramo de 5 min desde el 15:00. Vale para los empujes y para las ventanas tras una pelea. Los datos son `pro-towers.json` (`laneTowers`, del pipeline).

| Tramo | 15–20 | 20–25 | 25–30 | 30–35 | 35+ |
| --- | --- | --- | --- | --- | --- |
| Exterior, pro (% por minuto expuesta) | 11,0 | 12,4 | 10,4 | 10,1 | 10,3 |
| Interior, pro | 2,3 | 4,8 | 8,0 | 8,4 | 10,2 |
| Interior, sim antes (pool real, 4.000 partidas) | 15,4 | 19,3 | 17,0 | 13,5 | 8,3 |
| Interior, sim con #1478 | 2,4 | 5,6 | 10,7 | 10,2 | 8,8 |

Con el código final (pool real, 4.000 partidas), torres por partida y tramo, sim frente a pro: exteriores 2,28 / 1,62 / 0,65 / 0,18 / 0,03 (pro 2,42 / 1,42 / 0,54 / 0,15 / 0,03) e interiores 0,15 / 0,74 / 1,25 / 0,51 / 0,13 (pro 0,18 / 0,77 / 1,13 / 0,61 / 0,28). Placas desde el 15:00 por tramo: 11,9 / 10,6 / 12,1 / 5,3 / 1,4 (antes 15,6 / 16,8 / 10,5 / 3,0 / 0,6; pro 12,5 / 10,4 / 10,4 / 6,4 / 3,1). Asedios por partida: 9,1 (antes 7,5; pro 12,4).

**Exteriores antes del 15:00 (#2028).** Los empujes siguen empezando en el 15:00 (E4). Antes, la torre se gasta placa a placa y cae con la quinta ([plan 45](45-variedad-de-eventos.md#placas-antes-del-1500-2028)).

**Exteriores sin ventaja ni barón (#2005).** Desde el 15:00 caen al ritmo pro de cada tramo ([plan 08](08-simulacion-de-partida.md#barones-torres-exteriores-y-peleas-2005)). Con ventaja siguen como aquí.

**Con el barón (#2027).** Las interiores caen al ritmo pro según las calles abiertas, y quien gana una pelea decide una vez si va a por una. Un empuje ganado sin ventaja siempre tira la exterior ([plan 08](08-simulacion-de-partida.md#torres-interiores-con-el-barón-2027-1848)). 

**Interiores sin barón y cierre (#2073).** Las interiores caen al ritmo pro de cada tramo, con ventaja de vivos y sin ella. Desde el 25:00, quien gana una pelea con dos vivos más decide una vez si acaba la partida ([plan 08](08-simulacion-de-partida.md#cerrar-la-partida-y-el-primer-barón-2073)).

**Descartado: separar por alcance desde el 20:00 (E19, #1848, decisión del usuario del 21-12).** Los pros toman las interiores de 6 a 10 veces más a menudo con alcance (pocos defensores o el barón) que sin él. Al aplicarlo, sin alcance caían al ritmo pro, pero con alcance se quedaban cortas (205 por 1.000 min expuestas entre el 25:00 y el 30:00; pro 272). Caían menos interiores en total, se abrían menos calles y las torres de base bajaban de 1,61 a 1,58 por partida (pro 1,76). En el informe de 4.000 partidas, 20 filas que pasaban en `main` salían de su banda en algún bloque, frente a 10 sin este cambio.

**Barón.** Con las interiores en pie más tiempo, menos primeros inhibidores caían con el barón: su presión sobre la base acababa al empezar su último minuto y K19 (inhibidores tomados con más vivos) subía del 75 al 79–81 % en los cuatro pools (pro 67,7; fuera de banda). Ahora el barón presiona la base sus 3 minutos enteros, contados desde el segundo en que se tomó; para cerrar sigue contando solo hasta su último minuto (K21). K19 queda entre el 70,5 y el 73 %.

En la calibración de tres bloques, frente a `main`: duración P50 del pool real de 31 a 32 min (pro 32,0); vuelven a la banda K35 de partidas con alma (de 37–40 a 41–43 %, pro 47,8), K18 del pool empaquetado, K31 y las cuotas de muertes de K6 del pool control. K40 sigue fuera (2,2–2,3 min, #1673). Quedan fuera de su límite, por poco, K4 de control y empaquetado en las 1.000 partidas del test (31,1 y 31,5 %), la partida suelta de K4 (1.180 partidas 3.000 abajo, mínimo 1.500), el P10 de la cuota de bajas del top del pool control en K6 (7,1 pp, máximo 6,5), la media de CS del jungla del pool real en K42 (6,68, un 5,09 % bajo el pro) y la mediana del daño del support del pool real en K47 (6,0 %, máximo 5). Pasan a fallo esperado por decisión del usuario (20-12): K4 hasta #1672 y los otros tres hasta #1811, #1812 y #1813.

**Dónde lo ve el jugador.** En el registro y el resultado de la partida (las torres que caen y cuándo) y en la [guía](../guia/partida.md#oro-objetivos-y-estructuras). No tiene línea propia en un desglose: es el ritmo de las estructuras, igual para los dos equipos.
