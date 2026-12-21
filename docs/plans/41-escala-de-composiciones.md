# Plan 41: escala de los cruces de composición

- **Estado:** hecho (10-12-2026, PR #1314); aprobado por el usuario (09-12-2026): el plan y todas las recomendaciones de [§7](#7-decisiones), con *k* = 8. Sale de [#1228](https://github.com/nbfrodri/riftlegends/issues/1228).
- **Fase:** 3.5 (simulación). Sube `SIM_VERSION`, así que entra en la cadena en serie.
- **Depende de:** [plan 08](08-simulacion-de-partida.md#cruces-de-identidades) (tabla de cruces, coherencia y tope global; #351 en `main`) y K9 sin las filas nulas (#907, `NULL_UNTIL_1228`).

## 1. Objetivo y alcance

Hoy un cruce de identidades sube la victoria del favorecido entre 0 y 0,5 pp: con la escala de `edge`, 4,5 puntos mueven una disputa unos 0,4 pp. Con #907, las 11 filas de K9 quedan apartadas (`NULL_UNTIL_1228`). Este plan mide en el pro cuánto gana cada tipo de composición contra otro y propone una escala que lo reproduzca.

**Conclusión de la medida (§3):** con el detector de la simulación, el pro **no separa ninguna fila de cero**. Lo que sí da es un **techo**: el lado que favorece la tabla gana como mucho +2,9 pp más de lo esperado, front-to-back contra engage como mucho +2,7 pp y pick contra un equipo ciego como mucho +5,3 pp. La escala que se propone queda por debajo de esos techos.

| Entra | Queda fuera |
| --- | --- |
| Medida pro por fila, reproducible desde los ficheros de liga del repo | Cambiar el detector de identidades (ver D7) |
| Un multiplicador del cruce y los puntos de front-to-back contra engage | Coherencia, perfil de daño y control: siguen como en #350 y #351 |
| Bandas de K9 por fila y una banda agregada nueva con los drafts pro (K59) | La IA de draft: usa el mismo detector y los mismos puntos relativos |
| Guía del jugador y plan 08 con las cifras nuevas | Datos de temporadas anteriores (D6) |

## Cómo se le explica al jugador

Cada composición tiene un plan de juego y unos planes ganan a otros: engage contra poke, poke contra front-to-back, dive contra poke… Desde este cambio, ese cruce se nota en el resultado: a igualdad de jugadores, la composición favorecida gana unas 2 o 3 partidas más de cada 100 (la cifra exacta de cada cruce está en la guía). Es lo que se ve en el pro: el estilo de la composición importa, pero mucho menos que los jugadores. El draft muestra lo mismo que ahora: las identidades de cada equipo y si el cruce te favorece. En el registro, la causa «por el cruce de estilos de juego» pesa más.

| Dónde | Qué ve |
| --- | --- |
| Draft | Igual que hoy: identidades y sentido del cruce |
| Registro de la partida | La misma causa `identity`, con más peso |
| [Guía, Composiciones](../guia/composiciones.md) | En «Quién gana a quién», cuántas partidas de cada 100 suma cada cruce; en «Cuánto pesa», el multiplicador |

## 2. Lista de tests

### Escala (`packages/core/match/composition`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | El multiplicador solo cambia la causa `identity`; `coherence`, `damage` y `lockdown` dan lo mismo que antes | Cruce a cero, coherencia sola, perfil de daño en su tope |
| E2 | El tope global de 8 y el del cruce de 4,5 se aplican en puntos base, antes de multiplicar (D2) | Suma justo en 8 y por encima, restos repartidos por clave, signo que no cambia |
| E3 | Invertir los lados invierte todas las causas | Cruces en los dos sentidos (tempo y escalado) |
| E4 | Front-to-back contra engage da 1,5 puntos base (D3) | Con secundaria (75 % y 25 %) y con las dos identidades secundarias |
| E5 | Redondeo mitad hacia par al multiplicar | Pesos 7.500 × 2.500 con puntos impares |

### Medida pro (`packages/core/match/calibration`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | La tabla de §3 sale de los ficheros de liga del repo con el mismo detector de la partida, sin red | Un campeón sin contenido o un rol vacío dejan fuera la partida y se cuentan |
| P2 | Con el mismo contenido, la tabla da los mismos números (golden de la tabla) | Un cambio de contenido regenera el golden, como el de la temporada (#656) |

### Calibración (Monte Carlo)

| # | Banda | Límites |
| --- | --- | --- |
| K9 | Cada fila de la tabla, con su plantilla, sube la victoria del favorecido dentro de su banda (§4.3), con 2.000 pares por fila | Mínimo de diseño y techo del pro donde lo hay |
| K59 | Los 2.032 drafts pro con cruce, jugados con jugadores iguales: el lado que favorece la tabla gana con el cruce entre 0 y +2,9 pp más que sin él | Techo del pro (§3.3); las semillas fijas, como en K9 |
| R1 | K16, K19 y K21 mantienen su veredicto en los tres bloques de semillas (0, 4.000 y 8.000) | Sin ensanchar límites ni muestras; si alguno cambia, §4.4 |
| R2 | El resto de bandas, con el mismo veredicto que en `main`, y goldens regenerados con la versión nueva | Mismos bytes en Linux y Windows |

## 3. Lo medido en el pro

### 3.1 Datos y método

- **Partidas:** las 2.378 de 2026 de las seis ligas (`packages/core/content/real/<liga>.json`, Leaguepedia), con los cinco picks, el rol de cada uno y el ganador. Son las únicas partidas con draft que hay en el repo: el historial guarda solo presencias.
- **Clasificación:** el mismo detector que la partida (`detectIdentities` y `crossingSide`) sobre el contenido real de campeones (`champions.json`: arquetipos, rasgos de kit, CC y curva), con el rol de Leaguepedia. Pesos como en la partida: una principal sola cuenta el 100 %; con secundaria, 75 % y 25 %.
- **Partidas de una fila:** las que tienen esa fila activa para un solo lado, con cualquier peso. Si los dos lados la tienen, el cruce se anula y la partida no cuenta. «Principal contra principal» son las que tienen peso de 56 % o más (las dos identidades son principales), que es lo que mide K9 con sus plantillas.
- **Exceso sobre lo esperado:** victorias reales menos las esperadas por la fuerza de los dos equipos (su % de victorias de la temporada sin esa partida, con 5 victorias y 5 derrotas de prior) y la ventaja del lado azul (55,2 %). Así un equipo bueno que juega mucho una composición no la hace parecer buena.
- **Intervalos al 95 %:** Wilson para el % de victorias; normal para el exceso. Con unas 20 comparaciones, una puede salir «significativa» por azar.

### 3.2 Qué composiciones salen en el pro

| Identidad principal | Equipos | % |
| --- | ---: | ---: |
| Engage / wombo (`collapse`) | 2.192 | 46,1 |
| Front-to-back (`backline`) | 1.151 | 24,2 |
| Pick (`ambush`) | 1.128 | 23,7 |
| Dive | 153 | 3,2 |
| Tempo temprano | 62 | 1,3 |
| Split 1-3-1 | 37 | 0,8 |
| Poke / asedio | 24 | 0,5 |
| Escalado tardío | 8 | 0,2 |
| Ninguna | 1 | 0,0 |

- El 84 % de los equipos es **ciego** para el detector (ningún campeón con `vision`; solo 11 lo tienen), así que pick contra un equipo ciego se activa en el 65 % de las partidas.
- `aoe` lo tienen 132 de 173 campeones, así que engage sale casi siempre.
- Poke, split, tempo y escalado son menos del 3 % de las composiciones: sus filas casi no se dan en el pro.

**Medido otra vez con los rasgos de #1251 (21-12, mismas 2.378 partidas).** `aoe` pide la definitiva y otra habilidad con daño en área, y `vision` sale del texto de las habilidades. La tabla de arriba y §3.3 son la medida de la que salieron las bandas; la actual está en el golden `pro-crossings`.

| Equipos pro, % | Antes | Con #1251 |
| --- | ---: | ---: |
| Ciegos | 84,1 | 28,0 |
| Engage | 46,1 | 26,5 |
| Front-to-back | 24,2 | 30,5 |
| Pick | 23,7 | 33,4 |
| Dive | 3,2 | 5,6 |
| Tempo / split / escalado / poke | 1,3 / 0,8 / 0,2 / 0,5 | 1,7 / 0,9 / 0,7 / 0,6 |

El pro sigue sin separar ninguna fila: el lado que favorece la tabla gana −0,9 pp [−3,1; +1,3] sobre lo esperado (antes +0,9). Las bandas de K9 y K59 no cambian.

### 3.3 Cuánto gana cada cruce

Puntos: los de la tabla del plan 08. «Exceso»: sobre lo esperado por la fuerza de los equipos.

| Fila (favorecido contra rival) | Puntos | Partidas | % victorias [IC 95 %] | Exceso pp [IC 95 %] | Principal contra principal: partidas y exceso pp | ¿Separa? |
| --- | ---: | ---: | --- | --- | --- | --- |
| Engage contra poke | 4,5 | 66 | 40,9 [29,9–53,0] | −8,1 [−19,6; +3,4] | 10: −19,4 [−49,2; +10,4] | No |
| Poke contra front-to-back | 3 | 37 | 64,9 [48,8–78,2] | +16,9 [+1,4; +32,5] | 3 | No (*) |
| Front-to-back contra engage | 3 | 1.250 | 49,5 [46,8–52,3] | 0,0 [−2,6; +2,6] | 501: −1,5 [−5,6; +2,7] | **Techo: +2,7** |
| Front-to-back contra dive, un protector | 2 | 33 | 63,6 [46,6–77,8] | +14,7 [−1,3; +30,6] | — | No |
| Front-to-back contra dive, dos protectores | 4 | 338 | 50,0 [44,7–55,3] | +1,4 [−3,6; +6,4] | 37 (los dos casos): +3,6 [−11,4; +18,5] | Techo: +6,4 |
| Dive contra poke | 3 | 13 | 15,4 [4,3–42,2] | −32,2 [−57,8; −6,7] | 2 | No (*) |
| Split contra engage, front-to-back o poke | 3 | 83 | 49,4 [38,9–59,9] | −0,4 [−10,7; +9,8] | 27: +11,0 [−6,9; +28,9] | No |
| Pick contra split | 3 | 52 | 48,1 [35,1–61,3] | −1,0 [−14,0; +12,0] | 8 | No |
| Pick contra un equipo ciego | 2 | 1.154 | 54,2 [51,3–57,0] | +2,6 [−0,2; +5,3] | 562: +1,3 [−2,6; +5,2] | **Techo: +5,3** |
| Tempo contra escalado (las dos filas) | 4 y 4 | 11 | 63,6 [35,4–84,8] (tempo) | +13,5 [−14,2; +41,1] | 0 | No |

(*) Con 37 y 13 partidas, y en sentidos opuestos a lo esperado por la tabla, se tratan como ruido de comparaciones múltiples.

**Corrección del 09-12 (#1228):** la primera versión contaba dos veces las partidas en las que los dos lados tienen la fila (387 en pick contra ciego y 187 en front-to-back contra engage), una por cada lado. Sin ellas, los techos de esas dos filas pasan de +1,7 a +2,7 y de +3,6 a +5,3. La medida reproducible (P1, P2) cuenta así. Las bandas aprobadas no cambian: K9 sigue en 1,7 y K59 en 2,9, más estrictas que el pro corregido.

**Todas las filas juntas.** En las 2.032 partidas con algún cruce (sin tempo ni escalado, que se anulan entre fases), el lado que favorece la tabla gana el **50,8 % [48,6–53,0]**, con un exceso de **+0,9 pp [−1,2; +2,9]**. Sin contar las filas que tienen los dos lados, el lado favorecido gana +1,1 pp [−1,0; +3,1]; K59 se queda con el techo aprobado de 2,9. Sin efecto de dosis: con 0–1, 1–2 y más de 2 puntos netos, +2,5, −0,7 y +0,6 pp. Una regresión logística con la fuerza de los equipos da **+0,23 pp por punto [−1,5; +2,0]**.

**Parejas sin fila.** Engage contra pick (547 partidas): −2,1 pp [−6,1; +1,8] para engage; front-to-back contra pick (258): +2,7 [−3,1; +8,5]. Neutras, como dice la tabla.

### 3.4 Qué no puede decir el pro

- **Muestra.** Para un intervalo de ±3 pp hacen falta unas 1.070 partidas por pareja. Solo front-to-back contra engage y pick contra ciego se acercan. Con 2024 y 2025 (D6) habría unas tres veces más partidas: los intervalos bajan un 40 % y las filas raras siguen sin muestra.
- **Equilibrio del draft.** Los equipos pro eligen su composición viendo la del rival. Un cruce malo solo se juega si algo lo compensa, así que el pro subestima el efecto de cruzar a ciegas. Por eso el techo del pro es un límite y el punto medio no es un objetivo.
- **Detector.** Con engage en casi todos los equipos y el 84 % de ciegos (§3.2), las identidades del pro se mezclan y el efecto medido se diluye. Mejorar el detector es otro trabajo (D7).

## 4. Propuesta

### 4.1 Cuánto responde la simulación

Experimento con las plantillas y semillas de K9: solo los puntos de la fila se multiplican por *k*, sin topes. Ganancia del favorecido en pp; con *k* = 4, 6 y 8, 2.000 pares por fila (± es el error típico); con 16 y 32, 600 pares.

| Fila | Puntos | *k* = 1 | 4 | 6 | 8 | 16 | 32 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Engage contra poke | 4,5 | −0,2 | 1,75 ± 0,36 | 2,15 ± 0,41 | 2,95 ± 0,49 | 9,5 | 19,0 |
| Poke contra front-to-back | 3 | 0,3 | 1,15 ± 0,28 | 1,80 ± 0,35 | 2,15 ± 0,38 | 5,7 | 9,2 |
| Front-to-back contra engage | 3 | 0,5 | 1,10 ± 0,31 | 1,70 ± 0,35 | 2,55 ± 0,43 | 6,8 | 12,8 |
| Front-to-back contra dive, un protector | 2 | 0,2 | 0,65 ± 0,21 | 0,75 ± 0,24 | 0,90 ± 0,26 | 3,7 | 6,5 |
| Front-to-back contra dive, dos protectores | 4 | 0,5 | 0,90 ± 0,26 | 1,80 ± 0,34 | 2,55 ± 0,40 | 6,5 | 13,5 |
| Dive contra poke | 3 | 0,2 | 0,80 ± 0,21 | 1,35 ± 0,30 | 1,70 ± 0,34 | 4,8 | 10,0 |
| Split contra engage | 3 | 0,5 | 1,05 ± 0,23 | 1,70 ± 0,32 | 2,20 ± 0,35 | 4,2 | 6,8 |
| Pick contra split | 3 | 0,3 | 0,95 ± 0,22 | 1,50 ± 0,28 | 1,75 ± 0,31 | 4,8 | 10,8 |
| Pick contra un equipo ciego | 2 | 0,0 | 0,00 ± 0,07 | 0,10 ± 0,10 | 0,20 ± 0,12 | 0,7 | 1,0 |
| Tempo contra escalado, temprana | 4 | 0,0 | 0,00 ± 0,10 | −0,10 ± 0,12 | −0,05 ± 0,13 | 0,7 | 1,8 |
| Escalado contra tempo, tardía | 4 | 0,2 | 0,35 ± 0,18 | 0,65 ± 0,22 | 0,75 ± 0,25 | 1,8 | 2,3 |

- **Las filas de pelea y asedio responden casi en línea recta:** unos 0,1 pp de victoria por punto escalado (4,5 puntos × 8 = 36 puntos, unos 3 pp).
- **Las de objetivo o fase temprana casi no responden:** pick contra ciego (solo objetivo, desde la fase media) y tempo contra escalado (fase temprana) se quedan por debajo de 2 pp incluso con *k* = 32. Una disputa de objetivo o de los primeros 14 minutos decide poco la partida. Para que se notaran (1,5 a 3 pp), cada disputa de su fila tendría que darse 57–70 % a favor (D4).
- **Pocas partidas cambian de ganador:** con *k* = 8, entre el 0,3 y el 4,8 % de los pares, y casi todas a favor del favorecido. Por eso 2.000 pares bastan para un error típico de 0,5 pp; con los 600 de hoy es de 0,9 pp.

### 4.2 Escala propuesta

| Pieza | Propuesta | Por qué |
| --- | --- | --- |
| Multiplicador `CROSSING_SCALE` | **8**, sobre la causa `identity` ya acotada, en `compositionTable` | Las filas de pelea y asedio pasan a 1,7–3 pp con su plantilla. Dentro de todos los techos del pro (§3.3) |
| Topes | El del cruce (4,5) y el global (8) siguen en puntos base, antes de multiplicar (D2) | Coherencia, perfil de daño y control no cambian; el tope sigue repartiendo igual que hoy |
| Front-to-back contra engage | **3 → 1,5** puntos base | Con 3 daría 2,55 ± 0,43 pp, al borde del techo del pro de +2,7 (501 partidas principal contra principal). Con 1,5, unos 1,1 pp (D3) |
| Resto de filas | Sin cambios: los puntos de la tabla del plan 08 pasan a ser pesos relativos | El pro no las separa; la tabla conserva el «quién gana a quién» que ya explica la guía |
| Pick contra ciego, tempo contra escalado | Sin refuerzo propio (D4) | El pro no da muestra para tempo y escalado (11 partidas); pick contra ciego se da en el 65 % del pro porque casi nadie tiene `vision` |

**Cómo encaja con el pro.** Con *k* = 8, un punto base de pelea vale unos 0,66 pp de victoria con la plantilla: dentro de los +0,23 pp por punto [−1,5; +2,0] del pro, aunque tres veces su punto medio. Se elige así porque el pro subestima el efecto (§3.4) y porque con menos el cruce no se distingue del ruido de K9. En los drafts pro, el efecto medio es menor, porque los pesos de 75 y 25 % y las filas que casi no responden diluyen el cruce; lo comprueba K59.

**Dónde vive.** Una constante en [`table.ts`](../../packages/core/match/composition/table.ts), aplicada tras `capComposition` y antes de quitar las causas a cero, con redondeo mitad hacia par. La IA de draft no cambia: compara cruces entre sí y la escala es la misma para todos.

### 4.3 Bandas de K9

Hoy K9 pide 0–10 pp con 600 pares. Se pasa a **2.000 pares por fila** (1.000 por lado favorecido) y a tres casos:

| Fila | Medido con *k* = 8 | Banda | Origen |
| --- | ---: | --- | --- |
| Engage contra poke | 2,95 | 0,5–10 pp | Diseño (el pro no separa) |
| Poke contra front-to-back | 2,15 | 0,5–10 pp | Diseño |
| Front-to-back contra engage (1,5 puntos) | ≈ 1,1 (*k* = 4 con 3 puntos) | 0–1,7 pp | **Techo del pro** aprobado (tras la corrección de §3.3 el pro admite 2,7; no se ensancha sin el usuario); el suelo, que no se invierta |
| Front-to-back contra dive, un protector | 0,90 | 0–10 pp | Diseño |
| Front-to-back contra dive, dos protectores | 2,55 | 0,5–6,4 pp | **Techo del pro** (338 partidas) |
| Dive contra poke | 1,70 | 0,5–10 pp | Diseño |
| Split contra engage | 2,20 | 0,5–10 pp | Diseño |
| Pick contra split | 1,75 | 0,5–10 pp | Diseño |
| Escalado contra tempo, tardía | 0,75 | 0–10 pp | Diseño |
| Pick contra un equipo ciego | 0,20 | Fuera de K9 | Por debajo de lo que K9 distingue (1,7 errores típicos); lo cubre K59 |
| Tempo contra escalado, temprana | −0,05 | Fuera de K9 | Sin efecto medible; lo cubre K15 cuando exista |

- **Suelo de 0,5 pp** en las filas que miden 1,5 pp o más: queda a 3 errores típicos o más del valor medido. **Suelo de 0** en las que miden menos: que la fila no se invierta.
- **Ninguna fila tiene un suelo sacado del pro:** el límite inferior del pro es negativo en todas (§3.3). El cierre de #1228 («una banda de efecto mínimo por fila sacada del pro») no se puede cumplir tal cual; se propone este en su lugar (D1).
- **K59, banda agregada del pro.** Los 2.032 drafts pro con algún cruce, con sus campeones y roles, jugados con el contenido real y jugadores iguales (como el pool `real-champions`), cada uno con dos semillas, con los cruces y con la causa `identity` a cero. El lado que favorece la tabla gana con el cruce entre **0 y +2,9 pp** más. Es la única banda que compara la simulación con el pro con la misma clasificación y en la mezcla real de composiciones.

### 4.4 Tope global, coherencia y K16, K19 y K21

| Pieza | Qué pasa |
| --- | --- |
| **Tope del cruce (4,5) y global (8)** | No cambian: se aplican en puntos base y el multiplicador va después. Un equipo con el tope global lleno reparte igual que hoy, y el cruce de su parte se multiplica |
| **Coherencia** | Igual: 2,5 puntos, solo frente a un rival sin identidad completa. En el pro solo 1 de 4.756 equipos no tiene identidad, así que no se puede medir ni importa en la práctica |
| **Perfil de daño y control** | Iguales (#350) |
| **K16, K19 y K21** | Ver la prueba de abajo. Regla: mismo veredicto en los tres bloques de semillas, sin ensanchar. Si uno cambia, se baja *k* de 1 en 1 hasta que no cambie; si hace falta bajar de 6, vuelve al usuario |
| **K10 y K15** | K10 existe desde #355 y mide tempo contra escalado en objetivos tempranos. K15 sigue como `test.todo` (#354) |

**Prueba en el bloque 0** (4.000 partidas por pool, `SIM_VERSION` 39, con *k* = 8 y front-to-back contra engage a 1,5; scripts temporales, sin commit):

| Banda (límite) | Empaquetado | Campeones reales | Real |
| --- | --- | --- | --- |
| K16 P90 de la ventaja del ganador (≤ 20.000) | 19.579 → 19.520 | 19.668 → 19.668 | 20.122 → 20.122 (fallo esperado, igual que en `main`) |
| K16 P10 (≥ 2.000) | 2.966 → 2.988 | 2.636 → 2.632 | 2.677 → 2.634 |
| K19 inhibidor con más vivos (≤ 77,7 %) | 76,5 → 76,5 | 76,8 → 76,7 | 77,0 → 76,8 |
| K19 con menos vivos (≤ 10 %), peor de los tres | 6,7 → 6,8 | 6,7 → 6,7 | 6,5 → 6,5 |
| K21 cierre tras ace, distancia al pro (≤ 12 pp) | 10,2 → 10,1 | 9,4 → 9,2 | 9,2 → 8,8 |
| K21 perdedor con 3+ muertos, distancia al pro (≤ 10 pp) | 3,7 → 3,7 | 4,6 → 4,6 | 2,4 → 2,3 |

Ningún veredicto cambia y los valores apenas se mueven: los pools enfrentan alineaciones al azar, y el cruce solo pesa cuando las dos identidades chocan. Los bloques 4.000 y 8.000 se miden en el issue (R1).

## 5. Troceado en issues

El issue 1 es el paso de la cadena en serie después de #908, porque sube `SIM_VERSION`. El 2 va fuera de la ruta crítica de la cadena.

| # | Issue | Área | Test que lo cierra | Depende de |
| --- | --- | --- | --- | --- |
| 1 | [#1228](https://github.com/nbfrodri/riftlegends/issues/1228) sim: scale composition crossings | `area:match` | E1–E5, P1–P2, K9 con las bandas de §4.3, K59, R1 y R2 | #907 en `main` |
| 2 | [#1251](https://github.com/nbfrodri/riftlegends/issues/1251) data: vision and area damage traits that separate compositions | `area:data-pipeline` | Reparto de identidades del pro más repartido y menos del 84 % de ciegos; se repite §3 | — |

La [guía de composiciones](../guia/composiciones.md) y el [registro de decisiones](../decisions/simulacion.md) ya se actualizan en el PR de este plan. El issue 1 actualiza el plan 08 (tabla de cruces y K9) y corrige la guía si las cifras medidas cambian.

## 6. Riesgos

- **El pro no confirma el efecto, solo lo acota.** La escala es una elección de diseño dentro de los techos del pro, no una medida. Ceñirse al punto medio del pro sería *k* = 2, y las filas no se distinguirían del ruido (D1, D8).
- **Front-to-back contra engage roza su techo.** Con 1,5 puntos mide unos 1,1 pp y la banda acaba en 1,7. Si un cambio futuro la saca, se baja la fila, no se sube el techo.
- **Las filas casi nulas siguen casi nulas.** Pick contra ciego y tempo contra escalado no se notan con ninguna escala razonable. El jugador las ve en la guía; el desglose las sigue mostrando como causa pequeña.
- **K16 P90 está al límite** desde #1192 (fallo esperado del pool real). Más peso del cruce cambia qué partida cae en el P90; §4.4 fija qué hacer si cambia un veredicto.
- **Muestra pro de 2026.** Un snapshot nuevo cambia los números de §3; el golden de P2 lo hace visible y las bandas solo se tocan con decisión del usuario.

## 7. Decisiones

Todas aprobadas por el usuario el 09-12-2026, como se recomendaban (columna «Decisión»).

| # | Pregunta | Opciones | Decisión |
| --- | --- | --- | --- |
| D1 | Qué cierra #1228, si el pro no da un suelo por fila | a) Bandas de §4.3 (suelo de diseño, techo del pro donde lo hay) más K59. b) Esperar a más datos (D6) antes de cambiar la escala. c) Dejar la escala y quitar las filas de K9 | **a**: es lo único que el pro permite comprobar hoy |
| D2 | Dónde se aplica la escala | a) Multiplicador del cruce tras el tope, con los topes en puntos base. b) Multiplicar los puntos de cada fila y subir los topes de 4,5 y 8 en la misma proporción. c) Multiplicar los cuatro factores de composición | **a**: una constante, y coherencia, perfil de daño y control (#350) no cambian. b obliga a decidir topes nuevos; c cambia factores que el pro no mide |
| D3 | Front-to-back contra engage, con el pro en contra de su tamaño | a) Bajar a 1,5 puntos. b) Dejar 3 (2,55 ± 0,43 pp, al borde del techo, que tras la corrección de §3.3 es 2,7 y no 1,7). c) Quitar la fila (el triángulo engage–poke–front-to-back se rompe) | **a**: mantiene el triángulo de la guía dentro del pro con margen |
| D4 | Pick contra ciego y tempo contra escalado, que no responden | a) Dejarlas con la escala común y fuera de K9. b) Subir sus puntos hasta 1,5–3 pp (disputas de 57–70 %). c) Que pick contra ciego cuente también en pelea | **a**. b haría del pick la composición por defecto, porque el 84 % del pro es ciego; c cambia la tabla del plan 08 sin datos que lo pidan |
| D5 | Banda agregada K59 con los drafts pro | Sí o no | **Sí**: es la comparación directa con el pro |
| D6 | Más datos pro | a) Solo 2026, ya en el repo. b) Añadir al pipeline las partidas de 2024 y 2025 con picks y ganador, solo para esta medida | **a** por ahora: b baja los intervalos un 40 % y sigue sin muestra para las filas raras |
| D7 | Detector: engage en casi todos los equipos (`aoe` en 132 de 173 campeones) y 84 % de ciegos (`vision` en 11) | a) Issue aparte para revisar esos rasgos. b) Nada | **a**, fuera de este plan: con identidades más repartidas el pro podría separar más filas |
| D8 | Valor de *k* | 6, 8 o 12 | **8**: filas de pelea y asedio de 1,7 a 3 pp, medibles con 2.000 pares y dentro de los techos. 6 deja tres filas cerca del ruido; 12 da cerca de 1 pp por punto, a medio camino del techo del pro (+2 por punto) y lejos de su punto medio (+0,23) |
