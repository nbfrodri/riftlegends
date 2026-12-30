# Plan 05 — RNG, determinismo y golden tests

- **Estado:** hecho (Fase 2 cerrada el 25-11-2026; aprobado el 20-11-2026). Redactado por Claude y aprobado por el usuario con las cinco decisiones propuestas.
- **Fase:** 2 · Draft rápido completo ([plan general](00-plan-general.md)).
- **Objetivo:** que la misma semilla y los mismos comandos produzcan los mismos hechos, byte a byte, en Windows y Linux y entre versiones, salvo un cambio intencionado y declarado. También fija cómo se protegen esos resultados: goldens, propiedades y umbral de mutación.

## Contexto

- **S3** ([informe](../research/spikes-2026-11/s3-deterministic-core.md)) validó el método en Arch, Ubuntu y Windows: `xoroshiro128plus` de `pure-rand` 8.4.2 con estado serializable, semillas por FNV-1a de 32 bits sobre enteros little-endian, enteros en la puntuación y goldens con LF. Este plan lo convierte en código de producción con TDD.
- **Ya existe:** Biome prohíbe en `packages/core` `Math`, `Date`, `crypto`, `performance`, temporizadores y globales del host, y `boundaries.test.ts` lo comprueba. `.gitattributes` fuerza LF.
- **Plan 04:** los hechos tienen forma canónica estable. Este plan define cómo se guardan y comparan.

## Lista de tests

### RNG (`packages/core/rng`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| G1 | `deriveSeed(root, scope, ...ids)` coincide con los vectores de S3 (semilla 2, serie 75, partida 1 → 2489897068 y 469212319) | `root` 0 y 2³²−1; ids 0 y 2³²−1; un número de ids distinto da otra semilla |
| G2 | `deriveSeed` rechaza lo que no sea un entero de 32 bits sin signo | Negativos, decimales, `NaN`, más de 2³²−1 |
| G3 | Un flujo serializado y restaurado continúa con la misma secuencia | Propiedad: cortar en cualquier punto de 0 a 1.000 tiradas y restaurar no cambia las siguientes 100 |
| G4 | `int(rng, min, max)` da enteros en `[min, max]` con distribución uniforme | `min == max`; rango de un solo valor; rango completo de 32 bits; `min > max` → error |
| G5 | `pick(rng, lista)` y `shuffle(rng, lista)` son deterministas y no mutan la entrada | Lista vacía → error; lista de uno |
| G6 | `weighted(rng, pesos)` respeta los pesos enteros | Peso 0 nunca sale; todos 0 → error; propiedad: frecuencias dentro de la tolerancia con 10⁵ tiradas |
| G7 | Cada ámbito del registro tiene un número único y estable | Añadir un ámbito con un número repetido hace fallar el test; los números existentes no cambian |

| G8 | `createRng` mezcla la semilla: dos flujos que solo difieren en uno en una de sus palabras dan primeras tiradas independientes (#1927) | La raíz y cada id, con 1 a 6 ids; en décimas, en una moneda y en un rango de 8, que miran los bits bajos |

### Aritmética entera (`packages/core/math`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | El punto fijo (escala 10.000) suma, resta, multiplica y divide con redondeo definido (mitad hacia par) | Desbordamiento por encima de `MAX_SAFE_INTEGER` → error, no pérdida silenciosa |
| A2 | `clamp`, `min`, `max` y `abs` enteros sin `Math` | Valores negativos y límites |
| A3 | Las rutas que deciden resultados solo devuelven enteros | Propiedad sobre el resultado de cada función de puntuación de los planes 06 a 08 |

### Goldens

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | Para cada semilla fija, el log de hechos coincide byte a byte con su golden | Un byte distinto falla y el mensaje indica semilla, línea y diferencia |
| D2 | Los goldens se regeneran solo con `pnpm goldens:update`, nunca al ejecutar los tests | Golden ausente → el test falla, no lo crea |
| D3 | Cada golden lleva en cabecera `sim_version` y `content_version` | Si cambian los bytes sin subir `sim_version`, el test de coherencia falla |
| D4 | Los mismos goldens pasan en Ubuntu y Windows | Lo comprueba el CI (ver diseño) |

### Calidad

| # | Comportamiento |
| --- | --- |
| Q1 | Stryker alcanza el umbral acordado en el núcleo, la persistencia y el host al cerrar cada fase |

## Diseño

### RNG

- **Algoritmo fijado:** `xoroshiro128plus` de `pure-rand` 8.4.2. Cambiar de algoritmo o de versión es un cambio de `sim_version`.
- **Derivación:** `deriveSeed(root, scope, ...ids)` = FNV-1a de 32 bits sobre `[root, scope, ...ids]` como enteros sin signo de 32 bits en little-endian. Es la codificación de S3, con sus vectores como tests.
- **Mezcla (#1927):** una semilla derivada no es un número al azar. FNV-1a apenas mezcla su última palabra, así que valores vecinos (dos bajas seguidas, dos cruces del día) daban primeras tiradas enlazadas. `createRng` termina la semilla con la mezcla final de MurmurHash3 antes de crear el flujo. `deriveSeed` no cambia: quien la usa como dato (semilla de cada temporada y serie, reparto del banco de drafts) ve los mismos valores.
- **Ámbitos:** un registro único (`packages/core/rng/scopes.ts`) con un número por ámbito (`draft = 1`, `match = 2`, …). Los números no se reutilizan ni se renumeran (G7).
- **Disputas de la partida:** el mismo fichero tiene `CONTEST_IDS`, el id de cada disputa (último número de su flujo en `SCOPES.match`). Mismas reglas que los ámbitos; un test comprueba que cada disputa usa un id propio del registro.
- **Estado:** cuatro enteros de 32 bits con signo por flujo, en el orden de `getState()`. Viaja en el estado de la sesión y, desde el plan 13, se guarda en SQLite.
- **Regla:** cada decisión aleatoria usa un flujo derivado de su ámbito. Ningún módulo comparte flujo con otro, para que añadir una tirada en el draft no cambie la partida.

### Goldens

- Ubicación: `packages/core/test/goldens/<módulo>/<semilla>.golden`. Cabecera de una línea con `sim_version` y `content_version`, y después una línea canónica por hecho (plan 04).
- Semillas: 0, 2 y 2³²−1, las de S3, más las que cada plan añada para sus casos límite.
- Coherencia (D3): `goldens/manifest.json` guarda el `sim_version` y el hash del cuerpo de cada golden. El test de coherencia falla si un golden cambia (o falta, o sobra) respecto al manifiesto, y `goldens:update` se niega a cambiar bytes de un golden existente mientras `SIM_VERSION` siga igual que en el manifiesto. Las constantes están en `packages/core/version.ts` (`CONTENT_VERSION` es provisional). Los goldens de `rng/` son un ejemplo del arnés; los del draft llegan con el plan 06.
- Regenerar: `pnpm goldens:update`. Si cambian bytes, el PR sube `sim_version` y explica el motivo en la plantilla de PR, que ya tiene la casilla de goldens.
- Temporada real (#656): `season/9.golden` son los 3 primeros días de la temporada real con semilla 9. Lleva una línea por hecho con día, posición, tipo y un hash corto del hecho (el log entero ocupa unos 4 MB), así que un fallo dice el primer día y hecho distintos. Su `content_version` combina el contenido real con los formatos y equipos de `season.create`. Si solo cambia ese `content_version` (una actualización de datos), `goldens:update` lo regenera sin subir `sim_version`; cualquier otro cambio de bytes sí lo exige. Se comprueba en el grupo lento (`core-slow`).

### Cuándo sube `SIM_VERSION`

**Sube si la misma partida, con los mismos datos de entrada, se jugaría de otra manera.** Es un criterio técnico (26-12-2026), no una decisión del usuario. Subirla de más tiene un coste: las series de la IA ya jugadas en una carrera dejan de poder verse mapa a mapa (#1302).

| Sube | No sube |
| --- | --- |
| Reglas y constantes de la partida y de la IA de draft | Atributos que cambian de un año a otro por la edad |
| Un dato que la partida o el draft empiezan a leer (moral, forma, el head coach en #1442) | Retiradas, regens, leyendas y segundas divisiones |
| Hechos de una serie, flujos de azar o bytes de un golden que ya existe | Fichajes, renovaciones, staff y academias, también los de la IA (precedente: #2030) |

- **Una carrera que sigue de otra manera no es otra simulación.** Los cambios de la derecha cambian quién juega y con qué atributos, no cómo se juega. Un golden nuevo tampoco la sube. Tampoco van por la cadena `sim:` ni esperan al cierre de la Fase 3.5.
- **Un golden que solo cambia por el contenido empaquetado no la sube** (#656), si con el contenido anterior y el código nuevo sale idéntico: en #2246 se pusieron los formatos de liga anteriores y `season-year.test.ts` y `season-replay.test.ts` pasaron contra los goldens sin regenerar.
- **Condición:** volver a ver una serie de la IA la juega otra vez, así que tiene que leer los datos del día en que se jugó. Por eso #1595 (series de temporadas cerradas, con los atributos de ese año) va antes que #1432 (los atributos cambian con la edad). Y desde #1442, una serie se repite con el head coach que tenía ese día.

### CI

Los checks obligatorios `verify` y `verify-windows` ejecutan los mismos goldens del núcleo en Ubuntu y Windows en cada PR (D4).

### Mutación

- El [workflow manual de mutación](../../.github/workflows/mutation.yml) ejecuta Stryker al cerrar cada fase sobre tres ámbitos (entrada `scope` para lanzar uno solo). En local se usa `pnpm mutation` para `packages/core` entero, `pnpm mutation stryker.persistence.config.mjs` para persistencia y `pnpm mutation stryker.core-host.config.mjs` para el host.
- En `core-host`, [Vitest](../../vitest.stryker-core-host.config.ts) resuelve `@rift-legends/core` dentro de la copia de Stryker (#1381). Así el host usa las mismas funciones que espía `odds.test.ts`. El enlace de `node_modules` apunta al original.
- **El núcleo va en trozos (#1252):** con 17.230 mutantes en el primer intento de #1252 (antes de traer `main`; la tabla de abajo suma 17.674 válidos), un solo job no termina en las 6 h que da GitHub (en 5 h 40 min probó 2.790). `stryker.core-shards.json` lo reparte por directorios y letras en 174 jobs, como mucho 12 a la vez para dejar runners a los PR (decisión del usuario, 15-12); `CORE_SHARD=<nombre> pnpm mutation stryker.core-shard.config.mjs` lanza uno en local. La entrada `shards` del workflow relanza solo los trozos del núcleo que se nombren: con `scope=all` corren también persistencia y host; con `scope=persistence` o `core-host` no se usa. Un test de guarda (`mutation-shards.test.ts`) exige que cada fichero del núcleo esté en un solo trozo. No se excluye nada ni se activa `ignoreStatic`.
  - **Cierre de la Fase 3.5 (#1381).** Se dividen los 16 trozos que pasaban de 450 mutantes o 1.000 líneas. El instrumentador de Stryker cuenta 40.587 mutantes no ignorados en 458 ficheros. El mayor trozo tiene 444 mutantes y 824 líneas. Con 12 jobs simultáneos y los 60–160 min por trozo del 16-12 como referencia, el núcleo tardaría unas 12–32 h. Por eso, y por decisión del usuario (28-12), esta fase mide solo la simulación y el draft (`ai`, `draft`, `match`, `meta`, `odds`, `calibration` y `support`, 101 trozos), además de persistencia y host. La carrera, la competición, el mercado y el staff se miden al cerrar la Fase 6. Como son trozos sueltos, el 70 % se comprueba sobre su suma. El 29-12, 13 de ellos agotaron el límite y se cortaron en 41, algunos por líneas de un fichero.
  - **El `break` es del núcleo entero, no de cada trozo:** el job «Mutation (core score)» suma los informes con `scripts/mutation-score.mjs` y falla por debajo del 70 % o si falta el informe de algún trozo (cancelado o fallido). Con `shards` solo informa, porque la suma es parcial.
  - **El apoyo de la calibración tiene sus trozos** (`calibration-a-q`, `calibration-r-z` y `calibration-match-*`, #1420): en Stryker solo quedan fuera los dos tests Monte Carlo (`calibration.test.ts` y `pentakills.test.ts`); el resto de tests de calibración y los tests unitarios de su código de apoyo cuentan. Hasta el 11-12 iba dentro de `support` como sin cubrir.
  - **`ai` se dividió primero en tres trozos** (`ai-a`, `ai-b`, `ai-components`): entero, a unos 2,4 mutantes por minuto, alcanzó el límite del job con 873 de 1.226 probados (hacían falta unas 8 h 15 min). Subir el límite no sirve: 6 h es el máximo de GitHub.
  - **El 11-12 se dividió en dos cada trozo de `match`**: tras traer `main`, los tests de la partida tardan más (la primera pasada de `match-a`, de 4 min 35 s a 7 min 04 s) y `match-a-e` alcanzó el límite con 675 de 711 mutantes. `match-a` ya tardaba 5 h 35 min y `match-c` 5 h 07 min.
  - En la [ejecución del 14 al 15-12](https://github.com/nbfrodri/riftlegends/actions/runs/49369647116) se agotó el tiempo de `competition-season`, `match-contests-a-f`, `match-contests-g-z` y `match-p`. Se reparten en 4, 5, 7 y 5 trozos respectivamente, con una duración estimada de 70 a 172 min por trozo según los mutantes por fichero y el ritmo de esa ejecución.
  - El [15-12](https://github.com/nbfrodri/riftlegends/actions/runs/49453105338) se agotó el tiempo de `competition-a` y `ai-components`. Los 12 trozos que superaron las 3 h en alguna de las dos ejecuciones y `calibration` (2 h 59 min) pasan a 32. Se estiman entre 58 y 149 min por trozo con el ritmo más lento observado en cada uno y 10 min de margen.
- **Umbral por ámbito:** `break` en 70 % y objetivo de 80 %. Los mutantes que sobreviven se revisan y se cubren o se justifican.
- **Ejecuciones del núcleo:**

  | Fecha | Puntuación | Más bajos |
  | --- | --- | --- |
  | 21-11-2026 (cierre del plan 07) | **85,17 %** (1.367 muertos, 194 supervivientes) | `server` 68,9 % (`debug.ts` sin tests), `ai/components/pick.ts` 67,7 %, `flex.ts` 71,0 % |
  | 22-11-2026 (cierre de la Fase 2) | **90,32 %** (2.854 muertos, 240 supervivientes, 67 sin cubrir) | `server/debug.ts` 0 % (sin tests, solo depuración), `calibration/scenarios.ts` 51,9 % (apoyo de los tests de calibración) |
  | 28-11-2026 (cierre de la Fase 3) | **78,44 %** (8.563 muertos, 389 por tiempo, 1.304 supervivientes, 1.156 sin cubrir) | `competition` 71,8 % (`group-standings.ts` 38,3 %, `stage-draw.ts` 44,5 %, `calendar-windows.ts` 52,9 %, `calendar.ts` 54,3 %), `server` 73,3 %; el apoyo de la calibración (794 mutantes) cuenta como sin cubrir |
  | 09-12-2026 ([#670](https://github.com/nbfrodri/riftlegends/issues/670), cuatro archivos de competición y sus pruebas relacionadas) | **45,50 % → 87,00 %** sobre 600 mutantes (264 → 513 muertos, 9 por tiempo en ambas mediciones) | `group-standings.ts` 33,33 % → 80,00 %, `stage-draw.ts` 44,71 % → 88,24 %, `calendar-windows.ts` 52,86 % → 85,00 %, `calendar.ts` 44,83 % → 89,66 % |

- **Cierre de la Fase 3.5 (29-12, #1381), sobre el commit `449b25504`:** los tres ámbitos pasan el objetivo del 80 %.

  | Ámbito | Puntuación | Detectados | Por tiempo | Supervivientes | Sin cubrir |
  | --- | ---: | ---: | ---: | ---: | ---: |
  | Simulación y draft | **89,30 %** | 14.497 | 2.094 | 1.732 | 255 |
  | de ellos, la partida (`match`) | 98,60 % | 7.394 | 996 | 61 | 58 |
  | de ellos, el draft (`ai`, `draft`, `draft-rules`) | 93,85 % | 2.447 | 374 | 142 | 43 |
  | de ellos, el resto (calibración, `meta`, `odds`, `support`) | 76,17 % | 4.656 | 724 | 1.529 | 154 |
  | Persistencia | **84,93 %** | | | | |
  | Proceso del núcleo (`core-host`) | **88,08 %** | | | | |

  - **Ejecuciones:** [52274843732](https://github.com/nbfrodri/riftlegends/actions/runs/52274843732), [52464882435](https://github.com/nbfrodri/riftlegends/actions/runs/52464882435), [52501837800](https://github.com/nbfrodri/riftlegends/actions/runs/52501837800) y [52538897475](https://github.com/nbfrodri/riftlegends/actions/runs/52538897475); [persistencia](https://github.com/nbfrodri/riftlegends/actions/runs/52272524239) y [host](https://github.com/nbfrodri/riftlegends/actions/runs/52278001869).
  - **Fuera de la suma:** el trozo `match-a-ch` agotó las 6 h con 149 de 170 mutantes probados y ningún superviviente. Aunque sobrevivieran los 170, el total sería del 88,5 %. Se divide en `match-a` y `match-b-ch`.
  - **Lo más bajo** es el código que calcula el informe de calibración (`variety.ts`, 12,11 %). Sus tests, en [#2204](https://github.com/nbfrodri/riftlegends/issues/2204).
- **Cierre de la Fase 5, pasada final (16-12):** el [run 49602394125](https://github.com/nbfrodri/riftlegends/actions/runs/49602394125) (59 trozos, todos en verde) da **88,27 %** para el núcleo entero (19.035 detectados, 2.114 supervivientes, 415 por tiempo): por encima del objetivo del 80 % y del `break` del 70 %. Trozos más bajos: `calibration-r-z` 58,20 % y `calibration-match` 60,03 % (apoyo de la calibración, sin sus dos tests Monte Carlo), `draft-a-m` 85,01 %; después `calibration-a-q` 85,66 %, `support-runtime` 87,23 % y `support-math` 87,67 %. Sustituye a la medida de abajo.
- **Cierre de la Fase 5 por trozos (#1252):** el núcleo entero saca **79,04 %** (13.970 detectados, 896 supervivientes, 2.808 sin cubrir): pasa el `break` y queda justo por debajo del objetivo. Medido en dos runs sobre la misma rama: [48523972824](https://github.com/nbfrodri/riftlegends/actions/runs/48523972824) (11 trozos) y [48608313153](https://github.com/nbfrodri/riftlegends/actions/runs/48608313153) (los trozos de `ai` y `support` tras el cambio).

  | Trozo | Puntuación | Detectados | Supervivientes | Sin cubrir | Duración |
  | --- | ---: | ---: | ---: | ---: | ---: |
  | `ai-a` | 86,85 % | 218 | 32 | 1 | 1 h 15 min |
  | `ai-b` | 89,96 % | 421 | 46 | 1 | 3 h 05 min |
  | `ai-components` | 88,17 % | 447 | 56 | 4 | 4 h 20 min |
  | `draft` | 86,98 % | 1.269 | 159 | 31 | 2 h 55 min |
  | `career` | 89,24 % | 1.228 | 127 | 21 | 53 min |
  | `match-a` | 91,53 % | 918 | 82 | 3 | 5 h 35 min |
  | `match-b` | 95,46 % | 947 | 32 | 13 | 3 h 42 min |
  | `match-c` | 97,82 % | 763 | 14 | 3 | 5 h 07 min |
  | `match-contests` | 99,32 % | 1.161 | 1 | 7 | 4 h 24 min |
  | `match-composition` | 96,67 % | 696 | 21 | 3 | 3 h 19 min |
  | `competition-a` | 91,82 % | 1.818 | 104 | 58 | 3 h 20 min |
  | `competition-b` | 90,67 % | 943 | 69 | 28 | 1 h 58 min |
  | `competition-season` | 92,01 % | 1.474 | 80 | 48 | 3 h 18 min |
  | `competition-stage` | 92,25 % | 1.202 | 42 | 59 | 2 h 10 min |
  | `support` | **15,38 %** | 465 | 31 | 2.528 | 2 h 04 min |

  Tras esta medida, los trozos de `match` se partieron en dos. Medidos el 11-12 con el código de `main` de ese día ([run 48768799977](https://github.com/nbfrodri/riftlegends/actions/runs/48768799977)), todos caben con margen en las 6 h:

  | Trozo | Puntuación | Detectados | Supervivientes | Sin cubrir | Duración |
  | --- | ---: | ---: | ---: | ---: | ---: |
  | `match-a-economy` | 99,77 % | 440 | 1 | 0 | 2 h 00 min |
  | `match-events` | 89,63 % | 242 | 28 | 0 | 1 h 33 min |
  | `match-f-l` | 97,26 % | 320 | 6 | 3 | 1 h 33 min |
  | `match-m-o` | 98,48 % | 388 | 4 | 2 | 1 h 33 min |
  | `match-p` | 96,50 % | 635 | 12 | 11 | 3 h 05 min |
  | `match-q-sp` | 97,54 % | 397 | 7 | 3 | 2 h 24 min |
  | `match-st-z` | 99,72 % | 355 | 1 | 0 | 3 h 11 min |
  | `match-contests-a-f` | 98,92 % | 639 | 1 | 6 | 2 h 54 min |
  | `match-contests-g-z` | 99,64 % | 560 | 0 | 2 | 1 h 40 min |
  | `match-identities` | 96,79 % | 302 | 9 | 1 | 2 h 03 min |
  | `match-composition` | 96,64 % | 403 | 12 | 2 | 56 min |

  `support` baja del 70 % solo por la calibración (2.334 mutantes sin cubrir); sin ella sacaba 91,36 %. Qué hacer con ella: [#1420](https://github.com/nbfrodri/riftlegends/issues/1420). Con sus tests (11-12, run [48781338468](https://github.com/nbfrodri/riftlegends/actions/runs/48781338468)): `calibration-match` pasa del 22,21 % (sin tests unitarios) al **74,50 %** `calibration` saca **91,39 %** y `support` sin la calibración, **90,96 %** (run [48779311958](https://github.com/nbfrodri/riftlegends/actions/runs/48779311958)). Los tres juntos: **80,13 %**.

- **Cómo se midió el núcleo el 28-11 (#650):**
  - Cuentan los tests de la temporada y el torneo de `apps/desktop/src/core-host`, que son los que mueven el motor de competición. Antes sus 1.828 mutantes salían sin cubrir y la puntuación era del 63,86 %.
  - Quedan fuera de la mutación los tests de calibración Monte Carlo, `risk.test.ts`, los `*.bench` y `season-replay.test.ts`. Su código de apoyo sigue en `mutate` y cuenta como sin cubrir.
  - Los tests construyen sus partidas dentro de un test (`packages/core/test/lazy.ts`), no al cargar el fichero: los mutantes estáticos bajan de 2.844 a 502 y el run incremental de 3.325 mutantes tarda 4 h 41 min en vez de más de 30 h. `ignoreStatic` sigue apagado.
  - La medida del 28-11 se hizo sobre `main` en #642; no incluye #641, #647 ni #646.

- **Año real del núcleo (#974):** `objectives-real.test.ts` alcanza el límite de tiempo al simular el año instrumentado. Este test queda en la suite lenta de Vitest. Los demás tests de objetivos de carrera y los módulos que ejercita el año real siguen en la campaña.

- **Persistencia y host (#974):** los bancos de rendimiento, las propiedades que copian la base en cada escritura, la guarda de sintaxis y la repetición de temporadas completas quedan fuera de estas campañas. Los tests siguen en sus suites habituales y los módulos que ejercitan siguen incluidos en el cálculo de Stryker.

  | Primera medición (09-12-2026) | Puntuación | Muertos | Por tiempo | Supervivientes | Sin cubrir | Error de ejecución |
  | --- | ---: | ---: | ---: | ---: | ---: | ---: |
  | [Persistencia](https://github.com/nbfrodri/riftlegends/actions/runs/48202832092/job/147959248010) | **75,05 %** | 1.098 | 15 | 321 | 49 | 6 |
  | [Host del núcleo](https://github.com/nbfrodri/riftlegends/actions/runs/48202832092/job/147959247685) | **85,45 %** | 462 | 8 | 54 | 26 | 0 |

  Persistencia supera el mínimo del 70 % y queda por debajo del objetivo del 80 %. Entre los supervivientes están el límite de tamaño y el chequeo de integridad al importar, los reintentos de renombrado atómico y la clasificación de errores de disco.

  En el host sobreviven cambios en el cálculo de la fecha desde los días jugados, en los marcadores del rival en el cara a cara y en la validación de mensajes IPC mal formados. El arranque del proceso de Electron (`index.ts`) aporta 13 mutantes sin cubrir.

## Troceado en issues (Tarea de plan · milestone «Fase 2 — Draft rápido completo»)

| Orden | Issue | Labels | Test que lo cierra |
| --- | --- | --- | --- |
| 1 | Derivación de semillas y registro de ámbitos | `type:task`, `area:core` | G1, G2, G7 |
| 2 | Flujos de RNG serializables y utilidades (`int`, `pick`, `shuffle`, `weighted`) | `type:task`, `area:core` | G3–G6 |
| 3 | Aritmética entera y punto fijo | `type:task`, `area:core` | A1, A2 |
| 4 | Arnés de goldens con cabecera de versiones y `pnpm goldens:update` | `type:task`, `area:core` | D1–D3 |
| 5 | Goldens del núcleo obligatorios en Windows en cada PR | `type:task`, `area:infra` | D4: un PR de prueba con un golden alterado falla en Windows |
| 6 | Configurar Stryker y fijar el umbral | `type:test`, `area:core` | Q1 con la primera ejecución registrada |

1, 3 y 6 pueden ir en paralelo; 2 depende de 1; 4 depende de 2 y del issue de hechos canónicos del plan 04; 5 depende de 4.

## Riesgos

- **Colisiones de FNV-1a de 32 bits:** dos combinaciones de ids pueden dar la misma semilla. Es aceptable en un juego: produce dos secuencias iguales, no un error. Si algún día importa, se cambia a una función de 64 bits con un salto de `sim_version`.
- **Punto fijo insuficiente:** si una fórmula de la simulación necesita más precisión que 1/10.000, el plan 08 lo detectará con sus tests y podrá subir la escala con un salto de `sim_version`.

## Decisiones del usuario (20-11-2026)

1. Mantener el método de S3 (`xoroshiro128plus` de `pure-rand` 8.4.2 y FNV-1a de 32 bits) con un registro de ámbitos y un flujo por ámbito.
2. Punto fijo con escala 10.000 y redondeo mitad hacia par.
3. Goldens con cabecera de versiones; un cambio de bytes obliga a subir `sim_version`.
4. Comprobar el determinismo en Windows antes de fusionar cada PR (véase [CI](#ci)).
5. Stryker al cerrar cada fase, con `break` en 70 % y objetivo de 80 %.
