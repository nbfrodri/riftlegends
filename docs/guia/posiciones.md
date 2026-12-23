# Posiciones

Cada jugador tiene una posición principal y, a veces, otras que ya ha jugado. El **dominio**, de 0 a 100, dice cuánto conoce cada una. Plan: [50](../plans/50-roles-del-jugador.md).

## Dónde se ven

| Dónde | Qué ves |
| --- | --- |
| Ficha del jugador, «Posiciones» | La principal primero y después las que tienen dominio 40 o más, con su icono, su valor y una barra. El tooltip explica qué cuesta jugar ahí |
| Filtros de la Base de datos y del Mercado | Elige una posición y activa «Incluir posiciones secundarias»: se suma quien juega en otra pero tiene dominio 60 o más en la elegida. Su fila lleva el icono de esa posición y el dominio |

**Ejemplo:** Caps juega de Mid (100) y tiene 64 de ADC, porque alternó las dos posiciones en 2020. Si filtras por ADC no sale; con las posiciones secundarias, sí.

## Qué significa el número

- La posición principal vale 100 al empezar.
- Las demás salen de sus partidas reales en esa posición: cuentan más las recientes y hacen falta al menos 5. Los jugadores de segunda división no tienen ese historial, así que solo muestran la principal.
- Fuera de su posición principal un jugador rinde peor. Con más dominio y más Versatilidad, pierde menos.
- Hoy ves el valor exacto de todos los jugadores.

## En camino

- **Alinear a alguien fuera de su posición** y ver cuánto pierde ([#1704](https://github.com/nbfrodri/riftlegends/issues/1704), [#1705](https://github.com/nbfrodri/riftlegends/issues/1705), [#1706](https://github.com/nbfrodri/riftlegends/issues/1706)). Hasta entonces, el dominio no cambia ninguna partida.
- **Entrenar otra posición** y que el dominio suba o baje ([#1707](https://github.com/nbfrodri/riftlegends/issues/1707)).
- **Rangos** en lugar del valor exacto para los jugadores de otros equipos, con el scouting ([#1641](https://github.com/nbfrodri/riftlegends/issues/1641)).
