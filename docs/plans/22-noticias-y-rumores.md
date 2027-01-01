# Plan 22: noticias y rumores de fichajes

- **Estado:** aprobado por el usuario (24-12-2026), con las [decisiones de §5](#5-decisiones-del-usuario-24-12-2026); troceado en [§3](#3-troceado). Hechos #2043, #2044 y la [primera parte de #2081](#más-clases-2081); siguen el resto de #2081 (Fase 6) y los rumores (#2041, #2042 y #2079, Fase 8). También [más noticias de otras ligas e internacionales](#noticias-de-todas-las-ligas-y-de-los-internacionales-2234) (#2234), aprobado el 30-12. Issue [#2011](https://github.com/nbfrodri/riftlegends/issues/2011).
- **Fase:** las noticias, en la 6 (decisión del usuario del 25-12, que cambia [D1](#5-decisiones-del-usuario-24-12-2026)); los rumores, en la 8.
- **Espera a:** los rumores, a #1619 y #1763 (la IA usa el perfil de su manager). Las noticias no esperan a nadie: cada clase entra cuando existe [su hecho](#qué-es-noticia).
- **Ya decidido:** las historias salen solo de hechos de la carrera; los rumores, solo del interés real de un club de la IA; como mucho un aviso por semana; de personas reales, solo hechos deportivos, sin citas ni motivos personales. Los fichajes ya tienen su lista en Mercado > Movimientos (#1888): aquí se cuentan, no se duplica la tabla.

**Conclusión.** La sección «Noticias» se llena cada lunes. Las **noticias** cuentan lo que pasó. Los **rumores** cuentan a quién mira un club de la IA antes de ofertar. Ningún rumor se inventa: si falla, es porque el club cambió de plan.

## Cómo se le explica al jugador

Cada lunes lees lo que ha pasado en tu liga y en el mundo: fichajes, títulos, premios, despidos y sorpresas. Antes y durante el mercado aparecen rumores: qué club busca jugador y a quién mira. Cada uno dice si es dudoso, probable o firme. Si el rumor es sobre tu jugador, puedes adelantarte y renovarlo; si es sobre alguien que quieres, puedes ofertar antes. Un rumor puede no cumplirse, porque los clubes cambian de idea.

| Dónde | Qué ve |
| --- | --- |
| Noticias | La semana elegida: una en portada, el resto alrededor y los rumores aparte. Filtros: mi club, mi liga, todo. [Cómo es](#la-pantalla-2255) |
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
| N1 | Cada noticia apunta a un hecho guardado; sin hecho, no hay noticia (fast-check) | Semana sin partidos: dice cuándo vuelven |
| N2 | Orden fijo por importancia y cercanía a ti; como mucho ocho por semana y tres de cada clase, salvo los títulos y las tuyas; a igual importancia, las de tu liga entran antes que las del mundo; la mejor estrella nueva tiene sitio aunque haya más leyendas | La semana de la final de Worlds |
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
| `title` | Título del año y de cada split, con el MVP de la final | `competition.stageFinished` de la última fase de cada split |
| `awards` | MVP y equipo ideal de una liga | El mismo, el de su última final del año |
| `weekly` | Equipo de la semana: la mejor nota media de cada posición en tu liga o, si no juega, en [otra competición](#noticias-de-todas-las-ligas-y-de-los-internacionales-2234) | Su última serie de esa semana y los `match.ended` de todas |
| `event` | Cómo va un internacional esa semana y cada finalista | `competition.drawn`, `competition.stageFinished` y `competition.seriesRecorded` |
| `qualified` | Los clubes de una liga que van a un internacional | `competition.qualified` |
| `regular` | Acaba una fase con tabla de una liga | `competition.stageFinished` |
| `playoffs` | Quién cae en las eliminatorias de una liga y quiénes juegan la final | `competition.seriesRecorded` |
| `streak` | Una racha larga, como está el domingo | `competition.seriesRecorded` |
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
| `move` | Club de origen y de destino | Fichajes, reencuentros |
| `lineup` | Los cinco jugadores, cada uno con su posición y el club en el que jugó; en el de la semana, con su nota | Premios, equipo de la semana |
| `table` | Unas filas con club, puesto y cifra, con la tuya marcada | Afición, ranking, balance del mercado, fin de una fase |
| `trust` | La confianza de la directiva, la misma que enseña la ficha del club | Peligro |
| `places` | Cada liga con plaza y el club que la tiene | Plaza extra, clubes que van a un internacional |
| `clubs` | Los clubes de una competición, apagados los eliminados | Eliminatorias, cómo va un internacional |
| `run` | Las últimas series de una racha, hasta ocho, con rival y resultado | Rachas |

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

### La pantalla (#2255)

Diseño «Primera plana» con la portada del «Cartel», elegido por el usuario el 30-12 (`careers/news/`). Sustituye a «Portada ilustrada» (#2044).

- **La foto dice quién y la franja dice qué.** El color del club solo sale en la foto de la portada. El de la clase de noticia, solo en la franja de la portada y en el bloque de la cifra de las demás; los dos salen de `kinds.ts`.
- **Una cifra por noticia,** con dos palabras como mucho: «3–1», «10 % de ganar», «3 siguen», «7,1 de nota».
- **El hueco depende de cuántas hay,** de 1 a 8 (`mosaic.ts`), y llenan siempre la página. Al elegir una, cambia su sitio con la portada y el foco se queda donde estaba. La portada entera abre su ficha.
- **Portadas:** los cinco de un club; un duelo, con el que gana en color y el otro en gris; dos clubes en color si aún no han jugado; quien cambia de club, entre los dos escudos; los mejores, cada uno sobre el color de su club; y solo escudos si no hay gente.
- **Color de los clubes:** una tabla propia y revisada, `assets/club-colours.ts`, con el fondo y el lado oscuro donde va el escudo. Un test exige una entrada por club del contenido real y que su logo se vea sobre cada fondo en el que va; el que no se ve en lo oscuro lleva una placa clara. Quien no está en ella (modo ficticio, segundas divisiones) va en gris. No cuenta en `content_version`.
- **Datos que se añaden a la noticia,** leídos de la carrera: las series de la racha (`run`, hasta ocho) y los cinco que jugaron de un club (`fives`). Si la carrera no sabe quién jugó, va solo el escudo, nunca los cinco de hoy.
- **Quien no tiene foto** sale dibujado a la altura de los demás.
- **La línea de la temporada** sustituye a «Anterior» y «Siguiente»: un botón de radio por semana cerrada (flechas, Inicio y Fin), y con el ratón pulsado se recorre. Semana, filtro y noticia van en la ruta, así que volver de una ficha deja todo igual.
- **Sin noticias:** los cinco titulares de tu club y una frase: cuándo vuelve el juego si no hubo partidos (`resumes` en la vista) y otra distinta en la primera semana de la carrera.
- **Aviso de Inicio:** la última semana abierta se recuerda por carrera (`riftlegends.news.seen`), también al reabrirla. Abre Noticias en lo que cuenta. La afición, los cambios de manager y las plazas de Worlds no lo usan, porque ya tienen su propio aviso.
- **Decisiones del plan 55 (#2090):** la de prensa o afición ocupa la columna de la destacada; «Tus promesas» va bajo ella o, si hay una decisión, en la derecha. Con cualquiera de las dos, las demás noticias van en una columna; si junto a una decisión hay muchas, solo con su cifra y su titular, y la lista se desplaza.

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

### Noticias de todas las ligas y de los internacionales (#2234)

**Aprobado por el usuario (30-12-2026)**, con sus clases, textos y reglas. [Hecho](#troceado-de-2234). Su petición: con «Todo» salen muchas semanas tranquilas. Medido, tiene razón: **de las 75 semanas con partidos de dos temporadas, 17 salen vacías y 19 con una sola noticia.** Con lo propuesto no queda ninguna vacía y solo una se queda en una noticia.

#### La medida

Una carrera real de dos temporadas completas (2026 y 2027) con Team Vitality, de la LEC, y sus series simuladas. Son 90 semanas; en 15 no se juega nada. «Antes» sale del juego. «Después» es un prototipo sobre los hechos guardados de esa misma carrera, así que al construirlo las cifras pueden moverse un poco. Es una sola carrera: con otro club cambian «Mi liga» y «Mi club».

| Semanas con partidos (75) | Antes: 0 / 1 / 2 o más | Después: 0 / 1 / 2 o más |
| --- | --- | --- |
| Todo | 17 / 19 / 39 | **0 / 1 / 74** |
| Mi liga | 37 / 28 / 10 | 30 / 13 / 32 |
| Mi liga, solo las 30 en que juega la LEC | 0 / 21 / 9 | 0 / 2 / 28 |
| Mi club | 74 / 1 / 0 | 59 / 15 / 1 |

| En «Todo» | Antes | Después |
| --- | --- | --- |
| Noticias por semana con partidos | 2,2 | 5,0 |
| Semanas llenas (ocho), de 90 | 4 | 20 |

- **Cuándo salen vacías.** En 2026: play-in de la LCK Cup y playoffs de la LPL (febrero), playoffs del CBLOL (mayo), **la primera semana del MSI** (junio), playoffs de la LCP y de la LCK (agosto) y **el play-in de Worlds** (octubre). En 2027, parecido: otra vez finales de liga sueltas y la primera semana del MSI.
- **Qué llena las demás.** Sorpresas (57 en dos años), equipo de la semana (28), reencuentros (20), fichajes (19) y títulos (18). Fuera del mercado, casi todo depende de que haya una sorpresa o juegue tu liga.
- **Falta un hecho que ya se guarda:** solo es noticia el título de la última final del año. **Los 11 títulos de split de cada año no salen**, tampoco los tuyos: Vitality ganó el Winter Split de 2026 y Noticias no lo contó.
- **Las 13 semanas vacías sin partidos** (antes de First Stand y del MSI, a finales de abril y antes de Worlds) siguen vacías: no ha pasado nada.

#### Las clases

Todas leen hechos que ya existen: sin hechos nuevos ni migración, y valen para las carreras guardadas. «Veces» son las que salen en esas dos temporadas, tras los topes.

| Clase | Qué cuenta | Hecho del que cuelga | Importancia | Dibujo | Veces |
| --- | --- | --- | --- | --- | --- |
| `title` (se amplía) | El título de cada split | `competition.stageFinished`, por `projections_titles` | 2 | `series` | +22 |
| `event` (nueva) | Cómo va un internacional: sorteo, quién pasa de fase, invictos del Swiss, eliminados y cada finalista | `competition.drawn`, `competition.stageFinished` y `competition.seriesRecorded` | 2 | `clubs`; el finalista, `series` | 28 |
| `playoffs` (nueva) | Eliminatorias de una liga, play-in incluido: quién cae y quiénes juegan la final | `competition.seriesRecorded` | 1 | **Nuevo**, `clubs` | 43 |
| `regular` (nueva) | Acaba una fase con tabla: el primero y quién queda fuera; si es tu liga, cómo quedas tú | `competition.stageFinished` | 1 | `table`, con las victorias como unidad nueva | 31 |
| `qualified` (nueva) | Los clubes de una liga que van a First Stand, MSI o Worlds | `competition.qualified` | 1 | `places` | 25 |
| `streak` (nueva) | 7 victorias seguidas en cualquier liga; en la tuya, 5 victorias o derrotas. Se repite cada tres más | `competition.seriesRecorded` | 1, relleno | El club, sin `figure` | 28 |
| `weekly` (se amplía) | Si tu liga no juega, el equipo de la semana del internacional o de la liga que más jugó | El de hoy | 1, relleno | `lineup` | 44 de fuera de tu liga |

- **Qué arregla cada una.** Semanas vacías con partidos, sumándolas en orden: 17 hoy, 12 con `title`, 11 con `qualified`, 8 con `event`, 7 con `regular`, 1 con `playoffs` y 0 con `weekly`.
- **`weekly` es la garantía:** si se juega algo, hay equipo de la semana. Si alguien es el mejor en dos posiciones, sale en la primera y la otra es del siguiente.
- **Internacionales:** First Stand, MSI y Worlds, los que tiene el contenido. **EWC no está en el contenido**; si entra, `event` lo cubre sin cambios.
- **`clubs`,** el único dibujo nuevo: el logo de la competición y los escudos, apagados los eliminados. También dibuja cómo va un internacional, en vez de `places`, que la propuesta pedía: caben los ocho de cuartos y no hace falta la liga de cada uno.
- **Quién está fuera** lo dice el formato: quien ya no puede llegar a la fase que cierra su split o su torneo. Una serie de sembrado que no da plaza (LCP, puestos 5 y 6) no mantiene a nadie dentro. Se lee de las series posteriores y, en la temporada en juego, de las que aún esperan las fases, así que jugar más semanas no cambia una anterior.
- **Fuera de qué:** siempre del split («fuera del Summer Split de la LCP»), nunca de la liga. En las rondas 1 y 2 de la LCK, sin Road to MSI: todos siguen en las rondas 3 y 4.
- **La eliminación de tu club se cuenta siempre,** la semana en que pasa o al acabar su tabla, también si esa semana hay título.
- **En una liga con varias tablas a la vez** (LPL), se cuenta la del grupo de arriba, o la tuya, con el nombre que le da Competición. «Fase regular» solo se dice donde lo es.

**Un suceso, una noticia (N3).** Por competición y semana hay una sola de `event` (más las de finalistas), una de `playoffs` y una de `regular`. La semana de la final, el título sustituye al estado del torneo, a sus finalistas, a las eliminatorias y a la racha que acaba en esa final, salvo que tu club cayera antes. Si solo va a un internacional el campeón, lo cuenta el título y no `qualified`. El finalista tapa la sorpresa de su serie, y su dibujo ya enseña lo que daba el ranking.

#### Textos

Dos variantes de titular y una línea debajo. Los valores son los de siempre más `split`, `clubs` (lista) y `count`. Hace falta otra forma del nombre: en ES, con «de» («del MSI», «de Worlds», «de la LEC»), también para el equipo de la semana de un internacional; en EN, sin artículo.

| Plantilla | ES | EN |
| --- | --- | --- |
| `titleSplit` | «Team Vitality gana el Winter Split de la LEC» / «El Winter Split de la LEC es para Team Vitality». *3–1 a Movistar KOI en la final, con Lyncas de MVP* | “Team Vitality win the LEC Winter Split” / “The LEC Winter Split goes to Team Vitality”. *3–1 over Movistar KOI in the final, with Lyncas as Finals MVP* |
| `eventDraw` | «Ya hay cruces en Worlds» / «Sorteo hecho en Worlds». *GIANTX empieza contra Sentinels* | “The draw is set at Worlds” / “First opponents drawn at Worlds”. *GIANTX open against Sentinels* |
| `eventThrough` | «Ya se sabe quién sigue en Worlds» / «Pasan de fase en Worlds». *Siguen Gen.G, JD Gaming y Team Liquid* | “Who goes through at Worlds” / “The next stage is set at Worlds”. *Through: Gen.G, JD Gaming and Team Liquid* |
| `eventUnbeaten` | «Quién sigue invicto en Worlds» / «Los invictos en Worlds». *Sin perder: Gen.G y JD Gaming* | “Who is still unbeaten at Worlds” / “The unbeaten teams at Worlds”. *No losses: Gen.G and JD Gaming* |
| `eventOut` | «Eliminados en el MSI» / «Quién se despide en el MSI». *Quedan fuera Natus Vincere y Team Liquid* | “Knocked out at MSI” / “Who goes home at MSI”. *Out: Natus Vincere and Team Liquid* |
| `eventFinalist` | «Gen.G llega a la final de Worlds» / «Gen.G, finalista de Worlds». *Gana 3–0 a Team Secret Whales* | “Gen.G reach the Worlds final” / “Gen.G are Worlds finalists”. *3–0 over Team Secret Whales* |
| `playoffsOut` | «Menos equipos en el Summer Split de la LCK» / «Más eliminados en el Summer Split de la LCK». *Quedan fuera Dplus Kia y Nongshim RedForce; siguen 3* | “Fewer teams left in the LCK Summer Split” / “More teams out of the LCK Summer Split”. *Out: Dplus Kia and Nongshim RedForce; 3 still in* |
| `playoffsFinal` | «Karmine Corp y Movistar KOI, a la final del Summer Split de la LEC» / «La final del Summer Split de la LEC: Karmine Corp contra Movistar KOI». *Quedan fuera GIANTX y SK Gaming* | “Karmine Corp and Movistar KOI reach the final of the LEC Summer Split” / “The final of the LEC Summer Split: Karmine Corp against Movistar KOI”. *Out: GIANTX and SK Gaming* |
| `playoffsEnd` | «Todo decidido en el Road to MSI de la LCK» / «Los últimos eliminados en el Road to MSI de la LCK». *Queda fuera T1* | “All decided in the LCK Road to MSI” / “The last teams out of the LCK Road to MSI”. *Out: T1* |
| `regular` | «Karmine Corp acaba primero la fase regular en la LEC» / «La fase regular en la LEC, para Karmine Corp». *Quedan fuera del Summer Split de la LEC: Shifters y SK Gaming* | “Karmine Corp top the regular season in the LEC” / “The regular season in the LEC goes to Karmine Corp”. *Out of the LEC Summer Split: Shifters and SK Gaming* |
| `group` | «Grupo intermedio de la LPL: Team WE acaba primero» / «Grupo intermedio de la LPL, para Team WE». En la LCK: *KT Rolster y DRX se quedan sin Road to MSI* | “LPL Middle group: Team WE finish first” / “Team WE top the LPL Middle group”. *KT Rolster and DRX miss the Road to MSI* |
| `regularThrough` | «Team Vitality sigue adelante en la LEC» / «Team Vitality pasa de fase en la LEC». *Acaba en el puesto 2; el primero es Karmine Corp* | “Team Vitality go through in the LEC” / “Team Vitality make the next stage in the LEC”. *They finish in place 2; Karmine Corp top the table* |
| `regularOut` | «Team Vitality queda fuera del Spring Split de la LEC» / «Team Vitality se despide del Spring Split de la LEC». *Acaba en el puesto 8; el primero es Karmine Corp* | “Team Vitality are out of the LEC Spring Split” / “Team Vitality bow out of the LEC Spring Split”. *They finish in place 8; Karmine Corp top the table* |
| `regularMissed` | «KT Rolster se queda sin Road to MSI» / «Sin Road to MSI para KT Rolster». *Rondas 1 y 2: puesto 7; el primero es T1* | “KT Rolster miss the Road to MSI” / “No Road to MSI for KT Rolster”. *Rounds 1 and 2: place 7; T1 top the table* |
| `qualified` | «Decididas las plazas de la LCK en Worlds» / «Ya están los clubes de la LCK en Worlds». *Van Gen.G, Hanwha Life Esports y BNK FEARX* | “The LCK places at Worlds are decided” / “The LCK teams for Worlds are set”. *Going: Gen.G, Hanwha Life Esports and BNK FEARX* |
| `streakWins` | «Gen.G suma 7 victorias seguidas» / «Racha de Gen.G: 7 victorias». *La última, 2–0 a T1 en la LCK* | “Gen.G win 7 in a row” / “Gen.G on a run: 7 wins”. *The latest, 2–0 over T1 in the LCK* |
| `streakLosses` | «Fnatic suma 5 derrotas seguidas» / «Racha de Fnatic: 5 derrotas». *La última, 0–1 contra GIANTX en la LEC* | “Fnatic lose 5 in a row” / “Fnatic on a run: 5 losses”. *The latest, 0–1 against GIANTX in the LEC* |

Los clubes, cifras y cruces de la tabla son ejemplos. En una lista, tu club va primero y nadie se omite.

#### El ruido

| Regla | Decidido |
| --- | --- |
| Ocho por semana | **No cambia.** Se llena en 20 semanas de 90, en vez de 4: mercado, cierres de fase y finales |
| Tres por clase | **No cambia, salvo los títulos,** que no tienen tope: la semana que acaban cuatro splits se perdía uno |
| Lo tuyo | **Primero, como hoy,** y sin tope por clase |
| Tu liga | **Cambia:** a igual importancia, sus noticias entran antes que las del mundo, también el relleno. Hoy «Mi liga» filtra lo que ya pasó el tope de ocho y puede perder las suyas. Las semanas en que juega la LEC y «Mi liga» tiene una sola noticia bajan así de 6 a 2 |
| Relleno | `streak` va con `weekly`: detrás de lo demás de su importancia. La racha se cuenta el domingo, una por club y solo si sigue viva |

**La semana sin partidos** dice «Semana sin partidos. Vuelve el MSI el 25 de junio» / “No matches this week. MSI returns on June 25”, en vez de «Una semana tranquila», que parecía un fallo. No es una noticia: sale del calendario y, en un año ya cerrado, de lo que se jugó. Si ese día vuelven varias, nombra tu liga y, si no, el internacional.

#### Fuera

| Candidata | Por qué |
| --- | --- |
| Clasificado o eliminado por cuentas, antes de acabar la fase | 16 en dos años, y casi siempre una semana antes de `regular`, que ya lo dice. Si Inicio llega a calcularlo para tu club, se reutiliza |
| Cambio de líder | 3 en dos años, las 3 en la LEC: las fases se juegan en pocas semanas |
| Duelo entre los dos primeros | Cae en semanas ya llenas: de 25 en dos años salían 9 |
| Jugador en racha (mejor nota de tres series seguidas) | 36 en dos años, y salían 16. Espera a la forma ([plan 57](57-forma-de-los-jugadores.md)), para no tener dos ideas de «en racha» |
| Más sorpresas, con un límite mayor del 25 % | Ya son la clase que más se corta, y con más dejarían de serlo |
| Cuartos de Worlds, uno a uno | Coinciden con las semifinales, la final y el título |
| Previa de la semana | Ya está en la segunda parte de [#2081](#más-clases-2081) |

#### Tests

- **Límite:** con el calendario real y dos temporadas, **ninguna semana en la que se juegue algo sale vacía en «Todo»** (`weeks-real.test.ts`, grupo lento, con resultados inventados). Con las seis partes, 73 de las 75 semanas con partidos tienen dos noticias o más (medido el 30-12, antes de repartir las ligas en sus semanas reales, #2246).
- **La garantía, aparte:** una semana con una sola serie de cualquier competición da al menos una noticia, también sin club.
- **N1–N5 con cada clase:** golden ES y EN, un suceso una noticia y el orden nuevo con fast-check. Los títulos no se cortan, salvo que ocho más importantes o tuyas llenen la semana.
- **Todos los formatos:** `exits-real.test.ts` cuenta un año del calendario real con cada club como tuyo: su eliminación sale una vez en cada split y torneo, y nadie dibujado como vivo está fuera.
- **C1 y C2:** lo eliminado se decide solo con los hechos hasta ese domingo; jugar más semanas no cambia una anterior.
- **Coste:** la semana peor se mide otra vez frente a los 18 ms de hoy. Cuidado con `streak`, que mira series anteriores de cada club.

#### Troceado de #2234

| # | Parte | Depende de |
| --- | --- | --- |
| 1 (hecha) | `fix(career): tell every split title in the news`, con los títulos sin tope por clase | — |
| 2 (hecha) | `feat(career): a team of the week whenever anything is played`, con el límite de semanas vacías y el orden de tu liga | 1 |
| 3 (hecha) | `feat(career): follow the internationals in the news` (`event`, `qualified`) | 1 |
| 4 (hecha) | `feat(career): regular season ends and knockouts of every league` (`regular`, `playoffs`) | 1 |
| 5 (hecha) | `feat(career): winning and losing streaks in the news` | 2 |
| 6 (hecha) | `feat(desktop): weeks without matches say when play returns` | — |

Van en un solo PR. Cada parte lleva sus textos, su dibujo y la [guía](../guia/noticias.md). Con 1 y 2 ya no hay semanas vacías; 3 y 4 son las que hablan de verdad de otras ligas y torneos.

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
