# Plan 37: probabilidad de victoria

- **Estado:** propuesto (16-12-2026), pendiente de las [preguntas de §7](#7-preguntas-para-el-usuario).
- **Fase:** 7 (antes de la serie y tras el draft); la gráfica en directo, en la Fase 9.
- **Depende de:** simulación ([plan 08](08-simulacion-de-partida.md)), IA de draft ([plan 07](../archive/plans/07-ia-de-draft.md)), RNG ([plan 05](05-rng-determinismo.md)), staff ([plan 29](29-staff.md): el analista) y la previa de la serie ([plan 14](14-carrera.md)).
- **Ya decidido y no se reabre:** estimación Monte Carlo con semillas distintas de la real, para no adelantar el resultado; antes de la serie, un **rango del analista**, más estrecho cuanto mejor es, y sin analista solo «favorito» o «igualado»; **nunca una cifra exacta**; tras el draft, cuánto lo movió el draft; en la Fase 9, gráfica en directo y en el resultado (03-12, [simulacion.md](../decisions/simulacion.md)).

## 1. Objetivo y alcance

Antes de la serie, el analista dice **entre qué valores** está tu probabilidad de ganarla. Tras el draft de cada game, dice **cuánto te movió el draft**. Sale de simular muchas veces la serie o el game con semillas que no son la real, así que no adelanta el resultado.

| Entra | Queda fuera |
| --- | --- |
| Estimación Monte Carlo de la serie y del game, en el núcleo | Gráfica en directo y momentos clave del resultado (Fase 9) |
| Rango según el analista; palabras sin analista | Que la IA decida con la estimación |
| Efecto del draft en cada game | Apuestas, cuotas o cualquier cifra exacta |
| Previa de la serie y pantalla Plan de partida | |

## Cómo se le explica al jugador

En la previa de cada serie, tu analista te dice tus opciones: «Entre el 55 y el 70 %». No es una cifra exacta: sale de simular la serie muchas veces, y cuanto mejor es tu analista, más estrecho es el rango. Sin analista solo sabes si eres favorito, no favorito o si está igualado. Después del draft de cada game, el analista te dice cuánto ha cambiado tu probabilidad de ganar ese game: «El draft te favorece: de 50–65 % a 60–75 %». El resultado real se decide aparte; la estimación nunca lo conoce.

| Dónde | Qué ve |
| --- | --- |
| Previa de la serie | Rango de la serie con el nombre del analista; sin analista, una palabra |
| Plan de partida (tras los roles) | Rango del game antes y después del draft, con una frase («El draft te favorece mucho») |
| Tooltip | Qué es la estimación y por qué es un rango |
| Guía | Se amplía [Carrera y directiva](../guia/carrera.md) y [Draft](../guia/draft.md), al implementar |

## 2. Lista de tests

### Estimación (`packages/core/odds`, pura)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| W1 | **No conoce el resultado:** cambiar la semilla real de la serie no cambia la estimación, y estimar no mueve ningún flujo de la serie real (mismos hechos con y sin estimar) | Estimar el mismo día que se juega |
| W2 | **Determinista:** mismas entradas, misma estimación en Linux y Windows; las semillas salen del ámbito `odds` con (serie, game, momento, muestra) | Reabrir la carrera antes de la serie |
| W3 | **Coherente:** a igual resto, subir el nivel de un equipo nunca baja su estimación de forma clara (fast-check con tolerancia del error de muestreo) | Equipos idénticos: cerca del 50 % |
| W4 | Antes de la serie, los drafts de cada muestra los hace la IA de los dos equipos con sus personalidades; tras el draft, el draft real fijo | Serie Bo1, Bo3 y Bo5 |
| W5 | El número de muestras hace que el error de muestreo sea menor que la mitad del rango más estrecho | Analista perfecto |
| W6 | Coste: se cuentan las partidas simuladas por estimación, con tope fijo; el tiempo lo mide el bench semanal, no los tests | Bo5 antes de la serie |

### Rango del analista

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | **El rango contiene la estimación** y se redondea a 5 puntos | Estimación de 2 % o 98 % |
| R2 | **Mejor analista, rango igual o más estrecho** (fast-check sobre Análisis) | Análisis 0 y 100 |
| R3 | La estimación no está en el centro del rango: el desplazamiento sale del ámbito `odds` y es estable | Rango en el borde |
| R4 | Sin analista: «Favorito» por encima del 60 %, «No favorito» por debajo del 40 % e «Igualado» entre medias | Exactamente 60 % |
| R5 | Las vistas nunca devuelven la estimación exacta, solo el rango o la palabra | Todos los DTO de la previa y del plan |

### Interfaz

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | La previa muestra el rango sin bloquear: se calcula en el `utilityProcess` y aparece al terminar | Serie que se empieza antes de que termine: se cancela |
| U2 | Plan de partida muestra el antes y el después del draft; textos en ES y EN, lector de pantalla | Draft que no mueve nada: «El draft no cambia mucho» |
| U3 | Capturas de la previa y del Plan de partida con el rango | 1280×720 |

## 3. Diseño

- **Antes de la serie:** `N` series simuladas con drafts de la IA para los dos equipos; la parte de victorias es la estimación.
- **Tras el draft:** `N` games con el draft real; se compara con la estimación del game sin draft (las mismas muestras de antes, solo ese game).
- **Rango:** ancho según el Análisis del mejor analista (plan 29); por ejemplo 30 puntos con 0 y 10 con 100. Valores a calibrar.
- **No se guarda:** no es un hecho; se recalcula igual al reabrir (W2). Se cachea en memoria por serie y momento.
- **`SIM_VERSION`:** no cambia; la estimación usa la partida tal cual y no toca la real (W1).
- **Coste:** `N` a fijar con el bench del PC medio; el objetivo es que la previa muestre el rango en un par de segundos.

## 4. Troceado propuesto (tras aprobar)

| # | Entrega | Tests |
| --- | --- | --- |
| 1 | Estimación Monte Carlo en el núcleo | W1–W6 |
| 2 | Rango del analista y palabras | R1–R5 |
| 3 | Previa y Plan de partida | U1–U3 |
| 4 | Bench de la estimación en `bench.yml` | W6 |

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Lento en el PC medio | Tope de partidas (W6), cálculo en segundo plano (U1) y bench semanal |
| El usuario lee el rango como cifra exacta | Rango redondeado, desplazado (R3) y tooltip |
| Rango que «se equivoca» a menudo | Es una probabilidad; el tooltip lo explica y la guía lo cuenta con un ejemplo |

## 6. Qué cambia en otros planes

- [Plan 29](29-staff.md): el analista gana una fila (Análisis) en la tabla de §4.
- [Plan 14](14-carrera.md): la previa de la serie muestra el rango.

## 7. Preguntas para el usuario

| # | Pregunta | Opciones | Recomendación |
| --- | --- | --- | --- |
| P1 | ¿En qué modos sale? | **A.** En todos (carrera, Torneo y draft rápido), con el analista del equipo. **B.** Solo en la carrera | **A**: el draft rápido es donde más se practica el draft y el contenido ya trae staff |
| P2 | ¿Cómo se ve lo que movió el draft? | **A.** Rango antes y después. **B.** Solo una frase («te favorece mucho»). **C.** Puntos de diferencia («+5 a +10») | **A**: se entiende sin cuentas y no da cifra exacta |
| P3 | ¿Cuándo se calcula antes de la serie? | **A.** Siempre, al abrir la previa. **B.** Solo si el usuario lo pide («Preguntar al analista») | **A**: es la información clave de la previa |
