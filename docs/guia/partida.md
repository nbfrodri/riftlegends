# Cómo se decide una partida

Planes: [08, simulación de partida](../plans/08-simulacion-de-partida.md), [34, atributos nuevos](../plans/34-atributos-nuevos.md), [35, objetivos del parche](../plans/35-objetivos-del-parche.md), [36, backdoor](../plans/36-backdoor.md) y [46, objetos reales](../plans/46-objetos-reales.md). Decisiones: [simulacion.md](../decisions/simulacion.md).

**En resumen:** la partida se juega minuto a minuto hasta que cae un nexo. Cada jugada es una **disputa**: los dos lados suman sus ventajas, de ahí sale una probabilidad y una tirada decide. Nadie fija el ganador antes. Tú influyes con el draft, los roles y el plan de partida.

## Cómo va una partida

| Momento | Qué se disputa |
| --- | --- |
| Antes del minuto 14 (temprana) | Líneas (cada una, una vez cada 3 minutos), ganks cuando el jungla los busca, dives, invasiones, roams, primeros dragones, larvas y alguna escaramuza en la jungla |
| Del 14 al 25 (media) | Heraldo, torres, peleas y cazadas |
| Desde el 26 (tardía) | Barón, anciano, peleas grandes y asedios |
| Final | Cae un nexo; duración, bajas y estadísticas son consecuencia |

**La partida no sigue un guion fijo** (plan 45):

- **Líneas:** cada línea pelea una vez en cada tramo de 3 minutos (del 2 al 4, del 5 al 7, del 8 al 10 y del 11 al 13), en un minuto propio. Quien gana la línea cobra oro de presión. **Ejemplo:** un mid con Presión de línea 72 cobra unos 150. Alguna acaba en baja, más al principio que hacia el 14:00, como en el pro.
- **Placas en las líneas:** del 2:00 al 15:00, las torres exteriores pierden placas al ritmo de los pros. Depende del minuto, de la calle y de las que ya les faltan: casi ninguna antes del 5:00 y muchas menos en mid que en top y bot. Las toma el equipo que gana la línea en ese momento, por los mismos motivos que ves en su desglose (desde el 14:00, los de un asedio). Cada placa da 120 de oro a los de esa línea, y en bot el ADC se lleva el 80 %. La quinta tira la torre.
- **Ganks:** cada minuto del 3 al 14 puede haber uno o ninguno, y cada vez son más habituales, como en el pro: desde el 11:00 hay 3 por cada 2 del principio. Hay más con junglas de Escaramuzas y Presión de línea altas y con un plan de ritmo rápido. Una partida puede no tener ninguno, o dos seguidos. La primera víctima tiene que ser de esa línea. Si no queda nadie vivo en ella, el gank acaba sin baja. El jungla sí puede caer en la respuesta. Como en el pro, un gank con baja no siempre acaba ahí: en unos 3 de cada 10 llega una respuesta en los segundos siguientes, casi siempre en la misma línea y a veces en el río o la jungla de al lado, con más bajas del lado cazado, del que gankeó o de los dos (el contragank). Quién cae sigue el reparto pro según la línea y quién murió en el gank: **ejemplo:** si el gank mata al ADC, la siguiente baja de su lado suele ser su support. Un jugador de otra línea cae en la suya, y en una línea solo matan sus laners y los junglas. Si el mid o el support de otra línea ya está en la jugada, eso es un roam y no hay respuesta aparte.
- **Larvas:** se disputan algún minuto mientras están vivas, y a veces nadie las toma antes de que se vayan. Las toma todas un equipo o se reparten 2-1.
- **Peleas:** desde el 2:00, con el ritmo de las partidas pro: pocas antes del 14:00 (escaramuzas en la jungla y los fosos; las de las líneas salen de las líneas y de los ganks y sus respuestas), más hasta el 22:00, y más aún desde ahí y desde el 28:00. Desde el 14:00, 2 de cada 10 son en la jungla, como en el pro, y el resto en los fosos (ahí van también las que los pros juegan en el río, en las líneas y en las bases). **Ejemplo:** cada 10 minutos hay unas 2 peleas de dos o más muertes del 14:00 al 22:00, casi 3 hasta el 28:00 y 3 y media desde ahí, como en el pro. Las de antes del 14:00 son pequeñas, como en el pro: una de cada cinco es un 1 por 1 y pocas se ganan por 3 o más. Desde el 14:00 crecen con la partida, también como en el pro: cada pelea deja dos o más muertos, de media unos 3,3 hasta el 25:00 y 3,8 después, y una de cada 13 acaba en ace hasta el 25:00 y una de cada 6 después. Los equipos agresivos pierden más jugadores en ellas, y el bien posicionado, menos. Pocos aces son el pentakill de un solo jugador: 1 de cada 29 en el pro.
- **Cazadas:** desde el 14:00, un equipo pilla a un jugador rival fuera de una pelea, en su línea o en su jungla. Suele ser una sola baja. La Visión, la Anticipación y el Posicionamiento del equipo cazado le protegen; la Agresividad del cazador las busca. El plan de cada composición solo cambia [cuántas hay](composiciones.md#qué-busca-cada-identidad). A diferencia de una pelea ganada, no abre una ventana para tomar torres u objetivos, salvo el barón: si está libre, decide una vez si va a por él. Un equipo con dos o más vivos de ventaja va a por los que quedan: **por ejemplo**, con planes neutros hay cazada en 2 de cada 10 minutos; con dos vivos más, en casi 4, y con tres o más, en casi 7 (5 si solo queda un rival, que huye). El registro muestra «Persecución». Si quedan dos o más rivales, la persecución sigue tras la primera baja en algo más de 1 de cada 3: «Siguió la caza». Sus bajas seguidas cuentan como Double kill o Triple kill, igual que en una pelea.
- **Asedios:** desde el 15:00, un equipo quita placas a una torre de calle rival sin tirarla, por presión lateral o con poke antes de un objetivo vivo (dragón, barón o heraldo) en una línea junto a su foso. Cada asedio toma de 1 a 4 placas (más de la mitad, una sola) y siempre deja la última, que cae con la torre. Hay tantos por minuto como en el pro por cada calle con torre en pie, y más del 15:00 al 20:00. Pesan la Gestión de oleadas, la Presión de línea de los de línea y la composición. El equipo que asedia una línea, o le quita placas desde el 14:00, tiene prioridad en el foso de al lado durante ese minuto y el siguiente: en el pro, el que asedia toma el objetivo que sigue 6 de cada 10 veces.
- **Dives:** desde el 2:00, un equipo se mete bajo la torre exterior o interior rival para matar a un jugador de esa línea, fuera de una pelea. El jungla ayuda en uno de cada ocho dives que salen bien antes del 14:00 (sus dives de entonces son los ganks) y en dos de cada tres desde el 14:00, como en el pro. En el total de la partida hay tantos por minuto como en el pro, más antes del 14:00. Como en el pro, casi nadie bucea las torres del equipo que va por delante. La torre defiende («Bajo su torre») y el que bucea lleva un jugador de más; también pesan el nivel y los objetos de los de esa línea. En el pro, el atacante mata en 9 de cada 10; el defensor puede frustrarlo y matar al que bucea. Los ganks, las peleas y las cazadas también pueden acabar bajo una torre, como en el pro: **ejemplo:** la mitad de las bajas de gank caen bajo la torre de la víctima.
- **Invasiones:** un equipo con su jungla en pie entra en la jungla rival y mata a un jugador que estaba solo allí, fuera de una pelea. Pasan tanto como en el pro: unas 0,3 por partida del 2:00 al 14:00, más hacia el final de ese tramo. También hay invasiones a nivel 1, en los dos primeros minutos, en torno al 4,5 % de las partidas; antes del 2:00 nadie muere en línea. Invade más quien tiene un jungla con buenas Escaramuzas o juega con un plan rápido; gana quien tiene mejor jungla y la Visión de cada equipo le protege. Las víctimas son las del pro: sobre todo el jungla y el support, y a nivel 1 el support y el ADC. Las peleas antes del 14:00 caen en la jungla en 3 de cada 10, como en el pro; el resto, en los fosos.
- **Roams:** antes del 14:00, cuando tu equipo mata en una línea, el mid (hacia top o bot) o el support (hacia top o mid) puede dejar la suya y llegar en unos segundos a rematar a otro rival. Pasan tanto como en el pro: unos 0,4 por partida. Roamea más quien tiene buen Roaming y buena Presión de línea, y menos si su equipo perdió la prioridad de su propia línea. También pesa su campeón: como en el pro, los supports asesinos roamean mucho más y los encantadores menos. El rival lo frena con Anticipación. Mientras está fuera, el roamer pierde el farmeo de esos segundos; por eso no sale si en los 30 s anteriores estuvo en otra baja o hubo una jugada en su línea. Cuando el jungla ya está en el gank, el mid o el support pueden sumarse a él.

**La composición influye en las jugadas.** Los [porcentajes del plan](composiciones.md#qué-busca-cada-identidad) indican cuánto busca cada jugada tu equipo. Que ocurra también depende del rival y de cómo vaya la partida. En el registro, cada pelea dice quién la empezó.

Cada disputa es de un tipo (línea, jungla, pelea, objetivo o asedio) y cada tipo usa sus factores. **Ejemplo:** en la línea pesan Líneas, Farming, Mecánicas, Matchups, maestría, matchup y meta; en un dragón, Macro, el jungla, Visión, Control de objetivos y la comunicación.

## Qué decide una disputa

| Grupo | Factores |
| --- | --- |
| Jugadores | Los 25 atributos (ver abajo), la maestría con su campeón y la forma del día |
| Draft | Meta (tier), sinergias, matchups, curva de poder y [composición](composiciones.md) |
| Estado | Oro, dragones y alma, heraldo, barón, anciano, estructuras caídas, rachas |
| Disponibles | Solo cuentan los que pueden ir: un muerto, o quien sigue ocupado en otra pelea, aporta 0, y un lado sin nadie pierde sin tirada |
| Recursos | Ultis y hechizos listos de quien participa; al usarlos entran en recarga |
| Nivel y objetos | Cada nivel y cada objeto de más sobre el rival de tu mismo rol suman un poco (ver [nivel y objetos](#nivel-y-objetos)) |
| Mental y equipo | Temple, experiencia, resistencia, concentración, comunicación, shotcalling, inercia, adaptación y lado |
| Plan | Ritmo, objetivos y riesgo |

### Forma del día

Cada partida hay una tirada por equipo y otra por jugador. La **Constancia** de cada jugador ensancha o estrecha la suya: un jugador irregular puede hacer su mejor o su peor partida. Sin la forma, el favorito ganaría siempre.

## Atributos

25 atributos de 0 a 100, cinco por área. Cada disputa usa los suyos.

| Área | Atributo | Qué decide |
| --- | --- | --- |
| Línea | Líneas | Duelos y disputas de línea |
| | Farming | Oro de línea aunque no gane duelos. En el jungla, más campos que su rival |
| | Gestión de oleadas | Presión, splitpush y torres sin pelea |
| | Presión de línea | Oro y placas al ganar la línea, prioridad en ganks, dragón y larvas antes del minuto 14 y asedios desde el 15:00 |
| | Matchups | Cuánto aprovecha un matchup bueno o mitiga uno malo, en su línea; en uno igualado no cuenta |
| Mapa | Macro | Objetivos y rotaciones |
| | Roaming | Influencia de mid y support en otras líneas |
| | Visión | Cazadas y disputas de objetivos |
| | Anticipación | Esquivar ganks y contragankear |
| | Control de objetivos | Asegurar y robar dragones y barones |
| Pelea | Peleas en equipo | Peleas grandes y asedios |
| | Mecánicas | Duelos y ejecución |
| | Posicionamiento | Morir menos en las peleas |
| | Agresividad | Más bajas a favor y en contra; más varianza |
| | Escaramuzas | Ganks y peleas pequeñas: con 3 o menos vivos en un lado o en la jungla antes del 20:00 |
| Mental | Temple | Games decisivos y fases con presión |
| | Resistencia mental | Tras dos derrotas seguidas |
| | Experiencia | Presión de playoffs, finales e internacionales |
| | Constancia | Lo que varía su forma del día |
| | Concentración | Series largas, desde el game 4 |
| Equipo | Shotcalling | Llamadas del líder en peleas y objetivos (cuenta aunque esté muerto) |
| | Comunicación | Peleas, objetivos y ganks en los que participa |
| | Versatilidad | Menos castigo con campeones fuera de su pool y en flex |
| | Ética de trabajo | Entrenamientos y scrims (plan 20); no cuenta en la partida |
| | Trabajo en equipo | Ir a por el objetivo tras ganar una pelea y seguir el plan (en camino, #909) |

- **Eslabón débil:** por debajo de 50, la comunicación cuenta el doble de lo que falta: un 30 cuenta como 10.
- **Por jugador:** el temple del mid decide su duelo, no el del top. En jungla y ganks pesa sobre todo el jungla.
- **Ejemplo:** un mid con temple 30 en un game decisivo pierde en su duelo lo mismo que si tuviera unos 8 puntos menos de Líneas.
- **Presión de línea:** quien gana una disputa de línea cobra más oro cuanta más presión tiene: con 50, 62 de oro; cada punto por encima suma 4 y cada uno por debajo resta 4. Además, su línea le da prioridad hasta la siguiente disputa: antes del minuto 14, en ganks, dragón y larvas, cada laner vivo con prioridad suma según su presión. **Ejemplo:** un mid con 80 lleva unos 330 de oro más en el minuto 14 que con 40. En el registro de la partida sale como «la presión de línea».
- **Matchups:** cuenta más cuanto más desigual es el matchup de su campeón. Con un matchup igualado no hace nada; con uno muy desigual, gana la línea quien mejor lo conoce, vaya ganando el matchup o perdiéndolo. **Ejemplo:** en un matchup claro (6 de un máximo de 14), un mid con 80 en Matchups gana 4 o 5 disputas de línea más de cada 100 que con 40. En el registro de la partida sale como «el conocimiento del matchup».
- **Escaramuzas:** cuentan en los ganks, sobre todo las del jungla, y en las peleas pequeñas: si un lado tiene 3 o menos vivos, o si la pelea es en la jungla antes del 20:00, mira las Escaramuzas de los vivos en lugar de Peleas en equipo. En el resto de peleas, al revés. **Ejemplo:** un jungla con 80 gana unos 3 ganks más de cada 100 que con 40. En el registro de la partida sale como «las escaramuzas».

## Mental y serie

| Causa | Cuándo cuenta |
| --- | --- |
| Temple | Game decisivo, o fase de playoffs, final o internacional |
| Experiencia | Playoffs, final o internacional |
| Resistencia mental | Tras perder los dos games anteriores |
| Concentración | Desde el game 4 de la serie |
| La confianza en la serie | Ganar el game anterior |
| La adaptación | Tras perder, el coach que mejor se adapta reduce lo que le funcionó al rival |
| El lado del mapa | Siempre: el azul tiene una ventaja pequeña |
| El foso de su lado del mapa | En las larvas y el heraldo, el azul; en el dragón, el rojo. El barón y el anciano no favorecen a nadie |

## Oro, objetivos y estructuras

- **Oro:** la ventaja de oro es **relativa** y se satura: con el build completo, más oro apenas ayuda. No pesa igual en todas partes: la misma ventaja cuenta unas seis veces más en una pelea o en un objetivo que en una línea o en la jungla, y unas cinco veces más en un asedio, como en el pro. **Ejemplo:** si tu ventaja de oro suma 1 en tu línea, suma 5,7 en una pelea y 6,2 en el dragón. Eso es desde el 20:00: antes, una ventaja decide menos, también como en el pro. Hasta el 15:00 suma unas 2,5 en una pelea, un asedio o un objetivo; del 15:00 al 20:00, 3,3 en una pelea, 3,2 en un asedio y 5 en un objetivo. Desde el segundo barón de la partida pesa aún más, unas 28: a esas alturas lo decide sobre todo el oro, y por eso el equipo del primer barón repite en 7 de cada 10. En las peleas que hay mientras un equipo tiene el efecto del Barón pasa lo contrario: el oro pesa unas nueve veces menos que en las demás, y manda ese efecto. La sección «Disputa» del tooltip lo recuerda. Con 3.000 de oro en contra en el minuto 20, se gana entre el 7 y el 15 % de las partidas (banda K4; el pro, 10,1 %).
- **Cuántos caen en una pelea:** el ganador pierde a alguien como en las partidas pro: si el rival pierde 2, el ganador no pierde a nadie 6 de cada 10 veces. También hay peleas igualadas (1 por 1, 2 por 2). Dos equipos agresivos se cambian algo más de bajas, y un ganador bien posicionado pierde algo menos. **Ejemplo:** si el perdedor pierde 2, la pelea limpia sale entre el 58 y el 66 % de las veces, según los dos equipos. Las bajas se reparten como en el pro: casi siempre a pocos segundos unas de otras (la mitad, a 3 s o menos), y las del ganador pueden llegar primero, en medio o al final. **Ejemplo:** si el perdedor pierde 3 y el ganador también pierde a alguien, las bajas del ganador llegan entre las del perdedor 2 de cada 3 veces.
- **Tras una pelea ganada con más vivos** se abre una ventana para tomar el mejor objetivo libre (barón, torres, base). El equipo tarda en ir lo que tardan los pros tras una pelea así (la mitad de las veces, menos de 25 s). Cuantos más vivos de ventaja, más probable que vaya: 85 % con uno más, 90 % con dos y siempre con tres o más. Una pelea igualada no abre ventana.
- **El nexo** cae sobre todo tras un exterminio (los cinco rivales muertos), desde el minuto 21.
- **Torres** ([plan 38](../plans/38-estructuras-economia-y-cierre.md)): antes del 15:00, una exterior solo cae si pierde sus cinco placas o tras una pelea ganada: pasa una vez cada dos partidas, como en el pro. La primera de la partida cae hacia el 15:20. Desde el 15:00, sin ventaja de vivos ni barón, un equipo tira una exterior en 1 de cada 10 minutos que sigue en pie, y desde el 25:00 en 1 de cada 14, como los pros. Cada torre tarda según su vida y sus resistencias, y los asedios se acortan según avanza la partida. Las interiores aguantan más, como en el pro: sin barón, contra defensores vivos cada una cae en 1 de cada 48 minutos que está a tiro antes del 25:00 y en 1 de cada 24 desde el 30:00; con más vivos, en 1 de cada 13 al principio y en 1 de cada 6 al final. Un asedio que no acaba antes de que vuelvan los defensores no se empieza.
- **Primer inhibidor:** antes del 20:00 no cae ninguno. Desde ahí cae con el rival a dos vivos o menos, y a tres con cinco contra tres. Con más vivos y sin barón, cae más a menudo cuantas más calles haya abiertas hasta la base (con la torre interior caída), como en el pro: con una, en 1 de cada 10 minutos; con dos, en algo más de 1 de cada 4, y con tres, en la mitad.
- **Asedio con barón:** tras tomar el barón, el equipo vuelve a su base durante 30 segundos y después asedia, también contra los cinco defensores. Cuantas más calles abiertas, más rápido cae el primer inhibidor, como en el pro. **Ejemplo:** contra defensores vivos, con una calle abierta cae en 1 de cada 14 minutos de barón; con dos, en casi 1 de cada 4, y con tres, en la mitad. El registro lo dice: «Asedio con barón». Las torres interiores también caen a ese ritmo: contra defensores vivos, cada una en 1 de cada 4 minutos sin calles abiertas y en casi la mitad con dos. Tras ganar una pelea con el barón, el equipo decide una vez si va a por una: sin calles abiertas la tira unas 3 de cada 4 veces; con una, la mitad, y con dos, 1 de cada 6.
- **Torre de base:** cae a un empuje que puede seguir hasta el inhibidor, y tras ella sigue 6 de cada 10 veces. Alguna vez cae sin esa ventaja, más a menudo con más calles abiertas («Calles abiertas»); entonces el inhibidor la sigue 4 de cada 10 veces. Con un inhibidor caído, el siguiente cae sin mirar las calles si se cumplen las condiciones del primero; si no, el equipo lo consigue en el 11 % de los minutos, como los pros.
- **Asedio al nexo:** con un inhibidor caído, un equipo puede ir a por las torres del nexo aunque haya defensores, tan a menudo como los pros. **Ejemplo:** sin barón, contra los cinco vivos ocurre unas 4 veces por cada 100 minutos con la base abierta; contra cuatro, 17, y contra tres, 41. Con el barón, contra los cinco, 19. El registro lo dice: «Asedio al nexo».
- **Cómo acaba ese asedio:** más de la mitad de las veces los defensores salen a pararlo y hay una pelea en la base («Pelea en la base»). Si la gana el que asedia, casi siempre acaba la partida. Si nadie pelea, acaba 1 de cada 3 veces, y con el barón, más de la mitad («Asedio sin freno»). Si cae el último vivo del equipo que asedia, el asedio se para.
- **Acabar tras una pelea:** desde el 25:00, quien gana una pelea con dos vivos de ventaja o más y la base rival cerrada decide una vez si va a acabar, tan a menudo como los pros. Si va, toma lo que quede de una calle y sigue hasta el nexo («Asedio sin freno»). Cuentan las calles abiertas, los vivos, el minuto y, con tres caídos o más, lo que tarda en volver el tercero. **Ejemplo:** desde el 30:00, con cuatro vivos más y tres calles abiertas acaban 91 de cada 100 si al tercero le quedan 40 s; con una calle, 63 si le quedan 40 s y 48 si le quedan 30. Con dos vivos más y una calle abierta, 12. Al llegar al nexo caen casi siempre algunos de los defensores que quedaban o que han vuelto: con uno, 6 de cada 10 veces; con dos, 1 o 2. El registro lo titula «Cayó defendiendo el nexo».
- **Cerrar con ventaja:** con el rival a dos vivos o menos, o a tres con cinco contra tres, el asedio al nexo acaba la partida casi siempre (98 %). Si un defensor vuelve antes de que caiga el nexo, algo menos (3 de cada 4).
- **Oro de las estructuras:** el del parche 26.1. Una torre exterior da 850 (600 son sus placas); una interior o de inhibidor, 125, y una del nexo, 250 cada vez que cae. La primera de la partida da 300 más. El inhibidor da 50.
- **Oro de las bajas:** 300 a quien mata y 150 a repartir entre quienes asisten. Desde el nivel 7 de la víctima, la baja paga 10 más por nivel (420 en el 18) y las asistencias, la mitad de eso. Un duelo de top o mid que acaba en baja sin asistencias da 50 más. Fuera de las líneas, si nadie asiste, esos 150 se reparten entre los cinco.
- **Oro de los objetivos:** el del parche 26.1. El dragón (75), cada larva (30) y el heraldo (100) solo pagan a quien los mata, casi siempre el jungla. El barón y el anciano dan 100 a quien los mata y 150 a cada uno del equipo. Los 300 de más de la primera torre van a partes iguales, 60 a cada uno. El registro dice quién lo cobra.
- **Cuándo se hace el barón:** como los pros, sobre todo mientras quien ha ganado una pelea o ha cazado a alguien tiene más vivos. La mitad de los primeros caen antes del 25:00. Tras una pelea ganada con el barón libre, el ganador decide una sola vez si va a por él, tan a menudo como los pros según sus vivos de ventaja. **Ejemplo:** con el primer barón libre y la base rival cerrada se lo llevan 12 de cada 100 ganadores con un vivo de ventaja; con dos, entre 25 y 59, y con tres o más, entre 57 y 80, más cuanto más tarde. En el primer barón cuenta también el oro: cada 1 % de ventaja multiplica por 1,07 las opciones de ir, y el registro lo dice: «Fueron tras ganar una pelea: más oro». Si no va, busca otra cosa, casi siempre una torre. El barón tarda 14 s en caer desde que lo empiezan, aunque mientras vuelvan los rivales. Si la base rival está abierta, tras ganar una pelea casi nunca elige el barón (en 1 de cada 17 minutos): va a acabar. Con el dragón anciano pasa igual: con la base cerrada lo toma casi siempre; con la base abierta, en 1 de cada 6 minutos. Tras una baja suelta que deja más vivos a su lado también se decide una sola vez, tan a menudo como los pros: más cuanto más tarde y con más oro, y mucho más si el muerto es el jungla rival, porque nadie puede robarlo. **Ejemplo:** en el minuto 27, el primer barón se lo llevan 15 de cada 100 con el oro igualado, 31 con un 5 % más y 7 con un 5 % menos; con el oro igualado y el jungla rival muerto, 37. Suele caer entre 20 y 50 segundos después, aunque ya haya vuelto el muerto. El registro junta en una línea lo que se cumplió, y su tooltip explica cada motivo: «Fueron tras una cazada: más vivos, más oro y sin jungla rival». Con el barón, casi todo empuje ganado tira una torre.
- **Placas:** las tres torres de cada calle tienen 5 placas de 120 de oro, y una torre cae con las que le quedan. Cada placa se paga una vez: al caer, la exterior da su oro menos el de las placas que ya le quitaron. Las interiores y las de inhibidor dan 125 aunque les queden placas. **Ejemplo:** una torre exterior a la que le quitaron 3 placas en la línea y en un asedio cae con 2 y da 850 − 3 × 120 = 490. Las de antes del 15:00 las cobran los de esa línea, también las que caen con la torre; las de un asedio, los cinco por igual. Las placas por partida salen como en el pro (unas 55).
- **Tiempo de muerte:** la fórmula real del juego según el nivel del caído y el minuto. En partidas pro, la mitad de las muertes dura menos de 40 s (P10 16 s, P90 55 s).

### Nivel y objetos

Cada jugador sube de nivel con su experiencia, hasta el 18, y compra objetos con su oro.

- **Experiencia:** la gana cada minuto que está vivo, más en las calles que en la jungla y mucho menos el support. Las bajas y asistencias dan más cuanto más nivel tiene el caído, y cada objetivo da experiencia a los cinco del equipo que lo toma. El top suele ir el primero y el support, el último.
- **Objetos:** seis por jugador, elegidos al empezar según su campeón: el de su clase (crítico, luchador, mago, tanque o apoyo) y botas. Un campeón de engage compra según su daño: Orianna, mago; Vi, luchador; Nami en support, apoyo; Thresh, que aguanta delante como un tanque, tanque. Armadura o resistencia mágica si el rival hace el 60 % de su daño de un tipo, y un antisanación, el del primer carry, contra un encantador. Tiene los que ya ha pagado con el oro ganado hasta el último minuto completo.
- **En la disputa:** cada nivel de más sobre el rival de su rol suma el 0,25 % de lo que vale ese jugador, y cada objeto de más, el 0,5 %. Salen como «Niveles» y «Objetos» en el desglose. Es poco a propósito: la ventaja de oro ya cuenta aparte, y con más la ventaja final de oro pasaría de la de los pros.
- **En pantalla:** bajo cada jugador, en el cara a cara y en «Todas las estadísticas», cada objeto se ve como el objeto real que más compran los pros con ese campeón en ese rol dentro de su clase; si el campeón casi no se juega en el pro, el de los campeones de su tipo o el de su rol. Al pasar el ratón ves su nombre y, debajo, la clase que cuenta en la partida: dos objetos de la misma clase valen lo mismo. **Ejemplo:** Aatrox en la jungla con un objeto de luchador lleva el luchador que más compran los pros con Aatrox jungla. Un jugador nunca lleva dos veces el mismo objeto, y un objeto ya comprado no cambia al comprar el siguiente. Sin conexión la primera vez, o si no hay objeto real de esa clase, ves el icono genérico de la clase. Las series ya jugadas también los muestran.
- **Ulti:** se desbloquea en el nivel 6 y sube de rango en el 11 y el 16; sus objetos acortan la recarga.

### Objetivos

Tiempos del parche 26.23 ([plan 35](../plans/35-objetivos-del-parche.md)). El foso dice el tipo del siguiente dragón y cuándo sale; si nadie llega a tomarlo, solo «Dragón». El registro dice el tipo de cada uno y, con el cuarto de un equipo, «Alma infernal para T1». Cuando se fija el mapa elemental, el minimapa cambia con él (con el químtech sigue el normal).

| Objetivo | Sale | Reaparece o se va | Qué da |
| --- | --- | --- | --- |
| Dragón | 5:00 | 5 min tras caer | Ventaja en sus disputas según su tipo; el cuarto de un equipo da el **alma** |
| Larvas del vacío | 8:00, un grupo de 3 | Se van a las 14:45 | Ayudan a tomar estructuras |
| Heraldo | 15:00 | Se va a las 19:45 | Durante 2 min, ventaja en asedios |
| Barón | 20:00 | 6 min tras caer | Durante 3 min, ventaja en asedios, peleas y objetivos. En las peleas, tanta como en el pro: con el oro igualado las gana unas 7 de cada 10. Pero en ellas el oro cuenta poco: a quien ya va más o menos un 5 % por delante en oro no le suma nada más, y nunca le resta |
| Dragón anciano | 6 min tras el alma | 6 min tras caer | Durante 2 min, la mayor ventaja en asedios y objetivos. En las peleas ayuda algo menos que un barón: con el oro igualado, quien lo tiene gana unas 63 de cada 100; con el barón, 68 |

**Robos:** el equipo que gana el foso inicia el objetivo, y el jungla rival puede robárselo si está vivo (el anciano, no). Tras ganar una pelea tu barón también se puede robar, pero solo si el jungla rival sobrevivió a ella: pasa 1 de cada 40 veces. **Ejemplo:** si ganas la pelea y cae su jungla, el barón es seguro. En el desglose salen el Castigo de cada jungla, la visión y cuántos defienden el foso.

| Tipo de dragón | Dónde pesa |
| --- | --- |
| Infernal | Peleas, objetivos y asedios |
| Montaña | Peleas y asedios |
| Océano | Líneas, jungla y asedios; su alma, en peleas y objetivos |
| Nube | Jungla y objetivos (llega antes); su alma, en peleas |
| Hextech | Ultis antes: 5 de aceleración por dragón, también para las que ya están en recarga, y algo en asedios; su alma, en peleas, objetivos y asedios |
| Químtech | Peleas y asedios |

El mapa elemental se fija al caer el segundo dragón, con el tipo del tercero: desde entonces todos son de ese tipo. Cada tipo lleva su icono oficial en el registro, el foso, el alma y el resultado; sin las imágenes descargadas, uno propio. **Venganza del dragón:** cuantos más dragones tiene un equipo, más le cuesta el siguiente, aunque poco: con tres, medio punto menos de probabilidad en una disputa igualada. No cuenta en el anciano.

**Todos los tipos valen lo mismo en total;** cambia dónde pesan. **Ejemplo:** con dos dragones de montaña tienes ventaja en peleas y asedios, pero nada en la línea ni en el foso. En el desglose sale como «Los dragones capturados (montaña ×2)», y el alma, con su tipo: «El alma de montaña».

**Un dragón no siempre se disputa al salir**, como en las partidas pro: en cada minuto completo vivo, el primero se disputa sin pelea previa en 3 de cada 10 partidas y los siguientes en 7 de cada 10. El primero cae de mediana hacia las 6:50, cerca del pro (7:17). Mientras nadie lo toma, sigue en su foso; una pelea ganada cerca también lo da.

## Backdoor

En camino ([plan 36](../plans/36-backdoor.md), #917). Un splitpusher vivo puede tirar el nexo solo mientras el rival convierte una pelea ganada. Es una carrera en segundos:

| Situación | Lo que necesita el atacante | Resultado habitual |
| --- | --- | --- |
| Las dos torres del nexo en pie | Unos 42 s; la defensa suele llegar en 25–45 s | Falla y el atacante suele morir |
| Torres del nexo caídas | Unos 12 s | Sale |

Pasa en torno al 1 % de las partidas (entre el 0,3 y el 1,5 %). Una buena Macro hace que se intente más; la Anticipación del rival hace que lo vea antes.

## El desglose: qué ves y cómo leerlo

Si la partida tarda en cargar, verás el número de mapa de la serie, los escudos y los nombres de ambos equipos en el color de su lado, y una barra de carga. Con movimiento reducido, la barra se queda fija.

| Dónde | Qué ves | Cómo usarlo |
| --- | --- | --- |
| Registro de eventos | Etiquetas con las causas principales. Al pasar el ratón: «Le ayudó» y «Le frenó» (cada causa con su peso) y «Disputa» (quién faltó y por qué, ultis y hechizos en recarga); las secciones vacías no salen. «y N más» las despliega todas en el propio registro | Qué factor gana tus jugadas: si siempre es «las peleas de equipo» del rival, evita peleas |
| Notas bajo un evento | «Pelearon 4 contra 5: su jungla estaba muerto» (o «no estaba disponible», si seguía ocupado en otra pelea), «Pelearon sin la ulti de su jungla» (con el icono de la ulti de cada campeón), «Su mid acusó la presión» | Peleas con menos jugadores o sin ultis se pierden; el mental señala a quién |
| Cara a cara | Nivel del campeón («Nv»), K/D/A, CS, oro y visión. Los objetos van bajo el nombre y el retrato identifica al campeón. En recarga, una sombra se retira en sentido horario sobre los hechizos y la ulti; lo mismo en la foto de un jugador muerto, que además cuenta los segundos hasta que reaparece. Los hechizos muestran cuánto falta en m:ss. Para ver el tiempo de la ulti, pasa el ratón por su icono o el del campeón | Antes de un objetivo, compara niveles y objetos y mira quién tiene ultis y Flash |
| Fosos | Próximo objetivo, con el tipo si es un dragón, y cuánto falta. Al pasar el ratón: la hora exacta y, con el mapa elemental fijado, qué alma dará | Prepara el dragón con prioridad de línea |
| Por qué ganó quien ganó | En el resultado de cada mapa, sobre el gráfico de oro: «Por qué habéis ganado», o «Por qué ha ganado» y el rival si perdiste. Son las disputas que más decidieron, hasta tres y por orden de minuto, cada una unida a su punto de la curva: cuándo, qué fue y el motivo que más ayudó a ganarla, en pocas palabras; si ya salió en otra que decidió más, el siguiente. «Sin disputa», si nadie la peleó. La química dice qué pareja: «Química Kiin–Canyon», o «Poca química…» si falló la del rival. El motivo entero y los tres siguientes, al pasar el ratón. Al lado, [qué te dio tu draft](draft.md#probabilidad-de-victoria) | Por qué se decidió así |
| Resultado | Arriba, los logos de los equipos (su nombre, al pasar el ratón). Junto a los dragones de cada equipo, un icono por el tipo de cada uno y su alma. «Todas las estadísticas» (se cierra también pulsando fuera) reúne K/D/A, CS y CS por minuto, oro, daño, visión, participación, **GD@15** (oro sobre el rival de su posición en el minuto 15; «—» si el mapa acaba antes), **solo kills** (bajas sin asistencias), **nota** de 0 a 100 y el nivel y los objetos finales de cada jugador | Quién rindió |
| Diferencias por rol | Puntos de nota y oro de cada rol frente a su rival | Qué línea perdiste |
| Gráfico de oro | La ventaja de oro minuto a minuto, con cada equipo nombrado en su mitad (azul arriba, rojo abajo), y los robos de objetivo si los hubo | Cuándo se decidió el mapa: una subida brusca es una pelea o un objetivo ganado |

- **Nota:** escala común por rol; 0 y 100 son los percentiles 10 y 90 de los pros y 60 es una partida media. Cada rol pesa lo suyo: el ADC y el mid, daño, bajas y muertes; el support, participación, asistencias, muertes y visión.
- **CS:** la simulación lleva el oro que farmea cada jugador y lo pasa a súbditos y monstruos. Un minuto de farmeo de su rol vale el CS por minuto que hacen los pros mientras están vivos: top 9,1, jungla 7,2 de campos, mid 9,5, ADC 10,4 y support 1,1. Contando el tiempo muerto y los objetivos del jungla quedan en 8,5, 7, 9, 10 y 1,1. Morir quita el farmeo de esos segundos y ganar las disputas de la línea lo sube; las bajas dan oro, pero no CS. Un ADC que muere poco y gana su línea ronda los 10,5 por minuto; uno que muere mucho se queda en 9,6.
- **El farmeo del jungla:** dos junglas no farmean igual, y se ve en sus CS y en su oro del cara a cara. Lo separan tres cosas, con lo que pesan en los pros:
  - **Farming.** Quien tiene más se lleva campos del otro. **Ejemplo:** con 80 contra 60, limpia un 2,5 % más y su rival un 2,5 % menos: al 15:00, unos 5 CS y 150 de oro de diferencia. En el cara a cara, pon el ratón sobre los CS del que limpia más rápido: «Farmea más rápido: Farming 80 contra 60 (+2,5 %)».
  - **Morir.** Además del tiempo que está muerto, pierde 7 segundos en volver a sus campos: algo más de 3 CS por muerte antes del 15:00.
  - **Los objetivos.** Rematar un dragón, un heraldo, un barón o un anciano suma 3 CS, y cada larva, 1.
- **Quién muere según su campeón:** como en el pro, un laner con movilidad 7 o más muere menos en los ganks y bajo su torre (unas 0,85 veces lo que uno de 0 a 6): el jungla elige la línea sin mirar la movilidad, pero más a menudo desiste si la víctima puede escapar, y entonces no hay gank. Un support melee muere más en las peleas (1,38 veces lo que uno ranged) y también cuando cazan a uno solo. En el registro, «Influyó en quién murió: la poca movilidad de la víctima» sale en el gank o dive en el que cae un laner poco móvil, y «el support melee del rival», en la pelea o la cazada en la que cae el support melee del perdedor. No suman puntos ni cambian los porcentajes. La ficha del campeón dice si es melee o a distancia.
- **Bajas y daño:** dependen del rol y del tipo de campeón, con las cifras de los pros. Un tanque remata poco y hace poco daño aunque juegue top (13,5 % de las bajas de su equipo frente al 18,3 % de la media del top); un asesino o un carry rematan más; un support mago hace más daño que un enchanter (9,3 % frente a 6,7 %). En línea, un tanque gana la línea sin rematar más a menudo. Quien ya lleva bajas remata más de las siguientes de su equipo: con una, unas 1,2 veces lo que un compañero de su rol sin ninguna; con tres, algo más de 1,6, y con siete o más, unas 2,7. Es un poco más que en el pro (1,5 y 2,4). Las bajas de una pelea cuentan cuando la pelea acaba. Lo ves en su K/D/A y en sus rachas del registro. El ADC gana cuota de daño cuanto más dura la partida (unos 4 puntos más en partidas de 34 min que en las de menos de 28); el top y el support la pierden.
- **Daño total y forma del día:** el daño de un equipo sale de sus minutos, bajas, muertes y asistencias, con las cifras de los pros: cuanto más dura la partida, más daño por minuto. Dentro del equipo, quien remata y asiste más se lleva más daño, y la forma del día de cada jugador lo sube o lo baja (en un muy buen día, hasta la mitad más). Un jugador constante varía menos.
- En la partida, los paneles de cada lado del mapa y los robos se rotulan solo con el escudo del equipo (su nombre sale al pasar el ratón), y el nombre de cada jugador va en el color de su lado, también en el resultado del mapa y de la serie.
- En el registro, cada baja se lee como en el feed del juego: quien mata, el icono de baja y quien muere. Un multikill lleva el mismo icono y un shutdown, el de oro. Quien muere se ve en gris, con el nombre tachado. Cada baja ocupa una sola línea; en una ventana estrecha va sin el icono de rol, y si un nombre aún no cabe, se corta y al pasar el ratón se ve entero.
- Cada baja del registro lleva su minuto y segundo. Una pelea se lee por fases: **Inicio** (la primera baja), **Intercambio** (las bajas de los dos lados), **Remate** (el ganador acaba con el resto) y **Objetivo tras la pelea** (lo que tomó mientras los rivales seguían muertos).
- En «Líneas igualadas» se agrupan las calles sin baja, placas ni Flash del tramo. El icono de posición separa a los rivales. En Bot aparecen el ADC y el support. El ganador destaca en el color de su equipo.
- En «Líneas y placas», el logo, el escudo y la cifra indican cuántas placas tomó cada equipo en cada calle. Si la jugada tiene fila propia, sus placas aparecen solo allí. Pasa el puntero o enfoca la calle con el teclado para ver los nombres completos y el detalle.
- Una cazada sale como «Cazada», un asedio como «Asedio», una invasión como «Invasión», un roam como «Roam» y un dive como «Dive», o «Dive frustrado» si el defensor lo gana.
- Esas cinco jugadas llevan su icono en el registro (mira, martillo, rayo, escudo si el dive se frustra, huellas y ruta) y una marca redonda en el minimapa, rellena del color de quien la ganó, con un punto en el sitio exacto: la cazada y el roam en su línea o su jungla, la invasión en la jungla rival, y el asedio y el dive junto a la torre atacada. En la cazada, el dive y la invasión, la marca lleva el retrato en gris del primer campeón que murió en el equipo que perdió la jugada; sin retrato, el icono. El asedio muestra las placas que tomó, y las placas de antes del 15:00 llevan la misma marca con un escudo. La marca dura 30 segundos de partida (a ×16, 96, para que se llegue a ver) y se desvanece en los 10 últimos (con movimiento reducido, desaparece sin más). Al pasar el ratón, o con el tabulador, dice la jugada, el equipo, el minuto y quién murió o cuántas placas se tomaron; no se va hasta que la dejas, aunque la partida siga.
- En el mapa, una torre, un inhibidor o un nexo caídos dicen quién los destruyó y en qué minuto, y cada foso, lo último que cayó en él.
- Cada torre del registro dice cuál es: exterior, interior, de base o del nexo, y de qué línea («Torre exterior de Top»); cada inhibidor, su línea.
- En una disputa o pelea con bajas previas, «3 contra 5» lleva el escudo de cada equipo y el número menor en rojo.
- En «Eventos», pasa el ratón o usa Tab sobre una etiqueta como «Asedio sin freno» o sobre el reparto de oro para leer la explicación completa.
- Los escudos identifican al ganador del mapa y a los equipos en la tabla de estadísticas y en el marcador final de la serie.
- En el resultado del mapa y de la serie tu equipo va a la izquierda, con el color del lado que jugó: en la pestaña de cada mapa, el de ese mapa; en «Serie», cada ganador del recorrido con el de su mapa, y el MVP y las diferencias por rol con el del último mapa. El cara a cara de la partida es la excepción: el azul siempre a la izquierda.
- **Disputas decisivas:** cuentan más las improbables y las grandes. Una pelea, un barón o un anciano pesan 1; un asedio 0,7; un dragón 0,6; un dive 0,4; una invasión o un roam 0,3; una línea 0,2. Elegen la jugada clave de cada mapa en «Recorrido de la serie».

## Cuánto manda cada cosa

Bandas que la simulación cumple con miles de partidas (plan 08):

| Situación | Resultado |
| --- | --- |
| Favorito con ventaja clara, no aplastante | Gana entre el 60 y el 75 % |
| Duración | Mediana de 28 a 34 min; el 90 % entre 22 y 45 |
| Bajas por partida | Mediana entre 15 y 30 |
| 3.000 de oro en contra en el minuto 20 | Se gana entre el 7 y el 15 % |
| Equipos iguales, lado azul | Gana entre el 50 y el 54 % |

Siguiente: [composiciones](composiciones.md) y [draft](draft.md).
