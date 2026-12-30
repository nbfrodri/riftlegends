# Plan 22: noticias y rumores de fichajes

- **Estado:** aprobado por el usuario (24-12-2026), con las [decisiones de §5](#5-decisiones-del-usuario-24-12-2026); troceado en [§3](#3-troceado). Hechos #2043, #2044 y la [primera parte de #2081](#más-clases-2081); siguen el resto de #2081 (Fase 6) y los rumores (#2041, #2042 y #2079, Fase 8). Issue [#2011](https://github.com/nbfrodri/riftlegends/issues/2011).
- **Fase:** las noticias, en la 6 (decisión del usuario del 25-12, que cambia [D1](#5-decisiones-del-usuario-24-12-2026)); los rumores, en la 8.
- **Espera a:** los rumores, a #1619 y #1763 (la IA usa el perfil de su manager). Las noticias no esperan a nadie: cada clase entra cuando existe [su hecho](#qué-es-noticia).
- **Ya decidido:** las historias salen solo de hechos de la carrera; los rumores, solo del interés real de un club de la IA; como mucho un aviso por semana; de personas reales, solo hechos deportivos, sin citas ni motivos personales. Los fichajes ya tienen su lista en Mercado > Movimientos (#1888): aquí se cuentan, no se duplica la tabla.

**Conclusión.** La sección «Noticias» se llena cada lunes. Las **noticias** cuentan lo que pasó. Los **rumores** cuentan a quién mira un club de la IA antes de ofertar. Ningún rumor se inventa: si falla, es porque el club cambió de plan.

## Cómo se le explica al jugador

Cada lunes lees lo que ha pasado en tu liga y en el mundo: fichajes, títulos, premios, despidos y sorpresas. Antes y durante el mercado aparecen rumores: qué club busca jugador y a quién mira. Cada uno dice si es dudoso, probable o firme. Si el rumor es sobre tu jugador, puedes adelantarte y renovarlo; si es sobre alguien que quieres, puedes ofertar antes. Un rumor puede no cumplirse, porque los clubes cambian de idea.

| Dónde | Qué ve |
| --- | --- |
| Noticias | La semana elegida: una destacada, el resto en filas y los rumores aparte. Filtros: mi club, mi liga, todo. [Cómo es](#la-pantalla-2044) |
| Rumor | Jugador, club (en uno dudoso, solo su liga: [D2](#5-decisiones-del-usuario-24-12-2026)), posición que busca y fiabilidad en palabras, con un enlace a la ficha para renovar u ofertar |
| Tooltip de la fiabilidad | Por qué: «Es su primera opción desde hace dos semanas y puede pagarlo» |
| Rumor pasado | Cómo acabó: «Fichó», «Ofertó sin acuerdo», «Fichó a otro» o «No se movió» |
| Ficha del jugador, vista «Contrato» | El rumor vigente sobre él |
| Inicio | Un aviso por semana como mucho, y solo si te toca ([D3](#5-decisiones-del-usuario-24-12-2026)) |

## 1. Lista de tests

### Rumores (`packages/core/career/rumours.ts`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | Todo rumor corresponde a un jugador que ese club tiene ese día entre sus tres primeras opciones (se comprueba contra la lista de la IA) | Club sin huecos: sin rumores |
| R2 | La fiabilidad sigue su regla ([§2](#2-diseño)) y a más fiabilidad, más rumores acaban en oferta (bandas, 10 temporadas) | Club que se queda sin dinero |
| R3 | Calcularlos no cambia nada: con y sin rumores, los mismos fichajes y los mismos bytes en los demás hechos | Año entero de la IA |
| R4 | Solo desde cuatro semanas antes de cada ventana hasta su cierre, una vez por semana | Ligas con cierres distintos |
| R5 | Como mucho seis por semana, primero los de tus jugadores; uno por jugador, el más fiable | Dos clubes detrás del mismo |
| R6 | El motivo es siempre deportivo: la posición que busca el club | No sale el desglose de la IA ni su dinero |
| R7 | Se cierra con su desenlace al acabar la ventana, o antes si el jugador ficha, renueva o se retira | Despido del manager a mitad de rumor |

### Noticias (consulta sobre la caché de hechos)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| N1 | Cada noticia apunta a un hecho guardado; sin hecho, no hay noticia (fast-check) | Semana vacía: lo dice |
| N2 | Orden fijo por importancia y cercanía a ti; como mucho ocho por semana y tres de cada clase, salvo las tuyas; la mejor estrella nueva tiene sitio aunque haya más leyendas | La semana de la final de Worlds |
| N3 | Un mismo suceso da una sola noticia | Título y MVP de la misma final |
| N4 | Golden de todos los textos, en ES y EN, con valores fijos: así un cambio de la simulación no lo toca | Las dos variantes de cada uno |
| N5 | Los textos solo admiten club, persona, competición, cifra y fecha: sin citas, salud, vida privada ni opiniones | Repaso de todas las claves |

### Carrera y pantallas

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | Cerrar y reabrir da las mismas noticias y rumores | En lunes y a mitad de semana |
| C2 | Una carrera anterior muestra las noticias de sus hechos y ningún rumor viejo | Varias temporadas |
| U1 | Un solo aviso por semana en Inicio, aunque haya varias cosas; desaparece al abrir Noticias | Rumor y noticia tuyos la misma semana |
| U2 | Cabe a 1280×720; E2E: un rumor sobre tu jugador, lo abres y llegas a renovarlo | Lector de pantalla; EN |

## 2. Diseño

### De dónde sale un rumor

El mercado de la IA resuelve en el mismo día la oferta, la respuesta y el fichaje de un jugador con contrato, y borra las negociaciones que no acaban en firma. Así que el rumor no puede salir de las ofertas: llegaría tarde. Sale un paso antes, de la **lista de candidatos** (`shortlist` en `market-shortlist.ts`, #1619) con la que cada club elige.

Cada lunes se calcula esa lista **como si la ventana se abriera ese día**. Hoy la función solo acepta días de mercado; el primer issue le permite mirar la próxima ventana. No tira dados ni escribe nada en el mercado.

| Fiabilidad | Cuándo |
| --- | --- |
| Dudoso | Está entre sus tres primeras opciones, pero no es la primera o hoy no puede pagarlo |
| Probable | Es su primera opción y puede pagarlo |
| Firme | Lo mismo, dos lunes seguidos |

### Qué es noticia

| Clase | Noticia | Hecho del que cuelga |
| --- | --- | --- |
| `title` | Título, con el MVP de la final | `competition.stageFinished` de la última fase |
| `awards` | MVP y equipo ideal de una liga | El mismo, el de su última final del año |
| `weekly` | Equipo de la semana de tu liga: la mejor nota media de cada posición | La última serie de tu liga esa semana y los `match.ended` de todas |
| `balance` | Cierra el mercado de una liga: quién gastó más y el fichaje más caro | Los `market.transferred` con pago de toda la ventana |
| `reunion` | Un jugador se mide por primera vez al club que dejó esta temporada o la anterior | `competition.seriesRecorded`, si jugó |
| `youngster` | Un suplente de 20 años o menos pasa a titular en tu liga | `competition.seriesRecorded`, si jugó |
| `transfer` | Fichaje, venta, fin de contrato o rescisión; del staff, solo el head coach | `market.transferred`, `staff.signed`, `contract.expired`, `contract.released` |
| `retirement` | Retirada | `players.retired` ([plan 16](16-regens-y-retiradas.md)) |
| `manager` | Despido, relevo y tu propio cambio de club | `career.managerLeft`, `career.managerHired`, `career.sacked`, `career.offerAccepted` |
| `upset` | Gana quien tenía menos del 25 % según el [ranking](51-ranking-mundial.md) | `competition.seriesRecorded` |
| `ranking` | Nuevo número 1 del mundo | La última serie de la semana |
| `fans` | Un club gana puesto en la afición de su liga; si lo pierde, solo se cuenta el tuyo | `finance.budgetSet`, que ya guarda el puesto de antes y el de ahora |
| `popularity` | Un jugador pasa a ser «Estrella» o «Leyenda» | **Hecho nuevo** `career.playersAcclaimed`, en la pretemporada |
| `places` | Ligas con plaza extra en Worlds | El `competition.stageFinished` del MSI |
| `danger` | Un manager entra en peligro | **Hecho nuevo** `career.managerInDanger`, al dar el veredicto |
| `patch` | Campeones que suben o bajan, según tu staff | Espera a #999 (Fase 7): hoy ninguna carrera tiene parches |

- **Dos hechos nuevos, porque no se pueden rehacer después.** La popularidad depende del nivel de hoy y la confianza de una directiva de la IA no deja hecho. Se apuntan cuando ocurren. Una carrera anterior no tiene los de sus años pasados. `career.managerInDanger` guarda además la confianza de ese día, que la ficha del club ya enseña, y si fallar el próximo objetivo ya lo despide, que tiene su propio texto, y `market.transferred`, hasta qué temporada se firma.
- **La popularidad se mira una vez al año,** con todo lo ganado en la temporada que se cierra. A mitad de año, el núcleo aún no puede leer lo que se acaba de ganar.
- **Los parches (`patch`)** dirán la lectura de tu staff al salir el parche. Esa lectura cambia después, con las partidas y con el staff, así que #999 guarda junto a `meta.patched` los tiers que tu staff leyó antes y después; la noticia nunca lee el poder real.
- **Fuera por ahora:** las retiradas (`retirement`), que hoy no dejan hecho; los debuts, hasta que haya regens (#1692), y las rivalidades, hasta #2036.
- **Un suceso, una noticia.** Cada una dice de qué suceso es, y del mismo solo queda la más importante: el título tapa la sorpresa de su final, y tu llegada a un club, el despido de su manager. De quien se mueve dos veces en una semana solo se cuenta la última: si acaba contrato y firma, «Llega de» el club que dejó.

Una noticia lleva: id fijo (`clase:posición del hecho`, y el sujeto si el hecho cuenta varias), clase, plantilla y variante, sus **valores con nombre** (club, persona, competición, cifra o dinero), importancia de 1 a 3, cercanía (tú, tu liga, el mundo), día, pantalla a la que lleva y **lo que se dibuja** (`figure`). Las decisiones del [plan 55](55-decisiones-en-las-noticias.md) la citan por su id.

| `figure` | Qué trae | Clases |
| --- | --- | --- |
| `series` | Los dos clubes, el mejor jugador de cada uno, los games y lo que el ranking daba al ganador | Título, sorpresa |
| `move` | Club de origen y de destino, y hasta qué temporada | Fichajes, reencuentros |
| `lineup` | Los cinco jugadores, cada uno con su posición y el club en el que jugó; en el de la semana, con su nota | Premios, equipo de la semana |
| `table` | Unas filas con club, puesto y cifra, con la tuya marcada | Afición, ranking, balance del mercado |
| `trust` | La confianza de la directiva, la misma que enseña la ficha del club | Peligro |
| `places` | Cada liga con plaza extra y el club que la ganó | Plazas |

Las demás se dibujan con su persona y su club. Una clase nueva reutiliza una de estas o añade la suya. El texto tiene un titular y, casi siempre, una línea debajo.

**La línea de la temporada** (`career.newsSeason`) da un peso por semana: la suma de la importancia de sus noticias, o cero si no hubo. Las semanas sin ningún hecho también están, con peso cero.

**Añadir una clase** es una función que lee la semana y devuelve sus noticias (`packages/core/career/news`), sus textos ES y EN y sus tests. Los valores son de una lista cerrada, así que un texto no puede colar una opinión ni una causa (N5).

Los textos tienen dos variantes, elegidas por la posición del hecho, no al azar. El motivo de cada movimiento de la IA está en su hecho desde #1763; añadirlo a la noticia queda pendiente.

### Leer una semana

- La semana va de lunes a domingo, como el ranking, y se publica cuando la carrera pasa de su domingo o acaba la temporada. La pretemporada es la semana 0, desde la apertura del mercado en noviembre (#1741). Una semana ya publicada aún puede sumar lo que hagas en el mercado antes del siguiente día de juego.
- Una tabla caché, `projections_weeks`, guarda el primer hecho de cada semana. Leer una es leer sus hechos por posición, más el ranking, los títulos y los premios de ese trozo: nunca la carrera entera. **Sin migración:** se rehace al abrir.
- **Medido** en una carrera real de tres años (409.000 hechos): una semana, 2 ms de mediana y 18 ms la peor (fin de varias ligas, con sus premios). La línea de un año, unos 130 ms la primera vez; después solo se mira la última semana.
- La noticia depende solo de lo que había esa semana, también tu club de entonces. Reabrir da lo mismo (C1).
- **Aviso de Inicio:** la vista de la última semana marca una noticia como mucho, y solo si va contigo: tu club o alguien con quien negocias. Se apaga al abrir Noticias.

Algunas noticias que te tocan piden además una decisión, si pregunta la prensa o la afición: [plan 55](55-decisiones-en-las-noticias.md). Lo que va dirigido a ti (ofertas, peticiones, directiva, staff) llega al [correo](56-correo-del-manager.md).

### Personas reales

La pantalla dice «Noticias de esta carrera», para que nadie las tome por reales. Un rumor habla de lo que busca el club, nunca de lo que quiere el jugador.

### La pantalla (#2044)

Diseño «Portada ilustrada», elegido por el usuario el 26-12 entre cinco (`careers/news/`).

- **Destacada e intercambio.** La primera noticia va en grande y las demás en filas; con una o dos, en casillas con el dibujo encima. Al elegir una, cambia su sitio con la grande y el foco se queda donde estaba.
- **Un dibujo por `figure`,** el mismo en grande y en pequeño. Sin `figure`, la persona y su club, o solo el club.
- **La línea de la temporada** sustituye a «Anterior» y «Siguiente»: un botón de radio por semana cerrada (flechas, Inicio y Fin), y con el ratón pulsado se recorre. Semana, filtro y noticia van en la ruta, así que volver de una ficha deja todo igual.
- **Sin noticias:** los cinco titulares de tu club y una frase, distinta en la primera semana de la carrera.
- **Aviso de Inicio:** la última semana abierta se recuerda por carrera (`riftlegends.news.seen`), también al reabrirla. Abre Noticias en lo que cuenta. La afición, los cambios de manager y las plazas de Worlds no lo usan, porque ya tienen su propio aviso.
- **Decisiones del plan 55 (#2090):** la de prensa o afición ocupa la columna de la destacada; «Tus promesas» va bajo ella o, si hay una decisión, en la derecha.

### Guardado y coste

- **Noticias:** no se guardan; se leen de los hechos ([cómo](#leer-una-semana)). Los dos hechos nuevos ocupan menos de 5 KB al año.
- **Rumores:** un hecho nuevo al nacer y otro al cerrarse, porque no se pueden rehacer después. Hasta unos 70 al año (seis por semana, doce semanas), unos 20 KB estimados. Los abiertos van en un campo opcional del mercado. **Sin migración.** Una versión anterior de la app no abre la carrera.
- **CPU:** una pasada por los clubes de la IA, unas doce semanas al año. Se mide con `season-year.bench`; si pasa del 2 %, se miran solo los clubes de tu liga y los que siguen a tus jugadores.
- **Sin efecto propio:** un rumor no mueve la moral, el precio ni a otros clubes.

### Más clases (#2081)

Primera parte: `weekly`, `balance`, `reunion` y `youngster`. Ninguna guarda nada nuevo.

- **El equipo de la semana es relleno:** va detrás de cualquier otra noticia de su importancia, así que solo abre la semana si no hay más, y es la primera en caer al llegar a ocho. En cada posición solo cuentan quienes jugaron al menos la mitad de partidas que quien más jugó en ella esa semana; dos partidas bastan siempre, para no dejar fuera a quien gana su serie por la vía rápida. Los empates, por partidas jugadas y después por id.
- **El balance se cuenta la semana en que cierra la ventana,** con lo pagado desde que abrió. Sin ningún pago no hay noticia.
- **Un reencuentro se cuenta una vez,** en la primera serie entre los dos clubes desde que firmó, si dejó el otro esta temporada o la anterior. Si esa serie fue una sorpresa o dio un título, se cuenta eso y no el reencuentro (N3).
- **Quién era suplente lo dicen las partidas:** ya estaba en el club en su serie anterior, no había jugado nunca con él en la carrera ni la empezó allí de titular, y juega la serie entera.
- **Lectura:** las partidas de tu liga de esa semana, los traspasos de la ventana que cierra y, para reencuentros y suplentes, la serie anterior del club. Solo si ese suplente ya cumple todo lo demás se miran las series más antiguas de su club.

| Fuera | Por qué |
| --- | --- |
| Quién se ha reforzado más | Ningún hecho guarda el nivel de cada plantilla ese día. Con el de hoy, una semana antigua cambiaría al evolucionar los jugadores (#1432) |
| Subida fuerte de nivel | Lo mismo: no hay historial de niveles |
| Debut | Ningún hecho dice si alguien había jugado antes de la carrera; espera a los regens (#1692) |
| Récords (#1726), derbis (#2036), otras regiones, previa y resumen de la semana, y «tal día como hoy» | Más adelante, en la segunda parte de #2081 |

## 3. Troceado

| # | Issue | Tests | Depende de |
| --- | --- | --- | --- |
| 1 | [#2041](https://github.com/nbfrodri/riftlegends/issues/2041) `feat(core): weekly transfer rumours from the AI's shortlists` | R1, R3–R7, C1, C2 | #1619, #1763 |
| 2 | [#2042](https://github.com/nbfrodri/riftlegends/issues/2042) `test(calibration): how often each rumour comes true` | R2 | #2041 |
| 3 | [#2043](https://github.com/nbfrodri/riftlegends/issues/2043) `feat(career): weekly news from the career's facts` | N1–N5, C1, C2 | — |
| 4 | [#2044](https://github.com/nbfrodri/riftlegends/issues/2044) `feat(desktop): news screen and the weekly notice` | U1, U2 con noticias | #2043 |
| 5 | [#2079](https://github.com/nbfrodri/riftlegends/issues/2079) `feat(desktop): transfer rumours in the news screen and the player card` | U1, U2 con rumores | #2041, #2044 |
| 6 | [#2081](https://github.com/nbfrodri/riftlegends/issues/2081) `feat(career): records, reunions, team of the week and more news` | N1–N5 con cada clase | #2043 |

La página del jugador es [Noticias](../guia/noticias.md).

## 4. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Noticias que se repiten o aburren | Tope semanal, orden por importancia y una sola por suceso |
| El rumor da demasiada ventaja | Da nombre y posición, no la cifra, y el dudoso calla el club; el rival también puede ofertar antes |
| Rumores que casi nunca se cumplen | R2 mide cada palabra; si «Firme» no pasa de la mitad, se cambia la regla, no el texto |

## 5. Decisiones del usuario (24-12-2026)

Todas las recomendaciones, aprobadas por el usuario. El 25-12 cambió D1 y añadió cuatro clases: afición y popularidad, parches y meta según tu staff, plazas para Worlds y managers en peligro.

| # | Pregunta | Decisión |
| --- | --- | --- |
| D1 | ¿Cuándo se hace? | **Las noticias, en la Fase 6; los rumores, en la 8** (25-12; antes, todo en la 8) |
| D2 | ¿Qué enseña un rumor dudoso? | **El jugador, pero no el club** («un club de la LCK») |
| D3 | ¿Qué avisa en Inicio? | **Solo lo tuyo:** tu club, tus jugadores o alguien por quien negocias |
