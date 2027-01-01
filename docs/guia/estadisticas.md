# Estadísticas de pro play

Cada jugador tiene las estadísticas que se usan en las retransmisiones: ventaja sobre su rival de línea, oro, daño, peleas y visión. Son resultados, no atributos: cambian con cada partida. Plan: [42](../plans/42-estadisticas-pro.md).

## Dónde se ven

| Dónde | Qué ves |
| --- | --- |
| Ficha del jugador, «Estadísticas» | Selector de temporada, partidas y victorias, y la rueda con sus percentiles en cuatro grupos. Al lado, lo que hace mejor y peor que los de su posición y liga |
| Base de datos, «Comparar» | [De dos a cuatro jugadores](#comparar) con sus atributos y estadísticas |
| Base de datos, «Líderes» | Los equipos y jugadores con 8 partidas o más de una liga, por temporada y rol, en una tabla que se ordena por cualquier columna. Un clic abre la ficha en esa temporada |

Fuera de una carrera solo está la **temporada real**, la de los datos de Leaguepedia. Dentro, también cada temporada de la carrera.

## Temporadas

- **Temporada real (por ejemplo, «Temporada real 2026»):** las cifras reales de la última temporada jugada, de Leaguepedia (CC BY-SA 3.0), con su año; el tooltip del selector lo recuerda. Quedan guardadas en la carrera al crearla, así que una actualización de datos no las cambia. Quien no jugó (regens, segundas divisiones, suplentes sin partidas) muestra «Sin datos de la temporada real».
- **Temporada de la carrera:** se llena desde la primera partida, con las tuyas y las de la IA. La ficha la muestra en cuanto el jugador lleva 8 partidas; antes abre la real.
- Quien jugó en dos ligas o en dos roles tiene una línea por cada una; la ficha deja elegir «Liga y rol» y empieza por la de más partidas.

## Las cifras

| Grupo | Sigla | Qué es |
| --- | --- | --- |
| Línea | GD@10, GD@15 | Su oro menos el de su rival de línea a los 10 y 15 minutos, de media |
| Línea | CSD@10, CSD@15 | Lo mismo con el CS |
| Línea | XPD@10, XPD@15 | Lo mismo con la experiencia |
| Oro y daño | GPM, CSPM | Oro y CS por minuto |
| Oro y daño | GOLD% | Su parte del oro del equipo |
| Oro y daño | DPM | Daño a campeones por minuto |
| Oro y daño | DMG% | Su parte del daño del equipo |
| Oro y daño | DTK% | Su parte del daño que recibe el equipo |
| Peleas | KDA | (Bajas + asistencias) ÷ muertes, con al menos 1 muerte |
| Peleas | KP% | (Bajas + asistencias) ÷ bajas del equipo |
| Peleas | DTH% | Su parte de las muertes del equipo: mejor cuanto más baja |
| Peleas | SOLO | Bajas sin asistencias, en total; el tooltip da la media por partida |
| Peleas | FB% | Partidas en que hizo o asistió en la primera sangre |
| Visión | VSPM | Puntuación de visión por minuto |
| Visión | WPM, WCPM, CWPM | Guardianes puestos, quitados y de control por minuto |

- GD@15 y SOLO no cuentan para el MVP de la serie.
- Solo las diferencias de línea llevan signo (+137 o -89).
- Pasa el ratón por una cuña y verás su nombre completo, la fórmula, la muestra y dónde queda: «Mejor que el 72 % de los ADC de LCK (12 con 8 partidas o más)».
- En las temporadas de la carrera, DTK%, WPM, WCPM y CWPM llevan «*» en la ficha, «Comparar» y «Líderes»: la simulación los estima, como el daño.
- En la LPL, Leaguepedia no tiene las timelines de las partidas: las cifras de línea, DTK%, SOLO, FB% y las de guardianes se ven como «—», con el motivo al señalarlas.

## El percentil

El largo de cada cuña dice qué parte de los jugadores de **su rol y su liga** hace menos, entre los que llevan 8 partidas o más; con un color de rojo (abajo) a verde (arriba). DTH% va al revés: menos muertes, cuña más larga. Sin cuña cuando:

| Motivo | Cuándo |
| --- | --- |
| Pocas partidas | El jugador lleva menos de 8 |
| Pocos jugadores para comparar | Su rol y liga tiene menos de 5 con 8 partidas |
| Internacionales | En un internacional no hay cohorte común |
| Sin partidas con este dato | Ninguna de sus partidas tiene esa cifra |

## La rueda

Está en la ficha de cada jugador y de cada miembro del staff: una cuña por atributo o por estadística, más larga cuanto mejor.

- **Mueve el ratón sobre una cuña** y se ilumina: el centro da su cifra y la columna de al lado dice qué es, para qué sirve, cuánto tiene de media su posición en su liga y qué puesto ocupa («7.º de 11 Mid»). Al salir vuelven las listas.
- **«Por encima» y «Por debajo»** son lo que más se aleja de esa media. Señalar una fila ilumina su cuña, y el anillo de un área, las cinco suyas.
- **Con teclado:** el tabulador entra en la rueda, las flechas pasan de cuña en cuña y Escape sale.
- El asterisco marca una cifra estimada; al señalarla, dice por qué.

**Comparar con** pone los dos retratos en grande. En medio eliges **Barras** (área por área, y cada atributo al pasar el ratón) o **Rueda** (los dos perfiles superpuestos); el juego recuerda tu elección. En «Estadísticas» solo se compara con jugadores, porque las medias de una posición no tienen cifras.

En tu carrera, la lista empieza por **Tu club**: tu titular de esa posición, aunque la suya sea otra, y tus suplentes. Debajo siguen las medias, los de nivel parecido, sus rivales y los mejores. En la ficha de alguien de tu club salen sus compañeros de posición. En el staff, quien ocupa ese puesto en tu club, y todos si son varios. Sin nadie ahí o sin club, el grupo no sale.

## Comparar

En **Base de datos**, elige de dos a cuatro jugadores. También puedes empezar desde «Estadísticas» en la ficha. En tu carrera, después del primero la lista te ofrece antes los de tu club en su posición. La temporada es común. Se usa el rol y la liga con más partidas, salvo que hayas elegido otros en la ficha.

- La tabla resalta la mejor cifra visible, incluidos los empates. En DTH% gana la menor. Para destacar una cifra hacen falta al menos 8 partidas con ese dato. SOLO es un total y no se destaca.
- La barra bajo cada cifra muestra el percentil o el atributo en el color del jugador.
- Cada cuña reúne las medias de un área. Señálala para verlas o señala una fila para comparar esa cifra. Si faltan percentiles, solo cuentan los disponibles. Sin ninguno, el jugador queda sin barra en esa área.

## Líderes

- Filtros: temporada, liga (en una temporada de la carrera, también los internacionales) y rol. Dentro de una carrera abre en la temporada en curso y en la liga de tu equipo; fuera, en la temporada real de la LCK.
- «Línea», «Oro y daño», «Peleas» y «Visión» cambian las columnas de cifras. El tooltip de cada cabecera da su nombre y su fórmula.
- Cada columna ordena al pulsar su cabecera; un jugador sin esa cifra va al final.
- Al empezar una temporada nadie tiene aún 8 partidas: la tabla lo dice y ofrece «Ver la temporada real».
- **Equipos** mantiene la liga y la temporada. Compara victorias, duración media, primera sangre, primera torre, primer dragón, Heraldo, primer Barón y control de dragones.
