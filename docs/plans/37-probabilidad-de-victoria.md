# Plan 37: probabilidad de victoria

- **Estado:** hecho (#1656–#1658) salvo la gráfica en directo, de la Fase 9; aprobado por el usuario (16-12-2026), con las [decisiones de §7](#7-decisiones-del-usuario-16-12-2026); troceado en [§4](#4-troceado).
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
| Previa de la serie y pantalla Plan de partida, en carrera, Torneo y draft rápido ([P1](#7-decisiones-del-usuario-16-12-2026)) | |

## Cómo se le explica al jugador

En la previa de cada serie, en la carrera, el Torneo y el draft rápido, tu analista te dice tus opciones: «Entre el 55 y el 70 %». No es una cifra exacta: sale de simular la serie muchas veces, y cuanto mejor es tu analista, más estrecho es el rango. En una serie larga ves enseguida un rango provisional, marcado como «Calculando», que se estrecha hasta el definitivo. Sin analista solo sabes si eres favorito, no favorito o si está igualado. Después del draft de cada game, el analista te dice cuánto ha cambiado tu probabilidad de ganar ese game: «El draft te favorece: de 50–65 % a 60–75 %». El resultado real se decide aparte; la estimación nunca lo conoce.

| Dónde | Qué ve |
| --- | --- |
| Previa de la serie | Rango de la serie con el nombre del analista; sin analista, una palabra. En un Bo5, primero el provisional con «Calculando» ([P4](#7-decisiones-del-usuario-16-12-2026)) |
| Plan de partida (tras los roles) | Rango del game antes y después del draft, con una frase («El draft te favorece») |
| Resultado del mapa (#2258) | «Tu draft te dio ventaja» o «Tu draft te costó ventaja», también si perdiste o ganaste. Si apenas cambió, nada. Los dos rangos, en el tooltip |
| Tooltip | Qué es la estimación y por qué es un rango |
| Guía | [Carrera y directiva](../guia/carrera.md) y [Draft](../guia/draft.md#probabilidad-de-victoria) |

## 2. Lista de tests

### Estimación (`packages/core/odds`, pura)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| W1 | **No conoce el resultado:** cambiar la semilla real de la serie no cambia la estimación, y estimar no mueve ningún flujo de la serie real (mismos hechos con y sin estimar) | Estimar el mismo día que se juega |
| W2 | **Determinista:** mismas entradas, misma estimación en Linux y Windows; las semillas salen de un flujo del ámbito `odds` por (serie, game, momento), una tirada por muestra | Reabrir la carrera antes de la serie |
| W3 | **Coherente:** a igual resto, subir el nivel de un equipo nunca baja su estimación de forma clara (fast-check con tolerancia del error de muestreo) | Equipos idénticos: cerca del 50 % |
| W4 | Antes de la serie, los drafts de cada muestra los hace la IA de los dos equipos con sus personalidades; tras el draft, el draft real fijo | Serie Bo1, Bo3 y Bo5 |
| W5 | El número de muestras hace que el error de muestreo (un error estándar, en el peor caso) sea menor que un paso del rango (5 puntos) | Analista perfecto |
| W6 | Coste: se cuentan las partidas simuladas por estimación, con tope fijo; el tiempo lo mide el bench semanal, no los tests | Bo5 antes de la serie |

### Rango del analista

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | **El rango contiene la estimación** y se redondea a 5 puntos | Estimación de 2 % o 98 % |
| R2 | **Mejor analista, rango igual o más estrecho** (fast-check sobre Análisis) | Análisis 0 y 100 |
| R3 | La estimación no está en el centro del rango: el desplazamiento sale del ámbito `odds` y es estable | Rango en el borde |
| R4 | Sin analista en su puesto: «Favorito» por encima del 60 %, «No favorito» por debajo del 40 % e «Igualado» entre medias | Exactamente 60 % |
| R5 | Las vistas nunca devuelven la estimación exacta, solo el rango o la palabra | Todos los DTO de la previa y del plan |
| R6 | Sale en carrera, Torneo y draft rápido con el analista del equipo; fuera de la carrera, el del contenido | Equipo del contenido ficticio sin analista: palabras |

### Interfaz

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | La previa muestra el rango siempre al abrirse ([P3](#7-decisiones-del-usuario-16-12-2026)), sin bloquear: se calcula en el `utilityProcess`; en un Bo5 sale enseguida el provisional, con «Calculando», y se estrecha hasta el definitivo ([P4](#7-decisiones-del-usuario-16-12-2026)); en el resto aparece al terminar | Serie que se empieza antes de que termine: se cancela |
| U2 | Plan de partida muestra el antes y el después del draft; textos en ES y EN, lector de pantalla | Draft que mueve la probabilidad exacta menos de 11 puntos: «El draft no cambia mucho», aunque el rango cambie |
| U4 | El resultado del mapa dice lo que dio el draft con el antes y el después del plan jugado, nunca con quién ganó; textos en ES y EN, teclado y lector de pantalla (#2258) | Perder con un buen draft; cambio pequeño, carrera recargada o mapa jugado por el coach: sin frase |
| U3 | Capturas de la previa y del Plan de partida con el rango | 1280×720 |

## 3. Diseño

- **Módulo (#1656):** `packages/core/odds`. `seriesOdds` (serie) y `gameOdds` (game, antes o después del draft) reciben el estado de la serie tal como la empieza su modo y un id estable de ella; nunca leen su semilla. Dan el recuento acumulado tras cada muestra, así que quien llama puede parar o intercalar otro trabajo (U1). Ese recuento es la estimación exacta: del núcleo solo sale el rango (R5).
- **Semillas:** el flujo parte de la raíz 0, no de la semilla de la carrera. Las muestras son tiradas seguidas de un flujo, así que son independientes entre sí; un test lo comprueba.
- **Antes de la serie:** `N` series simuladas con drafts de la IA para los dos equipos; la parte de victorias es la estimación.
- **Tras el draft:** `N` games con el draft real y, si el usuario ya la eligió, su estrategia; se compara con la estimación del game sin draft (en el game 1, las mismas muestras de antes, solo ese game; en los siguientes, `N` games con drafts nuevos y el marcador y los campeones usados de la serie).
- **Rango (#1657):** `winChance` (`packages/core/odds/win-chance.ts`) da el rango o la palabra (`WinChance` en los contratos). Lee el Análisis del mejor ocupante de un puesto de analista (`bestAnalyst`); el head coach no lo sustituye.
  - **Ancho, provisional:** 35 puntos con Análisis 0, 25 con 50 y 15 con 100, en pasos de 5. El ejemplo inicial (de 30 a 10) se ensancha por el error de muestreo: en una serie igualada (del 45 al 55 %), un rango de 10 puntos contiene la probabilidad real el 64 % de las veces; uno de 15, el 76 %, y uno de 35, el 90 %.
  - **Desplazamiento:** la estimación puede caer en cualquier paso del rango, según la serie y el game. Es el mismo antes y después del draft, así que el rango solo se mueve si cambia la estimación. En el borde se desplaza hacia dentro sin perder ancho.
  - **Provisional (P4):** a mitad de cálculo, `provisional` es verdadero y el rango suma a cada lado un error estándar de lo que aún puede moverse: 15 puntos con 12 muestras, 10 con 30, 5 desde 55 y 0 al acabar. El ancho nunca crece, pero el centro sí puede moverse. La previa solo enseña unos pocos pasos (30, 60, 90 y 120 muestras): todos comparten el desplazamiento, y verlos de una en una dejaría deducir la estimación.
- **Pantallas (#1658):** la previa es el diálogo de tu serie en la carrera, el centro del torneo parado en ella y la configuración del draft rápido. Plan de partida enseña primero el «antes» y después el «tras el draft», que se recalcula al cambiar los roles o el plan. Quien da la estimación (o que no haya nadie) se fija la primera vez que se ve la serie en la sesión. Límite aceptado: al recargar la carrera se vuelve a elegir. En un Bo5 sin analista, la palabra también sale provisional.
- **Color (#1658):** sale del centro del rango que se ve, nunca de la estimación: 70 o más, verde; de 60 a 70, verde suave; entre 40 y 60, blanco; de 40 a 30, rojo suave (el 40 incluido); 30 o menos, rojo. «Favorito» va en verde, «Igualado» en blanco y «No favorito» en rojo. Mientras calcula, blanco. La cifra o la palabra siempre están.
- **Efecto del draft (#1658):** lo decide el núcleo con la probabilidad exacta, con analista o sin él (`draftEffect`). Desde 11 puntos dice a quién favorece; por debajo, «El draft no cambia mucho». Solo sale la palabra: la cifra sigue sin verse (R5). Antes se comparaban los rangos, desde 10 puntos.
- **Resultado del mapa (#2258):** la pantalla `result` de `odds.view` vuelve a leer la estimación del plan con el que se jugó ese mapa, con la misma regla y el mismo umbral. No simula nada nuevo, salvo que se jugara antes de que acabara el cálculo: entonces sigue donde estaba. Si el núcleo ya no la tiene, no sale frase.
- **Cuánto se equivoca «El draft te favorece» (#2258):** con dos equipos iguales y dos drafts iguales, cuántas veces de cada cien lo dice sin motivo. «El draft favorece al rival» falla otras tantas. Sale de la distribución binomial exacta con 120 muestras y un 50 % real antes y después.

  | Umbral (puntos) | Con los rangos que se ven | Con la diferencia exacta, dentro del núcleo |
  | ---: | ---: | ---: |
  | 5 | 35 % | 24 % |
  | 6 | – | 17 % |
  | 7 | – | 14 % |
  | 10 | 13 % (la regla anterior) | 7 % |
  | **11 (el elegido)** | – | **4 %** |
  | 15 | 3 % | 1 % |

  El usuario eligió 11 (31-12): es el menor que baja del 5 % de avisos falsos. Decidir con 5 pediría unas 600 muestras, cinco veces más CPU.
- **Segundo plano:** el `utilityProcess` calcula una muestra por turno, fuera de la cola de peticiones, así que cualquier otra espera como mucho una muestra. La pantalla consulta `odds.view`, que solo lee el último rango o palabra. Salir de la pantalla, cualquier comando aceptado o cerrar la sesión paran el cálculo; al volver sigue donde estaba. El game 1 aprovecha las muestras de la previa.
- **No se guarda:** no es un hecho; se recalcula igual al reabrir (W2). Se cachea en memoria por serie y momento, con el marcador y los campeones usados; si cambian las plantillas, se recalcula.
- **`SIM_VERSION`:** no cambia; la estimación usa la partida tal cual y no toca la real (W1).
- **Coste:** `N` = 120 muestras. Un error estándar es de 4,6 puntos en el peor caso (serie al 50 %), menos que un paso del rango, de 5 puntos (W5); con 100 llegaría justo a 5. No es el error máximo: al 95 % son unos 9 puntos, y cerca del 27 % de las series igualadas se desvían más de 5. #1657 lo tiene en cuenta al fijar los anchos. El tope es de 600 games por estimación (120 Bo5 a cinco games). El error estándar de la diferencia entre antes y después del draft es mayor, hasta 6,5 puntos: un cambio pequeño puede ser solo ruido.

  CPU medida con dos equipos reales de la LCK en un i7-1185G7 con otras tareas en marcha (22-12-2026, cuatro pasadas de `odds.bench`):

  | Estimación | Games | CPU |
  | --- | ---: | ---: |
  | Bo5 | 489 | 15–19 s |
  | Bo3 | 290 | 6–7 s |
  | Bo1 | 120 | 3–5 s |
  | Game antes del draft | 120 | 3–4 s |
  | Game tras el draft | 120 | 2 s |

  El rango definitivo de un Bo5 no llega en un par de segundos, así que la previa no lo espera: muestra uno provisional ([P4](#7-decisiones-del-usuario-16-12-2026), [#1658](https://github.com/nbfrodri/riftlegends/issues/1658)).

## 4. Troceado

Issues del milestone de la Fase 7, en el tablero. Ninguno cambia la partida, así que ninguno espera al cierre de la 3.5.

| # | Issue | Tests |
| --- | --- | --- |
| 1 | [#1656](https://github.com/nbfrodri/riftlegends/issues/1656) `core`: Monte Carlo win probability with its own seeds (con su bench en `bench.yml`) | W1–W6 |
| 2 | [#1657](https://github.com/nbfrodri/riftlegends/issues/1657) `core`: the analyst's range and the words without an analyst | R1–R6 |
| 3 | [#1658](https://github.com/nbfrodri/riftlegends/issues/1658) `ui`: win probability in the series preview and the game plan | U1–U3 |

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Lento en el PC medio | Tope de partidas (W6), cálculo en segundo plano (U1) y bench semanal |
| El usuario lee el rango como cifra exacta | Rango redondeado, desplazado (R3) y tooltip |
| Rango que «se equivoca» a menudo | Es una probabilidad; el tooltip lo explica y la guía lo cuenta con un ejemplo |

## 6. Qué cambia en otros planes

- [Plan 29](29-staff.md): el analista gana una fila (Análisis) en la tabla de §4.
- [Plan 14](14-carrera.md): la previa de la serie muestra el rango.

## 7. Decisiones del usuario (16-12-2026)

Todas las recomendaciones, aprobadas por el usuario; P4, del 22-12-2026.

| # | Pregunta | Decisión |
| --- | --- | --- |
| P1 | ¿En qué modos sale? | **En todos** (carrera, Torneo y draft rápido), con el analista del equipo |
| P2 | ¿Cómo se ve lo que movió el draft? | **Rango antes y después** del draft |
| P3 | ¿Cuándo se calcula antes de la serie? | **Siempre, al abrir la previa** |
| P4 | ¿Qué muestra la previa de un Bo5 mientras se calcula? | **Enseguida, un rango provisional** marcado como «Calculando», que se estrecha hasta el definitivo; nunca espera a la estimación entera |
