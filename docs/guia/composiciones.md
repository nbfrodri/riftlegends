# Composiciones

Plan: [08, composición contra el rival](../plans/08-simulacion-de-partida.md#diseño--composición-contra-el-rival-320). Decisiones: [simulacion.md](../decisions/simulacion.md).

**En resumen:** con sus cinco campeones, cada equipo tiene un plan de juego (su **identidad**). Unas identidades ganan a otras en ciertas jugadas y momentos de la partida. Además cuentan la mezcla de daño, el control contra carries poco móviles y la curva de poder.

## Las ocho identidades

Una identidad se activa si basta con campeones distintos que aporten a ella y cumple sus funciones obligatorias. Si hay dos, la primera es la principal y la segunda, la secundaria.

| Identidad | Campeones | Funciones obligatorias | Busca | Evita |
| --- | ---: | --- | --- | --- |
| Poke / asedio | 3 | Dos de poke y capacidad de asedio | Desgastar antes del objetivo y asediar torres | Peleas largas |
| Engage / wombo | 3 | Una apertura (engage o wombo) y un aliado que la siga con daño en área | Forzar peleas con un objetivo disponible | Cambiar golpes a distancia |
| Front-to-back | 3 | Un tanque, un carry y un protector | Pelear de frente y proteger al carry | Escaramuzas aisladas |
| Pick | 2 | Un campeón de pick o hook y un aliado con CC dirigido o visión | Cazar objetivos aislados | Choque frontal |
| Split 1-3-1 | 3 | Top y mid aptos para el lateral (uno con splitpush) y otro aliado que sostenga el centro | Presionar top y bot | Peleas de 5 contra 5 |
| Dive | 3 | Dos de dive y un tercero con engage o escaramuza | Entrar bajo torre a por el carry | Desgaste ante buena protección |
| Tempo temprano | 3 | Dos picos tempranos e invasión o escaramuza | Invadir, gankear y los primeros dragones | Cambiar objetivos por farmeo |
| Escalado tardío | 3 | Dos picos tardíos, un carry y un tercero con peel | Farmear y pelear tras su pico | Invadir antes de escalar |

En la ficha de campeón del draft, «Planes» dice a qué identidades aporta.

## Qué busca cada identidad

El plan de cada composición cambia **qué jugadas hay** en la partida y **quién las empieza**. Los porcentajes indican cuánto busca el equipo cada jugada frente a uno sin plan claro. Que ocurra también depende del rival y de cómo vaya la partida.

| Identidad | Busca más | Evita |
| --- | --- | --- |
| Poke / asedio | Asedios con poke +40 % | Iniciar peleas −40 %, peleas −15 % |
| Engage / wombo | Iniciar peleas +70 %, peleas por objetivo +12 %, peleas +8 % | Asedios con poke −25 %, asedios de línea −8 % |
| Front-to-back | Torres del centro +30 %, asedios con poke +25 %, iniciar peleas +10 % | Cazadas −30 %, torres laterales −25 %, dives −10 % |
| Pick | Cazadas +30 % | Iniciar peleas −20 %, peleas por objetivo −10 %, peleas −7 % |
| Split 1-3-1 | Torres laterales +70 %, asedios de línea +30 % | Torres del centro −50 %, iniciar peleas −40 %, peleas −15 % |
| Dive | Dives +50 % | Asedios con poke −20 % |
| Tempo temprano | Invasiones +50 %, dragones y heraldo antes del 14:00 +40 %, ganks +30 % | — |
| Escalado tardío | Desde el 26:00, iniciar peleas +20 %, peleas por objetivo, dragones y barones +15 %, peleas +10 % | Antes del 14:00, dragones y heraldo −70 %. Todo el tiempo: invasiones −40 %, ganks −20 %. Del 14:00 al 25:59, iniciar peleas −30 % |

El plan influye en las peleas desde el 14:00 y cambia a la fase tardía en el 26:00. Con dos identidades, la principal cuenta el 75 % y la secundaria el 25 %.

**Ejemplo.** Engage da un 70 % más de peso a iniciar peleas. Si ambos equipos tienen las mismas opciones y el rival juega sin plan, engage empieza unas 63 de cada 100 peleas en vez de 50.

**Las cazadas son la excepción.** El plan cambia cuántas hay en la partida, para los dos equipos, y no quién caza a quién: eso lo deciden los jugadores y cómo vaya la partida. **Ejemplo:** con un equipo de Pick contra uno sin plan hay un 15 % más de cazadas y, a igualdad de jugadores, cada uno gana la mitad.

Empezar una pelea no la gana: eso lo deciden los jugadores, los vivos, los objetos y el cruce de identidades. Y si vas perdiendo, tu plan se impone menos: el oro también cuenta para ver quién empieza.

## Quién gana a quién

Fases de la partida: **temprana** hasta el minuto 14, **media** del 14 al 25 y **tardía** desde el 26.

| Gana | Contra | En qué jugadas y cuándo | Por qué | Partidas más de cada 100 |
| --- | --- | --- | --- | ---: |
| Engage / wombo | Poke / asedio | Pelea y objetivo | La entrada cierra la distancia antes del desgaste | unas 3 |
| Poke / asedio | Front-to-back | Objetivo y asedio | El alcance desgasta la primera línea | unas 2 |
| Front-to-back | Engage / wombo | Pelea y objetivo | Primera línea y protección frenan la iniciación | 1 |
| Front-to-back | Dive | Pelea | El protector cubre al carry (el doble con dos protectores) | 1; unas 2,5 con dos protectores |
| Dive | Poke / asedio | Pelea | Varios atacantes alcanzan la retaguardia | unas 2 |
| Split 1-3-1 | Engage, front-to-back o poke | Asedio | Obliga a dividirse; no vale si el top y el mid rivales cubren los dos laterales | unas 2 |
| Pick | Split 1-3-1 | Pelea y objetivo, desde la fase media | Atrapa al campeón aislado | unas 2 |
| Pick | Cualquiera sin visión | Objetivo, desde la fase media | Emboscada sin cobertura | casi nada |
| Tempo temprano | Escalado tardío | Objetivo y asedio, fase temprana | Sus picos llegan antes | casi nada |
| Escalado tardío | Tempo temprano | Objetivo y asedio, fase tardía | Toma el relevo; en la fase media, nadie | 1 |

**Partidas más de cada 100:** a igualdad de jugadores, cuántas partidas más gana la composición favorecida que si el cruce no contara, con las dos identidades como principales. Es poco a propósito: en el pro, el estilo de la composición se nota mucho menos que los jugadores (2.378 partidas de 2026, [plan 41](../plans/41-escala-de-composiciones.md)). Los cruces de objetivo o de los primeros minutos deciden poco la partida.

Cada cruce pesa según lo claro que sea el plan: una identidad principal sola cuenta entera; con secundaria, la principal cuenta el 75 % y la secundaria el 25 %. **Ejemplo en puntos internos:** engage contra poke vale 4,5 puntos base en pelea y objetivo, que la partida multiplica por 8 (+36); si tu engage es solo tu secundaria, +1,1 base (+9).

**Ejemplo:** el rival ya tiene tres campeones de poke. Si cierras un engage con daño en área, ganas sus peleas por objetivo. Si en cambio armas un front-to-back, su poke te desgasta antes de cada dragón.

## Otros efectos de la composición

| Efecto | Regla | Qué hacer |
| --- | --- | --- |
| **Coherencia** | Tener una identidad clara da ventaja en pelea, objetivo y asedio frente a quien no tiene ninguna | No dejes el último pick sin plan |
| **Mezcla de daño** | Hasta el 65 % de un tipo (físico o mágico) es neutro; por encima, la primera línea rival compra resistencias y te penaliza más cuanto más sólida es | Contra tanques, mezcla daño |
| **Control** | El CC fiable (aturdir, levantar, inmovilizar…) castiga a los carries con poca movilidad; cada protector propio lo reduce | Si tu carry es inmóvil, añade peel |
| **Curva de poder y desgaste** | Cada campeón suma en su mejor momento de la partida y una composición temprana que no saca ventaja se apaga ([abajo](#curva-de-poder)) | Una composición temprana tiene que convertir pronto |
| **Counters de línea** | Además del cruce de equipo, cada línea tiene su matchup | Se ven en la ficha del campeón |

**Ejemplos de mezcla de daño y control** (en puntos internos):

| Situación | Efecto |
| --- | ---: |
| 50 % físico y 50 % mágico, contra cualquier rival | 0 |
| 70 % físico contra cinco tanques | −0,43 en pelea, objetivo y asedio |
| Todo mágico contra cinco tanques | −3 en pelea, objetivo y asedio |
| Todo mágico contra un rival sin primera línea | 0 |
| Dos campeones con CC fiable contra dos carries inmóviles sin protector | +3 en pelea |
| Lo mismo, con un protector rival | +2,25 en pelea |

Cada campeón cuenta según el daño que suele hacer su rol: el daño del ADC pesa más que el del support.

## Curva de poder

Cada campeón tiene un pico (temprano, medio o tardío) y da fuerza a su equipo en ese momento:

| Pico | Hasta el minuto 14 | Del 14 al 26 | Desde el 26 |
| --- | ---: | ---: | ---: |
| Temprano | +20 | +25 | 0 |
| Medio | 0 | +30 | 0 |
| Tardío | 0 | 0 | +45 |

Son puntos internos. Los del final pesan más porque deciden la partida, así que las tres curvas ganan más o menos lo mismo: entre 45 y 55 de cada 100, a igualdad de jugadores.

**El desgaste.** Al acabar el minuto 20 se mira tu oro. Si llevas al menos un 5 % de ventaja, tu composición temprana ha convertido y no pierde nada en el resto de la partida. Si no, cada campeón de pico temprano resta 1,5 puntos más cada minuto, hasta 15 en el minuto 30.

**Ejemplo:** tienes tres campeones tempranos y en el minuto 20 vais 35.000 a 34.000 de oro: un 1,4 % de ventaja, no llega. En el minuto 25 tu equipo resta 22,5 puntos en cada pelea, objetivo y asedio, y 45 desde el 30. Con 36.500 a 33.000 (un 5 %) no restaría nada.

**Ejemplo de duración:** con cinco campeones tempranos contra cinco tardíos, las victorias tempranas duran unos 31 minutos y las tardías, unos 34.

## Cuánto pesa (no se ve en pantalla)

Los efectos de composición tienen topes para que el draft importe sin decidir solo la partida. En puntos base del plan 08; después de los topes, el cruce de identidades se multiplica por 8 ([plan 41](../plans/41-escala-de-composiciones.md)) y el resto queda igual:

| Efecto | Tope |
| --- | ---: |
| Cruce de identidades | 4,5 |
| Coherencia | 2,5 |
| Mezcla de daño | 3 |
| Control | 3 |
| Todo junto | 8 |

## Qué ves en pantalla

| Dónde | Qué |
| --- | --- |
| Ficha de campeón (clic derecho o I) | Daño, curva de poder, alcance (melee o a distancia), arquetipos, CC, movilidad, primera línea, los planes a los que aporta y, arriba, el icono de su ulti si está descargado |
| Plan de partida | Motivos en palabras: «Tienes más iniciación que el rival: acepta las peleas». Abajo, la identidad de tu composición y de la rival y las cuatro jugadas que más cambia cada una: «Cazadas 30 % más»; al pasar el ratón, en qué minutos |
| Registro de la partida | «Ventaja por la primera línea», «por el control de masas», «por la protección de los carries», «por el reparto de daño», «por el control sobre carries inmóviles», «por el cruce de estilos de juego», «por un plan de juego claro», «por el plan de juego para esta jugada» (nunca en una cazada), «por la curva de poder», «por el desgaste de una composición temprana que no sacó ventaja a tiempo». Cada pelea dice qué equipo la empieza |

Siguiente: [cómo se decide una partida](partida.md).
