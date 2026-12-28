# Plan 12, ampliación: las plazas extra de Worlds se ganan en el MSI

- **Estado:** hecho (#2032–#2035); aprobado por el usuario (24-12-2026), con las [decisiones de §5](#5-decisiones-del-usuario-24-12-2026); troceado en [§4](#4-troceado). Issue [#2009](https://github.com/nbfrodri/riftlegends/issues/2009).
- **Fase:** 6. Amplía el [plan 12](12-formatos-de-competicion.md), que fijaba la cuarta plaza de la LCK y la LPL.
- **Ya decidido:** solo en carreras nuevas (24-12). Las empezadas siguen con los formatos que guardaron.
- **No espera a ningún PR.** No toca `core/match` ni `SIM_VERSION`.

**Conclusión.** Cada liga tiene sus plazas fijas (tres, y dos el CBLOL). Las dos que faltan hasta 19 se reparten cada año tras el MSI: una para la liga del campeón y otra para la mejor de las demás.

## Cómo se le explica al jugador

El MSI vale dos plazas de Worlds. El campeón se clasifica y su liga lleva un equipo más; la segunda mejor región gana otra plaza. Hasta que acaba el MSI, la clasificación de tu liga dice que ese puesto está en juego. Después sabes si tu liga manda uno más. El campeón tiene que llegar a los playoffs finales de su liga para conservar su plaza.

| Dónde | Qué ve |
| --- | --- |
| Clasificación, «Destino» | Antes del MSI, en el puesto en juego: «Worlds, si la liga gana plaza en el MSI». Después: «Worlds» o el destino normal |
| Tooltip de ese puesto | «Plaza ganada por Hanwha Life Esports, campeón del MSI» o «Plaza de la segunda mejor región» |
| Tras el MSI | Las dos ligas que ganan plaza y con qué equipo ([D1](#5-decisiones-del-usuario-24-12-2026)) |
| Equipos de Worlds | Por qué vía entró cada uno, como hoy, con la vía nueva «Campeón del MSI» |

## 1. La regla real

| Regla | Fuente |
| --- | --- |
| 19 equipos: 3 de LCK, LPL, LEC, LCS y LCP, 2 del CBLOL, el campeón del MSI y uno más de la región segunda | [lolesports, 22-03-2026](https://lolesports.com/en-US/news/msi-and-worlds-updates) |
| El campeón pierde la invitación si no llega a los playoffs de su región | La misma, nota al pie |
| La plaza de la segunda región es para su liga, no para el equipo que jugó el MSI | [Handbook del MSI](https://lolesports.com/en-US/season/115547545029543948/handbook/115548016979679446) |
| **Final entre dos equipos de la misma región:** la plaza va a la mejor de las otras. En 2025 la final fue de la LCK y el cuarto equipo extra fue de la LPL | Wikipedia: [MSI 2025](https://en.wikipedia.org/wiki/2025_Mid-Season_Invitational) y [Worlds 2025](https://en.wikipedia.org/wiki/2025_League_of_Legends_World_Championship) |
| En 2026 jugaron el play-in los terceros de LEC, LCP y LCS y el segundo del CBLOL | [Wikipedia, Worlds 2026](https://en.wikipedia.org/wiki/2026_League_of_Legends_World_Championship) |

**Campeón de la mejor región:** no cambia nada. Su liga gana una plaza y la otra va siempre a una región distinta, así que ninguna liga suma dos.

**Estimado,** porque Riot no lo publica en lo que se pudo leer: qué pasa con la plaza si el campeón la pierde (aquí, se queda en su liga) y quién juega el play-in si gana plaza otra región ([§3](#3-diseño)).

## 2. Lista de tests

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| W1 | Tras el MSI, una plaza para la liga del campeón y otra para la del mejor equipo de otra región | Final entre dos equipos de la misma liga |
| W2 | Siempre 19 equipos, sin repetir, y ninguna liga con más de una plaza extra (fast-check sobre resultados del MSI) | Campeón o segunda región, el CBLOL: lleva tres |
| W3 | El campeón se clasifica aunque acabe fuera de las plazas de su liga: ocupa la última | Acaba entre los tres primeros: la extra baja al siguiente |
| W4 | El campeón que no llega a los playoffs finales pierde su plaza, que baja al siguiente de su liga | Su liga conserva cuatro |
| W5 | Con LCK campeona y LPL segunda, Worlds tiene las mismas entradas, bombos y play-in que hoy | El test que reproduce Worlds 2026 sigue en verde |
| W6 | El play-in lo juega el último clasificado de cada región sin plaza extra | Gana plaza la LEC: sus cuatro van directos y el tercero de la LCK va al play-in |
| W7 | «Destino» dice «en juego» antes del MSI y el resultado después | Playoffs finales aún sin jugar; ES y EN |
| W8 | El objetivo «clasificarse» cuenta la plaza extra de la liga: el cuarto lo cumple si la hay y lo falla si no | Cuarto de la LCK, con y sin plaza extra |
| W9 | El calendario reserva hueco a los posibles clasificados de todas las ligas, no solo a los fijos | Cuarto de la LEC |
| W10 | Una carrera guardada con el formato anterior sigue igual: mismos hechos y plazas | Su segunda y quinta temporada |
| W11 | El torneo suelto de Worlds, sin MSI, mantiene 4, 4, 3, 3, 3 y 2, editables | Cupos editados |
| W12 | Cerrar y reabrir tras el MSI da las mismas plazas | Reabrir en la última serie del MSI |

## 3. Diseño

- **Siempre se sabe a tiempo.** El MSI acaba hacia la semana 28 y los playoffs que reparten las plazas de Worlds empiezan entre la 33 y la 36.
- **Datos.** `lck.json` y `lpl.json` bajan a 3 plazas. `worlds.json` declara dos plazas extra que salen de la clasificación final del MSI. Es un campo opcional del formato: sin él, todo funciona como hoy.
- **Mejor región.** La de su equipo mejor clasificado en el MSI. Con dos equipos por liga como mucho, la segunda región sale siempre de los tres primeros puestos, que no se empatan.
- **Play-in y bombos.** El sitio de cada equipo depende del orden de su región, no de su nombre. Los puestos que hoy ocupan LCK y LPL son los de la primera y la segunda región; las demás siguen el orden de hoy, con LCK y LPL delante si se quedan sin plaza extra. Van al play-in los últimos de las cuatro regiones sin plaza extra: con los resultados reales de 2026 da lo mismo que ocurrió. Si el CBLOL gana plaza, el hueco que deja (lleva tres, no cuatro) lo ocupa el siguiente equipo de la última región.
- **Quién lee las plazas.** `qualification.ts` (reparto y motivo), `stageDestinations` («Destino»), `objectives.ts` (cuenta las plazas de cada liga) y `market-calendar.ts` (bloqueo de plantillas).
- **Objetivos de la directiva.** No cambian: se piden por el prestigio del club. Al que cumple con el cuarto puesto le resulta más fácil o más difícil según el MSI. El campeón del MSI lo cumple cuando su plaza es firme, no antes.
- **Guardado.** Sin migración. La carrera ya guarda sus formatos y los reutiliza cada año. Cambia `content_version`. Una versión anterior de la app no abre una carrera con el campo nuevo.
- **Editor de formatos (#1518).** Si alguien quita el MSI o cambia los cupos, las plazas extra tienen que cuadrar con el tamaño de Worlds; si no, el error de siempre (`slots-mismatch`).

### Hecho en #2032 y #2033

- **Formato.** El campo opcional `seating` de `worlds.json` dice de qué fase salen las plazas (`msi`, `bracket`), el orden de referencia de las ligas, cuántas van delante (2) y si cada una lleva un equipo más (`extraPlace`). `places` nombra asientos, no ligas fijas. Con `extraPlace: false` solo cambian los asientos: así funciona el pase directo del MSI (#2035).
- **Código.** [`region-seats.ts`](../../packages/core/competition/region-seats.ts) calcula plazas y asientos; el resto le pregunta a él. Los hechos `competition.qualified` tienen la vía nueva `champion`.
- **Mientras el MSI no acaba,** el objetivo «clasificarse» de quien se queda fuera de las plazas fijas sigue abierto, y el calendario guarda hueco a cualquier equipo de las seis ligas.
- **«Destino»** sale del mismo reparto (`awardPlaces`) con la tabla como está: el campeón del MSI lleva «Worlds» en su fila aunque acabe octavo, y quien se queda fuera por él, no. También durante los playoffs.
- **Plaza firme del campeón:** cuando acaban los playoffs finales de su liga.

### Hecho en #2034

- **Antes del MSI no hay tabla.** Los playoffs que dan las plazas empiezan semanas después. Por eso la fase sin empezar muestra ya sus puestos hacia internacionales, con la consulta nueva `competition.destinations`.
- **«Destino»** separa la plaza extra de las fijas (`extra`): en juego, o ganada y por quién. Es el puesto que la liga no tendría sin ella: si el campeón acaba sexto, es su fila. Mientras la fase no ha empezado, el puesto que ganó el campeón va con reserva (`won.open`), porque puede acabar por debajo y ocuparlo.
- **Parada y aviso.** `season.overview` da en Worlds las dos ligas que ganan plaza, con qué equipo y cuántos llevan (`extraPlaces`), cuando acaba el MSI. Sin hechos ni migración. Lo ya contado se recuerda en la sesión, como las reuniones: al reabrir la carrera después del MSI no se repite.
- **Sin hacer:** ninguna pantalla dice hoy por qué vía entró cada equipo de Worlds, así que «Campeón del MSI» solo está en los hechos.

### Hecho en #2035

- **Regla.** El segundo de la región que gana First Stand entra directo en el cuadro del MSI y los otros cuatro segundos juegan el play-in. Con la LPL ganadora, las entradas son las de antes.
- **Gana el CBLOL (estimado,** no está en las fuentes leídas): su único equipo ya entra directo, así que el pase es para el segundo de la mejor de las demás regiones de First Stand. Siempre la hay: es la del otro finalista.
- **Formato.** `msi.json` lleva `seating` con la fase final de First Stand, una sola liga delante y `extraPlace: false`. La región ganadora ocupa los asientos de la LPL, también su nivel en el sorteo del cuadro (estimado: Riot ordena los niveles con toda la clasificación de First Stand). Las demás conservan el orden de 2026.
- **Sin `extraPlace`,** una liga con menos equipos que los asientos de delante no puede ocuparlos y pasa la siguiente. En Worlds no cambia nada.
- **Lo demás no cambia:** las plazas del MSI se saben desde el principio, así que ni «Destino» ni el objetivo «clasificarse» esperan a First Stand. Hasta que acaba, el calendario del MSI guarda hueco a cualquier equipo de las seis ligas.
- **Carreras empezadas:** siguen con el pase de la LPL. Sin migración.

## 4. Troceado

| # | Issue | Tests | Depende de |
| --- | --- | --- | --- |
| 1 | [#2032](https://github.com/nbfrodri/riftlegends/issues/2032) `feat(core): extra Worlds slots from the MSI result` | W1–W6, W10–W12 | — |
| 2 | [#2033](https://github.com/nbfrodri/riftlegends/issues/2033) `feat(career): objectives and calendar count the MSI slots` | W8, W9 | #2032 |
| 3 | [#2034](https://github.com/nbfrodri/riftlegends/issues/2034) `feat(desktop): Worlds slots at stake in the standings and after MSI` | W7, captura | #2033 |
| 4 | [#2035](https://github.com/nbfrodri/riftlegends/issues/2035) `feat(core): MSI byes follow First Stand` | Pase directo para la región que gana First Stand; con la LPL, igual que antes; si gana el CBLOL, para la siguiente región | #2032 |

Cada uno actualiza la [guía de competición](../guia/competicion.md) en su PR si cambia lo que ve el jugador. #2032 y #2033 entran en `main` seguidos: con solo el primero, la directiva podría dar por fallado el objetivo de un cuarto que sí va a Worlds.

## 5. Decisiones del usuario (24-12-2026)

Todas las recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| D1 | ¿Cómo te enteras tras el MSI? | **«Continuar» para solo si tu liga gana una plaza;** si no, un aviso en Inicio |
| D2 | ¿El pase directo del MSI sigue a First Stand? | **Sí,** en su propio issue (#2035): el segundo de la región que gana First Stand se salta el play-in. Antes era siempre el de la LPL |
