# Plan 17: decisiones de los jugadores ante ofertas, peticiones y contratos

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §7](#7-decisiones-del-usuario-16-12-2026); troceado en [§4](#4-troceado). Hechos #1614–#1620, #1980 y #2052; sigue #1624. El [calendario de las ventanas](#calendario-de-las-ventanas) (petición del usuario del 16-12) tiene sus decisiones P7–P9 en §7; hechos #1740–#1743. Issue [#1062](https://github.com/nbfrodri/riftlegends/issues/1062). Es la primera parte del plan 17 (mercado, contratos y offseason); la pantalla del Mercado y sus acciones van en su [ampliación](17-mercado.md).
- **Fase:** 6.
- **Depende de:** finanzas ([plan 30](30-finanzas.md): contratos, presupuesto, tope de sueldos y reglas de la liga), carrera ([plan 14](14-carrera.md): pretemporada y «Continuar»), segunda temporada ([#1429](https://github.com/nbfrodri/riftlegends/issues/1429)), datos reales ([plan 11](11-datos-reales.md)), persistencia ([plan 13](13-persistencia.md)) y semillas ([plan 05](05-rng-determinismo.md)).
- **Ya decidido y no se reabre:** mercado vivo: la IA ficha, hace ofertas por tus jugadores, paga buyouts y renueva; las ofertas que te llegan se aceptan, rechazan o contraofertan; pagar el buyout fuerza la salida; los movimientos de la IA salen en noticias y mercado (23-11, [plan general](00-plan-general.md#fase-6--jugadores-mercado-y-temporadas)). Al acabar el contrato, agente libre ([IDEA §7](../../IDEA.md#finanzas)). Plazas de importados por liga e idioma de trabajo ([IDEA §7](../../IDEA.md#nacionalidad-e-idioma), 22-11). Las decisiones de la IA se explican con un desglose (pilar 2).

## 1. Objetivo y alcance

Cada jugador decide por sí mismo si acepta una oferta, una renovación o un traspaso, y pide cosas a su club. Decide con **seis factores** que su **personalidad** pesa de forma distinta, y cada decisión trae su **desglose**, como la IA de draft. Los clubes de la IA usan las mismas funciones para fichar entre ellos cada temporada.

| Entra | Queda fuera |
| --- | --- |
| Seis factores y un catálogo de personalidades como datos | La pantalla del Mercado ([ampliación](17-mercado.md)) |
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
| P3 | **Nunca acepta una oferta que viola las reglas de la liga** (sueldo mínimo, tope, tamaño de plantilla): esas ofertas no llegan al jugador (`league-rule`). Las plazas de importado limitan a los titulares, no la plantilla ([D6](17-mercado.md#7-decisiones-del-usuario-21-12-2026)) | Importado que ya cuenta como residente |
| P4 | **Determinista:** misma semilla, mismo estado y misma oferta dan la misma respuesta; repetir la oferta en la misma ventana no cambia su listón ([P4](#7-decisiones-del-usuario-16-12-2026)) | Reabrir la carrera entre oferta y respuesta |
| P5 | **El desglose suma la decisión:** la suma de los puntos de los factores es la utilidad, y la respuesta sale de compararla con su listón | Todos los factores a cero |
| P6 | La personalidad solo cambia los pesos: dos jugadores iguales con distinta personalidad difieren solo en los factores que pesa distinto | Personalidad equilibrada |
| P7 | Siendo agente libre, elige la oferta con más utilidad; empate, la de más sueldo y después la de su región | Una sola oferta por debajo de su listón: sigue libre |

### Negociación y ofertas (`packages/core/market`, `career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| N1 | Una oferta del usuario recibe aceptar, rechazar o pedir más (la cifra que le haría aceptar), en hasta tres rondas ([P3](#7-decisiones-del-usuario-16-12-2026)) | Tercera ronda: solo aceptar o rechazar |
| N2 | Por un jugador con contrato, primero acepta el club y después el jugador; con buyout pagado, el club no puede negarse, pero el jugador sí. Excepción: el único de su posición no sale, ni vendido ni por cláusula, si su club no tiene tiempo o a quién fichar para sustituirle (24-12) | Buyout de un jugador que no quiere irse; dos compras seguidas al mismo club |
| N3 | Una oferta de otro club por un jugador tuyo admite «Rechazar», «Negociar» (contraoferta) o «Vender»; el jugador dice si quiere irse, con su desglose | Oferta por encima del buyout: se trata como buyout |
| N4 | Rechazar una oferta que el jugador quería hace que pida salir y le cueste más renovar; sin efecto en la partida hasta el plan 21 ([P5](#7-decisiones-del-usuario-16-12-2026)). Dejarla caducar sin responder cuenta como rechazarla, igual que en R4 | Jugador leal: no presiona |
| N5 | Toda oferta respeta el presupuesto y el tope de sueldos del [plan 30](30-finanzas.md) (L1–L3) | Club IA sin presupuesto |
| N6 | Comandos idempotentes por `expectedPosition`; cada paso es un hecho con su desglose; cerrar y reabrir da lo mismo | Cerrar a mitad de una negociación |

### Peticiones y contratos (`packages/core/market`, `career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | Un jugador pide **renovar** cuando quiere seguir y está en su última temporada o cumple D5 del plan 49 | Quiere irse: no pide renovar |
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

### Ventanas (`packages/core/market`, `career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| W1 | Las ventanas de cada liga **salen de sus formatos**, sin fechas escritas a mano: la de la offseason abre el tercer martes de noviembre (o el día siguiente a la parada final, si es después) y cierra `rosterLockDays` antes de la primera fase de la liga; cada ventana entre splits abre el día siguiente al final de un split y cierra igual antes del siguiente | Formato personalizado; dos splits con 3 días o menos entre ellos: sin ventana |
| W2 | Fuera de una ventana no se puede fichar a un agente libre, traspasar, pagar un buyout ni rescindir (`window-closed`); **renovar se puede siempre** | Oferta hecha el último día y sin responder: caduca al cerrar (`expired`) |
| W3 | Un equipo en un internacional no cambia su plantilla desde `rosterLockDays` antes de su primera serie allí hasta que queda eliminado | Eliminado en el play-in con la ventana de su liga abierta |
| W4 | La IA actúa el día que abre la ventana, cada 7 días y el día que cierra; cerrar y reabrir a mitad de ventana da lo mismo | Ventana de menos de una semana |
| W5 | Al cerrar, toda plantilla de la IA cumple el mínimo de su liga: ficha al mejor agente libre que pueda pagar | Liga sin agentes libres suficientes |
| W6 | «Continuar» llega a los días de mercado aunque no haya series y para según [P8 y P9](#7-decisiones-del-usuario-16-12-2026) | Ventana que abre el mismo día que una serie |
| W7 | Los días de la offseason anteriores al 1 de enero son días negativos de la temporada nueva; fecha, edad y contratos los leen bien ([P7](#7-decisiones-del-usuario-16-12-2026)) | Año bisiesto |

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
| `loyalty` | Años en su club actual, también los reales de antes de la carrera, con un tope ([#2052](#4-troceado)), y trato recibido (peticiones atendidas) | «En contra: lleva cinco años en su club» |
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

**Jugadores reales** (C3): desde su historial en Leaguepedia. Muchos años en un club, Leal; muchos cambios de club, Mercenario; clubes cada vez mejores, Ambicioso; nunca fuera de su región, Casero. Sin señal clara, por semilla entre Equilibrado y Competidor. Todo marcado como estimado.

### Decisión

```
utilidad  = Σ peso(personalidad, factor) × puntos(factor, oferta, situación)
acepta    si utilidad ≥ listón
```

- **Listón:** el del jugador más un margen oculto, fijo en cada ventana ([P4](#7-decisiones-del-usuario-16-12-2026)). Sale de un flujo de RNG propio (`market`, derivado de semilla, temporada, jugador y club), así que repetir la misma oferta da la misma respuesta.
- **Pedir más:** el jugador dice la cifra de sueldo que haría la utilidad igual al listón con el resto igual. Si no existe (p. ej. no quiere ser suplente a ningún precio), lo dice. Fuera de ventana, una renovación usa el listón de la última que abrió.
- **Reglas de la liga:** una oferta ilegal no llega a decidirse (P3).

### Peticiones

| Petición | Cuándo | Si se atiende | Si se rechaza |
| --- | --- | --- | --- |
| Renovar | Última temporada o renovación anticipada del Mercenario (D5 del plan 49) | Firma la renovación | Más probable que se vaya libre |
| Jugar más | Suplente que se pierde más de la mitad de las series (un tercio para el Competidor) | Pasa a titular | Baja su `loyalty` |
| Salir | Tras N4, o si su utilidad cae bajo el listón | Se pone a la venta | Le cuesta más renovar y la petición vuelve en la siguiente ventana |

### Ventanas y mercado de la IA

- **Ventanas:** en la offseason y entre splits ([P6](#7-decisiones-del-usuario-16-12-2026)); fechas en el [calendario](#calendario-de-las-ventanas). En cada una, los clubes de la IA buscan huecos y ofertan por orden de necesidad; cada oferta pasa por el club dueño y por el jugador con estas funciones.
- **Agentes libres:** al abrir la ventana, cada uno elige entre sus ofertas (P7).

### Calendario de las ventanas

**Decidido** ([P7–P9](#7-decisiones-del-usuario-16-12-2026)): una ventana global en la offseason, con las fechas reales de noviembre, y una por cada hueco entre splits de cada liga. Todas cierran 3 días (72 h) antes de la fase siguiente, que es el bloqueo de plantilla. Las fechas no se escriben a mano: salen de los formatos, así que un formato personalizado también tiene sus ventanas.

**Lo real** (temporadas 2025 y 2026):

| Regla | Fuente |
| --- | --- |
| Todos los contratos acaban el mismo día: el lunes anterior al tercer martes de noviembre, 23:59 UTC (17-11-2025, 16-11-2026) | [Reglamento LEC 2025](https://cdn.sanity.io/files/dsfx7636/news_live/4e1b1ac22cbf1429fd81b44c689f094de452b7f6.pdf), definiciones; [Sheep Esports](https://www.sheepesports.com/articles/lol-all-lec-free-agents-players-and-coaches/en) |
| La agencia libre abre a la vez en todas las regiones, el tercer martes de noviembre a las 00:00 UTC (18-11-2025, 17-11-2026) | Reglamento LEC 2025, definiciones; [LCK, Sheep Esports](https://www.sheepesports.com/articles/lol-all-lck-free-agents-players-and-coaches-in-november-2025/en) |
| LEC: se ficha hasta el cierre de su ventana (21-08-2025); desde ahí hasta noviembre nadie que jugó el split se compromete con otro club. **Renovar se puede siempre** | Reglamento LEC 2025, 3.7.1, 3.7.5 y 3.8.2 |
| LEC: un cambio de plantilla se pide 72 h antes de la semana de competición; para los playoffs, 72 h antes, y queda fija hasta el final del split | Reglamento LEC 2025, 3.4.8 |
| LCK: plantillas declaradas por tramo (Cup, rondas 1–2 y rondas 3–4); la liga puede bloquear el traspaso de un jugador inscrito en un internacional | [Inven Global (2026)](https://www.invenglobal.com/articles/20340/lck-reveals-2026-regular-season-rosters-as-brion-and-drx-rebrand), [Inven Global (reglas)](https://www.invenglobal.com/articles/23470/lck-revises-regulations-ahead-of-regular-season-round-3) |
| Cesiones entre equipos de primera división, prohibidas | [Política de cesiones de Riot (RFT)](https://rft.gg/news/loan-policy-in-the-lol-esports-ecosystem-explained) |
| Entre splits se mueve poco: cero cambios en la LCS 2026 y una docena en la LEC entre Spring y Summer | [LCS, Sheep Esports](https://www.sheepesports.com/us/articles/lcs-reports-first-zero-roster-changes-between-splits-in-13-year-history/en), [LEC, Sheep Esports](https://www.sheepesports.com/us/articles/all-lec-roster-moves-before-summer/en) |
| LPL, LCS, CBLOL y LCP: no se encontraron fechas oficiales de sus ventanas entre splits; comparten el fin de contrato y la ventana de noviembre | — |

**Fechas en el juego** con los formatos reales de 2026 (año no bisiesto; el día 0 es el 1 de enero, [plan 12](12-formatos-de-competicion.md)):

| Liga | Offseason | Entre splits 1 | Entre splits 2 |
| --- | --- | --- | --- |
| LCK | 17-11 → 10-1 | 4-3 → 28-3 | 17-6 → 25-7 |
| LPL | 17-11 → 10-1 | 11-3 → 31-3 | 17-6 → 18-7 |
| LEC | 17-11 → 13-1 | 4-3 → 24-3 | 10-6 → 20-7 |
| LCS | 17-11 → 20-1 | 4-3 → 31-3 | 17-6 → 21-7 |
| CBLOL | 17-11 → 13-1 | 4-3 → 24-3 | 10-6 → 21-7 |
| LCP | 17-11 → 12-1 | 4-3 → 31-3 | 10-6 → 21-7 |

El bloqueo se cuenta desde la primera serie de cada fase, no desde el inicio de su semana (#2246).

La offseason dura de 7 a 9 semanas, como la real (el 17-11 se retrasa si la final de Worlds del calendario cae después). Las de entre splits, de 2 a 5 semanas; la segunda incluye el MSI, y los equipos que lo juegan tienen la plantilla fija mientras sigan en él (W3). Desde el cierre de la última ventana hasta noviembre no se ficha.

| Qué | Dentro de una ventana | Fuera |
| --- | --- | --- |
| Fichar a un agente libre | Sí | No |
| Traspaso o buyout | Sí | No |
| Rescindir un contrato | Sí | No |
| Renovar | Sí | Sí |
| Cesión | No: prohibida entre primeras divisiones y aún no hay academias (plan 16) | No |
| Elegir titulares dentro de la plantilla | Siempre: no es un fichaje | Siempre |

- **Datos:** `rosterLockDays` (3 por defecto) va con las reglas de cada liga del [plan 30](30-finanzas.md) (C2). La apertura de noviembre es una regla común: el tercer martes de noviembre, y los contratos acaban el día antes.
- **Pretemporada antes del 1 de enero:** `career.nextSeason` sigue en la parada final, y la temporada nueva empieza en la apertura de la ventana con días negativos (−45 es el 17-11). **La primera temporada empieza el día −1:** su contenido ya trae las plantillas firmadas para ese año, así que abrirla en noviembre repetiría una offseason que ya pasó. Respeta el orden H1 del plan de regens y retiradas ([#1685](https://github.com/nbfrodri/riftlegends/pull/1685)): retiradas y regens, después la apertura (los contratos acaban, R5) y la evolución (plan 16).
- **Días sin series:** la carrera se detiene en cada día de mercado sin series (apertura, rondas semanales y cierre) antes de su ronda, así que el usuario puede actuar en él. «Continuar» los pasa solo mientras no haya una parada.
- **IA:** el día de apertura, primero los contratos acaban (R5), después la parada «Mercado» deja ofrecer al usuario, luego ofertan los clubes de la IA y al final los agentes libres eligen (P7), [por este orden](17-mercado.md#cuándo-responden); después, una ronda cada 7 días y otra el día del cierre, que completa las plantillas cortas (W5). Entre splits solo ficha con un hueco real, para quedar en las bandas de M4.
- **Hechos:** abrir y cerrar no dejan hechos propios: se calculan desde los formatos y el día. Lo que se guarda es el día sin series al que llega la carrera, `career.dayReached { day }`; sin él, al reabrir volvería a la última serie. Una oferta sin responder al cerrar deja `market.offerAnswered` con `answer: "expired"`.
- **Paradas** ([plan 14](14-carrera.md#avance-continuar-y-sus-paradas)): una parada nueva, «Mercado», al abrir cada ventana, con quién queda libre, tus contratos que acaban y tu presupuesto; después solo para cuando algo te toca (P8). «Último día del mercado» solo con negociaciones abiertas o la plantilla bajo el mínimo, y con menos del mínimo «Continuar» no pasa del cierre y dice el motivo (P9).

### Hechos y estado

| Hecho | Campos |
| --- | --- |
| `market.offerMade` | `offerId`, `from`, `to`, `player` (o `staff` y `post`), `kind`, `round`, `fee`, `salary`, `years`, `buyout` |
| `market.offerAnswered` | `offerId`, `by` (`club`, `player` o `staff`), `answer` (`accept`, `reject`, `counter`, `interested`, `expired`, `withdrawn`), `ask?`, `components?` |
| `market.transferred` | `player`, `from`, `to`, `fee`. Fichar a un libre va sin `from`; quedarse sin club, sin `to` |
| `contract.renewed` | `player` (o `staff`), `team`, contrato |
| `contract.expired` | `player` (o `staff`), `team` |
| `player.requested` | `player`, `kind` (`renew`, `minutes`, `leave`), `until`, `components` |
| `player.requestResolved` | `player`, `kind`, `answer` (`accept`, `reject`, `expired`, `withdrawn`) |
| `market.listed` | `player`, `listed` |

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
| 4 | [#1617](https://github.com/nbfrodri/riftlegends/issues/1617) `feat(career)`: offers, negotiation and buyouts | N1–N6 (tras 3, 9, #1609, #1611, #1612, #1613 y #1675) |
| 5 | [#1618](https://github.com/nbfrodri/riftlegends/issues/1618) `feat(career)`: player requests, contract end and free agency | R1–R5 |
| 6 | [#1619](https://github.com/nbfrodri/riftlegends/issues/1619) `feat(core)`: AI clubs trade in each window | M1–M3 |
| 7 | [#1620](https://github.com/nbfrodri/riftlegends/issues/1620) `feat(desktop)`: answer breakdown, received offers and requests | U1–U4 (tras 4, 5 y #1885) |
| 8 | [#1624](https://github.com/nbfrodri/riftlegends/issues/1624) `test(calibration)`: transfer bands over 10 seasons | M4 (tras 6, 11 y #1623; se repite tras #1693) |
| 9 | [#1740](https://github.com/nbfrodri/riftlegends/issues/1740) `feat(core)`: transfer windows from league formats | W1–W3 (tras #1608, #1609) |
| 10 | [#1741](https://github.com/nbfrodri/riftlegends/issues/1741) `feat(career)`: offseason before January and market days in Continuar | W6, W7 (tras 9, #1618 y #1432; #1693 se inserta después) |
| 11 | [#1742](https://github.com/nbfrodri/riftlegends/issues/1742) `feat(core)`: AI market rounds and minimum roster at window close | W4, W5 (tras 6, 9 y 10) |
| 12 | [#1743](https://github.com/nbfrodri/riftlegends/issues/1743) `feat(desktop)`: market and last-day stops in Continuar | Paradas P8 y P9 (tras 7, 10, 11 y #1886) |

**Hecho en #1614.** Factores y catálogo `PLAYER_PERSONALITIES` en contratos. Los jugadores ficticios reciben la suya por semilla (ámbito 17) y entra en `CONTENT_VERSION`; los reales, «balanced» hasta #1615. Esquema v17 (carrera congelada `schema-v16.sql`): una copia del contenido sin personalidades se lee como «balanced» y el fichero solo sube de esquema.

**Hecho en #1615.** El pipeline da a cada jugador real de las seis ligas su personalidad y la marca en `estimated`. La primera señal que se cumple decide, en este orden ([decisión del usuario, 23-12](../decisions/README.md#producto-y-alcance)):

| Señal | Umbral |
| --- | --- |
| Leal | 5 años conocidos seguidos en un club; un cambio de nombre del club o un paso por su academia no cuentan como cambio |
| Mercenario | 6 cambios de club o más, también en ligas menores (con 4 lo era el 41 %) |
| Ambicioso | Cada club con tantas finales o más que el anterior, y el último con más que el primero |
| Casero | 5 años compitiendo o más, todos en la región de su nacionalidad |
| Sin señal | Equilibrado o Competidor, según su id |

- **Reparto (385 jugadores, #1980):** Equilibrado 82, Competidor 71, Casero 69, Mercenario 66, Leal 53 y Ambicioso 44.
- **Clubes conocidos (#1980):** el 99,7 % de los años anteriores (2.128 de 2.135), de todas las ligas oficiales desde 2011; con #1615 era el 61 %. Los otros 7 constan como desconocidos con su motivo: seis solo jugaron en equipos montados para un evento y uno figura sin equipo.
- **Qué es un cambio de club:** la academia de un club es el mismo club, igual que un cambio de nombre. Si otra organización se queda con el club y su plantilla (de Rogue a NAVI), tampoco es un cambio. Dos clubes que se fusionaron cuentan como dos hasta la fusión.
- «Clubes cada vez mejores» se mide por las finales que jugó en ellos.
- Las carreras ya creadas no cambian. Las segundas divisiones aún no llevan personalidad.
- Umbrales y fuentes: [README del pipeline](../../tools/data-pipeline/README.md#jugadores-y-equipos).

**Hecho en #1617.** Ofertar, renovar, retirar y responder (`market.offer`, `market.withdraw`, `market.answer`), en `packages/core/career/`. Aún no hay pantalla que los use.

- **Oferta:** la misma función para cualquier club (`sendOffer` en `negotiation.ts`), también para los de la IA (#1619). Comprueba la ventana de los dos clubes (W2, W3) y los límites del comprador (N5) antes de crear ningún hecho.
- **Rondas:** tres por club, jugador y ventana, entre el club y el jugador. Retirar una oferta gasta su ronda. Un acuerdo cierra la negociación: ese club no vuelve a negociar con él, ni para renovarle, hasta su próxima ventana.
- **Renovar:** el contrato nuevo dura al menos lo que le queda al actual y, si acaba esta temporada, al menos una más (#1618). Es la misma regla para el staff y para la IA (`isShortRenewal`). A quien tiene contrato en vigor como staff no se le ofrece jugar ([plan 30](30-finanzas.md)).
- **Agente libre:** elige el siguiente día de mercado, antes de jugar el día (`market-rounds.ts`). Ese día compara todas las ofertas que le interesan, también las de ligas cuyo mercado no se mueve ese día. Usa el sueldo justo de la liga donde empezó la carrera, igual para todas sus ofertas.
- **Oferta por un jugador tuyo:** al negociar, el club de la IA paga hasta el precio del jugador o lo que ya ofrecía, lo que sea mayor; si no le llega el presupuesto, vuelve con todo lo que tiene. En la tercera ronda solo queda vender o rechazar. Una cláusula pagada no se rechaza ni se evita renovando; sin respuesta, el jugador decide el siguiente día de mercado o, si llega antes, el día en que cierra la ventana de uno de los dos clubes.
- **N4:** el jugador al que le niegas una salida que quería, o cuya oferta dejas caducar, pide más por renovar (+10 en el listón, a calibrar en #1624), hasta que renueva o se va.
- **Estado:** `market`, con las negociaciones de la temporada, los jugadores a disgusto y la temporada en que llegó cada fichaje. Una carrera anterior abre con el mercado vacío. Las negociaciones terminan con la temporada.
- **El club del usuario** puede quedarse sin una posición durante la ventana, pero no pasar así de su último día (#1743). Los de la IA se completan solos (#1742).

**Hecho en #1618.** Peticiones y fin de los contratos, en `requests.ts`, `request-wishes.ts`, `request-thresholds.ts` y `contract-end.ts` (`packages/core/career/`).

- **En pantalla:** «Continuar» para el día en que alguien pide algo e Inicio dice quién, qué y hasta cuándo.
- **Cuándo piden:** al abrir cada ventana de la liga del usuario y, tras N4, en el acto. Tienen 28 días de plazo. En la primera pretemporada de la carrera no pide nadie.
- **Qué ventana toca:** `market.askedWindow` guarda la última en la que ya pidieron. Así da igual que se abra en un día sin series, que el día se juegue por partes o que lo cierre tu serie. Las ventanas que se abrieron antes de llegar tú al club no cuentan.
- **Qué piden:** salir va antes que lo demás. Entre renovar y jugar más, lo que más pese en su personalidad; a igualdad, renovar. Renovar se pide una vez por temporada. Los umbrales por personalidad están en el [plan 49](49-personalidad.md#2-lista-de-tests).
- **R3:** quiere irse quien, si estuviera libre, no aceptaría su club con su sueldo actual, contando su apego y el trato recibido. Con el contenido real y sueldos justos, al empezar no le pasa a nadie: hacen falta un sueldo atrasado, peticiones negadas o N4.
- **Atender (`market.answerRequest`):** solo la de salir se acepta con el comando, y pone al jugador en venta. La de renovar se cumple al renovar y la de jugar más, al ser titular, así que no se puede prometer y no cumplir. La alineación llega con #1705.
- **Rechazar o no responder:** resta 1 a su apego (atender suma 1); si pedía salir, queda además a disgusto. Al terminar la temporada, lo que siga abierto cuenta como rechazado salvo la renovación anticipada de D5 aún en plazo. Si cambia de club, o el usuario deja el suyo, la petición se retira sin castigo. Si le despiden, en el acto, también a mitad de un día.
- **Orden en `career.nextSeason`:** caducan ofertas y peticiones, acaban los contratos, el usuario oferta en la pretemporada y los libres eligen el primer día de mercado.
- **Fin del contrato:** los clubes de la IA renuevan o los pierden (#1619). En el club del usuario queda libre quien tiene relevo con contrato en su posición; si la dejaría vacía, sigue un año más con el mismo sueldo (#1886).
- **Carreras de #1613** con contratos acabados: la misma regla en su siguiente pretemporada.
- **Estado:** `requests`, `askedWindow`, `listed` y `treatment` dentro de `market`, en el mismo esquema v24. Un fichero v24 sin ellos abre igual.
- **Staff:** sus contratos no acaban hasta #1945.

**Hecho en #1619 y #1742.** El mercado de los clubes de la IA, en `market-ai.ts`, `market-shortlist.ts`, `market-talks.ts`, `market-squads.ts`, `market-renewals.ts` y `market-last-resort.ts` (`packages/core/career/`), con el desglose en `club-ai/signing.ts`.

- **Orden de cada día de mercado:** ofertan los clubes de la IA, del que más lo necesita al que menos; después contestan los agentes libres y los jugadores con cláusula pagada; al final, quien no puede fichar mañana completa su plantilla. Sin azar: a igualdad, por nivel y nombre. Todo sale del estado, así que cerrar la app no cambia nada.
- **A por quién va (M1):** primero, un hueco. Sin huecos y solo en la offseason, un titular por debajo del nivel del equipo (Comprador, 3 puntos o más; Ahorrador, 7; el resto, 5, desde #1763), si llega alguien mejor por más de 2 que sería titular. Entre splits solo mueve un hueco (W4).
- **Desglose:** necesidad, nivel, potencial por edad, experiencia, coste, si está en venta y años de contrato, con los pesos del perfil de su manager. Va en el hecho, en `decision` (`market.offerMade`, también cuando el club sube su oferta, y `contract.renewed`), con los puntos por factor.
- **Lo que sabe la IA:** valora a los jugadores de otros por el centro del rango que da su analista. Nunca por el valor exacto.
- **Plantilla mínima (M2, N2, W5):** ningún club pierde, vendido o por cláusula, al único de una posición si mañana no puede fichar o no podría pagar a nadie. Tampoco se ficha a alguien si fuera del comprador quedarían menos jugadores de esa posición que clubes: con el contenido real, nadie puede juntar más de 17 tops. Quien trabaja como staff no cuenta. Las dos cosas se rechazan con `roster-minimum` y la posición, también en la previsión. Vale para todos, compre quien compre, y se mira otra vez al cerrar el trato. Quien se va por una cláusula ya pagada no cuenta (`market-cover.ts`).
- **Completar la plantilla:** un club de la IA ficha al mejor que pueda pagar el último día en que puede, por cierre o por un internacional. Ese día no espera la respuesta del usuario: retira su oferta. Sin nadie en la posición, paga lo que le piden en vez de probar otra duración.
- **Último recurso** (`market-last-resort.ts`): si aun así no va nadie, ficha al mejor libre de la posición, un año y por el sueldo mínimo de su liga. No cuentan lo que él contestaría, las rondas gastadas, el dinero, el tamaño de la plantilla ni si ya cambió de club ese año. Sin libres, se lleva a un suplente de otro club de la IA, nunca a su titular, por su precio o lo que le quede. Como fuera de cada club hay siempre al menos un jugador por posición para cada uno de los demás, siempre queda alguien. Nadie juega en otra posición: eso llega con #1705. En el hecho, `decision` lleva el factor `lastResort`. También cubre al club que el usuario deja con un hueco, aunque su ventana esté cerrada.
- **Por qué no se cuenta más:** antes se guardaba además un recambio que cada club corto pudiera pagar, y un club fichaba antes de su último día si podía quedarse sin nadie. Quitarlo no cambia ni un fichaje en 24 años simulados (cuatro semillas, 2026 a 2031), y el último recurso no salta en ninguno. Solo salta si el usuario acapara una posición.
- **Importados (D6, F3):** ningún club ficha a un importado que sería titular si pasaría de las plazas de su liga: `league-rule` con `importSlots`. De suplente no ocupa plaza, y cambiar un titular importado por otro siempre vale, porque no suma. Tampoco se vende ni se rescinde a un titular cuyo puesto pasaría a un importado de más (`market-imports.ts`). Una cláusula pagada sí se lo lleva; entonces el club del usuario puede quedar con uno de más hasta que elija su alineación (#1705, C1). Último recurso: un club de la IA que hoy tiene que completar su plantilla se salta esos límites si nadie más va, porque sin una posición no se puede jugar ningún día.
- **Límites propios:** hasta tres jugadores por posición y ronda, dos clubes de la IA por agente libre y un cambio de club por jugador y temporada.
- **Jugadores del usuario:** solo recibe ofertas que tendrá un día para contestar. Nadie paga la cláusula del único que tiene en una posición.
- **Fin de contrato:** al abrir la temporada, cada club de la IA renueva a los titulares, y desde #1763 a los suplentes, que quiere y que aceptan; el resto queda libre. Donde no hay más jugadores que clubes, el titular sigue un año.
- **Hechos:** entre clubes de la IA solo quedan los de los fichajes hechos: unos 44 KB nuevos al año de media. En 28 años medidos, 6 pasan de los 50 KB del plan 52, con un máximo de 62 KB. Sin migración.
- **Offseason real:** entre 21 y 42 fichajes el segundo año con las rondas solo desde el día −1, nunca más de dos titulares importados por club y como mucho 1,2 s de CPU. Con la offseason desde noviembre, las cifras de «Hecho en #1741».
- **En venta y rescindir** ([plan 17, pantalla](17-mercado.md), K2 y K5): estar en venta suma 3 puntos. Un club de la IA pone en venta a sus suplentes si tras ofertar sigue con un hueco. El último día, si no puede pagar a nadie, rescinde a los suplentes necesarios, primero al que menos echa en falta (#1763), y solo si así ficha. Nunca a un titular.
- **Con el perfil del manager** (#1763): contestar las peticiones, rescindir y el motivo de cada marcha, en el [plan 52](52-ia-de-los-clubes.md#48-hechos-y-estado).

**Hecho en #1741.** La offseason en días negativos y las paradas del mercado como datos. En `season-days.ts` y `market-stops.ts` (`packages/core/career/`).

- **El día de la carrera:** `season.playDay` con un día de mercado sin series no juega nada: hace la ronda anterior y deja la carrera en ese día. `season.overview` da en `day` el siguiente día y en `today` el día en el que está, si no le queda ninguna serie por jugar en él: el que se ve en la barra lateral. En noviembre de 2026 se juega ya la temporada de 2027: los contratos y los plazos cuentan desde la temporada, no desde el año de la fecha. Jugar por lotes o día a día da los mismos hechos.
- **Paradas:** `season.overview.stops` dice qué espera al usuario hoy, calculado del estado y sin guardar nada:

  | Parada | Cuándo |
  | --- | --- |
  | `opens` | El día en que abre la ventana de tu liga |
  | `offer` | Un club hace una oferta por uno de los tuyos |
  | `answer` | Te contestan a una oferta tuya, también si un agente libre elige otro club (`lost`) |
  | `due` | Hoy es el último día para contestar una oferta, una petición o lo que te piden en una negociación tuya. Cuenta también que cierre antes la ventana del otro club |
  | `lastDay` | Cierra tu ventana y te quedan negociaciones que acaban con ella o una posición sin nadie, que va en `missing`; con `blocked` si no esperas a nadie que la cubra |

  Las del propio día (`opens`, `due` y `lastDay`) solo salen cuando el día se ha jugado entero, así que parar a mitad no las da por vistas. «Continuar» para en lo que no estaba al pulsarlo y nunca pasa de una de ellas sin haber parado antes.
- **Último día (P9):** si tras él queda una posición sin nadie, `season.playDay` se rechaza con `roster-minimum`. Rescindir y vender ya lo impiden antes.
- **Ofertas de la IA al usuario:** la regla no cambia (solo las que tendrá un día para contestar), pero ahora mira el siguiente día en el que para la carrera, no la siguiente serie.
- **Peticiones:** se piden el mismo día en que abre la ventana, así que sus 28 días cuentan desde ahí, no desde la siguiente serie.
- **Sin club:** el mercado no para a nadie; siguen parando las ofertas de banquillo, que se sortean el día 0 como antes. Si llega sin club a la primera serie, la carrera acaba ahí, no al abrir la offseason.
- **Semanas:** los días de noviembre y diciembre van en la semana 0 de la temporada nueva, para las noticias y el ranking.
- **Medido** (contenido real, cuatro semillas): entre 30 y 52 fichajes el segundo año y entre 11 y 38 los dos siguientes, con dos titulares importados como mucho por club. Hay más que antes porque hay siete rondas más; las bandas las fija #1624. El mercado de la offseason cuesta entre 1,3 y 3 s de CPU, con la máquina cargada. Son 9 hechos `career.dayReached` hasta la primera serie.
- **Esquema v28** (carrera congelada `schema-v27.sql`): el fichero no cambia, pero una versión anterior ignoraría el día guardado y devolvería la carrera atrás en el tiempo, así que la rechaza.

**Hecho en #2052.** El apego cuenta los años reales de un jugador en su club, no solo los de la carrera (decisión del usuario, 24-12). En `club-years.ts` (`packages/core/career/`).

- **Dato:** `club-years.json`, que `data:content` saca sin red de `player-careers.json`: una fila por cada club en el que jugó la última temporada, con el año desde el que está en él sin interrupción. Solo cuenta la de su club actual. Un cambio de nombre o un paso por su academia no cortan la cuenta, igual que en #1615. Un año sin partidas o sin club conocido sí.
- **Cuánto cuenta:** hasta 5 años reales, con el mismo peso que antes. Las temporadas de la carrera se suman aparte y sin tope, como hasta ahora. Al cambiar de club empieza de cero.
- **Sin dato, como antes:** a los 14 jugadores sin partidas en 2025 no se les inventa una cifra.
- **Los clubes de la IA** leen el mismo valor, porque deciden con la misma función.
- **Por qué 5:** medido con el contenido real, semillas 7, 11 y 23, tres temporadas.

| Tope | Fichajes el segundo año | Lo que piden los veteranos, sobre su sueldo justo (mediana) | Caps |
| --- | --- | --- | --- |
| Sin contar los años reales | 29–35 | 1,00 | 1,00 |
| 3 | 25–31 | 1,07 | 1,17 |
| **5** | 25–31 | 1,15 | 1,35 |
| 8 o sin tope | 25–31 | 1,17 | 1,53 |

  Los veteranos son los 42 con 3 años o más en su club, con la mejor oferta de otro club a dos años y sin límites de dinero. Repetidos los fichajes con el código final, ya con #2063: 25–33 con el tope de 5 y 29–37 sin contar los años.
- **A quién se deja de poder fichar el primer día**, con ofertas de uno a tres años, sin límites de dinero y con la semilla 7: con el tope de 5, a Faker. Sin contar los años aceptaría tres años en Gen.G y BNK FEARX (1,71 veces su sueldo justo) o en DN SOOPers (1,80); desde un tope de 2 rechaza a todos, también con las semillas 11 y 23. El usuario lo aceptó el 25-12 y mantuvo el tope de 5. Otros tres pierden una duración, pero se les puede fichar con otra: Yeon la de un año, y Pop9 y Kakkun la de tres.
- **Faker no queda cerrado para siempre.** Clubes que lo ficharían, de 57, con las semillas 7, 11 y 23:

| Situación | Clubes |
| --- | --- |
| Primer día, con contrato en T1 hasta 2029 | 0, 0 y 0 |
| Último año de ese contrato, ya con 8 años contados | 2, 3 y 4, solo por tres años y desde 1,76 veces su sueldo justo |
| Sin equipo | 57 en las tres, por su sueldo justo |
| Suplente en T1, con 5 años contados | 21, 18 y 19 por tres años |
| T1 deja de aspirar al título y a un internacional | 3, 3 y 5, solo por tres años |

  En cualquier otro club que lo fiche, algún otro lo ficharía después. Negarle peticiones pesa poco: hacen falta cinco.
- **R3:** los años reales no hacen que nadie pida salir: solo suben el apego. Mirando los clubes uno a uno el primer día, querría irse una sola persona, un suplente, y le pasa igual sin contarlos. Los de la IA piden con las mismas reglas desde #1763 ([plan 52](52-ia-de-los-clubes.md)).
- **Carreras guardadas:** sin migración, porque no se guarda nada nuevo. Al abrir una anterior, quien no ha cambiado de club en la carrera (sin entrada en `market.joined`) gana sus años reales hasta la temporada anterior a la primera. Los hechos ya guardados no cambian; las respuestas siguientes sí los cuentan. El dato es el de la versión instalada: si una futura ya no tiene al jugador en ese club, vuelve a contar solo las temporadas de la carrera.

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Personalidades reales estimadas con poca señal | Marcadas como estimadas; sin señal, por semilla |
| Mercado de la IA demasiado quieto o demasiado loco | Bandas M4 con datos reales de cambios de club por año |
| El tamaño de la carrera crece con los hechos de cada oferta | Solo las ofertas que llegan a responderse dejan hecho; se mide con el bench semanal |
| La presión del jugador sin moral aún no tiene efecto en la partida | [P5](#7-decisiones-del-usuario-16-12-2026): hasta el plan 21, efecto solo en peticiones y renovaciones |

## 6. Qué cambia en otros planes

- [Plan 30](30-finanzas.md): el director deportivo negocia con estas funciones.
- [Plan 14](14-carrera.md): «Continuar» para en las ofertas por tus jugadores, en las peticiones con plazo y en la parada «Mercado» del [calendario de las ventanas](#calendario-de-las-ventanas); llega a los días de mercado sin series.
- [Plan 30](30-finanzas.md): `rosterLockDays` se suma a las reglas de cada liga (C2).
- Plan 21 (moral, Fase 7): leerá la presión y las peticiones rechazadas.
- Ampliación [química con el staff y el manager](21-quimica-con-staff-y-manager.md) (G5, G7, #1777): «trato recibido» de `loyalty` es la confianza del jugador en su manager, y una oferta de un manager en quien confía «Buena» o más suma la línea «Conoce al manager» dentro de `loyalty`. Es el único efecto: no hay factor por temporadas juntos (decisión del 22-12).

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
| P7 | ¿Cuánto dura la offseason? | **Fechas reales:** del tercer martes de noviembre al bloqueo de cada liga (7–9 semanas), como días negativos de la temporada nueva |
| P8 | ¿La pretemporada espera al usuario con la ventana abierta? | **Parada «Mercado» al abrir** y después solo cuando algo te toca (una oferta por un jugador tuyo, una respuesta, un agente libre que elige, la lista de una [búsqueda](58-busqueda-de-candidatos.md)); la IA sigue con «Continuar» |
| P9 | ¿Qué pasa el último día? | **Parada «Último día del mercado»** solo con negociaciones abiertas o la plantilla bajo el mínimo; con menos del mínimo no se pasa del cierre; lo pendiente caduca |
