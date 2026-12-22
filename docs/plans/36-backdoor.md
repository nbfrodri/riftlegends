# Plan 36: el backdoor, una jugada rara para acabar la partida

- **Estado:** aprobado por el usuario (02-12-2026; [decisiones](#8-decisiones-del-usuario-02-12-2026)). Issue [#884](https://github.com/nbfrodri/riftlegends/issues/884). Amplía las reglas del mapa del [plan 08](08-simulacion-de-partida.md) (M3 y la [ventana de conversión](08-simulacion-de-partida.md#ventana-tras-la-pelea-y-cierre-de-partida)). En curso: hechas las torres del nexo (#883, PR #934) y los datos de caídas del nexo (#915 y #916); siguen #917, #918 y #919, en la Fase 7.
- **Fase:** 7 desde el triaje de la Fase 3.5 que aprobó el usuario el 11-12 (era 3.5).
- **Depende de:** #883 (las torres del nexo reaparecen a los 3 min), el [plan 34](34-atributos-nuevos.md) (Presión de línea) y el plan 35 (PR #892: inhibidores que vuelven en su segundo). Comparten `SIM_VERSION` y goldens.

## 1. Objetivo y alcance

Hoy el nexo solo cae en la ventana de conversión del equipo que gana una pelea con el rival en 2 vivos o menos, o con la válvula del empuje pasado el minuto 30. Con el plan, un **splitpusher** vivo puede acabar la partida solo mientras el rival está ocupado en otra parte: tira las torres del nexo que queden y el nexo antes de que lleguen los defensores.

| Entra | Queda fuera |
| --- | --- |
| Condiciones, carrera contra los defensores, fallo, hechos, desglose, bandas K37 y K38, i18n, registro y resultado | Backdoor de varios jugadores (es la ventana de conversión de siempre) |
| Agregado pro nuevo desde la caché de timelines (K38) | Posiciones en el mapa: el sim sigue sin simularlas |
| Reglas reales de invulnerabilidad del nexo **en el backdoor** | Cambiar `target()` del empuje y de la ventana (exige el inhibidor de la misma línea): issue aparte, [#915](https://github.com/nbfrodri/riftlegends/issues/915) |

## Cómo se le explica al jugador

A veces la partida acaba sin pelea final: un splitpusher vivo se cuela en la base rival y tira el nexo mientras el otro equipo está ocupado aprovechando una pelea que ganó. Es una carrera contra el reloj: cuenta lo que necesita el atacante para tirar las torres del nexo y el nexo, y cuándo llega el primer defensor. Con las torres del nexo en pie casi siempre falla, y el atacante suele morir; con la base ya rota casi siempre sale. Es raro: pasa en torno al 1 % de las partidas.

| Dónde | Qué ve |
| --- | --- |
| Registro y resultado | Una fila «Backdoor» con el tiempo que necesitaba el atacante y cuándo llegó la defensa (por reaparición, Teleport o al volver) |

Guía: [cómo se decide una partida](../guia/partida.md#backdoor).

## 2. Reglas del juego, con fuentes

Consultadas el 02-12-2026.

| Regla | Fuente |
| --- | --- |
| Las torres del nexo solo son vulnerables con **al menos un inhibidor** de su lado caído | [Wiki: Turret](https://wiki.leagueoflegends.com/en-us/Turrets) |
| El nexo es invulnerable mientras sigan en pie **los tres inhibidores** o **una torre del nexo** | [Wiki: Nexus](https://wiki.leagueoflegends.com/en-us/Nexus) |
| Las torres del nexo reaparecen **3 min** después de caer (V25.S1.1), con el 40 % de vida (V26.01) | [Wiki: Turret](https://wiki.leagueoflegends.com/en-us/Turrets), #883 |
| **Protección contra backdoor:** sin súbditos cerca, las torres reciben un 80 % menos de daño (V14.1). Las oleadas de supersúbditos del inhibidor caído la anulan | [Wiki: Turret](https://wiki.leagueoflegends.com/en-us/Turrets) |

El sim solo necesita «en pie o caída». La protección se modela como más segundos por estructura que en un asedio en grupo.

## 3. Datos pro de frecuencia

**No hay dato publicado.** Riot no marca el backdoor en la timeline, Leaguepedia tampoco, y no se encontró ninguna estadística (búsqueda del 02-12-2026). Se mide un **indicador** con la caché de timelines de #527 (1.721 partidas de 2026 de LCK, LEC, LCS, LCP y CBLOL; vivos según el tiempo de muerte del sim):

| Al caer el nexo | Partidas | % |
| --- | ---: | ---: |
| El ganador tiene **menos vivos** que el perdedor | 23 | 1,34 |
| El ganador tiene 3 vivos o menos y el perdedor 4 o más | 10 | 0,58 |
| El perdedor tiene los 5 vivos y ninguno murió en el último minuto | 7 | 0,41 |

Las tres incluyen carreras de bases y alguna rendición, así que son **techos**. **Propuesta:** el backdoor acaba entre el **0,3 y el 1,5 %** de las partidas. Es una estimación, anclada en esos techos.

## 4. Lista de tests

### Condiciones (`packages/core/match`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| BD1 | **Oportunidad:** se abre un backdoor para el lado S solo si a la vez: el rival R gana una pelea y abre su ventana de conversión; S tiene vivo un **candidato** (campeón con `splitpush` o `duel`); R tiene al menos un inhibidor caído; el minuto es ≥ `conversion.nexusFrom` (21) | Cada condición por separado en falso: no se abre. Inhibidor que vuelve en el mismo segundo |
| BD2 | **Candidato:** el de mejor puntuación (`splitpush` antes que `duel`, después Presión de línea + Macro); empate por orden de `ROLES` | Dos candidatos iguales. Candidato muerto: el siguiente. Ninguno: no hay backdoor |
| BD3 | **Decisión:** la probabilidad de ir es `rules.backdoor.commit` por la Macro del candidato; más Macro nunca la baja (fast-check) | Macro 0 y 100. `commit` 0: nunca va |
| BD4 | **Coste:** segundos = torres del nexo en pie × `cost.tower` + `cost.nexus`, menos la Presión de línea del candidato; nunca por debajo de `cost.min` por estructura. Una torre del nexo reaparecida (#883) vuelve a contar | 0, 1 y 2 torres en pie. Torre que reaparece en mitad del backdoor |
| BD5 | **Defensa:** llega el primer defensor de R. Un muerto llega al reaparecer (sale junto al nexo); un vivo, al darse cuenta (tirada `notice`, que acorta la mejor Anticipación de los vivos de R) más `return`, o `teleport` si tiene Teleport listo, que se gasta | Todos los vivos sin Teleport. R con un muerto que reaparece antes que nadie. Teleport en recarga |
| BD6 | **Carrera:** cada estructura cae en su segundo si llega antes que el primer defensor. Más torres en pie, menos Presión del atacante o más Anticipación del defensor nunca suben el éxito (fast-check) | Estructura que acaba el mismo segundo que llega el defensor: la gana el defensor |
| BD7 | **Fallo:** si llega un defensor, el atacante escapa con `escape` (más `flash` si tiene Flash listo, que se gasta) o muere en la base de R. Las torres ya tiradas siguen caídas y reaparecen a los 3 min | Flash en recarga. Muerte con autor de R vivo y atribución de #346 |
| BD8 | **Invulnerabilidad real:** si todos los inhibidores de R vuelven durante el backdoor, el atacante se retira sin tirada y sin hecho | Inhibidor que vuelve entre la torre y el nexo |
| BD9 | **Carrera de bases:** la ventana de R y el backdoor de S se resuelven en orden (segundo, ID); gana quien tira antes el nexo y nada pasa después | Los dos nexos en el mismo segundo: el orden por ID decide (conversión 46 antes que backdoor 47) |
| BD10 | Un solo backdoor a la vez por lado; una ventana nueva de R no abre otro mientras dure | Dos peleas seguidas de R |

### Hechos, desglose y RNG

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| BD11 | Las torres y el nexo son hechos `tower` (nivel 4) y `nexus` de siempre, en `base-R`, con el campo nuevo `backdoor`; el fallo con muerte es un hecho `kill` con `backdoor.failed`. Estado, oro y estadísticas cuadran con los hechos (M4) | Log antiguo sin `backdoor`: se lee igual |
| BD12 | **Desglose:** `backdoor` lleva el jugador, los segundos que necesitaba, el segundo en que llegaba el primer defensor, su rol y cómo llegaba (reaparición, Teleport o vuelta); `chance` es la probabilidad de la carrera al decidir | Sin defensor posible antes del nexo: `chance` 10.000 |
| BD13 | **J4, sin desplazar tiradas:** el backdoor usa su propio ID de disputa (47) y su flujo `(…, minuto, 47, segundo)`; cada paso consume siempre las mismas tiradas en el mismo orden. Con `commit` 0 los hechos son **idénticos byte a byte** a los de antes | Golden de la semilla 42 y de la temporada real con `commit` 0 |
| BD14 | Misma semilla, mismos hechos en Linux y Windows | Golden con la `SIM_VERSION` nueva |

### Interfaz

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| BD15 | El registro muestra una fila propia «Backdoor» («Backdoor de Fiora: tiró 2 torres del nexo y el nexo en 31 s; su ADC reaparecía en 40 s»); el fallo, «Backdoor fallido». ES y EN, lector de pantalla incluido | Las tres formas de defensa; log antiguo |
| BD16 | El resultado dice «Ganó por backdoor de X» y el minimapa lo coloca en la base | 1280×720 sin scroll |

### Calibración (Monte Carlo)

K1 a K36 como están, **sin ensanchar ninguna banda**; las `test.fails` siguen igual. Se vigilan K2 (duración) y K21 (perdedor con 3 o más muertos al caer el nexo).

| Banda | Qué mide | Se espera |
| --- | --- | --- |
| K37 Backdoors | En los dos pools juntos (2.000 partidas, grupo lento): partidas que acaban por backdoor; intentos; éxito entre los intentos | **0,3–1,5 %**; intentos **1–5 %**; éxito **25–65 %**. Estimadas ([§3](#3-datos-pro-de-frecuencia)) |
| K38 Final en inferioridad | Partidas en que el ganador tiene menos vivos que el perdedor al caer el nexo | A ≤ 1 pp del pro (**1,34 %**). Referencia medida con el agregado del issue 1 |
| Rendimiento | `match.play` antes y después | Como mucho +2 % |

## 5. Diseño

### Cuándo se abre

Se engancha a lo que ya existe: cuando una pelea ganada abre la ventana de conversión de R (`openWindow` en `applyEvents`), se comprueba la oportunidad de S (BD1). Sin tiradas: es una regla sobre el estado.

- **Ocupado** = R está convirtiendo su pelea ganada (barón, torres, la base de S). El sim no tiene posiciones; un candidato de S vivo tras perder su equipo la pelea es lo que más se parece a «estaba en el lateral».
- **Base abierta** = algún inhibidor de R caído en ese segundo (regla real, BD8). No exige que caiga el de la línea del candidato.
- **Minuto** = el mismo `conversion.nexusFrom` del cierre de partida (21), sin regla nueva.

### Estado y pasos

`MatchState.backdoor: BackdoorRun | null`, con lado, rol del atacante, segundo del siguiente paso y segundo del primer defensor. El bucle lo programa como la ventana: un paso a la vez, con el ID **47** (siguiente libre; 40–45 están reservados para las jugadas del plan 08) y el flujo `(seed, match, game, minuto, 47, segundo)`. Puede cruzar el minuto.

| Paso | Tiradas (siempre las mismas, en este orden) | Qué hace |
| --- | --- | --- |
| Decisión | `commit`, `notice` | Si no va, se cierra sin hecho. Si va, fija el coste (BD4) y el segundo del primer defensor (BD5) |
| Estructura | Ninguna | Tira la siguiente torre del nexo en pie o el nexo si acaba antes que el defensor; si no, pasa a defensa |
| Defensa | `escape` | Escapa (sin hecho) o muere (hecho `kill`; autor y asistentes por `matchAttribution` con el ID 47) |

Cada paso comprueba primero BD8 (inhibidores) y si la partida ya acabó (BD9).

### Valores iniciales (`rules.backdoor`, a calibrar con K37 y K38)

| Clave | Valor | Por qué |
| --- | ---: | --- |
| `commit` | 1.500 por 10.000, × (50 + Macro) / 100 | Rara; la Macro decide si se va |
| `cost.tower` / `cost.nexus` | 15 s / 12 s | Más lento que el asedio en grupo (11 y 9 s) por la protección contra backdoor |
| `cost.pressure` y `cost.min` | −1 s por cada 10 puntos de Presión de línea sobre 50; mínimo 8 s | Oleadas mejor preparadas, supersúbditos |
| `notice` | 5–25 s, −1 s por cada 5 puntos de la mejor Anticipación de R sobre 50; mínimo 0 | Cuánto tarda R en darse cuenta |
| `return` / `teleport` | 20 s / 8 s | Volver a base desde el barón o la base de S; Teleport a una torre |
| `escape` / `flash` | 3.000 / +2.500 por 10.000 | La mayoría de los backdoors fallidos acaban en muerte |

Ejemplo: con las dos torres del nexo en pie hacen falta 42 s y R suele llegar en 25–45 s: casi siempre falla. Con las torres ya caídas bastan 12 s: casi siempre sale. Así el backdoor es sobre todo el remate de una base ya rota, como en el pro.

### Hechos y desglose

- **Mismos hechos de siempre** (`tower` nivel 4, `nexus`, `kill`), como el robo de #508 (`steal`): estado, oro, estadísticas, minimapa y K16 no cambian de forma.
- Campo opcional `backdoor` en el hecho: `{ player, needed, defenseAt, defender: { role, by: "respawn" | "teleport" | "return" } | null, failed? }`. Los segundos son de partida.
- **Desglose en segundos, no en puntos:** la carrera se explica con lo que necesitaba el atacante y cuándo llegaba la defensa. `causes` va vacío; `chance` es la probabilidad de la carrera al decidir (cuántas tiradas de `notice` daban el éxito).
- El registro y el resultado pintan una fila propia «Backdoor» desde ese campo (BD15, BD16).

### Efecto en la IA de draft y composición

**Ninguno en este plan.** La identidad Split 1-3-1 y la personalidad `side-lane` ya valoran `splitpush`. El backdoor solo añade valor a ese plan en el 1 % de las partidas; K37 informa de su tasa por identidad y, si la diferencia lo justifica, se propone un issue aparte.

### `SIM_VERSION`, goldens y RNG

- El issue 2 entra con `commit` 0: hechos idénticos (BD13) y `SIM_VERSION` sin cambios; solo cambia `content_version` por `rules.backdoor`.
- El issue 3 sube `commit` a su valor: sube `SIM_VERSION` a la siguiente libre al fusionar (hoy 28; los planes 34 y 35 también suben) y regenera goldens, el digest de la temporada y las capturas con `pnpm goldens:update`, en serie por la cola de fusión.
- Sin tiradas nuevas en flujos existentes: un ID y un flujo propios (BD13).
- Carreras con copia del contenido (#850): una migración añade `rules.backdoor`, como en el plan 35 (O15).

### Dónde vive cada cosa

| Pieza | Ubicación |
| --- | --- |
| Oportunidad, pasos y carrera | `packages/core/match/backdoor.ts` (nuevo) |
| Programación del paso | `packages/core/match/loop.ts`, `state.ts` |
| ID 47 | `packages/core/rng/scopes.ts` |
| Reglas | `packages/core/content/rules.json`, `packages/contracts/draft/match.ts` |
| Campo `backdoor` | `packages/contracts/draft/match.ts` |
| Agregado pro (K38) | `tools/data-pipeline/timelines.ts`, `content/real/timelines.json` |
| Registro, resultado y minimapa | `apps/desktop/src/renderer/match/` |

## 6. Riesgos

- **Sin dato pro directo:** K37 es una estimación; K38 es el ancla medida, pero mezcla backdoors con carreras de bases.
- **Pocos casos:** al 1 % hay unas 20 partidas en 2.000; la banda es ancha a propósito y vive en el grupo lento.
- **Partidas más cortas:** un backdoor quita minutos al final; se vigila K2.
- **Proxy de «ocupado»:** sin posiciones, depende de la ventana de R. Si sale poco, se sube `commit` antes de añadir disparadores.
- **Tres planes con `SIM_VERSION`:** goldens y repeticiones cambian varias veces seguidas.

## 7. Troceado en issues

| # | Issue | Área | Test que lo cierra | Depende de |
| --- | --- | --- | --- | --- |
| 1 | [#916](https://github.com/nbfrodri/riftlegends/issues/916) data: nexus-fall aggregates from the 2026 pro timelines (K38) | `area:data-pipeline` | Agregados reproducibles desde la caché, sin datos por partida | — |
| 2 | [#917](https://github.com/nbfrodri/riftlegends/issues/917) sim: backdoor run with its race and defense, off by default | `area:match` | BD1–BD14 con `commit` forzado en los tests; BD13 con `commit` 0 | #883 y la Presión de línea del plan 34 |
| 3 | [#918](https://github.com/nbfrodri/riftlegends/issues/918) sim: calibrate backdoors to be rare | `area:match` | K37, K38, regresión K1–K36; `SIM_VERSION` | #916, #917, #904 y, en la cadena de `SIM_VERSION`, #912 → #915 |
| 4 | [#919](https://github.com/nbfrodri/riftlegends/issues/919) ui: backdoor row in the event log, result and minimap | `area:ui` | BD15, BD16; capturas | #917 |

Aparte, por la decisión 5: [#915](https://github.com/nbfrodri/riftlegends/issues/915) (las torres del nexo se abren con cualquier inhibidor caído; recalibra K19–K21 sin ensanchar bandas), detrás de #912 en la cadena de `SIM_VERSION`. El 1 puede ir en paralelo. Cada issue actualiza el plan 08 y el registro de decisiones que deje inexactos.

## 8. Decisiones del usuario (02-12-2026)

Plan aprobado con las recomendaciones.

| # | Decisión |
| --- | --- |
| 1 | Puede hacer backdoor **cualquier campeón con `splitpush` o `duel`**, de cualquier rol; desempata Presión de línea + Macro |
| 2 | El rival está **ocupado solo mientras convierte una pelea ganada** (su ventana) |
| 3 | Frecuencia: **K37 0,3–1,5 %** de las partidas y **K38 a ≤ 1 pp** del 1,34 % pro |
| 4 | Si falla, el atacante **muere salvo una tirada de escape**, mejor con Flash |
| 5 | Las torres del nexo se abren con **cualquier inhibidor** caído también en el empuje y la ventana, en un issue aparte: [#915](https://github.com/nbfrodri/riftlegends/issues/915) |
| 6 | La **IA de draft no cambia** por ahora |
