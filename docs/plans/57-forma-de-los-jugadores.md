# Plan 57: forma de los jugadores

- **Estado:** aprobado por el usuario (26-12-2026), con las [decisiones de §8](#8-decisiones-del-usuario-26-12-2026); troceado en [§6](#6-troceado) (#2112–#2115). Issue [#1453](https://github.com/nbfrodri/riftlegends/issues/1453).
- **Fase:** 7, con el entrenamiento y la moral (decisión del usuario, 26-12-2026). Los pasos 1 y 2 no tocan la partida y no esperan a nada de la fase; el 3 va por la cadena `sim:`.
- **Depende de:** Plantilla ([plan 15](15-plantilla.md)), la forma del día ([plan 08](08-simulacion-de-partida.md#constancia-por-jugador-implementada-770-01-12-2026)), la moral ([plan 21](21-moral-y-quimica.md)) y los scrims ([plan 20](20-entrenamiento-y-scrims.md)).
- **Ya decidido y no se reabre:** la forma se ve con icono y palabra, «en alza», «estable» o «en baja», sin signo (24-11, [estilo-visual.md](../decisions/estilo-visual.md)); los scrims mejoran la forma (21-11); toda mecánica se ve con su valor y su línea (16-12).

**Conclusión.** La forma dice si un jugador lleva unas semanas jugando mejor o peor **de lo que él suele**, comparado con sus compañeros en las mismas partidas. Se calcula con las notas que ya se guardan: sin azar, sin estado nuevo y sin migración. En la realidad las rachas existen, pero son cortas y predicen muy poco ([§3](#3-qué-dicen-los-datos-reales)). Por eso su efecto en la partida es pequeño.

## Cómo se le explica al jugador

Cada jugador tiene una **forma**: en alza, estable o en baja. Compara sus notas de las últimas tres semanas con las que suele tener en tu equipo. Ganar no basta para estar en alza: cuenta lo que hace él, no el resultado. Quien llega en alza rinde un poco mejor en la siguiente serie, y quien llega en baja, un poco peor. Las rachas se pasan solas en una a tres semanas.

| Dónde | Qué ve |
| --- | --- |
| Plantilla > Equipo | Columna Forma: icono y palabra |
| Tooltip de la forma | «Últimas 3 semanas, 9 partidas: 10 puntos de nota por encima de sus compañeros. Lo normal en él: 1», y «En la partida: rinde un poco mejor» |
| Ficha de cualquier jugador, también de otros clubes | La misma palabra y el mismo tooltip: las notas son públicas |
| Previa de tu serie | Icono junto a cada titular de los dos equipos que no esté estable |
| Partida y resultado | Causa «la forma reciente», aparte de «la forma del día» |
| Guía | `docs/guia/partida.md`, junto a «Forma del día», y `docs/guia/plantilla.md` |

Mientras falten partidas para saberlo, sale «Estable» y el tooltip lo dice: «Aún no hay partidas suficientes».

## 1. Lista de tests

### Forma (`packages/core/career/player-form.ts`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| F1 | Más nota en una partida reciente, a igual resto, nunca baja su forma (fast-check) | Nota 0 y 100 |
| F2 | Está siempre entre −12 y +12, en enteros | Diez partidas con nota 100 |
| F3 | Su parte de una partida es su nota menos la media de sus cuatro compañeros: sumar los mismos puntos a los cinco no cambia nada | Paliza a favor: nadie sube solo por ganar |
| F4 | Sin 3 partidas recientes o sin 8 anteriores, 0 | Primeras semanas del año; suplente que no juega |
| F5 | Solo cuentan partidas oficiales de esta temporada con su club y su posición de hoy | Fichado a mitad de año: empieza de cero |
| F6 | Una racha se acaba sola: a los 21 días sin jugar, 0 | Parón entre splits |
| F7 | Solo lee días anteriores: el orden de las series de un mismo día no la cambia | Dos series suyas en días seguidos |
| F8 | Cerrar y reabrir da la misma forma; una carrera guardada antes de este plan la tiene desde el primer día | Temporada a medias |
| F9 | Un año entero lee cada partida una vez por jugador, no una por consulta (se cuenta el trabajo, no el tiempo) | Carrera con la liga más larga |

### Partida (`packages/core/match`, paso `sim:`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| S1 | A igual resto, más forma de un jugador nunca baja la probabilidad de su lado en una disputa (fast-check) | Muerto: no cuenta, como la forma del día |
| S2 | Con forma 0, los hechos son los de antes byte a byte y no se mueve ninguna tirada | Draft rápido, Torneo y calibración: siempre 0 |
| S3 | Se fija al empezar la serie y vale para todos sus mapas | Bo5 |
| S4 | La serie guarda la forma de sus diez jugadores, y al volver a verla se juega igual | Serie de hace meses; serie sin el dato: forma 0 |
| S5 | La causa `recentForm` y la causa `form` suman lo que antes daría una sola | Los diez estables: la causa no sale |
| S6 | El rango de victoria del [plan 37](37-probabilidad-de-victoria.md) usa la misma forma que la serie | — |

### Scrims, bandas y pantallas

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | Un bloque de scrim acerca a 0 una forma en baja, con tope; nunca pone a nadie en alza ([D3](#8-decisiones-del-usuario-26-12-2026)) | Jugador estable: nada |
| C2 | La misma regla para los clubes de la IA | Scrims de la IA, que no simulan partidas |
| B1 | **Bandas** (grupo lento, un año real con 3 semillas): entre el 12 y el 28 % de los titulares en alza y otro tanto en baja; racha mediana de una a tres semanas | Primeras semanas, fuera de la muestra |
| B2 | **No se alimenta sola:** lo que la forma predice de la serie siguiente, quitado el azar, queda entre 0,08 y 0,24, como en la realidad | — |
| B3 | La forma no sigue al nivel: correlación entre −0,1 y 0,1 | — |
| B4 | Bandas K sin tocar; y con las formas de un año real, el favorito (K1) y las remontadas (K4) se mueven como mucho 0,5 puntos frente a las mismas partidas sin forma | — |
| U1 | La columna cabe a 1280×720 con moral y confianza puestas (A1 del plan 15); capturas de Plantilla, ficha y previa en ES y EN | Lector: «Forma en alza» |

## 2. Qué hay hoy

| Pieza | Cómo es | Qué implica |
| --- | --- | --- |
| Forma del día (`match/form.ts`) | Una tirada por equipo y otra por jugador en cada partida, sin memoria. La Constancia ensancha o estrecha la del jugador | La forma se suma a esa tirada; no crea otra |
| Nota (`match/rating.ts`) | De 0 a 100 por posición; 60 es lo normal. Cada serie de la temporada guarda las de sus diez jugadores | No hace falta guardar nada más para calcular la forma |
| Curvas de edad, moral y química | Cambian atributos una vez al año; temple y concentración; y las tres parejas | La forma no toca atributos, moral ni química |
| Valor de mercado | Prevé una parte «forma»: su nota frente a la **de su liga**. Hoy va vacía | Es otra cosa: aquí se le compara **consigo mismo** |

## 3. Qué dicen los datos reales

Medido el 26-12 sobre las 4.867 partidas de 2026 del contenido (seis ligas top y doce segundas divisiones), con la nota del juego sin presión de línea ni objetivos, que los marcadores no traen. 713 jugadores con 25 partidas o más.

| Pregunta | Respuesta |
| --- | --- |
| ¿Cuánto se parecen dos partidas cercanas del mismo jugador, por encima de su nivel? | A menos de 4 días, un 3,8 % (±2,2) de lo que varía su nota. De 4 a 10 días, un 1,7 % (±1,8). Desde 10 días, nada que se distinga de cero |
| ¿Qué tamaño tiene esa racha? | De 3 a 5 puntos de nota, cuando una partida suelta varía unos 24 |
| ¿Predicen las últimas tres semanas? | Poco. Diez puntos por encima de lo suyo anuncian 0,7 (±0,4) más en la siguiente, descontado lo que ya dice su nivel. Explican menos de un 1 % más |
| ¿Y los resultados del equipo? | Algo más: entre un 2 y un 6 %, de 4 a 18 días. Eso es del equipo y ya lo recogen la moral y el ánimo |
| Con la regla de §4, ¿cuántos salen en alza? | El 21 %, y otro 21 % en baja; la racha mediana dura 9 días y una de cada cuatro pasa de tres semanas. **Barajando los días de cada jugador sale un 19 %:** casi todas las rachas que se ven son suerte |

**En el simulador** (1.000 partidas reales emparejadas): sumar un 20 % de la tirada a un top, un mid o un ADC le da unos 4,5 puntos de nota y 0,3–0,5 puntos de victorias, dentro del ruido. A la jungla y al support apenas les mueve la nota (0,1), porque la suya depende del equipo.

**Consecuencia:** un efecto grande sería inventado. La palabra describe lo que ha pasado; no promete lo que viene.

## 4. La regla

```
su parte  = su nota − media de la nota de sus cuatro compañeros en esa partida
reciente  = media de su parte en los últimos 21 días (n partidas)
lo suyo   = media de su parte en las partidas anteriores de la temporada
forma     = (reciente − lo suyo) × n / (n + 8), entre −12 y +12
```

- **Palabras:** en alza desde +4, en baja desde −4 y estable en medio. Si B1 falla con las notas simuladas, se mueve el corte, no la banda.
- **`n / (n + 8)`** evita que tres partidas buenas ya sean una racha. Todo en centésimas enteras, con el redondeo del [plan 05](05-rng-determinismo.md).
- **En la partida:** cada punto de forma suma 4.000 a la tirada del jugador, así que el máximo es 48.000, un 8 % de la tirada. Son unos 1,8 puntos de nota y unas décimas de punto en la probabilidad de victoria. Los 0,15 puntos de nota por punto de forma que salen de ahí son lo medido en la realidad (0,16 ± 0,08).
- **Constancia:** no se multiplica por ella. Un jugador constante ya tiene menos rachas porque sus notas varían menos.

### Por qué no se dispara

- **Círculo:** jugar bien sube la forma, y la forma hace jugar mejor. Cada punto de forma devuelve unos 0,15 de nota y el factor de la muestra lo deja en la mitad, así que el círculo añade menos de un 10 %. Además, lo reciente pasa a ser «lo suyo» a las tres semanas. Lo vigila B2.
- **Bola de nieve:** dentro de un equipo las formas casi suman cero, porque cada uno se mide contra sus compañeros. La forma cambia **quién** brilla, apenas quién gana.
- **Doble cuenta con el nivel:** se le compara consigo mismo, no con un 60 fijo. Si no, las estrellas estarían siempre en alza.
- **Doble cuenta con la moral:** la moral lee resultados; la forma, su parte. La nota solo cuenta en la forma ([D2](#8-decisiones-del-usuario-26-12-2026)).

### Paridad con la IA

La misma función para todos los jugadores de las ligas que se juegan. La IA no decide por la forma: no cambia su alineación ([plan 50](50-roles-del-jugador.md), P5), ni ficha ni draftea por ella. Con este tamaño, sentar a quien está en baja solo compensa si el suplente tiene casi su nivel, así que no es una ventaja para el usuario. Los jugadores de segunda división no juegan partidas y salen estables.

### Datos guardados

- **Forma:** ninguno. Sale de las series de la temporada, que ya se cargan al abrir.
- **Series:** desde el paso 3, cada una guarda las diez formas con que se jugó, en un campo opcional y solo si alguna no es 0. Hace falta para volver a verla cuando la temporada ya está cerrada (#1595). Sin migración.
- **`SIM_VERSION`:** sube en el paso 3, porque las mismas series se juegan de otra manera. Los pasos 1, 2 y 4 no la suben ([cuándo sube](05-rng-determinismo.md#cuándo-sube-sim_version)).

## 5. Fuera

- **Lesiones:** no hay, ni las trae este plan.
- **Forma del equipo:** ya se ve como «últimas 5 series» en el ranking y en la previa.
- **Columna y filtro «En forma» del Mercado:** no son necesarios para entender el efecto. Si se piden, usan la misma función.
- **Recuperación del staff:** no acelera la vuelta a la normalidad. Una racha ya dura poco y su atributo trabaja en el [plan 20](20-entrenamiento-y-scrims.md).
- **Aviso en Inicio:** con dos de cada cinco jugadores en alza o en baja, saldría casi cada semana.

## 6. Troceado

Fase 7. #1453 se cierra con este plan.

| # | Issue | Tests | Depende de |
| --- | --- | --- | --- |
| 1 | [#2112](https://github.com/nbfrodri/riftlegends/issues/2112) `feat(core)`: recent form of each player from the season's games | F1–F9, B1, B3 | — |
| 2 | [#2113](https://github.com/nbfrodri/riftlegends/issues/2113) `feat(desktop)`: form in Squad, the player card and the series preview | U1 | 1 |
| 3 | [#2114](https://github.com/nbfrodri/riftlegends/issues/2114) `sim`: recent form shifts the player's roll of the day | S1–S6, B2, B4 | 1, #1595. Puede ir en el mismo paso `sim:` que la moral (#1652) si ninguna banda se sale |
| 4 | [#2115](https://github.com/nbfrodri/riftlegends/issues/2115) `feat(career)`: scrims pull a player out of a bad spell | C1, C2 | 1, #1645 y #1646 |

El paso 2 sale sin la frase «En la partida…» del tooltip; la añade el 3, para no anunciar un efecto que aún no existe.

## 7. Crítica: ¿hay algo más simple?

| Objeción | Respuesta |
| --- | --- |
| **Basta con enseñarla, sin efecto.** Da casi la misma sensación y ahorra el paso 3 | Es cierto, y por eso los pasos 1 y 2 se entregan solos. El 3 es barato (sin estado, sin migración y sin tocar bandas) y evita una flecha que no hace nada. El usuario eligió que pese poco: [D1](#8-decisiones-del-usuario-26-12-2026) |
| **Casi todas las rachas que se ven son suerte** | También en la realidad (§3). El tooltip cuenta lo que pasó, con sus cifras, y el efecto es del tamaño real |
| **Rachas ocultas por semilla**, que la nota solo deja intuir: no hay círculo posible | Más limpio en teoría, pero nadie podría explicar por qué alguien está en baja y los scrims no harían nada |
| **Un equipo que lo gana todo puede tener a alguien en baja** | Sí: brilla menos que sus compañeros de lo que solía. Que el equipo va bien ya lo dicen sus últimas series y la moral |
| **Descontar la victoria en vez de comparar con los compañeros** | Persiste lo mismo en los datos, pero una paliza pondría en alza a los cinco: volverían la bola de nieve y la doble cuenta con la moral |
| **Un estado que sube y baja cada semana** | Pide guardar, migrar y calibrar un ritmo. La ventana de 21 días hace lo mismo con lo que ya hay |
| **La jungla y el support apenas lo notan en su nota** | Es así también con la forma del día. S1 lo prueba en las disputas, no en la nota |

## 8. Decisiones del usuario (26-12-2026)

Las tres recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| D1 | ¿Cuánto pesa la forma en la partida? | **Poco, como en la realidad:** hasta unos 2 puntos de nota |
| D2 | ¿Una buena nota sube también la moral? | **No, solo la forma.** La moral va por resultados, minutos y contrato. Cambia lo que decía el plan 21 |
| D3 | ¿Qué hacen los scrims por la forma? | **Sacar antes de una mala racha,** sin poner a nadie en alza |

## 9. Qué cambia en otros planes

- [Plan 21](21-moral-y-quimica.md): O2 y «Motivos» ya no leen la nota.
- [Plan 20](20-entrenamiento-y-scrims.md): C5 apunta a C1 de este plan.
- [Plan 30](30-finanzas.md#82-diseño): su parte «forma» compara con la liga y no lee esta; pasa a llamarse «rendimiento reciente», para que «forma» signifique una sola cosa.
- [Plan 19](19-scouting.md#soloq): el SoloQ (#1056, Fase 6) sale antes que la forma y la suma cuando exista el paso 1.
- [Glosario](../glossary.md): «Forma» (*recent form*) y «Forma del día» (*form of the day*), con el paso 1.
