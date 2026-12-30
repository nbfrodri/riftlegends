# Cuánto pesan tus decisiones (30-12-2026)

Estado: medido en `main` (`72c6f76dc`), sin cambiar código. El usuario aprobó las propuestas 1, 2, 3, 5, 6 y 7 el 30-12-2026.

## Conclusión

**Ganar es posible, pero las decisiones pesan de forma muy desigual y casi nunca se ve lo que hicieron.**

- **Se puede ganar.** En ocho temporadas simuladas el favorito gana el 45 % de los splits, el tercero el 14 % y el cuarto el 9 %. La LEC, la LCK y la LPL reales están más cerradas que el juego. No hace falta bajar la dificultad.
- **Fichar bien es lo que más pesa.** Uno de 11 niveles más da de 3 a 4 puntos por mapa contra el favorito. Con uno así al año, un club de mitad de tabla gana su primer split hacia la cuarta o quinta temporada (estimación).
- **Draftear bien pesa poco y draftear mal, mucho.** Elegir al azar cuesta 14 puntos por mapa. Pero el coach más fuerte del juego gana casi lo mismo que uno medio, y seguir «Pedir ayuda» no mejora nada. Hay margen: el mejor draft encontrado da 5 puntos más.
- **El plan de partida pesa si eres peor:** contra el favorito, jugar arriesgado da 5 puntos más que jugar seguro, tanto como un fichaje. La sugerencia del juego no lo tiene en cuenta.
- **El head coach no pesa nada hoy**, aunque Staff dice que sí.
- **Fichar a dos puede no servir de nada**, porque se pierde la química y no vuelve nunca. Nadie avisa.

## Cómo se ha medido

- **Mapa igualado:** dos equipos de la LCK, LPL, LEC o LCS con los mismos atributos. Lo normal es el 50 %.
- **Caso real:** Team Vitality, quinto por fuerza de la LEC, contra G2, el favorito. Gana el 32,5 % de los mapas y el 18,6 % de los Bo5.
- Entre 1.600 y 4.000 mapas por caso, y 700 series por Bo5, con las mismas semillas en los casos que se comparan. El «±» es un error estándar: una diferencia menor que el doble no se distingue de cero.
- «Puntos» son puntos de porcentaje de victorias. **(E)** marca lo estimado con un modelo y no jugado.

## Tabla

| Decisión | Peso medido | Dónde se ve después | Veredicto |
| --- | --- | --- | --- |
| **Draft al azar** frente al de un coach medio | −14,0 ±1,0 por mapa; −12,3 ±0,9 contra G2; −12,4 ±1,6 en un Bo5 | «Plan de partida»: la probabilidad antes y después | Pesa mucho |
| **Campeones que tus jugadores conocen**, sin pensar más | −4,6 ±0,9 | Igual | Pesa |
| **Coach fuerte** frente a uno medio | −0,7 ±1,0; +1,9 ±1,1 contra G2; −1,7 ±1,9 en un Bo5 | Igual | No se nota |
| **Coach flojo** frente a uno medio | −2,3 ±1,0 | Igual | Pesa poco |
| **Primer consejo de «Pedir ayuda»** en cada turno | −1,1 ±0,9 con un assistant medio; +0,5 ±0,9 con uno muy bueno | Motivos al elegir; después, nada | No mejora |
| **El mejor draft encontrado** (se prueban unas siete opciones en cada pick) | +5,3 ±1,1 en 42 drafts | Casi siempre, «El draft no cambia mucho» | Hay margen y nadie te lleva a él |
| **Roles:** mid y ADC cambiados | −6,0 ±0,8; −3,9 ±0,7 contra G2 | La probabilidad se recalcula, sin decir por qué | Pesa, falta el aviso |
| **Roles:** los cinco cambiados | −14,4 ±1,1; −11,4 ±1,0 contra G2 | Igual | Pesa mucho |
| **Lado:** azul frente a rojo | +2,1 ±1,8 (banda K5: 50–54 %) | «Una ventaja pequeña», en «Lado y orden» | Correcto |
| **Orden:** primer pick frente a último | −1,2 ±0,8 | Nada | No se nota |
| **Plan de partida, riesgo:** arriesgado frente a seguro | Contra G2, +5,1 ±1,0. Siendo tú G2, −5,0 ±1,0. Igualados, +2,1 ±1,0 | La probabilidad se recalcula al cambiarlo; nada dice «sois peores, arriesgad» | Pesa como un fichaje y no se explica |
| **Plan de partida sugerido** entero | +1,0 ±1,1 frente al contrario, igualados; +3,2 ±0,9 frente al equilibrado contra G2 | Las barras, sus motivos y «Plan» en el registro | Pesa si eres peor |
| **Fichar a un titular mejor** | Entre 0 y +4 ±1,0 por mapa contra G2 ([detalle](#fichar-qué-puedes-pagar)); con draft fuerte y plan sugerido, +7,9 ±2,2 en un Bo5 | El nivel, al fichar. Después, nada | Pesa y se queda sin contar |
| **Química** de las tres parejas clave | Sin ninguna, −4,1 ±0,5; todas a 80, +2,7 ±0,4 | Ficha del equipo, en Competición; la causa en el registro | Pesa; al fichar no avisa |
| **Head coach** | 0: la partida y el draft usan el coach del contenido, no el tuyo | Staff dice «vale desde la próxima serie» | No pesa y engaña |
| **Assistant** | Solo cambia los consejos; sin él, no hay | Panel de ayuda | Pesa poco |
| **Analistas** | 0 en la partida. El mejor estrecha el rango de victoria de 35 a 15 puntos y el del valor de mercado | Previa y fichas | Da información, y se ve |
| **Coaches de posición y psicólogo** | 0 hasta la Fase 7 | La guía lo dice | Pendiente |
| **Director deportivo** | No existe aún (#1621) | — | Pendiente |
| **Cambiar la alineación o la posición** | No se puede aún (#1704 a #1706) | — | Pendiente |
| **Idioma** | 0 en la partida; solo cuenta al negociar | Ficha, en el contrato | Pendiente (#1652) |

Al medir el orden, el rival elige lado, y al medir el lado, el rival elige orden, como en el juego. El Bo3 no se ha jugado: queda entre el mapa y el Bo5.

## Fichar: qué puedes pagar

Vitality empieza con 1,08 M$ para fichajes y 1,59 M$ libres para sueldos. Se han probado las ofertas de verdad en una carrera nueva.

| Fichaje | Coste y sueldo | Contra G2, por mapa |
| --- | --- | --- |
| Pyosik, jungla, +11 niveles | 0,67 M$ y 452.000 $ | +3,2 ±1,0 |
| Bie, support, +11 niveles | 0,67 M$ y 550.000 $ | +4,0 ±1,0 |
| HOYA, top, +5 niveles | 0,83 M$ y 746.000 $ | +0,2 ±1,0 |
| Razork, jungla, y SamD, ADC | 1,07 M$ y 683.000 $ | −0,2 ±1,0. Sin perder la química serían +4,2 ±1,0 |
| Pyosik y Bie | 1,34 M$: **no llega** el primer año | +4,0 ±1,0, lo mismo que Bie solo |

- **Uno de unos 10 niveles más cabe cada año** (0,55–0,95 M$). Dos, solo si son baratos. El presupuesto es anual.
- **El segundo fichaje puede no servir de nada.** La química se guarda por parejas (top y jungla, mid y jungla, ADC y support). Si fichas a uno, queda alguna pareja y no pierdes nada. Si cambias al jungla y a uno de los de bot, no queda ninguna: cuesta 4,4 ±0,4 puntos por mapa. Y hoy la química de una pareja nueva no crece nunca, en toda la carrera.
- **Muchos dicen que no:** de quince negociaciones que llegaron al jugador, seis acabaron en no.
- **Referencia:** subir 4 puntos los 25 atributos del jungla da +2,9 ±0,9 en un mapa igualado; 8 puntos, +4,7 ±1,0. En las demás posiciones, 8 puntos dan entre +2,6 y +4,3. Dos titulares con +8 dan +9,3 ±1,0 y, contra G2, +10,0 ±1,0 por mapa y +15,4 ±2,0 en un Bo5. Un fichaje real de 11 niveles más sube de media 4–6 puntos por atributo, no 8.

## Ganar

**En las carreras guardadas** (8 temporadas, 464 temporadas de club, de versiones algo anteriores de la simulación):

| Puesto inicial en su liga | Gana un split | Llega a la final | Gana al menos uno en el año | Gana Worlds |
| --- | ---: | ---: | ---: | ---: |
| 1.º | 45 % | 67 % | 77 % | 15 % |
| 2.º | 25 % | 50 % | 52 % | 2 % |
| 3.º | 14 % | 35 % | 29 % | 0 % |
| 4.º | 9 % | 22 % | 27 % | 0 % |
| 5.º y 6.º | 3 % | 10 % | 8 % | 0 % |
| 7.º o peor | 0,4 % | 2 % | 1 % | 0 % |

**Frente a las ligas reales:**

| | Juego | Real |
| --- | --- | --- |
| El campeón repite en el split siguiente (LEC, LCK y LPL) | 25 % de 63 | 52 % de 33, de 2022 a 2026 |
| Puesto del campeón en la fase regular: 1.º, 2.º, 3.º, 4.º o peor | 40, 32, 10 y 18 % de 88 | 4, 4, 4 y 1 de 13, solo en 2026 |

El juego reparte los títulos más que la realidad. G2 ha ganado 10 de los 14 splits de la LEC desde 2022.

**Un club de mitad de tabla (E).** Simulación del formato de la LEC con las fuerzas reales. Con los clubes tal como empiezan da a G2 el 46 % de los splits, a Movistar KOI el 14 % y a Vitality el 2 %. Supone que los rivales no mejoran, así que es algo optimista.

| Vitality | Gana un split el 1.er año | En 3 años | En 5 años | Lo normal |
| --- | ---: | ---: | ---: | --- |
| No hace nada | 6 % | 16 % | 25 % | Más de 8 años |
| Un buen fichaje al año | 11 % | 30–47 % | 63–83 % | 4.º o 5.º año |
| Un buen fichaje al año y siempre el mejor draft encontrado | 24 % | 59–76 % | 89–97 % | 2.º o 3.er año |

El número bajo cuenta la química que se pierde desde el segundo fichaje; el alto, no. Empezando más abajo cuesta más: con un buen fichaje al año y sin perder química, Fnatic tarda unos 4 años y Team Heretics, el último, tiene un 18 % en 8.

## Qué falta por enseñar

- **El resultado no dice por qué ganaste** desde #1140. Hay «Momento clave», diferencias por rol y gráfico de oro, pero no las causas ni tu draft (#1784).
- **«El draft no cambia mucho»** sale en unos seis de cada siete drafts entre equipos iguales, porque hace falta moverse 10 puntos. Uno bueno de 5 puntos se lee como si no importara.
- **Ningún sitio dice qué aportó un fichaje** ni el dinero que costó por victoria.
- **Los tooltips de Staff** hablan en presente de cosas que aún no pasan: «Elige la estrategia de partida» o «Cambia el plan entre partidas».

## Propuestas, de más a menos efecto

| # | Propuesta | Issue |
| --- | --- | --- |
| 1 | **Que draftear bien gane mapas.** Ajustar la valoración del coach y de «Pedir ayuda» a lo que gana en la simulación. Meta orientativa: coach fuerte frente a medio, de 3 a 5 puntos por mapa. Es `sim:` | [#2256](https://github.com/nbfrodri/riftlegends/issues/2256), antes de #1442: hoy ese issue cambiaría el nivel del coach, y el nivel casi no gana mapas |
| 2 | **Que la química crezca** jugando juntos, y que la oferta avise: «Pierde la química con tu mid» | [#1650](https://github.com/nbfrodri/riftlegends/issues/1650), adelantado a la Fase 6, y el aviso en [#2259](https://github.com/nbfrodri/riftlegends/issues/2259). #1652 sigue en la Fase 7: moral e idioma |
| 3 | **Contar por qué ganaste**, con una línea para tu draft: «Tu draft te dio ventaja» | [#1784](https://github.com/nbfrodri/riftlegends/issues/1784), adelantado a la Fase 6, y la línea del draft en [#2258](https://github.com/nbfrodri/riftlegends/issues/2258). «Por poco» (plan 60) lo completa |
| 4 | **Que el head coach pese**, y mientras tanto decir en Staff que aún no cambia las partidas | #1442 y #1443; el texto, [#2261](https://github.com/nbfrodri/riftlegends/issues/2261) |
| 5 | **Que el plan sugerido mire quién es favorito** y lo explique: «Sois peores: arriesgar os conviene». Y que ritmo y objetivos valgan 2–3 puntos bien elegidos | [#2257](https://github.com/nbfrodri/riftlegends/issues/2257), adelantado de #1307 |
| 6 | **Balance de cada fichaje** al cerrar el split: su nota frente a la del anterior y lo que costó | [#2260](https://github.com/nbfrodri/riftlegends/issues/2260) |
| 7 | **«El draft te favorece» desde 5 puntos**, si el error del cálculo lo permite | [#2258](https://github.com/nbfrodri/riftlegends/issues/2258). Cambia un criterio del plan 37 |
| 8 | **Avisar del campeón fuera de su posición** en Roles | #1782 y #1289 |
| 9 | **Entrenar para mejorar sin fichar** | Plan 20 (#1642 y #1643). Con esta escala, +4 en un titular son unos 3 puntos por mapa |
| 10 | **Saber qué te juegas y objetivos justos.** No cambian lo que ganas, pero sí lo que se siente | #2212 a #2214 y #2236 |

#2248 (ver al coach asignar roles) y #2246 (jornadas reales) mejoran lo que se ve, no el peso de nada.

**No propongo** dar ventaja al jugador ni debilitar a los favoritos: el juego ya es más abierto que la realidad.

## Límites

- El draft de un jugador humano no se ha medido; se aproxima con reglas.
- El mejor draft sale de 42 drafts y una búsqueda corta: el techo real puede ser mayor.
- Las temporadas de Vitality son un modelo, no carreras jugadas.
- Las ofertas a jugadores se han probado con una sola semilla.
