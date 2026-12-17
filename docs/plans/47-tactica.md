# Plan 47: táctica, plan de partida en vivo y adaptación

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §7](#7-decisiones-del-usuario-16-12-2026); troceado en [§4](#4-troceado). Issue [#1048](https://github.com/nbfrodri/riftlegends/issues/1048), con sus partes [#1307](https://github.com/nbfrodri/riftlegends/issues/1307), [#1308](https://github.com/nbfrodri/riftlegends/issues/1308) y [#1309](https://github.com/nbfrodri/riftlegends/issues/1309).
- **Fase:** 7.
- **Depende de:** Plan de partida ([plan 09](../archive/plans/09-draft-rapido-en-la-app.md#plan-de-partida-q7): ritmo, objetivos y riesgo), staff ([plan 29](29-staff.md): head coach y analista), simulación ([plan 08](08-simulacion-de-partida.md), [plan 45](45-variedad-de-eventos.md)), scouting ([plan 19](19-scouting.md): plan del rival) y entrenamiento ([plan 20](20-entrenamiento-y-scrims.md)).
- **Ya decidido y no se reabre:** el único equipo humano consulta y cambia su plan de partida antes de cada game ([draft.md](../decisions/draft.md), 21-11); el equipo se adapta solo a mitad de mapa según los atributos de sus jugadores (09-12, #1309) **y además** el usuario puede pausar y cambiar el plan (11-12, #1048); el head coach mejora el plan de partida con Plan de partida, Pausas tácticas, Fases tardías y Macro, y las partidas decisivas con Experiencia y Temple ([plan 29 §4](29-staff.md#4-qué-sistema-lee-cada-atributo)); el plan se ve actuar durante el mapa y el analista deduce el del rival (09-12, #1308); las razones del plan salen del desglose del núcleo (09-12, #1307).

## 1. Objetivo y alcance

El plan de partida deja de ser una elección fija antes del game. El **head coach** lo sugiere con su calidad, los jugadores lo **ejecutan** mejor o peor, el usuario lo puede **cambiar en pausas** y el equipo **se adapta solo** según sus atributos. Hay **tres palancas nuevas** y todo se ve en el desglose.

| Entra | Queda fuera |
| --- | --- |
| Sugerencia del head coach con su calidad y más razones (#1307) | Objetos y runas como decisión (descartado en el [plan general](00-plan-general.md#fase-9--presentación-avanzada)) |
| Ejecución del plan según shotcalling, comunicación y coach | Probabilidad de victoria en vivo (plan 37, Fase 9) |
| Palancas nuevas: foco del jungla, invadir o defender, split o agruparse | Hechizos por enfrentamiento ([plan 48](48-hechizos-por-enfrentamiento.md)) |
| Pausas tácticas del usuario y del coach | |
| Adaptación del equipo a mitad de mapa (#1309) y cómo convive con las pausas | |
| El plan visible en la partida y el plan del rival según el analista (#1308) | |
| Partidas decisivas: Experiencia y Temple del head coach | |

## Cómo se le explica al jugador

Antes de cada game, tu **head coach** te sugiere un plan (ritmo, objetivos, riesgo y, ahora, dónde juega tu jungla, si invadís y si hacéis split o vais juntos) y te dice por qué; un coach mejor acierta más. Tus jugadores lo **ejecutan** mejor o peor según su shotcalling y su comunicación: lo ves como «Plan ejecutado: bien». Durante el mapa ves tu plan actuar en el registro («Plan: Barón») y lo que tu analista cree que hace el rival. En las **pausas tácticas**, en los minutos 15 y 25, puedes cambiar el plan, y lo que cambias se cumple; si no pausas, tu equipo también se adapta solo, mejor cuanto mejores sean su macro y su comunicación. En una final o un quinto game, un coach con experiencia y temple ayuda a que el equipo no se hunda.

| Dónde | Qué ve |
| --- | --- |
| Plan de partida (tras los roles) | Las seis palancas con la sugerencia del coach, su confianza y las razones ordenadas por peso |
| Partida en curso | Recuadro del plan con su ejecución y una frase de cómo va; plan del rival según el analista; etiquetas «Plan: …» en los eventos |
| Pausa táctica | La partida se detiene; estado del mapa, plan actual y las palancas que se pueden cambiar; «Seguir» |
| Registro | «Tu equipo cambió a Seguro: van por delante y el rival escala» con el motivo |
| Resultado | Cuántas veces se cambió el plan y quién (tú o el equipo) |
| Guía | Se amplía [Cómo se decide una partida](../guia/partida.md) con la táctica, al implementar |

## 2. Lista de tests

### Sugerencia y razones (`packages/core/draft/match-plan.ts`, #1307)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | Cada razón aparece solo si se da su condición y con su sentido: composición propia y rival, lado del mapa, jungla, línea de bot, forma, maestría, química, estilo del rival (si el analista lo conoce) y diferencia de nivel en el riesgo | Draft simétrico: sin razones de composición |
| A2 | **La calidad del coach nunca empeora la sugerencia** (fast-check): con más Plan de partida, la probabilidad de sugerir la mejor opción por las reglas no baja; un coach peor sugiere a veces una opción peor y su confianza baja se ve ([P4](#7-decisiones-del-usuario-16-12-2026)) | Calidad 0 y 100 |
| A3 | La sugerencia sale de un flujo propio por (serie, game); misma entrada, misma sugerencia | Coach que cambia entre games |
| A4 | Con el draft delegado, el coach elige el plan con la misma regla | Draft rápido sin coach: la mejor opción por las reglas |

### Ejecución y palancas (`packages/core/match`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | **Ejecución** de 60 a 100 % según shotcalling del líder, comunicación media y Plan de partida del coach; **monótona** en cada uno (fast-check) | Todo a 0: 60 %, nunca 0 |
| E2 | El efecto de cada palanca se multiplica por la ejecución | Palanca neutra: sin efecto |
| E3 | **Una palanca nunca empeora lo que favorece** a igual resto (fast-check): el foco del jungla en una línea no baja la presión de esa línea; invadir no baja los campamentos robados; split no baja la presión lateral | Jungla muerto: sin ganks |
| E4 | Cada palanca tiene su coste: las otras líneas más solas; invadir arriesga emboscadas; split arriesga perder peleas en 4 contra 5 | Ventaja de oro grande |
| E5 | Cada evento que decidió una palanca lleva su causa con el nombre de la palanca (#1308) | Evento con dos palancas a la vez |
| E6 | Bandas K1–K5 sin ensanchar con las palancas en neutro; bandas nuevas por palanca contra el pro donde haya dato | Palancas al extremo en los dos lados |

### Pausas y adaptación (#1309)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | El mapa se detiene en los minutos 15 y 25 ([P1](#7-decisiones-del-usuario-16-12-2026)); el comando `match.replan` cambia el plan con `expectedPosition` y la partida sigue | Pausa con el nexo cayendo: se omite |
| P2 | **Determinista:** misma semilla y mismos cambios, mismos hechos; sin cambios, los mismos hechos que sin pausas | Cerrar la app en la pausa y reabrir |
| P3 | El cambio se aplica con la ejecución de E1: un equipo con mal shotcalling tarda más en cumplir el nuevo plan | Cambio en el último minuto |
| P4 | **Adaptación:** en cada punto de control, el equipo cambia su plan si el estado lo pide (ventana perdida, rival escalando, objetivo clave); **mejor macro y comunicación del líder, antes y con más acierto** (fast-check) | Estado sin motivo: no cambia |
| P5 | Convivencia ([P2](#7-decisiones-del-usuario-16-12-2026)): el cambio del usuario manda en las palancas que tocó; el registro dice quién cambió cada una | Usuario y equipo cambian la misma palanca en el mismo minuto |
| P6 | Simulación instantánea o draft delegado: las pausas las hace el head coach con sus Pausas tácticas; la IA, igual | «Al llegar tu serie: simular» |
| P7 | Partidas decisivas (final o último game): Experiencia y Temple del head coach reducen la presión de la fase (#760); nunca la suben | Sin head coach: como hoy |

### Plan visible (#1308) y analista

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| V1 | El recuadro muestra el plan, la ejecución en palabras y una frase de estado elegida por reglas | Plan cambiado dos veces |
| V2 | El plan del rival lo deduce el analista de los eventos vistos; **mejor analista, más acierto** (fast-check); sin analista, «Sin datos» | Rival que cambia de plan |
| V3 | Textos en ES y EN; la pausa cabe a 1280×720; capturas y E2E de pausar, cambiar y ver el cambio en el registro | Pausa con la ventana mínima |

## 3. Diseño

### Palancas

| Palanca | Valores | Efecto | Coste |
| --- | --- | --- | --- |
| Ritmo, objetivos y riesgo | Las de hoy | Las de hoy | Las de hoy |
| Foco del jungla | Top, mid, bot o ninguno | Más ganks y presión en esa línea | Las otras, más solas y con menos ayuda |
| Jungla | Invadir, normal o defender | Más campamentos robados y visión | Emboscadas; defender cede iniciativa |
| Formación tardía | Split, normal o agrupados | Más presión lateral y torres | Peleas en inferioridad; agrupados cede las líneas |

- Cada palanca entra como un término más en las disputas que ya existen (ganks, invasiones de #356, asedios), con su causa. Sin palancas nuevas, la partida no cambia.

### Ejecución

```
ejecución = 60 % + 40 % × media(shotcalling del líder, comunicación media, Plan de partida del coach) / 100
```

### Pausas y adaptación

- El bucle ya juega minuto a minuto (`playMinute` en `match/loop.ts`). La pausa corta el mapa en tramos: el plan es una entrada de cada tramo y el cambio, un hecho `match.replanned`.
- **Adaptación:** puntos de control cada 5 minutos desde el 10; una regla por motivo y una tirada del flujo del mapa con la calidad del líder.
- **Convivencia** (P2): lo que el usuario cambió en una pausa queda fijo hasta la siguiente pausa; la adaptación solo toca las demás palancas.

### `SIM_VERSION`

Todo lo que cambia la partida (E1–E6, P1–P7) va por la cadena `sim:` tras cerrar la Fase 3.5, un paso por palanca, con su calibración. #1307 y la parte de interfaz de #1308 no suben la versión.

## 4. Troceado

Issues del milestone de la Fase 7, en el tablero. Los `sim:` esperan al cierre de la 3.5 y van por la cadena, en este orden.

| # | Issue | Tests | `sim:` |
| --- | --- | --- | --- |
| 1 | [#1307](https://github.com/nbfrodri/riftlegends/issues/1307) `draft`: more reasons behind each game plan suggestion | A1 | No |
| 2 | [#1659](https://github.com/nbfrodri/riftlegends/issues/1659) `draft`: the head coach suggests the game plan with his quality | A2–A4 | Sí (cambia el plan de la IA) |
| 3 | [#1660](https://github.com/nbfrodri/riftlegends/issues/1660) `sim`: game plan execution from shotcalling, communication and the coach | E1, E2 | Sí |
| 4 | [#1661](https://github.com/nbfrodri/riftlegends/issues/1661) `sim`: jungle focus lever | E3–E6 | Sí |
| 5 | [#1662](https://github.com/nbfrodri/riftlegends/issues/1662) `sim`: invade or defend the jungle lever | E3–E6 | Sí |
| 6 | [#1663](https://github.com/nbfrodri/riftlegends/issues/1663) `sim`: split push or group lever | E3–E6 | Sí |
| 7 | [#1308](https://github.com/nbfrodri/riftlegends/issues/1308) `ui`: show the game plan acting during the map | E5, V1, V2 | La parte del núcleo |
| 8 | [#1664](https://github.com/nbfrodri/riftlegends/issues/1664) `sim`: tactical pauses at minutes 15 and 25 | P1–P3, P6 | Sí |
| 9 | [#1309](https://github.com/nbfrodri/riftlegends/issues/1309) `sim`: teams adapt their game plan mid-map from their players' attributes | P4, P5 | Sí |
| 10 | [#1665](https://github.com/nbfrodri/riftlegends/issues/1665) `sim`: the head coach's experience and composure in decisive games | P7 | Sí |
| 11 | [#1666](https://github.com/nbfrodri/riftlegends/issues/1666) `ui`: tactical pause screen and the new levers in the game plan | V3 | No |

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Pausas que rompen el determinismo | El cambio es un hecho con `expectedPosition` y P2 compara con y sin pausas |
| Palancas sin dato pro para calibrar | Bandas por palanca solo donde hay dato; el resto, propiedad E3 y K1–K5 sin ensanchar |
| Demasiadas palancas para el usuario | La sugerencia del coach viene marcada; «Confirmar» la acepta entera |
| Muchos pasos `sim:` | Un paso por palanca, en la cola de la cadena tras la 3.5 |

## 6. Qué cambia en otros planes

- [Plan 09](../archive/plans/09-draft-rapido-en-la-app.md#plan-de-partida-q7): la pantalla Plan de partida gana palancas, confianza y razones.
- [Plan 29](29-staff.md): el head coach pasa a mover el plan de partida y las partidas decisivas.
- [Química con el staff y el manager](21-quimica-con-staff-y-manager.md) (J3, #1774): la confianza media de los titulares en el head coach suma o resta hasta 5 puntos a la ejecución de E1, con su línea en el desglose.
- [Plan 08](08-simulacion-de-partida.md): términos y causas de las palancas, pausas y adaptación.

## 7. Decisiones del usuario (16-12-2026)

Todas las recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| P1 | ¿Cuándo hay pausa táctica? | **En los minutos 15 y 25** |
| P2 | Si el usuario y el equipo cambian el plan, ¿quién manda? | **El usuario en lo que tocó**; el equipo se adapta en el resto |
| P3 | ¿Qué palancas nuevas entran? | **Las tres**: foco del jungla, invadir o defender, split o agruparse; un paso `sim:` por palanca |
| P4 | ¿Cómo se equivoca un coach malo? | **A veces sugiere una opción peor**, con su baja confianza visible |
