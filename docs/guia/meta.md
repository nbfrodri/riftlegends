# Meta y parches

Plan: [18, meta y parches](../plans/18-meta-y-parches.md) (aprobado, en el PR [#991](https://github.com/nbfrodri/riftlegends/pull/991)). Datos de los tiers: [plan 11](../plans/11-datos-reales.md).

**En resumen:** cada campeón tiene un tier por posición. Hoy es fijo y sale de lo que juegan los pros. Con el plan 18, en la carrera cada parche cambia la fuerza real y nadie la ve: cada equipo draftea con su **lectura**, que depende de su región y de su staff.

## Tiers (hoy)

En cada posición, los campeones se ordenan por su presencia en las partidas pro de 2026 (picks y vetos) y se reparten por cupos:

| Tier | S+ | S | A | B | C | D |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Parte de los campeones de la posición | 3 % | 8 % | 17 % | 27 % | 30 % | 15 % |

- Un campeón con menos de 8 partidas ponderadas en una posición no pasa de B.
- El tier se ve en cada casilla del pool del draft (el de la posición filtrada o el de su mejor posición) y en la ficha del campeón.
- En la partida, el tier pesa en la causa «el meta». Por dentro, cada campeón suma según su tier en la posición en que juega: S+ 6, S 4, A 2, B 0, C −2, D −4, y −6 fuera de sus posiciones. Jugar un campeón fuera de su rol cuesta más que un D.

**Ejemplo:** un pick S+ frente a un B en la misma línea es una ventaja clara de meta, pero un jugador que domina el B (maestría) o un buen matchup pueden compensarla.

## Parches en la carrera (en camino, plan 18)

| Capa | Qué es | Quién la ve |
| --- | --- | --- |
| Fuerza real | La fuerza de cada campeón en cada posición en este parche. La partida usa siempre esta | Nadie durante el parche |
| Estilo regional | Lo que cada región sobrevalora o infravalora, medido con los picks y vetos reales de su liga | Se deduce de lo que se juega (pestaña «Estilo» de cada liga) |
| Lectura del equipo | Su tier list: fuerza real + sesgo de su región + error de su staff | Cada equipo, la suya; tú, la de tu staff |

### Parches

- Llegan **entre splits y antes de cada internacional** (unos 5 al año). El día del parche es una parada de «Continuar».
- Cada parche cambia de 8 a 14 campeones: un 70 % por dominar (nerf) o estar olvidados (mejora) y un 30 % por ajustes al azar. Cada cambio es de medio tier a tier y medio, en una posición. Los cupos de tier no cambian.
- **Dominar** es aparecer (elegido o vetado) en el 40 % de las partidas o ganar bastante más de la mitad con muestra suficiente. Estar **olvidado**, aparecer en menos del 1 %. Cuentan las partidas de todas las ligas.
- Las notas dicen la dirección de cada cambio (mejora o nerf), la posición y el motivo; nunca cuánto cambia la fuerza.
- Cada carrera tiene su semilla: dos carreras acaban con metas distintas.

### Estilo de cada región

Las ligas se parecen en el ritmo (de 0,79 a 0,91 bajas por minuto y de 32 a 34 min por partida en 2026) y se diferencian en **qué campeones** juegan:

| Liga | Más presentes que la media | Menos presentes |
| --- | --- | --- |
| LCK | Bard, Karma, Lucian | Akali, Kai'Sa, Naafiri |
| LPL | Poppy, Naafiri, Orianna | Anivia, Bard, Pantheon |
| LEC | Nautilus, Azir, Anivia | Lee Sin, Naafiri, Lucian |
| LCS | Ziggs, Cassiopeia, Nocturne | Sivir, Ashe, Orianna |
| LCP | Lee Sin, Nocturne, Malphite | Karma, Vi, Orianna |
| CBLOL | Aatrox, Syndra, Zoe | Poppy, Azir, Rumble |

- El sesgo de una región mueve la lectura **hasta 1 tier**. Cambia una vez por temporada, al cerrarla: un poco hacia el estilo de la región que ganó Worlds, más algo de azar.
- En un internacional, dos equipos de regiones distintas valoran distinto el mismo campeón. Si el rival sobrevalora un campeón débil, lo elegirá más y perderá más con él.

### La lectura de tu staff

| Qué | Cómo |
| --- | --- |
| Error | De ±1 tier con el peor análisis a ±0,25 con el mejor. El error con un campeón dura hasta que un parche lo cambia: si tu staff lo lee mal, lo seguirá leyendo mal. El staff no corrige el sesgo de tu región: es el estilo de tu equipo |
| Retraso tras un parche | Las notas dan una primera lectura; cada partida oficial (y cada scrim, con el plan 20) la acerca a la real, más rápido con mejor análisis |
| Confianza | La pantalla **Meta** la dice en palabras: baja, media o alta |
| Revelación | Al cerrar un parche, las notas del siguiente dicen los 5 campeones que tu staff más sobrevaloró o infravaloró |

La calidad de análisis es la media de Lectura del meta y Análisis de tu mejor analista o de tu head coach, el que sea mejor. Sin ninguno de los dos, 50.

**Ejemplo:** con análisis 50, el error llega a ±0,6 tiers. Tras un parche empiezas con un 30 % leído por las notas y llegas al 80 % con cinco partidas oficiales; con análisis 100 ya lo has leído entero.

### Qué ves en pantalla (en camino)

| Dónde | Qué |
| --- | --- |
| Meta (sección de la carrera) | Tier list de tu staff por posición, su confianza, lo que cambió y las notas del parche |
| Draft de la carrera | El tier del pool y de la ficha es el de tu staff; en el draft rápido y el Torneo, el del contenido |
| Competición, página de liga | Pestaña «Estilo»: lo que esa liga juega más y menos y sus identidades preferidas |
| Lectura de la IA | El tier del rival es «según su staff» |
