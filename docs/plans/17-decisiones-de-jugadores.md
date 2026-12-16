# Plan 17: decisiones de los jugadores ante ofertas, peticiones y contratos

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §7](#7-decisiones-del-usuario-16-12-2026); troceado en [§4](#4-troceado). Issue [#1062](https://github.com/nbfrodri/riftlegends/issues/1062). Es la primera parte del plan 17 (mercado, contratos y offseason); la pantalla del Mercado y sus acciones irán en otra sección de este plan.
- **Fase:** 6.
- **Depende de:** finanzas ([plan 30](30-finanzas.md): contratos, presupuesto, tope de sueldos y reglas de la liga), carrera ([plan 14](14-carrera.md): pretemporada y «Continuar»), segunda temporada ([#1429](https://github.com/nbfrodri/riftlegends/issues/1429)), datos reales ([plan 11](11-datos-reales.md)), persistencia ([plan 13](13-persistencia.md)) y semillas ([plan 05](05-rng-determinismo.md)).
- **Ya decidido y no se reabre:** mercado vivo: la IA ficha, hace ofertas por tus jugadores, paga buyouts y renueva; las ofertas que te llegan se aceptan, rechazan o contraofertan; pagar el buyout fuerza la salida; los movimientos de la IA salen en noticias y mercado (23-11, [plan general](00-plan-general.md#fase-6--jugadores-mercado-y-temporadas)). Al acabar el contrato, agente libre ([IDEA §7](../../IDEA.md#finanzas)). Plazas de importados por liga e idioma de trabajo ([IDEA §7](../../IDEA.md#nacionalidad-e-idioma), 22-11). Las decisiones de la IA se explican con un desglose (pilar 2).

## 1. Objetivo y alcance

Cada jugador decide por sí mismo si acepta una oferta, una renovación o un traspaso, y pide cosas a su club. Decide con **seis factores** que su **personalidad** pesa de forma distinta, y cada decisión trae su **desglose**, como la IA de draft. Los clubes de la IA usan las mismas funciones para fichar entre ellos cada temporada.

| Entra | Queda fuera |
| --- | --- |
| Seis factores y un catálogo de personalidades como datos | La pantalla del Mercado: lista, ficha desplegable o panel lateral (otra sección de este plan) |
| Personalidad de los jugadores reales, estimada y marcada | Dinero, presupuesto y tope de sueldos ([plan 30](30-finanzas.md)) |
| Decisión del jugador ante una oferta, una renovación o varias ofertas siendo agente libre | Efecto de la moral en la partida ([plan 21](00-plan-general.md#fase-7--profundidad-de-gestión), Fase 7) |
| Negociación: oferta, respuesta y contraoferta | Scouting que oculte la personalidad (plan 19) |
| Ofertas de otros clubes por tus jugadores: rechazar, negociar o vender | Regens, retiradas y academia (plan 16) |
| Peticiones del jugador: renovar, salir o jugar más | Noticias del mercado (plan 22): aquí solo los hechos que leerán |
| Fin de contrato y agente libre | |
| Mercado entre clubes de la IA en cada ventana, con bandas de 10 temporadas | |

## Cómo se le explica al jugador

Cada jugador decide por sí mismo. Mira el dinero, las opciones de ganar del equipo, si va a jugar, la región y el idioma, su apego a su club actual y su edad, y su personalidad dice qué le importa más: a un ambicioso le pesa ganar, a un leal su club, a un mercenario el sueldo. Cuando haces una oferta, el jugador responde con su desglose («En contra: sería suplente; A favor: el sueldo y su misma región») y puede pedir más. Si otro club quiere a uno de los tuyos, decides si lo rechazas, negocias o lo vendes; si pagan su buyout, no puedes negarte. Tus jugadores también te piden cosas: renovar, salir o jugar más, y no atenderlos tiene consecuencias.

| Dónde | Qué ve |
| --- | --- |
| Ficha de jugador | Su personalidad con icono y tooltip (qué le importa más), siempre visible |
| Respuesta a una oferta | Acepta, rechaza o pide más, con «A favor» y «En contra» en palabras y una barra corta por factor, como la lectura de la IA de draft |
| Oferta por un jugador tuyo | Club, cantidad, si es buyout, qué opina el jugador y «Rechazar», «Negociar» o «Vender» |
| Peticiones | En Inicio, una lista de lo que piden tus jugadores, con plazo y «Atender» o «Rechazar» |
| Agente libre | Las ofertas que tiene y cuál prefiere, cuando la tuya está entre ellas |
| Guía | Una página nueva, `docs/guia/mercado.md`, al implementar |

Sin números en punto fijo ni signos: los factores se dicen con palabras y barras.

## 2. Lista de tests

### Contratos y contenido (`packages/contracts`, contenido)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | `DECISION_FACTORS` son `money`, `ambition`, `minutes`, `home`, `loyalty` y `stability`, sin repetir | — |
| C2 | `PLAYER_PERSONALITIES` es un catálogo de vectores de pesos enteros por factor, como las personalidades de la IA de draft; cada jugador tiene una | Personalidad desconocida: el esquema la rechaza |
| C3 | La personalidad real se estima con la regla de §3 y va marcada; dos ejecuciones sin red dan los mismos bytes | Jugador con un solo club en su carrera |
| C4 | Añadir la personalidad no cambia ninguna partida; solo cambia `content_version` | Golden de la semilla 42 y de la temporada real |

### Decisión (`packages/core/market`, pura)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | **A igual resto, más sueldo nunca baja la probabilidad de aceptar** (fast-check) | Sueldo en el mínimo de la liga |
| P2 | Lo mismo con cada factor en su sentido: ser titular, equipo mejor, su región o idioma, más años para un veterano (fast-check) | Joven que prefiere contrato corto |
| P3 | **Nunca acepta una oferta que viola las reglas de la liga** (sueldo mínimo, tope, plazas de importados): esas ofertas no llegan al jugador (`league-rule`) | Importado que ya cuenta como residente |
| P4 | **Determinista:** misma semilla, mismo estado y misma oferta dan la misma respuesta; repetir la oferta en la misma ventana no cambia su listón ([P4](#7-decisiones-del-usuario-16-12-2026)) | Reabrir la carrera entre oferta y respuesta |
| P5 | **El desglose suma la decisión:** la suma de los puntos de los factores es la utilidad, y la respuesta sale de compararla con su listón | Todos los factores a cero |
| P6 | La personalidad solo cambia los pesos: dos jugadores iguales con distinta personalidad difieren solo en los factores que pesa distinto | Personalidad equilibrada |
| P7 | Siendo agente libre, elige la oferta con más utilidad; empate, la de más sueldo y después la de su región | Una sola oferta por debajo de su listón: sigue libre |

### Negociación y ofertas (`packages/core/market`, `career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| N1 | Una oferta del usuario recibe aceptar, rechazar o pedir más (la cifra que le haría aceptar), en hasta tres rondas ([P3](#7-decisiones-del-usuario-16-12-2026)) | Tercera ronda: solo aceptar o rechazar |
| N2 | Por un jugador con contrato, primero acepta el club y después el jugador; con buyout pagado, el club no puede negarse, pero el jugador sí | Buyout de un jugador que no quiere irse |
| N3 | Una oferta de otro club por un jugador tuyo admite «Rechazar», «Negociar» (contraoferta) o «Vender»; el jugador dice si quiere irse, con su desglose | Oferta por encima del buyout: se trata como buyout |
| N4 | Rechazar una oferta que el jugador quería hace que pida salir y le cueste más renovar; sin efecto en la partida hasta el plan 21 ([P5](#7-decisiones-del-usuario-16-12-2026)) | Jugador leal: no presiona |
| N5 | Toda oferta respeta el presupuesto y el tope de sueldos del [plan 30](30-finanzas.md) (L1–L3) | Club IA sin presupuesto |
| N6 | Comandos idempotentes por `expectedPosition`; cada paso es un hecho con su desglose; cerrar y reabrir da lo mismo | Cerrar a mitad de una negociación |

### Peticiones y contratos (`packages/core/market`, `career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | Un jugador pide **renovar** cuando le queda la última temporada de contrato y quiere seguir | Quiere irse: no pide renovar |
| R2 | Pide **jugar más** si es suplente durante la parte de la temporada que fije §3 y su factor `minutes` pesa | Suplente por lesión (cuando exista): no cuenta |
| R3 | Pide **salir** tras la presión de N4 o si su utilidad en el club cae bajo su listón | Recién fichado: no pide salir en su primera temporada |
| R4 | Como mucho una petición abierta por jugador, con plazo; sin respuesta al plazo, cuenta como rechazada | Dos motivos a la vez: la de más peso |
| R5 | Al acabar su contrato sin renovar, el jugador pasa a agente libre en la pretemporada (`contract.expired`) | Contrato que acaba con una serie en curso |

### Mercado de la IA y bandas (grupo lento)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M1 | En cada ventana, cada club de la IA detecta sus huecos (posición débil, plantilla corta) y ofrece con las mismas funciones | Club sin huecos: no ficha |
| M2 | Ninguna plantilla queda por debajo del mínimo de su liga ni por encima del máximo al cerrar una ventana | Liga con muchos agentes libres |
| M3 | Mismo resultado con la misma semilla, con o sin cerrar la app entre días | Ventana que cruza una parada |
| M4 | **Bandas:** 10 temporadas con varias semillas; parte de jugadores que cambian de club por año, edad de los fichajes, importados por liga y agentes libres sin club, dentro de bandas realistas fijadas con datos de Leaguepedia | Contenido ficticio |

### UI (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | La respuesta a una oferta muestra «A favor» y «En contra» con palabras y barras, sin cifras en punto fijo ni signos | ES y EN; lector de pantalla |
| U2 | Diálogo de oferta recibida con «Rechazar», «Negociar» y «Vender»; el buyout desactiva «Rechazar» con el motivo | Varias ofertas el mismo día |
| U3 | Lista de peticiones en Inicio con plazo y acciones | Sin peticiones: no sale |
| U4 | Cabe a 1280×720 sin scroll de página; capturas visuales; E2E de renovar, recibir una oferta y vender | |

## 3. Diseño

### Factores

Cada factor puntúa la oferta frente a seguir como está (su contrato y club actuales). Enteros, con desglose.

| Factor | Qué compara | Ejemplo en el desglose |
| --- | --- | --- |
| `money` | Sueldo anual y años, frente al actual y a su valor de mercado ([plan 30 §8](30-finanzas.md#8-ampliación-valor-de-mercado-y-precio-de-traspaso-1670)) | «A favor: cobraría bastante más» |
| `ambition` | Nivel del equipo y sus opciones de títulos e internacionales | «A favor: equipo candidato a Worlds» |
| `minutes` | Titular o suplente en su posición, por el nivel de quien ya está | «En contra: sería suplente» |
| `home` | Región, idioma de trabajo e importado o no | «A favor: su misma región» |
| `loyalty` | Años en su club actual y trato recibido (peticiones atendidas) | «En contra: lleva cinco años en su club» |
| `stability` | Años de contrato según su edad: el veterano quiere más, el joven menos | «A favor: contrato largo» |

### Personalidades

Vectores de pesos como datos, como las de la IA de draft. Propuesta inicial (los pesos se calibran con M4):

| Personalidad | Pesa más |
| --- | --- |
| Ambicioso | `ambition` |
| Leal | `loyalty` |
| Mercenario | `money` |
| Casero | `home` |
| Competidor | `minutes` |
| Equilibrado | Todos igual |

**Jugadores reales** (C3): desde su historial en Leaguepedia. Muchos años en un club, Leal; muchos cambios de club, Mercenario; nunca fuera de su región, Casero; clubes cada vez mejores, Ambicioso. Sin señal clara, por semilla entre Equilibrado y Competidor. Todo marcado como estimado.

### Decisión

```
utilidad  = Σ peso(personalidad, factor) × puntos(factor, oferta, situación)
acepta    si utilidad ≥ listón
```

- **Listón:** el del jugador más un margen oculto, fijo en cada ventana ([P4](#7-decisiones-del-usuario-16-12-2026)). Sale de un flujo de RNG propio (`market`, derivado de semilla, temporada, jugador y club), así que repetir la misma oferta da la misma respuesta.
- **Pedir más:** el jugador dice la cifra de sueldo que haría la utilidad igual al listón con el resto igual. Si no existe (p. ej. no quiere ser suplente a ningún precio), lo dice.
- **Reglas de la liga:** una oferta ilegal no llega a decidirse (P3).

### Peticiones

| Petición | Cuándo | Si se atiende | Si se rechaza |
| --- | --- | --- | --- |
| Renovar | Última temporada de contrato | Abre la negociación | Más probable que se vaya libre |
| Jugar más | Suplente más de la mitad del split | Pasa a titular | Baja su `loyalty` |
| Salir | Tras N4, o si su utilidad cae bajo el listón | Se pone a la venta | Le cuesta más renovar y la petición vuelve en la siguiente ventana |

### Ventanas y mercado de la IA

- **Ventanas:** en la offseason y entre splits ([P6](#7-decisiones-del-usuario-16-12-2026)). En cada una, los clubes de la IA buscan huecos y ofertan por orden de necesidad; cada oferta pasa por el club dueño y por el jugador con estas funciones.
- **Agentes libres:** al abrir la ventana, cada uno elige entre sus ofertas (P7).

### Hechos y estado

| Hecho | Campos |
| --- | --- |
| `market.offerMade` | `offerId`, `from`, `to`, `player`, `fee`, `salary`, `years`, `buyout` |
| `market.offerAnswered` | `offerId`, `by` (`club` o `player`), `answer` (`accept`, `reject`, `counter`), `ask?`, `components` |
| `market.transferred` | `player`, `from`, `to`, `fee` |
| `contract.renewed`, `contract.expired` | `player`, `team`, contrato |
| `player.requested`, `player.requestResolved` | `player`, `kind`, `until`, `answer` |

- Claves con nombre y forma canónica ([plan 04](../archive/plans/04-contratos-ipc.md)). El dinero de cada traspaso lo apunta el [plan 30](30-finanzas.md) (`finance.moved`) en el mismo bloque de hechos.
- **`SIM_VERSION` y goldens:** sin cambios. Cambiar de plantilla cambia las partidas siguientes, pero no las reglas.
- **Tamaño:** el mercado de la IA añade hechos cada ventana; se mide con `season-size.bench` (64 MB por año real).

## 4. Troceado

Issues del milestone de la Fase 6, en el tablero, cada uno con su label `area:*`.

| # | Issue | Tests |
| --- | --- | --- |
| 1 | [#1614](https://github.com/nbfrodri/riftlegends/issues/1614) `feat(contracts)`: decision factors and player personalities | C1, C2 |
| 2 | [#1615](https://github.com/nbfrodri/riftlegends/issues/1615) `data`: estimated personalities of real players | C3, C4 |
| 3 | [#1616](https://github.com/nbfrodri/riftlegends/issues/1616) `feat(core)`: player decision with its breakdown | P1–P7 |
| 4 | [#1617](https://github.com/nbfrodri/riftlegends/issues/1617) `feat(career)`: offers, negotiation and buyouts | N1–N6 (tras el plan 30, paso 4) |
| 5 | [#1618](https://github.com/nbfrodri/riftlegends/issues/1618) `feat(career)`: player requests, contract end and free agency | R1–R5 |
| 6 | [#1619](https://github.com/nbfrodri/riftlegends/issues/1619) `feat(core)`: AI clubs trade in each window | M1–M3 |
| 7 | [#1620](https://github.com/nbfrodri/riftlegends/issues/1620) `feat(desktop)`: answer breakdown, received offers and requests | U1–U4 |
| 8 | [#1624](https://github.com/nbfrodri/riftlegends/issues/1624) `test(calibration)`: transfer bands over 10 seasons | M4 |

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Personalidades reales estimadas con poca señal | Marcadas como estimadas; sin señal, por semilla |
| Mercado de la IA demasiado quieto o demasiado loco | Bandas M4 con datos reales de cambios de club por año |
| El tamaño de la carrera crece con los hechos de cada oferta | Solo las ofertas que llegan a responderse dejan hecho; se mide con el bench semanal |
| La presión del jugador sin moral aún no tiene efecto en la partida | [P5](#7-decisiones-del-usuario-16-12-2026): hasta el plan 21, efecto solo en peticiones y renovaciones |

## 6. Qué cambia en otros planes

- [Plan 30](30-finanzas.md): el director deportivo negocia con estas funciones.
- [Plan 14](14-carrera.md): «Continuar» para en las ofertas por tus jugadores y en las peticiones con plazo.
- Plan 21 (moral, Fase 7): leerá la presión y las peticiones rechazadas.
- Ampliación [química con el staff y el manager](21-quimica-con-staff-y-manager.md) (G5, G7, #1777): «trato recibido» de `loyalty` es la confianza del jugador en su manager, y una oferta de un manager en quien confía suma «Conoce al manager».

## 7. Decisiones del usuario (16-12-2026)

Todas las recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| P1 | ¿Se ve la personalidad? | **Siempre**, en la ficha, como la naturaleza; el scouting puede ocultarla después |
| P2 | ¿De dónde sale la de los jugadores reales? | **De su historial en Leaguepedia** (años en el club, cambios, regiones), marcada como estimada |
| P3 | ¿Cómo se negocia? | **Hasta tres rondas**: ofreces, el jugador acepta, rechaza o dice cuánto pide, y vuelves a ofrecer |
| P4 | ¿Hay azar en la decisión? | **Listón con un margen oculto** por jugador, fijo en cada ventana: repetir la oferta no cambia nada |
| P5 | ¿Qué pasa si rechazas una oferta que el jugador quería? | **Pide salir y le cuesta más renovar**; la moral llega con el plan 21 |
| P6 | ¿Cuándo hay ventanas de fichajes? | **En la offseason y entre splits** (propuesta del 21-11) |
