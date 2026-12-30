# Plan 20: entrenamiento, maestría y scrims

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §7](#7-decisiones-del-usuario-16-12-2026); troceado en [§4](#4-troceado). Issues [#1096](https://github.com/nbfrodri/riftlegends/issues/1096) (parada de preparación) y [#1489](https://github.com/nbfrodri/riftlegends/issues/1489) (scrims fuera de las estadísticas).
- **Fase:** 7.
- **Depende de:** staff ([plan 29](29-staff.md): coach de posición), curvas de edad ([plan 16](16-curvas-de-edad.md): la cuota entrenada), forma ([plan 57](57-forma-de-los-jugadores.md)), meta ([plan 18](18-meta-y-parches.md): entrada `practice` y `meta.patched`), scouting ([plan 19](19-scouting.md)), carrera ([plan 14](14-carrera.md): paradas de «Continuar») y estadísticas ([plan 42](42-estadisticas-pro.md), E5).
- **Ya decidido y no se reabre:** los atributos se entrenan con coste de oportunidad, límites por edad y potencial, rendimientos decrecientes y los mentales más despacio (21-11, [simulacion.md](../decisions/simulacion.md)); maestría 0–100 por jugador y campeón, que sube con partidas oficiales, scrims y entrenamiento, pocos campeones por semana, baja despacio sin jugar, con techo por rol y versatilidad y que un parche fuerte puede bajar (22-11, [plan general](00-plan-general.md#fase-7--profundidad-de-gestión)); scrims por bloques y peticiones, solo con tu región en la temporada y con clasificados y sede en un internacional, desde Entrenamiento y «Pedir scrim» (04-12, [índice](../decisions/README.md#producto-y-alcance)); información en ambos sentidos y draft del scrim opcional ([IDEA §8](../../IDEA.md#8-novedades-respecto-a-draftsim)); Ética de trabajo solo cuenta aquí ([plan 34](34-atributos-nuevos.md)).

## 1. Objetivo y alcance

Entre series, el usuario decide **en qué trabaja cada jugador** y **con quién scrimea**. No puede preparar todo: cada semana tiene un número de sesiones y cada una va a un área de atributos, a dos campeones o a un scrim. Un día antes de su serie, si hay algo que decidir, «Continuar» se para en la **preparación**.

| Entra | Queda fuera |
| --- | --- |
| Plan semanal: foco por jugador (área y campeones) con el coste de oportunidad | Intensidad y carga de trabajo: no en esta versión ([P2](#7-decisiones-del-usuario-16-12-2026)) |
| Mejora de atributos, techo y rendimientos decrecientes; enganche con el plan 16 | Crear regens y su potencial (plan 16) |
| Maestría que sube, baja y se ve | Campeones nuevos y reworks: la carrera usa su copia del contenido |
| Scrims: bloques, peticiones, aceptación, simulación, efectos e información | Moral y química por los scrims: solo la entrada para el [plan 21](21-moral-y-quimica.md) |
| La IA entrena y scrimea con las mismas reglas | |
| Parada de preparación el día antes de tu serie (#1096) | |
| Scrims fuera de las estadísticas pro (#1489) | |

## Cómo se le explica al jugador

Cada semana tus jugadores tienen unas sesiones de entrenamiento, menos si la semana tiene series. Tú eliges en qué trabaja cada uno: un área de atributos (Línea, Mapa, Pelea, Mental o Equipo) y hasta dos campeones para subir su **maestría**. Lo que no entrenas no mejora, y a partir de cierta edad lo que no entrenas baja antes. Cuánto suben depende de tu coach de su posición, de la **Ética de trabajo** del jugador y de su edad; los atributos altos y los mentales suben más despacio. Los **scrims** son partidos de práctica contra equipos de tu región: suben la forma, la química y la maestría de lo que probáis, pero el rival ve lo que juegas, y tú lo suyo. Si tu serie es mañana y hay algo que decidir, «Continuar» se para en la **preparación**.

| Dónde | Qué ve |
| --- | --- |
| Entrenamiento (pantalla nueva de la carrera) | La semana con sus sesiones; por jugador, su foco y sus dos campeones, con lo que ganó la semana anterior; los scrims de la semana |
| Selector de foco | Las cinco áreas con lo que sube cada una y el techo; «Lo decide el coach» como opción |
| Ficha del jugador | Maestría por campeón con su tendencia (sube, baja o estable) y el motivo en el tooltip |
| Scrims | Bloques automáticos y «Pedir scrim» (también en la ficha de un equipo); la respuesta del rival con su motivo; el resultado con el resumen del staff |
| Historial de scrims | Entero en Entrenamiento y, contra cada rival, en la pestaña «Scrims» de su ficha: lo practicado, lo que visteis y lo que os vieron. El marcador, pequeño y sin colores |
| Preparación (parada) | Informe del rival (plan 19), foco de la semana, scrims pendientes y avisos; «Continuar» sigue |
| Guía | Una página nueva, `docs/guia/entrenamiento.md`, al implementar |

## 2. Lista de tests

### Entrenamiento de atributos (`packages/core/training`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| T1 | **Coste de oportunidad:** las sesiones de la semana se reparten; un jugador no mejora un área que no entrena (fast-check) | Semana con tres series: una sesión |
| T2 | **Monótono:** a igual resto, mejor coach de posición, más Ética de trabajo o menos edad nunca dan menos mejora (fast-check) | Sin coach de posición: valor base |
| T3 | **Rendimientos decrecientes:** cuanto más alto el atributo, menos sube; nunca pasa de su techo ni de 100 | Atributo en el techo |
| T4 | Los atributos del área Mental suben a la mitad que los demás | Foco Mental con Ética 100 |
| T5 | La mejora se acumula en punto fijo y el atributo entero sube al cruzar cada punto | Mejora de 0,4 por semana durante 3 semanas |
| T6 | La cuota entrenada de cada grupo del año pasa al plan 16 y frena la bajada como allí se define (0–0,5) | Jugador que nunca entrenó ese grupo |
| T7 | Determinista y sin azar: mismos hechos, misma mejora | Reabrir a mitad de semana |

### Maestría (`packages/core/training`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M1 | Sube con cada partida oficial y cada game de scrim con ese campeón, y con cada semana entrenado; más en oficial que en scrim | Campeón jugado y entrenado la misma semana: suma, con tope semanal |
| M2 | Como mucho dos campeones entrenados por jugador y semana | Cambiar de campeón a mitad de semana |
| M3 | Sin jugar ni entrenar, baja despacio desde la cuarta semana y nunca por debajo de su suelo | Main de toda la vida: suelo alto |
| M4 | **Techo** por rol y Versatilidad: un campeón fuera de sus posiciones tiene techo bajo | Versatilidad 0 y 100 |
| M5 | Un parche que mueve un campeón un tier o más baja su maestría un paso fijo en todos | Parche sin cambios para ese campeón |
| M6 | La partida y la IA de draft leen la maestría de la carrera, no la del contenido | Carrera guardada antes del plan: migra con la del contenido |

### Scrims (`packages/core/scrims`, `career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | **Con quién:** en la temporada, solo equipos de tu región; en un internacional, sus clasificados y los de la región sede | Equipo de la sede que no va al torneo |
| C2 | **Aceptación** por nivel, reputación, relación y si os enfrentáis en los próximos días; misma petición, misma respuesta; el motivo sale en la respuesta | Rival de la siguiente serie oficial: rechaza |
| C3 | Un bloque ocupa las sesiones de entrenamiento de ese día ([P4](#7-decisiones-del-usuario-16-12-2026)); no se puede pedir en un día con serie oficial | Bloque el día antes de una serie |
| C4 | Los games del scrim del usuario se simulan con la partida normal, con flujos propios del ámbito `scrim`; ningún flujo de la competición se mueve | Scrim el mismo día que series de la IA |
| C5 | **Efectos:** forma (saca antes de una mala racha, sin poner a nadie en alza: C1 del [plan 57](57-forma-de-los-jugadores.md)), maestría (M1), avance de la lectura del meta (`practice` del plan 18) y química (entrada del plan 21) | Scrim perdido 0–3: los efectos también cuentan |
| C6 | **Información:** cada campeón jugado en un scrim sube el conocimiento del otro equipo (plan 19) en los dos sentidos; con «Esconder pockets» no se juegan y no suben su maestría | Pocket del rival visto en scrim: sale en el informe |
| C7 | El draft del scrim lo hace el coach; si el usuario quiere, lo juega él | Draft a medias: el coach termina |
| C8 | **Fuera de las estadísticas** (#1489): los games de un scrim seguidos de una serie oficial no cambian `projections_players` ni `projections_teams` | Scrim entre dos series de la misma competición |
| C9 | La IA pide y acepta scrims con las mismas reglas; sus scrims entre sí solo aplican sus efectos, sin simular los games ([P3](#7-decisiones-del-usuario-16-12-2026)), y cuestan como mucho un 5 % más al año IA contra IA | Bench semanal |

### Parada de preparación (#1096, `career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | El día antes de tu serie, «Continuar» se para en la preparación **solo si hay algo que decidir**: informe nuevo, petición de scrim pendiente, foco sin confirmar o un aviso del plan 21 | Nada que decidir: no se para |
| D2 | Determinista; «Un día» y «Continuar» la respetan; reabrir la carrera en la parada vuelve a ella | Series en dos días seguidos |
| D3 | Varias paradas el mismo día: el orden del plan 14 con la preparación antes de la serie | Sorteo y preparación el mismo día |
| D4 | La parada se puede quitar en Ajustes, junto a «Al llegar tu serie»; activada por defecto ([P6](#7-decisiones-del-usuario-16-12-2026)) | Quitarla con la parada abierta: «Continuar» sigue |

### Persistencia e interfaz

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| H1 | Cerrar y reabrir da el mismo plan semanal, maestría, scrims y mejoras que seguir sin cerrar | Cerrar en mitad de un bloque |
| H2 | Carrera guardada antes del plan: migra sin plan semanal (lo decide el coach) y con la maestría del contenido | Esquema v2 |
| U1 | Entrenamiento cabe a 1280×720 con los cinco titulares; foco y campeones con selectores del ui-kit | Plantilla con suplentes |
| U2 | Tooltip de la mejora: coach, Ética, edad y techo con su parte | ES y EN; lector de pantalla |
| U3 | Capturas de Entrenamiento y de la parada; E2E de pedir un scrim, jugarlo y ver la maestría subir | Petición rechazada |

### Bandas (grupo lento)

| # | Comportamiento |
| --- | --- |
| B1 | 10 temporadas con la IA entrenando: la media y el reparto de atributos por edad quedan en las bandas del plan 16; nadie pasa de su techo |
| B2 | La maestría media de los mains no sube ni baja sin límite en 10 temporadas |

## 3. Diseño

### Semana y sesiones

- La semana del juego son 7 días desde el inicio de la temporada. Sesiones = días sin serie oficial del equipo, hasta 5.
- **Foco por jugador:** un área de atributos y hasta dos campeones. «Lo decide el coach» usa el área más baja respecto al pico del jugador y sus mains con menos maestría.
- **Mejora semanal** de cada atributo del área, en punto fijo:

```
mejora = base × sesiones × calidad_coach × ética × edad × (techo − valor) / techo
```

- `calidad_coach` es la del plan 29 (Entrenamiento, Especialidad de rol y Recuperación del coach de su posición). Mental, a la mitad (T4).
- **Techo:** el valor de cada atributo en el pico del jugador según su curva (plan 16) más un margen; entrenar acerca al techo, no lo mueve.

### Maestría

- Estado por (jugador, campeón), entero 0–100, inicial del contenido (los datos reales ya la traen).
- Sube por partida oficial, game de scrim y semana entrenada; baja sin uso desde la cuarta semana, hasta un suelo (la mitad de la inicial).
- Techo: 100 en sus posiciones; fuera de ellas, según Versatilidad. Las naturalezas Especialista y Comodín del [plan 40](40-naturalezas-de-jugador.md) mantienen su efecto; si cambian el ritmo, lo decide su plan.

### Scrims

- **Bloque:** 3 games contra un equipo, un día sin serie. Automáticos (el staff busca rival) o pedidos.
- **Aceptación:** puntuación por nivel parecido, reputación, relación (scrims anteriores) y distancia a una serie oficial entre ambos; umbral fijo, sin azar (C2).
- **Simulación:** el del usuario, con la partida normal y draft del coach o suyo (C4, C7).
- **Registro:** el scrim es una serie con id `scrim:<año>:<n>` y su `match.ended` lleva `kind: "scrim"`; el pliegue de las proyecciones lo salta y sube `PROJECTIONS_VERSION` (C8).

### Hechos y estado

| Hecho | Campos |
| --- | --- |
| `training.planned` | `week`, `player`, `area`, `champions` |
| `training.applied` | `week`, por jugador: mejora por atributo y maestría, con desglose |
| `scrim.requested` / `scrim.answered` | `with`, `day`, `accepted`, `reason` |
| `scrim.played` | `with`, `day`, `games` (compactos, como las series) |

- **`SIM_VERSION`:** sube cuando la partida lee la maestría de la carrera (M6) y cuando la IA entrena; van por la cadena `sim:` tras cerrar la Fase 3.5.

## 4. Troceado

Issues del milestone de la Fase 7, en el tablero. **Espera** = espera al cierre de la 3.5; **`sim:`** = va por la cadena y sube `SIM_VERSION`.

| # | Issue | Tests | Espera |
| --- | --- | --- | --- |
| 1 | [#1642](https://github.com/nbfrodri/riftlegends/issues/1642) `training`: weekly sessions, focus and attribute gains | T1–T7 | La lógica pura no; aplicarla en la carrera, sí |
| 2 | [#1643](https://github.com/nbfrodri/riftlegends/issues/1643) `sim`: career mastery that rises, decays and drives the match | M1–M6 | `sim:` |
| 3 | [#1644](https://github.com/nbfrodri/riftlegends/issues/1644) `scrims`: who can scrim, acceptance and their own series record | C1–C3 | No |
| 4 | [#1489](https://github.com/nbfrodri/riftlegends/issues/1489) `career`: keep scrim games out of the competition stat projections | C8 | No |
| 5 | [#1645](https://github.com/nbfrodri/riftlegends/issues/1645) `scrims`: simulate the user's scrims, their effects and the information both ways | C4–C7 | No; sus efectos llegan con sus pasos `sim:` |
| 6 | [#1646](https://github.com/nbfrodri/riftlegends/issues/1646) `sim`: AI teams train and scrim, with 10-season bands | C9, B1, B2 | `sim:` |
| 7 | [#1096](https://github.com/nbfrodri/riftlegends/issues/1096) `career`: a preparation stop the day before your series | D1–D4 | No |
| 8 | [#1647](https://github.com/nbfrodri/riftlegends/issues/1647) `persistence`: migrate saved careers to training and mastery | H1, H2 | No |
| 9 | [#1648](https://github.com/nbfrodri/riftlegends/issues/1648) `ui`: Training screen, scrims and the preparation stop | U1–U3 | No |
| 10 | [#2250](https://github.com/nbfrodri/riftlegends/issues/2250) `ui`: history of your scrims, apart from the official one | Las del issue | No |

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Microgestión semanal pesada | «Lo decide el coach» por defecto; el usuario solo cambia lo que quiera |
| Atributos que se disparan en 10 temporadas | Techo del plan 16 y B1 en el grupo lento |
| Scrims que alargan el año simulado | La IA no simula sus scrims (P3); C9 lo mide |
| Scrims que cuentan como partidas oficiales | C8 y la marca `kind` |

## 6. Qué cambia en otros planes

- [Plan 16](16-curvas-de-edad.md): recibe la cuota entrenada (T6).
- [Plan 18](18-meta-y-parches.md): `practice` suma los scrims (M22 deja de ser provisional).
- [Plan 42](42-estadisticas-pro.md): el pliegue salta los scrims (C8).
- [Plan 14](14-carrera.md): una parada nueva (D1–D3).
- Ampliación [química con el staff y el manager](21-quimica-con-staff-y-manager.md) (E2, #1775): la mejora semanal se multiplica de ×0,9 a ×1,1 por la confianza del jugador en su coach de posición, con su línea.

## 7. Decisiones del usuario (16-12-2026)

Todas las recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| P1 | ¿A qué nivel se elige qué entrenar? | **Un área de atributos y hasta dos campeones por jugador**, o «Lo decide el coach» |
| P2 | ¿Hay intensidad y carga de trabajo? | **No en esta versión**; se puede añadir con el plan 21 si hace falta |
| P3 | ¿La IA scrimea entre sí? | **Sí, solo con sus efectos**, sin simular los games |
| P4 | ¿Un scrim cuesta entrenamiento? | **Sí**: el bloque ocupa las sesiones de ese día |
| P5 | ¿Se pueden esconder estrategias en un scrim? | **Sí**, con el interruptor «Esconder pockets» por scrim; lo escondido no se practica |
| P6 | ¿Cuándo es la parada de preparación? | **El día antes de tu serie**, solo si hay algo que decidir, y se puede quitar en Ajustes |
