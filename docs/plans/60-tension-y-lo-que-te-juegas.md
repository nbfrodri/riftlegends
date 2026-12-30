# Plan 60: tensión y lo que te juegas

- **Estado:** aprobado por el usuario el 29-12-2026, sin empezar. Decisiones, en [§8](#8-decisiones-del-usuario-29-12-2026).
- **Fase:** 7 ([orden](#6-orden-en-la-fase-7)). Solo la idea 4 cambia la partida (`sim:`).
- **Depende de:** probabilidad de victoria ([plan 37](37-probabilidad-de-victoria.md)), formatos ([plan 12](12-formatos-de-competicion.md)), carrera ([plan 14](14-carrera.md)) y táctica ([plan 47](47-tactica.md)).
- **Ya decidido y no se reabre:** nunca una cifra exacta de probabilidad, solo rango o palabra (plan 37); pausas en los minutos 15 y 25, y lo que cambia el usuario manda (plan 47); sin assets nuevos ni texto de relleno.

**Conclusión.** El juego ya calcula casi todo lo que hace falta para dar tensión; falta enseñarlo en el momento justo.

| Idea | Qué añade | Qué reutiliza |
| --- | --- | --- |
| 1. «Por poco» | Tras un mapa, cuánto pesó su momento clave | El motor, que ya puede seguir desde cualquier minuto |
| 2. Reintentar el draft | Repetir el draft y comparar tus opciones con las de antes | La estimación «tras el draft» |
| 3. Lo que te juegas | Qué te da ganar y qué te da perder esta serie | La clasificación y los desempates reales |
| 4. Pausas tácticas | Tres jugadas en los minutos 15 y 25 | Las palancas y los pesos de jugada que ya existen |

## Cómo se le explica al jugador

Antes de una serie importante ves qué te juegas: «Si ganas, playoffs. Si pierdes, necesitas que pierda G2». En los minutos 15 y 25 la partida se para y eliges entre tres jugadas, cada una con lo que gana y lo que arriesga. Si pierdes por poco, el resultado te dice qué jugada lo cambiaba: «Si ganáis la pelea del 27, erais favoritos». Y en el draft rápido puedes repetir el draft contra el mismo rival para ver si lo haces mejor que antes.

## 1. «Por poco»

### Cómo se le explica al jugador

Bajo el momento clave de un mapa que has jugado sale a veces una frase con lo que cambiaba esa jugada. Se calcula siguiendo la partida muchas veces desde ese minuto con el resultado contrario. Solo sale si de verdad la cambiaba: si ibas a perder igual, no dice nada. Es una estimación, y nunca da una cifra.

| Dónde | Qué ve |
| --- | --- |
| Resultado del mapa y «Recorrido de la serie» | La frase bajo «Momento clave», con el icono de la jugada |
| Tooltip | «Hemos jugado muchas veces el resto de la partida con el resultado contrario en esa jugada.» |
| Guía | [Cómo se decide una partida](../guia/partida.md) |

| Caso | Texto ES | Texto EN |
| --- | --- | --- |
| Perdiste y pasabas a favorito | Si ganáis la pelea del {{minute}}, erais favoritos | Win the fight at {{minute}} and you were favorites |
| Perdiste y quedaba igualada | Si ganáis la pelea del {{minute}}, seguía igualada | Win the fight at {{minute}} and it was still even |
| Ganaste y el rival pasaba a favorito | Si perdéis la pelea del {{minute}}, {{team}} era favorito | Lose the fight at {{minute}} and {{team}} were favorites |

«La pelea» cambia por «el barón» o «el dragón anciano» según la jugada.

### Tests

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M1 | Seguir desde el estado de un minuto con la semilla real da la misma partida, hecho a hecho | Minuto del nexo |
| M2 | La jugada se repite con el resultado contrario **sobre el estado que tenía**: lo anterior de ese minuto no cambia | Dos jugadas en el mismo minuto |
| M3 | Las muestras usan semillas del ámbito `odds`, distintas de la real; mismas entradas, misma frase | Reabrir el resultado en la sesión |
| M4 | Sin frase si la jugada no movía la partida, o si el contrario no sale en los intentos fijados | Jugada que ese bando no podía ganar |
| M5 | «Erais favoritos» solo con el margen del error de muestreo a favor | Estimación en el límite |
| M6 | La frase habla de la misma jugada que enseña «Momento clave» | Momento clave que es un asedio: sin frase |
| M7 | Calcularla no cambia hechos, resultado ni la serie que sigue | Bo5 a mitad |
| M8 | Sin el montaje del mapa en memoria no hay frase, y la pantalla es la de hoy | Carrera reabierta; serie de la IA; otra `SIM_VERSION` |
| M9 | La vista nunca devuelve la estimación, solo la palabra | DTO |
| M10 | Coste: se cuentan las partidas simuladas, con tope fijo | Momento en el minuto 3 |
| M11 | La frase cabe a 1280×720, en ES y EN, con lector de pantalla | Serie de cinco mapas |

### Diseño

**Qué es hoy el momento clave.** `decisive` (`packages/core/match/explain.ts`) ordena las disputas que **ganó el ganador** por lo improbables que eran y por un peso fijo de su tipo, y guarda tres. «Momento clave» enseña la primera. No mide cuánto cambió la partida: por eso hace falta la estimación, y por eso muchas veces no habrá frase.

**El motor ya puede empezar a mitad.** `playMinute(state, contests)` (`match/loop.ts`) solo lee el estado y las disputas que recibe, y saca sus tiradas de `(semilla, mapa, minuto, disputa)`. Cambiando la semilla del contexto, el resto de la partida es otro. No hay que tocar `core/match` ni subir `SIM_VERSION`.

**Cálculo**, en `packages/core/odds/moment.ts`:

1. Repetir el mapa con su semilla hasta el minuto anterior a la jugada.
2. Jugar ese minuto con la semilla real y con esa disputa envuelta: se vuelve a tirar, con un tope de intentos, hasta que la gana el otro bando. Así sale una pelea que el motor puede dar, no una inventada.
3. Seguir hasta el nexo con 120 semillas de `odds`.
4. Hacer lo mismo desde el final real de ese minuto. La diferencia es lo que pesó la jugada.

**Cuándo sale** (valores de partida, a calibrar): la jugada es una pelea, un barón o un anciano; el resultado contrario mueve 20 puntos o más, y deja al que perdió con el 65 % o más («favoritos») o entre el 45 y el 65 % («seguía igualada»). El 65 % es el 60 % del plan 37 más un error estándar.

**Dónde vive.** El montaje de cada mapa (`MatchSetup`) se queda en memoria en `SeriesState`, junto a `maps`; no se guarda en la carrera. Se pide por `odds.view` con una pantalla nueva, `moment`, que ya calcula en segundo plano y se cancela al salir (`apps/desktop/src/core-host/odds.ts`).

**Series de la IA (#1302).** Tras cambiar `SIM_VERSION` no se pueden repetir. La frase solo existe en los mapas que juega el usuario y mientras dura la sesión, así que no les afecta. Las que juega el coach por ti tampoco la llevan.

### Rendimiento

Prueba desechable del 29-12, no subida al repo: 59 mapas con equipos reales de la LCK, uno por semilla, en el portátil con otras tareas.

| Medida | Resultado |
| --- | --- |
| El momento clave era una pelea, un barón o un anciano que se podía repetir | 32 de 59 |
| La frase salía con los límites de arriba, vista por quien perdió | 16 de 59: 12 «favoritos» y 4 «igualada» |
| CPU de las 120 muestras con el resultado contrario, en esos 32 | Mediana 0,5 s; máximo 2 s |

El paso 4 suma otras 120 partidas, de coste parecido. El tope es de 240 partidas por mapa y entra en `odds.bench`.

### Fuera

Cifras, comparar varios momentos, la gráfica de la partida (Fase 9) y los barones que salen de la ventana de una pelea ganada: no pasan por la lista de disputas y pedirían tocar el motor.

## 2. Reintentar el draft

### Cómo se le explica al jugador

Al acabar un mapa del draft rápido puedes repetir su draft contra el mismo rival, con el mismo lado y el mismo orden. El coach rival es el mismo, pero no repite sus elecciones de memoria. Al terminar ves tus opciones de antes y las de ahora, con los dos drafts. Se comparan estimaciones, no resultados: así la suerte de una partida no cuenta como mejor draft. No está en la carrera.

| Dónde | Qué ve |
| --- | --- |
| Resultado de cada mapa, solo en draft rápido | Botón «Reintentar el draft» |
| Tablero del reintento | Etiqueta «Reintento» y los picks de tu intento anterior, en pequeño |
| Tras los roles y el plan | «Antes» y «Ahora» con su rango, la frase y los dos equipos de campeones |
| Guía | [Draft](../guia/draft.md) |

| Clave | Texto ES | Texto EN |
| --- | --- | --- |
| Botón | Reintentar el draft | Retry the draft |
| Comparación | Antes, {{before}}; ahora, {{after}} | Before, {{before}}; now, {{after}} |
| Mejora | Mejor draft que antes | Better draft than before |
| Empeora | Peor draft que antes | Worse draft than before |
| Igual | Más o menos igual que antes | About the same as before |
| Salidas | Otra vez / Volver al resultado | Again / Back to the result |

### Tests

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| G1 | Se conservan equipos, coach, dificultad, lado, orden, formato, fearless y mapas anteriores; cambia la semilla de la IA | Mapa 1 sin mapas anteriores |
| G2 | Mismo draft, mismos roles y mismo plan: el mismo rango, aunque cambie la semilla | Rango en el borde |
| G3 | Con fearless, los campeones bloqueados son los de los mapas **anteriores** a ese | Reintentar el mapa 2 de un Bo5 acabado |
| G4 | La serie original no cambia: marcador, mapas y resumen son los mismos al volver | Salir a mitad del reintento |
| G5 | Menos de 10 puntos de diferencia es «Más o menos igual»; sin analista se comparan palabras | De «Igualado» a «Favorito» |
| G6 | «Antes» es siempre el draft que jugaste, no el último reintento | Tercer intento |
| G7 | Rechazado en la carrera, el Torneo y un mapa sin jugar | Comando enviado a mano |
| G8 | E2E: jugar, reintentar, comparar y volver, a 1280×720 | «Que draftee el coach» en el reintento |

### Diseño

- **Comando `draft.retry { game, seed }`** en la sesión de draft rápido. Vuelve al estado inmutable que tenía la serie al abrirse el draft de ese mapa, guardado en memoria, con la semilla nueva. La serie original queda aparte y «Volver al resultado» la recupera.
- **Semilla de la IA.** Con la misma, el rival repetiría sus respuestas mientras tú repitas las tuyas, y el reintento sería un examen de memoria. Con otra, sigue siendo el mismo coach, con su estilo y sus prioridades, pero no el mismo guion. Saber qué suele hacer es parte de aprender.
- **Comparación justa sin código nuevo.** `gameOdds(…, "afterDraft")` saca sus semillas de la serie, el mapa y el momento, nunca de la semilla real (`odds/seeds.ts`). Los dos intentos se miden con las mismas 120 tiradas y el mismo desplazamiento del rango, así que el rango solo se mueve si cambia el draft, los roles o el plan.
- **No se juega la partida.** El reintento acaba en la comparación.

### Rendimiento

Una estimación tras el draft por intento: 120 partidas, unos 2 s de CPU ([plan 37](37-probabilidad-de-victoria.md#3-diseño)). La de «antes» ya está calculada si se vio en el plan de partida.

### Fuera

Carrera, Torneo, guardar intentos entre sesiones, marcas o premios, y reintentar la serie entera.

## 3. Lo que te juegas

### Cómo se le explica al jugador

Al final de un split, la previa de tu serie e Inicio te dicen qué significa ganar y qué significa perder. No es una estimación: el juego prueba todos los resultados que faltan con las reglas de desempate de tu liga. Si depende de otro partido, te dice de cuál. Si todo puede acabar en un desempate, también lo dice.

| Dónde | Qué ve |
| --- | --- |
| Previa de la serie | Dos líneas, «Si ganas» y «Si pierdes», con el logo del destino o del club del que dependes |
| Inicio, en «Próxima serie» | Las mismas dos líneas |
| Cabecera durante el draft y la partida | Lo mismo en corto, junto a [qué partido es](https://github.com/nbfrodri/riftlegends/issues/2244) (usuario, 30-12) |
| Tooltip | Qué lo decide: «Con 6 victorias nadie te alcanza» |
| Guía | [Competición](../guia/competicion.md) |

| Caso | Texto ES | Texto EN |
| --- | --- | --- |
| Destino seguro | Si ganas, {{place}} | Win and you're in: {{place}} |
| Destino seguro al perder | Si pierdes, {{place}} | Lose and it's {{place}} |
| Fuera | Si pierdes, estás fuera | Lose and you're out |
| Depende de una serie | Si pierdes, necesitas que pierda {{team}} | Lose and you need {{team}} to lose |
| Depende de varias | Si pierdes, dependes de otros resultados | Lose and it depends on other results |
| Depende del desempate | Si pierdes, decide el desempate | Lose and it goes to tiebreakers |

`{{place}}` es la fase o el torneo: playoffs, play-in, cuartos, MSI o Worlds. Las tres últimas filas existen también con «Si ganas».

### Tests

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| S1 | **Nunca miente** (fast-check): si dice que un destino es seguro, lo es en todas las formas de acabar la fase, con cualquier marcador y duración | Triple empate en el corte |
| S2 | Un empate que se decide por diferencia de games, tiempo, serie de desempate o sorteo cuenta como abierto | LEC, que desempata por tiempo |
| S3 | No adelanta un sorteo: otra semilla de temporada, mismas frases | Empate que hoy se sortearía a tu favor |
| S4 | «Necesitas que pierda G2» solo si ese resultado basta por sí solo | Dos series que bastan: la que se juega antes |
| S5 | Sale si queda poco (10 series o menos en la fase) y al menos una rama es segura y distinta de la otra | 11 series: nada; ya clasificado: nada |
| S6 | Grupos cruzados (LCK Cup): cuenta qué grupo gana; empate a puntos de grupo, abierto | Super Week, con dos puntos por serie |
| S7 | Swiss que clasifica por victorias: habla solo a una victoria de pasar o a una derrota de caer | 2–2: las dos |
| S8 | Swiss que reparte puestos (LCS, LCP): solo en la última ronda, con los cruces ya hechos | Ronda anterior: nada |
| S9 | Eliminación doble: superior, «al cuadro inferior»; inferior, «estás fuera» | Final sin segunda vida |
| S10 | Plazas de MSI y Worlds con `awardPlaces`, cascada y plaza extra ya ganada | MSI sin acabar: la plaza extra no cuenta |
| S11 | Las series ya jugadas ese día cuentan | Tu serie es la última del día |
| S12 | Coste: se cuentan las combinaciones, 1.024 como mucho | Fase de 14 equipos |
| S13 | Previa e Inicio a 1280×720, ES y EN; captura de cada caso | Nombre de club largo |

### Diseño

Módulo puro `packages/core/competition/stakes.ts` y consulta `season.stakes`, que da para ganar y perder un destino seguro, la serie de la que dependes, «otros resultados» o «desempate».

- **Liga y grupos.** Prueba quién gana cada serie pendiente y ordena con `orderTies` (`tiebreak.ts`), el mismo código que la clasificación.
- **Lo que no depende solo de quién gana** se deja abierto. La función corta los criterios en el primero que mira marcadores o tiempo (`gameDiff`, `gameWins`, `victoryTime`, `tiebreakerSeries`, `draw`). Cada equipo queda con un puesto mejor y uno peor, y un destino es seguro solo si los dos caen en él en todas las combinaciones.
- **Consecuencia.** Cinco de las seis ligas desempatan primero por diferencia de games, así que «decide el desempate» saldrá a menudo. La LEC mira antes el enfrentamiento directo y ahí sabrá más.
- **Destinos,** de `stageDestinations` («Destino» en la tabla). Con varios, el mejor: Worlds antes que playoffs.
- **Swiss.** Si pasan todos los que llegan a las victorias (Worlds), basta con el balance (`swissStandings`). Si el puesto decide el destino, los cruces futuros no se conocen y espera a la última ronda.
- **Cuadros.** El siguiente paso sale de resolver el cuadro con cada resultado (`resolveBracket`). Las plazas internacionales, de probar lo que queda y pasar cada final por `bracketOrder` y `awardPlaces`.
- **Plazas por puntos de temporada:** ningún formato real las usa. Si un formato las trae, no se dice nada.

No guarda nada ni emite hechos: las carreras guardadas lo ven al abrirse.

### Rendimiento

Prueba desechable del 29-12: ligas a una vuelta con resultados sintéticos y corte en seis. CPU por clasificación completa.

| Series que faltan | LEC (10 equipos) | Liga de 8 equipos |
| --- | ---: | ---: |
| Última jornada | 5 series, 3 ms | 4 series, menos de 1 ms |
| Dos jornadas | 10 series, 42 ms | 8 series, 7 ms |
| Tres jornadas | 15 series, 939 ms | 12 series, 60 ms |

Con 10 series, el tope cubre las dos últimas jornadas de una liga de 10 y cabe en una consulta. En la última jornada había algo en juego para cerca de un equipo de cada tres.

### Fuera

Probabilidades de clasificarte, marcadores exactos («si ganas 2–0»), sembrado dentro de playoffs, lo que se juegan otros clubes y un calculador de escenarios.

## 4. Pausas tácticas

Ampliación corta del [plan 47](47-tactica.md), que no cambia: mismas pausas, ejecución y reglas de quién manda. Añade **qué se elige**: en vez de seis palancas sueltas, tres jugadas.

### Cómo se le explica al jugador

En los minutos 15 y 25 la partida se para. Ves cómo va el mapa y tres jugadas: una busca, otra aguanta y otra cambia de lado. Cada una dice qué gana y qué arriesga. La que elijas se mantiene hasta la siguiente pausa, y tus jugadores la cumplen mejor o peor según su shotcalling y su comunicación. Si no quieres elegir, sigues con tu plan.

| Dónde | Qué ve |
| --- | --- |
| Pausa | El mapa, el oro, los objetivos vivos y tu situación en rango o palabra; tres tarjetas, «Seguir con el plan» y «Ajustar el plan», un desplegable con las palancas de hoy |
| Tarjeta | Icono, nombre, una línea de lo que gana y otra de lo que arriesga |
| Registro | «Jugada: forzar el barón» en lo que decidió, con su línea en el desglose |
| Resultado | Las jugadas elegidas en cada pausa y quién las eligió |

| Jugada | Gana (ES) | Arriesga (ES) | EN |
| --- | --- | --- | --- |
| **Forzar** el dragón, el barón o el anciano; sin objetivo cerca, «Buscar pelea» | Más peleas por el objetivo | Si la perdéis, se lo lleva el rival | Force the baron: more fights for it / lose one and they take it |
| **Aguantar** | Menos peleas y más tiempo para escalar | Cedéis objetivos y mapa | Hold: fewer fights, time to scale / you give up objectives and map |
| **Cambiar de lado** | Torres en el otro lado del mapa | El objetivo queda para el rival | Trade sides: towers across the map / they get the objective |

### Tests

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P8 | Siempre tres jugadas, una por familia, elegidas por reglas y sin azar; mismo estado, mismas tres | Ningún objetivo vivo ni por salir |
| P9 | Nunca ofrece algo imposible | Barón en el 15; base propia abierta: «Aguantar» pasa a «Defender la base» |
| P10 | La jugada fija sus palancas hasta la siguiente pausa; la adaptación (#1309) no las toca | Elegir otra en el 25 |
| P11 | **Hace lo que dice** (fast-check, sin ensanchar bandas): forzar no baja las peleas por el objetivo; aguantar no sube las peleas; cambiar de lado no baja los empujes laterales | Ejecución del 60 % |
| P12 | «Seguir con el plan» da los mismos hechos que no haber parado | Dos pausas seguidas |
| P13 | **Ninguna domina:** en estados reales de los minutos 15 y 25, cada jugada es la mejor en al menos el 20 % y ninguna pasa del 50 % | Ventaja de oro grande |
| P14 | La IA elige entre las mismas tres; mejor Pausas tácticas, mejor elección (fast-check); la partida de la IA no se para | Sin head coach |
| P15 | Bandas K en verde sin ensancharlas, con las dos IA usando jugadas | 1.000 partidas por pool |
| P16 | La situación que se ve no usa lo que el jugador no sabe | Tipos de dragón por salir |
| P17 | «Ajustar el plan» cambia palancas sueltas y manda sobre las de la jugada elegida | Elegir una jugada después de ajustar |

### Diseño

- **Cómo salen las tres.** Tres familias fijas. El estado solo decide el nombre y el objetivo: qué foso está vivo o sale antes de la pausa siguiente, y si hay base abierta.
- **Qué mueven.** Cada jugada es un juego de palancas de hoy (`objectives`, `risk`, `tempo`) más pesos sobre las jugadas de `match/composition/plans.ts`, con el efecto multiplicado por la ejecución de E1.

  | Jugada | Palancas | Pesos que suben | Pesos que bajan |
  | --- | --- | --- | --- |
  | Forzar | Objetivo de ese foso, riesgo arriesgado | `objectiveFight`, `engage` | `sidePush` |
  | Aguantar | Ritmo lento, riesgo seguro | — | `fight`, `objectiveFight` |
  | Cambiar de lado | Objetivo del otro foso | `sidePush`, `sidePressure` | `objectiveFight` |

- **Por qué hacen falta los pesos.** Hoy la palanca de objetivos solo suma puntos a **quién gana** el foso (`objectiveBonuses`); cada cuánto se disputa el barón sale de la tasa pro y no la lee. Solo con palancas, «Forzar» no forzaría nada.
- **Aplicar el cambio a mitad.** Ritmo, estrategia y pesos se fijan al crear la partida (`sideContext`, `gamePlans`). La pausa rehace solo esa parte del contexto; la forma del día no se vuelve a tirar.
- **La partida se juega hoy entera** en `match.play` y la pantalla la reproduce. Partirla en tramos es #1664.
- **Qué se ve de las opciones.** Tu situación ahora, con el rango del analista o la palabra del plan 37. Se estima siguiendo desde el estado de la pausa, como en la idea 1. **No hay cifra por jugada:** señalaría la mejor y dejaría de ser una decisión.
- **IA.** El head coach puntúa las tres con reglas (oro, escalado, objetivo, composición) y una tirada según sus Pausas tácticas. No usa la estimación: 120 partidas por opción en cada pausa romperían el presupuesto del año (60 s de CPU).
- **Contra la opción dominante.** P13 lo mide en la calibración, con la misma estimación. Si una domina, se sube su coste, no se quita su efecto.
- **Palancas nuevas del plan 47** (#1661–#1663): cuando lleguen, «Cambiar de lado» usa también split y «Forzar», agrupados. No añaden una cuarta tarjeta.

### Rendimiento

La estimación de una pausa son 120 finales de partida. En la prueba de la idea 1 costó unos 0,5 s de CPU, algo más desde el 15. Se calcula en segundo plano y no bloquea las tarjetas.

### Fuera

Más de dos pausas, pausas a petición, órdenes a un jugador y un tiempo límite para decidir.

## 5. Troceado

Todos en el milestone de la Fase 7.

| # | Issue | Label | Tests | `sim:` |
| --- | --- | --- | --- | --- |
| 1 | [#2210](https://github.com/nbfrodri/riftlegends/issues/2210). `odds`: play on from a key moment with the other outcome | `area:match` | M1–M7, M9, M10 | No |
| 2 | [#2211](https://github.com/nbfrodri/riftlegends/issues/2211). `ui`: how much the key moment weighed | `area:ui` | M8, M11 | No |
| 3 | [#2212](https://github.com/nbfrodri/riftlegends/issues/2212). `competition`: what a series decides in leagues and groups | `area:competition` | S1–S6, S11, S12 | No |
| 4 | [#2213](https://github.com/nbfrodri/riftlegends/issues/2213). `competition`: what a series decides in Swiss, brackets and event slots | `area:competition` | S7–S10 | No |
| 5 | [#2214](https://github.com/nbfrodri/riftlegends/issues/2214). `ui`: what is at stake in the series preview and Home | `area:ui` | S13 | No |
| 6 | [#2215](https://github.com/nbfrodri/riftlegends/issues/2215). `draft`: retry a quick draft against the same rival | `area:draft` | G1–G4, G7 | No |
| 7 | [#2216](https://github.com/nbfrodri/riftlegends/issues/2216). `ui`: compare both draft attempts | `area:ui` | G5, G6, G8 | No |
| 8 | [#1664](https://github.com/nbfrodri/riftlegends/issues/1664). `sim`: three tactical calls at each pause, for the user and the AI | `area:match` | P8–P15, P17 | Sí |
| 9 | [#1666](https://github.com/nbfrodri/riftlegends/issues/1666). `ui`: the three calls in the pause screen | `area:ui` | P16, P17 y V3 del plan 47 | No |

## 6. Orden en la Fase 7

El scouting ya era el primer bloque (usuario, 29-12) y no toca la partida. Las pausas van por la cadena `sim:`. **Pueden abrir la fase a la vez, en dos carriles:**

| Carril | Orden |
| --- | --- |
| Partida (`sim:`, en serie) | #1659 → #1660 → #1664 con el paso 8 → #1308 → #1309 → el resto del plan 47 (#1661–#1663, #1665) |
| Gestión | [Scouting](19-scouting.md#4-troceado): #1637, #1638, #1639, #1640 y #1641 |
| Pantallas | Pasos 1–7 de este plan, cuando haya hueco; #1666 con el paso 9, tras #1664 |

- **#1664 no estaba en la lista del encargo**, pero es la pausa misma: sin él no hay nada que enseñar en #1666.
- Las pausas pasan delante de las tres palancas nuevas porque funcionan con las de hoy.
- Si solo cabe un carril, scouting primero, como estaba decidido.

## 7. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| «Por poco» suena a excusa si sale siempre | Límites altos: en la prueba salió en 16 de 59 mapas |
| Una frase de «Lo que te juegas» resulta falsa | S1 la compara con todas las formas de acabar; ante la duda, abierto |
| Reintentar hasta que salga bien | No da nada; «Antes» es siempre el draft jugado |
| Las jugadas descalibran la partida | Un solo paso `sim:`, pesos neutros por defecto y P15 |

## 8. Decisiones del usuario (29-12-2026)

| # | Decisión |
| --- | --- |
| D1 | «Por poco» sale también cuando ganas, con su frase |
| D2, D3 | Dice una palabra, nunca una cifra, y sale poco: cerca de un mapa de cada cuatro |
| D4 | Al reintentar, el mismo rival y el mismo lado, pero sin repetir sus elecciones de memoria |
| D5 | El reintento no se juega: acaba en la comparación |
| D9 | En la pausa, cada jugada dice en palabras lo que gana y lo que arriesga, sin cifra: señalaría la mejor |
| D10, D11 | Se puede seguir con el plan. Las palancas sueltas van en un desplegable, «Ajustar el plan», cerrado de entrada |
| D12, D13 | Todo al abrir la Fase 7: scouting y pausas a la vez, y las otras tres ideas en los huecos |

Detalles propuestos por el plan, que el usuario verá en las capturas de cada pantalla: se puede reintentar cualquier mapa de la serie (D6); «Lo que te juegas» sale con 10 series o menos por jugar en la fase (D7); si depende de varios partidos, dice «dependes de otros resultados», sin lista (D8).
