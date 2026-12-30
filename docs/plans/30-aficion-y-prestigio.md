# Plan 30, ampliación: afición, prestigio y popularidad que suben y bajan

- **Estado:** aprobado por el usuario (24-12-2026), con las [decisiones de §8](#8-decisiones-del-usuario-24-12-2026); troceado en [§7](#7-troceado). Hechos #2013–#2020 y #2059; sigue #2021. Issue [#2008](https://github.com/nbfrodri/riftlegends/issues/2008).
- **Fase:** 6. Amplía el [plan 30](30-finanzas.md) y cambia una regla del [plan 16](16-regens-y-retiradas.md#palmarés-y-popularidad-d11-d12) (D12).
- **Depende de:** ingresos ([plan 30 §3](30-finanzas.md#ingresos-y-los-dos-números)), objetivos ([plan 14](14-carrera.md#directiva)), palmarés real (#1721) y mercado de la IA (#1619, para la calibración final).
- **Ya decidido por el usuario (24-12) y no se reabre:** la afición cambia una vez al año, en pretemporada, poco a poco y con el motivo en Finanzas; el sitio del club en su liga también cambia, como mucho unos dos puestos al año; la popularidad de un jugador también baja y su legado se guarda aparte.

**Conclusión.** Un solo número por club: su **parte de la afición de su liga**. El orden de esas partes es su **prestigio**. De ahí salen la afición y el patrocinio que cobra, lo que pide la directiva, lo que atrae a los jugadores y qué clubes ofrecen trabajo. Es un reparto: si uno sube, otros bajan, y el total de la liga no crece. Sin azar, y con la misma regla para la IA y para ti.

## Cómo se le explica al jugador

Tu club tiene una parte de la afición de su liga, y su puesto en ese reparto es su prestigio. Cada pretemporada esa parte sube o baja un poco: cuenta en qué puesto acabaste, qué títulos ganaste y lo populares que son tus jugadores. Con más afición ganas más dinero y atraes a mejores jugadores, pero la directiva también te pide más. Un año malo se nota poco; varios seguidos te bajan de sitio. Si ganas tu liga, esa pretemporada nunca pierdes afición.

| Dónde | Qué ve | En el tooltip |
| --- | --- | --- |
| Finanzas | Afición y patrocinio con una flecha y lo que cambian frente al año anterior | Los motivos en dinero: resultado, títulos, plantilla, títulos de los rivales y tope |
| Ficha del club | «3.ª afición de la LCK», flecha y una palabra: crece, estable o baja | La parte, «13 %, estimado por el juego», y los motivos |
| Reunión de pretemporada | «De 10.º a 9.º club de la LCK» y el motivo principal | Qué objetivo cambia por eso |
| Inicio | Una línea en los avisos, solo si cambia tu puesto | — |
| Ficha del jugador | La palabra de popularidad de hoy con su flecha, y la insignia «Leyenda» aparte | Qué suma hoy, qué se va olvidando y su legado |

La cifra es del juego. No se muestran seguidores reales ni se da a entender que lo sean.

## 1. Lista de tests

### Afición del club (`packages/core/finance`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | En la primera temporada, la parte sale de la tarifa de hoy: ingresos y hechos con los mismos bytes | Segundas divisiones: partes iguales |
| A2 | La suma de una liga no cambia nunca, tampoco al redondear (fast-check) | Varios clubes en el tope o en un límite a la vez |
| A3 | Mejor puesto, más títulos o plantilla más popular, con los demás igual, nunca bajan la parte (fast-check) | Ya en el máximo |
| A4 | Acabar donde tu afición espera, sin títulos en la liga y con una plantilla en la media, no cambia nada | El primero que acaba primero |
| A5 | Ningún club cambia más que el tope anual ni sale de los límites | Décimo que gana todo; primero que acaba último |
| A5/U1 | El desglose usa el mismo tope anual que el cálculo | Comprobar el peso y la tendencia justo antes de cada umbral y al alcanzarlo |
| A6 | Los motivos suman exactamente el cambio, en puntos y en dólares | Todo recortado por el tope |
| A7 | Lo que ganó un jugador esta temporada no cuenta en la línea de plantilla hasta la siguiente | Fichado a mitad de año: cuenta donde más jugó |
| A8 | Una liga sin partidos jugados no cambia | Segundas divisiones hasta el [plan 53](53-segundas-divisiones-y-leyendas.md) |
| A9 | Quien gana su liga nunca pierde afición, y la suma de la liga no cambia (fast-check, #2059) | Campeón con más afición que un primero; ganar solo un split anterior no protege |

### Prestigio (`packages/core/career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | El puesto se acerca al orden de las partes y nadie se mueve más de dos al año (fast-check) | Un club que adelanta a cuatro: tarda dos años |
| P2 | Con la misma parte, manda el sembrado | Liga recién empezada |
| P3 | Objetivos, ambición que ven los jugadores, ofertas a managers y relevos de la IA leen el puesto nuevo | Primer año: igual que hoy |
| P4 | **El sembrado de la competición no se mueve:** sorteos, desempates y calendario iguales con y sin prestigio | Dos clubes que intercambian su sitio |
| P5 | El veredicto de una temporada usa el puesto con el que empezó, no el nuevo | Reabrir justo tras la pretemporada |

### Dinero, hechos y carreras anteriores

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | Afición y patrocinio salen de la parte y del puesto; el desglose suma el ingreso | Sin temporada anterior |
| D2 | Cerrar y reabrir da la misma parte, el mismo puesto y los mismos motivos | Cierre entre temporadas |
| D3 | Una carrera anterior abre igual y empieza a moverse en su siguiente pretemporada | A mitad de la quinta temporada; al despedirte |
| D4 | La popularidad de todas las plantillas se lee con una sola consulta (por conteo) | Club con menos de cinco jugadores usados |
| D5 | El valor de mercado lee desde dos temporadas antes de la actual y da el mismo palmarés reciente que la lectura completa para cada jugador (#2158, R04) | Alternar con el historial completo y guardar un premio |

### Popularidad (`packages/core/players/popularity.ts`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| J1 | El legado nunca baja y es la cuenta de hoy (F1–F5 del plan 16 en verde) | Sin palmarés |
| J2 | Sin jugar, la popularidad de hoy baja cada año y se queda en una parte de su legado | Retirado hace diez años |
| J3 | Un título o un premio nuevo la suben en cuanto se gana | Suplente sin partidas: no suma |
| J4 | Faker es «Leyenda» aunque pase años sin jugar; un joven con un MVP puede ser «Popular» sin legado | Justo en cada umbral |
| J5 | Retirada y streaming no cambian: siguen leyendo palmarés y legado | Mercenario |

### Bandas (grupo lento, 10 temporadas, 20 semillas, con el mercado de la IA)

| # | Banda |
| --- | --- |
| B1 | Ingresos del primero entre los del último: mediana por liga ≤ 3,2 y nunca más de 4 |
| B2 | Todo club puede pagar siempre al menos 2 veces la plantilla más barata de su liga |
| B3 | Entre el 50 y el 85 % de los clubes conserva su puesto cada año; nadie se mueve más de dos |
| B4 | Temporadas que acaban en despido: no más que hoy, con 2 puntos de margen |

### Pantallas (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | Cada sitio de la tabla de arriba muestra puesto, flecha y motivo, también para el lector y en EN | Primer año: sin flecha |
| U2 | Cabe a 1280×720 sin scroll horizontal; captura de Finanzas y de la ficha del club | Nombre largo en EN |

## 2. La regla

**Unidad.** Puntos, donde 100 es la afición inicial del primer club de la liga. Hoy la tarifa va en línea recta de 100 a 50. En la LCK, Gen.G empieza con el 13,3 % de la afición y DN SOOPers con el 6,7 %.

```text
cambio = resultado + títulos − títulos de los rivales + plantilla     (con tope anual)

resultado = R × (puntos que tocan al puesto en que acabaste − tus puntos)
títulos   = T × puntos de palmarés (Worlds 10, MSI y First Stand 5, liga 3; final perdida, la mitad)
rivales   = «títulos» de los demás clubes de la liga, repartidos entre todos menos quien los ganó
plantilla = P × (popularidad de tus cinco más usados − media de la liga)
```

- **Resultado** es también la vuelta a la normalidad: quien acaba siempre quinto termina con la afición de un quinto.
- **El campeón nunca pierde** (#2059): si a quien gana su liga le tocara bajar, se queda como estaba y la diferencia sale del reparto entre los demás. Sus motivos siguen sumando el cambio: «resultado» le quita como mucho lo que ganó ese año por lo demás.
- **Ganar la liga** es ganar la última final del año, la misma que da el título en el palmarés y el primer puesto en la reputación. Ganar solo un split anterior, como la LCK Cup, no protege.
- **Rivales:** a nadie le restan sus propios títulos. Si ningún otro club de la liga ganó ni jugó una final, es cero.
- **Plantilla:** cada jugador cuenta como mucho 40 puntos, y con la popularidad que tenía al empezar la temporada. Así un título no entra dos veces el mismo año. Quien cambió de club cuenta donde más jugó, y si un club usó a menos de cinco, cuentan los que usó.
- **Fichar o vender a una leyenda** no mueve nada en el acto: se nota en la pretemporada siguiente, con su nombre en el tooltip.
- **Límites:** de 40 a 150 puntos. Lo que recortan el tope y los límites se reparte a partes iguales entre los clubes con margen.
- **Puesto:** se ordena por puntos, pero cada club adelanta o cede dos puestos al año como mucho.
- **Ascensos (#1517):** quien sube hereda la parte y el puesto de quien baja.

**Ejemplo (ritmo medio).** DN SOOPers gana la LCK y Worlds. Le tocarían +7,5 por resultado y +3,9 por títulos, pero el tope lo deja en +8: pasa del 6,7 al 7,7 % de la afición, de 10.º a 9.º, y de 6,5 a unos 8,5 M$ de ingresos. Si vuelve a acabar último, lo pierde poco a poco. Si sigue ganando, es el primero al sexto año.

### Del reparto al dinero

| Ingreso | Hoy | Con el plan |
| --- | --- | --- |
| Afición | Tarifa fija de su sembrado | Su parte × la afición de la liga |
| Patrocinio | Tarifa fija × reputación de la **última** temporada (puesto, títulos y nivel de liga) | Su parte × prestigio (40 % según sus puntos, 30 % nivel de liga) |
| Premios y reparto de la liga | Por partida ganada y fijo | Igual |

El primer año da lo mismo que hoy. Después, el patrocinio deja de pagar el título por su cuenta: lo paga a través de la afición.

## 3. Qué ritmo

Los tres llevan al mismo sitio; cambia lo que tardan.

| | Lento | **Medio (elegido)** | Rápido |
| --- | --- | --- | --- |
| R, resultado | 8 % | 15 % | 25 % |
| T, por punto de palmarés | 0,16 | 0,30 | 0,50 |
| P, por punto de popularidad | 0,025 | 0,05 | 0,08 |
| Tope anual | 5 | 8 | 12 |
| Clubes que cambian de puesto cada año | 21 % | 42 % | 59 % |
| Décimo de la LCK que gana todo: primero en | 9 años | 6 años | 5 años |
| Primero de la LCK que acaba siempre último: décimo en | más de 10 años | 9 años | 6 años |
| Mayor subida y bajada de ingresos en un año (hoy, +74 % y −43 %) | +29 % y −17 % | +36 % y −18 % | +43 % y −24 % |
| LCK, ingresos del primero entre los del último, año 10 (hoy, 2,2) | 1,9 | 1,9 | 2,1 |
| Lo mismo, el peor año de 1.000 (hoy, 3,2) | 2,8 | 3,0 | 3,3 |

El lento casi no se ve en una carrera normal. En el rápido, uno de cada cuatro clubes tiene un puesto que aún no es el de su afición, por el límite de dos.

## 4. Comprobado con simulación

Dos fuentes, siempre con las tarifas reales y las 58 plantillas de 2026:

- **Temporadas sintéticas:** 100 semillas × 10 años. La fuerza de cada club cambia para que el campeón repita el 25 % de las veces (en 2013–2025, el 23 %).
- **Carreras reales de la IA:** 4 semillas × 10 temporadas, con la regla aplicada después a sus resultados. Las plantillas no cambian: faltan el mercado de la IA, la edad y las retiradas, así que dominan casi siempre los mismos.

**Ingresos del primero entre los del último, ritmo medio (mediana sintética):**

| Liga | Inicio | Año 1 | Año 3 | Año 5 | Año 7 | Año 10 | Peor caso | Año 10 hoy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| LCK | 2,6 | 2,7 | 2,4 | 2,2 | 2,0 | 1,9 | 3,0 | 2,2 |
| LPL | 2,6 | 2,6 | 2,3 | 2,1 | 1,9 | 1,9 | 2,8 | 2,2 |
| LEC | 2,4 | 2,4 | 2,1 | 1,9 | 1,8 | 1,6 | 2,6 | 1,9 |
| LCS | 2,4 | 2,4 | 2,0 | 1,9 | 1,7 | 1,6 | 2,5 | 1,9 |
| LCP | 2,5 | 2,5 | 2,2 | 2,0 | 1,7 | 1,6 | 2,7 | 2,0 |
| CBLOL | 2,3 | 2,3 | 2,0 | 1,8 | 1,7 | 1,6 | 2,4 | 1,8 |

**Carreras reales de la IA, 10 temporadas:**

| | Hoy | Medio |
| --- | --- | --- |
| LCK, primero entre último: año 10 y peor caso | 2,9 y 3,1 | 2,9 y 3,3 |
| Mayor subida y bajada de ingresos en un año | +50 % y −38 % | +25 % y −16 % |
| Clubes que cambian de puesto cada año | 0 % | 23 % |
| Temporadas que acabarían en despido (aproximado) | 16,1 % | 14,9 % |
| Gen.G, que gana 31 de las 40 LCK | 100 puntos | 122–126 puntos |

**¿Paga el mismo título cuatro veces?** Lo que da de más ganar la liga y Worlds un solo año, sumado durante diez, en porcentaje de los ingresos de un año:

| Club | Hoy | Lento | Medio | Rápido | Reparto en el medio |
| --- | --- | --- | --- | --- | --- |
| KT Rolster (5.º) | 38 % | 62 % | 90 % | 107 % | Premios 3, afición 32, patrocinio 54 |
| DN SOOPers (10.º) | 71 % | 112 % | 141 % | 154 % | Premios 11, afición 68, patrocinio 62 |
| Gen.G (1.º) | 19 % | 16 % | 24 % | 28 % | Premios 1, afición 12, patrocinio 11 |

Sí paga más que hoy, pero repartido: a KT le da un 15 % más el primer año y un 5 % el décimo, en vez de un 38 % de golpe y después nada. Al que ya es grande le da poco, así que no se dispara. La popularidad de sus jugadores es una parte pequeña: 21 de los 90 puntos de KT.

**Casos extremos, ritmo medio:**

| Caso | Resultado |
| --- | --- |
| Un club gana todo durante diez años | De 100 a 137 puntos y de 17,1 a 22,8 M$; no llega al límite |
| El dinero compra resultados (supuesto: el rico mejora cada año) | LCK, primero entre último: 3,0 en el año 10 y 3,6 el peor (hoy, 2,8 y 3,2) |
| Plantilla mínima | El tope de sueldos más bajo paga 2,2 veces la plantilla más barata de su liga (hoy, 2,4) |
| Sueldos ya firmados | De 58 clubes, 1,4 al año tienen un tope menor que los sueldos con los que empezaron (hoy, 1,4). Los contratos se respetan (P6) |
| Dinero total de cada liga | Entre un 1 y un 2 % menos que al empezar |

**El campeón nunca pierde (#2059), antes y después.** 20 semillas × 10 temporadas con el mercado de la IA y resultados inventados según el nivel de cada plantilla, sin jugar las partidas. En el escenario realista el campeón repite el 50 % de las veces (en las carreras reales de la IA, el 45 %); en el extremo, el 64 %.

| | Realista | Extremo |
| --- | --- | --- |
| Campeones que perdían afición | 18 de 1.200, hasta 1,7 puntos; ahora ninguno | 21 de 1.200, hasta 1,9; ahora ninguno |
| B1, mediana de la LCK en todos los años y en el último | 2,84 → 2,89 y 2,96 → 3,09 | 2,95 → 3,05 y **3,27 → 3,38** |
| B1, peor año de cualquier liga | 3,47 → 3,52 | 3,53 → 3,65 |
| B2, tope de sueldos más bajo entre la plantilla más barata de 2026 | 2,05 → 2,04 | **1,93 → 1,93** |
| B3, clubes que conservan su puesto | 76,2 % → 76,2 % | 78,2 % → 78,3 % |
| B4, temporadas que acabarían en despido (aproximado; por sembrado, 22,2 y 24,4 %) | 19,6 % → 19,5 % | 21,4 % → 21,3 % |
| Club con más afición, en puntos (el límite es 150) | 132 → 135 | 137 → 141 |

En negrita, lo que pasa de su banda: ya pasaba antes de esta regla. Lo decide #2021 con partidas jugadas.

**Sin comprobar:** las bandas B1–B4 con el mercado de la IA, la edad y las retiradas, que aún no están en `main`. Es el riesgo principal y lo cierra el último issue.

## 5. Popularidad de hoy y legado

| | Legado | Popularidad de hoy |
| --- | --- | --- |
| Qué es | Todo lo que logró: la cuenta actual, sin cambios | Lo que logró hace poco, más una parte de su legado |
| Cuenta | Títulos, premios, años de titular y nivel máximo | Lo ganado en los cinco últimos años, al 100, 80, 60, 40 y 20 %; más el 20 % del legado; más su nivel si fue titular |
| ¿Baja? | Nunca | Un escalón cada pretemporada; lo nuevo suma al momento |
| Palabras | «Leyenda» desde 50 | Conocido desde 4, Popular desde 9, Estrella desde 18 |

Los umbrales nuevos dejan casi tantos jugadores en cada palabra como hoy: 217 conocidos o más, 132 populares o más y 71 estrellas, de 385.

| Jugador | Legado | Hoy | Tras dos años sin jugar |
| --- | --- | --- | --- |
| Faker | 162, Leyenda | 78, Estrella | 49, Estrella |
| Pyosik | 22 | 15, Popular | 5, Conocido |

**Cómo se cuenta** (`todayPopularity`):

- El 100 % es del último año cerrado. Lo que gana en el año en juego también cuenta entero, desde que lo gana.
- El 20 % del legado sale de títulos, premios y años de titular. El nivel no entra ahí: solo cuenta, con el valor que tiene hoy, si fue titular el último año o lo es en este.
- «Leyenda» no es una palabra de hoy: se lee del legado.

**Quién lee qué:**

| Sistema | Lee |
| --- | --- |
| Afición del club | Popularidad de hoy |
| Ficha del jugador | Las dos |
| Retirada y streaming ([plan 16](16-regens-y-retiradas.md)) | Palmarés y legado, como hoy. No se recalibra nada |
| Valor de mercado y sueldo | Ninguna de las dos. Solo los premios recientes ([D6](#8-decisiones-del-usuario-24-12-2026)) |

## 6. Dónde vive

- **Hecho, no estado.** `finance.budgetSet`, que ya se escribe una vez al año para todos los clubes, gana un campo opcional `fans`: puesto, puesto anterior y motivos en dólares. La parte no se repite: es el ingreso de afición, en dólares enteros, así que el total de la liga no cambia ni al redondear. Se escribe desde la segunda temporada, y solo en las ligas que reparten. **Sin migración ni esquema nuevo.**
- **Carreras anteriores:** sin el campo, el club tiene la parte y el puesto de su sembrado. Empieza a moverse en su siguiente pretemporada. Una anterior a #1612 que ya va por la segunda temporada o más se reabre con el patrocinio de su sembrado, no con el de sus últimos resultados. Si su presupuesto se guardó entre #1612 y #2014, la pantalla puede decir mal cuánto cambió el patrocinio en su siguiente pretemporada, solo en esa: se acepta y no se guarda un campo nuevo.
- **Una versión anterior de la app** no abriría una carrera con ese campo. Pasó igual al añadir estos hechos en #1612.
- **Prestigio:** una sola función da los clubes ordenados por prestigio. Dentro de cada liga se reparten los mismos puestos mundiales de hoy, así que el nivel de la liga no cambia. Es `prestigeTeams` y la leen los objetivos, sus veredictos, los presupuestos, la ambición que ven los jugadores, las ofertas y los relevos. El sembrado de `next-season.ts` se copia como ahora.
- **Popularidad:** se deduce, no se guarda. El núcleo no ve los premios y títulos de la carrera, que están en SQLite: los da el host por `CareerSetup.recordRows`, que la pretemporada lee una vez para todos los jugadores (una lectura por tabla). El valor de mercado usa la misma (#2020), y el host la guarda hasta que acaba otra competición. También la necesita #1693.
- **Coste:** unos 6 KB por temporada en el fichero (estimado) y una consulta al año. Con 20 temporadas simuladas de 58 clubes, las cuentas de la plantilla tardan unos 0,25 s.

## 7. Troceado

En orden; cada uno cierra con sus tests. Hechos: del #2013 al #2020, y #2059. Los cinco primeros, sin nada nuevo en pantalla. #2020 añade dos motivos al tooltip del valor ([plan 30 §8.2](30-finanzas.md#valor-de-mercado)).

| # | Issue | Tests | Depende de |
| --- | --- | --- | --- |
| 1 | [#2013](https://github.com/nbfrodri/riftlegends/issues/2013) `feat(core): yearly share of the league's fans` (regla pura, plantilla a cero) | A1–A6, A8 | — |
| 2 | [#2014](https://github.com/nbfrodri/riftlegends/issues/2014) `feat(career): club income follows its fans` (hecho, patrocinio, reabrir) | D1–D3 | #2013 |
| 3 | [#2015](https://github.com/nbfrodri/riftlegends/issues/2015) `feat(career): objectives, ambition and offers follow the club's prestige` | P1–P5 | #2014 |
| 4 | [#2016](https://github.com/nbfrodri/riftlegends/issues/2016) `feat(core): today's popularity apart from the legacy` (cálculo y consulta) | J1–J5 | — |
| 5 | [#2017](https://github.com/nbfrodri/riftlegends/issues/2017) `feat(career): the squad's popularity moves the club's fans` (entrada compartida con #1693) | A7, D4 | #2014 y #2016 |
| 6 | [#2018](https://github.com/nbfrodri/riftlegends/issues/2018) `feat(desktop): fans and prestige in finances, club card, meeting and home` | U1, U2 | #2015 y #2017 |
| 7 | [#2019](https://github.com/nbfrodri/riftlegends/issues/2019) `feat(desktop): today's popularity and legend badge in the player card` | J4 en pantalla | #2016, #2002 |
| 8 | [#2020](https://github.com/nbfrodri/riftlegends/issues/2020) `feat(core): recent awards in the market value` (D6) | V6 y M2 del plan 30 en verde; el tope no se pasa (fast-check) | #2017 |
| 9 | [#2059](https://github.com/nbfrodri/riftlegends/issues/2059) `feat(core): winning the league never costs a club its fans` (D8) | A9 | #2017 |
| 10 | [#2021](https://github.com/nbfrodri/riftlegends/issues/2021) `test(calibration): fans and prestige over ten seasons` | B1–B4 | #2017, #1619 |

#2014, #2015, #2018 y #2019 actualizan la [guía](../guia/finanzas.md) en su PR.

**Pantallas (#2018 y #2019).** El núcleo da los datos ya calculados y la pantalla solo los pinta:

- `career.clubFans` da, para cualquier club: puesto, parte, clubes de su liga, motivos del año y quién está detrás de cada uno. Los lee de `finance.budgetSet` y de los resultados.
- **Motivo principal:** el que más cuenta en el sentido del cambio. Si el puesto y la afición van en sentidos opuestos, se movió más otro club: la pantalla solo dice el cambio de puesto.
- **«Reparto de la liga»** (tope, límites y ajuste) no tiene casilla: va en el tooltip del dinero, con los demás motivos, para que sumen el cambio.
- `career.playerHonours` añade `course`: la popularidad de cada año, lo que se olvidará y lo que falta para cada nivel.
- **Años anteriores a la carrera, estimados:** usan el nivel con el que empezó la carrera, como ya hace la afición del club. Se marcan con un trazo más fino y en el tooltip.
- **Años ya jugados en la carrera:** usan el nivel que el jugador tenía en cada temporada, que la carrera guarda desde las curvas de edad ([#1432](https://github.com/nbfrodri/riftlegends/issues/1432)).

**Qué cambia en otros planes al implementarlo:** plan 30 §3 (tamaño y patrocinio), plan 14 (los objetivos leen el puesto nuevo), plan 16 §5 y D12 (popularidad que baja) y plan 51 §3.6 (los objetivos, la ambición y el patrocinio ya no esperan al ranking mundial).

**Riesgos.** El rico se hace más rico: lo frenan el reparto fijo, el tope y la vuelta a la normalidad, y lo vigila B1. Caer de puesto y de ingresos a la vez es duro, pero también baja lo que pide la directiva.

## 8. Decisiones del usuario (24-12-2026)

Todas las recomendaciones, aprobadas por el usuario. D8 es del 25-12.

| # | Pregunta | Decisión |
| --- | --- | --- |
| D1 | ¿Prestigio y afición, uno o dos números? | **Uno:** la parte de la afición, y su puesto es el prestigio |
| D2 | ¿Qué ritmo? | **Medio** ([§3](#3-qué-ritmo)) |
| D3 | ¿El patrocinio deja de leer solo la última temporada? | **Sí:** sigue a la afición. Si no, un título lo sube dos veces y los ingresos de un club llegan a variar un +95 % o un −46 % en un año |
| D4 | ¿Cómo baja la popularidad? | **Cinco años de memoria y un 20 % de legado para siempre** ([§5](#5-popularidad-de-hoy-y-legado)). «Leyenda» no se pierde |
| D5 | ¿Fichar a una leyenda sube la afición en el acto? | **No:** se nota en la pretemporada siguiente. Si no, saldría a cuenta ficharla unos días |
| D6 | ¿Los premios suben el valor y el sueldo que pide? | **Sí, poco:** +10 % por un MVP y +5 % por el primer equipo ideal de las dos últimas temporadas, dentro del tope de +25 % que ya comparten los títulos. El sueldo sigue al valor. La carrera aún no aplica los títulos al valor: entran juntos |
| D7 | ¿Se enseña el porcentaje? | **Solo en el tooltip**, como estimación del juego. A la vista, el puesto y la flecha |
| D8 | ¿Puede bajar quien gana su liga? | **No:** el campeón mantiene o sube su parte esa pretemporada, y el resto de la liga reparte la diferencia ([§2](#2-la-regla), #2059) |
