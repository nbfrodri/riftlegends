# Auditoría de coherencia de toda la app (09-12-2026)

Estado: informe en solo lectura, sobre `main` en `c62a13a4`. Busca fallos «tontos» que los tests no ven: lado (azul o rojo) usado donde va un equipo, índices desplazados, ganador y perdedor cambiados, totales que no cuadran y textos que dicen otra cosa.

Queda fuera el marcador de la cabecera de la serie (`draft/page-header.tsx`), que arregla otra rama (`fix/series-score-header`).

## Resultado

| # | Hallazgo | Gravedad | Estado |
| --- | --- | --- | --- |
| 1 | La repetición de un mapa resta la victoria al equipo equivocado | Media | Confirmado (traza) |
| 2 | En un playoff, la pantalla de lados dice «ganó el sorteo» al mejor sembrado | Baja | Confirmado (traza) |
| 3 | La columna Edad de la Base de datos y del Mercado ordena con otra fecha | Baja | Confirmado (traza) |
| 4 | En un bracket, los eliminados en la misma ronda reciben puestos distintos al azar del orden de las series | Baja | Sospechado |

## 1. La repetición de un mapa resta la victoria al equipo equivocado

- **Dónde:** [`apps/desktop/src/renderer/match/match-screen.tsx:100`](../../apps/desktop/src/renderer/match/match-screen.tsx).
- **Qué pasa:** `entry.wins` va en el orden de `config.teams`, pero la línea resta la victoria con `wins[end.winner === mine ? 0 : 1]--`. Supone que el equipo del usuario es siempre `teams[0]`. Es la misma causa que el fallo de la cabecera.
- **Cuándo:** en una carrera o un Torneo, si el usuario es el segundo equipo del cruce. En el draft rápido no pasa, porque `setup-screen` crea la serie con `teams: [mine, rival]`.
- **Cómo se reproduce:** carrera en la que el usuario es `teams[1]`. Gana el mapa 1 y abre la partida. `wins` vale `[0, 1]` y se resta al índice 0: `[-1, 1]`. El marcador desvela al ganador antes de que caiga el nexo y el rival tiene −1. Si gana el rival, `[1, 0]` pasa a `[1, -1]`, con el mismo efecto.
- **Arreglo:** restar en `config.teams.indexOf(end.winner)`. Conviene que lo incluya la rama de la cabecera, porque el marcador lo pinta `PageHeader`.

## 2. En un playoff, la pantalla de lados dice «ganó el sorteo» al mejor sembrado

- **Dónde:** [`apps/desktop/src/renderer/draft/side-screen.tsx:233`](../../apps/desktop/src/renderer/draft/side-screen.tsx) (texto) y [`packages/core/draft/sides.ts:72`](../../packages/core/draft/sides.ts) (`by: "draw"` del hecho `side.chosen`).
- **Qué pasa:** los dos deciden «sorteo» con `game === 1`. Pero en un bracket la prioridad del mapa 1 es del mejor sembrado (`bracket-state.ts:79`, `season-stages.ts:146`) y llega en `config.priority`. Solo la liga (moneda) y el Swiss (sorteo) sortean de verdad.
- **Cómo se reproduce:** jugar una serie de playoffs en una carrera. En el mapa 1, la pantalla dice «{equipo} ganó el sorteo y elige primero», aunque nadie ha sorteado. El hecho guarda `by: "draw"`.
- **Arreglo:** que el núcleo diga el motivo (`seed`, `draw` o `loss`) y que la pantalla use un texto por cada uno.

## 3. La columna Edad de la Base de datos y del Mercado ordena con otra fecha

- **Dónde:** [`apps/desktop/src/renderer/database/player-columns.tsx:136`](../../apps/desktop/src/renderer/database/player-columns.tsx).
- **Qué pasa:** la celda (`PlayerAge`) y los filtros del Mercado usan la fecha de la carrera (`useGameDate`). En cambio, el valor de orden llama a `playerAge(player.birthDate)` sin fecha, así que usa la fija `2027-06-18`.
- **Cómo se reproduce:** en una carrera cuya fecha no es el 18-06-2027, ordenar por Edad. Dos jugadores nacidos en el mismo año, uno antes y otro después del cumpleaños que separa las dos fechas, pueden salir en orden 25, 24, 25.
- **Arreglo:** pasar `useGameDate()` a `usePlayerColumns` y usarlo en `value`.

## 4. En un bracket, los eliminados en la misma ronda reciben puestos distintos al azar del orden de las series (sospechado)

- **Dónde:** [`packages/core/competition/qualification.ts:49`](../../packages/core/competition/qualification.ts) (`bracketOrder`) y [`season-tables.ts:102`](../../packages/core/competition/season-tables.ts).
- **Qué pasa:** la clasificación de un bracket da un puesto distinto a cada equipo siguiendo el orden inverso de las series. Los dos semifinalistas de una eliminación simple salen 3.º y 4.º según en qué semifinal cayeron. Ese puesto llega a la trayectoria del mánager (`rank`) y a las plazas por puesto.
- **Por qué es sospechado:** no se ha comprobado si algún formato real da plazas por un puesto que comparten varios eliminados. Hay que decidir si comparten puesto (3.º–4.º) o se separan por siembra.

## Revisado y correcto

- Catálogos ES/EN: las mismas 1.701 claves y los mismos marcadores. Las únicas diferencias (`destination` frente a `destinationLower`) las rellena `ceremony-text.ts` con los dos valores.
- Núcleo de la serie: `wins` en el orden de `config.teams`, el perdedor elige en el mapa siguiente y `game` no avanza al cerrar la serie (`result.ts`).
- Una sonda con 40 semillas: las bajas de la última foto del mapa coinciden con la suma de las líneas de `match.ended`, las bajas de un lado son las muertes del otro y las líneas van azul primero. La sonda se borró.
- Pantallas de resultado: el equipo de la izquierda (`leftTeamOf`), la recapitulación, los gaps de la serie (signo por mapa), el MVP solo del ganador y los robos de objetivo.
- Clasificación: puntuación por equipo en el orden del cruce (`team-profile.ts`), score del bracket girado si hace falta (`season-views.ts:175`), Swiss (`swiss-view.ts:76`), recuento de series y juegos en `standings.ts`, y criterios de desempate con dirección.
- Bracket: ruta de ganadores y perdedores, final con reset (se salta si gana el de arriba) y sin final (`upperChampion`).
- Proyecciones: el cara a cara se guarda ordenado y se lee desde el equipo del usuario (`career-views.ts`), y una serie humana no duplica sus hechos (`season-human.ts:142`).
- Fechas: el día 0 es el 1 de enero en la cabecera de la carrera, el calendario, `dayDate`, `gameDate` del host y las copias mensuales; la semana empieza en lunes.
- Objetivos de la directiva: el puesto empieza en 1 y los empates comparten el mejor puesto.

## Issues propuestos

No se han creado (la API de GitHub va limitada):

1. `fix(match): replay score subtracts the win from the wrong team when the user is the second team` (hallazgo 1, o dentro de la rama de la cabecera).
2. `fix(draft): game-1 side priority says "won the draw" when it comes from the seed` (hallazgo 2).
3. `fix(database): sort the age column by the career date` (hallazgo 3).
4. `competition: decide how teams knocked out in the same bracket round are placed` (hallazgo 4, necesita decisión).
