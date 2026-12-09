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

## Quién gana a quién

Fases de la partida: **temprana** hasta el minuto 14, **media** del 14 al 25 y **tardía** desde el 26.

| Gana | Contra | En qué jugadas y cuándo | Por qué |
| --- | --- | --- | --- |
| Engage / wombo | Poke / asedio | Pelea y objetivo | La entrada cierra la distancia antes del desgaste |
| Poke / asedio | Front-to-back | Objetivo y asedio | El alcance desgasta la primera línea |
| Front-to-back | Engage / wombo | Pelea y objetivo | Primera línea y protección frenan la iniciación |
| Front-to-back | Dive | Pelea | El protector cubre al carry (el doble con dos protectores) |
| Dive | Poke / asedio | Pelea | Varios atacantes alcanzan la retaguardia |
| Split 1-3-1 | Engage, front-to-back o poke | Asedio | Obliga a dividirse; no vale si el top y el mid rivales cubren los dos laterales |
| Pick | Split 1-3-1 | Pelea y objetivo, desde la fase media | Atrapa al campeón aislado |
| Pick | Cualquiera sin visión | Objetivo, desde la fase media | Emboscada sin cobertura |
| Tempo temprano | Escalado tardío | Objetivo y asedio, fase temprana | Sus picos llegan antes |
| Escalado tardío | Tempo temprano | Objetivo y asedio, fase tardía | Toma el relevo; en la fase media, nadie |

Cada cruce pesa según lo claro que sea el plan: una identidad principal sola cuenta entera; con secundaria, la principal cuenta el 75 % y la secundaria el 25 %. **Ejemplo en puntos internos:** engage contra poke vale +4,5 en pelea y objetivo; si tu engage es solo tu secundaria, +1,1.

**Ejemplo:** el rival ya tiene tres campeones de poke. Si cierras un engage con daño en área, ganas sus peleas por objetivo. Si en cambio armas un front-to-back, su poke te desgasta antes de cada dragón.

## Otros efectos de la composición

| Efecto | Regla | Qué hacer |
| --- | --- | --- |
| **Coherencia** | Tener una identidad clara da ventaja en pelea, objetivo y asedio frente a quien no tiene ninguna | No dejes el último pick sin plan |
| **Mezcla de daño** | Hasta el 65 % de un tipo (físico o mágico) es neutro; por encima, la primera línea rival compra resistencias y te penaliza más cuanto más sólida es | Contra tanques, mezcla daño |
| **Control** | El CC fiable (aturdir, levantar, inmovilizar…) castiga a los carries con poca movilidad; cada protector propio lo reduce | Si tu carry es inmóvil, añade peel |
| **Desgaste temprano** | Desde el minuto 20, cada campeón de pico temprano resta si su equipo no ha sacado al menos un 5 % de ventaja de oro, más cada minuto hasta el 30 | Una composición temprana tiene que convertir pronto |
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

## Cuánto pesa (no se ve en pantalla)

Los efectos de composición tienen topes para que el draft importe sin decidir solo la partida. En puntos internos del plan 08:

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
| Ficha de campeón (clic derecho o I) | Daño, curva de poder, arquetipos, CC, movilidad, primera línea los planes a los que aporta y, arriba, el icono de su ulti si está descargado |
| Plan de partida | Motivos en palabras: «Tienes más iniciación que el rival: acepta las peleas» |
| Registro de la partida | «Ventaja por la primera línea», «por el control de masas», «por la protección de los carries», «por el reparto de daño», «por el control sobre carries inmóviles», «por el cruce de estilos de juego», «por un plan de juego claro» |

Siguiente: [cómo se decide una partida](partida.md).
