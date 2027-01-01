# Plan 07 — IA de draft explicable y personalidades

- **Estado:** hecho (21-11-2026; PR #156–#162 y #164). El golden IA contra IA es una Bo3 hard: el fixture de 40 campeones no alcanza para una Bo5 hard (60); la Bo5 se cubre sin fearless en las propiedades. Redactado por Claude con las decisiones del usuario (al final) y el [estudio de la IA de DraftSim](../../research/draftsim-ia-draft.md).
- **Fase:** 2 · Draft rápido completo ([plan general](../../plans/00-plan-general.md)).
- **Objetivo:** que cada equipo de la IA haga picks y bans creíbles, distintos según su personalidad y su coach, y que cada decisión se pueda explicar con puntos. Es determinista: la misma semilla da el mismo draft.

## Contexto

- **Plan 06:** reglas, disponibilidad y series. La IA solo elige entre lo que `availability` deja libre.
- **Plan 05:** puntuación en enteros o punto fijo (escala 10.000) y RNG por ámbito. Sin `Math` ni `exp`: la elección al azar usa una tabla de pesos enteros.
- **Plan 10:** trae el dataset ficticio. Este plan fija **qué datos lee la IA** (`AiContent`); los tests usan un fixture pequeño.
- **Scouting (plan 19):** hasta entonces, la IA ve los pools rivales según su dificultad. Después solo verá lo que su equipo sepa.

## Lista de tests

### Componentes de un pick

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | **Meta:** a igual resto, un tier más alto puntúa más en su posición | Campeón sin la posición: no puntúa meta |
| A2 | **Comfort:** main > secundario > desconocido > pick débil del jugador de esa posición | Dos plantillas valoran distinto el mismo campeón |
| A3 | **Sinergia:** un combo con un pick propio suma; romper un combo rival suma en bans | Combo con un campeón ya baneado: no suma |
| A4 | **Composición:** cubrir un hueco (tanque, engage, carry, peel) y equilibrar AD/AP suma | Tercer campeón AP: resta |
| A5 | **Matchup:** un counter a un pick rival de la misma posición suma | Counter a otra posición: no suma (fallo de DraftSim) |
| A6 | **Flex:** mantener posiciones abiertas suma solo si la plantilla las cubre | Flex que deja un rol imposible: no suma |
| A7 | **Identidad:** desde dos picks, reforzar el plan del equipo suma | |

### Bans y serie

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| B1 | **Objetivo:** banear el comfort de un rival fuerte suma según su nivel | En fácil no conoce los pools rivales |
| B2 | **Amenaza:** banear lo que castiga la composición propia suma, más en la fase 2 | |
| B3 | **Reserva fearless:** guardar un campeón S para otro game resta al usarlo pronto | Desaparece si el game puede cerrar o eliminar la serie |
| B4 | **Orden de draft** (#364): first pick asegura campeones S o S+ y flex en la primera fase; last pick guarda una línea con el rival aún oculto y la counterea en su último pick | Sin línea oculta que guardar, o con una sola línea libre: sin coste |
| B5 | **Lado del mapa** (#364): con su lado, la IA prefiere los campeones del plan de objetivos que ese lado favorece; la elección de lado (`decideSide`) busca el lado de su propio plan | Coach con el otro plan: sin puntos en el draft. Sin plan propio: en la elección de lado solo cuenta la ventaja del azul |

### Elección y dificultad

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | Siempre elige un campeón legal | Propiedad: miles de drafts IA contra IA sin rechazos |
| C2 | Elige entre los N mejores con pesos enteros por temperatura | En difícil, casi siempre el primero; en fácil, más variedad |
| C3 | La misma semilla da la misma decisión | Golden de una Bo5 IA contra IA |
| C4 | La dificultad sale del coach: rating < 2,5 fácil, < 4 normal, resto difícil | Sin coach: la dificultad de la partida |
| C5 | **Mirar adelante (normal y difícil):** penaliza un pick si la réplica rival probable lo castiga, con el orden real | Turno doble del rival (fallo de DraftSim) |
| C6 | **Lectura del rival:** en normal y difícil usa los pools rivales para banear y anticipar | |

### Personalidades

| # | Comportamiento |
| --- | --- |
| D1 | Cada personalidad cambia la elección en el escenario que la define (p. ej. comfort elige el main frente a un pick meta) |
| D2 | `balanced` aplica todos los pesos ×1 |

### Explicación

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | Cada decisión emite `ai.decided` con los puntos por componente, que suman el total | Componentes a 0 no aparecen |
| E2 | Trae 3 alternativas con su total y su probabilidad de salir | Con un solo candidato, sin alternativas |
| E3 | La réplica prevista aparece por separado, no mezclada con el azar (fallo de DraftSim) | |

## Diseño

### Cómo decide

1. **Candidatos:** los campeones libres para el equipo (plan 06).
2. **Componentes:** cada uno da puntos enteros (punto fijo) y una etiqueta para explicarlo.
3. **Personalidad:** multiplica cada componente por su peso.
4. **Mirar adelante** (normal y difícil): ajusta los 5 mejores con la réplica rival probable.
5. **Cruce de composiciones** (normal y difícil, #352): ajusta las opciones entre las que elige con lo que cada una cambia en el cruce ([plan 08](../../plans/08-simulacion-de-partida.md#la-ia-lee-los-cruces-352)).
6. **Elección:** pesos enteros entre los N mejores, sacados de una tabla fija según la distancia al primero y la temperatura. Sorteo con el ámbito de RNG `ai`.
7. **Hecho:** `ai.decided` antes del `draft.banned` o `draft.picked`.

### Dificultad

| Dificultad | N picks / bans | Temperatura | Mira adelante | Lee pools rivales | Lee cruces | Comodín | [Pesa lo que gana](#lo-que-gana-la-partida-2256) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Fácil | 5 / 5 | alta | no | no | no | sí | no |
| Normal | 3 / 3 | media | 1 réplica | sí | sí | sí | no |
| Difícil | 2 / 2 | baja | 1 réplica y la respuesta propia | sí | sí | no | sí, en los picks |

El **comodín** amplía el grupo a 7 con poca probabilidad: da sorpresas sin romper la lógica.

### Personalidades

| Personalidad | Idea | Pesos |
| --- | --- | --- |
| Equilibrada | Sin sesgo | Todo ×1 |
| Meta | Lo más fuerte del parche | ↑ meta, ↓ comfort; menos azar |
| Comfort | Lo que dominan sus jugadores | ↑↑ comfort, ↑ ban objetivo |
| Counterpick | Responder al rival; guarda picks para el final | ↑ matchup, ↑ mirar adelante, ↑ bans |
| Pocket picks | Sorprender con lo que domina un jugador y poco visto | ↑ comfort fuera de meta; más azar y comodín |
| Arquitecto | Composición y combos | ↑ sinergia, ↑ identidad |
| Presión temprana | Prioridad de líneas y primeros objetivos | ↑ fase temprana, ↑ prioridad |
| Escalado | Aguantar hasta los picos del carry | ↑ fase tardía, ↑ peel, ↑ ban de amenaza contra dive |
| Flex | Esconder las posiciones hasta el final | ↑ flex respaldado por la plantilla |
| Ban a la estrella | Quitar sus picks al mejor jugador rival | ↑ ban objetivo por nivel del jugador |
| Agotador de pools | En fearless, dejar al rival sin alternativas | ↑ negación de comfort por escasez, ↑ anticipación |
| Laterales | 1-3-1 y presión en una línea | ↑ identidad de splitpush, ↑ ban de amenaza contra engage |

La personalidad del **coach** manda sobre la del equipo, como en DraftSim. Los pesos exactos se calibran con tests D1 y se guardan como datos.

### Comandos, hechos y contenido

| Pieza | Forma |
| --- | --- |
| `series.start` | Añade por equipo `ai?: { personality, coachRating? }`; sin `ai`, el equipo lo juega una persona |
| `draft.ai` `{}` | La IA del equipo al que le toca hace su acción (ban, pick, roles o lado) |
| `ai.decided` | `{ game, step, team, action, champion, total, components: [{ key, points }], alternatives: [{ champion, total, chance }], reply? }` |
| `AiContent` | Campeones (posiciones y tier por posición, daño, arquetipos, fase de poder), matchups y sinergias con intensidad, identidades, y jugadores (posición, nivel, mains, secundarios y picks débiles) |
| Ámbito RNG | `ai` = 3, con ids (game, paso) |

Cada decisión cambia los goldens de draft: el primer PR que la usa sube `SIM_VERSION`.

### Dónde vive cada cosa

| Pieza | Ubicación |
| --- | --- |
| Componentes | `packages/core/ai/components/` (un fichero por grupo) |
| Personalidades y dificultad | `packages/core/ai/profiles.ts` (datos) |
| Elección y explicación | `packages/core/ai/choose.ts` |
| Fixture de contenido | `packages/core/ai/fixtures/` |

## Troceado en issues (Tarea de plan · milestone «Fase 2 — Draft rápido completo»)

| Orden | Issue | Labels | Test que lo cierra |
| --- | --- | --- | --- |
| 1 | Contratos: IA en `series.start`, `draft.ai`, `ai.decided` y `AiContent` | `type:task`, `area:core` | Tests de esquema |
| 2 | Fixture de contenido para la IA (unos 40 campeones y 2 plantillas) | `type:task`, `area:draft` | Valida contra `AiContent` |
| 3 | Componentes de pick | `type:task`, `area:draft` | A1–A7 |
| 4 | Componentes de ban y de serie | `type:task`, `area:draft` | B1–B4 |
| 5 | Elección, dificultad, coach y explicación | `type:task`, `area:draft` | C1–C4, C6, E1, E2 |
| 6 | Mirar adelante con el orden real | `type:task`, `area:draft` | C5, E3 |
| 7 | Personalidades | `type:task`, `area:draft` | D1, D2 |
| 8 | `draft.ai` en el dispatcher y golden IA contra IA | `type:test`, `area:draft` | C1, C3 |

2 depende de 1; 3 y 4 pueden ir en paralelo tras 2; 5 tras 3 y 4; 6 y 7 tras 5; 8 cierra el plan.

## Riesgos

- **Calibración:** que las personalidades se noten sin resultar absurdas. Los tests D1 fijan un escenario por personalidad; los pesos son datos y se pueden retocar sin tocar código.
- **Coste:** mirar adelante multiplica las evaluaciones. Se limita a los 5 mejores candidatos y a una réplica.
- **Contenido:** la IA vale lo que valgan sus datos. El plan 10 debe cubrir la lista de `AiContent`.

## Decisiones del usuario (21-11-2026)

1. La dificultad combina los cuatro mecanismos: margen de error, lectura del rival, mirar adelante y fuerza del coach.
2. Las **12 personalidades** de la tabla entran en la Fase 2.
3. Explicación: los 3 motivos principales al pasar el ratón; el desglose completo en el resumen del draft.
4. Reparto: Claude hace los issues 1, 5 y 8; Codex (gpt-6.2-astra, high) los 2, 3, 4, 6 y 7.

## Calibración con drafts pro (#468)

Los pesos se ajustan con datos, no a mano. Los drafts salen del snapshot de Leaguepedia (CC BY-SA) de `packages/core/content/real`; la app no consulta Leaguepedia.

- **Banco:** 47.000 turnos de unas 2.400 partidas de las seis ligas con picks, vetos, orden y lado. La regla fearless se infiere por torneo: sin picks repetidos en ninguna serie, es hard.
- **Métrica:** en cada turno se puntúan todos los campeones libres con los componentes de la IA, se pesan con la personalidad del coach real y se mira el puesto del pick o veto real (top 1 y top 3, sin lookahead). Informe por fase, liga y personalidad.
- **Búsqueda:** descenso por coordenadas con semilla sobre una muestra del entrenamiento, en punto fijo. Meta queda en ×1; el resto de la base va de ×0,25 a ×1,2. Los pesos propios de cada personalidad solo se tocan entre ×0,7 y ×1,4 y se conservan si no empeoran su validación.
- **Se aplica solo si mejora el top 3 de validación.** `pnpm calibrate` reproduce el informe (`CALIBRATION_OUT` elige el fichero).
- **Variedad:** cada personalidad sigue eligiendo distinto en los casos de referencia (`profiles.test.ts`); `shipped.test.ts` fija que los pesos actuales mejoran los anteriores en drafts fuera de la búsqueda.


## Plan por orden de draft (#364, parte 1)

El orden de draft (no el lado del mapa, desde #305) cambia lo que busca cada pick. Dos componentes propios en `ai.decided`, que sustituyen a `side`. Sus pesos de base salen de `pnpm calibrate` (`firstPick` ×1,2, `lastPick` ×0,6):

| Componente | Cuándo | Puntos |
| --- | --- | --- |
| `firstPick` | Picks del equipo con first pick en la primera fase | Flex respaldado por la plantilla (como antes) más el tier por encima de A en su línea: S suma 1 punto, S+ suma 2 |
| `lastPick` | Último pick del equipo con last pick | El counter de su línea, solo si gana el enfrentamiento (como antes) |
| `lastPick` | Picks anteriores del equipo con last pick | −2 puntos si llena la última línea libre cuyo rival aún puede ocultarse, cuando otra línea la habría guardado |

Una línea está oculta si el rival puede repartir sus picks sin usarla. El coste entra en la elección de línea de los campeones flex. Con el cambio se aplicó la búsqueda de `pnpm calibrate` a `matchup`, `fearlessReserve`, `lastPick` y la personalidad meta. Su propuesta para laterales (identidad ×1,19) no se aplica porque rompe D1. Validación: top 1 igual (7,00 %) y top 3 de 17,52 % a 17,99 %. La parte del **lado del mapa** está [más abajo](#plan-por-lado-del-mapa-364-parte-2).

## Plan por lado del mapa (#364, parte 2)

Desde #363 cada lado favorece unos fosos: según el pro de 2026 (K43), el azul las larvas y el heraldo y el rojo el dragón; el barón es neutral. El issue pedía lo contrario (azul, dragones; rojo, heraldo, larvas y barón); **el usuario confirmó el 10-12 que se sigue el dato pro**. El plan de objetivos de un lado es la prioridad de estrategia que cubre sus fosos (`dragon` o `baron`, como `strategy.objectives`); sale de la tabla de #363 (`PIT_SIDE`), no se repite.

| Pieza | Qué hace |
| --- | --- |
| Plan propio | La prioridad de objetivos del coach; si es `balanced`, la de su personalidad: inicio fuerte, dragón; escalado y laterales, barón. El resto no tiene |
| `sideObjectives` en picks (`ai.decided`) | Encaje del campeón con el plan de su lado, un punto por rasgo: dragón, fase `early` y engage o dive; barón, fase `mid`, poke y splitpush (los rasgos que lee el plan sugerido). Si el plan propio es el otro, 0 |
| `planSide` en la elección (`ai.sideDecided`) | El lado cuyo plan es el propio suma 1,6 puntos, además de la ventaja del azul. Sin plan propio, nada. Clave propia: el peso de `sideObjectives` sale de los drafts pro, que no dicen nada de la elección de lado |

- La réplica prevista usa al rival en el otro lado y sin plan propio, porque la IA no conoce su coach.
- La partida no cambia: la estrategia de cada equipo en el mapa sigue siendo la de su coach, así que el sesgo de los fosos de #363 no se cuenta dos veces.
- Calibración (`pnpm calibrate`, validación, 13.398 turnos): se aplicó la búsqueda a la base (`sideObjectives` ×0,275, `firstPick` ×0,81, `lastPick` ×0,3, `matchup`, `composition`, `identity`, `flex` y `fearlessReserve` con pasos cortos) y a la personalidad comfort (meta ×0,675). Su propuesta para arquitecto no se aplica porque rompe D1.

| Pesos | Top 1 | Top 3 | Top 3 en picks2 |
| --- | --- | --- | --- |
| `main` | 7,00 % | 18,16 % | 20,11 % |
| Con el plan de lado y los pesos de `main` | 7,15 % | 18,30 % | 21,04 % |
| **Con los pesos recalibrados** | **7,17 %** | **18,45 %** | **21,08 %** |

Revalidado el 10-12 sobre #363 (`SIM_VERSION` 47): los pesos dan lo mismo en validación (7,17 / 18,45 / 21,08 %). Una búsqueda nueva no mejora el top 1 (7,10 %), así que no se cambian.

**Pesos recalibrados, aprobados por el usuario el 10-12** (búsqueda habitual de `pnpm calibrate`). Cambian frente a `main`:

| Peso | `main` | #364 |
| --- | ---: | ---: |
| `firstPick` | 12.000 | 8.100 |
| `lastPick` | 6.000 | 3.000 |
| `flex` | 5.000 | 4.875 |
| `matchup` | 3.250 | 2.895 |
| `fearlessReserve` | 2.750 | 2.500 |
| `composition` | 2.500 | 2.750 |
| `identity` | 2.500 | 2.632 |
| `sideObjectives` (nuevo) | — | 2.750 |
| `meta` de la personalidad comfort | 7.500 | 6.750 |

## Lo que gana la partida (#2256)

Los pesos de #468 dicen qué elegirían los pros, no qué gana en la simulación. Por eso un coach fuerte ganaba lo mismo que uno medio, y el primer consejo de «Pedir ayuda» no aportaba nada ([estudio](../../audits/2026-12-30-peso-de-las-decisiones.md)).

**Diagnóstico.** 9.600 drafts entre equipos iguales, a 4 partidas cada uno. El ajuste usa dos tercios y se comprueba en el resto (pendiente 1,00). Cuánto vale cada componente frente al meta:

| Componente | Lo que gana | Peso de base | Peso de un coach difícil en sus picks |
| --- | ---: | ---: | ---: |
| `meta` | 1 | 1 | 1 |
| `matchup` | 0,63 | 0,29 | 0,70 |
| `synergy` | 0,36 | 0,25 | 0,42 |
| `comfort` | 0,37 | 1,20 | 1,40, con un main a 3 puntos en vez de 4 |

- **Los tres niveles pesaban lo mismo.** Difícil y normal solo se distinguían por el azar al elegir, por entre cuántos eligen y por cuánto miran adelante.
- **La maestría real separa poco los pools:** la mediana de un main es 71 y la de un secundario, 65. Por eso un main cuenta 3 y no 4.
- **`comfort` se queda por encima de lo que gana.** Con menos peso, los coaches sacan aún más campeones de fuera del pool.
- **Sin efecto medible:** daño, coherencia, primera línea, control y protección. La identidad tampoco se distingue de cero.

**Qué cambia.** Solo los picks de un coach difícil (`readsWins`, `WINNING_PICKS`). Los vetos, los niveles fácil y normal y lo que nombra cada personalidad siguen igual. El desglose usa los mismos pesos con los que se elige.

**Resultado**, en puntos de victoria sobre 50 entre equipos iguales. Antes se midió con `SIM_VERSION` 91 y ahora con la 92:

| Medida | Partidas | Antes | Ahora |
| --- | ---: | ---: | ---: |
| Difícil contra normal, muestra del test | 10.000 | +1,0 | **+3,6** |
| Difícil contra normal, semillas nuevas (500000 en adelante) | 30.000 | — | **+4,0 ± 0,3** |
| Difícil contra normal, semillas del informe (600000 en adelante) | 40.020 | — | **+3,2 ± 0,25** |
| Primer consejo, semillas del informe | 40.020 | — | **+3,1 ± 0,25** |
| Primer consejo de un buen assistant, muestra del test | 10.000 | +0,5 | **+2,9** |

El error típico es de unos 0,5 puntos con 10.000 partidas. Las semillas desde 500000 las jugó la revisión independiente. Ninguna de las nuevas se usó para elegir los pesos. Juntando las dos muestras nuevas, un coach difícil gana unos 3,5 puntos.

**Coste en variedad**, con todos los coaches del mismo nivel (300 series, 908 partidas por nivel; 2.298 de los pros):

| Medida | Pros | Normal | Difícil, antes | Difícil, ahora |
| --- | ---: | ---: | ---: | ---: |
| Campeones elegidos | 155 | 138 | 130 | 131 |
| Correlación de presencia con los pros | — | 0,84 | 0,84 | 0,80 |
| Picks de main / secundario / fuera del pool (%) | 15 / 45 / 39 | 13 / 52 / 35 | 11 / 54 / 35 | 8 / 46 / 46 |

Ningún campeón con más del 20 % de presencia en los pros baja del 3 %. Hoy todos los coaches del contenido real tienen nivel 25 (normal), así que las partidas entre clubes de la IA no cambian hasta #1442, que usa la nota de Draft del head coach.

**Cómo se eligieron los valores.** Un modelo ajustado a los 9.600 drafts filtró unos 40 ajustes sin jugarlos. Los seis mejores, contando el elegido, se jugaron: 20.000 partidas cada uno y una muestra de presencia.

- El que más gana (`synergy` 0,5, `matchup` 0,8, `comfort` 1,2) saca unos 0,46 puntos más, dentro del error, y baja la correlación de presencia a 0,78.
- El que menos mueve los picks (`composition` 0 y un main a 2,5) deja la correlación en 0,81 y un 45 % fuera del pool, casi como el elegido, y gana unos 0,3 puntos menos, también dentro del error.
- El elegido queda entre los dos y no toca `composition`.

**La réplica del rival se lee con los ojos del coach**, también en los mains: no sabe cómo valora el otro sus picks. Leerla como un coach normal cambia 59 de 9.497 réplicas previstas (500 drafts).

**Fuera del pool.** La primera opción de un coach difícil equilibrado es un campeón que el jugador no juega el 29 % de las veces (antes, el 12 %). El usuario lo aceptó (01-01-2027) con un aviso: «No lo juega», en «En contra». No es un componente: sale cuando un pick no trae `comfort`, así que no cambia elecciones, totales ni hechos.

Las dos ganancias se vigilan en el [informe de calibración](../../../scripts/README.md#calibración-de-la-simulación) con 40.020 partidas cada una (error de 0,25 puntos), no en cada PR: con 10.000, el límite de 3 puntos podía fallar por azar. Con sus semillas queda a 0,2 puntos de ese límite, menos de un error típico. **La calibración de la partida no ve nada de esto:** sortea los campeones por posición y ningún coach elige en ella. Con los campeones que eligen dos coaches difíciles, sus 105 filas del pool real cumplen en dos bloques de 4.000 partidas: gana el azul el 51,0 y el 50,1 %, y la mediana es de 32 minutos y 27 bajas, como en normal. La presencia, la variedad y los pools de un coach difícil no tienen banda.

## Detalle movido del registro de decisiones

Detalle de implementación y cifras que estaban en el [registro de decisiones](../../decisions/README.md) hasta el 28-11-2026 (#658). La decisión vigente sigue en el registro; aquí queda el detalle.

### Registro: Pesos de la IA de draft calibrados con drafts pro (#468)

2026-11-25. **Pesos de la IA de draft calibrados con drafts pro** (#468): el snapshot ya trae picks, vetos, orden y lado de cada partida; `pnpm calibrate` los reproduce turno a turno (sin lookahead) y mide top 1 y top 3 por fase y liga. Búsqueda determinista con semilla, partición entrenamiento/validación por hash de la serie (70/30). Una base común (`BASE_WEIGHTS`, con meta fijo en ×1 y como máximo ×1,2 en componentes que las personalidades no nombran) que cada personalidad sobrescribe en las claves que nombra. Top 3 en validación: 6,94 % a 17,65 %. `SIM_VERSION` 10

Fuente: [plan 07](07-ia-de-draft.md#calibración-con-drafts-pro-468), [#468](https://github.com/nbfrodri/riftlegends/issues/468).
