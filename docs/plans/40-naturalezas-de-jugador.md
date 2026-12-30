# Plan 40: naturalezas de jugador

- **Estado:** aprobado por el usuario (09-12-2026): el plan y todas sus decisiones ([§10](#10-decisiones)). En curso. Hecho: contratos, contenido y catálogos (#1231) y naturalezas reales (#1232).
- **Fase:** 6 desde el triaje de la Fase 3.5 que aprobó el usuario el 11-12; #1231 y #1232, con PR abierto, se terminan en la 3.5. Ningún issue de este plan entra en la cadena de la 3.5.
- **Depende de:** [plan 08](08-simulacion-de-partida.md) (atribución, oro por jugador, daño y nota), [plan 34](34-atributos-nuevos.md) (25 atributos), [plan 11](11-datos-reales.md) (datos reales), [plan 13](13-persistencia.md) (migraciones) y la IA de draft del [plan 07](../archive/plans/07-ia-de-draft.md).

## 1. Objetivo y alcance

Cada jugador tiene una **naturaleza**: un rasgo innato y estable que dice **cómo** juega, no **cuánto** sabe. Los 25 atributos dicen lo bien que hace cada cosa; la naturaleza decide a qué dedica la partida: pedir recursos o cederlos, arriesgar o no, buscar jugadas o farmear, y lo ancho de su pool. Cada naturaleza tiene un efecto visible y una contrapartida, así que ninguna es mejor que otra.

| Entra | Queda fuera |
| --- | --- |
| Catálogo de 10 naturalezas, roles en los que existen y reglas para asignarlas | Química por pares de naturalezas (los datos no la justifican, §5) |
| Naturalezas de los jugadores reales desde Leaguepedia; estimadas para quien tiene pocas partidas | Cambiar de naturaleza durante la carrera: es fija (§6) |
| Efectos en la partida, con causas en el desglose y bandas K48–K58 | Palancas nuevas del usuario en la partida (Fase 7) |
| Peso en la IA de draft | Regens y leyendas: solo la regla; se generan en los planes 16 y de la Fase 6 |
| Insignia en perfil y ficha rápida, filtro en Mercado y Base de datos | Scouting de la naturaleza de un rival (plan 19): se ve siempre (D11) |
| Migración de las carreras guardadas | |

## Cómo se le explica al jugador

Cada jugador tiene una naturaleza que dice cómo juega: si pide los recursos del equipo (Estrella) o aguanta con pocos (Lado débil), si arriesga (Agresivo) o no (Calculador), si busca jugadas por el mapa (Playmaker), se luce en las peleas grandes (Teamfighter), farmea para llegar fuerte al final (Escalado), protege a su ADC (Protector), o si domina pocos campeones (Especialista) o muchos (Comodín). Algunos tienen además una secundaria, que cuenta la mitad. Ninguna es mejor: cada una gana algo y cede algo. Al pasar el ratón por cualquier insignia o causa, un tooltip explica con palabras sencillas qué es, qué cambia en la partida (con su cifra frente a la media de su rol) y qué cede; en la secundaria, que cuenta la mitad. Tú decides a quién fichar y cómo combinar a tus cinco: dos Estrellas se reparten la atención de la jungla, y un Especialista sufre si le banean sus campeones. En la partida, las jugadas que salen de una naturaleza lo dicen en el registro, y en su ficha ves sus estadísticas de la temporada frente a la media de su rol.

| Dónde | Qué ve |
| --- | --- |
| Perfil y ficha rápida del jugador | Insignia con icono y nombre; la secundaria, más pequeña al lado |
| Tooltip de cada insignia y causa | Qué es la naturaleza, qué cambia en la partida con su cifra frente a la media del rol (p. ej. «Se lleva el 31 % de las bajas de su equipo; un mid medio, el 25 %») y qué cede. En la secundaria: «Cuenta la mitad» |
| Perfil, estadísticas | La cifra de su naturaleza frente a la media del rol (p. ej. «Cuota de bajas 31 %; media de los mid 25 %») |
| Mercado y Base de datos | Columna (insignia con tooltip) y filtro por naturaleza |
| Registro de la partida | Causas como «Jugaron para su estrella» o «Protegió a su ADC», con el mismo tooltip de la naturaleza |
| Draft | La insignia junto al jugador; la IA la tiene en cuenta y lo dice en su desglose |
| Guía | Una página nueva, `docs/guia/naturalezas.md`, con cada naturaleza, su efecto, su contrapartida y sus números |

## 2. Lista de tests

### Contratos y contenido (`packages/contracts`, contenido ficticio)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | `PLAYER_NATURES` tiene las 10 claves sin repetir, con sus roles permitidos y su opuesta (tabla de §3) | Teamfighter no tiene opuesta |
| C2 | El esquema rechaza una secundaria opuesta a la principal, igual a la principal o de un rol no permitido | Support con Estrella; top con Agresivo y Calculador |
| C3 | Cada jugador del contenido ficticio y del real tiene principal; la secundaria es opcional | Jugador sin naturaleza: el esquema lo rechaza |
| C4 | **Añadir las naturalezas no cambia ninguna partida** mientras la simulación no las lea: mismos hechos, solo cambia `content_version` | Golden de la semilla 42 y de la temporada real |
| C5 | Una naturaleza estimada va en `estimated` (`nature`) y se ve atenuada, como un atributo estimado | ES y EN; lector de pantalla |

### Pipeline (`tools/data-pipeline`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | Las puntuaciones de cada eje salen de la fórmula de §3, relativas a la media de rol y liga, y solo cuentan en los roles con fiabilidad ≥ 0,5 | Liga sin timelines (LPL): ejes sin los términos del minuto 14 |
| P2 | Principal = la mayor puntuación; secundaria = la mejor de **otro eje** con puntuación ≥ 0,5 | Empate: por orden del catálogo. Ningún eje positivo: estimada |
| P3 | Lado débil exige que su cuota de muertes en las partidas en que va por detrás en oro en el minuto 14 no pase de la media de su rol y liga **en todas las partidas** | Menos de 4 partidas por detrás o sin timelines: su cuota de muertes de todas sus partidas, frente a la misma media |
| P4 | Con menos de 8 partidas, la naturaleza se estima con sus atributos (§3) y se marca | 0 partidas; jugador nuevo de la plantilla |
| P5 | Solo se publica la naturaleza de cada jugador, nunca cifras por partida; dos ejecuciones sin red dan los mismos bytes | Caché sin una timeline |

### Simulación (`packages/core/match`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| S1 | **Cada naturaleza mueve solo sus palancas** (§4): con la misma semilla, cambiar la de un jugador por la neutra de test no cambia nada más (fast-check) | Jugador muerto durante toda la fase en la que actúa |
| S2 | **Oro de suma cero:** Estrella, Lado débil, Playmaker y Escalado reparten el pasivo dentro del equipo; el oro del lado no cambia en ningún minuto | Dos Estrellas; Estrella y Lado débil en el mismo equipo |
| S3 | **Sin tiradas nuevas:** cada flujo consume las mismas tiradas que hoy; los sorteos ponderados sustituyen a los uniformes con una sola tirada | Golden regenerado con el mismo número de tiradas |
| S4 | **Topes:** ningún multiplicador sale de su rango de §4; la suma de causas de naturaleza en una disputa no pasa de 1,5 puntos | Cinco naturalezas que empujan lo mismo |
| S5 | **La secundaria vale la mitad:** su desviación respecto a 1 (o a 0) es la mitad exacta de la principal, con redondeo mitad hacia par | Multiplicador 1,3 → 1,15 |
| S6 | **Desglose:** cada efecto deja su causa con texto en ES y EN (tabla de §4) | Log antiguo sin ellas: se lee igual |
| S7 | Determinismo: mismos hechos en Linux y Windows; `match.play` como mucho +3 % de tiempo | Medir antes y después en la misma máquina |

### IA de draft (`packages/core/ai`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | El término de naturaleza suma a los campeones que encajan (§5) y nunca pasa de un tercio del término de maestría | Draft parcial; campeón sin kit |
| A2 | En Normal y Difícil, los baneos de la IA puntúan más los mains de un Especialista rival | Fearless con sus mains ya usados |
| A3 | Las causas de `ai.decided` siguen sumando el total, con la causa nueva | ES y EN |

### UI (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | Perfil y ficha rápida: insignia con icono y nombre; la secundaria, más pequeña | Sin secundaria; naturaleza estimada |
| U2 | Mercado y Base de datos: columna de ancho fijo y filtro por naturaleza (principal o secundaria) | Filtro sin resultados; 1280×720 sin scroll horizontal |
| U3 | El perfil muestra la cifra de su naturaleza frente a la media del rol en la temporada | Sin partidas en la temporada: «—» |
| U4 | E2E: abrir un perfil, leer la insignia y el tooltip, filtrar el Mercado por Estrella | ES y EN |
| U5 | **Tooltip Caja en cada insignia y causa** (perfil, ficha rápida, columna del Mercado y la Base de datos, causa del desglose), con el `Tooltip` del ui-kit y sin `title` nativo: test de comportamiento que comprueba el texto (qué es, qué cambia con la cifra del jugador frente a la media del rol, y qué cede) y que el disparador conserva su nombre accesible | Secundaria: dice «Cuenta la mitad». Sin partidas en la temporada: sin cifra. ES y EN |

### Carreras guardadas (`packages/persistence`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M1 | La siguiente migración libre añade la naturaleza a cada jugador de la copia del contenido con la fórmula de §7, marcada como estimada | Migrar dos veces no hace nada |
| M2 | La carrera migrada sigue jugando con las reglas nuevas y registra `career.upgraded` | Serie empezada antes de migrar: sus hechos no cambian |

### Calibración (Monte Carlo)

**K1–K47 sin ensanchar ninguna banda.** K16, K19 y K21 (al límite) pasan en los bloques 0, 4.000 y 8.000 de los cuatro pools, como en el [plan 39](39-cierre-y-peleas-tardias.md). Bandas nuevas, con sondas pareadas como K31–K34: 2.000 pares de la misma semilla, el mismo jugador con la naturaleza frente a la neutra de test, pool real. El **suelo** es lo que se mantiene en el pro en partidas no usadas para asignar (§3); el **techo**, 1,5 veces la diferencia de toda la temporada. Si el efecto queda bajo el suelo, la banda falla.

| Banda | Naturaleza | Qué mide (frente a la neutra) | Límite |
| --- | --- | --- | --- |
| K48 | Estrella | Cuota de bajas del equipo / cuota de oro / ganks de su jungla en su línea | +1,5 a +6 pp / +0,4 a +1,4 pp / ≥ 40 % (sin naturaleza, 33 %) |
| K49 | Lado débil | Cuota de oro / su cuota de muertes cuando va por detrás en el 14 | −0,4 a −1,4 pp / −1 a −5 pp |
| K50 | Agresivo | Muertes por partida / muertes antes del 14 / bajas de su equipo antes del 14 | +0,15 a +0,9 / +0,05 a +0,4 / ≥ +0,1 |
| K51 | Calculador | Muertes por partida / muertes antes del 14 / bajas de su equipo antes del 14 | −0,1 a −0,8 / −0,05 a −0,3 / ≤ −0,05 |
| K52 | Playmaker | Participación en bajas / cuota de CS | +1 a +7 pp / −0,3 a −1,2 pp |
| K53 | Escalado | Participación en bajas / cuota de CS | −1 a −8 pp / +0,2 a +0,8 pp |
| K54 | Protector | Cuota de muertes de su ADC / su cuota de daño | −1 a −4 pp / −0,5 a −1,5 pp |
| K55 | Teamfighter | Daño por oro / cuota de daño / muertes por partida | +3 a +10 % / +0,5 a +2,5 pp / +0,05 a +0,2 |
| K56 | Especialista | Campeones distintos en 12 partidas (temporada simulada con draft de la IA) | −0,2 a −1,5 |
| K57 | Comodín | Igual que K56 | +0,6 a +1,6 |
| K58 | Todas | **Ninguna es mejor:** victorias con la naturaleza frente a la neutra | A ≤ 3 pp |

Las cifras de bajas, muertes y CS son por partida del rol (media pro de muertes: 2,6–3,1).

## 3. Las 10 naturalezas, con datos

### Datos y método

- **Fuente:** el snapshot real de 2026 (6 ligas, 2.378 partidas, 23.780 líneas de jugador) y 1.703 timelines de Riot en caché (todas menos LPL). Sin red. Scripts en `~/.cache/rift-tmp/plan40/` (no se versionan).
- **Métricas por partida,** relativas a la media de su rol y liga: cuota del equipo de oro, de oro al minuto 14, de bajas, de muertes y de CS; muertes antes del minuto 14; participación en bajas (KP); daño por oro (cuota de daño ÷ cuota de oro); tipo de campeón (`archetypes` y `kit` del contenido); campeones distintos esperados en 12 partidas (rarefacción, no depende del número de partidas).
- **Prueba de estabilidad:** las partidas de cada jugador se parten en pares e impares y se correlacionan las dos mitades (corregido a la temporada entera, Spearman-Brown). Un eje solo es naturaleza en un rol si da **≥ 0,5**: si las dos mitades no se parecen, el dato no distingue a los jugadores.
- **Asignación:** puntuación de eje = z (entre los jugadores del rol con 20+ partidas) × fiabilidad del eje × n / (n + 12). Principal, la mayor; secundaria, la mejor de otro eje si llega a 0,5. Los dos extremos de un eje son opuestos, así que nunca coinciden.

### Ejes medidos y fiabilidad por rol

| Eje | Fórmula (z por rol y liga) | Top | Jungla | Mid | ADC | Support |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Recursos | oro + oro al 14 + cuota de bajas | **0,79** | **0,68** | **0,78** | **0,80** | (no aplica) |
| Riesgo | cuota de muertes + muertes antes del 14 | 0,38 | **0,67** | **0,70** | **0,65** | **0,69** |
| Jugadas o farmeo | KP + campeones de engage o pick − cuota de CS | **0,74** | 0,03 | 0,23 | **0,60** | — |
| Engage o protección | campeones de engage o pick + KP − campeones de peel o enchanter | — | — | — | — | **0,64** |
| Daño por oro | cuota de daño ÷ cuota de oro | **0,69** | **0,75** | **0,62** | **0,55** | **0,68** |
| Pool | campeones distintos en 12 partidas | **0,54** | 0,36 | **0,55** | ≈ 0 | ≈ 0 |

En negrita, los que pasan. Ganar más tarde (diferencia entre partidas largas y cortas) da de −0,50 a 0,24: **no es un rasgo estable**. Rendir más en playoffs da de −0,28 a 0,64 según el rol, con muestras de 4 a 10 partidas: tampoco.

### Catálogo

| Naturaleza (clave) | Eje | Roles | Opuesta | Jugadores pro (principal / secundaria) |
| --- | --- | --- | --- | ---: |
| Estrella (`star`) | Recursos + | Top, jungla, mid, ADC | Lado débil | 51 / 20 |
| Lado débil (`weakside`) | Recursos − y no muere más por detrás | Top, jungla, mid, ADC | Estrella | 18 / 5 |
| Agresivo (`aggressive`) | Riesgo + | Jungla, mid, ADC, support | Calculador | 69 / 8 |
| Calculador (`calculated`) | Riesgo − | Jungla, mid, ADC, support | Agresivo | 68 / 6 |
| Playmaker (`playmaker`) | Jugadas + (support: engage +) | Top, ADC, support | Escalado; en support, Protector | 20 / 3 |
| Escalado (`scaling`) | Jugadas − (farmeo) | Top, ADC | Playmaker | 10 / 0 |
| Protector (`protector`) | Engage − (protección) | Support | Playmaker | 9 / 1 |
| Teamfighter (`teamfighter`) | Daño por oro + | Todos | — | 66 / 20 |
| Especialista (`specialist`) | Pool − | Top, mid | Comodín | 28 / 4 |
| Comodín (`versatile`) | Pool + | Top, mid | Especialista | 22 / 5 |

De los 385 jugadores reales, 361 tienen 8 partidas o más; los otros 24 reciben una estimada. **72 de 361 (20 %) tienen secundaria.** Por rol, la principal se reparte así: top (Teamfighter 17, Especialista 15, Estrella 14, Comodín 9, Lado débil 8, Escalado 5, Playmaker 4), jungla (Calculador 21, Agresivo 17, Teamfighter 14, Estrella 13, Lado débil 4), mid (Agresivo 16, Calculador 14, Comodín 13, Especialista 13, Estrella 10, Teamfighter 8, Lado débil 1), ADC (Agresivo 17, Estrella 14, Teamfighter 12, Calculador 11, Playmaker 6, Lado débil 5, Escalado 5) y support (Calculador 22, Agresivo 19, Teamfighter 15, Playmaker 10, Protector 9).

### Qué cambia de la lista propuesta

| Candidata | Resultado | Por qué |
| --- | --- | --- |
| Splitpusher | **Fusionada en Escalado** | Su señal (CS alto, poca KP, placas, campeones `splitpush`) coincide con la del farmeo (r 0,46–0,85 por rol). Dividirse por el mapa ya lo decide el campeón: identidad `sidelanes` del plan 08 y atributo `waves` |
| Escalado | Se queda, **redefinido** | «Mejor tras el minuto 25» no es estable en el pro (arriba). Lo que sí lo es: farmear más y jugar menos jugadas (0,74 top, 0,60 ADC). Su efecto tardío es de diseño, no medido |
| Playmaker frente a Teamfighter | **No son opuestos** | Su correlación es 0,1. Lo opuesto de Playmaker es Escalado (r −0,3 a −0,6): o juegas jugadas o farmeas. Teamfighter queda sin opuesta |
| Protector (reserva) | **Entra**, solo support | Engage frente a protección da 0,64 en support |
| Invasor (reserva) | Fuera | Preferir campeones de invasión da 0,47 en jungla, y la KP del jungla no es estable (−0,02) |
| Clutch (reserva) | Fuera | No es estable (arriba) y se solapa con Temple |

### Cómo es cada grupo en el pro

Diferencia del grupo frente al resto de su rol: en toda la temporada / en las partidas que no se usaron para asignar (la parte que se mantiene). Rango entre roles.

| Naturaleza | Cifra principal | Temporada | Se mantiene | Otras cifras de la temporada |
| --- | --- | --- | --- | --- |
| Estrella | Cuota de bajas | +2,6 a +4,4 pp | +1,2 a +2,0 pp | Oro +0,5 a +0,9 pp (300–570 por partida); bajas +0,2 a +0,6 |
| Lado débil | Cuota de bajas | −1,7 a −4,4 pp | −0,7 a −2,8 pp | Oro −0,5 a −0,9 pp; muertes por detrás −1 a −4 pp |
| Agresivo | Muertes por partida | +0,27 a +0,64 | +0,16 a +0,36 | Antes del 14: +0,16 a +0,29. **Sus bajas no suben** (−0,45 a −0,04) |
| Calculador | Muertes por partida | −0,37 a −0,53 | −0,11 a −0,37 | Antes del 14: −0,15 a −0,20 |
| Playmaker | KP | +1,5 a +4,8 pp | +1,1 a +2,5 pp (top y ADC) | CS −0,5 a −0,8 pp |
| Escalado | KP | −4,4 a −5,4 pp | −0,8 a −5,9 pp | CS +0,2 a +0,5 pp |
| Protector | Cuota de muertes de su ADC | — | −1,2 pp | Sus muertes −0,30; daño −0,9 pp; daño por oro −6 % |
| Teamfighter | Daño por oro | +4,7 a +7,1 % | +3 a +5 % | Daño +0,7 a +1,7 pp; muertes +0,08 a +0,14 |
| Especialista | Campeones en 12 partidas (media 8,1–8,3) | −0,7 a −1,0 | −0,2 a −0,3 | — |
| Comodín | Igual | +0,7 a +1,1 | +0,6 a +0,9 | — |

**Victorias:** ningún grupo gana claramente más (de −8 a +7 pp según rol, sin signo constante). Por eso K58.

**Solape con los atributos** (correlación del eje con el atributo, jugadores reales): Recursos con Líneas, Farming y Oleadas 0,47–0,48; Riesgo con Posicionamiento −0,44; Daño por oro con Mecánicas 0,50; Jugadas con Roaming 0,39; **Pool con Versatilidad 0,68** (Versatilidad ya se mide con la variedad de campeones). Comparten dato, pero no papel: el atributo dice cuánto rinde; la naturaleza, a qué dedica la partida (D13).

### Jugadores sin datos suficientes

| Caso | Cómo recibe su naturaleza |
| --- | --- |
| Menos de 8 partidas (24 reales), contenido ficticio | **Estimada** con sus atributos y mains: cada eje con los atributos que más se le parecen (Recursos: media de Líneas y Farming; Riesgo: 100 − Posicionamiento; Jugadas: Roaming − Farming; Daño por oro: Mecánicas; Pool: Versatilidad; support: `archetypes` de sus mains). Se toma la mayor, centrada en la media del rol |
| Segundas divisiones (cuando entren en el snapshot) | El mismo pipeline: Leaguepedia tiene sus partidas. Con pocas, se acercan a la media y se estiman |
| Leyendas (Fase 6) | Con las estadísticas de su mejor etapa, si el pipeline las trae; si no, estimada como arriba. No cambia con la edad |
| Regens (plan 16) | Sorteo con la semilla de la carrera según el reparto real de su rol (tabla del catálogo), sesgado por los atributos generados con la misma regla de la estimación |

## 4. Efectos en la partida

**Regla común:** cada efecto cambia **quién** recibe el oro, quién mata, quién muere o quién asiste, o pondera un sorteo que ya existe. No crea tiradas y casi no cambia **quién gana** una disputa, así que K16, K19 y K21 no se mueven por construcción; solo Teamfighter y Playmaker tocan la probabilidad, con tope de 1,5 puntos (S4). La secundaria aplica la mitad de la desviación (S5). Los valores de la tabla son los de partida; se calibran contra K48–K58 dentro de su rango.

| Naturaleza | Qué cambia (palanca) | Contrapartida | Causa (ES / EN) |
| --- | --- | --- | --- |
| Estrella | +12 % del pasivo de su equipo (lo ceden los otros cuatro). Su jungla elige su línea con peso ×1,6 en los ganks (sorteo ponderado). Peso de remate ×1,2 | El oro concentrado se satura antes (G3 del plan 08); sus compañeros van más pobres. Con dos Estrellas, cada una se lleva la mitad de la atención | «Jugaron para su estrella» / «Played for their star» |
| Lado débil | −12 % de su pasivo (va a la Estrella si la hay; si no, a los otros tres). Su jungla elige su línea con peso ×0,6. Si pierde su línea o un gank yendo por detrás en oro, la baja ocurre con un 25 % menos de probabilidad (tirada de baja que ya existe) | Menos oro, menos ayuda y menos bajas propias | «Su lado débil aguantó» / «Their weak side held» |
| Agresivo | Antes del minuto 14, en sus disputas de línea y ganks, la tirada de baja sube un 25 % en los dos sentidos; en peleas, peso de víctima ×1,2 | Muere más, sobre todo pronto; su racha cortada paga shutdown | «Forzó la jugada» / «Forced the play» |
| Calculador | Lo contrario: −25 % en esas tiradas de baja y peso de víctima ×0,85 | Menos bajas y menos oro de bajas pronto; su línea presiona menos | «No arriesgó» / «Played it safe» |
| Playmaker | Antes del 14 acompaña los ganks de otras líneas (entra como asistente posible). Peso de asistencia ×1,3. Peso en la disputa de gank con Escaramuzas ×1,15 | −8 % de su pasivo (menos CS) | «Rotó para la jugada» / «Roamed into the play» |
| Escalado | +8 % de su pasivo, que crece hasta +12 % desde el minuto 25. Antes del 14, peso de asistencia ×0,75 | Menos KP y menos presencia en jugadas tempranas | «Se quedó farmeando» / «Stayed to farm» |
| Protector | En las peleas, peso de víctima de su ADC ×0,8 (el resto se reparte entre los demás) | Su peso de remate y su daño ×0,8 | «Protegió a su ADC» / «Peeled for their ADC» |
| Teamfighter | En peleas grandes (4 o más vivos en el lado corto): su `teamfight` pesa ×1,25 y su peso de daño ×1,1 | En ganks y peleas pequeñas, ×0,85; peso de víctima ×1,1 en peleas grandes | «Brilló en la pelea en equipo» / «Shone in the teamfight» |
| Especialista | Maestría +8 en sus mains (tope 100) y −10 en la reserva de fuera del pool (`versatility / 2`) | Los baneos rivales van a sus mains (A2); en fearless se queda sin pool antes | «En su campeón» / «On their signature pick»; «Fuera de su pool» / «Off their pool» |
| Comodín | Reserva fuera del pool +10; maestría de sus mains −4 | Menos techo con sus mejores campeones | «Se adaptó al campeón» / «Adapted to the pick» |

- **Maestría** (Especialista y Comodín) se aplica al contenido al crear la carrera o el draft rápido, no en cada partida: el factor `mastery` de `profile/factors.ts` no cambia.
- **Dónde vive:** reparto del pasivo en `economy.ts` (`FARM_SHARE` por jugador), sorteo del gank en `contests/lane.ts`, pesos de remate, asistencia y víctima en `attribution/weights.ts` y `contests/fights.ts`, peso de pelea en `contests/edge.ts`. Constantes en código, como `AGGRESSION_POINTS`.
- **Estadísticas y nota:** salen de los hechos, como hoy. La nota por rol no tiene término de naturaleza: una Estrella puntúa por lo que hace.

## 5. IA de draft y química

| Naturaleza | Campeones que suben en su pick |
| --- | --- |
| Estrella | `carry`, `hypercarry` |
| Lado débil | `tank`, `utility`; buenos a ciegas (sin counters fuertes) |
| Agresivo | `power: early`, `skirmish`, `dive` |
| Calculador | `disengage`, `poke` |
| Playmaker | `engage`, `pick`, `hook` |
| Escalado | `power: late`, `hypercarry` |
| Protector | `enchanter`, `peel` |
| Teamfighter | `aoe`, `wombo` |
| Especialista | Sus mains pesan más (ya lo hace la maestría) |
| Comodín | Picks flex y counterpicks tardíos |

- Un término por jugador en la puntuación del pick, acotado a un tercio del de maestría (A1), con causa en `ai.decided` («Encaja con su naturaleza»). El draft delegado en el head coach usa el mismo.
- **Baneos:** en Normal y Difícil, la IA puntúa más los mains de un Especialista rival (A2). El usuario lo ve en el desglose del baneo.
- **Química: no.** En el pro, los equipos con dos Estrellas ganan el 53,8 % (con una, el 51 %), y el oro extra de cada Estrella apenas baja (+0,56 → +0,47 pp). El reparto de suma cero de §4 ya divide la atención entre dos Estrellas.

## 6. Carrera

**Fija** (D9): la naturaleza no cambia en toda la carrera, porque es innata. Cambiarla con la edad (plan 16) o entrenar una secundaria (plan 20) se puede plantear en esos planes.

## 7. Persistencia y migración

| Pieza | Cambio |
| --- | --- |
| Contratos | `PLAYER_NATURES` y `nature: { primary, secondary? }` en el jugador del contenido; `estimated` admite `nature` |
| Contenido | Ficticio a mano (retocando los de estilo claro, como Brinejack o Yardle) y real desde el pipeline (`players.json`). Sube `content_version`; sin `SIM_VERSION` (C4) |
| Hechos | Causas nuevas en `match.event` y `ai.decided`. Sin cambios de forma; un log antiguo se lee igual |
| Carreras guardadas | Siguiente migración libre: añade la naturaleza a la copia del contenido con la **fórmula de estimación** de §3 (solo con los atributos y mains del propio jugador, sin leer el snapshot nuevo) y la marca como estimada. Especialista y Comodín no tocan la maestría ya guardada |
| `SIM_VERSION` | Sube en cada issue de simulación y de IA; goldens regenerados con `pnpm goldens:update` |

## 8. Troceado en issues

| # | Issue | Área | Test que lo cierra | Depende de |
| --- | --- | --- | --- | --- |
| 1 | [#1230](https://github.com/nbfrodri/riftlegends/issues/1230) data: early kills, first blood and assists per player from the timelines | `area:data-pipeline` | Agregados antes del 14 por jugador reproducibles sin red e informe K50 (§9) | — |
| 2 | [#1231](https://github.com/nbfrodri/riftlegends/issues/1231) feat(contracts): player natures in contracts, fictional content and catalogs | `area:content` | C1–C5 | — |
| 3 | [#1232](https://github.com/nbfrodri/riftlegends/issues/1232) data: player natures from Leaguepedia stats | `area:data-pipeline` | P1–P5; reparto como en §3 (±3 jugadores por naturaleza) | 2 |
| 4 | [#1233](https://github.com/nbfrodri/riftlegends/issues/1233) feat(persistence): natures in saved careers | `area:persistence` | M1, M2 | 2 |
| 5 | [#1234](https://github.com/nbfrodri/riftlegends/issues/1234) feat(desktop): nature badges with tooltips, market and database filter, player guide | `area:ui` | U1–U5; `docs/guia/naturalezas.md` | 2 |
| 6 | [#1235](https://github.com/nbfrodri/riftlegends/issues/1235) sim: star and weakside natures (gold and jungle attention) | `area:match` | S1–S7 y K48, K49, K58; regresión K1–K47 | 3 |
| 7 | [#1236](https://github.com/nbfrodri/riftlegends/issues/1236) sim: aggressive and calculated natures (risk) | `area:match` | S1–S7 y K50, K51, K58 | 1, 6 |
| 8 | [#1237](https://github.com/nbfrodri/riftlegends/issues/1237) sim: playmaker, scaling and protector natures | `area:match` | S1–S7 y K52–K54, K58 | 7 |
| 9 | [#1238](https://github.com/nbfrodri/riftlegends/issues/1238) sim: teamfighter nature in big fights | `area:match` | S1–S7 y K55, K58 | 8 |
| 10 | [#1239](https://github.com/nbfrodri/riftlegends/issues/1239) sim: specialist and versatile natures (mastery) | `area:match` | S1–S7 y K56, K57, K58 | 9 |
| 11 | [#1240](https://github.com/nbfrodri/riftlegends/issues/1240) feat(ai): natures in draft picks and bans | `area:draft` | A1–A3 | 10 |

Los issues 1 a 5 van en paralelo; del 6 al 11, en serie, porque cada uno sube `SIM_VERSION`. Todos empiezan cuando la cadena de la Fase 3.5 esté en `main`. Cada uno actualiza el plan 08, la guía y el registro de decisiones que deje inexactos.

## 9. Riesgos

- **Efectos pequeños en una partida.** En el pro, las naturalezas se notan en una temporada, no en un game: +0,3 muertes por partida o +3 pp de bajas. Por eso el perfil compara con la media del rol y las bandas tienen suelo (D8).
- **Agresivo:** la ventaja media depende del rol. Véase el [informe K50](#informe-k50-1230) antes de #1236.
- **Cuatro naturalezas comunes:** Agresivo, Calculador, Teamfighter y Estrella son el 70 % de las principales; Escalado y Protector, menos del 3 % cada una. Es el reparto del pro, no un ajuste.
- **K6, K7 y K18** se mueven con los pesos de remate, víctima y pasivo. Se recalibran dentro de las bandas K48–K57, sin ensanchar.

## 10. Decisiones

Todas del usuario: D1–D13 el 09-12-2026 y D14 el 10-12-2026.

| # | Decisión |
| --- | --- |
| D1 | Una naturaleza principal con efecto completo y, en algunos jugadores, una secundaria a medio efecto |
| D2 | Nunca dos opuestas a la vez (Estrella y Lado débil, Agresivo y Calculador, Especialista y Comodín; por los datos, también Playmaker con Escalado o Protector) |
| D3 | 10 naturalezas; las de reserva solo si pasan la prueba de datos |
| D4 | Se ven como insignia (icono y nombre) en el perfil y en la ficha rápida, con tooltip de efecto y contrapartida; la secundaria, más pequeña |
| D5 | Se implementa después de la cadena de la Fase 3.5 |
| D6 | La lista de §3: Splitpusher se fusiona en Escalado y Protector entra en su lugar |
| D7 | En los roles donde el dato no distingue (Agresivo y Calculador en top; Playmaker en jungla y mid; Especialista y Comodín en jungla, ADC y support) esas naturalezas no existen |
| D8 | Efectos del tamaño del pro (suelo y techo de §2), con la cifra frente a la media del rol visible en el perfil |
| D9 | La naturaleza es fija en toda la carrera |
| D10 | La ganancia de Agresivo en bajas tempranas espera al issue 1 |
| D11 | La naturaleza de un rival se ve siempre, sin scouting |
| D12 | Sin química entre naturalezas |
| D13 | Especialista y Comodín se quedan, con efectos distintos de Versatilidad: el atributo rebaja la penalización fuera del pool; la naturaleza mueve la maestría y los baneos |
| D14 | La naturaleza estimada compara cada eje en z dentro del rol (centrado en la media y dividido por su dispersión), no en puntos: así el eje de support y Jugadas se comparan con los demás |

## Registro: contratos, contenido y catálogos (#1231)

10-12-2026. Issue 2 del troceado.

| Pieza | Qué se hizo |
| --- | --- |
| Contratos | `PLAYER_NATURES` (orden del catálogo) y `NATURE_RULES` (roles y opuestas; Playmaker tiene dos: Escalado y Protector). El jugador del contenido del draft lleva `nature: { primary, secondary? }`; el esquema rechaza una naturaleza fuera de su rol, una secundaria igual a la principal y una opuesta. `estimated` admite `nature` |
| `nature` opcional en el esquema | Las carreras guardadas validan su copia del contenido con el mismo esquema y no la tienen hasta su migración (#1233). Mientras, un test exige naturaleza a todo jugador del contenido ficticio y del real (C3). #1233 la hace obligatoria |
| Estimación | [natures.ts](../../tools/data-pipeline/natures.ts) con los atributos de §3, centrados en la media del rol y **divididos por su dispersión** (D14): en puntos, el eje de support (de −1 a 1) y Jugadas (una resta) no se comparan con los demás. Sin secundaria |
| Reales | Todos estimados hasta #1232, que mide con Leaguepedia a quien tiene 8 partidas o más |
| Ficticios | La estimación y ocho retoques con secundaria: Kilnara Estrella + Teamfighter, Brinejack Estrella + Especialista, Spokio Agresivo + Teamfighter, Yardle Protector + Calculador, Ruvo Escalado + Teamfighter, Temperin Playmaker + Agresivo, Mooro Comodín + Playmaker y Tallis Agresivo + Estrella. Sin `estimated` |
| Textos | `player.nature.<clave>.name`, `.what` (qué hace) y `.tradeoff` (qué cede), ES y EN |
| C4 | Sin subir `SIM_VERSION`. Los goldens solo cambian la cabecera `content_version` y, en los de temporada, `season.created`, que la lleva. La partida no recibe la naturaleza y un draft de la IA da los mismos hechos con o sin ella |

## Registro: naturalezas reales desde Leaguepedia (#1232)

**Actualización semanal (#1415).** El [pipeline](../../tools/data-pipeline/README.md#timelines-de-partida) regenera `nature-timelines.json` antes de calcular las naturalezas. Si falla o se agota el tiempo, conserva los agregados publicados, guarda el avance de la descarga y avisa en el PR.

10-12-2026. Issue 3 del troceado.

| Pieza | Qué se hizo |
| --- | --- |
| Datos | `pnpm data:timelines` escribe `nature-timelines.json`: por jugador y rol, la cuota de oro en el 14 y las muertes antes del 14 frente a la media de su rol y liga, y las partidas por detrás en el 14 con su cuota de muertes. Nada por partida. Generado sin red con la caché de 1.721 timelines (`--offline --through 2026-12-06`), con los mismos bytes en dos ejecuciones |
| Medida | [nature-stats.ts](../../tools/data-pipeline/nature-stats.ts) (cuotas del marcador frente a la media de rol y liga) y [nature-scores.ts](../../tools/data-pipeline/nature-scores.ts) (ejes, fiabilidad, umbral de 0,5 y regla de Lado débil). Solo se publica la naturaleza en `players.json` |
| Reparto | 361 medidos y 24 estimados; 72 con secundaria. Principales: Agresivo 70, Calculador 68, Teamfighter 65, Estrella 51, Especialista 28, Comodín 22, Playmaker 20, Lado débil 18, Escalado 10 y Protector 9. Todas a ±2 de §3; un test exige ±3 |
| Goldens | Sin subir `SIM_VERSION`: solo cambian la cabecera `content_version` y `season.created` |

## Informe K50 (#1230)

**La ventaja media aparece en las dos mitades de validación, pero no es uniforme por rol.** En toda la temporada queda justo por debajo del suelo de +0,1. Antes de #1236 queda decidir si se exige ese suelo al conjunto o a cada rol. La comparación es observacional y no separa el efecto del equipo.

De las 1.721 timelines de Leaguepedia del corte de #1232, 1.703 tienen marcador utilizable y fotograma del 14 (sin LPL). Dos ejecuciones sin red dieron los mismos bytes en [nature-timelines.json](../../packages/core/content/real/nature-timelines.json). Sus 305 filas por jugador y rol suman 11.262 bajas y 18.773 asistencias antes de 14:00. Cada fila incluye también las bajas del equipo, sin ejecuciones.

Se compara Agresivo principal con el resto de jugadores medidos del mismo rol en la plantilla real. Cada aparición pesa una vez. La diferencia conjunta pondera cada rol por las apariciones de Agresivo. Para validar, se reasigna con la fórmula de #1232 sobre las partidas impares de cada liga en el orden del snapshot (mínimo 8), se mide en las pares y se invierten las mitades.

| Bajas de equipo antes del 14 por partida | Agresivo / resto (jugadores) | Agresivo / resto (apariciones) | Temporada | Medida en pares | Medida en impares |
| --- | --- | --- | --- | --- | --- |
| Jungla | 11 / 40 | 626 / 2.734 | −0,034 | +0,130 | +0,320 |
| Mid | 13 / 45 | 722 / 2.657 | +0,193 | +0,086 | +0,221 |
| ADC | 13 / 42 | 786 / 2.585 | +0,175 | +0,365 | −0,082 |
| Support | 14 / 43 | 628 / 2.734 | +0,031 | +0,029 | +0,022 |
| Conjunto | 51 / 170 | 2.762 / 10.710 | +0,09975 | +0,142 | +0,129 |

Las muestras de la tabla son de temporada. En pares hay 1.701 apariciones de Agresivo y 4.931 del resto, en impares 1.858 y 4.784. Varios compañeros pueden compartir una partida.
