# Planes 52 y 17, ampliación: managers en peligro y residencia

- **Estado:** aprobado por el usuario (24-12-2026), con las [decisiones del final](#decisiones-del-usuario-24-12-2026); [troceado](#troceado). Hechos #2045–#2047; sigue #2048. Issue [#2012](https://github.com/nbfrodri/riftlegends/issues/2012).
- **Fase:** 6. Amplía el [plan 52](52-ia-de-los-clubes.md) (parte A) y el [plan 17](17-mercado.md) (parte B). Son independientes.
- **Espera a:** la parte A, a nada. La parte B, a #1619 (PR [#2030](https://github.com/nbfrodri/riftlegends/pull/2030)), que toca el mismo código; el límite de titulares lo aplica #1705.
- **Ya decidido:** la directiva de la IA usa la misma confianza que la tuya (16-12); las plazas de importado cuentan a los cinco titulares y quien empieza la carrera en una liga es residente en ella (21-12, D6).

**Conclusión.** La parte A enseña algo que el juego ya calcula. La parte B hace que un importado deje de serlo tras varios años en una región. **Aviso sobre la B:** en la realidad los años solos ya no bastan desde 2016 ([regla real](#regla-real)); aquí son una estimación del juego, elegida por el usuario.

## Cómo se le explica al jugador

Las directivas de los demás clubes también se cansan. En la ficha de cada club ves si su directiva confía en su manager o está a punto de echarlo, y por qué. Así sabes dónde puede quedar un banquillo libre. Un jugador importado ocupa una de las dos plazas de tu alineación, pero si pasa cuatro temporadas seguidas en la región se hace residente y deja de ocuparla. Si se va a otra región, la pierde.

| Dónde | Qué ve |
| --- | --- |
| Ficha del club, franja del manager | «Confianza alta», «media» o «baja», las palabras que ya usa la tuya; si otra mala temporada lo despide, «En peligro» |
| Tooltip | Los objetivos cumplidos y fallados que cuentan. En su primer año: «Recién llegado: la directiva no lo despide este año» |
| Oferta de un club | Cómo acabó el manager anterior o qué confianza tiene el actual, y que tú empiezas con la confianza llena |
| Ficha del jugador, vista «Contrato» | «Local», «Residente desde 2029» o «Importado: le faltan 2 temporadas» |
| Mercado, cabecera | Los importados, como hoy, con un reloj de arena si a alguno le falta una temporada; el tooltip dice a quién |
| Inicio | Un aviso cuando un jugador tuyo se hace residente, hasta tu primera serie |

## Parte A: managers en peligro

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M1 | La ficha dice la confianza de cada club de la IA con las palabras y los cortes de la tuya | Tu club: la tuya, como hoy |
| M2 | «En peligro» equivale a esto: otra temporada con más de la mitad de los objetivos fallados (uno por poco cuenta medio, #2236) lo despide (fast-check contra `sackingReason`) | Justo en el 50 % |
| M3 | Sin manager, recién llegado o con la opción de despido apagada, no sale la palabra | Relevo a mitad de temporada: no hereda los fallos |
| M4 | La consulta solo lee: no cambia hechos ni despidos | Reabrir da lo mismo |
| M5 | La oferta muestra la confianza del club que la hace | Vacante: «Despidió a su manager» |
| M6 | [D1](#decisiones-del-usuario-24-12-2026): en pretemporada, un club con el manager en peligro cuenta el doble en el sorteo de ofertas; sin ninguno, sale lo mismo que hoy | Todos con la misma confianza |

**Diseño.** `career/ai-boards.ts` ya tiene la confianza y los veredictos de cada club, y se rehacen al abrir. Basta con añadirlos a `career.manager` y a las ofertas. **Sin migración ni hechos nuevos.** Los managers de la IA son personas inventadas.

**Hecho en #2045**, sin migración ni hechos nuevos.

- **Una sola regla:** `inDanger` (`career/sacking.ts`) añade una temporada mala a las que cuentan y pregunta a `sackingReason`, la función que despide. No repite ningún corte.
- **«En peligro» no es lo mismo que «Confianza baja».** Un club que falló el año pasado y este ya no puede acabar con más de la mitad de fallos sigue con la confianza baja, pero otra mala temporada no lo despide: la del año pasado ya no contará. En la pretemporada sí coinciden.
- **Temporada en juego:** cuentan los objetivos pendientes. El aviso se quita cuando ya no puede ser mala y aparece cuando ya no puede dejar de serlo, o si el próximo fallo despide (#2236).
- **Dónde:** `career/board-view.ts` da la misma vista para tu directiva y las de la IA, en `career.manager` y `career.offers`. En la ficha de tu club ves la tuya; Inicio no cambia.
- **El motivo lo decide el núcleo:** mientras queda algún objetivo, `nextMissSacks` pregunta a `sackingReason` con un fallo más. Si despide, ese es el motivo; si no, otra mala temporada.
- **D1 (M6):** `impatientClubs` (`board-view.ts`) da los clubes en peligro al sorteo de pretemporada. Sin ninguno, el sorteo es el de antes.

## Parte B: residencia

### Regla real

| Qué | Fuente |
| --- | --- |
| Como mucho dos no residentes entre los titulares | [Reglamento de la LEC 2025, §3.1](https://cdn.sanity.io/files/dsfx7636/news_live/4e1b1ac22cbf1429fd81b44c689f094de452b7f6.pdf) |
| Desde agosto de 2016, un importado nuevo **ya no** se hace residente por tiempo: hace falta ser ciudadano o residente legal permanente | [Anuncio de Riot (copia archivada)](https://archive.runeterra.net/na/esports/HAZKMz71) |
| Quien ya era importado entonces necesitaba 8 de los últimos 12 splits, unos cuatro años | El mismo anuncio |
| La liga japonesa mantuvo una vía de 4 años (8 splits) hasta la LCP | [lolesports](https://lolesports.com/en-SG/news/notice-on-lcp-residency-policy) |

La política global vigente no se pudo leer: el reglamento de la LEC solo remite a ella. El juego no puede saber quién consigue un permiso legal, así que usa los años como aproximación y lo marca como **estimado**.

### Tests

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| S1 | Cuatro temporadas completas seguidas en clubes de una región lo hacen residente en la pretemporada siguiente | Cambia de club dentro de la región: sigue contando |
| S2 | Las segundas divisiones de la región cuentan (las ligas de `residentFrom`) | Sudamérica: vale en la LCS y en el CBLOL, como hoy |
| S3 | Una temporada cuenta si empieza y acaba en la región | Llega entre splits: cuenta desde la siguiente |
| S4 | Irse a otra región, o pasar una temporada entera sin club, pone la cuenta a cero y quita la residencia ganada | Vuelve al año siguiente: empieza de nuevo |
| S5 | Quien era local o residente al empezar la carrera lo sigue siendo siempre ahí | D6 no cambia |
| S6 | [D4](#decisiones-del-usuario-24-12-2026): es local en la región de su nacionalidad | Nacionalidad sin dato: como hoy |
| S7 | Los límites, la decisión del jugador y la IA leen el mismo dato (`residencyIn`) | El que se hace residente libera la plaza ese día |
| S8 | Una carrera anterior cuenta desde sus propios hechos: los fichajes que ya tenía | Sin fichajes: donde empezó la carrera |
| S9 | Bandas, 10 temporadas y más allá de 2031: importados titulares por liga antes y después, y también extranjeros **por origen** (ni de un país de la región ni empezaron en ella), porque la residencia solo cambia la etiqueta | La LCK no se llena de residentes nuevos |
| S10 | Al abrir la ficha desde el aviso de residencia con el puntero sobre la rueda, se ve el contrato (#2134) | Al moverlo dentro de una cuña aparece su motivo |

**Diseño.** Hoy `residencyIn` solo mira en qué liga empezó cada uno la carrera. Las temporadas en la región **no se guardan**: salen de los hechos de los fichajes, que la carrera ya lee al abrirse para rehacer las plantillas. Sin campo nuevo ni migración, y una carrera anterior cuenta bien también a quien cambió de club dentro de la región. No toca la partida.

**Hecho en #2046** (`career/residency.ts`, la única cuenta; países en `content/region-countries.ts`):

- **Cuenta** la temporada en que está en un club de la región desde el primer día de su liga y también al final. Una a medias no suma, pero tampoco rompe la racha; la rompen otra región o una temporada entera sin club.
- **Para #2047:** `market.players` da `residency` en la liga del usuario: `local`, `resident` con `since` (`null` si ya lo era al empezar) o `import` con `seasonsLeft`. El aviso de Inicio es un jugador suyo con `since` igual a la temporada en juego.
- **Hecho en #2047:** `market.overview` da `importPlayers` (los titulares importados y lo que le falta a cada uno) y `career.overview`, `residents`, hasta la primera serie del usuario.
- **País sin región conocida:** cuenta solo dónde empezó, como antes.

**Un fallo de hoy que resuelve S6.** Un coreano que empieza la carrera en la LCS cuenta como importado si vuelve a la LCK, porque solo se mira su liga inicial. S6 usa una tabla de países por región, que servirá también a los regens ([plan 16](16-regens-y-retiradas.md), N4).

## Troceado

| # | Issue | Tests | Depende de |
| --- | --- | --- | --- |
| 1 | [#2045](https://github.com/nbfrodri/riftlegends/issues/2045) `feat(career): how patient each AI board is, in the club card and offers` | M1–M6 | — |
| 2 | [#2046](https://github.com/nbfrodri/riftlegends/issues/2046) `feat(core): residency after years in a region` | S1–S8 | #1619 |
| 3 | [#2047](https://github.com/nbfrodri/riftlegends/issues/2047) `feat(desktop): residency in the player card, market header and Home` | La tabla de arriba, captura | #2046, #1885 |
| 4 | [#2048](https://github.com/nbfrodri/riftlegends/issues/2048) `test(calibration): imports per league over ten seasons` | S9 | #2046, #1705 |

#2045 actualiza la guía de [carrera](../guia/carrera.md) y #2047, la de [mercado](../guia/mercado.md).

## Decisiones del usuario (24-12-2026)

D2, D3 y D4, aprobadas por el usuario. D1, aprobada el 25-12-2026 junto con las pantallas de #2045.

| # | Pregunta | Decisión |
| --- | --- | --- |
| D1 | ¿Un club que pierde la paciencia te busca más? | **Sí:** cuenta el doble en las ofertas de pretemporada |
| D2 | ¿Cuántas temporadas hacen falta para ser residente? | **Cuatro seguidas.** Es la cifra que usó Riot (8 splits); en la realidad, desde 2016 los años ya no bastan |
| D3 | ¿Se pierde al irse a otra región? | **Sí** |
| D4 | ¿Quien vuelve a su país es local allí? | **Sí,** como en la regla real |
