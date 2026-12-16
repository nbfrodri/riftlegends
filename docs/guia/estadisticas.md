# Estadísticas de pro play

Cada jugador tiene las estadísticas que se usan en las retransmisiones: ventaja sobre su rival de línea, oro, daño, peleas y visión. Son resultados, no atributos: cambian con cada partida. Plan: [42](../plans/42-estadisticas-pro.md).

## Dónde se ven

| Dónde | Qué ves |
| --- | --- |
| Ficha del jugador, «Estadísticas» | Selector de temporada, partidas y victorias, cuatro grupos con la cifra y la barra de percentil, y el radar de percentiles a la derecha |
| Base de datos, «Líderes» | Los jugadores con 8 partidas o más de una liga, por temporada y rol, en una tabla que se ordena por cualquier columna. Un clic abre la ficha en esa temporada |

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

- Solo las diferencias de línea llevan signo (+137 o -89).
- El tooltip de cada sigla da su nombre, la fórmula, la muestra y dónde queda: «Mejor que el 72 % de los ADC de LCK (12 con 8 partidas o más)».
- En las temporadas de la carrera, DTK%, WPM, WCPM y CWPM llevan «*»: la simulación los estima, como el daño.
- En la LPL, Leaguepedia no tiene las timelines de las partidas: las cifras de línea, DTK%, SOLO, FB% y las de guardianes se ven como «—», con el motivo en el tooltip.

## El percentil

La barra bajo cada cifra dice qué parte de los jugadores de **su rol y su liga** hace menos, entre los que llevan 8 partidas o más; con un color de rojo (abajo) a verde (arriba). DTH% va al revés: menos muertes, barra más llena. Sin barra cuando:

| Motivo | Cuándo |
| --- | --- |
| Pocas partidas | El jugador lleva menos de 8 |
| Pocos jugadores para comparar | Su rol y liga tiene menos de 5 con 8 partidas |
| Internacionales | En un internacional no hay cohorte común |
| Sin partidas con este dato | Ninguna de sus partidas tiene esa cifra |

## El radar

Seis ejes de percentil: Línea (GD@15), Farmeo (CSPM), Daño (DPM), Participación (KP%), Supervivencia (DTH%, al revés) y Visión (VSPM). «Comparar con» superpone a otro jugador, en el mismo color que su nombre en la leyenda; las medias del rol solo se comparan en «Atributos». Si un jugador no tiene percentiles, la leyenda dice por qué.

## Líderes

- Filtros: temporada, liga (en una temporada de la carrera, también los internacionales) y rol. Dentro de una carrera abre en la temporada en curso y en la liga de tu equipo; fuera, en la temporada real de la LCK.
- «Línea», «Oro y daño», «Peleas» y «Visión» cambian las columnas de cifras. El tooltip de cada cabecera da su nombre y su fórmula.
- Cada columna ordena al pulsar su cabecera; un jugador sin esa cifra va al final.
- Al empezar una temporada nadie tiene aún 8 partidas: la tabla lo dice y ofrece «Ver la temporada real».

## En camino

- **Comparador** de hasta cuatro jugadores lado a lado (E8 del [plan 42](../plans/42-estadisticas-pro.md)).
- **Vista de equipos** en Líderes (E10).
- **MVP y forma:** GD@15 y solo kills entrarán en el MVP de la serie y en la forma del jugador ([#1301](https://github.com/nbfrodri/riftlegends/issues/1301)). El resto de cifras solo se muestran.
