# Draft

Planes: [06, reglas](../archive/plans/06-reglas-de-draft.md), [07, IA de draft](../archive/plans/07-ia-de-draft.md) y [09, draft en la app](../archive/plans/09-draft-rapido-en-la-app.md). Decisiones: [draft.md](../decisions/draft.md).

**En resumen:** cada equipo veta 5 campeones y elige 5, por turnos y en el orden profesional. Quién elige primero, el lado del mapa y el fearless cambian lo que conviene. La IA decide con puntos que puedes leer en «Lectura de la IA». Puedes pedir ayuda o dejar el draft en manos del coach.

## Probabilidad de victoria

En la carrera, en Torneo y al configurar un draft rápido ves tus opciones de ganar la serie. El juego simula la serie muchas veces, sin conocer el resultado real, y tu analista te da un rango: «55–70 %». Cuanto mejor es, más estrecho es el rango. Sin analista solo verás «Favorito», «Igualado» o «No favorito».

El color ayuda a leerlo: verde si eres favorito, blanco si está igualado y rojo si lo es el rival. Cuanto más intenso, mayor es la ventaja.

Es una probabilidad: con un 55–70 % también se pierden series. En un Bo5 sale antes un rango provisional, con «Calculando», que se estrecha hasta el definitivo.

## Antes del draft: lado y orden

Quien tiene prioridad elige **una** cosa: el lado del mapa (azul o rojo) o el orden de draft (primer o último pick). El rival elige la otra.

| Mapa | Quién tiene prioridad |
| --- | --- |
| Game 1 | Sorteo en el draft rápido, en liga y en Swiss; en eliminatorias, el mejor sembrado |
| Game 2 en adelante | El que perdió el mapa anterior |

| Opción | Qué da |
| --- | --- |
| Primer pick | Abre el draft: picks 1, 4, 5, 8 y 9. Asegura el campeón más fuerte del parche |
| Último pick | Cierra el draft: picks 2, 3, 6, 7 y 10. Puede responder al último pick rival con un counter |
| Lado azul | Una ventaja pequeña: con equipos iguales, el azul gana entre el 50 y el 54 % (banda K5 del plan 08). Además tiene más fáciles las larvas y el heraldo |
| Lado rojo | Tiene más fácil el dragón, como en el pro de 2026 |

Junto a cada equipo ves lo que pesa en ese mapa:

- **Playoffs, final o torneo internacional:** la Experiencia, con quién tiene más y quién menos.
- **Tras dos derrotas seguidas:** la Resiliencia del equipo que las sufrió.
- **Coach que perdió el último mapa:** su adaptación, y la disputa que ajusta.

## Orden de vetos y picks

«Primero» es el equipo con primer pick, sea cual sea su lado.

| Fase | Turnos |
| --- | --- |
| Vetos 1 | Primero, Último, Primero, Último, Primero, Último |
| Picks 1 | Primero, Último, Último, Primero, Primero, Último |
| Vetos 2 | Último, Primero, Último, Primero |
| Picks 2 | Último, Primero, Primero, Último |
| Roles | Cada equipo reparte sus 5 campeones entre Top, Jungla, Mid, ADC y Support |

- Un veto puede quedar vacío; un pick, no.
- En **Roles** puedes intercambiar campeones entre tus titulares («Intercambiar» y clic en el otro). En las series de temporada cada fila muestra el balance del campeón en la competición y el del jugador con él. En una carrera suma «Carrera»: el balance del jugador con ese campeón en todas las temporadas (por ejemplo, 41-20, 67 %), que se recalcula al intercambiar y no sale si nunca lo ha jugado.

## Fearless

| Modo | Regla | Por defecto |
| --- | --- | --- |
| Hard | Un campeón **elegido** en un mapa anterior no lo puede elegir nadie | Sí (Ajustes > Partida) |
| Soft | Solo lo bloquea para el equipo que lo eligió | |
| Sin | Cada mapa empieza con todos los campeones | |

- Los vetos no bloquean: un campeón vetado en el mapa 1 se puede elegir en el 2.
- El último mapa **no libera** campeones.
- En una Bo5 hard se pueden gastar hasta 50 picks: cuanto más larga la serie, más pesan los pools profundos. En **Pools**, cada titular tiene sus campeones en dos columnas, **Mains** y **Secundarios**. Los que ya no están disponibles aparecen en gris.

**Ejemplo:** en el mapa 1 juegas Azir en mid. En hard, ni tú ni el rival podéis volver a elegirlo en la serie; en soft, el rival sí.

## Temporizador

Apagado por defecto. Con él, 20, 30, 45 o 60 s por turno (30 por defecto). Si se acaba, un veto queda vacío y un pick se elige al azar entre los libres.

## Cómo piensa la IA

La IA de cada equipo sale de su **coach**: su personalidad decide qué valora y su nivel, cuánto se equivoca. No hay dificultad que elegir.

### Qué valora (los motivos de «Lectura de la IA»)

| Motivo en pantalla | Qué mide |
| --- | --- |
| Fuerza en este parche | El tier del campeón en esa posición |
| Dominio del jugador | Si es main, secundario o un pick débil del jugador de esa posición |
| Enfrentamiento en línea | Counter al rival de la misma línea |
| Encaje con otros campeones | Combos con sus picks |
| Equilibrio del equipo | Cubrir tanque, engage, carry y peel, y mezclar daño físico y mágico |
| Puede jugar en varios roles | Flex que su plantilla puede cubrir |
| Encaje con la estrategia | Reforzar la identidad de su composición (desde dos picks) |
| Valor en mapas posteriores | En fearless, guardar un campeón fuerte para otro mapa |
| Asegurarlo con el primer pick | Con primer pick: flex y tier S o S+ en la primera fase |
| Counter del último pick | Con último pick: counter en su último pick y no cerrar antes una línea que el rival aún puede esconder |
| Objetivos de su lado del mapa | El plan de objetivos que favorece su lado: en rojo, dragones (inicio fuerte, engage o dive); en azul, larvas y heraldo, con el plan de barón (fase media, poke o splitpush). No cuenta si su coach tiene el otro plan |
| Mejores campeones del rival / Amenaza para el equipo | En los vetos: el comfort de un rival fuerte o lo que castiga su composición |
| Efecto de la respuesta prevista | Si tu respuesta probable castiga ese pick |
| Choque con el plan del rival | Si ese pick mejora o empeora el [cruce de composiciones](composiciones.md) con lo que ya has elegido. En los vetos, lo que ganaría tu composición con ese campeón. Pesa más cuantos más picks se ven y no cuenta hasta que el equipo que tendría enfrente a ese campeón ya tiene un [plan activo](composiciones.md#las-ocho-identidades): dos campeones en el de pick, tres en los demás |

### Dificultad según el nivel del coach

El nivel se ve en «Cuerpo técnico rival» como «N / 5».

| Nivel | Dificultad | Elige entre | Mira tu respuesta | Conoce tus pools | Lee el choque de planes |
| --- | --- | --- | --- | --- | --- |
| Menos de 2,5 | Fácil | Los 5 mejores, con bastante azar | No | No | No |
| De 2,5 a menos de 4 | Normal | Los 3 mejores | Una réplica | Sí | Sí |
| 4 o más | Difícil | Los 2 mejores, casi siempre el primero | Tu réplica y su respuesta | Sí | Sí |

En fácil y normal, a veces amplía la lista a 7 (un «comodín»): da sorpresas sin romper la lógica.

**Un coach de 4 o más también valora mejor sus picks.** Da más peso a los combos y al enfrentamiento en línea, que es lo que más partidas gana, y no se empeña tanto en los mains, que un jugador domina poco más que sus secundarios. Entre dos equipos iguales eso vale de 3 a 4 partidas más de cada 100 frente a un coach normal. Ves su nivel en «Cuerpo técnico rival» y, en los motivos de cada pick, cuánto pesó cada cosa. Veta como los demás.

### Personalidades

| Personalidad | Qué busca |
| --- | --- |
| Equilibrado | Todo por igual |
| Meta | Lo más fuerte del parche |
| Dominio del campeón | Lo que mejor dominan sus jugadores |
| Contraelección | Responder en línea; guarda picks para el final |
| Sorpresa | Campeones poco vistos que domina un jugador |
| Arquitecto | Composición y combos alrededor de una identidad |
| Inicio fuerte | Prioridad de líneas y primeros objetivos |
| Escalado | Aguantar y ganar al final |
| Flexible | Esconder posiciones con flex |
| Veto a la estrella | Quitar sus campeones a tu mejor jugador |
| Agotar reserva | En fearless, dejarte sin alternativas |
| Líneas laterales | Splitpush y 1-3-1 |

### Cómo leerla

- **Lectura de la IA:** una entrada por decisión, la última arriba, con el logo del equipo que la tomó. Salen las del rival y, si draftea por ti, las de tu coach. «Motivos» y «En contra» con una barra de peso (alto, medio o bajo), sin cifras. «No lo juega», en un pick, avisa de que el campeón no está en las listas de ese jugador. No lleva barra porque ni suma ni resta.
- **Otras opciones:** «Igual de buena», «Casi igual», «Algo peor» o «Descartado». En «Igual de buena», pasa el ratón o usa Tab para ver por qué la IA eligió otra opción.
- **Respuesta que espera de ti:** el pick tuyo que intenta evitar o castigar. Si no lo haces, su cálculo falla.
- Antes del draft, «Lado y orden» muestra el motivo de su elección («Motivo del coach: …»). Un coach con plan de objetivos prefiere el lado que lo favorece: el de su estrategia o, si no tiene, el de su personalidad (Inicio fuerte, dragones y lado rojo; Escalado y Líneas laterales, barón y lado azul).

**Ejemplo:** el rival tiene personalidad «Veto a la estrella» y tu mid es el mejor jugador de la partida. Espera vetos a sus mains. Si su pool es corto, en fearless hard se queda sin opciones en el mapa 3: ese es el momento de elegir primer pick y asegurarle su campeón.

## Tu coach: ayuda o draft en sus manos

| Botón | Qué hace | Dónde está |
| --- | --- | --- |
| Pedir ayuda | Tres campeones ordenados, con sus tres «Motivos» de más peso y todo lo que tienen «En contra». Los demás motivos salen al pasar por «+2». Pulsar un campeón muestra una vista previa. Tú confirmas el veto o el pick | En tu turno, en los tres modos |
| Que draftee el coach | Tu coach elige por ti: vetos, picks, lado, orden y roles. Lo ves en directo, al ritmo del rival | En «Lado y orden», el tablero y los roles, en los tres modos |

Con el coach al mando ves «Draftea *nombre*» y no corre el tiempo. **«Recuperar el control»** te devuelve el turno siguiente: si ya estaba decidiendo, esa elección se queda. Si no lo recuperas, sigue también en los mapas siguientes. Si cierras el draft a medias, al volver el mando es tuyo.

Tu coach acierta y falla como el de cualquier equipo. La partida se juega igual, drafteara quien drafteara.

Un buen consejero acierta más: con uno de nivel difícil, seguir siempre su primera opción gana unas 3 partidas más de cada 100 que dejar el draft a un coach normal. Sus picks dan más peso a los combos y al enfrentamiento en línea, y lo ves en los motivos. A veces propone primero un campeón que tu jugador no juega, porque compensa: lo verás en «En contra», como «No lo juega».

En carrera te aconseja tu [assistant coach](staff.md#quién-ocupa-cada-puesto). Verás su nombre, su nivel en el puesto y que usa la lectura del meta de tu staff. Si el puesto está vacío, o tu assistant estaba buscando candidatos al empezar la serie, «Pedir ayuda» se desactiva y te dice por qué. La serie entera sigue así, aunque vuelva a mitad. En draft rápido y Torneo te aconseja el coach del equipo.

Puedes pedir ayuda tantas veces como quieras. En el mismo turno recibirás las mismas opciones. Al cambiar de turno se cierra el panel.

**Ejemplo:** te toca el tercer veto y dudas. «Pedir ayuda» propone a Bardo, Ezreal y Gnar. Pulsas Ezreal, ves cómo queda y confirmas, o eliges otro del tablero.

## Plan de partida

Tras los roles puedes cambiar el plan de tu equipo para ese mapa. El juego sugiere uno y dice por qué («Tus campeones escalan al final de la partida, así que no hay prisa»). Con «Volver a roles» puedes cambiar el reparto de campeones antes de jugar; al volver al plan se conserva el que habías elegido.

| Palanca | Opciones |
| --- | --- |
| Ritmo | Lento (farmear y esperar), Equilibrado, Rápido (forzar peleas pronto) |
| Objetivos | Dragones, Equilibrado, Barón |
| Riesgo | Seguro (menos vuelcos para los dos), Equilibrado, Arriesgado (más premio y más formas de perder) |

Debajo, las barras comparan los dos equipos en cada fase (inicio, medio y final) y en cada disputa: el más fuerte llena su barra. Al pasar el ratón por una fila sale lo que más pesa en cada equipo, a favor y en contra. Tus barras cambian con el plan que eliges. Las del rival no cuentan su plan, porque no lo conoces.

Abajo ves tu probabilidad de ganar **este mapa** antes y después del draft, por ejemplo de 50–65 % a 60–75 %: «El draft te favorece». Si se mueve menos de 10 puntos, «El draft no cambia mucho». Al cambiar los roles o el plan se recalcula la segunda.

Siguiente: [composiciones](composiciones.md) y [cómo se decide una partida](partida.md).
