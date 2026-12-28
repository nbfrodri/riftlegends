# Plan 34: cinco atributos nuevos de jugador

- **Estado:** aprobado por el usuario (02-12-2026; [decisiones](#7-decisiones-del-usuario-02-12-2026)), en curso. Issue [#861](https://github.com/nbfrodri/riftlegends/issues/861). Hechos: contratos, contenido y ficha (#900), migración de carreras (#901), presión de línea medida (#903), conocimiento de matchups (#906), presión de línea (#907) y escaramuzas (#908) en la partida. Pendiente: trabajo en equipo (#909).
- **Fase:** 3.5 (simulación) y 5 (carreras guardadas). Ética de trabajo actúa en la Fase 7 ([plan 20](00-plan-general.md#fase-7--profundidad-de-gestión)).
- **Depende de:** [plan 08](08-simulacion-de-partida.md#atributos-de-jugador) (atributos y regla de los vivos), [plan 11](11-datos-reales.md#diseño) (atributos reales), [plan 13](13-persistencia.md) y PR #850 (migraciones, #730), #858 (radar por área).

## 1. Objetivo y alcance

Cada área de la ficha pasa a tener **5 atributos (25 en total)**. Cada atributo nuevo decide algo que hoy no decide ningún otro.

| Área | Nuevo (clave) | Qué decide | Por qué no duplica |
| --- | --- | --- | --- |
| Línea | Presión de línea (`lanePressure`) | Convierte una línea ganada en oro de placas y en prioridad para moverse antes del minuto 14 | `lanes` decide quién gana la línea; `waves`, las torres desde el minuto 12; `roaming` cuenta siempre, no solo con la línea ganada |
| Línea | Conocimiento de matchups (`matchupKnowledge`) | Cuánto aprovecha un matchup favorable o mitiga uno malo | En un matchup igualado no hace nada; `lanes` cuenta siempre; `mastery` y `versatility` son del campeón, no del rival |
| Pelea | Escaramuzas (`skirmishing`) | Ganks y peleas pequeñas (3 contra 3 o menos) | `teamfight` pasa a ser solo de peleas grandes; `mechanics` queda en duelos y ejecución |
| Equipo | Ética de trabajo (`workEthic`) | Lo que rinde y mejora en entrenamientos y scrims (plan 20) | No entra en la partida |
| Equipo | Trabajo en equipo (`teamwork`) | Juega para el plan: va a por el objetivo tras ganar una pelea y empuja lo que pide la estrategia | `communication` coordina la jugada; `shotcalling` es la calidad de la llamada del líder; `macro` decide quién gana el objetivo, no si el equipo va |

| Entra | Queda fuera |
| --- | --- |
| Contratos, contenido ficticio y real, pipeline, simulación, migración de carreras, ficha | Efecto de Ética de trabajo (plan 20) y su papel en la evolución (plan 16) |
| Causas nuevas en el desglose (ES y EN) | Atribución de bajas por Escaramuzas (`attribution/weights.ts` no cambia, como la decisión 7 de #762) |
| Bandas Monte Carlo nuevas K31–K34 | Convertir el factor `matchup` del equipo en uno por línea (hoy suma los cinco matchups en cada línea) |

Descartados por el usuario por solaparse: Intercambios (con Líneas), Supervivencia (con Posicionamiento) y Adaptabilidad (con Versatilidad).

## Cómo se le explica al jugador

Cada jugador tiene 25 atributos de 0 a 100, cinco por área (Línea, Mapa, Pelea, Mental y Equipo). Los cinco nuevos dicen cosas que antes no decía ninguno: si convierte una línea ganada en oro y en prioridad (Presión de línea), si aprovecha un matchup bueno o aguanta uno malo (Matchups), si gana ganks y peleas pequeñas (Escaramuzas), si va a por el objetivo tras ganar una pelea (Trabajo en equipo) y cuánto rinde entrenando (Ética de trabajo). Ética de trabajo no cuenta en la partida; cuenta en entrenamientos y scrims (plan 20).

| Dónde | Qué ve |
| --- | --- |
| Ficha de jugador | Cinco atributos por área, la media de cada área y el radar; cada atributo nuevo con su tooltip |
| Registro de la partida | Causas nuevas, como «Ventaja por la presión de línea» |

Guía: [cómo se decide una partida](../guia/partida.md#atributos).

## 2. Lista de tests

### Contratos, contenido y ficha

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| N1 | `PLAYER_ATTRIBUTES` tiene 25 claves sin repetir; la lista de áreas de la ficha tiene 5 por área, en el orden de la [tabla](#3-diseño) | `match.test.ts` deja de exigir 20 |
| N2 | El esquema del contenido rechaza un jugador sin alguno de los 25; el contenido ficticio y el real empaquetados son válidos | Jugador con un atributo fuera de 0–100 |
| N3 | **Añadir los cinco no cambia ninguna partida** mientras la simulación no los lea: mismos hechos byte a byte, solo cambia `content_version` en la cabecera | Golden de la semilla 42 y golden de la temporada real (excepción de #656) |
| N4 | `LOW_RELEVANCE` atenúa `lanePressure` y `matchupKnowledge` en jungla; ningún rol atenúa los otros tres | El radar y la media por área (#858) cuentan los cinco de cada área |
| N5 | Los estimados van en `estimated` y se ven en cursiva atenuada; Ética de trabajo dice en su tooltip que cuenta en entrenamientos y scrims | ES y EN; lector de pantalla |

### Simulación (`packages/core/match`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| N6 | **Matchup igualado, nada:** con la misma semilla y matchup neto 0 en una línea, cambiar el conocimiento de sus laners da hechos idénticos byte a byte | Matchup igualado en las tres líneas y conocimiento 0 frente a 100 |
| N7 | **Matchup desigual:** sobre un estado fijo, subir el conocimiento de un laner sube su probabilidad en su línea, gane o pierda el matchup; no cambia las otras líneas | Bot: cuentan bot y support según su peso (6.000 y 4.000) |
| N8 | **Presión: oro.** Una línea ganada paga `LANE_GOLD` según la presión del laner ganador; la probabilidad de esa disputa no cambia | Presión 0: nunca paga menos de 0. Bot: media ponderada de bot y support |
| N9 | **Presión: prioridad.** Quien ganó la última disputa de una línea tiene su prioridad hasta la siguiente; antes del minuto 14 suma `lanePressure` en ganks, dragón y larvas (el heraldo sale a las 15:00, [plan 35](35-objetivos-del-parche.md)) | Laner muerto: no da prioridad. Minuto 14 o después: nada. Línea aún sin disputar: nadie la tiene |
| N10 | **Escaramuzas en ganks:** la disputa de jungla cuenta `skirmishing` de los vivos según su peso | Jungla muerto: aporta 0 |
| N11 | **Pelea pequeña:** si el lado con menos vivos tiene 3 o menos, la pelea cuenta `skirmishing` en lugar de `teamfight`; con 4 o 5, al revés | 4 contra 2 es pequeña; 5 contra 4 no. Cambiar `skirmishing` no cambia una pelea grande |
| N12 | **Trabajo en equipo en la ventana de conversión:** la probabilidad de ir a por el objetivo tras ganar una pelea sube con el trabajo en equipo de los vivos del ganador | Tope en 10.000. Ventana sin ventaja de vivos: sin cambio |
| N13 | **Trabajo en equipo y plan:** con ritmo `fast` cuenta en la fase temprana; con `slow`, en la tardía; con objetivo `dragon`, en dragón y elder; con `baron`, en barón y heraldo | Plan `balanced` en las tres palancas: solo N12 |
| N14 | **Ética de trabajo no entra en la partida:** cambiarla da hechos idénticos byte a byte, también en una temporada | Valores 0 y 100 |
| N15 | **Monotonía (D5) y simetría** (propiedad con fast-check): a igual resto, subir cualquiera de los cuatro atributos de partida de un vivo nunca baja la probabilidad de su lado; un vivo más nunca la baja; invertir lados invierte la probabilidad | Valores extremos; 1 contra 5 |
| N16 | **Desglose:** `lanePressure`, `matchupKnowledge`, `skirmishing` y `teamwork` son causas con texto en ES y EN | Log antiguo sin ellas: se lee igual |
| N17 | **Determinismo:** sin tiradas nuevas; ningún flujo se mueve. Mismos hechos en Linux y Windows | Golden con la `SIM_VERSION` nueva en cada issue de simulación |
| N18 | **Rendimiento:** `match.play` como mucho +5 % y el año IA contra IA en ≤ 60 s en el Arch del usuario | Medir antes y después en la misma máquina |

### Pipeline (`tools/data-pipeline`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| N19 | Cada atributo nuevo sale de su fórmula documentada, dentro de la banda 55–88 más los puntos de liga | Muestra pequeña: se acerca a la media de su rol y liga |
| N20 | Presión de línea medida (aprobada, [decisión 1](#7-decisiones-del-usuario-02-12-2026)): percentil por rol y liga de la ventaja de oro al minuto 14 frente a su rival de línea y de las placas tomadas, desde las timelines; solo se publica el atributo, nunca datos por partida | LPL (sin timelines): estimado y marcado |
| N21 | **El nivel no se mueve por añadir atributos:** media, P10 y P90 del nivel por liga cambian como mucho 1 punto | Jugador con 7 atributos de foco |

### Carreras guardadas (`packages/persistence`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| N22 | Una carrera de la versión de esquema anterior (fixture) se migra al abrir: cada jugador de su copia del contenido tiene los 25, con la [fórmula de migración](#migración-de-carreras-guardadas), y los cinco en `estimated`. Nada más cambia | Migrar dos veces no hace nada. Nivel, maestría y los 20 de antes, idénticos |
| N23 | La carrera migrada sigue jugando con las reglas nuevas y registra `career.upgraded` (P8 del plan 13) | Carrera a mitad de una serie del usuario |

### Calibración (Monte Carlo)

K1 a K30 como están, **sin ensanchar ninguna banda**; las `test.fails` (K19 en parte y K23 a K27) siguen igual. Las constantes que se recalibran (`LANE_GOLD`, `commit` de la conversión y los pesos nuevos) se ajustan para dejar en verde K7, K16 y K20. Bandas nuevas, estimadas como K30, con 600 pares de la misma semilla, 300 por lado y equipos iguales salvo lo indicado:

| Banda | Diferencia | Se espera |
| --- | --- | --- |
| K31 Presión de línea | Mid con 40 frente a 80 | El de 80 lleva **150–500** de oro más al minuto 14 y su equipo gana **1–6 pp** más (hasta 5 antes de #2073); la primera disputa de mid da la misma probabilidad |
| K32 Conocimiento de matchups | Mid con 40 frente a 80, matchup neto ±6 | El de 80 gana **3–10 pp** más disputas de mid; con matchup 0, diferencia 0 exacta |
| K33 Escaramuzas | Jungla con 40 frente a 80 | Su equipo gana **2–8 pp** más ganks. Se informa qué parte de las peleas es pequeña |
| K34 Trabajo en equipo | Los cinco con 40 frente a 80 | Tras una pelea ganada con más vivos, el de 80 toma objetivo **2–8 pp** más a menudo (K20) |

## 3. Diseño

### Áreas y orden

| Área | Atributos (los nuevos, en cursiva) |
| --- | --- |
| Línea | Líneas, Farming, Gestión de oleadas, *Presión de línea*, *Conocimiento de matchups* |
| Mapa | Macro, Roaming, Visión, Anticipación, Control de objetivos (sin cambios) |
| Pelea | Peleas en equipo, Mecánicas, Posicionamiento, Agresividad, *Escaramuzas* |
| Mental | Temple, Resistencia mental, Experiencia, Constancia, Concentración (sin cambios) |
| Equipo | Shotcalling, Comunicación, Versatilidad, *Ética de trabajo*, *Trabajo en equipo* |

La ficha, la media por área y el radar se derivan de la lista de áreas (`AREAS` en `player-card.tsx`; `ATTRIBUTE_AREAS` tras #858), así que solo cambia esa lista. Al aprobar, la tabla de [atributos del plan 08](08-simulacion-de-partida.md#atributos-de-jugador) pasa a 25 y Mecánicas deja «escaramuzas».

### Presión de línea (`lanePressure`)

- **Oro.** Hoy una línea ganada paga `LANE_GOLD` fijo (150, «plates, farm and pressure», `contests/lane.ts`). Pasa a `LANE_GOLD + (presión − 50) × LANE_GOLD_PER_POINT`, nunca negativo. En bot, media de bot y support según su peso en la línea. No cambia quién gana la disputa.
- **Prioridad.** El estado guarda, por línea, quién ganó su última disputa (minutos 3, 6, 9 y 12). Antes del minuto 14 (`MID_GAME`), en los ganks, el dragón y las larvas (el heraldo sale a las 15:00), cada lado suma la causa `lanePressure`: sus laners vivos con prioridad, ponderados por su peso en esa disputa, por `PRIORITY_POINTS_PER_POINT` por punto de presión. Nunca resta, así que la monotonía se cumple.
- **Sin tiradas nuevas:** solo cambian oro y probabilidades.

### Conocimiento de matchups (`matchupKnowledge`)

- Hoy el factor `matchup` del perfil suma los cinco matchups del equipo y pesa igual en cada línea (`profile/factors.ts`, `draftFactors`). No se toca.
- **Factor nuevo por jugador** en `playerFactors`, calculado una vez por game: `50 + (conocimiento − 50) × |matchup neto de su rol| / 14` (el neto va de −14 a 14, así que el valor queda entre 0 y 100).
- Cuenta en la disputa de línea con la regla de los vivos, como `lanes`. Con matchup igualado vale 50 para los dos y no suma nada (N6); con uno desigual gana el que mejor lo conoce, sea el favorito o no.

### Escaramuzas (`skirmishing`)

- **Ganks:** peso nuevo en la disputa de jungla, con la regla de los vivos (el jungla pesa 4.000 de 10.000).
- **Peleas pequeñas:** la pelea cuenta los vivos antes de resolverse (ya lo hace `fightChance`). Si el lado con menos vivos tiene 3 o menos, el peso de `teamfight` pasa entero a `skirmishing`. Es una regla sobre el estado, sin tiradas; no hace falta un tipo de disputa nuevo en el contenido.
- `teamfight` queda para las peleas grandes y los asedios. `mechanics` sigue en línea y pelea (duelos y ejecución).

### Trabajo en equipo (`teamwork`)

- **Ventana de conversión** (#530): la probabilidad de ir a por algo tras ganar una pelea (`rules.conversion.commit`) se multiplica por `(100 + (trabajo en equipo − 50) × TEAMWORK_COMMIT) / 100`, con la media ponderada de los vivos del ganador, y tope en 10.000. Es una tirada que ya existe.
- **Plan del equipo:** término por jugador con la regla de los vivos, solo donde apunta la estrategia (ritmo `fast`: fase temprana; `slow`: tardía; objetivo `dragon`: dragón y elder; `baron`: barón y heraldo). Mismo mecanismo que los términos mentales de #767, pero sin depender de la serie.
- Hoy los 58 equipos reales tienen la estrategia `balanced`, así que en la IA solo cuenta la ventana. El plan del usuario (`match.plan`) y las palancas de la Fase 7 sí lo activan.

### Ética de trabajo (`workEthic`)

- **No entra en la partida** (N14). La leerán el entrenamiento y los scrims (plan 20) como multiplicador de lo que mejora el jugador, y la evolución (plan 16) en los jóvenes. Hasta entonces se ve en la ficha con su tooltip.

### Pesos por rol

| Atributo | `LOW_RELEVANCE` | Foco del nivel (`roleFocus`, peso 3) | Peso en la partida |
| --- | --- | --- | --- |
| Presión de línea | Jungla | Mid | Peso del rol en la línea y en la disputa (`rules.presence`) |
| Conocimiento de matchups | Jungla | Top | Solo laners en su línea |
| Escaramuzas | — | Jungla | Peso del rol en jungla y pelea |
| Ética de trabajo | — | — | Ninguno |
| Trabajo en equipo | — | Support | Peso del rol en cada disputa |

Con un foco más por rol (7 de 25), el estiramiento del nivel (1,25 en `playerLevel`) se recalibra para que el nivel por liga no se mueva (N21).

### Datos reales

| Atributo | Fuente | Marcado |
| --- | --- | --- |
| Presión de línea | **Medido** (pregunta 1): ventaja de oro al minuto 14 frente al rival de línea (0,6) y placas tomadas (0,4) de las timelines de Riot en Leaguepedia, en percentil por rol y liga. Solo el atributo; nunca datos por partida | Estimado en LPL (sin timelines) |
| Conocimiento de matchups | Estimado como los mentales (`mental` en `attribute-stats.ts`): media de rol y liga más experiencia (6) y resultados (2) | Estimado |
| Escaramuzas | Estimado: media de rol y liga más experiencia (3) y resultados (4) | Estimado |
| Ética de trabajo | Estimado: media de rol y liga más experiencia (2) y resultados (2); sin dato mejor | Estimado |
| Trabajo en equipo | Estimado: media de rol y liga más experiencia (4) y resultados (6) | Estimado |

Hoy 17 de los 20 ya son estimados o proxys (solo `farming`, `vision` y `versatility` son medidos), así que los nuevos siguen la misma regla. Los puntos de la trayectoria (`careerPoints`): Conocimiento de matchups +6 y Trabajo en equipo +4.

### Jugadores ficticios, regens y leyendas

- **Ficticios (40):** se rellenan con la fórmula de migración y se retocan a mano los que definen un estilo (p. ej. un top de presión). Cambia `content_version`, no `SIM_VERSION` (N3).
- **Regens (plan 16) y leyendas (Fase 6):** se generan con los 25. Curva por edad propuesta para esos planes:

| Atributo | Con la edad | Leyenda (prime mezclado con edad) |
| --- | --- | --- |
| Presión de línea | Sube hasta ~24, baja despacio | Como `lanes` |
| Conocimiento de matchups | Sube con la experiencia, no baja | Se conserva el del prime |
| Escaramuzas | Pico temprano (~22), baja como `mechanics` | Como `mechanics` |
| Ética de trabajo | Rasgo estable; no se entrena | Se conserva |
| Trabajo en equipo | Sube con los años en el mismo equipo | Se conserva |

### Migración de carreras guardadas

- Una migración nueva en `MIGRATIONS` (PR #850) reescribe la copia del contenido de la carrera (tabla `content`): añade los cinco a cada jugador y los marca en `estimated`. Si la API de #850 solo reescribe el estado, se amplía para la copia del contenido.
- **Fórmula pura**, solo con los atributos del propio jugador (sin leer el snapshot nuevo, porque las carreras no cambian con datos nuevos):

| Nuevo | Valor |
| --- | --- |
| Presión de línea | media de `lanes` y `waves` |
| Conocimiento de matchups | media de `lanes` y `experience` |
| Escaramuzas | media de `mechanics` y `aggression` |
| Ética de trabajo | media de `consistency` y `focus` |
| Trabajo en equipo | media de `communication` y `macro` |

Medias redondeadas a entero, mitad hacia par. El nivel no se recalcula. La migración y el cambio de contratos van en la misma versión; sin ella, el esquema estricto rechazaría la copia.

### `SIM_VERSION` y goldens

- El cambio de contratos y contenido no sube `SIM_VERSION` (N3): solo regenera las cabeceras con `pnpm goldens:update`.
- Cada issue de simulación sube `SIM_VERSION` a la siguiente libre (hoy 28) y regenera los goldens. Van en serie para no pisarse los goldens.

## 4. Riesgos

- **Efecto pequeño:** casi todos los valores reales serán estimados y parecidos (como la comunicación: mínimo 62, mediana 71). Las bandas K31–K34 lo miden con diferencias forzadas, no con el contenido real.
- **Peleas pequeñas raras:** la probabilidad de pelea crece con el cuadrado de los vivos, así que una pelea de 3 contra 3 es poco frecuente. Si K33 dice que es menos del 10 % de las peleas, Escaramuzas vive casi solo en los ganks (pregunta 2).
- **Economía:** cambiar `LANE_GOLD` mueve K7 (oro por rol) y K16; se recalibra sin ensanchar.
- **Cuatro subidas de `SIM_VERSION`** seguidas: goldens y repeticiones de la temporada real cambian cuatro veces.
- **Nivel:** sin recalibrar, añadir cinco atributos casi constantes estrecha el nivel de todos los jugadores reales.

## 5. Troceado en issues

| # | Issue | Área | Test que lo cierra | Depende de |
| --- | --- | --- | --- | --- |
| 1 | `feat(contracts)`: 25 atributos en contratos, contenido ficticio, pipeline (estimados), catálogos y ficha | `area:content` | N1–N5, N19, N21 | #858 |
| 2 | `feat(persistence)`: migración de las carreras guardadas a 25 atributos | `area:core` | N22, N23 | #850, 1 |
| 3 | `feat(match)`: Conocimiento de matchups en la línea | `area:match` | N6, N7, N15–N18, K32 y regresión K1–K30; `SIM_VERSION` | 1 |
| 4 | `feat(match)`: Presión de línea (oro y prioridad) | `area:match` | N8, N9, N15–N18, K31 y regresión; `SIM_VERSION` | 3 |
| 5 | `feat(match)`: Escaramuzas en ganks y peleas pequeñas | `area:match` | N10, N11, N15–N18, K33 y regresión; `SIM_VERSION` | 4 |
| 6 | `feat(match)`: Trabajo en equipo en la conversión y el plan | `area:match` | N12–N14, N15–N18, K34 y regresión; `SIM_VERSION` | 5 |
| 7 | `feat(data-pipeline)`: Presión de línea medida con las timelines (si se aprueba) | `area:data-pipeline` | N20 | 1 |

Ética de trabajo no tiene issue de simulación: entra con el plan 20. Cada issue actualiza el plan 08 y el registro de decisiones que deje inexactos.

## 6. Dónde vive cada cosa

| Pieza | Ubicación |
| --- | --- |
| Lista y pesos visuales | `packages/contracts/draft/player-attributes.ts` |
| Factores por jugador | `packages/core/match/profile/factors.ts`, `profile/index.ts` (`WEIGHTS`) |
| Prioridad y oro de línea | `packages/core/match/contests/lane.ts`, `state.ts` |
| Peleas pequeñas | `packages/core/match/contests/fights.ts`, `contests/edge.ts` |
| Conversión | `packages/core/match/contests/conversion.ts` |
| Atributos reales | `tools/data-pipeline/attributes.ts`, `attribute-stats.ts`, `timelines.ts` |
| Migración | `packages/persistence/schema.ts` (`MIGRATIONS`) |

## 7. Decisiones del usuario (02-12-2026)

Plan aprobado. Las seis preguntas, con la opción recomendada:

| # | Decisión |
| --- | --- |
| 1 | Presión de línea **medida** con las timelines de Riot (ventaja de oro al 14 y placas, agregado por jugador); estimada en la LPL |
| 2 | Pelea pequeña: **3 o menos vivos** en el lado más corto; la jungla antes del 20 solo si salen menos del 10 % (K33). Salió el 2,3 % y el 09-12 el usuario aprobó sumar **las peleas en la jungla antes del 20:00** ([registro](#registro-escaramuzas-908)) |
| 3 | Trabajo en equipo **cuenta ya** en la ventana de conversión con plan `balanced` |
| 4 | Ética de trabajo **visible** en la ficha con su tooltip, sin efecto en la partida hasta el plan 20 |
| 5 | Carreras guardadas: valores nuevos con la **fórmula** de sus propios atributos |
| 6 | **Nivel recalibrado** para que no se mueva más de 1 punto (N21) |

## Registro: contratos, contenido y ficha (#900)

02-12-2026. Issue 1 del troceado.

| Pieza | Qué se hizo |
| --- | --- |
| Contratos | `PLAYER_ATTRIBUTES` con 25 claves en el orden de la [tabla de áreas](#áreas-y-orden); `LOW_RELEVANCE` atenúa `lanePressure` y `matchupKnowledge` en jungla |
| Ficticios | Fórmula de migración y cuatro retoques de estilo: Brinejack (top de presión) presión 82, Spokio (jungla de escaramuzas) escaramuzas 86, Yardle (support de equipo) trabajo en equipo 85 y Kilnara (estrella) ética 97 |
| Pipeline | Conocimiento de matchups, Escaramuzas, Ética y Trabajo en equipo, estimados con los pesos de [Datos reales](#datos-reales). Presión de línea, hasta medirla con las timelines (issue 7): proxy de oro y CS por minuto (0,6) y bajas por minuto (0,4), en percentil de rol y liga, marcado como estimado. Bot no gana foco nuevo (6 de 25) |
| Nivel (N21) | Estiramiento de 1,25 a **1,3**: la media por liga se mueve 0,3 puntos como mucho y el P10 y el P90, 1 punto como mucho. 105 de 385 jugadores reales cambian 1 o 2 puntos. Aprobado por el usuario (02-12) |
| Goldens (N3) | Sin subir `SIM_VERSION`. Los ficticios solo cambian la cabecera. El de la temporada real cambia hechos porque el draft de la IA lee el nivel; el usuario aprobó tratarlo como cambio de datos (excepción de #656, 02-12). Con el nivel anterior solo cambian la cabecera y `season.created`, que lleva la versión del contenido |
| Ficha | Cinco atributos por área; Conocimiento de matchups se ve como «Matchups» y su tooltip empieza por el nombre completo (decisión del usuario); tooltip de cada nuevo (Ética: «cuenta en entrenamientos y scrims»). En el diálogo, filas y huecos algo más compactos para que siga cabiendo sin scroll a 1280×720 |

## Registro: migración de carreras guardadas (#901)

02-12-2026. Issue 2 del troceado.

| Pieza | Qué se hizo |
| --- | --- |
| Migración | **Esquema v3** (`MIGRATIONS[1]`): reescribe la copia del contenido con la [fórmula](#migración-de-carreras-guardadas); sin SQL. Las migraciones del plan 35 (#904, #905, #911) toman v4 en adelante |
| API de #730 | `Migration` gana una función pura `content` que reescribe la copia, como `state` reescribe el estado; el SQL pasa a ser opcional |
| Copia migrada | Los cinco van en el orden de los 25, como en una carrera nueva, y se añaden a `estimated` en ese orden. Nivel, maestría, los 20 de antes y el resto del fichero no cambian. Un jugador que ya los tiene no se toca |
| Fixture | `schema-v2.sql`: carrera ficticia guardada por la versión anterior (20 atributos), a mitad del draft de la primera serie del usuario. Sirve a N22 y N23 |

## Registro: presión de línea medida (#903)

02-12-2026. Issue 7 del troceado (N20).

| Pieza | Qué se hizo |
| --- | --- |
| Medida | Por jugador: ventaja media de oro en el minuto 14 frente a su rival de línea (0,6) y placas medias que su equipo toma en su línea (0,4; bot y support comparten la de abajo y la jungla cuenta las tres). Cada una en percentil de rol y liga con 12 partidas previas hacia la mitad, como el resto de atributos medidos. Fórmula y detalles en el [README del pipeline](../../tools/data-pipeline/README.md#timelines-de-partida) |
| Datos | `pnpm data:timelines` escribe `lane-pressure.json` con liga, rol, jugador, partidas y percentil; nada por partida. 1.721 partidas de 2026 (hasta el 25-11) en LCK, LEC, LCS, LCP y CBLOL. La caché de timelines se descargó de nuevo para guardar el oro y las placas; dos ejecuciones sin red dan los mismos bytes |
| Atributo | El percentil va a la banda 55–88 con los puntos de liga y de resultados; deja de estar en `estimated`. LPL y jugadores sin timelines siguen con el proxy estimado |
| Nivel (N21) | 38 de 385 jugadores reales cambian 1 punto; la media por liga se mueve 0,05 como mucho y el P10 y el P90 no cambian |
| Goldens | Sin subir `SIM_VERSION`. El de la temporada real cambia hechos porque el draft de la IA lee el nivel: cambio de datos con la excepción de #656, como en #900 |

## Registro: conocimiento de matchups (#906)

08-12-2026. Issue 3 del troceado (N6, N7, N15–N18 y K32).

| Pieza | Qué se hizo |
| --- | --- |
| Factor | `matchupKnowledge` en `playerFactors`, una vez por game: `50 + (conocimiento − 50) × tamaño / 14`, con el tamaño del neto de su rol (sin signo) y redondeo mitad hacia par. El contrato admite matchups de ±10 (neto ±20): por encima de 14 cuenta como 14, así que el valor queda en 0–100. El jungla vale 50 (no tiene línea). En el perfil del equipo, la media de los cinco menos 50 (solo cambia los totales de `match.started`) |
| Peso | **300 %** en la disputa de línea, con la regla de los vivos, salvo que un laner muerto cuenta como 50: no tiene matchup que conocer y `numbers` ya lo cuenta, así que un matchup igualado no suma nada aunque falte alguien (revisión del PR). Con un neto de 14/3 ≈ 4,7 pesa como Líneas (100 %), y el neto medio del contenido real es 4,8. El factor `matchup` del equipo no cambia |
| Desglose | Causa `matchupKnowledge`: «el conocimiento del matchup» / «matchup knowledge», etiqueta «Matchups» / «Matchup know-how» |
| K32 | Sondas pareadas en `calibration/knowledge.ts`: **+4,3 pp** de disputas de mid ganadas (600 pares; 4,7 con 2.000), medido sobre #1199. Con matchup 0, los 100 pares dan las mismas partidas evento a evento |
| Regresión | K1–K30 y K35 sin tocar bandas ni otras constantes. Con 4.000 partidas por pool, comparado con `main` tras #1199, ninguna banda cambia de veredicto; solo se mueven cifras del pool real, como el P10 de la ventaja del ganador en K16 (2.635 → 2.666) y el P90 de la participación del ADC en K6 (2,5 → 3,3 pp, tope 9). Control, empaquetado y campeones reales no cambian: en ellos los cinco jugadores de cada equipo tienen el mismo conocimiento |
| Neutrales | Los dos ficheros de C1 se regeneran con los interruptores apagados; con el peso nuevo a 0 dan los bytes de antes |
| Rendimiento | 600 partidas reales: 2,24 s antes y 2,17 s después (mejor de 5, portátil compartido); sin coste medible (N18) |
| Versión | `SIM_VERSION` **36** (tras #1199); goldens regenerados |

## Registro: presión de línea (#907)

08-12-2026. Issue 4 del troceado (N8, N9, N15–N18 y K31).

| Pieza | Qué se hizo |
| --- | --- |
| Oro | Una línea ganada paga `LANE_GOLD + (presión − 50) × 4`, nunca negativo, aparte de la baja. La presión es la de los laners vivos del ganador, ponderada por su peso en la línea (en bot, 6.000 el ADC y 4.000 el support). No cambia quién gana la disputa |
| `LANE_GOLD` | Baja de 150 a **62**: con la presión mediana del contenido real (72), una línea ganada paga los 150 de antes, así que la economía de K7 y K16 no cambia en el pool real. En el control (todos a 60) paga 102 |
| Prioridad | El estado guarda quién ganó la última disputa de cada línea. En la fase temprana (antes del minuto 14), los ganks, el dragón y las larvas suman la causa `lanePressure`: la presión de cada laner vivo con prioridad × su peso en la disputa × 20.000 / 10.000. Con las tres líneas y laners a 72, suma de 8 a 10 pp en un gank o un dragón. Nunca resta |
| Desglose | Causa `lanePressure`: «la presión de línea» / «lane pressure», etiqueta «Presión» / «Lane pressure» |
| K31 | Sondas pareadas en `calibration/lane-pressure.ts` (600 pares): el mid a 80 lleva **+332** de oro en el minuto 14 y su equipo gana **+2,2 pp**, medido sobre #351 (antes de #350 y #351: +333 y +1,0 pp); la primera disputa de mid es la misma en los 600 pares |
| Farmeo (CS) | El CS de #1174 cuenta el oro de línea de la disputa ganada (lo que pagó menos el de sus bajas) hasta 150; lo que la presión paga por encima son placas. Con presión baja, una baja no sube el farmeo a 150 |
| Rendimiento | 600 partidas reales: 10,1 s antes y 8,0 s después (mejor de 5, con el portátil muy cargado); sin coste medible (N18) |
| Versión | `SIM_VERSION` **40** (tras #351); goldens y neutrales de C1 regenerados. Sin tiradas nuevas (N17) |

**Calibración (#907, `SIM_VERSION` 40).** Tres bloques de semillas (0, 4.000 y 8.000; 4.000 partidas por pool cada uno), frente a `main` tras #351 (`SIM_VERSION` 39). Ninguna banda de C6 cambia de veredicto en ningún bloque. Lo que más se mueve es el P90 de K16 del pool real, que ya era fallo esperado (#1192).

| Banda (límite) | Bloque 0 (tests): #351 → rama | Bloque 4.000 | Bloque 8.000 |
| --- | --- | --- | --- |
| K16 P90, pool real (≤ 20.000) | 20.122 → 20.705 (fallo esperado, #1192) | 20.834 → 21.342 (fuera en ambas) | 20.186 → 20.580 (fuera en ambas) |
| K16 P90, empaquetado | 19.579 → 19.742 | 20.058 → 20.040 (fuera en ambas) | 20.110 → 20.156 (fuera en ambas) |
| K16 P90, campeones reales | 19.668 → 19.765 | 20.740 → 20.742 (fuera en ambas) | 19.977 → 19.922 |
| K16 ganadores por detrás en oro, pool real (≤ 5 %) | 4,5 → 4,8 | 4,2 → 4,6 | 4,4 → 4,6 |
| K19 inhibidor con más vivos, peor pool (≤ 77,7 %) | 77,0 → 77,2 | 77,3 → 77,1 | 75,9 → 76,1 |
| K21 cierre tras exterminio, peor pool (≤ 73,8 %) | 72,8 → 72,1 | 71,9 → 72,0 | 72,8 → 72,7 |
| K35 con alma, empaquetado (≤ 55,8 %) | 54,9 → 55,1 | 56,2 → 56,2 (fuera en ambas) | 55,8 → 56,3 (fuera en ambas) |
| K42 CS/min medio del top, control (≥ 8,10, pro 8,53 − 5 %) | 8,31 → 8,21 | 8,31 → 8,22 | 8,31 → 8,22 |

- **K42 baja unas 0,1 CS/min** en los pools con presión 60 (control, empaquetado y campeones reales): una línea ganada paga 102 y farmea eso. En el pool real (mediana 72) casi no cambia: 8,30 → 8,28 en el top.
- **K9 (#351):** engage contra poke pasa de −0,17 a +0,17 pp y split contra engage, de +0,5 a −0,17 pp (una partida neta de 600). Por decisión del usuario, las filas nulas se apartan del test hasta #1228 ([plan 08](08-simulacion-de-partida.md)).

## Registro: escaramuzas (#908)

09-12-2026. Issue 5 del troceado (N10, N11, N15–N18 y K33).

| Pieza | Qué se hizo |
| --- | --- |
| Ganks | `skirmishing` pesa **250 %** en la disputa de jungla, con la regla de los vivos. El jungla pesa 4.000 de 10.000, así que sus escaramuzas cuentan como su factor `jungler` (100 %) |
| Peleas pequeñas | Una pelea es pequeña si el lado con menos vivos tiene 3 o menos, o si es en un cuadrante de jungla antes del 20:00 (decisión 2, aprobada el 09-12). Entonces cuenta `skirmishing` con todo el peso de `teamfight`, el de la disputa y el de la fase (60 % en la media, 100 % en la tardía). Si no, `teamfight` como antes. Los fosos, las líneas y los asedios no cambian. Sin tiradas nuevas: la zona sale después del ganador y se lee antes en una copia del flujo, como el gank lee su línea |
| Desglose | Causa `skirmishing`: «las escaramuzas» / «skirmishing», etiqueta «Escaramuzas» / «Skirmishes». El tooltip del atributo nombra las dos reglas |
| K33 | Sondas pareadas en `calibration/skirmishing.ts` (600 pares): el jungla a 80 gana **+3,3 pp** de ganks; el **28,8 %** de las peleas es pequeño |
| Peleas pequeñas, cuántas | Solo con la regla de los vivos salían el 2,3 % (por vivos en el lado más corto: 5, 93 %; 4, 4,8 %; 3, 1,7 %; 2 o menos, 0,6 %), porque la simulación mete en cada pelea a todos los vivos. Por debajo del 10 %, la pregunta 2 se resolvió el 09-12: el usuario aprobó sumar las peleas en la jungla antes del 20:00 |
| Regresión | Frente a `main` tras #907 (`SIM_VERSION` 40), tres bloques de semillas (0, 4.000 y 8.000; 4.000 partidas por pool), con el test de calibración completo: **ninguna banda cambia de veredicto** en ningún bloque. Las filas casi nulas de K9 siguen apartadas como en #907 (#1228) |
| Por qué se mueve tan poco | Las escaramuzas reales son estimadas y parecidas entre equipos: en el pool real, semillas 4.000 a 4.299, solo 3 de 300 partidas cambian algún evento y ninguna cambia de ganador (medido con la regla de los vivos) |
| Rendimiento | 600 partidas reales: 3,1 s con el peso a 0 y 2,8 a 3,0 s con él (mejor de 5, portátil compartido); sin coste medible (N18) |
| Versión | `SIM_VERSION` **41** (tras #907); goldens y neutrales de C1 regenerados. Sin tiradas nuevas (N17) |
| Código | Los pesos del perfil pasan a `profile/weights.ts` para que `profile/index.ts` no pase de 300 líneas |

**Calibración (#908, `SIM_VERSION` 41).** Frente a `main` tras #907 (`SIM_VERSION` 40), mismos tres bloques. Pools: control / empaquetado / campeones reales / real.

| Banda (límite) | Bloque 0 (tests): #907 → rama | Bloque 4.000 | Bloque 8.000 |
| --- | --- | --- | --- |
| K16 P90 (≤ 20.000) | 19.491 / 19.742 / 19.765 / 20.705 → 19.435 / 19.742 / 19.708 / 20.550 (real: fallo esperado, #1192) | 20.240 / 20.040 / 20.742 / 21.342 → 20.287 / 20.040 / 20.742 / 21.315 (fuera en ambas) | 19.945 / 20.156 / 19.922 / 20.580 → 19.945 / 20.156 / 19.922 / 20.531 (empaquetado y real fuera en ambas) |
| K16 ganadores por detrás en oro, real (≤ 5 %) | 4,8 → 4,9 | 4,6 → 4,7 | 4,6 → 4,7 |
| K19 inhibidor con más vivos, peor pool (≤ 77,7 %) | 77,2 → 77,2 | 77,1 → 77,1 | 76,1 → 76,1 |
| K35 con alma, empaquetado (≤ 55,8 %) | 55,1 → 55,1 | 56,2 → 56,2 (fuera en ambas) | 56,3 → 56,3 (fuera en ambas) |
| K42 CS/min medio del top, control (≥ 8,10) | 8,21 → 8,21 | 8,22 → 8,22 | 8,22 → 8,22 |

- En el bloque 4.000, K6 «cuota de bajas del mid, P90» en control pasa de 6,56 a 6,99 pp (límite 6,5): ya estaba fuera con #907. El resto de los fallos de los bloques 4.000 y 8.000 (K18 en tres pools y K6 jungla P10 en real del 8.000) son los de #907, con los mismos valores.

