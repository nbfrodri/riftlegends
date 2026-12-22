# Plan 21, ampliación: química con el staff y el manager

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §7](#7-decisiones-del-usuario-16-12-2026); troceado en [§4](#4-troceado). Petición del usuario del 16-12: «la química entre jugadores, manager y staff es importante».
- **Fase:** 7, con el [plan 21](21-moral-y-quimica.md). La confianza del staff en el manager llega con la ampliación de contratación del [plan 29](29-staff.md), porque solo tiene efecto en contratos. Lo que cambia la partida espera al cierre de la 3.5 y va por la cadena `sim:`.
- **Depende de:** moral, química e idioma ([plan 21](21-moral-y-quimica.md)), puestos del staff ([plan 29](29-staff.md), [#1600](https://github.com/nbfrodri/riftlegends/issues/1600)), decisiones de los jugadores ([plan 17](17-decisiones-de-jugadores.md): factor `loyalty` y peticiones), entrenamiento ([plan 20](20-entrenamiento-y-scrims.md)), táctica ([plan 47](47-tactica.md): ejecución del plan de partida), personalidad ([plan 49](https://github.com/nbfrodri/riftlegends/pull/1697), en revisión), clubes de la IA ([plan 52](https://github.com/nbfrodri/riftlegends/pull/1749), en revisión: managers de la IA) y perfil y reputación del manager ([plan 14 §6](14-carrera.md#6-ampliación-despido-y-cambios-de-club-1059)).
- **Ya decidido y no se reabre:** la química entre jugadores es la de las tres parejas clave (plan 21, P4); el manager no tiene atributos (05-12, plan 14 S9); su idioma cuenta en el idioma de trabajo (plan 14, P2); el psicólogo mejora moral y química con Motivación, Manejo de egos, Temple, Disciplina e Idiomas ([plan 29 §4](29-staff.md#4-qué-sistema-lee-cada-atributo)); el head coach es el único puesto con varios sistemas (11-12); la personalidad se lee por filas de un catálogo, una por sistema (plan 49); la ejecución del plan de partida sale del shotcalling, la comunicación y el coach (plan 47, E1); paridad: la IA toma las mismas decisiones con las mismas reglas (usuario, 16-12, plan 52).

## 1. Objetivo y alcance

Hoy la química solo existe entre jugadores. Con esta ampliación, cada jugador tiene **confianza** en quienes lo dirigen: su head coach, su coach de posición y su manager. El staff tiene confianza en su manager. La confianza se gana con hechos (tiempo juntos, resultados, promesas cumplidas) y se pierde con otros (banquillo, peticiones rechazadas, quitar a un coach querido). Cambia cosas concretas, cada una con su línea en el desglose.

Se llama **confianza** y no química porque va en un sentido: el jugador confía (o no) en su coach. La química de las parejas de jugadores sigue igual.

| Entra | Queda fuera |
| --- | --- |
| Confianza de cada jugador en su head coach, su coach de posición y su manager | Química entre todas las parejas de jugadores: siguen las tres clave (P4) |
| Confianza de cada miembro del staff en su manager (efecto con la contratación del plan 29) | Relaciones entre miembros del staff: no hay decisión del usuario que las use |
| Qué la sube y qué la baja, con la personalidad del plan 49 | Atributos del manager (05-12) |
| Efectos: ejecución del plan, entrenamiento, charla, decisiones de contrato y conflictos | Prensa y declaraciones (Fase 8) |
| La IA con las mismas reglas | Un valor nuevo de «química del equipo»: el vestuario se lee como media, sin guardarlo |

## Cómo se le explica al jugador

Tus jugadores confían más o menos en su head coach, en su coach de posición y en ti. La confianza crece con el tiempo juntos, las victorias y las promesas cumplidas, y cae con el banquillo, las peticiones que rechazas o si quitas a un coach al que apreciaban; al pasar el ratón ves por qué. Un equipo que confía en su head coach ejecuta mejor su plan de partida; un jugador que confía en su coach de posición aprovecha más el entrenamiento; y si confía en ti, tus charlas le llegan más y le cuesta menos renovar. Tu staff también confía más o menos en ti, y eso pesa cuando le toca renovar. Si un jugador deja de confiar en tu head coach durante semanas, Inicio te avisa para que decidas.

| Dónde | Qué ve |
| --- | --- |
| Plantilla | Columna «Confía en ti» (palabra e icono) junto a Moral |
| Ficha del jugador | Sección «Confianza»: en ti, en su head coach y en su coach de posición, con palabra y tendencia |
| Tooltip de la confianza | Lo que la movió en las últimas semanas («Atendiste su petición», «Tres semanas en el banquillo», «Ganasteis la final») |
| Staff (pantalla de la carrera) | «Vestuario»: en el head coach, la confianza media de los titulares en él; en un coach de posición, la de los jugadores de su posición. «Confía en ti» por miembro, con la contratación (S2) |
| Previa de la serie | «Vestuario»: la confianza media de los titulares en tu head coach |
| Inicio | Avisos: «Faker no confía en tu head coach», una promesa rota |
| Desgloses | «Confianza en el head coach» en la ejecución del plan; «Confianza con su coach» en el entrenamiento; «Confía en ti» en la charla y en la respuesta a una renovación |
| Guía | Se amplía [Idioma y química](../guia/idioma-y-quimica.md) con la confianza, al implementar |

## 2. Lista de tests

### Confianza (`packages/core/morale`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| F1 | La confianza es un entero 0–100 por relación dirigida (quien confía, en quién); se ve en cinco palabras | Exactamente en un corte |
| F2 | **Determinista y sin azar:** mismos hechos, misma confianza; cerrar y reabrir da lo mismo; recalcular desde el principio da lo guardado | Reabrir el día de un cambio |
| F3 | Cada motivo de §3 mueve la confianza con su signo; ningún multiplicador (personalidad, psicólogo, idioma) le cambia el signo (fast-check) | Multiplicador mínimo |
| F4 | **El tiempo solo no basta:** cada semana juntos suma, pero solo hasta 65; por encima, solo los hechos la suben | Relación en 64 |
| F5 | **Barrera de idioma:** sin idioma común, tope 60 más una parte del atributo Idiomas del psicólogo; al aprender un idioma común (plan 21, L3), sin tope | Sin psicólogo: tope 60 |
| F6 | **Psicólogo:** a igual resto, más Manejo de egos nunca hace mayor una bajada (fast-check) | Puesto vacío: sin efecto |
| F7 | La personalidad pesa los motivos con la fila `confianza` del catálogo (plan 49, X2): solo cambian las líneas «Personalidad» | Equilibrado: igual que sin fila |
| F8 | Valor inicial: 50; nacionalidad compartida +5; con el head coach real, +5 por temporada juntos en Leaguepedia hasta 65, marcado como estimado; con el manager, hasta +10 por su reputación | Manager con reputación 0; temporada juntos sin partidas |
| F9 | Una relación que se separa se recuerda 3 temporadas si es Buena o mejor, o Poca o peor; si vuelven a coincidir, parte de ahí | Vuelve a la cuarta temporada: 50 |

### Jugador y head coach

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| J1 | Sube con cada serie ganada (más en finales e internacionales) y cada semana juntos; baja algo con cada serie perdida | Serie de un scrim: no cuenta |
| J2 | La Comunicación del head coach acelera las subidas; a igual resto, más Comunicación nunca da menos confianza (fast-check) | Comunicación 0 |
| J3 | **Ejecución** (plan 47, E1): la confianza media de los cinco titulares, centrada en 50, suma o resta hasta 5 puntos al porcentaje de ejecución; monótona (fast-check) | Todos en 50: sin línea en el desglose |
| J4 | Sin head coach, la ejecución no tiene esta línea | Puesto vacío a mitad de temporada |
| J5 | Un titular con confianza «Ninguna» 4 semanas: aviso en Inicio y motivo de moral semanal «No confía en su coach» (plan 21, O1) | Cambias de head coach: el aviso se cierra |
| J6 | El cambio de head coach vale desde la siguiente serie, como el resto del staff (plan 29) | Cambio a mitad de serie |
| J7 | Cuando el head coach se va (quitado, despedido o a otro club), quien confiaba en él «Buena» o más recibe un motivo de moral de una vez, «Se fue su coach»; la confianza se recuerda (F9) | Vuelve la temporada siguiente: parte de lo recordado |

### Jugador y coach de posición

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | Sube con cada semana entrenada con mejora (plan 20, `training.applied`) y con el tiempo juntos | Semana sin sesiones |
| E2 | Multiplica la mejora semanal de entrenamiento de ×0,9 («Ninguna») a ×1,1 («Total»); T2 y T3 del plan 20 siguen (monótona y con techo) | Sin coach de posición: ×1, sin línea |

### Jugador y manager

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| G1 | Sube con peticiones atendidas, renovación ofrecida en su último año, títulos y semanas como titular; baja con peticiones rechazadas, semanas de suplente y ofertas que quería rechazadas (plan 17, N4) | Leal: oferta rechazada a la mitad (plan 49) |
| G2 | **Promesa rota:** atender «Jugar más» y tenerlo de suplente 2 semanas después baja más que haberla rechazado | Lesión (cuando exista): no cuenta |
| G3 | Quitar de su puesto a un coach en quien confiaba («Buena» o más) baja su confianza en el manager y da un motivo de moral de una vez | Ascenso del coach a head coach: no baja |
| G4 | **Charla** (plan 21, K3): con más confianza, el efecto bueno es mayor (×0,5 a ×1,25); el malo no cambia. Una charla que le baja la moral baja algo su confianza | Charla neutra: nada |
| G5 | `loyalty` del plan 17 lee la confianza en el manager como «trato recibido»; a igual resto, más confianza nunca baja la probabilidad de renovar (fast-check) | Jugador recién fichado |
| G6 | Tu idioma y nacionalidad (plan 14, P1) cuentan como los de un compañero (F5, F8) | Manager sin idioma elegido: el de la región |
| G7 | **Conoce al manager:** si un manager en quien confía «Buena» o más (recordado, F9) le ofrece desde otro club, el desglose de `loyalty` suma la línea «Conoce al manager»; a igual resto, nunca baja la probabilidad de aceptar (fast-check). Sustituye al factor por temporadas juntos del plan 52 (decisión del 22-12) | Leal con su club actual: su apego sigue pesando |
| G8 | Pasa a J4 del [plan 52](52-ia-de-los-clubes.md), con #1767 como único dueño (decisión del 22-12): cuando el manager se va (cambio de club o despido), un motivo de moral de una vez, «Se fue su manager» | Manager de la IA relevado (plan 52) |

### Staff y manager (con la ampliación de contratación del plan 29)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| S1 | Sube con el tiempo juntos, los títulos y los ascensos (`staff.assigned` a un puesto con más nivel); baja al quitarlo de su puesto o bajarlo | Reasignar al mismo puesto: nada |
| S2 | Pesa en si renueva o acepta otra oferta, con la misma función que los jugadores; sin contratación, no tiene efecto ni se muestra | Staff sin contrato (contenido real) |

### IA, persistencia y coste

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | Los clubes de la IA siguen las mismas reglas; sus decisiones (alineación, peticiones, charla, puestos) mueven la confianza igual | Club sin psicólogo |
| A2 | La confianza en el manager de un club de la IA empieza con sus managers (plan 52, G1); antes, para nadie, para no romper la paridad | Carrera sin managers de la IA |
| A3 | Al decidir si cambia de head coach (plan 52, K5), la IA suma la línea «Vestuario» con el peso que ve el usuario | Empate: por id |
| H1 | Cerrar y reabrir da la misma confianza; una carrera guardada antes del plan la inicia con F8 al abrir, sin tocar sus hechos | Carrera del esquema anterior |
| H2 | Coste: el año IA contra IA gasta como mucho un 1 % más de CPU (`season-year.bench`) y el fichero crece como mucho 200 KB al año (`season-size.bench`) | Año real con 60 clubes |
| B1 | **Bandas** (grupo lento), 10 temporadas: la confianza media por club queda en su banda, no sube sin límite en un equipo que gana todo y la ejecución media no se mueve más de lo que permite J3 | Equipo que pierde todo |
| B2 | Las bandas K de la simulación siguen en verde sin ensanchar al entrar J3 | — |

### Interfaz (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | Columna «Confía en ti» en Plantilla y sección «Confianza» en la ficha; caben a 1280×720 | Jugador sin coach de posición: «Sin coach» |
| U2 | Tooltip con los motivos en palabras, sin cifras ni signos | ES y EN; lector de pantalla |
| U3 | Pantalla Staff con «Confía en ti» y «Vestuario» | Puesto vacío |
| U4 | Avisos de Inicio (J5 y G2); capturas visuales; E2E de atender «Jugar más», dejarlo en el banquillo y ver la promesa rota | |

## 3. Diseño

### Relaciones

| Quién confía | En quién | Para qué sirve | ¿Partida? |
| --- | --- | --- | --- |
| Jugador | Head coach | Ejecución del plan de partida (J3) y conflictos (J5) | **Sí** (J3), por la cadena `sim:` |
| Jugador | Coach de su posición | Mejora del entrenamiento (E2) | No: estado de la carrera |
| Jugador | Manager (usuario o IA) | Charla (G4), renovar o irse (G5) y «Conoce al manager» (G7, [P3](#7-decisiones-del-usuario-16-12-2026)) | No (la charla llega por la moral) |
| Staff | Manager | Renovar o irse (S2) | No |

- **Sin valor de equipo guardado:** el «Vestuario» de un coach es la media de los titulares, calculada al mostrarla.
- **Staff entre sí:** fuera. Ninguna decisión del usuario lo usaría y añadiría parejas sin efecto visible.
- **Cada rol, su sistema:** la Comunicación del head coach acelera la confianza en él y esa confianza solo mueve la ejecución, así que entra en su sistema de plan de partida (plan 47). La del coach de posición, en el entrenamiento. El psicólogo, en la química, como ya decide el plan 21.

### Motivos

Valores de partida; se calibran con B1. Todos enteros.

| Motivo | Head coach | Coach de posición | Manager | Staff → manager |
| --- | --- | --- | --- | --- |
| Semana juntos (hasta 65, F4) | +1 | +1 | +1 si es titular | +1 |
| Serie ganada / perdida | +2 / −1 | — | — | — |
| Final o internacional ganado | +5 | +2 | +5 | +5 |
| Semana con mejora de entrenamiento | — | +1 | — | — |
| Semana de suplente | — | — | −1 | — |
| Petición atendida / rechazada | — | — | +8 / −8 | — |
| Promesa rota (G2) | — | — | −15 | — |
| Renovación ofrecida en su último año | — | — | +5 | +5 |
| Oferta que quería, rechazada | — | — | −10 | — |
| Quitas a un coach en quien confiaba (G3) | — | — | −5 | — |
| Charla con efecto malo (G4) | — | — | −2 | — |
| Ascenso / quitado de su puesto | — | — | — | +10 / −10 |

- **Multiplicadores:** Comunicación del coach en sus subidas (×0,75 a ×1,25); Manejo de egos del psicólogo en todas las bajadas (×1 a ×0,75); fila `confianza` de la personalidad.
- **Fila `confianza` del plan 49** (×1 donde no se dice): Ambicioso, resultados ×1,5; Leal, semanas juntos ×1,25; Mercenario, renovación ofrecida ×1,5 y el resto ×0,75; Casero, nacionalidad compartida ×1,5; Competidor, semanas de titular o suplente ×1,5.

### Efectos

Todo efecto en el rendimiento se ve: pantalla, palabra o valor y línea en el desglose ([P4](#7-decisiones-del-usuario-16-12-2026)).

| Efecto | Regla | Tope | Dónde se ve |
| --- | --- | --- | --- |
| Ejecución (J3) | `(media de los titulares − 50) / 10` puntos sobre el porcentaje de ejecución del plan 47 | ±5 puntos | «Vestuario» del head coach en Staff y en la previa de la serie; línea «Confianza en el head coach» en la ejecución del recuadro del plan y en el registro de la partida |
| Entrenamiento (E2) | Multiplica la mejora semanal del plan 20: ×0,9 con confianza 0, ×1 con 50 y ×1,1 con 100, en línea recta | ×0,9 a ×1,1 | Confianza en su coach en la ficha; línea «Confianza con su coach» en lo ganado la semana, en Entrenamiento |
| Charla (G4) | Multiplica el efecto bueno de la charla del plan 21: ×0,5 con confianza 0, ×1 con 50 y ×1,25 con 100 | ×0,5 a ×1,25 | «Confía en ti» en Plantilla; línea «Confía en ti» en lo que espera el staff de cada tono y en el tooltip de la moral |
| Renovar o irse (G5, G7, S2) | Parte «trato recibido» del factor `loyalty` del plan 17; «Conoce al manager» en una oferta | La del factor | Línea «Confía en ti» o «Conoce al manager» en la respuesta a una oferta |
| Conflicto con el coach (J5) | Moral −2 por semana mientras dure | Tope diario del plan 21 | Aviso en Inicio; motivo «No confía en su coach» en el tooltip de la moral |
| Se fue su coach o su manager (J7, G8) | Motivo de moral de una vez | Tope diario del plan 21 | Motivo en el tooltip de la moral; aviso en Inicio si es tu jugador |

### Cuándo se calcula

- **Por hechos:** al cerrar cada serie, al resolver una petición, al asignar un puesto y tras la charla. Con los hechos que ya existen, sin pedir nada nuevo a la partida.
- **Una vez por semana:** en la misma pasada que la vuelta al centro de la moral (plan 21, O3). Nada cada día.
- **Sin azar:** ningún flujo de RNG nuevo; los goldens de la Fase 6 no se mueven.

### Hechos y estado

| Hecho | Campos | Para quién |
| --- | --- | --- |
| `trust.changed` | `from`, `to`, `delta`, `reasons` (hasta 3) | Relaciones del club del usuario, una por semana como mucho; en los demás, solo cuando cambia la palabra |
| `trust.conflict` | `player`, `coach` | Todos (J5) |

- **Estado:** la confianza de cada relación activa en el estado de la carrera: unos 30 enteros por club (8 jugadores por 3 relaciones y el staff), unos 2.000 en total, más las recordadas (F9). Se guarda con el resto; los clubes de la IA no dejan un hecho por semana, porque su confianza sale de hechos que ya están (F2).
- **Migración:** cambia la forma guardada; migración numerada y esquema congelado (#934) al implementar.
- **`SIM_VERSION`:** sube solo con J3, por la cadena `sim:`, tras el cierre de la 3.5 y tras la ejecución del plan 47.

### Paridad con la IA

| Decisión del usuario | Qué hace la IA | Dónde |
| --- | --- | --- |
| Alineación, peticiones, charla y puestos | Las mismas reglas que ya tiene; la confianza se mueve igual | Planes 50, 52 (K3), 21 (I1) y 29 (P8) |
| Cambiar de head coach | Suma la línea «Vestuario» (A3) | Plan 52, K5 |
| Ofertas a jugadores y staff | La misma función con `loyalty` | Plan 17 |

## 4. Troceado

Issues del milestone de la Fase 7, en el tablero. **Espera** = espera al cierre de la 3.5; **`sim:`** = va por la cadena y sube `SIM_VERSION`.

| # | Issue | Tests | Depende de | Espera |
| --- | --- | --- | --- | --- |
| 1 | [#1770](https://github.com/nbfrodri/riftlegends/issues/1770) `morale`: trust relations, their reasons and the weekly pass | F1–F9 | #1649 | No |
| 2 | [#1772](https://github.com/nbfrodri/riftlegends/issues/1772) `morale`: player trust in the head coach, departures and conflicts | J1, J2, J4–J7 | 1, #1600 | No |
| 3 | [#1774](https://github.com/nbfrodri/riftlegends/issues/1774) `sim`: trust in the head coach in game plan execution | J3, B2 | 2, #1660 | `sim:` |
| 4 | [#1775](https://github.com/nbfrodri/riftlegends/issues/1775) `training`: trust in the positional coach scales weekly gains | E1, E2 | 1, #1642 | La lógica no; aplicarla en la carrera, sí, como #1642 |
| 5 | [#1777](https://github.com/nbfrodri/riftlegends/issues/1777) `morale`: player trust in the manager, promises, team talk and loyalty | G1–G7; absorbe #1764 | 1, #1653, #1616, #1618 | No |
| 6 | [#1778](https://github.com/nbfrodri/riftlegends/issues/1778) `morale`: staff trust in the manager for renewals and offers | S1, S2 | 1, ampliación de contratación del plan 29 | No |
| 7 | [#1779](https://github.com/nbfrodri/riftlegends/issues/1779) `morale`: trust for AI clubs, saved careers, cost and season bands | A1–A3, H1, H2, B1 | 2, 4, 5; A2 y A3, tras el plan 52 | No |
| 8 | [#1780](https://github.com/nbfrodri/riftlegends/issues/1780) `ui`: trust in Squad, the player card, the Staff screen and Home alerts | U1–U4 | 2, 5, #1441, #1655 | No |

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Bucle: perder baja la confianza y la confianza hace perder | Las derrotas bajan poco (−1), la ejecución tiene tope de ±5 y el tiempo juntos la recupera hasta 65 |
| Microgestión de promesas | Solo «Jugar más» tiene promesa; el resto sale de lo que el usuario ya hace |
| Doble cuenta con la moral | La confianza solo multiplica la charla, no la moral; en la partida, la moral entra por temple y la confianza por la ejecución, cada una con su tope |
| El fichero crece con 60 clubes | Hechos solo del club del usuario y de los cambios de palabra; H2 en el bench semanal |
| Confianza inicial real con poca señal | Solo años juntos, marcado como estimado, y tope 65 |

## 6. Qué cambia en otros planes

- [Plan 21](21-moral-y-quimica.md): motivos de moral «No confía en su coach» y «Se fue su coach»; la charla lee la confianza en el manager.
- [Plan 47](47-tactica.md): E1 suma la línea de confianza en el head coach.
- [Plan 29](29-staff.md): §4, «Plan de partida» lee también la Comunicación del head coach; la contratación usa S2.
- [Plan 20](20-entrenamiento-y-scrims.md): la mejora semanal multiplica por E2.
- [Plan 17](17-decisiones-de-jugadores.md): «trato recibido» de `loyalty` es la confianza en el manager.
- Plan 49 (#1697): fila `confianza` del catálogo.
- Plan 52 (#1749): A2, A3 y su pregunta 3, que aquí se concreta (P3).
- [Plan 14](14-carrera.md): la reputación y el idioma del manager fijan su confianza inicial.

## 7. Decisiones del usuario (16-12-2026)

Todas las recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| P1 | ¿Qué relaciones hay? | **Las cuatro de confianza** (jugador en head coach, coach de posición y manager; staff en manager), más las tres parejas de jugadores y el **«Vestuario»** como media visible. Sin relaciones entre el staff |
| P2 | ¿Llega a la partida la confianza en el head coach? | **Sí, en la ejecución del plan, hasta ±5 puntos**, por la cadena `sim:` tras la 3.5; fuera de la partida, entrenamiento (×0,9 a ×1,1) y fuerza de la charla |
| P3 | ¿Qué pasa cuando el manager o un coach se va? | **La confianza se recuerda**: motivo de moral de una vez y «Conoce al manager» si le ofrece desde su nuevo club |
| P4 | Principio del usuario (16-12) | **Todo lo que cambia el rendimiento se ve**: pantalla, palabra o valor y línea en el desglose (§3, columna «Dónde se ve») |
