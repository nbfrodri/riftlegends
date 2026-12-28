# Plan 19: scouting, información imperfecta y SoloQ

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §7](#7-decisiones-del-usuario-16-12-2026); troceado en [§4](#4-troceado). Hechos #1636 y #1056 (núcleo). El 26-12 los ojeadores pasaron a ser el encargo del [plan 58](58-busqueda-de-candidatos.md), que hace una persona del staff. Issue [#1056](https://github.com/nbfrodri/riftlegends/issues/1056) (SoloQ).
- **Fase:** 7.
- **Depende de:** staff ([plan 29](29-staff.md): el analista y su Detectar talento), finanzas ([plan 30](30-finanzas.md): el coste de los ojeadores), decisiones de los jugadores ([plan 17](17-decisiones-de-jugadores.md): la personalidad), regens ([plan 16, regens y retiradas](16-regens-y-retiradas.md)), meta ([plan 18](18-meta-y-parches.md), decisión 4) y persistencia ([plan 13](13-persistencia.md)).
- **Ya decidido y no se reabre:** lista abierta con todos los jugadores conocidos y atributos aproximados, ojeadores por región que afinan los rangos y son la única forma de descubrir regens, y que cuestan dinero (23-11, [IDEA §8](../../IDEA.md#8-novedades-respecto-a-draftsim)); los atributos de los rivales se ven según el scouting (21-11, [simulacion.md](../decisions/simulacion.md)); la naturaleza se ve siempre ([plan 40](40-naturalezas-de-jugador.md), D11); el scouting lo mejora el analista con Detectar talento ([plan 29 §4](29-staff.md#4-qué-sistema-lee-cada-atributo)); la lectura del meta de otras regiones solo llega como estimación con error ([plan 18](18-meta-y-parches.md#9-decisiones-del-usuario-03-12-2026), decisión 4); sin SoloQ real ni red (#1056).

## 1. Objetivo y alcance

En la carrera el usuario ya no ve los números exactos de quien no es suyo. Ve **rangos** que se estrechan cuanto más sabe de cada jugador. Sabe más viendo partidas, con el **informe del rival** antes de cada serie y mandando a alguien del staff a vigilar una región y su **SoloQ** simulado, donde aparecen los regens.

| Entra | Queda fuera |
| --- | --- |
| Conocimiento del usuario por jugador y rangos de atributos en Mercado, Base de datos, fichas y draft de la carrera | Draft rápido, Torneo y Sandbox: siguen con los números exactos |
| Informe del rival antes de cada serie, con su acierto según el analista | Crear regens (ampliación del plan 16); aquí solo dónde aparecen y cómo se descubren |
| Enviar a alguien del staff a una región: coste y lo que descubre | Contratar y despedir staff (ampliación del plan 29); buscar entre los conocidos ([plan 58](58-busqueda-de-candidatos.md)) |
| Ladder de SoloQ simulado por región (Master, Grandmaster y Challenger) con emblemas descargados | SoloQ real: exige la API de Riot, clave y red |
| Personalidad (plan 17) y pico propio (plan 16) ocultos: se muestran como estimación (S7), la cifra real solo con conocimiento alto | Estadísticas de partidas, que son públicas y se ven siempre ([plan 42](42-estadisticas-pro.md)) |
| Estimación de la lectura del meta de otras regiones (plan 18, decisión 4) | |
| La IA de los otros clubes valora con error según su analista | |

## Cómo se le explica al jugador

En la carrera solo conoces bien a tus jugadores. De los demás ves cada atributo como un **rango** («68–76»), más estrecho cuanto más sabes de él: los titulares de las ligas top se conocen bastante; los de segunda división, poco; los del SoloQ, nada hasta que alguien los descubre. Sabes más al jugar contra ellos, con el **informe del rival** que tu analista prepara antes de cada serie y mandando a alguien de tu staff a una **región**: cuesta dinero del presupuesto de fichajes, deja su puesto mientras tanto y, cuanto mejor detecta el talento, antes afina y más encuentra. Solo así se descubre a los jugadores del **SoloQ**, donde salen los jóvenes que aún no juegan en ninguna liga; su rango (Master, Grandmaster o Challenger) dice cómo van, pero no decide partidas.

| Dónde | Qué ve |
| --- | --- |
| Mercado, Base de datos y ficha de un jugador ajeno | Rangos por atributo y por nivel, con «Conocimiento: bajo, medio o alto»; la naturaleza y las estadísticas, siempre. El pico y la personalidad también como estimación: «Pico: 24–27 años (estimado)», «Probablemente Ambicioso (confianza media)»; con conocimiento alto, «Pico: 25 años» y «Ambicioso» |
| Previa de la serie | **Informe del rival**: campeones que más juega, vetos habituales, plan de partida habitual, posibles pockets y cómo lee el meta su región, cada línea con la confianza del analista |
| Draft de la carrera, pestaña «Pools» | Del rival, lo jugado en partidas oficiales y los pockets que descubrió tu staff; la maestría como «alta», «media» o «baja» |
| Scouting (pantalla nueva de la carrera) | Quién está en qué región, con su coste y sus semanas; jugadores seguidos; descubiertos recientes |
| SoloQ (pestaña en Scouting) | Ladder de cada región con emblema, LP y si es un pro, un descubierto o un desconocido |
| Guía | Una página nueva, `docs/guia/scouting.md`, al implementar |

## 2. Lista de tests

### Conocimiento y rangos (`packages/core/scouting`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| S1 | **El rango siempre contiene el valor real** (fast-check sobre atributos, conocimiento y semillas) | Atributo 0 o 100; conocimiento 0 |
| S2 | **Más conocimiento, rango igual o más estrecho** (fast-check); con conocimiento 100, el rango es el valor | De 99 a 100 |
| S3 | El rango no está centrado en el valor real: el desplazamiento sale de `scouting` con (equipo del usuario, jugador, atributo, año) y es estable dentro del año | Recargar la carrera: mismo rango |
| S4 | **Conocimiento inicial por liga:** titulares de liga top > segunda división > SoloQ (0, sin ficha) | Jugador de segunda que juega un internacional |
| S5 | Los jugadores del equipo del usuario tienen conocimiento 100 siempre; al ficharlo, sube a 100 | Cedido o recién salido: conserva lo que sabía |
| S6 | Tras el desarrollo anual (plan 16), el conocimiento de cada jugador ajeno baja un paso fijo, porque sus atributos cambiaron | Jugador sin cambios ese año |
| S7 | **Personalidad y pico propio se ven siempre como estimación, nunca «Desconocida».** Pico: rango de años que se estrecha con el conocimiento y es la cifra con conocimiento alto. Personalidad: la más probable con su confianza (baja, media o alta); con conocimiento alto, la real. La estimación contiene el valor real y es estable dentro del año (como S1–S3) | **Conocimiento bajo: se ve una estimación, nunca «Desconocida»**; exjugador del equipo del usuario |

### Cómo se sabe más (`packages/core/scouting`, `career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| G1 | Cada partida oficial contra un jugador sube su conocimiento un paso; verla no (las partidas de la IA no se ven) | Mismo rival 5 veces: tope por temporada |
| G2 | **Mejor analista, más conocimiento por paso** (fast-check sobre Detectar talento) | Sin analista: valor base del plan 29 |
| G3 | Un ojeador en una región sube cada semana el conocimiento de los jugadores de esa región y nunca el de otra | Jugador que cambia de región a mitad del encargo |
| G4 | Un ojeador descubre jugadores del SoloQ **solo en su región**; sin ojeador nadie los descubre (propiedad sobre 10 temporadas) | Regen que llega a Challenger sin ojeador: sigue sin ficha |
| G5 | Una racha que sube a Challenger hace más probable que el ojeador de esa región lo descubra | Dos ojeadores en la misma región: no suman más que el tope |
| G6 | «Seguir» a un jugador sube su conocimiento cada semana, con un número máximo de seguidos | Seguir a uno propio: no hace nada |
| G7 | El coste de enviar a alguien a una región sale del presupuesto de fichajes al encargarlo; sin presupuesto, el botón se desactiva con el motivo | Presupuesto exacto |

### Informe del rival y draft

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | Lo jugado en partidas oficiales de la temporada es público: sale en el informe y en «Pools» con su número de partidas | Rival sin partidas oficiales: lo de la temporada anterior |
| R2 | Los posibles pockets (maestría alta, sin partidas oficiales) solo salen si el analista acierta; **mejor analista, más aciertos y menos falsos** (fast-check) | Rival sin pockets: el informe lo dice |
| R3 | Vetos y plan habituales salen de los hechos de sus series, nunca de su configuración interna | Equipo con un coach nuevo |
| R4 | Estimación de la lectura del meta de su región: los campeones que sobrevalora o infravalora, con error según el analista; **nunca la lectura exacta** (M23 del plan 18) | Región sin partidas en el parche |
| R5 | El informe es determinista y no cambia ninguna partida: los mismos hechos con y sin informe | Golden de la temporada |

### SoloQ (`packages/core/soloq`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| Q1 | **Determinista por semilla:** misma carrera, mismo ladder en Linux y Windows; semilla distinta, ladder distinto | Recargar a mitad de semana |
| Q2 | Se actualiza una vez por semana; el LP sale de nivel, forma y una tirada del flujo `soloq`; ningún otro flujo se mueve | Semana con un internacional |
| Q3 | Cuotas por rango estables: Challenger, Grandmaster y Master con su número fijo de plazas por región | Región con menos jugadores que plazas |
| Q4 | **El rango no cambia el resultado de ninguna partida** (mismos hechos con el ladder apagado) | Golden de la temporada |
| Q5 | Los pros salen con su rango; los regens no descubiertos salen como «Desconocido» con su rango | Pro sin equipo |
| Q6 | Coste: un año de SoloQ en todas las regiones suma como mucho un 2 % al año IA contra IA | Bench semanal |

### IA, persistencia e interfaz

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| I1 | La IA de los otros clubes valora a los jugadores con un error que baja con su Detectar talento; sin estado guardado por club | Club sin analista |
| I2 | Cerrar y reabrir la carrera da el mismo conocimiento, ojeadores y ladder que seguir sin cerrar | Carrera guardada antes del plan: migra con el conocimiento inicial por liga |
| U1 | Las vistas de la carrera nunca devuelven un atributo exacto de un jugador ajeno con conocimiento menor que 100 | Todos los DTO de jugador de la carrera |
| U2 | Rangos en Mercado, Base de datos y ficha; ordenar por un atributo usa el centro del rango | ES y EN; lector de pantalla lee «entre 68 y 76» |
| U3 | Emblemas desde CommunityDragon en la caché; sin red, un icono propio | Primera vez sin red |
| U4 | Capturas de la pantalla Scouting y de la ficha con rangos; E2E de mandar un ojeador y descubrir un regen | 1280×720 |

## 3. Diseño

### Conocimiento

- **Estado:** `knowledge[jugador]` de 0 a 100, solo del equipo del usuario. La IA no guarda nada: su error sale de su analista y una tirada por (club, jugador, año) (I1).
- **Rango:** ancho = `ancho_max × (100 − conocimiento) / 100`, redondeado a enteros; se coloca alrededor del valor real con un desplazamiento del flujo `scouting` y se recorta a 0–100 sin dejar fuera el valor (S1, S3).
- **Inicial:** liga top 60, segunda división 30, SoloQ 0. Valores a calibrar.

### Ojeadores

- **El encargo del [plan 58](58-busqueda-de-candidatos.md#un-solo-sistema-con-los-ojeadores)** con una región ([P2](#7-decisiones-del-usuario-16-12-2026)): lo hace una persona del staff, que deja su puesto mientras tanto. Lleva duración en semanas y coste del presupuesto de fichajes (P3). Cada semana sube el conocimiento de la región y tira para descubrir jugadores de su SoloQ. La calidad es el Detectar talento de quien va. En los tests, «ojeador» es esa persona.
- **Descubrir:** el jugador del SoloQ pasa a la lista abierta con conocimiento bajo y se le puede fichar (plan 17).

### SoloQ

- `career.soloq` recibe región (KR, CN, EUW, NA, BR o LCP) y semana desde 0. Devuelve 30 Challenger, 70 Grandmaster y 200 Master por orden de LP. Las plazas vacantes las ocupan desconocidos estables durante la temporada.
- LP = 20 × (nivel + forma) más un ajuste de temporada (±120), una racha (±60) y una tirada semanal (±10), con mínimo 0. Cada cuenta, también las desconocidas, interpola con enteros entre dos tiradas de `soloq` separadas por cuatro semanas. Así se calcula cualquier semana directamente. A igual nivel y forma, el cambio semanal máximo es de 50 LP (30 de racha y 20 de tirada). La forma vale 0 hasta el [plan 57](57-forma-de-los-jugadores.md).
- Se usa la plantilla actual de la carrera. Cuenta la región del club o, para los libres, la del último club y en su defecto la de su nacionalidad. Las segundas y los libres iniciales entrarán con el [plan 53](53-segundas-divisiones-y-leyendas.md). Hasta descubrir a un jugador solo se ven su rango y LP.
- Emblemas oficiales (Hierro a Challenger) desde CommunityDragon a la caché, como el resto de assets de Riot.

### Hechos y estado

| Hecho | Campos |
| --- | --- |
| `search.started` (plan 58) | Se le añaden `region`, `weeks` y `cost` |
| `scouting.discovered` | `player`, `region`, `rank` |
| `scouting.followed` | `player`, `on` |

- El conocimiento se pliega de los hechos de las series y de los encargos; el ladder se recalcula desde la semilla y la semana. Ninguno se guarda aparte si cuesta poco recalcularlo (Q6 lo mide).
- **`SIM_VERSION`:** no cambia. Nada de este plan toca la partida (R5, Q4).

## 4. Troceado

Issues en el tablero: #1636 y #1056, en la Fase 6; el resto, en la Fase 7. Ninguno cambia la partida, así que ninguno espera al cierre de la 3.5.

| # | Issue | Tests |
| --- | --- | --- |
| 1 | [#1636](https://github.com/nbfrodri/riftlegends/issues/1636) `scouting`: player knowledge and attribute ranges in the core | S1–S7 |
| 2 | [#1637](https://github.com/nbfrodri/riftlegends/issues/1637) `scouting`: official games and followed players raise knowledge | G1, G2, G6 |
| 3 | [#1056](https://github.com/nbfrodri/riftlegends/issues/1056) `scouting`: simulated solo queue ladder per region | Q1–Q6 |
| 4 | [#1638](https://github.com/nbfrodri/riftlegends/issues/1638) `scouting`: send a staff member to a region to discover its solo queue players (paso 5 del plan 58) | G3–G5, G7 |
| 5 | [#1639](https://github.com/nbfrodri/riftlegends/issues/1639) `scouting`: rival report and the career Pools tab | R1–R5 |
| 6 | [#1640](https://github.com/nbfrodri/riftlegends/issues/1640) `scouting`: AI valuation error and saved career migration | I1, I2 |
| 7 | [#1641](https://github.com/nbfrodri/riftlegends/issues/1641) `ui`: attribute ranges, the Scouting screen, solo queue tab and ranked emblems | U1–U4 |

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Rangos en todas las tablas: más ruido visual | Un solo componente de rango; con conocimiento alto se ve como un número |
| Fichar a ciegas frustra | Las estadísticas públicas se ven siempre; la naturaleza también |
| El ladder pesa en el año simulado | Solo la cima y una vez por semana; Q6 en el bench |
| Depende de los regens, aún sin plan | Sin regens, el ladder tiene pros y segundas divisiones y los ojeadores solo afinan |

## 6. Qué cambia en otros planes

- [Plan 17](17-decisiones-de-jugadores.md): la personalidad se ve según el conocimiento (S7).
- [Plan 16](16-regens-y-retiradas.md): los regens nacen en el SoloQ de su región; el pico propio se ve según el conocimiento.
- [Plan 30](30-finanzas.md): el coste de los ojeadores sale del presupuesto de fichajes (P3).
- [Plan 18](18-meta-y-parches.md): la decisión 4 llega con R4.

## 7. Decisiones del usuario (16-12-2026)

Todas las recomendaciones, aprobadas por el usuario. P2 cambió el 26-12.

| # | Pregunta | Decisión |
| --- | --- | --- |
| P1 | ¿Cómo se ven los atributos de un jugador ajeno? | **Rango por atributo** («68–76»), más estrecho con más conocimiento |
| P2 | ¿Qué es un ojeador? | **Una persona de tu staff con un encargo** en una región; su calidad, la suya. Sin puesto nuevo. Cambiado por el usuario el 26-12 ([plan 58](58-busqueda-de-candidatos.md#8-decisiones-del-usuario-26-12-2026), D3): antes, un encargo pagado sin persona |
| P3 | ¿De dónde sale su coste? | **Del presupuesto de fichajes** |
| P4 | ¿Qué es público de un rival? | **Lo jugado en partidas oficiales**; pockets y maestría exacta, con scouting |
| P5 | ¿Cada cuánto cambia el SoloQ? | **Cada semana, solo la cima** (Master, Grandmaster y Challenger) |
