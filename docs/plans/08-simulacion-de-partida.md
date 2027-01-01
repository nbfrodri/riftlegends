# Plan 08 — Simulación de partida v1 y timeline

- **Estado:** hecho (21-11-2026; PR #177, #178, #180–#184, #187 y el del #175). `match.play` sustituye a `game.finish`; `SIM_VERSION` 2. Redactado por Claude con las decisiones del usuario (al final) y el [estudio de DraftSim](../research/draftsim-simulacion.md).
- **Fase:** 2 · Draft rápido completo ([plan general](00-plan-general.md)).
- **Objetivo:** simular un game a partir del draft y de los jugadores. **El ganador sale de lo que pasa en la partida**: nadie decide el resultado de antemano para después contarlo. Todo es determinista y explicable, y sustituye al comando provisional `game.finish`.

## Contexto

- **DraftSim** fijaba la duración antes de jugar y decidía el ganador con una tirada final. Aquí la partida termina cuando cae un nexo.
- **Planes 05, 06 y 07:** RNG por ámbito (`match` = 2), enteros y punto fijo, la serie y el draft ya resueltos (picks y roles).
- **Plan 10:** amplía el contenido con los atributos que pide este plan. Los tests usan el fixture de la IA, ampliado.
- **Minimapa (Fase 9, plan 23):** reproducirá estos mismos hechos, sin volver a simular. Por eso cada evento lleva desde ya su zona del mapa y su segundo. El minimapa interpola el movimiento entre eventos; no hace falta simular posiciones.
- **Fase 7 (plan 21):** moral y química completas.
- **Atributos visibles:** los atributos de cada jugador se mostrarán en su perfil y en el mercado (plan 15) y al pasar el ratón en el draft (plan 09). De los rivales se verá lo que permita el scouting (plan 19). Este plan los define y los usa; la UI llega en esos planes.

## Cómo se le explica al jugador

La partida se juega sola, minuto a minuto, hasta que cae un nexo: nadie decide el ganador de antemano. Cada jugada (línea, gank, pelea, dragón, torre) es una disputa que gana un lado con cierta probabilidad. Esa probabilidad sale de los jugadores vivos y sus atributos, del draft, de la maestría, del oro y de la forma del día. Tú decides antes de empezar: el draft, el reparto de roles y el plan de partida (ritmo, objetivos y riesgo). Ir por delante ayuda, pero no asegura nada: un equipo de late puede remontar y un plan arriesgado puede tirar una ventaja. Quién remata y cuánto daño hace cada uno dependen del rol y del tipo de campeón, como en el pro: un tanque remata poco, un support mago hace más daño que un enchanter y el ADC pesa más cuanto más dura la partida.

| Dónde | Qué ve |
| --- | --- |
| Partida | Reloj con pausa y velocidad (×1, ×4, ×16), ventaja de oro por minuto, torres e inhibidores, fosos con su próximo objetivo y el cara a cara (K/D/A, CS, oro, visión, ulti y hechizos con su recarga) |
| Registro de eventos | Cada jugada con su minuto y «Ventaja por…» o «Desventaja por…», más notas de vivos («Pelearon 4 contra 5»), recursos («Pelearon sin la ulti de su jungla») y mental («Su mid acusó la presión») |
| Resultado | Por jugador: K/D/A, oro, daño, visión, participación y nota de 0 a 100; diferencias por rol y las tres disputas decisivas con su porqué |

Guía: [cómo se decide una partida](../guia/partida.md) y [composiciones](../guia/composiciones.md).

## Lista de tests

### Estructura

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M1 | La misma semilla y el mismo draft dan la misma partida, byte a byte | Golden por semilla |
| M2 | La partida avanza minuto a minuto y termina **solo** cuando cae un nexo | Ningún tope fijo de duración; una salvaguarda en el minuto 70 falla el test |
| M3 | Los hechos respetan las reglas del mapa y cada evento lleva una zona coherente con su tipo (un dragón, en su foso; una torre, en su línea) | No cae un inhibidor sin sus torres, ni un nexo sin un inhibidor y sus dos torres caídas a la vez (vuelven a los 3 minutos, #883); los objetivos salen, reaparecen y se van en su segundo exacto (#904) |
| M4 | Oro, kills, torres y objetivos del estado cuadran con la suma de los hechos | Propiedad sobre miles de partidas |
| M5 | Las estadísticas por jugador salen de los hechos | Kills de un equipo = muertes del otro; participación ≤ 100 % |
| M6 | Cada disputa guarda sus causas con puntos | El «por qué ganó» cita las disputas que más cambiaron la probabilidad |

### Factores (cada uno, a igual resto, empuja en su sentido)

| # | Factor |
| --- | --- |
| F1 | Atributos por área (ver [Atributos de jugador](#atributos-de-jugador)); cada fase y cada disputa usan los suyos |
| F2 | Maestría del jugador con su campeón |
| F3 | Draft: meta, sinergias, counters de línea y fase de poder (un equipo de late gana más partidas largas) |
| F4 | Composición en peleas: daño AD/AP, frontline, engage y peel |
| F5 | Química del equipo y estrategia (3 palancas: ritmo, prioridad de objetivos y riesgo) |
| F6 | Lado azul: ventaja pequeña y configurable |
| F7 | Temple: en games decisivos (último game, eliminación, finales, internacionales) el temple bajo rinde menos y el alto más |
| F8 | Inercia: ganar el game anterior da confianza; perder dos seguidos puede hundir, según la resistencia mental |
| F9 | Experiencia: los veteranos sufren menos la presión en escenarios grandes |
| F10 | Constancia: el jugador irregular tiene más varianza, para bien y para mal |
| F11 | Shotcalling: un líder mejora las decisiones de objetivos y peleas |
| F12 | Adaptación: tras perder un game, el coach que mejor se adapta reduce la ventaja de lo que funcionó |
| F13 | Riesgo: un estilo arriesgado da más remontadas y más ventajas perdidas (throws) |

### Calibración (Monte Carlo, en el CI)

| # | Banda |
| --- | --- |
| K1 | Con una ventaja clara pero no aplastante, el favorito gana entre el 60 y el 75 % (hasta el 78 % en los tres pools de jugadores iguales, [desde #2028](#k1-el-favorito-sin-el-freno-de-las-placas-2028)) |
| K2 | Duración: mediana de 28 a 34 min, con el 90 % entre 22 y 45 |
| K3 | Kills por partida: mediana entre 15 y 30 |
| K4 | Remontadas: con 3.000 de oro total en contra en el minuto 20, se gana entre el 7 y el 15 % (pro 10,1 %; antes de E25, entre el 15 y el 30 % con el oro de los eventos). [Cómo se mide](#k4-con-más-partidas-2186) |
| K5 | Lado azul con equipos iguales: entre el 50 y el 54 % |
| K43 | Objetivos por lado ([#363](#ampliación-09-12-el-lado-del-mapa-favorece-sus-objetivos-363)): la ventaja del azul en larvas, dragón, heraldo y barón, a 4 pp o menos de la del pro |

## Diseño

### Cómo se juega un game

1. **Perfil:** antes de empezar, cada equipo tiene una fuerza por fase (temprana, media y tardía) y por tipo de disputa (línea, jungla, pelea, objetivo y asedio). Sale del draft, los atributos, la maestría y los factores mentales. Todo en punto fijo, con su desglose.
2. **Forma del día:** una tirada por equipo y una por jugador en cada partida, con su propio flujo (minuto 0). La de equipo suma a todas las disputas; la de cada jugador, por su peso en las disputas en las que está vivo ([#770](#constancia-por-jugador-implementada-770-01-12-2026)). Sin ella, decenas de tiradas independientes hacen que el favorito gane siempre; la constancia de cada jugador ensancha o estrecha la suya (F10).
3. **Bucle por minuto.** En cada minuto se resuelven las disputas que tocan: líneas y jungla al principio; dragón, heraldo, barón y elder cuando aparecen; peleas y asedios en el juego medio y tardío.
4. **Disputa:** la probabilidad de ganarla sale del perfil de la fase, el estado (oro, objetivos, buffs) y el estilo de riesgo. Se calcula con una tabla entera de tipo logística, sin `exp`. La tirada usa un flujo propio `deriveSeed(seed, match, game, minuto, disputa)`, así que añadir una disputa no desplaza las demás.
5. **Estado:** cada resultado cambia oro, torres, objetivos, muertes y tiempos de reaparición. El oro pesa menos según avanza la partida (curva de contenido).
6. **Final:** cuando un equipo destruye el nexo, termina la partida. Duración, kills y estadísticas son consecuencias.

### Hechos

| Hecho | Campos principales |
| --- | --- |
| `match.started` | game, lados, perfil resumido por equipo |
| `match.event` | minuto y segundo, tipo (`kill`, `tower`, `dragon`, `herald`, `baron`, `elder`, `fight`, `inhibitor`, `nexus`…), lado, **zona del mapa** (línea, cuadrante de jungla, foso de dragón o barón, base), jugadores implicados y causas (`[{ key, points }]`) |
| `match.ended` | ganador, duración, estadísticas por jugador (K/D/A, oro, daño, participación y nota), las 3 disputas que más pesaron y, desde `SIM_VERSION` 88, las [marcas de las 10:00 y las 15:00, el daño recibido, los guardianes y los primeros objetivos](42-estadisticas-pro.md#32-campos-nuevos-de-matchended-e4-sube-sim_version) (banda K60) |

Estadísticas (`stats.ts`) y «por qué ganó» (`explain.ts`), funciones puras sobre los hechos:

- **Oro:** kill y asistencia, a quien las hizo; el resto del lado (pasivo y objetivos) a partes iguales, y el resto entero al primer rol. La suma de los cinco = oro del lado.
- **Daño** (no está en los hechos, se estima): kill 1.500, asistencia 600, muerte 300, 150 por minuto, y 500 (ganadores) o 250 (perdedores) por cada lucha o asedio.
- **Participación:** (kills + asistencias) / kills del equipo, por 10.000; 0 sin kills.
- **Nota:** escala común por rol, de 0 a 100 con 60 de referencia (ver [Nota por rol](#nota-por-rol-implementada-348-25-11-2026)).
- **Decisivas:** de las disputas que ganó el ganador, las 3 con más `swing` = (10.000 − probabilidad) × peso del tipo. Pesos: lucha, barón y élder 1; asedio 0,7; dragón 0,6; inhibidor 0,5; heraldo y torre 0,4; kill y gank 0,3; línea 0,2; nexo 0. Empate: el evento más temprano.

`game.finish` desaparece: tras los roles, `match.play {}` juega el game entero y emite sus hechos y `game.finished`.

### Atributos de jugador

25 atributos de 0 a 100, cinco por área. Ampliados el 21-11 (#179) y el 02-12 ([plan 34](34-atributos-nuevos.md), #900). Conocimiento de matchups cuenta en la línea desde #906 ([registro](34-atributos-nuevos.md#registro-conocimiento-de-matchups-906)), Presión de línea en el oro de línea y la prioridad desde #907 ([registro](34-atributos-nuevos.md#registro-presión-de-línea-907)) y Escaramuzas en los ganks y las peleas pequeñas desde #908 ([registro](34-atributos-nuevos.md#registro-escaramuzas-908)); Trabajo en equipo lo lee #909 y Ética de trabajo, el plan 20.

| Área | Atributo (clave) | Qué decide |
| --- | --- | --- |
| Línea | Líneas (`lanes`) | Duelos y disputas de línea |
| Línea | Farming (`farming`) | Oro de línea por minuto, aunque no gane duelos |
| Línea | Gestión de oleadas (`waves`) | Presión de oleadas, splitpush y torres sin pelea |
| Línea | Presión de línea (`lanePressure`) | Oro de cada línea ganada y, hasta la siguiente disputa de esa línea, prioridad en ganks, dragón y larvas antes del minuto 14 (plan 34, #907) |
| Línea | Conocimiento de matchups (`matchupKnowledge`) | Cuánto aprovecha un matchup favorable o mitiga uno malo, en su línea; con matchup igualado no cuenta (plan 34, #906) |
| Mapa | Macro (`macro`) | Decisiones de objetivos y rotaciones |
| Mapa | Roaming (`roaming`) | Influencia de mid y support en otras líneas y en los ganks |
| Mapa | Visión (`vision`) | Picks y disputas de objetivos |
| Mapa | Anticipación (`anticipation`) | Leer el mapa y al jungla rival: esquivar ganks y contragankear |
| Mapa | Control de objetivos (`objectiveControl`) | Asegurar y robar dragones y barones |
| Pelea | Peleas en equipo (`teamfight`) | Peleas grandes y asedios |
| Pelea | Mecánicas (`mechanics`) | Duelos y ejecución |
| Pelea | Posicionamiento (`positioning`) | Morir menos en las peleas |
| Pelea | Agresividad (`aggression`) | Más kills a favor y en contra; más varianza (#172) |
| Pelea | Escaramuzas (`skirmishing`) | Ganks y peleas pequeñas (3 o menos vivos en el lado más corto, o en la jungla antes del 20:00): ahí cuenta Escaramuzas en lugar de Peleas en equipo (plan 34, #908) |
| Mental | Temple (`composure`) | Sus disputas en games decisivos y fases con presión (F7; por jugador desde #767) |
| Mental | Resistencia mental (`resilience`) | Sus disputas tras dos derrotas seguidas (F8; por jugador desde #767) |
| Mental | Experiencia (`experience`) | Sus disputas bajo la presión de la fase (F9; por jugador desde #767) |
| Mental | Constancia (`consistency`) | Varianza del jugador (F10; su propia forma del día desde #770) |
| Mental | Concentración (`focus`) | Sus disputas en series largas, desde el game 4 (#173; por jugador desde #767) |
| Equipo | Shotcalling (`shotcalling`) | Decisiones de objetivos y peleas del líder (F11) |
| Equipo | Comunicación (`communication`) | Coordinación de las peleas, objetivos y ganks en los que participa, con eslabón débil por debajo de 50 (#768); suma a la química |
| Equipo | Versatilidad (`versatility`) | Menos penalización con campeones fuera del pool y en flex |
| Equipo | Ética de trabajo (`workEthic`) | Rendimiento y mejora en entrenamientos y scrims (plan 20); no entra en la partida |
| Equipo | Trabajo en equipo (`teamwork`) | Ir a por el objetivo tras ganar una pelea y seguir la estrategia (plan 34) |

Con jugadores reales, los atributos se derivan de estadísticas por rol y liga (plan 11); los mentales se estiman y se pueden ajustar a mano.

### Contenido nuevo (para el plan 10)

- **Jugador:** los 25 atributos de la tabla siguiente, maestría por campeón y si es líder en partida.
- **Equipo:** química (por pares) y estrategia por defecto.
- **Campeón:** CC, movilidad y frontline.
- **Partida:** tiempos de objetivos, economía y constantes de balance como datos, no en el código.

### Dónde vive cada cosa

| Pieza | Ubicación |
| --- | --- |
| Perfil de equipo | `packages/core/match/profile/` |
| Bucle, estado y disputas | `packages/core/match/loop.ts`, `state.ts`, `contests/` |
| Capa mental y de serie | `packages/core/match/mental.ts` |
| Estadísticas y explicación | `packages/core/match/stats.ts`, `explain.ts` |
| Calibración | `packages/core/match/calibration.test.ts` |

## Troceado en issues (Tarea de plan · milestone «Fase 2 — Draft rápido completo»)

| Orden | Issue | Test que lo cierra |
| --- | --- | --- |
| 1 | Contratos de los hechos de partida y del contenido nuevo; fixture ampliado | Tests de esquema |
| 2 | Perfil de equipo por fase y disputa, con desglose | F1–F5 sobre el perfil |
| 3 | Estado y bucle por minuto: líneas y jungla | M1, M2 parcial |
| 4 | Objetivos, torres, inhibidores y nexo | M2, M3 |
| 5 | Peleas, asedios, riesgo, remontadas y throws | F13, K4 |
| 6 | Capa mental y de serie | F6–F12 |
| 7 | Estadísticas por jugador y explicación | M4–M6 |
| 8 | `match.play` en el dispatcher, calibración y golden | K1–K5, M1 |

2 tras 1; 3 tras 2; 4 y 5 tras 3 (en paralelo); 6 tras 2; 7 tras 4 y 5; 8 cierra el plan y sube `SIM_VERSION`.

## Calibración (21-11-2026)

Medida con `calibration/calibration.test.ts`: dos equipos sintéticos medios, semillas fijas (1.000 partidas; 600 para K1) y la capa mental de un game 1.

| Banda | Objetivo | Resultado |
| --- | --- | --- |
| K1 favorito (+10 en todos los atributos) | 60–75 % | 72,2 % |
| K2 duración | mediana 28–34; 90 % entre 22 y 45 | 33 (25–40) |
| K3 kills | mediana 15–30 | 22 |
| K4 remontada con 3.000 de oro en contra al 20 | 15–30 % | 20,9 % |
| K5 lado azul con equipos iguales | 50–54 % | 52,7 % |

Constantes que más mueven las bandas: `EDGE_SCALE` (lo decisiva que es cada disputa), `TEAM_FORM` y `PLAYER_FORM` (forma del día), `TAKE` y `PUSH_FROM` (ritmo de estructuras), `TEMPO_CHANCE` y `EXCHANGE_CHANCE` (peleas) y `rules.blueSide`.

`match.ended.decisive` apunta al evento por su índice entre los `match.event` del game: el handler no conoce las posiciones del registro.

## Riesgos

- **Calibración:** como el resultado no se fija, hay que ajustar las constantes hasta entrar en las bandas K1–K5. Son datos, y los tests K avisan si un cambio las rompe.
- **Snowball:** si la ventaja satura, la partida se vuelve predecible. Lo contrarrestan el peso decreciente del oro, la fase de poder y el riesgo, con causas visibles y sin «comeback bias» oculto.
- **Tiempo de CI:** la calibración simula miles de partidas. Se limita su número y la versión completa corre aparte.

## Decisiones del usuario (21-11-2026)

1. El ganador **sale de la partida**, no al revés.
2. Factores: draft y composición (con sinergias y counters), nivel y forma, química y estrategia, y lado.
3. Factores humanos en la v1: temple, inercia, experiencia y constancia.
4. Factores de juego en la v1: atributos por área, shotcalling, adaptación entre games y riesgo.
5. Partida por fases con eventos; el minimapa, en la Fase 9.
6. Varianza realista: el favorito gana un 60–75 %.
7. Implementa Claude, con subagentes de Claude (Sonnet, medium) para las partes independientes, porque Codex está cerca de su límite.

## Ampliación 23-11: estadísticas por rol y composiciones (#326, #320)

### Lista de tests

| # | Comportamiento | Casos límite |
| --- | --- | --- |
| R1 | El rol, el arquetipo y los atributos cambian quién remata y quién asiste. | Duelo sin asistencia, gank que remata el laner, pelea con varias asistencias y bajas de ambos bandos. Autor y asistentes del mismo lado, sin duplicados ni autoasistencias. |
| R2 | El reparto de daño responde al rol, al arquetipo, al pico de poder y a los minutos jugados. Un apoyo mago supera a uno de utilidad a igual actuación. | Partida corta o sin bajas, cambio de fase y daño de equipo nulo. Daño individual suma el total del equipo, incluidos los restos. |
| R3 | Un apoyo con buena participación, asistencias, visión y pocas muertes puede ser MVP. Objetivos, presión y daño mejoran la nota de los roles correspondientes. | Mismo rendimiento relativo, misma nota en los cinco roles. Sin oportunidades, contribución neutra. Las muertes adicionales empeoran la nota. Límites de 0 y 100. |
| R4 | Con igual draft y semilla, la atribución y el reparto de daño (#326) conservan estado por minuto, ganador, duración, bajas y oro por lado, objetivos, estructuras y orden de eventos. | Comparar con la v2 con #320 y la nueva ventaja de oro desactivados, al excluir atribución individual. El último snapshot y `match.ended` cuadran en KDA y oro. |
| G1 | Cada jugador gana su propio oro (bajas, asistencias, farmeo, parte de objetivos y estructuras, pasivo). El oro del equipo es la **suma** de sus cinco jugadores en el estado, los snapshots y `match.ended`. | Partida sin bajas, baja sin asistentes, oro de línea ganado por el rival, objetivo sin torres, restos por mayores residuos con desempate `ROLES`, oro nunca negativo y log antiguo sin `playerGold`. |
| G2 | La ventaja de oro usa la diferencia **relativa**. A igual diferencia absoluta pesa más con menos oro total (más temprano). Es antisimétrica, monótona y cero con oro igual. | Suma total cero, un solo jugador con todo el oro, diferencia máxima, intercambio de lados y redondeo mitad hacia par. Acotada por el tope en puntos. |
| G3 | El oro por encima del **build completo** de un jugador aporta casi nada a la ventaja. Con todos saturados, la ventaja de oro tiende a cero y deciden objetivos, definitivas y ejecución. | Jugador justo en el umbral y 1 por encima, un equipo saturado y otro no, umbral y desbordamiento cambiados en las reglas, y reparto desigual entre roles (el carry satura antes). |
| V1 | Con atributos iguales, composiciones tempranas, medias y tardías ganan cada una **45–55 %** frente a las otras. Las tempranas ganan partidas más cortas y las tardías, más largas. | Tres parejas y ambos lados, composición sin identidad, mezcla de picos y semillas fijas. |
| V2 | Una composición temprana que no ha convertido su ventaja hacia el minuto 20 pierde fuerza de forma gradual. Si la convirtió, la conserva. | Ventaja justo en el umbral y 1 por debajo, tras el minuto 20, tardía sin efecto y causa visible `earlyFade`. |
| T1 | CC, reparto de daño, rango y rasgos de kit salen de los datos de juego (#340) con reglas fijas. `estimated` solo si faltan datos y queda marcado. | Hechizo sin marca de estado, daño mixto, campeón nuevo sin datos, parche distinto y contenido ficticio sin datos de juego. |
| C7 | Cada cruce da los puntos previstos. El perfil de daño y el control tienen causas propias. `resistVsDamage` solo puntúa en línea. | Triángulo completo, split con respuesta, visión conocida o desconocida, cambios de fase, daño mixto y verdadero neutros, daño físico o mágico concentrado ante primera línea fuerte y carry móvil frente a inmóvil. Cambiar solo `antiAp` o `antiAd` conserva la puntuación de composición. |
| C8 | El mismo detector identifica principal, secundaria o ninguna en IA y partida. A igual resto, concentrar más el daño físico o mágico o reforzar la primera línea rival nunca mejora la valoración de composición del atacante. Invertir bandos invierte los puntos. | Umbral de identidad exacto y justo por debajo, roles flex, empate, draft parcial, cero daño, frontera de daño mixto, tope del factor y tope global con restos. |
| C9 | Con alternativas equivalentes, la IA evita más a menudo un cruce desfavorable al subir de dificultad. | Semillas fijas, picks y bans legales en fearless, misma asignación para explicar y puntuar, réplica a la profundidad del plan 07. Las causas de `ai.decided` suman el total. |
| C10 | El draft y el desglose muestran las identidades, el sentido del cruce y su evidencia, incluida la cuota de daño y la primera línea rival. La ficha muestra los rasgos del campeón. | Cruce neutro, draft parcial, contenido antiguo y tabla alineada en ES y EN. Tests de componente y E2E con «Composición de poke contra engage: desventaja» y «Tu equipo hace casi solo daño mágico y su línea frontal es fuerte» o sus equivalentes en EN. |
| J1 | Cada identidad busca y evita las jugadas de la tabla. Cambiar el plan altera qué se juega, además de la frecuencia. | Primaria y secundaria, rasgos ausentes, plan neutro, fase de escalado y estrategia del coach. |
| J2 | Si los planes chocan, la identidad, la fase, el oro y los objetivos disponibles influyen en qué equipo impone la jugada. | Poke frente a engage en un foso libre, concesión sin pelea, dragón en reaparición, choque por torre lateral y empate simétrico. |
| J3 | Cada nueva jugada emite zona, segundo y causa. Las bajas, el oro, las estructuras y los objetivos cuadran con los hechos. | Defensa exitosa, cazada sin baja, asedio antes de objetivo, dos intentos sobre la misma torre y ninguna jugada tras el nexo. |
| J4 | Los ID y flujos nuevos mantienen estable la secuencia RNG de disputas existentes. El nexo decide cuándo y quién gana. | Activar una disputa nueva sin efecto sobre el estado conserva las tiradas antiguas. Semilla, planes y estado iguales reproducen hechos en Linux y Windows. |
| J5 | El desglose y el minimapa muestran las nuevas jugadas desde los hechos. | Claves i18n ES/EN, causa «Cazaron a su ADC sin visión», segundo exacto y log antiguo sin jugadas nuevas. |
| U1 | Cada campeón aprende, gasta y recupera su definitiva con su recarga **real** del rango que le toca por nivel (6, 11 y 16, #338) y la aceleración de habilidad de sus objetos (#338). | Nivel por debajo del desbloqueo, instante exacto de recuperación, subida de rango durante la recarga, aceleración 0 y alta, redondeo y dos jugadas en el mismo segundo. |
| U2 | Añadir una definitiva disponible a los mismos participantes, a igual resto, nunca reduce su probabilidad de ganar. Engage / wombo obtiene la mayor ventaja por una iniciación lista. | Ambos lados cargados o sin definitivas, cambio de lado, tope de puntos, definitiva de un campeón ajeno a la jugada y captura sin oposición. |
| U3 | Gastar una definitiva abre una ventana en la que el rival busca una pelea u objetivo que encaje con su plan. El ajuste desaparece al recuperarse. | Objetivo en reaparición, escalado que aún cede, recarga propia y rival simultáneas y definitiva aún por aprender. |
| U4 | Los hechos guardan el uso, el nuevo instante de recuperación y las causas. El cara a cara de #337 puede reproducir el mismo estado. | «Pelearon sin la ulti de su jungla» solo si participó y estaba en recarga. Log antiguo, desempate temporal, ES/EN y repetición con la misma semilla. |
| R5 | Goldens de partida y draft con la versión nueva y bandas K1–K15 en verde. | Mismos bytes en Linux y Windows con la misma semilla y contenido. Los hechos de la versión previa siguen siendo legibles. |

### Diseño · Reparto por rol (#326)

Hoy líneas y ganks asignan autores fijos. `fights.ts` sortea autor y un asistente con pesos iguales. `stats.ts` estima daño con KDA, peleas y minutos, reparte el oro restante por igual y calcula la misma nota para todos.

| Pieza | Propuesta |
| --- | --- |
| Atribución | Tras resolver cada disputa, conservar víctima, lado autor, número y orden de bajas. Antes de aplicar y emitir el evento, elegir autores y asistentes sin reemplazo dentro de cada baja (excluir al autor al repartir asistencias). Usar un ámbito nuevo `matchAttribution`, derivado con semilla, game, minuto, disputa, índice de evento e índice de baja. Conservar la secuencia de tiradas de resolución. |
| Pesos iniciales | En orden top, jungla, mid, ADC, apoyo, usar **18 / 22 / 25 / 30 / 5** para remates y **12 / 25 / 17 / 14 / 32** para asistencias. Remate favorece carry, hypercarry y dive, y usa mecánicas y posicionamiento. Asistencia favorece engage, peel y utilidad, y usa comunicación y juego en equipo. Centrar el ajuste de atributos en 50 y acotar cada multiplicador de arquetipo y atributos a 0,75–1,25. En gank, duplicar el peso de remate del jungla dentro de los roles locales. |
| Participantes | Duelo top o mid, solo el laner. Dúo bot, ADC o apoyo, con 0–1 asistencias. Gank, jungla y laner de la zona (también apoyo en bot), con 1–2. Pelea menor, 1–2 asistencias. Pelea de equipo (foso o al menos cuatro bajas en el evento), 2–4, con 3 como valor más probable. En pelea ponderar los cinco roles por lado. Acotar el número a los aliados elegibles y ajustar las probabilidades con K6. |
| Daño a campeones | Mantener por equipo el total que daría la fórmula anterior con los hechos originales. Repartirlo por peso de rol (medias de daño de la tabla), minutos por fase, arquetipo y actuación en peleas. Multiplicar la base de cada minuto por 1,25 en el pico del campeón, 1 en fase adyacente y 0,75 a dos fases, con los cortes actuales en 14 y 26. Poke, carry y participar en peleas aumentan el peso. En apoyo, `poke` con daño principalmente mágico y sin `enchanter` empieza con el doble del peso de utilidad (p. ej. Zyra o Xerath). |
| Oro individual | Ver [Oro por jugador](#diseño--oro-por-jugador-y-ventaja-de-oro-326). El equipo no reparte oro: cada jugador lo gana y el equipo es la suma. Daño y oro comparten acumulador entre snapshots y resultado. |
| Nota | Escala común **0–100**, con **60** para el rendimiento de referencia. Interpolar cada métrica entre P10, media y P90 del rol a 0, 60 y 100 y acotar extremos. Para muertes, invertir el orden de los anclajes y mantener la media en 60. Aplicar los pesos siguientes y redondear una vez. Si una métrica carece de oportunidades, usar 60. El resultado alimenta el MVP y la comparación de la serie. |

#### Atribución implementada y calibrada (#346, 24-11-2026)

Código en `packages/core/match/attribution/`. Ámbito RNG `matchAttribution = 5`, con semilla, game, minuto, disputa, evento y baja. Las tiradas de resolución no cambian (se conservan las dos tiradas antiguas de autor y asistente, descartadas): con las mismas semillas, ganador, duración, bajas, víctimas, oro por lado y probabilidades quedan idénticos a la v4. `SIM_VERSION` 5.

| Pieza | Valor final (K6 en verde en los dos pools) |
| --- | --- |
| Peso de remate (top, jungla, mid, ADC, apoyo) | 18 / 16 / 25 / 32 / 5 |
| Peso de asistencia | 12 / 25 / 55 / 60 / 400 |
| Factores | Arquetipo 0,75 / 1 / 1,25 (remate: `carry`, `hypercarry`, `dive` suben; `utility`, `peel` bajan. Asistencia: `engage`, `peel`, `utility` suben; `carry`, `hypercarry` bajan). Atributos: mecánicas y posicionamiento (remate), comunicación y pelea de equipo (asistencia), 3 milésimas por punto sobre 50, tope 0,75–1,25 |
| Asistencias por tipo | Duelo top o mid, 0. Dúo bot, 0–1 (95 % una). Gank, 1–2 (80 % dos). Pelea menor, 1–2 (80 % dos). Pelea de equipo (foso o 4+ bajas), 2–4 (5 / 30 / 65 %) |
| Gank | El jungla pesa igual que en pelea: duplicarlo dejaba su cuota de bajas 8 pp sobre el pro |

Los pesos de asistencia salen muy por encima de los iniciales porque cada baja ya reparte 2–4 asistentes entre cuatro aliados: solo un peso muy alto hace que el apoyo participe en casi todas, como en el pro (KP 74 %). El oro del evento no cambia con el número de asistentes: una baja con otro jugador paga una sola bolsa y `stats.ts` la divide entre los asistentes (el primero recibe el resto).

Las referencias de bajas, KP y daño salen de la tabla de competición. Para asistencias y muertes, usar el mismo snapshot y método con cifras por 30 minutos (`stat × 1800 / lengthSeconds`). El usuario aprobó los pesos de la nota el 23-11-2026. Objetivos y presión son estimaciones de la simulación; la visión, una puntuación simulada (#499).

| Rol | Peso de la nota (%) | Señal específica |
| --- | --- | --- |
| Top | Daño 40, presión 35, muertes 25 | Proporción de disputas de línea top ganadas y torres top tomadas sobre las disputadas. |
| Jungla | KP 40, objetivos 32, muertes 18, visión 10 (usuario, 25-11) | Proporción de dragones, heraldos, barones y elders obtenidos sobre los resueltos. |
| Mid / ADC | Daño 45, bajas 30, muertes 25 | Cuotas de daño y bajas del equipo. |
| Apoyo | KP 35, asistencias 25, muertes 20, visión 20 | Puntuación de visión simulada con el atributo `vision` y las disputas de jungla y fosos ganadas (#499). |

Objetivos y presión tienen anclajes de 0, 50 y 100 % de éxitos. En visión, promediar el atributo (0–100) y el porcentaje de disputas ganadas para usar los mismos anclajes. Sin disputas, la contribución de visión es neutra.

#### Nota por rol implementada (#348, 25-11-2026)

Código en `packages/core/match/rating.ts`; `stats.ts` le pasa las métricas. `SIM_VERSION` 11 (solo cambia `rating` de `match.ended`).

| Pieza | Valor |
| --- | --- |
| Métricas | Cuota de daño y de bajas del equipo, KP, asistencias y muertes por 30 min (`stat × 1800 / segundos`), y tasas de éxito: presión (disputas y torres de la línea top ganadas), objetivos (dragón, heraldo, barón y elder) y visión (disputas en jungla y fosos). Sin oportunidades, la métrica vale 60 |
| Pesos | Los aprobados el 23-11, en `WEIGHTS` (suman 100 por rol) |
| Escala | Lineal por tramos: P10 a 0, referencia a 60, P90 a 100, acotada; en muertes el eje se invierte. Un solo redondeo (mitad a par) al final |
| Desglose | `rate` devuelve cada parte con valor, nota (centésimas) y peso |
| Anclajes | P10 y P90 del pro (Leaguepedia). La **referencia** (el 60) no es la media del pro: la escala es cóncava (más margen por encima que por debajo), así que con la media la nota media sale 54–56. Se fija donde la media de la simulación puntúa 60 (800 partidas, pool real y de control), y para muertes y asistencias de apoyo se parte de lo que juega la simulación |

#### Visión simulada (#499, 25-11-2026)

`playerStats` suma `vision` (puntuación de visión de la partida, entero) a cada línea de `match.ended`; `SIM_VERSION` 13. Sin tiradas nuevas: sale del rol, el atributo `vision`, la duración y las disputas ganadas.

| Pieza | Valor |
| --- | --- |
| Base por 30 min | La media pro (Leaguepedia, 4.756 líneas, `VisionScore × 1800 / segundos`): top 40, jungla 54, mid 40, ADC 40, apoyo 127 |
| Atributo | ±0,5 % por punto de `vision` sobre 71, la media de los jugadores reales (66 hasta [#540](#primera-sangre-bajas-en-solitario-shutdowns-aces-y-rachas-540-1672)); los sintéticos de test tienen 60. Una pendiente mayor separaba demasiado el pool de control del real en K8 |
| Disputas | La cuota de disputas de jungla y fosos ganadas por el equipo mueve la puntuación entre −10 % y +10 % (neutra sin disputas) |
| Nota | El apoyo pondera la visión (20 %, pesos aprobados el 23-11): usa la puntuación por 30 min con anclajes P10 103, referencia 127 (media pro) y P90 151. Sustituye a la cuota de disputas. La jungla también la pondera desde el 25-11 por decisión del usuario (pesos KP 40, objetivos 32, muertes 18, visión 10; anclajes P10 40, referencia 54 y P90 69 del pro) |

| K17 (1.000 partidas, pool real) | Top | Jungla | Mid | ADC | Apoyo |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pro, media (P10–P90) | 40,3 (28,9–52,3) | 54,2 (39,9–69,2) | 40,3 (27,8–53,3) | 40,4 (27,1–54,5) | 126,6 (103–150,5) |
| Simulación, media | 40,6 | 55,3 | 40,4 | 40,6 | 131,5 |

K17: media a 8 % o menos de la pro y P10–P90 dentro del rango pro (la simulación es más estrecha: el atributo no recoge toda la variación de un jugador entre partidas). K8 (antes 59,4–60,8 en todos los roles): apoyo control 57,0, empaquetado 57,2, campeones reales 57,3, real 61,5; jungla 58,4 / 58,4 / 58,5 / 60,3; distancia máxima 4,5 (entre 57,0 y 61,5 es en el pool real; en control 3,4).

| K8 (media por rol, 1.000 partidas) | Top | Jungla | Mid | ADC | Apoyo | Distancia |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Antes, ficticio (control) | 75,0 | 88,4 | 80,6 | 82,0 | 84,8 | 13,4 |
| Antes, real | 75,7 | 89,2 | 81,4 | 83,1 | 85,3 | 13,4 |
| Después, ficticio (control) | 60,3 | 59,4 | 60,4 | 59,5 | 59,4 | 1,0 |
| Después, real | 59,9 | 60,3 | 59,6 | 60,5 | 60,4 | 0,9 |

K8 pasa en los cuatro pools (control, empaquetado, campeones reales y real), con distancia máxima de 1,3.

Hallazgo para K6: en la simulación jungla y apoyo mueren unas 1,3 veces por 30 min, frente a 2,9 y 2,8 del pro; no hay banda de muertes por rol.

### Diseño · Oro por jugador y ventaja de oro (#326)

Hoy el oro es **por equipo** y se reparte después. Pasa a ser **por jugador**: cada uno lo gana y el oro del equipo es la suma.

| Fuente | Quién cobra | Regla inicial (se ajusta con K7) |
| --- | --- | --- |
| Baja | Autor | Recompensa de la baja (`rules.json`). |
| Asistencia | Asistentes | Una bolsa por baja, dividida entre los asistentes. |
| Farmeo de línea | Laner | Base por minuto por rol (pesos derivados de la tabla de oro) más el oro ganado en las disputas de su línea. Top: top. Mid: mid. Bot: 80 % ADC y 20 % apoyo. |
| Farmeo de jungla | Jungla | Base por minuto de campamentos. |
| Objetivos | Los cinco | Dragón, heraldo, elder y barón se reparten a partes iguales entre los cinco. |
| Estructuras | Roles de la línea y los cinco | Torre: 50 % a los roles de su línea y 50 % a partes iguales. Inhibidor y nexo: a partes iguales. |
| Pasivo | Los cinco | Por minuto, a partes iguales. |

- **Hechos.** `event.gold` por lado sigue siendo la suma pagada en el evento. Se añade el dato opcional `playerGold` por rol. En un log antiguo sin él se usa el reparto previo.
- **Estado.** `MatchState` guarda el oro de cada jugador y `state[side].gold` se deriva de la suma. Los restos van a los mayores residuos, con desempate por `ROLES`.
- **Bandas por rol.** Se mantienen las cuotas de oro de la [tabla de competición](#bandas-observadas-en-competición) (K7).

#### Ventaja de oro relativa con saturación

Hoy: `diferencia absoluta × 40`, ponderada 100 / 85 / 70 / 55 % en los minutos 0 / 15 / 25 / 35 (`rules.goldWeight`, retirada). Pasa a la **ventaja relativa**, con saturación por jugador. Todo en punto fijo (escala 10.000, redondeo mitad hacia par, [plan 05](../plans/05-rng-determinismo.md)).

| Paso | Fórmula |
| --- | --- |
| Oro útil por jugador | `útil = min(oro, F) + mul(max(oro − F, 0), O)` |
| Oro útil del lado | `E = Σ útil` de sus cinco jugadores |
| Ventaja relativa | `ventaja = div(E_azul − E_rojo, E_azul + E_rojo)`, entre −10.000 y 10.000. Cero si la suma es 0 |
| Puntos | `oro = clamp(mul(ventaja, P), −T, T)`, en la causa `gold` |

| Regla (`rules.json`) | Inicial | Significado |
| --- | ---: | --- |
| `fullBuildGold` (F) | 17.000 | Oro aproximado de un build completo por jugador. Se afina con los precios de #338. |
| `goldOverflow` (O) | 1.000 (10 %) | Parte que aporta el oro por encima de F. |
| `goldLeadPoints` (P) | 3.400.000 | Puntos por ventaja relativa completa. Equivale a 340 por cada punto fijo de ventaja. Desde #1926, [un valor por disputa](#el-oro-pesa-según-la-disputa-y-quien-queda-con-más-vivos-caza-1926). |
| `goldMaxPoints` (T) | 250.000 | Tope de la causa `gold` (25 puntos). |

- **Se retira** `goldWeight`: la saturación sustituye al peso por minuto. Una ventaja temprana pesa mucho más (menos oro total) y la tardía pesa poco (jugadores completos). Ya deciden objetivos, definitivas y ejecución.
- **Implementado (#353).** `contests/gold.ts` (`usefulGold`, `goldLead`). El oro por jugador entra en el estado (`paid`, lo que pagan los eventos; el pasivo se suma al vuelo con `farmed`) con el mismo reparto que las estadísticas (`paidByRole`). `fullBuildGold` es una constante ajustable (17.000): **no usa los precios de #338**, que aún no existen. `goldLeadPoints` y `goldMaxPoints` quedan como en la tabla; K4 sigue en banda sin tocarlos.
- **Economía recalibrada con K16.** Con los ingresos anteriores el ganador acababa con una mediana de 2.800 de ventaja y el oro total (155.000) estaba muy por encima del pro (123.000). Ahora `passive` 1.000, `kill` 100, `assist` 50, `tower` 1.900, `inhibitor` 950, `dragon` 400, `herald` 500, `baron` 1.500 y `elder` 400; `FARM_SHARE` pasa a top 1.738, jungla 2.456, mid 1.874, ADC 2.662 y apoyo 1.270 para mantener K7. El oro de torre e inhibidor hace de proxy de la presión de mapa que un pro gana al hundir al rival. `goldLeadPoints` baja a 300.000 y `blueSide` a 45.000 (K4 y K5).
- **Cambio estructural (decisión del usuario, 24-11).** Con solo el oro, el 12–14 % de los ganadores acababa por detrás: en esas partidas ambos equipos perdían ~10 torres y ganaba quien tiraba antes el nexo. Se probó que las torres caídas recorten el ingreso pasivo del que las pierde (`towerDenial`): **no cambia nada** (3,3 % con y sin recorte), así que se descartó. Lo que sí funciona: en la disputa de asedio, cada torre del nexo caída o inhibidor abierto del rival suma **1.300.000 puntos fijos** a quien lo abrió (causa `structures`, visible en el desglose). Una base abierta decide la partida. Con eso `TAKE` baja de 3.500 a 2.700 para mantener la duración y la participación de K6.
- **Resultado.** Ganadores por detrás 3,9–4,9 %, P10 de la ventaja +3.600, mediana 12.000, P90 18.900; oro total 113.700. K4 baja a 17–18 % y K1 sigue en 72 %.
- **K16 desde el snapshot.** El snapshot trae el oro final por jugador, el ganador y la duración, pero no la serie por minuto: la banda mide el oro **al final**, no la ventaja máxima. Es más alta que el 6.000–9.000 estimado antes (mediana real 10.557).
- **`SIM_VERSION`** sube al aplicar este cambio, con goldens regenerados.

```sh
TMPDIR=/home/phobos/.cache/rift-tmp jq -c -s '
  def pct($v; $p): $v[($v|length) * $p | floor];
  [.[].games[] | . as $game
    | select($game.winner != null and $game.lengthSeconds != null)
    | ($game.lines | group_by(.team)) as $teams
    | select(($teams|length) == 2 and all($teams[][]; .gold != null)
        and any($teams[]; .[0].team == $game.winner))
    | {minutes: ($game.lengthSeconds / 60),
       won: ([$teams[] | select(.[0].team == $game.winner)][0] | map(.gold) | add),
       lost: ([$teams[] | select(.[0].team != $game.winner)][0] | map(.gold) | add)}
    | {minutes, total: (.won + .lost), lead: (.won - .lost)}] as $g
  | ([$g[] | select(.minutes >= 30 and .minutes <= 34)]) as $mid
  | {games: ($g | length),
     lead: ([$g[].lead] | sort | [pct(.; 0.1), pct(.; 0.5), pct(.; 0.9)]),
     behind: (([$g[] | select(.lead < 0)] | length) / ($g | length)),
     mid: ($mid | length),
     midTotal: ([$mid[].total] | sort | [pct(.; 0.1), pct(.; 0.5), pct(.; 0.9)]),
     midLead: ([$mid[].lead] | sort | [pct(.; 0.1), pct(.; 0.5), pct(.; 0.9)])}
' packages/core/content/real/{cblol,lck,lcp,lcs,lec,lpl}.json
```

#### Oro y daño por rol implementados (#347, 24-11-2026)

Código en `packages/core/match/economy.ts`, usado por `stats.ts` (estadísticas finales y snapshots). `SIM_VERSION` 6: ganador, duración, bajas y oro por lado no cambian; cambian el oro y el daño por jugador.

- **Oro.** El oro de cada jugador sale de los hechos, sin tiradas nuevas: bajas y asistencias como antes; el oro de un duelo de línea, al laner (bot: 80 % ADC, 20 % apoyo); una torre de línea, mitad a los roles de su línea y mitad a los cinco; objetivos, inhibidores y el resto, a los cinco. El pasivo se reparte por rol (top 19,5 %, jungla 21 %, mid 20,5 %, ADC 25,5 %, apoyo 13,5 %), calibrado con K7. Los restos van a los mayores residuos, con desempate por `ROLES`. La suma de los cinco es el oro del lado en cada snapshot.
- **Daño.** El total del equipo es el de la fórmula anterior; se reparte 90 % por la cuota de daño de su rol (tabla de competición) y 10 % por lo que hizo cada jugador (bajas, asistencias, peleas).
- **K7 (1.000 partidas por pool).** Oro por rol: media a ≤ 1,5 pp del pro y P10/P90 a ≤ 2 pp; apoyo entre 13 y 15 % y siempre por debajo del ADC. Daño por rol: media a ≤ 2 pp. Los extremos de daño (P10/P90 a 4 pp) no se cumplen: la simulación no tiene la dispersión de un pro, y se quedan sin banda.
- **Pendiente.** El dato `playerGold` en los hechos (el oro por jugador se deriva de los hechos, así que los logs antiguos se leen igual); el CS del snapshot sigue siendo cosmético. El arquetipo y la duración del daño, en la sección siguiente (#326).

#### Bajas y daño por tipo de campeón (#326, 08-12-2026)

Precisión del usuario del 23-11: el campeón pesa tanto como el rol. Un tanque remata poco y hace poco daño aunque juegue top; un asesino remata mucho. Las cifras salen del snapshot de Leaguepedia (las mismas 4.756 líneas por rol de la [tabla de competición](#bandas-observadas-en-competición)), no de ajustar la simulación.

**Tipo de campeón.** Cada campeón tiene un solo tipo, por este orden: `enchanter` (daño `utility` o rasgo `enchanter`), `tank` (arquetipo tanque), `carry` (`carry` o `hypercarry`), `engage`, `mage` (daño mágico) y `assassin` (el resto: luchadores y asesinos). Una celda rol y tipo con menos de **100 líneas** pro usa la media del rol. Motivo: la cuota de una línea varía hasta 16,9 pp en bajas y 6,4 pp en daño (desviación típica), así que con 100 líneas el error típico de la media de la celda es como mucho 1,7 y 0,64 pp, menos de la mitad de las bandas (3,5 y 2 pp). La celda más pequeña que se usa tiene 141 líneas y la mayor que se descarta, 84 (ADC mago): cualquier corte entre 85 y 141 da las mismas celdas. Las bandas por tipo piden también 100 filas en la muestra, contando para las bajas solo los equipos con alguna baja, que son los que entran en la media.

| Rol | Tipo | Líneas | Bajas % | Daño % |
| --- | --- | ---: | ---: | ---: |
| Top | tank / carry / engage / mage / assassin | 1.160 / 188 / 1.157 / 251 / 2.000 | 13,54 / 23,77 / 18,65 / 22,18 / 19,78 | 18,53 / 23,76 / 24,98 / 25,46 / 23,02 |
| Jungla | tank / engage / assassin | 1.197 / 995 / 2.518 | 17,32 / 22,49 / 25,13 | 16,18 / 14,78 / 17,71 |
| Mid | tank / carry / engage / mage / assassin | 212 / 1.551 / 731 / 1.993 / 269 | 14,77 / 24,40 / 21,75 / 27,82 / 22,84 | 19,38 / 25,59 / 24,93 / 24,77 / 22,54 |
| ADC | carry | 4.612 | 29,17 | 28,22 |
| Apoyo | enchanter / tank / engage / mage / assassin | 1.172 / 1.463 / 1.050 / 928 / 141 | 3,54 / 4,06 / 6,78 / 5,89 / 12,31 | 6,68 / 6,16 / 10,18 / 9,25 / 10,18 |

**Duración.** El ADC escala: su cuota de daño sube con la partida y la del resto baja. Regresión de la cuota sobre la duración (media 1.959 s), en centésimas de punto por cada 10 minutos: top −137, jungla −51, mid −38, ADC +320, apoyo −95. Entre partidas de menos de 28 min y de 34 o más, el pro cambia: top −1,57 pp, jungla −0,76, mid −0,30, ADC +4,08 y apoyo −1,45.

**Curva de poder: sin efecto medible.** Con la etiqueta `power` (temprano, medio, tardío), la cuota de daño de cada grupo cae o sube igual con la duración; por ejemplo, en top los tempranos pasan de 23,49 a 22,59 % y los tardíos de 22,14 a 21,02 % entre partidas de menos de 28 min y de 33 o más. No hay dato que sostenga los multiplicadores 1,25 / 0,75 por fase del diseño inicial, así que no se aplican. La duración pesa por rol, como mide el pro.

| Pieza | Diseño |
| --- | --- |
| Remate | El factor de arquetipo de remate (0,75 / 1 / 1,25) pasa a ser el del tipo: cuota pro de bajas del tipo entre la del rol (top tanque 0,74; apoyo asesino 2,40). Los atributos y el peso de asistencia no cambian. Como cambia quién cobra cada baja, cambian el oro por jugador, la ventaja de oro y las rachas: sube `SIM_VERSION` y se recalibran todas las bandas |
| Base de remate | El factor de tipo vale 1 de media en el pro; el de arquetipo no (top 1,048, jungla 1,195, mid 1,045, ADC 1,192, apoyo 0,830, media pro por rol). La base de cada rol se multiplica por esa media para conservar el reparto entre roles ya calibrado con K6, y pasa a décimas: 377 / 406 / 523 / 763 / 83 |
| Remate en duelo | En un duelo de top o mid solo puede rematar el laner, así que el peso no cuenta. La probabilidad de que una línea ganada acabe en baja (25 %) se multiplica por el factor de tipo del ganador: un tanque top remata en el 18,5 % de sus líneas ganadas. La tirada es la misma, así que la secuencia de azar no cambia |
| Daño | El 90 % del total del equipo se reparte por la cuota pro del rol y tipo, movida por la duración (pendiente del rol, con la duración acotada a P5–P95 del pro: 1.501–2.553 s); el 10 % sigue a lo que hizo cada jugador. El total del equipo no cambia. Solo cambian `damage` y `rating` de `match.ended`: el daño no decide disputas |
| Sin azar nuevo | El tipo sale de los datos del campeón; ninguna tirada nueva |
| Nota | Los pesos y los anclajes P10 y P90 no cambian aquí (los de muertes de jungla y apoyo pasan a los pro en [#1227](#víctimas-de-peleas-y-ganks-por-rol-1227-10-12-2026)). La referencia (el 60) de las métricas que este cambio mueve en el pool real se vuelve a fijar con el método de #348, aprobado por el usuario el 08-12 (donde la media de la simulación puntúa 60; 800 partidas de los pools real y de control): daño del ADC 2.615 (antes 2.740), bajas del mid 1.789 (antes 2.035) y del ADC 2.598 (antes 2.570). El daño de top y mid no se mueve en el pool real y conserva su referencia |
| Pool de control | Todos sus campeones son `carry`, así que su top se juzga por tipo (decisión del usuario, 22-12, #1255 y #1811): K6 lo compara con los **188 tops carry** del pro, en el test y en el informe, con los límites de siempre. Cuota de bajas media 23,77 % (P10–P90 5,00–41,67); participación 53,63 % (30,00–76,92). Son las mismas líneas de Leaguepedia que el resto de la tabla; todo el rol da 18,27 (0–35,71) y 51,84 (27,27–75,00) |

**Bandas nuevas (1.000 partidas por pool, solo pools con campeones reales):**

| Banda | Comprobación |
| --- | --- |
| K6 por tipo | En cada celda con al menos 100 líneas pro y 100 en la muestra, la cuota media de bajas a ≤ 3,5 pp del pro (la tolerancia de K6 por rol) |
| K7 por tipo | Igual con la cuota de daño, a ≤ 2 pp (la de K7 por rol). El apoyo mago hace más daño que el enchanter |
| K7 duración | Por rol, la diferencia de cuota de daño entre partidas de 34 min o más y de menos de 28, a ≤ 1,5 pp de la del pro |
| Apoyo y ADC | En cada pool, de media el apoyo remata menos y hace menos daño que el ADC; los pesos lo garantizan para cualquier tipo, atributos y duración (test de propiedades) |

**Resultado (`SIM_VERSION` 34, 1.000 partidas por pool).** Todas las bandas por tipo y de duración en verde en los pools real y de campeones reales; K6, K7 y K8 por rol siguen en verde en los cuatro pools, salvo la media y el P10 de bajas del top en el de control (fallo esperado, ver arriba). Tras traer #905 (`SIM_VERSION` 35), la calibración completa da el mismo veredicto en cada banda; el único fallo esperado nuevo es el del anciano de #905. Pool real, antes → después (pro), medido con la 34:

| Celda | Bajas % | Daño % |
| --- | --- | --- |
| Top tanque | 18,38 → 15,72 (13,54) | 22,21 → 19,47 (18,53) |
| Top carry | 22,02 → 23,13 (23,77) | 22,27 → 23,43 (23,76) |
| Jungla engage | 22,47 → 21,71 (22,49) | 17,12 → 15,75 (14,78) |
| Mid tanque | 21,43 → 16,62 (14,77) | 24,26 → 20,41 (19,38) |
| Mid mago | 24,49 → 25,78 (27,82) | 24,33 → 24,52 (24,77) |
| Apoyo enchanter | 3,53 → 2,54 (3,54) | 8,85 → 8,00 (6,68) |
| Apoyo mago | 4,16 → 3,94 (5,89) | 8,86 → 10,27 (9,25) |
| Apoyo engage | 3,68 → 4,19 (6,78) | 8,85 → 11,01 (10,18) |

Daño de 34 min o más menos el de menos de 28 (pool real): top −0,03 → −1,59 (pro −1,57), jungla −0,04 → −0,56 (−0,76), mid −0,04 → −0,24 (−0,30), ADC +0,03 → +3,50 (+4,08), apoyo +0,08 → −1,10 (−1,45). Nota media por rol (K8, pool real): top 57,1 → 56,4, jungla 58,9 → 58,8, mid 57,1 → 57,2, ADC 57,3 → 58,1, apoyo 60,7 → 60,6.

```sh
# Cuota de bajas y daño por rol y tipo (desde la raíz, con jq).
TMPDIR=/home/phobos/.cache/rift-tmp jq -n --slurpfile champs packages/core/content/real/champions/champions.json '
  def norm: ascii_downcase | gsub("[^a-z]"; "");
  def class: if (.kit // [] | index("enchanter")) or .damage == "utility" then "enchanter"
    elif (.archetypes | index("tank")) then "tank"
    elif (.archetypes | index("carry")) or (.archetypes | index("hypercarry")) then "carry"
    elif (.archetypes | index("engage")) then "engage"
    elif .damage == "magic" then "mage" else "assassin" end;
  ($champs[0] | map({key: (.name | norm), value: class}) | from_entries) as $cls
  | [inputs.games[] | (.lines | group_by(.team)) as $teams
    | select(($teams|length)==2 and all($teams[]; (map(.role)|sort)==["bot","jungle","mid","support","top"]))
    | $teams[] | (map(.kills)|add) as $k | (map(.damageToChampions)|add) as $d
    | .[] | {role, class: $cls[.champion | norm], kill: (if $k > 0 then .kills / $k else null end), damage: (.damageToChampions / $d)}]
  | group_by(.role)[] | .[0].role as $role
  | group_by(.class) | map({role: $role, class: .[0].class, n: length,
      kill: ([.[].kill | select(. != null)] | add / length * 10000 | round),
      damage: ([.[].damage] | add / length * 10000 | round)})[]
' packages/core/content/real/{cblol,lck,lcp,lcs,lec,lpl}.json

# Pendiente de la cuota de daño sobre la duración, por 10 minutos.
TMPDIR=/home/phobos/.cache/rift-tmp jq -s '
  [.[].games[] | select(.lengthSeconds != null) | .lengthSeconds as $s | (.lines | group_by(.team)) as $teams
    | select(($teams|length)==2 and all($teams[]; (map(.role)|sort)==["bot","jungle","mid","support","top"]))
    | $teams[] | (map(.damageToChampions)|add) as $d
    | .[] | {role, s: $s, y: (.damageToChampions / $d * 10000)}]
  | group_by(.role) | map(.[0].role as $role | length as $n
    | (map(.s)|add/$n) as $ms | (map(.y)|add/$n) as $my
    | {role: $role, meanSeconds: ($ms|round), mean: ($my|round),
       per10min: ((map((.s - $ms) * (.y - $my))|add) / (map((.s - $ms) * (.s - $ms))|add) * 600 | round)})
' packages/core/content/real/{cblol,lck,lcp,lcs,lec,lpl}.json
```

#### Daño por minuto por rol (#1132, 09-12-2026)

Pedido por el usuario el 07-12; diseño, banda K47 y sus pools aprobados el 09-12. El daño por minuto (DPM) del sim se alejaba del pro en dos cosas: el support hacía un 14 % de más y la dispersión de todos los roles era estrecha. Dos causas: el 10 % «por actuación» del reparto arrastraba cada cuota hacia el 20 % (más al support, menos al ADC), y el daño del equipo bajaba con la duración (2.655 por minuto en partidas de menos de 25 min y 2.279 en las de más de 38; el pro, de 2.515 a 2.945), porque casi todo salía de las bajas y las peleas.

Todo sale del mismo snapshot de Leaguepedia (4.756 equipos de seis ligas, 2026), sin ajustar a la semilla:

| Pieza | Diseño |
| --- | --- |
| Daño del equipo | Regresión pro por mínimos cuadrados sobre el marcador: 360,69 por minuto + 36,847 por minuto² + 1.443 por baja + 468 por muerte + 278 por asistencia. Explica el 56 % de la varianza del DPM del equipo y su subida con la duración. Sustituye a la fórmula anterior (bajas, asistencias, muertes, peleas y 150 por minuto y jugador) |
| Día del equipo | Lo que el marcador no explica (composición, el día) va del −18,7 % al +19,8 % (P10–P90). Lo pone la tirada de forma del equipo (`Form.team`): ±24,08 % en el borde de la tirada |
| Reparto | La cuota de cada jugador es el peso de su rol y tipo (#326) por su **actuación**, y se normaliza para que la suma sea el daño del equipo. Sustituye al 90 / 10 de #347 |
| Actuación | 1 + pendiente de bajas × (su cuota de bajas − la pro de su rol y tipo) + pendiente de asistencias × (sus asistencias por baja del equipo − la pro de su rol y tipo) + el día. Pendientes del mismo ajuste por rol: bajas 0,63 / 0,84 / 0,64 / 0,62 / 0,91 y asistencias 0,25 / 0,25 / 0,28 / 0,24 / 0,07 (top, jungla, mid, ADC, support). Nunca baja del 10 % (la línea pro más baja hace el 13,5 % de lo esperado) |
| Día del jugador | Bajas y asistencias explican solo el 6–20 % de la varianza de la cuota pro; el resto (campeón, matchup, el día) va del −24 al −33 % al +25 a +37 % según el rol. Lo pone la tirada de forma de cada jugador (#770), ya ensanchada o estrechada por su constancia. Cada factor (de 0,49 a 0,58 en el borde de una tirada normal) da ese P10–P90 a la cuota ya normalizada, con las tiradas de los titulares reales del rol (constancia media 72) |
| Asistencias por tipo | La pro de cada rol y tipo, como las bajas: un mid tanque asiste en el 52 % de las bajas y uno mago en el 37 %. Con la media del rol, el tanque contaba dos veces lo que ya trae su cuota |
| Sin azar nuevo | Las dos tiradas de forma ya existían; el daño no decide disputas. Solo cambian `damage` y `rating` de `match.ended` |
| Nota | Con la cuota más abierta, la escala cóncava baja la media: las referencias del daño de top, mid y ADC se vuelven a fijar con el método de #348 (800 partidas de los pools real y de control, en `SIM_VERSION` 36): 2.175 (`main`: 2.252), 2.275 (2.430) y 2.412 (2.614). No se refijan en la 44, sobre #1197 y #410: el usuario aprobó el 10-12 no refijar la nota, y K8 queda a ≤ 5 en los cuatro pools |

**Banda nueva K47** (1.000 partidas por pool, pools real y de campeones reales, como las bandas por tipo: el pro es el de sus tipos y los demás pools draftean campeones ficticios): por rol, la mediana del DPM a ≤ 5 % del pro y P10 y P90 a ≤ 10 %. Desde el 25-12 el pro se pesa por los tipos de campeón del pool ([abajo](#k47-con-los-tipos-de-campeón-del-pool-2027)).

| DPM P10 / mediana / P90 | Top | Jungla | Mid | ADC | Support |
| --- | --- | --- | --- | --- | --- |
| Pro | 347 / 590 / 876 | 248 / 428 / 686 | 410 / 640 / 935 | 454 / 732 / 1.104 | 112 / 195 / 334 |
| Antes, pool real (`SIM_VERSION` 35) | 399 / 554 / 760 | 315 / 431 / 577 | 442 / 608 / 816 | 498 / 677 / 894 | 153 / 225 / 320 |
| Después, pool real | 376 / 596 / 856 | 261 / 427 / 653 | 414 / 631 / 922 | 463 / 707 / 1.033 | 116 / 202 / 326 |

Desviación frente al pro, P10 / mediana / P90, en el pool real: top +8,4 / +1,0 / −2,3 %; jungla +5,2 / −0,2 / −4,8; mid +1,0 / −1,4 / −1,4; ADC +2,0 / −3,4 / −6,4; support +3,6 / +3,6 / −2,4. En el de campeones reales, todo a ≤ 5,4 %. El DPM del equipo queda en 1.978 / 2.613 / 3.375 (pro 1.909 / 2.658 / 3.478) y sube con la duración: 2.474 de mediana en partidas de menos de 25 min y 2.881 en las de más de 38. El support ya no hace más daño que el pro: su cuota media es del 7,7 % (pro 7,9 %; antes 8,7 %).

El resto de la calibración da el mismo veredicto que antes (4.000 partidas en las bandas cercanas al límite): el daño no decide disputas, así que ganador, duración, bajas, oro y objetivos no cambian. K7 por rol y por tipo, K7 duración y K8 siguen en verde en los cuatro pools.

**Sobre #1197 y #410** (`SIM_VERSION` 44; 1.000 partidas, bloque 0). Las referencias del daño de top, mid y ADC son las de #1132; el resto, las de #410 (sin refijar, decisión del usuario del 10-12). DPM P10 / mediana / P90:

| Pool | Top | Jungla | Mid | ADC | Support |
| --- | --- | --- | --- | --- | --- |
| Pro | 347 / 590 / 876 | 248 / 428 / 686 | 410 / 640 / 935 | 454 / 732 / 1.104 | 112 / 195 / 334 |
| Real, antes (#410) | 405 / 563 / 773 | 319 / 434 / 587 | 450 / 620 / 837 | 509 / 690 / 910 | 154 / 227 / 327 |
| Real, después | 381 / 600 / 862 | 267 / 435 / 658 | 425 / 644 / 930 | 480 / 728 / 1.067 | 117 / 203 / 327 |
| Campeones reales, después | 364 / 585 / 872 | 242 / 425 / 673 | 406 / 637 / 947 | 460 / 719 / 1.076 | 109 / 194 / 337 |

K47 se cumple en los dos pools. K8 (nota media top / jungla / mid / ADC / apoyo; distancia, límite 5): control 60,2 / 58,5 / 60,2 / 59,4 / 58,1 (2,1); packaged 59,4 / 59,4 / 58,8 / 61,1 / 58,3 (2,7); campeones reales 58,8 / 59,1 / 60,0 / 61,2 / 58,6 (2,6); real 58,9 / 59,9 / 59,8 / 61,4 / 62,3 (3,4). K7 y K6 en verde en los cuatro pools, salvo los fallos esperados. La calibración en tres bloques frente a `main` (#1377, `SIM_VERSION` 43; [run](https://github.com/nbfrodri/riftlegends/actions/runs/48606932294)) da los mismos valores en las 861 filas del informe.

```sh
# DPM por rol (P10, mediana, P90), desde la raíz.
TMPDIR=/home/phobos/.cache/rift-tmp jq -s '
  def pct($v; $p): $v[(($v|length) * $p) | floor];
  [.[].games[] | select(.lengthSeconds > 0) | .lengthSeconds as $s | (.lines | group_by(.team)) as $teams
    | select(($teams|length)==2 and all($teams[]; (map(.role)|sort)==["bot","jungle","mid","support","top"]))
    | $teams[][] | {role, dpm: (.damageToChampions * 60 / $s)}]
  | group_by(.role) | map((map(.dpm)|sort) as $v | {role: .[0].role,
      p10: (pct($v; 0.1)|round), p50: (pct($v; 0.5)|round), p90: (pct($v; 0.9)|round)})
' packages/core/content/real/{cblol,lck,lcp,lcs,lec,lpl}.json
```

Regresión del daño del equipo: mínimos cuadrados sin término independiente sobre minutos, minutos², bajas, muertes y asistencias del equipo (4.756 equipos; da 360,69 / 36,847 / 1.443 / 468 / 278).

```sh
python3 -I - packages/core/content/real/{cblol,lck,lcp,lcs,lec,lpl}.json <<'PY'
import json, sys
rows = []
for path in sys.argv[1:]:
    for game in json.load(open(path, encoding="utf-8"))["games"]:
        seconds = game.get("lengthSeconds") or 0
        teams = {}
        for line in game["lines"]:
            teams.setdefault(line["team"], []).append(line)
        if seconds <= 0 or len(teams) != 2 or any(
            sorted(l["role"] for l in t) != ["bot", "jungle", "mid", "support", "top"]
            for t in teams.values()
        ):
            continue
        for t in teams.values():
            m = seconds / 60
            x = [m, m * m] + [sum(l[k] for l in t) for k in ("kills", "deaths", "assists")]
            rows.append((x, sum(l["damageToChampions"] for l in t)))
# Normal equations, solved by Gauss-Jordan.
n = 5
a = [[sum(x[i] * x[j] for x, _ in rows) for j in range(n)] + [sum(x[i] * y for x, y in rows)] for i in range(n)]
for c in range(n):
    p = max(range(c, n), key=lambda r: abs(a[r][c]))
    a[c], a[p] = a[p], a[c]
    for r in range(n):
        if r != c:
            f = a[r][c] / a[c][c]
            a[r] = [u - f * v for u, v in zip(a[r], a[c])]
print(len(rows), [round(a[i][n] / a[i][i], 3) for i in range(n)])
PY
```

#### K47 con los tipos de campeón del pool (#2027)

Decisión del usuario del 25-12-2026. K47 compara el daño por minuto con las líneas de los pros **pesadas por los tipos de campeón que salen en el pool**. Los límites (5 % la mediana, 10 % P10 y P90), los cinco roles y los dos pools siguen igual. Solo cambian los tests y el informe: la simulación no se toca.

**Por qué.** Los pools con campeones reales sacan por igual todos los campeones de cada rol. De 42 tops, 4 son de engage (10 %; en los pros, 24 %) y 5 son carry (12 %; en los pros, 4 %). El daño va por tipo, así que la mediana de todos los tops pro no es la de esa mezcla. Un tipo con menos de 100 líneas pro cuenta como todo el rol, igual que en su cuota de daño. La referencia sale de las líneas pro y de los campeones en cada ejecución (`calibration/pro-dpm.ts`).

| P10 / mediana / P90 | Top | Jungla | Mid | ADC | Support |
| --- | --- | --- | --- | --- | --- |
| Todos los pros (antes) | 347 / 590 / 876 | 248 / 428 / 686 | 410 / 640 / 935 | 454 / 732 / 1.104 | 112 / 195 / 334 |
| Con los tipos del pool | 345 / 581 / 872 | 248 / 426 / 681 | 405 / 634 / 932 | 457 / 736 / 1.109 | 112 / 194 / 330 |

El error típico de la mediana del top pesada es de 4,5 (un 0,8 %).

Mediana frente al pro (%), 4.000 partidas en los bloques 0, 4.000 y 8.000, `SIM_VERSION` 82:

| Pool | Referencia | Top | Jungla | Mid | ADC | Support |
| --- | --- | --- | --- | --- | --- | --- |
| Campeones reales | Antes | **−5,1**, −4,1 y −4,6 | −2,0, −3,1 y −2,8 | −3,0, −3,0 y −3,8 | −2,0, −3,0 y −1,5 | −0,4, −0,4 y −1,1 |
| Campeones reales | Ahora | −3,6, −2,6 y −3,1 | −1,6, −2,6 y −2,4 | −2,1, −2,1 y −2,9 | −2,5, −3,5 y −2,0 | 0,1, 0,1 y −0,5 |
| Real | Antes | −2,3, −1,6 y −1,8 | 0,5, −0,2 y 0,1 | −0,6, −0,7 y −1,3 | 0,1, −0,9 y −0,2 | 1,5, 1,8 y 1,8 |
| Real | Ahora | −0,8, −0,2 y −0,5 | 0,9, 0,3 y 0,5 | 0,3, 0,3 y −0,4 | −0,4, −1,5 y −0,6 | 2,1, 2,5 y 2,4 |

**A tener en cuenta:**

- Se encontró después de que la mediana del top saliera de su límite (5,12 % en las 4.000 partidas del test), no antes.
- Explica un tercio de la diferencia. El resto es del propio pool de campeones reales: sus jugadores son todos iguales y cada equipo hace 13,4 bajas (14,2 en los pros y en el pool real), y con menos bajas hay menos daño. La forma del día de sus jugadores también varía un 15 % más que la de los titulares reales, pero pesa poco (0,3 puntos).
- El reparto del daño está bien: con los marcadores de los pros da una mediana del top de 594 (pro 590). En el pool real, su media es de 603 por minuto (pro 604).
- La mayor parte es anterior a #2027. En la versión 44 la mediana del top estaba en −0,4 y +0,1 %, y en la 75, en −4,5 y −3,3 (bloques 0 y 4.000). Entre las dos bajaron las bajas por equipo (de 13,9 a 13,5) y la cuota de bajas del top (de 19,4 a 18,4 %; pro 18,3), que hasta entonces tapaba la diferencia.

### Bandas observadas en competición

Leaguepedia (CC BY-SA 3.0), [snapshot versionado](../../packages/core/content/real/LICENSE) del commit `e0c27bd`. CBLOL, LCK, LCP, LCS, LEC y LPL aportan **2.378 partidas distintas** del 14 de enero al 10 de octubre de 2026 y **4.756 equipos-partida** con cinco roles completos. Cada equipo-partida pesa igual. Los cuatro campos de `ScoreboardPlayers` están completos (`Kills`, `Assists`, `DamageToChampions`, `Gold`). Se excluyen 13 equipos con cero bajas al calcular cuota de bajas y KP. KP es (bajas + asistencias) dividido por bajas del equipo.

| Rol | Bajas % · media (P10–P90) | KP % · media (P10–P90) | Daño % · media (P10–P90) | Oro % · media (P10–P90) |
| --- | ---: | ---: | ---: | ---: |
| Top | 18,27 (0–35,71) | 51,84 (27,27–75,00) | 22,56 (14,69–30,54) | 20,09 (17,75–22,52) |
| Jungla | 22,63 (0–42,86) | 71,96 (50,00–93,33) | 16,72 (10,84–23,30) | 20,23 (18,20–22,39) |
| Mid | 24,91 (4,17–45,45) | 65,01 (42,86–86,96) | 24,70 (17,55–32,31) | 21,02 (18,80–23,33) |
| ADC (`bot`) | 29,05 (8,33–50,00) | 65,45 (41,67–86,67) | 28,12 (20,03–36,50) | 25,00 (22,42–27,77) |
| Apoyo | 5,14 (0–14,29) | 73,99 (50,00–94,44) | 7,90 (4,62–11,93) | 13,65 (12,64–14,71) |
| **N por rol** | **4.743** | **4.743** | **4.756** | **4.756** |

El snapshot incluye KDA y visión finales. Para medir los pesos por tipo de pelea o sustituir los indicadores estimados harían falta autor y asistentes por baja, tipo de pelea, y participación individual en objetivos y presión lateral. Son datos de timeline, pendientes de verificar en una fuente con licencia compatible.

Desde la raíz, con Bash y `jq`. Cada fila devuelve rol, muestra y media, P10 y P90. El percentil toma el índice entero inferior de `N × p` en la serie ordenada desde cero.

```sh
TMPDIR=/home/phobos/.cache/rift-tmp jq -s '
  [.[].games[] | (.lines | group_by(.team)) as $teams
    | select(($teams|length)==2 and all($teams[];
        (map(.role)|sort)==["bot","jungle","mid","support","top"]))
    | $teams[]] as $teams
  | [["kills","kills"],["assists","kills"],
     ["damageToChampions","damageToChampions"],["gold","gold"]] as $metrics
  | {games: ([.[].games[].id]|unique|length), teams: ($teams|length),
     metrics: ($metrics | map(. as [$num,$den]
      | [$teams[] | . as $p
        | select(all($p[]; .[$num]!=null and .[$den]!=null))
        | ($p | map(.[$den]) | add) as $total | select($total>0)
        | $p[] | {role, value: ((.[$num] +
            (if $num=="assists" then .kills else 0 end))/$total)}]
      | {metric:(if $num=="assists" then "KP" else $num end),
         roles:(group_by(.role) | map(.[0].role as $role
           | (map(.value)|sort) as $v | length as $n
           | {role:$role, n:$n, pct:([
               ($v|add/$n), $v[($n/10|floor)], $v[($n*9/10|floor)]
             ] | map(. * 10000 | round / 100))}))}))}
' packages/core/content/real/{cblol,lck,lcp,lcs,lec,lpl}.json
```

### Diseño · Composición contra el rival (#320)

El cruce entra una vez por disputa en `contests/edge.ts`, antes del riesgo, y sustituye la causa genérica de daño mixto. Los counters de línea y las sinergias por pareja siguen aportando en sus ámbitos. Los counters de equipo de #321 se consultan por pareja. El cálculo de equipo usa los rasgos de campeón que los originan.

#### Detectar identidades

Ampliar el catálogo compartido `AiContent.identities` de `packages/core/content/identities.json`. Conservar los IDs vigentes y añadir los tres planes que faltan. El mismo detector alimenta el componente `identity` de la IA, el perfil de partida y el desglose. Cada plan conserva `archetypes` y `threshold`, y añade sus condiciones de kit, curva y rol. Contar **campeones distintos** que cumplan alguna señal del plan y exigir además sus funciones obligatorias.

| Identidad (ID) | Umbral | Señales que cuentan | Funciones obligatorias |
| --- | ---: | --- | --- |
| Poke / asedio (`siege`) | 3 | `poke` o `siege` | Dos campeones de poke y capacidad de asedio. |
| Engage / wombo (`collapse`) | 3 | `engage`, `wombo` o `aoe` | Una apertura con `engage` o `wombo` y un aliado que la siga con `aoe` o `wombo`. |
| Front-to-back (`backline`) | 3 | `tank`, `carry`, `hypercarry`, `peel`, `disengage` o `enchanter` | Un tanque, un carry y un protector en tres campeones distintos. |
| Pick (`ambush`) | 2 | `pick`, `hook`, CC dirigido o `utility` con `vision` | Un campeón con `pick` o `hook` y un aliado con CC dirigido o utilidad de visión. |
| Split 1-3-1 (`sidelanes`) | 3 | `splitpush`, `duel`, `siege` o `disengage` | Top y mid aptos para el lateral (`splitpush` o `duel`, al menos uno con `splitpush`). Otro aliado sostiene el grupo con asedio o disengage. |
| Dive (`dive`) | 3 | `dive`, `engage` o `skirmish` | Dos campeones de dive y un tercer aliado con engage o escaramuza. |
| Tempo temprano (`earlyTempo`) | 3 | `power: early`, `invade` o `skirmish` | Dos picos tempranos y capacidad de invasión o escaramuza. |
| Escalado tardío (`lateScaling`) | 3 | `power: late`, `hypercarry` o `peel` | Dos picos tardíos, uno de carry o hypercarry, y un tercer aliado con peel. |

Ordenar planes activos por cuánto superan su umbral, después por número de campeones que aportan y, en empate, por ID ascendente. El primero es principal y el segundo, si existe, secundario. Con cero planes activos, el equipo queda sin identidad. En draft parcial, contar solo picks confirmados y usar una asignación legal estable para flex (orden `ROLES` e ID para desempatar). Las identidades detectadas son provisionales hasta completar la alineación. Un hueco o un rasgo de kit desconocido aporta cero.

**Implementado (#349).** [`detectIdentities`](../../packages/core/match/composition/identities.ts) lee `archetypes` y `power` del contenido y, si existen, `kit` y `ccKinds` (la señal `cc:targeted` es CC dirigido). Desde #448 el contenido publica `kit`, `ccKinds`, `split` y `traitSources` (opcionales; sin `kit` el kit es desconocido y con `kit: []` es conocido y sin rasgos), y con el contenido real las ocho identidades se activan en algún draft. Las reglas viven en el código, no en `identities.json`: ampliar el catálogo cambiaría las elecciones de la IA y sus goldens. Sin conectar aún a la IA ni a la partida. El desglose devuelve cada plan con su cuenta, aportantes, requisitos y `active`; los empates se resuelven por exceso, número de aportantes e ID.

#### Cruces de identidades

Cada fila indica qué identidad recibe ventaja y por qué. Las demás parejas y las filas fuera de su fase, disputa o condición valen cero. Pelea, objetivo y asedio usan las disputas del plan 08. Temprana es antes del minuto 14, media va del 14 al 25 y tardía empieza en el 26.

| Identidad favorecida | Rival | Cuándo y por qué | Puntos |
| --- | --- | --- | ---: |
| Engage / wombo | Poke / asedio | Pelea y objetivo. La entrada cierra la distancia antes del desgaste. | 4,5 |
| Poke / asedio | Front-to-back | Objetivo y asedio. El alcance desgasta la primera línea antes de una pelea. | 3 |
| Front-to-back | Engage / wombo | Pelea y objetivo. La primera línea y la protección frenan la iniciación. | 1,5 (3 hasta el [plan 41](41-escala-de-composiciones.md)) |
| Front-to-back | Dive | Pelea. El protector cubre al carry, con más efecto si dos aliados aportan `peel`, `disengage` o `enchanter`. | 2 con un protector, 4 con dos o más |
| Dive | Poke / asedio | Pelea. Varios atacantes alcanzan la retaguardia de largo alcance. | 3 |
| Split 1-3-1 | Engage / wombo, front-to-back o poke / asedio | Asedio. Obliga al rival a dividirse. Vale cero si el top y el mid rivales pueden cubrir ambos laterales con `duel` o `splitpush`. | 3 |
| Pick | Split 1-3-1 | Pelea y objetivo desde la fase media. Puede atrapar a un campeón aislado al rotar. | 3 |
| Pick | Cualquiera, incluida la ausencia de identidad | Objetivo desde la fase media, con los cinco kits rivales conocidos y sin `vision`. La falta de cobertura facilita una emboscada. Si coincide con la fila anterior prevalece su valor de 3. | 2 |
| Tempo temprano | Escalado tardío | Objetivo y asedio en fase temprana. Los primeros picos abren la disputa antes de que escale el rival. | 4 |
| Escalado tardío | Tempo temprano | Objetivo y asedio en fase tardía. Los picos tardíos toman el relevo. El cruce es neutro en fase media. | 4 |

**Cruce (`compIdentity`).** Dar peso 100 % a la principal si está sola y repartir 75 % y 25 % si hay secundaria. Ponderar cada cruce por el producto de los pesos propios y rivales. Aplicar la fila de baja visión también si el rival completo carece de identidad. Restar la ventaja roja de la azul y acotar la magnitud a **4,5 puntos** (45.000). En draft, usar rasgos visibles y evaluar la defensa lateral cuando top y mid rivales tengan pick en la asignación legal. Desde el [plan 41](41-escala-de-composiciones.md), tras los topes (que siguen en puntos base) `compositionTable` multiplica el cruce por **8** (`CROSSING_SCALE`).

**Coherencia (`compCoherence`).** En pelea, objetivo y asedio, cada equipo completo con identidad principal aporta **2,5 puntos** (25.000). Aplicar la diferencia entre los dos equipos. Con ambas composiciones claras o ambas sin identidad, el efecto es cero.

#### Perfil de daño, control y topes

| Factor | Cálculo y ámbito | Tope |
| --- | --- | ---: |
| Perfil de daño (`compDamageProfile`) | Pelea, objetivo y asedio. La primera línea rival puede comprar resistencias contra el tipo físico o mágico dominante. El daño mixto y el verdadero tienen efecto neutro según la fórmula de abajo. | **3 puntos** |
| Control (`compLockdown`) | Pelea. Cruzar CC fiable (`targeted` o `knockup` con `cc ≥ 7`) con carry o hypercarry de `mobility ≤ 3`. Cada controlador y cada carry expuesto aporta 5.000 a su lado del cruce, hasta 10.000 por señal. Multiplicar ambas señales y la fracción sin protección (2.500 de cobertura por protector, hasta 7.500). | 3 puntos |

**Perfil de daño.** Ponderar el reparto físico, mágico y verdadero por la aportación esperada de rol y arquetipo de #326 y normalizar las tres cuotas a 10.000. Sin daño previsto, la penalización es cero. La concentración vale `max(0, max(físico, mágico) − 6.500) / 3.500` en punto fijo. Hasta el 65 % de cualquier tipo, la mezcla es neutra. El daño verdadero cuenta en el total y queda fuera del máximo.

**Primera línea.** Sumar `frontline` de los campeones rivales (0–10 por perfil), con un mínimo de 6 para cada campeón `tank`. Multiplicar la suma por 300 y acotar a 10.000. La penalización de cada atacante es el producto en punto fijo de su concentración, la fuerza de la primera línea rival y **3 puntos** (30.000). Comparar ambas penalizaciones desde la perspectiva azul. Un rival sin primera línea da penalización cero.

Usar escala **10.000** y redondeo mitad hacia par. Para control, restar la valoración roja de la azul, acotar el margen a una unidad de punto fijo por sentido y multiplicar por 3. Si la suma de magnitudes de los cuatro factores supera **8 puntos** (80.000), reducirlas proporcionalmente y redondear el margen neto antes de repartir los restos por clave. Las causas aplicadas deben sumar ese margen sin superar el tope. El tope global de 8 y el de 3 para perfil de daño recogen la decisión del 23-11-2026.

**Implementado (#350).** [`compDamageProfile`](../../packages/core/match/composition/damage-profile.ts) y [`compLockdown`](../../packages/core/match/composition/lockdown.ts) siguen las fórmulas de arriba y devuelven su evidencia por lado (cuotas, concentración, primera línea rival, controladores, carries expuestos y protectores). [`compositionTable`](../../packages/core/match/composition/table.ts) (desde #351) los calcula una vez al crear la partida y `edge` los suma antes del riesgo:

| Causa | Disputas | Qué sustituye |
| --- | --- | --- |
| `damage` (perfil de daño) | Pelea, objetivo y asedio | El factor genérico de daño mixto (+4 con físico y mágico, −4 sin ellos), que sale del perfil (aprobado por el usuario el 08-12-2026). Misma clave y textos, así que los logs antiguos se leen igual |
| `lockdown` (control) | Pelea | Nada: es causa nueva. El factor `cc` del perfil sigue |

- **Peso por rol.** La cuota de daño de cada campeón es la de su rol y tipo de campeón en el pro (`damageShareOf`, #326).
- **Protector** (no lo fijaba la tabla; aprobado por el usuario el 08-12-2026): arquetipo `peel` o rasgo `disengage` o `enchanter`, como en front-to-back.
- **Pendiente.** La evidencia en `match.event.causes` y el texto «Tu equipo hace casi solo daño mágico…» van con C10.

**Calibración (#350, `SIM_VERSION` 38).** Tres bloques de semillas (0, 4.000 y 8.000; 4.000 partidas por pool cada uno), frente a `main` con `SIM_VERSION` 37 (#338). Los pools de calibración enfrentan alineaciones equilibradas, así que el perfil de daño y el control apenas mueven las bandas; el que más cambia es el empaquetado.

| Banda (límite) | Bloque 0 (tests): `main` → rama | Bloque 4.000 | Bloque 8.000 |
| --- | --- | --- | --- |
| K16 P90, pool real (≤ 20.000) | 19.997 → 19.997 | 20.832 → 20.832 (fuera en ambas) | 20.197 → 20.197 (fuera en ambas) |
| K16 P90, empaquetado | 19.596 → 19.520 | 20.070 → 20.070 (fuera en ambas) | 19.967 → **20.110** (sale fuera) |
| K19 inhibidor con más vivos, peor pool (≤ 77,7 %) | 76,9 → 76,9 | 77,3 → 77,3 | 76,0 → 75,9 |
| K21 cierre tras exterminio, peor pool (≤ 73,8 %) | 72,8 → 72,8 | 72,0 → 71,8 | 72,8 → 72,8 |

- **K21 del empaquetado** queda en 72,1 % en el bloque de los tests (antes de #1192 salía en 74,05 %), así que no hace falta marcarlo como fallo esperado.
- **K16 P90** sigue al límite como en `main` (#1192). El único veredicto que cambia es el del empaquetado en el bloque 8.000; en ese mismo bloque, K35 con alma pasa a cumplir (55,9 → 55,7 %, límite 55,8).
- **Resto de bandas** igual que en `main`, con los mismos fallos ya aprobados (K6 del pool de control y K35).

**Implementado (#351).** [`compIdentity` y `compCoherence`](../../packages/core/match/composition/crossings.ts) siguen las tablas de arriba con el detector de #349, y [`capComposition`](../../packages/core/match/composition/cap.ts) aplica el tope global. [`compositionTable`](../../packages/core/match/composition/table.ts) calcula al crear la partida, por disputa (pelea, objetivo y asedio) y fase, el margen azul de los cuatro factores ya acotado; `edge` lo suma antes del riesgo.

| Causa | Disputas | Clave |
| --- | --- | --- |
| Cruce de identidades | Según su fila y fase | `identity` |
| Coherencia | Pelea, objetivo y asedio | `coherence` |
| Perfil de daño y control | Los de #350 | `damage`, `lockdown` |

- **Fuera del perfil.** Los cuatro factores son un margen entre los dos equipos y el cruce depende de la fase, así que salen del perfil de cada lado: `match.started` ya no los suma en sus totales.
- **Filas que se solapan.** Manda la primera fila de la tabla que se cumple: pick contra split vale 3 aunque el rival también esté ciego.
- **Ciego.** Los cinco kits rivales conocidos y ninguno con `vision`. Protector: arquetipo `peel` o rasgo `disengage` o `enchanter`, como en #350. Laterales cubiertos: top y mid rivales con `splitpush` o `duel`.
- **Tope.** Si los cuatro superan 8 puntos de tamaño, el margen neto se redondea primero y las unidades que faltan van a los mayores restos, por clave en empate. Ningún factor cambia de signo ni crece.
- **K9.** [`crossings.ts`](../../packages/core/match/calibration/crossings.ts) monta una composición de plantilla por identidad sobre el pool de control y juega cada fila con 300 semillas por lado favorecido, con la fila activa y a cero en `edge`.

**Calibración (#351, `SIM_VERSION` 39).** Tres bloques de semillas (0, 4.000 y 8.000; 4.000 partidas por pool cada uno), frente a `main` con `SIM_VERSION` 38 (#350). Los pools enfrentan alineaciones equilibradas y el pool de control no tiene identidades, así que las bandas apenas se mueven.

| Banda (límite) | Bloque 0 (tests): `main` → rama | Bloque 4.000 | Bloque 8.000 |
| --- | --- | --- | --- |
| K16 P90, pool real (≤ 20.000) | 19.997 → **20.122** (sale) | 20.832 → 20.834 (fuera en ambas) | 20.197 → 20.186 (fuera en ambas) |
| K16 P90, empaquetado | 19.520 → 19.579 | 20.070 → 20.058 (fuera en ambas) | 20.110 → 20.110 (fuera en ambas) |
| K19 inhibidor con más vivos, peor pool (≤ 77,7 %) | 76,9 → 77,0 | 77,3 → 77,3 | 75,9 → 75,9 |
| K21 cierre tras exterminio, peor pool (≤ 73,8 %) | 72,8 → 72,8 | 71,8 → 71,9 | 72,8 → 72,8 |

- **Dos fallos esperados nuevos**, aprobados por el usuario el 09-12-2026, sin tocar límites ni muestras:
  - **K16 P90 del pool real**, hasta [#1192](https://github.com/nbfrodri/riftlegends/issues/1192). En `main` ya estaba a 3 del límite y fuera en los otros dos bloques; los cruces cambian qué partida cae en el P90.
  - **K9 engage contra poke**, hasta [#1228](https://github.com/nbfrodri/riftlegends/issues/1228): −0,17 pp, una partida neta de 600. Desde #907 ya no es fallo esperado: sale del test con las demás filas nulas (abajo).
- **K9, efecto casi nulo:** las filas suben la victoria del favorecido entre 0 y 0,5 pp. Con la escala de `edge`, 4,5 puntos mueven una disputa unos 0,4 pp. El usuario lo aceptó así el 09-12-2026 y la escala se revisa en #1228.
- **K9 sin filas nulas en el test (#907, decisión del usuario del 09-12-2026):** con #907 el signo de dos filas cambió con una sola partida (engage contra poke pasa a +0,17 pp; split contra engage, a −0,17). Las filas que quedan entre −0,5 y +0,5 pp, hoy las 11, se apartan con `test.skip` (`NULL_UNTIL_1228`) en vez de marcarse como fallo esperado; #1228 las vuelve a comprobar. **Resuelto en el [plan 41](41-escala-de-composiciones.md):** el cruce se multiplica por 8 y K9 pasa a sus bandas, sin `NULL_UNTIL_1228`. Una fila con efecto real se comprueba. Sin cambiar límites ni muestras.
- **Escala de los cruces (#1228, `SIM_VERSION` 42, tres bloques frente a `main`):** K9 con las bandas del plan 41 (2.000 pares) y K59 pasan. K16, K19, K21, K35, K41 y K42 mantienen el veredicto en los cuatro pools y los tres bloques, salvo el P90 de K16 del pool empaquetado en el bloque 4000, que vuelve a la banda (20.040 a 19.985). El P90 del pool real sigue fuera (#1192). En el informe de 300 pares, K9 queda entre 0 y 5,8 pp.
- **Resto de bandas** con el mismo veredicto que en `main`.

**Counters de línea de #321.** Aplicar `antiAp` y `antiAd` exclusivamente mediante `resistVsDamage` en el prior del matchup de línea, con un aporte de hasta 2 puntos de ventaja o desventaja. Al implementar, ajustar el aporte base de línea de 3 a 2 y retirar `resistVsDamage` de las reglas de counters de equipo.

- **Contrato de #321.** Publicar en contenido real y ficticio `split`, `frontline`, los rasgos de `kit` usados en las tablas, `ccKinds` y su procedencia (los datos salen de #340, ver [Procedencia de los rasgos](#procedencia-de-los-rasgos-340)). Si faltan los datos de juego, `split` se estima como fallback con la categoría actual (tipo único, mitad física y mitad mágica para mixto, sin peso para utilidad). Si falta `frontline`, usar el mínimo de `tank` o cero. Mantener distinguible un kit desconocido de uno conocido sin un rasgo.
- **IA de draft.** Diseño inicial; lo que se hizo y lo que quedó fuera, en [La IA lee los cruces](#la-ia-lee-los-cruces-352). Puntuar la mejora tras un pick legal o la ventaja evitada al banear un posible pick rival. Fácil refuerza su plan con el detector y valora el perfil de daño frente a la primera línea visible. Normal usa todos los cruces y mira una réplica legal. Difícil comprueba además su respuesta. Atenuar el cruce, el perfil de daño y el control por el menor número de picks confirmados entre ambos equipos dividido por cinco. En la valoración de draft, contar cada cruce una vez y ponderar las ventanas temprana y tardía del cruce de tempo y escalado en proporción 2 a 1. Usar coherencia relativa al completar las dos alineaciones en lugar del refuerzo propio. Conservar azar y límites del [plan 07](../archive/plans/07-ia-de-draft.md#dificultad).
- **Presentación.** Publicar identidades en la vista del draft y en `match.started`, también si el cruce vale cero. Guardar en `match.event.causes` y `ai.decided` evidencia opcional de cada efecto (regla, fase, cuota de daño y valor de primera línea, según corresponda). Ejemplo de desglose «Tu equipo hace casi solo daño mágico y su línea frontal es fuerte». La ficha muestra la aportación a cada plan, el reparto de daño, la primera línea, el CC, la movilidad y la procedencia. Usar palabras e iconos accesibles, i18n ES/EN, tablas alineadas, selects Caja y campeones indisponibles en gris con raya diagonal. Los signos se reservan para el oro.

#### La IA lee los cruces (#352)

Hecho con `SIM_VERSION` 79. La IA suma un componente `crossing` a sus motivos, con el mismo detector y la misma tabla que la partida.

- **Pick:** lo que el campeón cambia en el cruce, a favor o en contra. **Veto:** lo que ganaría el rival con él, nunca en contra.
- **Cuánto cuenta:** los puntos del cruce en peleas y asedios, por los picks que enseña el equipo con menos (contando el que se elige) entre cinco. No cuenta hasta que el equipo que tendría enfrente a ese campeón tiene una identidad activa: dos campeones en Pick, tres en las demás.
- **Peso:** un punto del cruce vale 0,4 escalones de tier. Es una elección, no una medida: evita cruces malos sin un coste medible en victorias. No sale de los drafts pro, así que no entra en los pesos de `pnpm calibrate`.
- **Quién lo lee:** normal y difícil. Difícil lo evita más porque duda menos entre sus opciones. Fácil no lo lee.
- **A qué opciones:** solo a las que el coach puede elegir (las 7 mejores tras mirar adelante, 8 con una personalidad), con los empates por id. Una opción fuera de esas no entra aunque su cruce sea bueno.

**Leer los cruces casi no hace ganar más.** Lo que se gana son menos cruces malos (un punto o más en contra al acabar el draft). Cada ± de esta sección es un error estándar.

| Escalones de tier por punto | Victorias, difícil contra fácil (al hacerlo) | Lo mismo con #2022 (`SIM_VERSION` 83) | Cruces malos, normal | Cruces malos, difícil |
| --- | ---: | ---: | ---: | ---: |
| 0 (no los lee) | referencia | referencia | 4,6 % | 4,2 % |
| **0,4** | +0,01 ± 0,05 pp | +0,14 ± 0,05 pp | 3,4 % (−1,16 ± 0,21 pp) | 2,9 % (−1,31 ± 0,17 pp) |
| 0,8 | −0,10 ± 0,06 pp | +0,11 ± 0,06 pp | 2,7 % (−1,88 ± 0,21 pp) | 2,4 % (−1,88 ± 0,19 pp) |
| 1,6 | −0,32 ± 0,07 pp | 0,00 ± 0,07 pp | 2,0 % (−2,57 ± 0,21 pp) | 1,6 % (−2,60 ± 0,19 pp) |

- **Por qué 0,4.** Al hacerlo, con 1,6 el coach perdía más y con 0,8 el coste apuntaba igual; con 0,4 no se veía coste y ya se evita entre un cuarto y un tercio de los cruces malos.
- **Medido otra vez con #2022: sigue en 0,4.** Los mismos drafts, con 82 y 83 en las mismas partidas. El 0,8 ya no cuesta victorias (−0,03 ± 0,05 pp frente a 0,4) y evita algunos cruces malos más, pero tampoco gana. El 1,6 sigue perdiendo frente a 0,4 (−0,15 ± 0,06 pp). Los cruces malos no cambian: la IA de draft es la misma.
- **Lo que no se sabe** (medido al hacerlo). Cuánto deja en la partida un punto del cruce, contando lo que se cede por él. Con 0,4 no se distingue de cero (−0,06 ± 0,18 pp), tampoco con 0,8 (0,01 ± 0,17), y con 1,6 apenas (0,32 ± 0,15). Ninguna medida pide 0,4 exactamente.
- **Por qué no se gana.** El cruce suma (unos 0,66 pp por punto, [plan 41](41-escala-de-composiciones.md)), pero se ceden dominio y tier. También se eligen más composiciones de proteger al tirador, que ganaban menos por sí solas: los drafts que pasaban a ellas con 0,4 perdían 2,3 ± 0,4 pp en `SIM_VERSION` 82 y ya no pierden nada (0,0 ± 0,4) desde [#2022](#el-plan-no-decide-las-cazadas-2022).

**Cómo se midió**, con el contenido real, equipos al azar, personalidad equilibrada y el mismo draft (semilla y equipos) con cada peso. El que lee es el equipo A en los drafts pares y el B en los impares:

| Cifra | Muestra | Semillas |
| --- | --- | --- |
| Victorias | 24.000 drafts de una IA difícil contra una fácil, en 3 bloques de 8.000 (*b* = 4, 5 y 6). 6 partidas por cada draft que cambia y las mismas 6 sin leerlos; los que no cambian cuentan 0. Leían las 12 mejores opciones; leer solo las que el coach puede elegir cambia 25 de 1.500 drafts | Draft *s* (desde 0): 90.000.000 + 10.000.000·*b* + 100·*s*; partidas, esa más 0 a 5 |
| Cruces malos | 10.000 drafts por dificultad contra una IA fácil, con el código final | Draft *s*: 300.000.000 + *s* |
| Lo que deja un punto | Los drafts de «Victorias» que cambian (12.624, 10.016 y 7.751). Regresión, por separado para cada peso, de la diferencia de victorias sobre la del cruce y la de los demás puntos de la IA en los picks | Las de «Victorias» |

Cambia respecto al diseño inicial: fácil tampoco lee el perfil de daño; quedan fuera el perfil de daño, el control y la coherencia; y tampoco cuentan las filas de tempo y escalado ni la de pick contra un equipo sin visión, casi nulas en el plan 41. La réplica prevista del rival no mira los cruces.

#### Procedencia de los rasgos (#340)

Ningún rasgo se cura a mano. Salen de los **datos de juego** (issue #340), con reglas fijas y versionadas. `estimated` solo existe como fallback y queda marcado en la ficha.

| Rasgo | Fuente (#340) | Regla |
| --- | --- | --- |
| Tipos de CC (`ccKinds`) | Texto de las habilidades en CommunityDragon (marcas `<status>`). Subclases de Meraki | Aturdimiento, levantamiento, inmovilización, supresión, provocación, miedo y encantamiento cuentan como CC fiable. Ralentización, no. `targeted` si la habilidad tiene objetivo, `knockup` si levanta. |
| Reparto de daño (`split`) | Marcas `<physicalDamage>`, `<magicDamage>` y `<trueDamage>` del texto y sus escalados (AD, AP) | Cuota de cada tipo en las habilidades de daño, ponderada por su escalado y su peso en el combo. Normalizada a 10.000. |
| Rasgos de kit (`kit`) | Etiquetas de hechizo de CommunityDragon y subclases de Meraki | Reglas derivadas: Catcher → `pick`/`hook`, Enchanter → `enchanter`/`peel`, Artillery → `poke`/`siege`, Vanguard → `engage`, Warden → `tank`/`peel`, Diver → `dive`, Skirmisher → `skirmish`/`duel`. Para `aoe`, la R marcada como `Ultimate` y otra habilidad activa deben infligir daño en área (`AoE` y `DamageAbility`). |
| `range`, movilidad | Alcance base y habilidades con desplazamiento | `range` del dato. Movilidad por número de desplazamientos. |
| Definitivas | `cooldownTime` por rango de la definitiva | Recarga real por rango, ver [Disponibilidad de definitivas](#disponibilidad-de-definitivas-339). |
| Fallback | Ninguna | Rasgo `estimated` con valor neutro. Contenido ficticio sin datos de juego conserva su tabla propia. |

#### Curva de poder (V1, V2)

**Hecho en #354 (E21, `SIM_VERSION` 69).** El pico de cada campeón (`power: early`, `mid` o `late`) da puntos por fase al perfil del equipo y un equipo temprano que no convierte se desgasta:

| Pieza | Regla |
| --- | --- |
| Equilibrio | Con atributos iguales, composición temprana, media y tardía ganan cada una **45–55 %** frente a las otras. Los puntos de fase (`POWER`, en `profile/factors.ts`) se ajustan por K15. |
| Duración | Las tempranas ganan partidas más cortas y las tardías, más largas. Lo dan los puntos de fase y se comprueba en K15. |
| Desgaste temprano (`earlyFade`) | Al acabar el minuto 20 se mira una sola vez la ventaja relativa de oro de cada equipo, con el oro útil de G2. Si es menor que `earlyConvertLead` (500, un 5 %), cada campeón `power: early` resta puntos que crecen en línea recta hasta el minuto 30, 15 como máximo por campeón. Si el equipo ya convirtió, el desgaste es cero el resto de la partida, pase lo que pase después con el oro. |

Las reglas `earlyConvertLead`, `earlyFadeFrom` (20), `earlyFadeTo` (30) y `earlyFadePoints` (150.000) viven en `rules.json`; las carreras guardadas las reciben con el esquema v18. La causa `earlyFade` aparece en el desglose.

**Puntos de cada campeón según su pico** ([reajustados en #1301](#oro-real-de-2601-k15-y-el-barón-tras-una-baja-suelta-1301); en #2005 eran 20 y 25, 30 y 45, en #1926, 20 y 20, 25 y 50, y en #354, 70 y 40, 45 y 32):

| Pico | Fase temprana (antes de 14:00) | Media (de 14:00 a 26:00) | Tardía (desde 26:00) |
| --- | ---: | ---: | ---: |
| Temprano | 15 | 20 | 0 |
| Medio | 0 | 25 | 0 |
| Tardío | 0 | 0 | 45 |

**Por qué cambian los valores iniciales.** Con 2 puntos por campeón en su fase y 0,5 de desgaste, K15 daba 0,03 min de diferencia de duración y un desgaste de 0,5–0,7 pp: el pico casi no se notaba. Un punto tardío pesa más porque decide la partida. Para que gane antes necesita también fuerza en la fase media: solo con la temprana, las victorias tempranas y las tardías duraban casi lo mismo.

**Medido en #354 (1.000 partidas por lado y pareja, bloques 0, 4.000, 8.000 y 10.000):**

| Pareja | Gana la primera | Diferencia de mediana de duración | Coste del desgaste si no convirtió |
| --- | --- | --- | --- |
| Temprana contra media | 48,5–49,6 % | — | 8,3–11,4 pp |
| Media contra tardía | 47,7–49,3 % | — | — |
| Temprana contra tardía | 49,9–52,3 % | 2,4–3,3 min | 7,8–10,4 pp |

El test de K15 juega 1.000 partidas por lado en vez de 300: con 300, una tasa tiene 2 pp de error típico y la decidirían las semillas.

#### La composición decide las jugadas

`MATCH_CONTESTS` mantiene el bucle por minuto. Hoy las ventanas de líneas, gank, peleas, objetivos y estructuras salen de `due` y del calendario del mapa. La identidad de cada equipo pasa a generar un plan que propone **qué jugada ocurre, dónde y con qué frecuencia**. Una vez elegida la jugada, su disputa resuelve quién gana con `edge` y las reglas del mapa.

| Identidad | Busca | Evita | Arquetipos y rasgos del campeón que respaldan el plan |
| --- | --- | --- | --- |
| Poke / asedio | Desgastar antes del objetivo y asediar torres. | Peleas largas. | `poke` y `siege` con `range` largo o `ccKinds: skillshot`. El `sustain` rival reduce la oportunidad de despejar el foso. |
| Engage / wombo | Forzar peleas de equipo con un objetivo disponible. | Cambiar golpes a distancia o dispersar al equipo. | `engage`, `wombo`, `aoe` y CC de área o levantamiento (`knockup`). |
| Front-to-back | Pelear de frente y proteger al carry. | Escaramuzas aisladas. | `tank`, `carry` o `hypercarry`, `peel`, `enchanter` y `disengage`. `frontline` y CC dirigido sostienen la formación. |
| Pick | Cazar objetivos aislados y controlar visión antes de rotar. | Choque frontal contra una formación cerrada. | `pick`, `hook`, `vision` y CC dirigido. La movilidad y la visión rivales reducen la oportunidad. |
| Split 1-3-1 | Presionar top y bot, y tomar torres laterales. | Peleas de cinco contra cinco. | `splitpush` y `duel` en los laterales, con `sustain` para prolongar la presión. `siege` o `disengage` sostienen al grupo central. |
| Dive | Entrar bajo torre y alcanzar al carry. | Desgaste prolongado ante protección fiable. | `dive`, `engage` y `skirmish`, con movilidad y CC dirigido o levantamiento. |
| Tempo temprano | Invadir, gankear en fase temprana y disputar los primeros dragones. | Intercambiar los primeros objetivos por farmeo. | `skirmish`, `power: early`, `invade` y `vision` en la entrada a jungla. |
| Escalado tardío | Farmear y ceder objetivos sin pelea antes del pico. Tras el pico, pelear por objetivos con el carry. | Invadir y forzar peleas antes de escalar. | `power: late`, `hypercarry`, `farm` y `peel`. El perfil de daño (`split`) indica si conviene prolongar la disputa frente a la primera línea rival. |

Los arquetipos y requisitos de [detección](#detectar-identidades) activan el plan. Los rasgos de la tabla concretan sus oportunidades y objetivos. En todas las identidades, `split` entra por el perfil de daño ya definido al valorar un choque frontal. Publicar `range` y `sustain` junto al resto de rasgos de #321. La ausencia de un rasgo adicional deja neutro ese ajuste, y una alineación sin identidad conserva el plan equilibrado.

**Implementado (#355, 21-12).** Más sencillo que los pasos de abajo; donde difieran, manda esto. No hay una única iniciativa por minuto: las jugadas del [plan 45](45-variedad-de-eventos.md) ya salen al ritmo pro y el plan de cada equipo las mueve.

- **Peso.** [`plans.ts`](../../packages/core/match/composition/plans.ts) da a cada identidad un peso por jugada y fase (100 % es un equipo sin plan), con la principal al 75 % y la secundaria al 25 %. El plan cambia de fase al llegar a 14:00 y 26:00 en el reloj de partida. La [guía](../guia/composiciones.md#qué-busca-cada-identidad) recoge las preferencias.
- **Cuántas hay.** La probabilidad del minuto se multiplica por la media de los dos pesos. En los drafts pro, el peso medio por fase queda entre el 98 y el 102 % para las jugadas cuya frecuencia cambia. [La prueba](../../packages/core/match/composition/plans.test.ts) excluye `engage`, `sidePush`, `midPush` y `pit`, que solo reparten la iniciativa entre los equipos.
- **De quién es.** El peso multiplica las opciones de imponer la jugada que ya dan el oro, la fase, los cruces y los vivos. En un gank, una invasión, un asedio, un empuje o un foso es la causa `gamePlan`. En un dive decide quién se tira, y en una pelea, quién la empieza (`initiator`, flujo 45), sin tocar quién la gana. En una cazada no decide nada: solo cuántas hay ([#2022](#el-plan-no-decide-las-cazadas-2022)).
- **Objetivos.** Una pelea con dragón, heraldo, barón o anciano vivo es otra jugada: engage la busca más y pick la evita.
- Sin identidades, los pesos son neutros y la partida es la misma (J4).

| K10, mediana por partida | Antes | Con planes | Banda |
| --- | --- | --- | --- |
| Asedios que inicia poke / engage | 5 / 5 | 5 / 4 | 2–5 y al menos 1 más |
| Peleas 5v5 que inicia engage / poke | 2 / 2 | 2 / 1 | Al menos 1 más |
| Torres laterales de split / front-to-back | 4 / 4 | 4 / 3 | 1–3 más (desde #2028, [de media](#k10-torres-laterales-de-media-2028)) |
| Objetivos antes del 14:00 de tempo / escalado | 1 / 1 | 1 / 0 | 1–2 más |

La medición anterior incluía peleas pequeñas en la jungla antes del 20:00. Al excluirlas, engage inicia una pelea más que poke. La banda pedía también que iniciara entre 3 y 7, una estimación sin dato pro detrás. Desde [#1898](#muertes-y-farmeo-como-en-el-pro-1869-1577-1898-1916) se compara con el pro el total de los dos equipos (decisión del usuario del 23-12). Las otras tres bandas pasan.

##### K10, torres laterales de media (#2028)

Split toma más torres laterales que front-to-back, **0,85 más de media como mucho** (decisión del usuario, 27-12). Sustituye a «de 1 a 3 más» entre medianas. La mediana es entera y la de front-to-back cae justo entre 3 y 4: esa prueba era casi un cara o cruz.

| Torres laterales por partida | Antes de #2028 | Con #2028 | Pros |
| --- | ---: | ---: | ---: |
| Split, media | 3,74 | 3,78 | 3,35 ± 0,28 |
| Front-to-back, media | 3,24 | 3,30 | 3,14 ± 0,05 |
| Diferencia | 0,50 ± 0,02 | 0,48 ± 0,02 | 0,24 ± 0,31 |
| Muestras de 600 partidas que pasaban la prueba anterior | 84 % | 60 % | |

- **Simulación:** 6.000 partidas por identidad, con las mismas semillas. En muestras de 600, la diferencia va de 0,37 a 0,59 (95 %).
- **Pros:** 1.703 timelines con su draft, por identidad principal: 31 equipos de split y 1.055 de front-to-back. La diferencia iguala el lado y la fuerza de los equipos.
- **Límite:** los 0,24 de los pros y dos errores típicos más. La partida no cambia.

**Cómo se impone una jugada.** En cada minuto, recortar candidatos por fase, zona, torres en pie y disponibilidad o reaparición del objetivo. Con un plan activo, el gank se puede proponer en los minutos 4–14, una pelea frontal desde el 14 y una pelea de foso cuando el objetivo esté disponible. Cada propuesta identifica lado iniciador, disputa, zona y, si aplica, objetivo o víctima. La estrategia del coach (`tempo`, prioridad de objetivo y riesgo) ajusta los pesos del plan dentro de sus límites. Si compiten un asedio de poke y una entrada de engage por el mismo foso, la tabla de cruces y la situación deciden cuál tiene más peso para imponerse.

1. Partir de pesos enteros iniciales para calibrar. Usar 1.200 para jugadas actuales, 600 para cada jugada nueva solicitada por el plan y 6.000 para seguir sin iniciativa táctica. Sumar 2.400 a lo que el plan busca y restar 1.600 a lo que evita, ponderando principal y secundaria como en la tabla de cruces. El escalado cambia preferencias desde el minuto 26. Antes del pico, farmear añade 1.800 al peso de seguir sin iniciativa y mantiene el oro pasivo y de línea.
2. Aplicar el cruce pertinente a la disputa y fase, normalizado hasta 1.200 de ventaja o desventaja para la iniciativa. Sumar un ajuste de oro de hasta 1.000 en cada sentido (se alcanza con 3.000 de diferencia) y 1.000 cuando la propuesta gira en torno a un objetivo disponible. Acotar cada peso a 0–10.000. En el sorteo, cada probabilidad es el peso dividido por la suma de pesos, incluida la opción de no hacer jugada. La resolución calcula su probabilidad aparte en `edge`.
3. Conservar el destino de mayor peso para cada jugada y lado, con orden estable de zona y rol en empate. Sortear como máximo una iniciativa táctica por minuto entre ambos lados y la opción de no actuar. Si ambos proponen la misma pelea de foso, sus pesos suman y la pelea se resuelve una sola vez. Una concesión retira esa pelea de las propuestas y permite al rival intentar la captura sin bajas, con causa de objetivo cedido. Una pelea 5v5 en el foso da prioridad al ganador durante el minuto siguiente. La captura se propone y registra por separado, mientras el objetivo siga disponible.
4. Mantener el avance ordinario de estructuras desde su ventana habitual. Un asedio o presión que use esa misma zona sustituye el avance básico allí ese minuto y comparte su validación de estructuras. Conservar el oro de línea y pasivo, los requisitos de torres e inhibidores y la reaparición de objetivos. Dos planes neutros mantienen la agenda base.

| Disputa nueva | ID | Cuándo y qué puede pasar | Zona y ejemplo de causa |
| --- | ---: | --- | --- |
| Cazada (`catch`) | 40 | Desde fase media, buscar un lateral expuesto o un carry en rotación sin cobertura de visión. Inferir la ventana de la presión lateral reciente y la cobertura del equipo (`vision` de kit y atributo de visión). Un intento puede ganar control de visión sin baja. | Línea lateral, entrada de jungla o foso. «Cazaron a su ADC sin visión». |
| Asedio de poke (`poke-siege`) | 41 | Con una torre atacable o un objetivo disponible. Puede dar opción de tomar la torre por la regla ordinaria o dar prioridad sobre el foso durante el minuto siguiente. | Línea o foso. «Desgastaron al rival antes de que pudiera disputar el dragón». |
| Dive bajo torre (`tower-dive`) | 42 | En una línea con torre rival en pie y un carry elegible. El defensor puede ganar la disputa y causar bajas. | Línea de la torre. «Se tiraron bajo torre a por el carry». |
| Presión lateral (`side-lane-pressure`) | 43 | Desde fase media, en top o bot con una torre atacable. Puede forzar respuesta, abrir una ventana de cazada sobre el lateral o tomar la torre mediante un hecho de estructura. | `lane-top` o `lane-bot`. «Presionaron la calle lateral y obligaron al rival a dividirse». |
| Invasión (`invade`) | 44 | En fase temprana y en jungla rival. Puede ganar oro o control de visión, o acabar en una escaramuza si el rival le hace frente. | Cuadrante de jungla rival. «Invadieron la jungla con prioridad de línea». |

Los efectos temporales indican lado y zona y caducan al terminar el minuto siguiente. Cada jugada resuelta emite el lado iniciador, el ganador, `zone`, `second` entre 0 y 59 y una causa traducible. Conservar `side` como el ganador del hecho y añadir el iniciador como dato opcional para leer logs antiguos. Si la cazada provoca una baja, mostrar el rol de la víctima. Si faltaba visión, indicarlo en la causa. Las bajas se cuentan por lado autor y las capturas y estructuras se contabilizan con sus hechos canónicos. Ordenar por segundo y validar que el objetivo o la estructura aún esté disponible al aplicar cada hecho. El replay y el minimapa consumen esos hechos.

**Determinismo.** Reservar el ID 45 para el sorteo de iniciativa. Usar un flujo por ID con `deriveSeed(seed, SCOPES.match, game, minute, id)`, en orden canónico de propuestas. Conservar los ID existentes y las posiciones de las tiradas de resultado si se traslada una puerta de frecuencia al selector. Cada disputa nueva resuelve con su propio flujo. Al introducir el primer cambio de hechos de jugadas, subir `SIM_VERSION` y regenerar goldens según el [plan 05](05-rng-determinismo.md).

#### El plan no decide las cazadas (#2022)

`SIM_VERSION` 83. Sin migración ni constantes nuevas. Las composiciones de proteger al tirador (front-to-back) ganaban menos que las demás con los mismos jugadores, y los pros no lo muestran.

- **Causa.** El plan contaba dos veces en una cazada: cambiaba cuántas hay y, además, sumaba o restaba puntos para ganarla. Front-to-back, que las evita, perdía las que había.
- **Qué hace ahora.** El plan solo cambia cuántas hay, para los dos equipos. Quién caza a quién sale de los jugadores, el oro, los vivos y el resto de la disputa.
- **Qué ve el jugador.** El desglose de una cazada ya no lleva «el plan de juego para esta jugada». Siguen la Visión, la Anticipación, el Posicionamiento, la Agresividad y lo demás. El «Plan de partida» no cambia: «Cazadas 30 % más» es cuánto las busca ese equipo. Con uno de Pick contra uno sin plan hay un 15 % más en la partida, y las de más son de los dos.

Con el mismo equipo en los dos lados y solo el plan distinto (3.000 semillas por lado desde la 2.600.000), y con los 5.052 drafts pro de 2026 y jugadores iguales (2 semillas cada uno). Cada ± es un error estándar:

| Victorias de más, en pp | `SIM_VERSION` 82 | 83 | Pros |
| --- | ---: | ---: | ---: |
| Solo el plan de front-to-back | −4,37 ± 0,35 | −1,70 ± 0,30 | |
| … su parte de las cazadas | −2,65 ± 0,23 | 0 (por construcción) | |
| … su parte de los empujes | −1,32 ± 0,29 | igual | |
| Solo el plan de Pick | +2,82 ± 0,23 | 0 (por construcción) | |
| Drafts pro, front-to-back frente al resto | −4,03 ± 0,74 | −1,62 ± 0,75 | −0,44 ± 1,13 |

En semillas nuevas (220.000 y 3.000.000), el plan de front-to-back pasa de −5,23 a −2,50 y los drafts pro de −2,79 ± 0,75 a −0,45 ± 0,76.

**Confirmación sobre la versión final de #2027** (una sola vez, semillas 230.000 a 245.999, 250.000 y 3.400.000, que nadie había usado; lista de aceptación escrita antes). «Antes» es `SIM_VERSION` 82 en las mismas partidas:

| Medida | Límite (pro) | Antes | Ahora |
| --- | --- | --- | --- |
| Solo el plan de front-to-back, su parte de las cazadas (pp) | 0 | −2,68 ± 0,23 | 0 (por construcción) |
| Solo el plan de Pick (pp) | 0 | +2,70 ± 0,23 | 0 (por construcción) |
| Drafts pro, front-to-back frente al resto, 4 semillas cada uno (pp) | −2,65 a +1,77 (−0,44) | −3,01 ± 0,54 | −0,33 ± 0,53 |
| K63 muertes en solitario desde el 14:00, pools real, empaquetado y control | 3,40 a 5,00 (4,20) | 4,16, 4,00 y 3,68 | 4,17, 4,00 y 3,68 |
| K4 remontadas, los mismos pools (%) | 7 a 15 (10,1) | 11,0, 12,5 y 12,5 | 11,1, 12,9 y 12,5 |
| K9 front-to-back contra engage, 8.000 parejas (pp) | 0 a 1,7 | 1,52 | 1,46 |
| K15 temprana–media, media–tardía y temprana–tardía (%) | 45 a 55 | 49,0, 49,5 y 50,0 | igual |
| K10 torres laterales, split y front-to-back (medianas) | 1 a 3 más | 4 y 3 | 4 y 3 |

- **Bandas** en cuatro bloques de cada pool: no sale ni entra ninguna fila. Fuera en un solo bloque, el 234.000, y también antes: K5 de los tres pools (54,6, 55,4 y 54,9 %; máximo 54) y K27 de rachas de 5 o más en control (71,3 %; mínimo 71,6). Sus medias de cuatro bloques cumplen.
- **Bloques del CI (0, 4.000 y 8.000)** ([antes](https://github.com/nbfrodri/riftlegends/actions/runs/51871846224), [ahora](https://github.com/nbfrodri/riftlegends/actions/runs/51872427314)): ninguna fila queda fuera. Entra K9 frente al equipo a ciegas en el 8.000 (−0,17 → 0,50).
- **Hubo una lectura anterior**, en las semillas 200.000 a 215.999 y antes de traer lo último de #2027. Dos medidas se salían: K9 front-to-back contra engage, 1,71 pp con solo 2.400 parejas (antes 1,50; máximo 1,7), y K73, otras muertes bajo la torre propia, 0,93 en un bloque real (antes 0,92; máximo 0,92), con 0,89 de media en los cuatro. El test de K9, con 8.000 parejas, daba 1,31.
- **K4 del pool real se lee en 4.000 partidas** (decisión del usuario del 25-12). En las 1.000 primeras daba 16,1 % (máximo 15), pero solo 409 llegan a 3.000 de diferencia, con un error típico de 1,8 puntos. Con 4.000 da 12,6 ± 0,8 %. Los límites no cambian.

**Lo que queda:**

- **Los empujes.** Front-to-back prefiere el centro y evita los laterales, y eso le cuesta unos 2 pp (−1,32, −2,77 y −2,07 en tres muestras). En las timelines pro toma tantas torres laterales como el resto (+0,01 ± 0,10). No se tocó aquí porque K10 pedía entonces de 1 a 3 torres más para split entre medianas, y ya daba 4 y 4 con el empuje lateral de front-to-back al 90 %. Desde #2028 [compara medias](#k10-torres-laterales-de-media-2028) ([#2110](https://github.com/nbfrodri/riftlegends/issues/2110)).
- **Cuántas cazadas hay.** Tampoco tiene apoyo en los pros: cada equipo de front-to-back trae unas 0,45 menos por partida en la simulación, y en las timelines +0,09 ± 0,10. Va en el mismo issue.
- **El escalado tardío no necesita arreglo.** En los drafts pro gana menos que Pick, 7,5 ± 2,7 pp, igual que en la realidad (7,4 ± 6,4, con solo 70 equipos). Antes de este paso la simulación daba 10,0 ± 2,7.

#### Disponibilidad de definitivas (#339)

> Revisado el 27-11 sobre el estado por jugador: ver la [ampliación del 27-11](#ampliación-27-11-definitivas-y-hechizos-como-recursos-con-recarga-339-374), que manda donde difiera.

| Estado por campeón | Regla |
| --- | --- |
| Por aprender | El nivel sale de #338. Desbloqueo por defecto en el nivel 6 (el dato de juego puede traer otro). Sin ventana de explotación. |
| Lista | Desde el desbloqueo, o cuando el segundo de partida alcanza `readyAt`. |
| En recarga | Al usarla, `readyAt = segundo de uso + recarga efectiva`. |

**Recarga real (#340, #338).** La recarga base sale de `cooldownTime` de CommunityDragon por rango de la definitiva. El rango sube con el nivel del campeón (niveles **6, 11 y 16**, #338). La aceleración de habilidad (`haste`) viene de los objetos (#338) y se aplica en entero: `recarga efectiva = round(base × 100 / (100 + haste))`, mitad hacia par, en segundos. Una subida de rango o de objetos solo cambia los usos futuros. Un dragón hextech sí acorta lo que falta de las recargas de su lado ([#911](35-objetivos-del-parche.md#tipos-de-dragón)).

| Campeón | Recarga base por rango (s) | Con 40 de aceleración (rango 1) |
| --- | --- | ---: |
| Thresh | 120 / 100 / 80 | 86 |
| Malphite | 130 / 115 / 100 | 93 |
| Galio | 180 / 160 / 140 | 129 |
| Jinx | 85 / 65 / 45 | 61 |
| Yasuo | 70 / 50 / 30 | 50 |

Los valores son ejemplos del dato de juego, no constantes del código. **120 / 100 / 80 s** solo se usa si falta el dato y queda marcado como `estimated`. El tiempo de partida es `(minute − 1) × 60 + second`. El selector consulta la disponibilidad al empezar el minuto. Resolver por segundo e ID de disputa y comprobar de nuevo la disponibilidad antes de cada resolución. Aplicar los usos al cerrar la disputa para que la siguiente vea la recarga, incluso si coincide en segundo. Detener la resolución al caer el nexo.

**Resolución.** Fijar los participantes de cada lado antes de calcular la probabilidad. En una pelea 5v5 cuentan los cinco roles. En cazadas, ganks, dives e invasiones disputadas cuentan los participantes locales. Las disputas de objetivo o asedio valoran a quienes pueden intervenir y las capturas sin oposición tienen ajuste cero. En `edge`, cada definitiva lista aporta **1 punto** (10.000) a su lado. Si el portador tiene `engage` o `wombo`, añadir hasta **0,5 puntos** según el peso de esa identidad en el plan (100 % si es la única, 75 % o 25 % si conviven dos). Restar ambos lados y acotar el margen a **4 puntos** (40.000) por disputa. Es un factor de estado temporal, aplicado una vez antes del riesgo. El tope de composición sigue aplicándose a sus cuatro factores.

| Efecto de las definitivas | Regla |
| --- | --- |
| Ventaja en la disputa | Cada definitiva lista suma 1 punto a su lado, hasta 0,5 más para `engage` o `wombo`. El margen se acota a 4 puntos. Más definitivas listas nunca bajan la probabilidad (U2). |
| Ventana tras el uso | Al gastar sus definitivas, el rival busca pelea u objetivo mientras duren las recargas (K13). |
| Plan de cada identidad | Fuerza o evita la pelea según las definitivas listas de ambos lados (tabla siguiente). |
| Causa en el desglose | «Pelearon sin la ulti de su jungla», solo si participó y estaba en recarga. |

**Uso y ventana.** Registrar los usos de ambos lados incluso si pierden. Como punto de partida, gastar hasta tres definitivas listas por lado en un 5v5 u objetivo disputado y hasta una en una jugada local o un asedio disputado. Priorizar portadores clave para el plan y desempatar por orden de rol. La ventana para el rival empieza tras el uso y dura hasta `readyAt`. Una definitiva aún por aprender carece de ventana de explotación.

| Identidad | Fuerza la jugada cuando… | Espera o busca otra jugada cuando… |
| --- | --- | --- |
| Poke / asedio | El rival ha gastado su iniciación. Aprovecha para desgastar o asediar un objetivo. | El rival conserva su entrada y el equipo tiene su disengage en recarga. |
| Engage / wombo | Su iniciador está listo y el rival tiene menos definitivas listas o ha gastado protección. | Su iniciador está en recarga ante un rival listo para responder. |
| Front-to-back | El carry y su protector están listos para una pelea frontal. | Falla una de esas definitivas y la entrada rival sigue lista. |
| Pick | Su control está listo y el objetivo aislado o su protector ha gastado la definitiva. | El control propio se está recargando y el rival conserva su respuesta. |
| Split 1-3-1 | Su duelista está listo y el rival ha gastado las definitivas que pueden frenar la presión lateral. | El duelista está en recarga y el rival tiene su respuesta lista. |
| Dive | Su entrada está lista y el protector rival está en recarga. | Falta su definitiva de entrada y el rival conserva peel. |
| Tempo temprano | Tras el desbloqueo, llega antes a la disputa con sus definitivas listas o con las del rival en recarga. | Sus definitivas clave están en recarga y el rival puede contestar. Los ganks anteriores al desbloqueo siguen el plan temprano. |
| Escalado tardío | Tras el pico, el carry y su protector están listos para aprovechar una recarga rival. | Aún no alcanzó su pico o su carry está en recarga frente a un rival listo. |

La tabla modifica el peso de una propuesta válida en el selector de jugadas. Identificar los roles clave por los rasgos de cada plan y desempatar por orden de rol. Como estimación inicial, sumar o restar **600** según la condición, **1.200** para engage / wombo, y ponderar identidades principal y secundaria. Si coinciden condiciones, prevalece esperar. Tras un gasto, el rival puede aprovechar la ventana para forzar pelea o tomar un objetivo disponible según su plan.

**Hechos y determinismo.** Guardar como datos opcionales del hecho los roles participantes que estaban en recarga, las definitivas gastadas y sus nuevos `readyAt`. La causa puede decir «Pelearon sin la ulti de su jungla» cuando participó y estaba en recarga. Publicar el estado por rol en el snapshot para el cara a cara de #337. En un log antiguo sin esos datos, el estado queda desconocido. Usar segundos enteros y punto fijo 10.000 según el [plan 05](05-rng-determinismo.md). Los temporizadores y la selección de usos reutilizan el orden de la jugada. Mantener los flujos de azar existentes y subir `SIM_VERSION` con los primeros hechos o resultados modificados.

### Invariantes y calibración

El ganador sigue siendo el equipo que derriba el nexo en el bucle por minuto. El nexo fija la duración. El límite de seguridad solo detecta un fallo de simulación. #326 actúa sobre atribución y estadísticas, y cambia el oro a por jugador (los totales por lado no cambian al repartir). La ventaja de oro relativa, #320 y #339 pueden cambiar qué disputas ocurren y sus probabilidades para un draft dado. En cada entrega que cambie los bytes, subir `SIM_VERSION` desde la versión vigente y regenerar los goldens afectados con `pnpm goldens:update`, según el [plan 05](05-rng-determinismo.md). Leer los hechos previos y conservar sus estadísticas guardadas. Reutilizar punto fijo y RNG por ámbito en el núcleo puro.

Ampliar `packages/core/match/calibration` sobre las **1.000 semillas** actuales por pool (control y empaquetado, **600** para K1). Mantener K1–K5. Aplicar el mismo filtro y cálculo de percentiles que en la muestra real. Las tolerancias son provisionales y están en puntos porcentuales (pp). Informar por rol y pool del tamaño, media, percentiles y desvío.

| Banda | Comprobación Monte Carlo |
| --- | --- |
| K6 · Bajas y participación | Media por rol a 3,5 pp o menos de la cuota de bajas observada y a 6 pp o menos de KP (ensanchado de forma provisional en #361; antes 3 y 5). Cada extremo P10/P90 a 6 y 9 pp (antes 8), respectivamente. Asistencias por baja entre 2,0 y 2,6 de media por equipo-partida (referencia observada 2,28 en 4.743 equipos). |
| K7 · Daño y oro | El oro de cada rol sale de su propio libro (suma de fuentes). Medias por rol dentro de 2 pp (daño) y 1,5 pp (oro). Extremos P10/P90 dentro de 4 y 2 pp. Comparar apoyo mago y de utilidad con semillas emparejadas e igual actuación de base. |
| K8 · Nota (en verde en los cuatro pools desde #348) | En cada pool equilibrado, media por rol de 56 a 64 y distancia entre medias de hasta 5 puntos de nota. Mantener R3 como prueba controlada de mérito individual. |
| K9 · Cruces de identidades | Desde el [plan 41](41-escala-de-composiciones.md#43-bandas-de-k9): 2.000 pares por fila (1.000 por lado favorecido); en cada par, la fila activa frente a la misma semilla y alineaciones con esa fila a cero en `edge`. Suelo de 0,5 pp en las filas que miden 1,5 pp o más y de 0 en el resto; techo del pro donde lo hay (front-to-back contra engage 1,7; contra dive con dos protectores 6,4) y 10 pp en las demás. Pick contra ciego y tempo contra escalado quedan fuera. K59 compara con los drafts pro |
| K10 · Mezcla de jugadas | 600 pares por contraste (300 por lado), con semillas, atributos y rival equilibrado iguales. Comparar medianas del equipo evaluado, salvo las torres laterales, que van de media. Atribuir asedios y peleas al iniciador y torres y objetivos a quien los toma. Poke inicia **2–5** asedios en línea y al menos **1 más** que engage. Una partida con un draft de engage tiene de media entre **3,09 y 4,14** peleas 5v5 (dos o más muertes, desde el 14:00 con los diez vivos, en jungla solo desde el 20:00) contando a los dos equipos (pro 3,65, #1898), y engage inicia al menos **1 más** que poke. Split consigue de media más torres laterales que front-to-back (niveles 1–3 en top y bot), **hasta 0,85** más (pro 0,24, [#2028](#k10-torres-laterales-de-media-2028)). Tempo toma **1–2** objetivos tempranos más que escalado (dragones o heraldo antes del 14). Son estimaciones para calibrar. |
| K11 · Totales de partida | Mantener K1–K9 en sus muestras, incluida la mediana de bajas de K3 (**15–30**). En las muestras de 1.000 partidas por pool, añadir medianas de **8–15** torres (incluidas las del nexo) y **3–6** dragones (elder aparte). Las bandas nuevas son estimaciones para calibrar. |
| K12 · Ventaja en disputa (#339) | 600 pares de disputas equilibradas por grupo, con 300 por lado, misma semilla y una definitiva relevante lista frente a la misma en recarga. La tasa de victorias sube **0–4 pp** en el plan equilibrado y **0–6 pp** en engage / wombo. En situaciones sin saturación, la ventaja calculada es positiva y mayor para su iniciación. Bandas estimadas. |
| K13 · Ventana tras el uso (#339) | 600 pares de situaciones elegibles, con 300 por lado y mismo oro, fase y objetivo disponible. Con una definitiva rival recién gastada, el equipo evaluado inicia peleas o intentos de captura **3–15 pp** más a menudo que si esa definitiva sigue lista. Al recuperarse, el ajuste de ventana es cero. Banda estimada. Mantener K1–K11. |
| K16 · Oro final (#353) | Fuente: Leaguepedia, 2.378 partidas de las seis ligas (jq abajo). En las partidas de 30 a 34 min (781 en el pro): oro total mediana **123.359** (P10–P90 115.698–131.639); ventaja final del ganador P10 / P50 / P90 = **5.896 / 10.557 / 14.954**; sobre todas, los ganadores por detrás en oro son el **0,8 %**. Banda del juego (1.000 partidas por pool): oro total mediana a ≤ 10 % del pro; mediana de la ventaja del ganador entre **7.500 y 13.000**, P90 ≤ **20.000**, P10 ≥ **+2.000**; ganadores por detrás **≤ 5 %**. |
| K14 · Ventaja de oro (#326) | Mantener **K4**: 3.000 de oro en contra al minuto 20 gana el 15–30 %. Con 1.000 en contra al minuto 5 y atributos iguales, el equipo gana menos que con la fórmula anterior (se espera 35–47 %). Con 3.000 en contra al minuto 35, gana igual o más que en K4 y menos del 40 %. Con ambos equipos por encima del build completo, la ventaja de oro no mueve la tasa más de 3 pp. Bandas estimadas. |
| K15 · Curva de poder | 600 pares por pareja (temprana–media, media–tardía y temprana–tardía), 300 por lado, atributos iguales: cada composición gana **45–55 %**. La mediana de duración de las victorias tempranas es al menos **2 min** menor que la de las tardías. Con ventaja relativa menor que el 5 % al minuto 20, la tasa de victoria temprana desde ahí baja al menos 5 pp frente a su versión sin `earlyFade`. Bandas estimadas. |

### Larvas del vacío (#361)

Primer objetivo de la partida: **un solo grupo de 3**, sin reaparición, en el foso del barón. Valores del parche vigente según la LoL Wiki (comprobados el 24-11-2026).

| Dato | Valor |
| --- | --- |
| Aparición | 8:00 (`rules.objectives.grub.first` = 480) |
| Desaparición | 14:45 (`despawn` = 885): se disputa mientras `minuto < minuteOf(885)`, es decir, hasta el minuto 14 |
| Heraldo | 15:00 (`herald.first` = 900; antes 14:00) y barón a las 20:00 |
| Oro | 150 por larva para el equipo (30 × 5 jugadores) |
| Experiencia | 65 por larva en el juego; la simulación no modela experiencia, así que no se usa |

- **Disputa** (contest 14, flujo propio: no mueve los demás). **Una sola disputa por el grupo** (decisión del usuario, 24-11-2026), en el primer minuto elegible (8:00) y mientras el grupo siga sin tomar. El ganador (`objective`) se lleva las 3 larvas; con **15 %** de probabilidad (1.500 de 10.000; desde #1395 el calendario variable usa `rules.plays.grub.split`, 2.400; tirada del propio flujo del contest) se reparten **2–1**. Un único evento `grub` en `baron-pit` con `grubs: { blue, red }` y el oro por larva de cada lado.
- **Efecto:** cada larva es un acumulado permanente del lado que la tiene. **Solo sube la probabilidad de que un empuje ganado tome la estructura** (**+100** por larva; con las 3, `voidmites` suma otros **+150**), sin puntos en el borde del asedio ni causa propia. Una primera versión sumaba puntos de asedio con causas `grubs` y `voidmites`, pero sacaba K6 de banda. En un reparto 2–1 nadie llega a 3.
- **Calibración** (1.000 semillas por pool, 600 en K1): K1 0,742 / 0,740, K2 mediana 31 (P5 24, P95 39), K3 22, K4 23,7 % / 21,4 %, K5 0,533 / 0,534 (control / empaquetado). Con efectos del doble de tamaño K4 caía al 14 %. **Topes de K6 ensanchados de forma provisional** (cuota de bajas 3 a 3,5 pp; participación 5 a 6 pp y extremos P10/P90 8 a 9 pp): K6 está muy cerca de sus topes y cualquier cambio de ritmo de la partida lo mueve unas décimas; sin efecto de larvas pasa, con el efecto mínimo no.
- Los efectos de los buffs de objetivo sobre las jugadas son del #362 y el sesgo por lado, del #363.

### Rachas de bajas y KDA (#366)

| Prueba | Resultado esperado |
| --- | --- |
| KDA por semilla | Los hechos cuadran por jugador y equipo. Nadie se mata ni asiste su propia muerte. |
| Rachas | Ventanas inclusivas de 10 y 30 segundos. El quíntuple requiere cinco víctimas distintas en la misma pelea, sin reapariciones. |
| Ganks | El jungla que llega a la línea aparece como autor o asistente de la baja. |
| Registro y resultado | Ambos muestran la racha y su autor en español e inglés. |

**K18 · Pentakills (#366).** Fuente: Leaguepedia (CC BY-SA), `ScoreboardPlayers.Pentakills` por rol en las ligas principales de 2021 a 2025, 13.607 partidas: **277 pentas, 2,04 % de las partidas** (ADC 185 = 67 %, mid 49 = 18 %, top 22 = 8 %, jungla 21 = 8 %, apoyo 0). Leaguepedia no publica dobles, triples ni cuádruples; esas se mantienen plausibles (cuádruples al menos tan frecuentes como pentas y triples más que cuádruples) sin referencia pro. Banda (1.000 partidas por pool): pentas en **1,2–3 %** de las partidas, ADC **50–90 %** de ellas y apoyo **≤ 5 %**. Antes del cambio, 0–0,1 % de las partidas.

Mecanismo: en una pelea ganada 4–0 o 5–0 hay una **racha** con probabilidad 10 % y 36 %. Un solo jugador se lleva todas las bajas de su equipo en esa pelea (ya sin asistirse a sí mismo), elegido por el reparto pro de pentas por rol (ADC 67 %, mid 18 %, top 8 %, jungla 8 %, apoyo 0,5 %) corregido por los factores de arquetipo y atributos de #346. Sus bajas se encadenan dentro de las ventanas (10 s, 30 s la quinta); el flujo `matchAttribution` usa la ranura 99. Medición (1.500 partidas, campeones reales, % de partidas con al menos una racha de ese nivel): doble 63,5, triple 7,3, cuádruple 4,3, penta 1,9; por rol, penta ADC 1,4, top y mid 0,2, jungla 0,07, apoyo 0.

Cada pelea registra segundos relativos a su primera baja mediante el flujo `matchFightTiming`. La última baja de cada racha lleva el mayor nivel alcanzado. `match.ended` enumera las rachas junto con el índice de la pelea. El KDA se sigue contando a partir de las bajas y sus participantes. Los ganks usan el calendario actual. Las jugadas de #356 quedan pendientes.

### Jugadas especiales (#508)

| Jugada | Regla |
| --- | --- |
| Primera sangre | La primera baja paga 100 de oro extra al autor y una bolsa extra de 50 si hubo asistentes. Se reparte con la bolsa habitual. |
| Racha sin morir | Se anuncia al alcanzar cada nivel de 3 a 8 bajas. Los participantes en racha pesan más en las disputas y el riesgo de ceder su recompensa reduce esa ventaja. La muerte corta la racha y paga 150, 300, 400, 500, 600 o 700 de oro extra al autor, según el nivel. |
| Exterminio | Los segundos de una pelea permiten identificar la baja que deja a los cinco rivales caídos a la vez. Solo añade un aviso y su explicación. La ventana posterior queda en #530. |
| Robo | El equipo que gana el control del foso inicia dragón, heraldo o barón. El jungla rival puede robárselo. Influyen sus mecánicas, el control de objetivos, la visión de jungla y apoyo, y la presencia de defensores y de su jungla. El ámbito `matchSteal` sortea esa resolución. El oro y la mejora son para el equipo que se lleva el objetivo. Desde #1924 también se puede robar [el barón que llega tras una pelea](#robar-el-barón-tras-una-pelea-1924). |
| Baja en solitario | El duelo de top o mid suma 60 de experiencia a la ventaja de esa línea. Cada punto de experiencia modifica en 20 unidades de punto fijo las disputas posteriores de la misma línea. Hasta #2186 pagaba además 50 de oro, que el juego real no da. |

El registro usa variantes de texto en español e inglés. Los hechos anteriores se pueden seguir leyendo. `SIM_VERSION` 15.

**Referencia pro (#508, 25-11-2026).** Leaguepedia (Cargo) no tiene primera sangre, robos, exterminios, shutdowns ni bajas en solitario. Se miden en las timelines de Riot que guarda Leaguepedia (`PostgameJsonMetadata.TimelinePage`), con una muestra de **317 partidas** de LCK, LEC, LCS, LCP y CBLOL (un script aparte; el agregado general es #527). Estimación de exterminios con la fórmula de reaparición de la wiki.

| Banda | Pro | Sim (real, 1.000 partidas) | Estado |
| --- | --- | --- | --- |
| K23 · minuto de la primera sangre P10 / P50 / P90 | 2,2 / 4,5 / 8,8 | 3 / 3 / 4 | falla |
| K23 · primera sangre con asistente | 89 % | 59 % | falla |
| K24 · bajas en solitario por partida (top y mid) | 1,19 (todas las líneas 1,79) | 2,00 | falla |
| K25 · shutdowns por partida / partidas con alguno | 4,6 / 97 % (≈ 1.070 de oro) | 1,55 / 76 % (≈ 375) | falla |
| K26 · exterminios por partida / partidas con alguno | 0,94 / 68 % | 0,08 / 8 % | falla |
| K27 · racha máxima ≥ 5 / ≥ 7 | 84 % / 43 % | 37 % / 9 % | falla |

Las bandas son el valor pro más o menos el ruido de la muestra y están como `test.fails` en la calibración: **el simulador no se ha tocado**. Desde #540, K24 y K25 se miden de otra forma ([E25](#primera-sangre-bajas-en-solitario-shutdowns-aces-y-rachas-540-1672)). Desde #1927, K26 y K27 también salen de las 1.721 timelines ([referencia nueva](#aces-y-rachas-contra-las-1721-timelines-1927)). Las bajas por partida son 29,0 en el pro y 23,7 en el sim, lo que explica parte de K25 y K27. **Robos de objetivo: no hay dato.** Riot no marca el robo en la timeline y Leaguepedia tampoco; el sim da 0,12 por partida, sin referencia. Para el barón tras una pelea sí hay una medida indirecta, desde [#1924](#robar-el-barón-tras-una-pelea-1924).

### Troceado propuesto · Fase 3 — Pipeline de contenido real

| # | Issue | Área | Issue existente | Test que lo cierra |
| --- | --- | --- | --- | --- |
| 1 | Publicar datos de juego: CC, reparto de daño, rasgos de kit, rango y recargas de definitivas con procedencia | `area:data` | #340 | T1, C8 y J1 en contratos y contenido real, ficticio y antiguo. Parte de #321. |
| 2 | Limitar `resistVsDamage` a línea (#320) | `area:core` | #320 | C7 en counters de línea y equipo. Tras 1. |
| 3 | Atribuir bajas y asistencias por rol (#326) | `area:core` | #326 | R1, R4 y K6. |
| 4 | Ganar oro por jugador y repartir daño por rol (#326) | `area:core` | #326 | G1, R2, R4 y K7. Tras 3. |
| 5 | Calcular la nota común por rol (#326) | `area:core` | #326 | R3 y K8. Tras 4. |
| 6 | Detectar identidades desde el catálogo compartido (#320) | `area:core` | #320 | C8 en umbrales, empates, ausencia de identidad y drafts parciales. Tras 1. |
| 7 | Puntuar perfil de daño frente a primera línea y control contra carries (#320) | `area:core` | #320 | C7 en daño mixto y verdadero neutros, C8 en monotonía del perfil de daño. Tras 1 y 4. |
| 8 | Aplicar cruces de identidades, coherencia y tope global (#320) | `area:core` | #320 | C7 en cruces, C8 en coherencia y topes, y K9. Tras 6 y 7. |
| 9 | Leer cruces de composición en picks y bans (#320) | `area:draft` | #320 | C9. Tras 8. |
| 10 | Ventaja de oro relativa con saturación por build completo (#326) | `area:core` | #326, usa precios de #338 | G2, G3, K4 y K14. Sube `SIM_VERSION`. Tras 4. |
| 11 | Curva de poder y desgaste temprano (#320) | `area:core` | #320 | V1, V2 y K15. Tras 6 y 10. |
| 12 | Definir planes por identidad y arbitrar sus jugadas (#320) | `area:core` | #320 | J1, J2 y J4 en el selector. Tras 6 y 8. |
| 13 | Resolver cazadas, asedios de poke, dives, presión lateral e invasiones (#320) | `area:core` | #320 | J3 y J4 en disputas, hechos y replay. Tras 12. |
| 14 | Calcular nivel y objetos por jugador (nivel, rango de definitiva y aceleración) | `area:core` | #338 | Niveles 6, 11 y 16 y aceleración en U1. Tras 4. |
| 15 | Simular disponibilidad y uso de definitivas con recargas reales | `area:core` | #339 | U1–U4, K12–K13 y regresión K1–K11. Usa 1 y 14. Tras 12 y 13. |
| 16 | Cara a cara por rol con el estado de definitivas | `area:core` | #337 | Reproduce el estado de U4. Tras 15. |
| 17 | Calibrar la mezcla de jugadas y los totales (#320) | `area:core` | #320 | K10, K11 y regresión de K1–K9 y K14–K15. Tras 11, 13 y 15. |
| 18 | Mostrar identidades, causas de jugadas, definitivas, minimapa y estadísticas (#320, #326) | `area:ui` | #320, #326 | C10 y J5. Tras 5, 9, 13 y 15, con la ficha de #318. |

Cada cambio de hechos actualiza y verifica sus goldens y las bandas ya vigentes. R5 comprueba el conjunto al cerrar la ampliación. Quedan para calibración las estimaciones de visión, presión y objetivos, los puntos de cada cruce y las tolerancias iniciales Monte Carlo. La muestra de Leaguepedia fija la referencia observada.

## Ampliación 25-11: tiempos de muerte y disponibilidad por jugador (#523)

- **Estado:** aprobado por el usuario (25-11-2026; [decisiones](#decisiones-del-usuario-25-11-2026)). Issue [#523](https://github.com/nbfrodri/riftlegends/issues/523), con #339 (definitivas), #374 (hechizos de invocador) y #358 (cara a cara).
- **Objetivo:** un jugador muerto no cuenta hasta que reaparece. Toda disputa enfrenta solo a los vivos de cada lado (4 contra 5 tras una cazada antes del barón). Ganar una pelea abre una ventana con ventaja numérica para objetivos y estructuras. Un ace tardío con la base abierta puede terminar la partida. El cara a cara muestra al muerto en gris con su cuenta atrás.
- **Hoy:** el motor no guarda muertes. Las disputas usan el perfil del equipo entero, las bajas de una pelea no afectan a la siguiente y la única secuela de una pelea es `fightPushAt` (puntos de asedio el minuto siguiente). Todas las disputas de un minuto se resuelven sobre el estado del inicio del minuto.

### Referencia pro: qué se puede medir

Las tablas Cargo de Leaguepedia (`ScoreboardGames`, `ScoreboardTeams`, `ScoreboardPlayers`) solo dan totales por partida, sin segundos de ninguna baja, objetivo o estructura. Lo que sí hay es la **timeline de Riot** que Leaguepedia guarda por partida: `PostgameJsonMetadata.TimelinePage` apunta a la página `V5 data:<id>/Timeline`. Trae `CHAMPION_KILL` (víctima, autor, asistentes y milisegundo), `ELITE_MONSTER_KILL` (tipo y equipo), `BUILDING_KILL`, `LEVEL_UP` y `GAME_END`. Cobertura en 2026: LCK, LEC, LCS, LCP y CBLOL completas (≈1.800 partidas), **LPL ninguna**.

Con la timeline, el muerto se reconstruye: muere en el segundo de la baja y reaparece cuando lo marca la fórmula de abajo con su nivel de `LEVEL_UP`. No se tienen en cuenta las resurrecciones (Ángel de la Guarda, Zilean); son raras.

**Piloto (25-11-2026):** 100 partidas de la fase regular de LCK, LEC, LCS, LCP y CBLOL 2026 (una de cada cinco):

| Medida | Resultado |
| --- | --- |
| Barón tomado con **más vivos** que el rival / con menos | 62 % / 4 % (129 barones) |
| Dragón con más vivos / con menos | 23 % / 6 % (458) |
| Torre con más vivos / con menos | 47 % / 7 % (1.168) |
| Inhibidor con más vivos / con menos | 75 % / 2 % (152) |
| Tras una pelea (bajas separadas por ≤ 15 s), el ganador toma objetivo o estructura en ≤ 60 s, según el margen de bajas 1 / 2 / 3 o más | 43 % / 62 % / 80 % (819 / 219 / 183 peleas) |
| Pelea desde el minuto 25 con 4 o más muertos de un lado: el ganador termina la partida en ≤ 60 s | 56 % (91 peleas) |
| Al caer el nexo, el perdedor tiene 3 o más muertos | 73 % |
| Tiempo de muerte P10 / P50 / P90 | 16 / 40 / 55 s |

El piloto es una muestra: las bandas definitivas salen de todas las partidas con timeline, con el mismo cálculo en el pipeline (`pnpm data:timelines`, issue 1 del troceado). El pipeline solo publica los agregados (bandas y curva de nivel), nunca la timeline.

### Fórmula de los tiempos de muerte

Fuente: [LoL Wiki, «Death»](https://wiki.leagueoflegends.com/en-us/Death) (consultada el 25-11-2026). Grieta del Invocador:

`tiempo = BRW + BRW × TIF`

| Nivel | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| BRW (s) | 10 | 10 | 12 | 12 | 14 | 16 | 20 | 25 | 28 | 32,5 | 35 | 37,5 | 40 | 42,5 | 45 | 47,5 | 50 | 52,5 |

| Minuto de la muerte | TIF |
| --- | --- |
| 0:00–14:59 | 0 |
| 15:00–29:59 | `ceil(2 × (min − 15)) × 0,425 %` (pasos de 30 s; 12,75 % a los 30:00) |
| 30:00–44:59 | `12,75 % + ceil(2 × (min − 30)) × 0,30 %` |
| 45:00 en adelante | `21,75 % + ceil(2 × (min − 45)) × 1,45 %`, con tope del **50 %** |

Máximo: 78,75 s (nivel 18 desde el minuto 55). En el núcleo, todo entero: BRW en décimas de segundo (100 … 525), TIF en milésimas de punto porcentual (425, 300, 1.450 por paso; tope 50.000 sobre 100.000), producto con redondeo mitad hacia par y `respawnAt = segundo de la muerte + ceil(décimas / 10)`. La tabla vive en `rules` del contenido (`deathTimer`), no en el código, para seguir los parches.

### Lista de tests

| # | Comportamiento | Casos límite |
| --- | --- | --- |
| D1 | El tiempo de muerte sigue la fórmula de la wiki por nivel y minuto. | Niveles 1, 6, 18; 14:59, 15:00, 15:30, 29:59, 30:00, 45:00, 55:00 y 70:00 (tope); redondeo de décimas; tabla cambiada en `rules`. Tabla de casos copiada de la wiki. |
| D2 | Cada baja fija `respawnAt` de la víctima. Hasta ese segundo no participa en nada; desde ese segundo, sí. | Reaparición en el mismo segundo que una disputa, muerte en el segundo 59 que cruza el minuto, dos bajas del mismo jugador imposibles mientras está muerto, nexo antes de reaparecer. |
| D3 | Una víctima siempre está viva, y el autor y los asistentes también. | Equipo con un solo vivo, ace (no quedan víctimas), lado sin vivos que no puede ganar una pelea ni asistir. Propiedad sobre miles de partidas. |
| D4 | Las disputas de un minuto se resuelven en orden de segundo e ID; cada una ve las muertes y usos de las anteriores. | Cazada al 0:20 y barón al 0:40 del mismo minuto: el barón ya es 4 contra 5. Dos disputas en el mismo segundo: orden por ID. |
| D5 | **Monotonía** (propiedad): a igual resto, un vivo más en un lado nunca baja su probabilidad de ganar la disputa. Invertir lados invierte la probabilidad. | 5v5, 4v5, 1v5, 0v5 (el lado sin vivos no disputa: el rival gana sin tirada), jugador sin peso en esa disputa. |
| D6 | Cada disputa cuenta a los vivos según su **rol**: en un objetivo pesa más la jungla (castigo), en la línea solo cuentan los dos de esa línea. | Línea con su laner muerto: el rival empuja y farmea sin disputa. Objetivo con la jungla muerta. Pelea con el ADC muerto frente al apoyo muerto. |
| D7 | Una pelea ganada con ventaja numérica abre una **ventana** hasta la primera reaparición rival en la que el ganador intenta objetivos y estructuras. Sustituye a `fightPushAt`. | Ventana sin objetivo disponible ni estructura atacable, ventana que cruza el minuto, ganador también con muertos, reaparición durante la ventana que reduce la ventaja. |
| D8 | Tras un ace (o con 1 vivo como máximo) con la base abierta y tiempo suficiente, el ganador puede derribar torres del nexo y el nexo en la misma ventana. | Base sin inhibidor caído (no puede caer el nexo), ventana corta, minuto 15 con tiempos de muerte cortos frente al minuto 40. |
| D9 | Determinismo: misma semilla, mismos hechos byte a byte en Linux y Windows. Los flujos nuevos tienen su ID; añadir la ventana no mueve las tiradas de otras disputas. | Golden por semilla con `SIM_VERSION` nueva; log antiguo sin `respawnAt` legible (estado desconocido). |
| D10 | Los hechos bastan para reproducir el estado de cada jugador en cualquier segundo. El último snapshot cuadra con los hechos. | Reconstruir vivos al segundo de cada evento y comparar con el estado del motor (propiedad). |
| D11 | Cara a cara: un muerto se ve en gris con la cuenta atrás; el lector dice «muerto, reaparece en N s» / «dead, respawns in N s». | Reaparición durante la reproducción, ace, log antiguo sin datos (sin gris), movimiento reducido, ES/EN, 1280×720 sin scroll (#358). Test de componente y E2E. |
| D12 | Rendimiento: un año IA contra IA sigue en **≤ 60 s** en el Arch del usuario y el split del CI en su límite. | Medir `match.play` antes y después; objetivo ≤ +15 %. |

**Calibración** (Monte Carlo sobre las 1.000 semillas por pool; bandas iniciales a partir del piloto, se fijan con la muestra completa):

| Banda | Comprobación |
| --- | --- |
| K19 · Vivos al tomar | Barón, inhibidor y torre tomados con más vivos: a ≤ 10 pp del pro (piloto 62 / 75 / 47 %). Con menos vivos: ≤ 10 % en los tres. |
| K20 · Conversión tras pelea | Objetivo o estructura del ganador en ≤ 60 s, por margen 1 / 2 / 3+: a ≤ 10 pp del pro (piloto 43 / 62 / 80 %) y creciente con el margen. |
| K21 · Cierre tras ace tardío | Pelea desde el 25 con 4+ muertos que termina la partida en ≤ 60 s: a ≤ 12 pp del pro (piloto 56 %). Perdedor con 3+ muertos al caer el nexo: a ≤ 10 pp (piloto 73 %). |
| K22 · Tiempos de muerte | P50 a ≤ 5 s del pro (piloto 40 s); P10 y P90 a ≤ 8 s. Depende de la curva de nivel. |
| Regresión | K1–K18 en verde. Se vigilan sobre todo K2 (duración: los cierres tras ace acortan partidas), K3 y K6 (menos bajas posibles con muertos) y K16. |

### Diseño

#### Estado por jugador

`SideState` gana `players`, un registro por rol en el orden de `ROLES`:

| Campo | Significado | Lo usa |
| --- | --- | --- |
| `respawnAt` | Segundo de partida en que vuelve; vivo si `respawnAt ≤ ahora`. 0 al empezar. | #523 |
| `ult.readyAt`, `ult.rank` | Definitiva lista o en recarga ([diseño de #339](#disponibilidad-de-definitivas-339)). | #339 |
| `spells.<hechizo>.readyAt` | Recarga de cada hechizo de invocador del jugador. | #374 |

Una sola pregunta para todo el motor: `available(state, side, role, segundo)`. Un jugador **participa** en una jugada si está vivo y la jugada le afecta (local o de equipo). Las recargas siguen corriendo mientras está muerto, como en el juego. El segundo de partida es `(minute − 1) × 60 + second`, como en #339.

**Nivel.** El tiempo de muerte necesita el nivel, que llega con #338. Hasta entonces, una **curva de nivel por rol y minuto** (mediana de `LEVEL_UP` en las timelines, en `rules.levelCurve`). Cuando #338 calcule el nivel de cada jugador, sustituye a la curva sin cambiar este diseño.

#### Orden dentro del minuto

Hoy cada disputa resuelve contra el estado del inicio del minuto. Se pasa a **resolución secuencial**:

1. Cada disputa que toca saca su segundo como **primera** tirada de su propio flujo (`deriveSeed(seed, match, game, minuto, id)`).
2. Se ordenan por (segundo, ID) y se resuelven una a una. Cada una ve el estado con los hechos anteriores ya aplicados (muertes, usos de ulti y hechizos, objetivos tomados).
3. El nexo corta el minuto, como ahora.

Cambia la posición de las tiradas de todas las disputas, así que cambian todos los goldens: se hace en la misma subida de `SIM_VERSION` que las muertes. El diseño de #339 ya pedía este orden; lo reutiliza.

#### Cómo cuenta cada lado solo a sus vivos

Cada tipo de disputa tiene un **peso por rol** (enteros que suman 10.000, en `rules`, calibrables). Propuesta inicial:

| Disputa | Top | Jungla | Mid | ADC | Apoyo |
| --- | ---: | ---: | ---: | ---: | ---: |
| Línea | solo los dos de la línea | — | — | — | — |
| Jungla / invasión | 1.500 | 4.000 | 1.500 | 1.000 | 2.000 |
| Pelea | 2.000 | 2.000 | 2.000 | 2.200 | 1.800 |
| Objetivo | 1.500 | 3.000 | 2.000 | 2.000 | 1.500 |
| Asedio | 2.000 | 1.500 | 2.000 | 2.500 | 2.000 |

`presencia(lado) = Σ peso de los roles vivos` (0 a 10.000). En `edge`:

- **Causa `numbers`:** `NUMBERS_POINTS[disputa] × (presencia azul − presencia roja) / 10.000`. Monótona por construcción (D5). Es la causa que se ve en el desglose: «Pelearon 4 contra 5: su jungla estaba muerto». `down` junta a los muertos con los que siguen ocupados en otra pelea; la pantalla los distingue por las muertes del registro y de los segundos dice «no estaba disponible» (#2023).
- **Atributos de los vivos:** los factores que salen de atributos de jugador (líneas, peleas, mecánicas, maestría…) pasan de media del equipo a **suma ponderada por presencia** de los vivos: con los cinco vivos equivale a la media actual; un muerto aporta 0. Los valores de atributo son siempre ≥ 0, así que un muerto nunca suma.
- **Factores de draft** (composición, sinergias, meta, cruces): no cambian. Describen las composiciones, que siguen ahí al reaparecer; escalarlos con signo rompería la monotonía.
- **Sin vivos** en un lado: la disputa no se tira y la gana el otro (si tiene alguien vivo). La tirada se consume igual para no mover el flujo.
- **Línea** con un laner muerto: el rival gana la disputa de línea sin tirada (oro de línea y presión). Con los dos muertos, no hay disputa.

Las **bajas** solo eligen víctimas entre los vivos del perdedor (barajado del flujo de la disputa) y autor y asistentes entre los vivos del ganador (`matchAttribution`, que ya filtra por participantes). Un lado no puede perder más jugadores de los que tiene vivos. Los objetivos disputados pueden causar bajas con la misma regla que las peleas.

#### Ventana tras la pelea y cierre de partida

Sustituye a `fightPushAt`. Al terminar una pelea en la que el ganador queda con **más vivos**, se abre una **conversión** (disputa nueva, ID **46**, flujo propio) tras un retraso: 15 s fijos hasta #1396; desde entonces, sorteado de los segundos que tardaron los pro en tomar su primer objetivo tras una pelea ganada por ese margen ([plan 45](45-variedad-de-eventos.md)):

1. **Duración:** hasta la primera reaparición del perdedor que iguale los vivos. Puede cruzar el minuto: lo que no quepa sigue en el minuto siguiente con el flujo de ese minuto.
2. **Objetivo:** el mejor disponible por orden fijo: nexo si la base está abierta, barón o elder si están arriba, dragón o heraldo, y si no, la siguiente estructura de la línea más avanzada. Desempate por orden de línea.
3. **Toma:** cada intento es una disputa de asedio u objetivo con la causa `numbers` ya calculada (con 5 contra 2 casi siempre sale). Cada estructura o objetivo consume un tiempo fijo de `rules` (calibrable: p. ej. 20 s una torre, 25 s el barón con el equipo entero). Se encadenan intentos mientras quede ventana.
4. **Cierre tras ace:** si la ventana es larga (muertes tardías de 50–75 s) y la base está abierta o se abre en la ventana, la cadena llega a las torres del nexo y al nexo. La partida termina por el nexo, como siempre (M2).

La vieja ventaja de `fightPushAt` desaparece del perfil; su efecto lo dan las muertes. **Un muerto pierde su oro de farmeo:** la parte proporcional de su oro pasivo por los segundos que está muerto. K7 y K16 siguen en verde. Desde #2186 conserva [el de ambiente](38-estructuras-economia-y-cierre.md#placas-interiores-y-lo-que-vale-una-baja-2186).

##### Implementada (#530, 26-11-2026)

- La ventana vive en `MatchState.window` (`conversion-window.ts`) y cada intento es un paso del bucle del minuto (`contests/conversion.ts`, ID 46, flujo `(…, minuto, 46, segundo)`) que entra en el orden (segundo, ID). Un intento nunca empieza antes de un hecho ya contado del minuto: si uno lo retrasa, se resuelve en su nuevo segundo, por orden (#911).
- Tiempos y probabilidades en `rules.conversion` (coste por cosa, decisión de ir, nexo; el retraso sale de los pro desde #1396): tiempos por cosa (torre 11 s, inhibidor y nexo 9 s, dragón 11 s, heraldo 9 s, barón y elder 14 s), decisión de ir según la ventaja (1 vivo más 60 %, 2 vivos 90 %, 3 o más siempre) y el nexo solo con el rival en 2 vivos o menos y desde el minuto 21.
- Un empuje normal ya no se lleva el nexo salvo con una probabilidad mínima que crece pasado el minuto 30 (válvula contra partidas eternas). Para que K19 se cumpla las tomas ocurren sobre todo en ventana: empuje 2.200, inhibidor al 58 %, barón y elder sin pelea con 25 % por minuto y la pelea cuenta el 160 % de los puntos de estructura del rival abierto.
- Economía retocada para K4, K7 y K16: `passive` 1.230, torre 1.600, inhibidor 500, barón 1.100. `SIM_VERSION` 18.

#### Hechos, reproducción y cara a cara

- Cada baja del hecho (`kills[]`) lleva `respawnAt` (segundo de partida), opcional en el contrato para leer logs antiguos. Con eso el cliente calcula vivos y cuenta atrás en **cualquier segundo** sin snapshots por segundo.
- El snapshot de cada minuto añade por rol `respawnAt`, `ult` y `spells` (o `null` si está listo / vivo), para saltar a un minuto sin recorrer los hechos.
- La conversión emite sus hechos canónicos (`tower`, `baron`, `nexus`…) con la causa `numbers` y el lado iniciador.
- Log antiguo sin `respawnAt`: el estado queda **desconocido** y el cara a cara no pinta gris.
- Cara a cara (#358): retrato en gris, cuenta atrás en segundos, mismo ancho de fila. Lector de pantalla: «muerto, reaparece en N s».

#### Determinismo y versión

- Enteros y punto fijo 10.000 ([plan 05](05-rng-determinismo.md)); los tiempos de muerte no usan azar.
- ID **46** para la conversión. Los ID existentes no cambian. Sin ámbitos RNG nuevos: las víctimas usan el flujo de su disputa y los autores, `matchAttribution`.
- `SIM_VERSION` sube en la entrega que añade muertes y orden secuencial (14 si nada sube antes), y otra vez con la ventana. Goldens con `pnpm goldens:update`.

#### Rendimiento

Sin bucle por segundo: las muertes son marcas de tiempo y se consultan al resolver. El coste añadido por minuto es ordenar unas 10 disputas y leer 10 registros de jugador. Copias inmutables solo del lado tocado. D12 mide `match.play` y el año IA contra IA.

#### Cómo encajan #339 y #374

| Pieza | Sobre el estado por jugador |
| --- | --- |
| Definitivas (#339) | Cuentan solo si el portador **participa** (vivo y en la jugada). Su recarga corre aunque esté muerto. La ventana tras gastar ultis (U3) y la de muertes (D7) usan el mismo selector: el rival busca jugada mientras dure la mayor de las dos. |
| Hechizos (#374) | `spells.<hechizo>.readyAt` con recargas de los datos del juego. Flash baja la probabilidad de morir en cazadas y dives (menos muertes, D2). Teleport permite a un jugador recién reaparecido unirse a la jugada o a la ventana (acorta la ventaja numérica rival). Castigo pesa en los objetivos: sin castigo listo, la jungla pierde parte de su peso de objetivo. |
| Cara a cara (#358) | Lee los tres campos del mismo registro: gris y cuenta atrás si está muerto; iconos de ulti y hechizos atenuados con su recarga. |

### Decisiones del usuario (25-11-2026)

| # | Decisión |
| --- | --- |
| 1 | **Timelines de Riot de Leaguepedia** (`V5 data`) en el pipeline: sí, **solo agregados** (bandas y curva de nivel), nunca datos por partida. LPL queda fuera (no tiene timelines). Se añade a Créditos y al registro de decisiones. |
| 2 | **Nivel:** curva por rol y minuto desde las timelines; #338 la sustituye después sin cambiar este diseño. |
| 3 | **Resolución en orden de segundo** dentro del minuto, con una sola subida de `SIM_VERSION` y sin bucle por segundo. |
| 4 | **Un muerto pierde** la parte proporcional de su oro pasivo y de farmeo; K7 y K16 siguen en verde. Desde #2186 [sigue cobrando el de ambiente](38-estructuras-economia-y-cierre.md#placas-interiores-y-lo-que-vale-una-baja-2186), que los pros también cobran |
| 5 | **Fuerza por rol:** causa `numbers` más atributos de los vivos sumados por peso de rol; los factores de draft no cambian. |
| 6 | **Sin resurrecciones ni estasis** por ahora. |

### Troceado (milestone «Fase 3.5 — Simulación por composiciones»; paraguas #523)

| # | Issue | Área | Test que lo cierra | Depende de |
| --- | --- | --- | --- | --- |
| 1 | #527 `data:timelines`: bandas K19–K22 y curva de nivel por rol y minuto desde las timelines; Créditos | `area:data-pipeline` | Bandas y curva reproducibles desde la caché; sin datos de partida en el repo | — |
| 2 | #528 Estado por jugador, fórmula de muerte, víctimas vivas, oro perdido al morir y resolución secuencial por segundo | `area:core` | D1–D4, D9, D10 y K22; `SIM_VERSION` | #527 (curva) y #525 (refactor de `state.ts`) |
| 3 | #529 Las disputas cuentan solo a los vivos por peso de rol | `area:core` | D5, D6 y K19; regresión K1–K18 | #528 |
| 4 | #530 Ventana de conversión tras pelea y cierre tras ace; retirar `fightPushAt` | `area:core` | D7, D8, K20 y K21; `SIM_VERSION` | #529 |
| 5 | #531 Cara a cara: muerto en gris con cuenta atrás | `area:ui` | D11 (componente y E2E) | #528; junto a #358 |
| 6 | #532 Rendimiento del año IA contra IA | `area:core` | D12 | #530 |

#339 y #374 mantienen sus issues y se construyen sobre el estado de #528.

## Ampliación 27-11: definitivas y hechizos como recursos con recarga (#339, #374)

- **Estado:** aprobado por el usuario (27-11-2026; [decisiones](#decisiones-del-usuario-27-11-2026)). Issues [#339](https://github.com/nbfrodri/riftlegends/issues/339) y [#374](https://github.com/nbfrodri/riftlegends/issues/374); la UI va con #358 y #531. Definitivas implementadas en #339 ([qué quedó](#definitivas-implementadas-339-28-11-2026)) y hechizos en #374 ([qué quedó](#hechizos-implementados-374-28-11-2026)).
- **Objetivo:** cada jugador lleva su definitiva y sus dos hechizos de invocador como recursos con recarga real. Un recurso listo ayuda a su lado en las disputas donde cuenta; al usarlo entra en recarga y el rival tiene una ventana.
- **Qué cambia respecto al [diseño del 23-11](#disponibilidad-de-definitivas-339):** se apoya en el estado por jugador de #528, cuenta solo a los vivos (#529), mide la ventaja en fracciones de un jugador vivo en lugar de puntos sueltos, no añade tiradas y aplaza la tabla por identidad hasta que exista el selector de jugadas de #356. Donde las dos secciones difieran, manda esta.
- **Base:** `SIM_VERSION` 18 (con #530, PR #612), `PlayerState` en `match/player-state.ts`, `rules.presence` y `rules.levelCurve`, y `ultCooldown` por rango ya en `content/real/champions/kits.json` (#340), aún sin publicar en el contrato de campeón.

### Lista de tests

| # | Comportamiento | Casos límite | Bandas |
| --- | --- | --- | --- |
| U1 | La definitiva se desbloquea en el nivel 6 y sube de rango en el 11 y el 16 (nivel de `rules.levelCurve` hasta #338). Al usarla, `readyAt = segundo + round(recarga del rango × 100 / (100 + aceleración))`, mitad hacia par. | Nivel 5 y 6 exactos, subida de rango durante la recarga (solo cambia el uso siguiente), aceleración 0 y alta, recuperación en el mismo segundo que una disputa, campeón sin dato (120 / 100 / 80 s, `estimated`). | — |
| U2 | **Monotonía** (propiedad): a igual resto, una definitiva lista más en un participante nunca baja la probabilidad de su lado. Invertir lados invierte la ventaja. | Ambos lados cargados o vacíos, portador muerto o con peso 0 en la disputa, captura sin oposición (ajuste 0), engage / wombo con la mayor ventaja. | K12 |
| U3 | **Ventana:** con más definitivas listas que el rival, sube la frecuencia de pelea y de disputa de objetivo de ese lado. Al recuperarse el rival, el ajuste vuelve a 0. | Objetivo en reaparición (no hay disputa), recargas de los dos lados a la vez, definitiva aún por aprender (no abre ventana), ventana que cruza el minuto. | K13 |
| U4 | **Tope:** como mucho 3 definitivas por lado en pelea u objetivo y 1 en una jugada local. La diferencia máxima de definitivas vale menos que un jugador vivo de más. | 5 contra 4 con todas las del lado de 5 en recarga: sigue siendo favorito. Desempate de portadores por rasgo `engage` / `wombo` y después por orden de `ROLES`. | K12, K19 |
| U5 | Solo cuenta y se gasta la definitiva de quien **participa** (vivo y con peso en la disputa). La recarga corre aunque esté muerto y no se reinicia al reaparecer. | Portador que muere en la misma pelea (la gastó), muerto durante toda la recarga, reaparición antes de `readyAt`. | — |
| H1 | **Asignación:** cada jugador lleva dos hechizos distintos según su rol y campeón; Castigo solo el jungla. La tabla por rol es editable en `rules` y el campeón puede sobrescribirla. | Contenido ficticio (solo tabla por rol), campeón sin dato, override con hechizo repetido (lo rechaza Zod), rol flex. | — |
| H2 | Recarga real de cada hechizo desde los datos del juego (Flash 300 s), sin aceleración. | Hechizo sin dato (falla el pipeline), recarga que acaba justo en el segundo de una disputa. | — |
| H3 | **Monotonía** (propiedad) por hechizo y disputa: con el hechizo listo, la jugada que favorece nunca empeora para su lado. | Hechizo que no aplica a esa disputa (ajuste 0), modificador por rasgos del rival en su máximo, lados invertidos. | K28 |
| H4 | Cada hechizo aplica en sus disputas (tabla de efectos) y **se gasta** si aportó, gane o pierda su lado. En recarga no aporta. | Flash del laner gankeado, Ignite en un duelo de línea, Teleport del top en un dragón, dos hechizos del mismo jugador en la misma pelea. | K28, K29 |
| H5 | El jungla vivo tiene siempre Castigo para los objetivos; el robo de #508 no cambia. | Jungla muerto (sin Castigo, ya cubierto por #529), robo con Castigo rival. | — |
| C1 | **Interruptor neutro:** con todos los puntos de recursos a 0 y la ventana apagada, los hechos son idénticos byte a byte a los de `SIM_VERSION` 18. Ningún flujo de azar existente cambia de posición. | Misma semilla en Linux y Windows; partida que acaba antes del minuto 6 (sin definitivas). | — |
| C2 | Los hechos guardan qué se gastó, su nuevo `readyAt` y quién participó con el recurso en recarga; el snapshot por minuto basta para reconstruir el estado en cualquier segundo. | Log antiguo sin estos campos (estado desconocido), causa «Pelearon sin la ulti de su jungla» solo si participó y estaba en recarga, «Cazaron a su mid sin flash». ES/EN. | — |
| C3 | Cara a cara (#358, #531): definitiva y hechizos de cada jugador con su icono; en recarga, atenuados con los segundos que faltan; el lector dice «Flash en recarga, 2:10». | Jugador muerto (manda el gris de #531), log antiguo (sin iconos), sin caché (iconos de reserva), movimiento reducido, 1280×720 sin scroll ni recortes. Test de componente y E2E. | — |
| C4 | Rendimiento: `match.play` sube como mucho un 5 % por entrega y el año IA contra IA sigue en el presupuesto de #532 y #584. | Medir antes y después con el benchmark de #532 en la máquina libre. | — |

**Calibración** (Monte Carlo sobre las 1.000 semillas por pool, sin ensanchar bandas existentes):

| Banda | Comprobación |
| --- | --- |
| K12 Ventaja de la definitiva | Se mantiene: con una definitiva relevante lista frente a la misma en recarga, la tasa sube **0–4 pp** (equilibrado) y **0–6 pp** (engage / wombo). |
| K13 Ventana tras el uso | Se mantiene: con una definitiva rival recién gastada, el lado evaluado inicia peleas u objetivos **3–15 pp** más a menudo. |
| K28 Flash en el gank | Pares de ganks con la misma semilla: contra un laner sin Flash, el gank gana **0–6 pp** más que contra el mismo con Flash. Estimada. |
| K29 Usos por partida | Definitivas y Flash usados por jugador y 30 min, por rol, a ≤ 25 % de la mediana pro, o banda estimada si el dato no existe ([decisión 5](#decisiones-del-usuario-27-11-2026)). |
| Regresión | K1–K22 en verde. Se vigilan K2 (duración), K6 (bajas), K16 (oro) y K19–K21 (conversión). |

### Diseño

#### Datos por jugador

`PlayerState` gana dos campos; el resto del registro (#528) no cambia.

| Campo | Significado |
| --- | --- |
| `ultReadyAt` | Segundo de partida en que la definitiva vuelve a estar lista. 0 al empezar; antes del nivel 6 no cuenta. |
| `spells` | Dos entradas `{ id, readyAt }` en el orden de la asignación. |

`MatchContext` precalcula por jugador, al montar la partida, la recarga por rango de su definitiva, sus dos hechizos con su recarga y sus rasgos de kit. Durante la partida solo se leen y, al gastar, se copia el registro del jugador tocado.

#### De dónde salen las recargas

| Recurso | Fuente | Respaldo |
| --- | --- | --- |
| Recarga de la definitiva por rango | `ultCooldown` de CommunityDragon (#340), ya en `kits.json`; se publica como campo opcional del contrato de campeón. | 120 / 100 / 80 s marcado `estimated` (también en el contenido ficticio). |
| Rango | Nivel por rol y minuto de `rules.levelCurve`; #338 lo sustituye por el nivel de cada jugador. | — |
| Aceleración de definitiva | Objetos de #338. Hasta entonces, una curva por minuto en `rules.ultHaste` marcada `estimated` ([decisión 1](#decisiones-del-usuario-27-11-2026)). | — |
| Recarga de hechizos | `summoner-spells.json` de CommunityDragon (`cooldown`), en el pipeline con parche fijo, como los sonidos (#472). Sin aceleración de hechizos (botas y runas fuera). | El pipeline falla: no se inventan. |
| Hechizos de cada jugador | Par más usado por campeón y rol en Leaguepedia (agregados, mínimo 20 partidas); si no llega, tabla por rol en `rules.summoners` (top Flash + Teleport, jungla Flash + Castigo, mid Flash + Ignite, ADC Flash + Heal, apoyo Flash + Ignite) ([decisión 3](#decisiones-del-usuario-27-11-2026)). | Tabla por rol. |

#### Cómo los usa una disputa

Todo en enteros y punto fijo 10.000 ([plan 05](05-rng-determinismo.md)). La unidad es **un jugador vivo**: lo que vale en `numbers` un rol vivo en esa disputa (`NUMBERS_POINTS × peso del rol / 10.000`, #529). Así un recurso nunca vale más que una persona, y el desglose lo compara con algo que se entiende.

1. **Participantes:** los vivos con peso en la disputa, como en #529.
2. **Definitivas que cuentan:** las listas de los participantes, hasta 3 por lado en pelea u objetivo y 1 en una jugada local (gank, duelo, asedio). Primero los portadores con `engage` o `wombo`, después por `ROLES`.
3. **Puntos:** cada definitiva que cuenta vale **¼ de jugador** de su rol; con `engage` o `wombo`, **⅜**. La diferencia entre lados se acota a **¾ de jugador** y entra en `edge` como causa `ultimates`, así que nunca pesa más que un jugador vivo de más (U4).
4. **Hechizos:** cada hechizo listo de un participante suma su fracción en las disputas de la tabla, con un modificador entero por rasgos del rival. Causa propia por hechizo (`flash`, `ignite`…).
5. **Gasto:** al cerrar la disputa, todo recurso que contó pasa a recarga en los dos lados, gane o pierda. La siguiente disputa del minuto (orden segundo e ID, #528) ya lo ve.

| Hechizo | Disputas donde cuenta | Fracción inicial | Modificador |
| --- | --- | --- | --- |
| Flash | Gank (defensa del laner), pelea | ⅛ | — |
| Teleport | Objetivo, pelea | ⅛ | — |
| Ignite | Duelo de línea, gank (atacante) | ⅛ | ×1,5 si el rival tiene `sustain` |
| Exhaust | Pelea, gank (defensa) | ⅛ | ×1,5 si el rival tiene `dive` o `engage` |
| Heal / Barrier | Duelo de línea, pelea | 1⁄16 | — |
| Cleanse | Pelea | 1⁄16 | ×1,5 con 2 o más tipos de CC duro rival (`ccKinds`) |
| Castigo | Objetivo | — | Siempre listo con el jungla vivo; lo sigue modelando el robo de #508 ([decisión 4](#decisiones-del-usuario-27-11-2026)). |

Las fracciones son el punto de partida y viven en `rules.cooldowns`; se calibran con K12, K28 y K29. Cuando existan cazadas, dives e invasiones (#356), Flash, Exhaust y Cleanse se añaden a esas filas.

**Ventana tras el gasto (U3).** Hoy no hay selector de jugadas: la pelea y los objetivos se deciden con una tirada de frecuencia. La ventaja de recursos sube ese umbral para el lado con más definitivas listas (+15 % por definitiva de diferencia, hasta +45 %), con **la misma tirada**. La tabla por identidad del 23-11 (cuándo fuerza y cuándo espera cada plan) entra con el selector de #356 ([decisión 2](#decisiones-del-usuario-27-11-2026)).

#### Azar, versión y goldens

| Tema | Regla |
| --- | --- |
| Tiradas | Ninguna nueva: quién gasta y qué cuenta es determinista, y la ventana cambia un umbral, no la posición de la tirada. Si alguna vez hiciera falta azar, se reserva el ámbito `matchCooldowns` (10) en `rng/scopes.ts`, para no mover los flujos existentes. |
| `SIM_VERSION` | 19 con #339 y 20 con #374 (dos entregas). Cada una regenera goldens (`pnpm goldens:update`), el digest del replay de temporada y las capturas visuales afectadas. |
| Contrato | Campos opcionales en el hecho (`spent` por lado: rol, recurso, `readyAt`; `onCooldown`: roles que participaron con el recurso en recarga) y en el snapshot por rol (`ultReadyAt`, `spells`). Sin ellos, estado desconocido. |

#### Rendimiento

Sin bucle por segundo ni temporizadores: los recursos son marcas de tiempo que se leen al resolver. Por disputa, como mucho 10 lecturas de registro y una suma; las recargas por rango y los hechizos se precalculan al montar la partida. Se mide con el benchmark de #532 (C4) antes de cada PR, con la máquina libre.

#### Qué muestra la UI (#358, #531)

| Sitio | Qué se ve |
| --- | --- |
| Cara a cara | Junto al campeón, el icono de la definitiva y de los dos hechizos (16 px). Listo: a color. En recarga: atenuado con los segundos que faltan en cifras tabulares. Muerto: manda el gris de #531. |
| Desglose | Causas en palabras: «Pelearon sin la ulti de su jungla», «Cazaron a su mid sin flash», «Tenían dos ultis más listas». |
| Lector de pantalla | «Ulti lista» / «Ultimate ready», «Flash en recarga, 2:10» / «Flash on cooldown, 2:10». |
| Iconos | Oficiales de CommunityDragon (icono de la R del campeón y de cada hechizo), con las comprobaciones de la caché y dentro de la espera de #555; sin caché, iconos propios. |

Cabe en 1280×720 con las columnas de #502 y #548. Los textos nuevos no llevan flechas ni el punto medio como separador.

### Decisiones del usuario (27-11-2026)

| # | Decisión |
| --- | --- |
| 1 | **Aceleración de la definitiva** hasta #338: curva por minuto estimada en `rules.ultHaste`; #338 la sustituye sin cambiar el diseño. |
| 2 | **Ventana tras el gasto genérica ya** (umbral de la tirada de frecuencia); la tabla por identidad llega con el selector de #356. |
| 3 | **Hechizos por campeón y rol desde Leaguepedia** (`ScoreboardPlayers`, solo agregados, mínimo 20 partidas), con la tabla por rol de respaldo. |
| 4 | **Castigo siempre listo** con el jungla vivo; el robo de #508 no cambia. |
| 5 | **Referencia de K29** desde las páginas `V5 data` de Leaguepedia (solo agregados) si traen los usos; si no, banda estimada. |
| 6 | **Dos entregas:** #339 y después #374, con una subida de `SIM_VERSION` cada una. |

### Definitivas implementadas (#339, 28-11-2026)

| Tema | Qué quedó |
| --- | --- |
| Código | `match/ultimates.ts`: estado (`locked`, `ready`, `cooldown`), recarga, qué cuenta en cada disputa y la ventana. `PlayerState.ultReadyAt`; `MatchContext` guarda por rol la recarga por rango y si es portador clave (`engage` o `wombo`). |
| Reglas | `rules.ultHaste` (curva por minuto, estimada hasta #338: 0 hasta el minuto 8 y 60 desde el 35) y `rules.cooldowns.ult`. |
| Valor | **400** por 10.000 de un jugador vivo de su rol (**600** si es clave), tope **1.200** del jugador que más vale en la disputa. El ¼ y ⅜ de partida daban +30 pp por definitiva y rompían K12: con `NUMBERS_POINTS` calibrado para K19, un jugador vivo decide casi cualquier disputa. Con 600 / 900 (centro de K12) K4 caía por debajo del 15 % en el contenido ficticio: el equipo con dos campeones `engage` ganaba en cada disputa y las remontadas bajaban. Con 400 / 600 K12 queda en la mitad baja de la banda y K4 vuelve. |
| Orden | Cuentan las de más valor; empate, clave y después `ROLES`. Así se cumple U2 aunque el peso del rol cambie entre disputas. |
| Dónde | Pelea y objetivos: hasta 3 por lado. Línea, gank y asedio: 1. Un empuje con varias estructuras gasta solo en la primera. |
| Ventana | +15 % por definitiva lista de diferencia (hasta +45 %) en la tirada de pelea y en la de barón o anciano sin pelea. |
| Hechos | `spent` (rol, recurso, `readyAt`) y `onCooldown` en `match.event`; `ultReadyAt` en el snapshot. Causa `ultimates`; nota «Pelearon sin la ulti de su jungla» en el registro. |
| K12 | Pelea con una definitiva lista frente a la misma en recarga (pool real, 200 partidas): **+1,3 pp**, clave **+2,4 pp**. |
| K13 | Con el rival recién gastado: peleas **+4,7 pp**, foso **+3,75 pp**. |
| K5 | La varianza de las definitivas diluye la ventaja del lado azul (4.000 partidas, pool real: 51,9 % a 51,1 %). `blueSide` pasa de 45.000 a **80.000**: 52,1–53,0 % en los cuatro pools. En #1926 baja a 30.000 con el oro por disputa y en #2005, a 20.000. K5 se mide ahora sobre **4.000 partidas** (antes 1.000): con 1.000 el ruido es de ±1,6 pp, casi la mitad de la banda, y las 1.000 primeras semillas del pool real quedan 2,8 pp por debajo de la media. La banda no cambia. |
| K6 | La participación del top ya era la cifra de K6 más lejos del pro (media +5,5 pp, P10 +8 pp sobre 27,3 %) y con las definitivas pasaba el límite. `ASSIST_BASE` del top baja de 12 a 8: media 57,1 % (pro 51,8 %). |
| K16 | La mediana de la ventaja del ganador ya estaba arriba (12,5 k en 4.000 partidas, pro 10,6 k; banda hasta 13 k) y la muestra fija la pasaba. El oro de la torre baja de 1.600 a **1.500**: 12,0 k. |
| C1 | Con los puntos y la ventana a 0, la partida de la semilla 42 es la de antes de #339 byte a byte, con el único otro cambio de código (el peso de asistencia del top) aplicado; el oro de la torre es regla y el test lo devuelve a 1.600 (`test/fixtures/neutral-42.golden`). |
| Versión | `SIM_VERSION` **20**: el 19 lo tomó #627 (sorteos de MSI y Worlds) antes de fusionar esta entrega; #374 sube a 23 (#631 y #364 tomaron el 21 y el 22). |
| C4 | Coste propio de las definitivas: ~3 % de CPU de `playMatch`; la ventana añade ~5 % de peleas. |
| Pendiente | Iconos y recargas en el cara a cara (C3), con #358. |

### Hechizos implementados (#374, 28-11-2026)

| Tema | Qué quedó |
| --- | --- |
| Código | `match/spells.ts`: asignación, dónde ayuda cada hechizo, valor y gasto. `PlayerState.spells` guarda los dos hechizos con su `readyAt`; `MatchContext` guarda las recargas y, por rol, si el campeón es `dive` o `engage` y sus tipos de CC duro. |
| Datos | `spellCooldowns` del contenido sale de `summoners.json` (CommunityDragon) en los dos contenidos. Cada campeón real lleva su par por rol (`spells`); sin par, la tabla por rol `rules.summoners`, que parte de los pares por defecto del pro (top y mid Flash + Teleport, jungla Flash + Castigo, ADC Barrera + Flash, apoyo Flash + Heal). El ficticio solo usa la tabla. |
| Dónde | Como la tabla de efectos. El gank cuenta los hechizos de la línea que golpea (bot: ADC y apoyo); el carril sale de la segunda tirada del gank, leída antes sobre una copia del flujo, así que ninguna tirada se mueve. Castigo no cuenta ni se gasta (decisión 4). Ghost aún no tiene jugada. |
| Valor | Flash, Teleport, Ignite y Exhaust **200** por 10.000 de un jugador vivo de su rol; Heal, Barrera y Cleanse **100**; ×1,5 (`boost`) con Exhaust contra `dive` o `engage` y con Cleanse contra dos tipos de CC duro o más entre los rivales de la disputa. El ⅛ y 1⁄16 del diseño valían la mitad y la cuarta parte de la ulti en ¼; #339 dejó la ulti en 400, así que los hechizos guardan esa proporción. Con ⅛ (1.250) K16 fallaba: el 5,2 % de los ganadores del pool real acababa por detrás en oro (main 4,3 %, banda ≤ 5 %). Con 200 / 100, 4,5 %. **Valores aprobados por el usuario (28-11).** |
| Ignite | Sin el ×1,5 contra `sustain`: el contrato de campeón no publica la curación. Pendiente de publicar ese rasgo. |
| Gasto | Lo que contó se gasta en los dos lados, gane quien gane, con `readyAt = segundo + recarga` (sin aceleración). |
| Hechos | `spent` y `onCooldown` reutilizan `resource` con el id del hechizo (hasta 15 por lado); `spells` en el snapshot. Una causa por hechizo (`flash`, `teleport`…). La nota del registro junta ultis y hechizos: «Pelearon sin la ulti de su jungla y los flash de su mid y su support»; en un gank, «Llegaron al gank sin el flash de su mid». |
| K28 | Gank contra un laner sin Flash frente al mismo con Flash (pool real, 200 partidas, 4.695 pares): **+0,47 pp**, nunca negativo. |
| K29 | Banda estimada: Flash 1,5–5 y ulti 3–12 por jugador y 30 min en la mediana de cada rol. Medido: Flash 2,5 (jungla) a 3,7; ulti 8,1 a 10,3. La referencia de `V5 data` (decisión 5) queda pendiente. |
| C1 | Con los puntos de los hechizos a 0, la partida de la semilla 42 es la de `SIM_VERSION` 22 byte a byte (`test/fixtures/neutral-374-42.golden`). |
| Regresión | K1–K22 en verde en los cuatro pools sin tocar ninguna banda. |
| Versión | `SIM_VERSION` **23**. |
| Cara a cara (C3) | Los dos hechizos de cada jugador, apilados en una pista fija de 20 px (iconos de 18 px) entre el campeón y el nombre (como el marcador del cliente), en el orden del snapshot. Icono oficial de CommunityDragon (`spells/<id>.png`, 64×64, en la caché con host exacto, SHA-256, tamaño máximo y cabecera PNG; la pantalla de carga lo espera, #555) y, sin caché, un dibujo propio de Lucide. En recarga, el icono se atenúa en gris y lleva encima el tiempo que falta en minutos, con formato m:ss («4:30», «0:45»; decisión del usuario del 29-11), en texto normal sin fondo, por encima de la insignia del campeón. El tiempo sale del snapshot del minuto más los `spent` de los hechos hasta el segundo de la reproducción (`spell-timers.ts`). El lector oye «Flash listo», «Barrera lista» o «Flash en recarga, 4 minutos 30 segundos»; el tooltip Caja da el nombre y el estado («Disponible» o «En recarga, vuelve en 4:30», #875). Sin ninguna columna nueva: cabe a 1280×720. Petición del usuario del 28-11, en #685. |
| Pendiente | Ulti en el cara a cara y causas en el desglose, con #358; tabla por identidad y jugada que busca al laner sin Flash, con #356. |

### Troceado (milestone «Fase 3.5 — Simulación por composiciones»)

| # | Issue | Área | Test que lo cierra | Depende de |
| --- | --- | --- | --- | --- |
| 1 | #622 Publicar `ultCooldown` en el contrato de campeón y traer hechizos (recargas, iconos y pares por campeón y rol) | `area:data-pipeline` | H1, H2 y la parte de datos de U1 | — |
| 2 | #339 Definitivas como recurso de pelea | `area:core` | U1–U5, C1, C2, C4, K12, K13 y regresión; `SIM_VERSION` 19 | #622 y #530 |
| 3 | #374 Hechizos de invocador | `area:core` | H3–H5, C1, C2, C4, K28, K29 y regresión; `SIM_VERSION` 20 | 2 |
| 4 | #358 (parte de recursos) Iconos y recargas en el cara a cara y causas en el desglose | `area:ui` | C3 | 2, 3 y #531 |

## Fase de la serie en la capa mental (#760, 29-11-2026)

Hasta ahora `draft/result.ts` pasaba siempre `stage: "regular"`, así que la presión de F7 y F9 solo contaba en el game decisivo. Ahora la temporada lee la fase de cada serie del formato (`competition/series-stage.ts`) y la lleva en `SeriesConfig.stage`, el registro de la serie y su repetición.

| Fase | Cuándo |
| --- | --- |
| `international` | Toda serie de una competición `kind: "international"`: First Stand, MSI, Worlds y el torneo personalizado |
| `final` | En una liga, la serie que corona un cuadro: la gran final (y su reset) de una doble eliminación o la última ronda de una eliminación simple de más de una serie |
| `playoffs` | El resto de series de cuadro de una liga, también los play-ins de una serie, las escaleras de la LPL y Road to MSI, que no tienen gran final |
| `regular` | Fases sin cuadro (liga, grupos y Swiss) y el draft rápido |

Por qué así: el formato no marca la final, pero el cuadro sí sabe qué serie decide su campeón. Un cuadro que solo reparte plazas (sin gran final o de una sola serie) no es la final de nada. «Internacional» sale del `kind` del formato, el mismo dato que ya separa ligas de torneos. Sin tiradas ni constantes nuevas (`PRESSURE` sigue igual). `SIM_VERSION` 25.

## Ampliación 29-11: atributos por jugador (#762)

- **Estado:** aprobado por el usuario (29-11-2026; [decisiones](#decisiones-del-usuario-29-11-2026)). Issue [#762](https://github.com/nbfrodri/riftlegends/issues/762). Va después de #760 (fase real de la serie en la simulación), que a su vez sigue a #685 y #708.
- **Objetivo:** todo atributo actúa primero en el jugador y, a través de sus jugadas, en el equipo. Un mid con poco temple en el game decisivo de una final pierde más sus duelos; el equipo lo nota en la línea de medio y en las peleas en las que él está.
- **Hoy:** los atributos de área ya cuentan por jugador vivo y por peso de rol ([#529](#cómo-cuenta-cada-lado-solo-a-sus-vivos)). El mental no: `match/mental.ts` suma la media de los cinco en todas las disputas, así que un solo jugador con mal mental vale una quinta parte en todas partes, también en duelos que no juega. La comunicación ya cuenta por vivos, pero solo en peleas y en la fase tardía, y como un sumando lineal más.

| Atributo | Hoy | Propuesta |
| --- | --- | --- |
| Temple (`composure`) | Media de los cinco, en todas las disputas, en games con presión | Por jugador, según su peso en cada disputa |
| Experiencia (`experience`) | Media de los cinco contra la presión de la fase | Por jugador; necesita la fase real de #760 |
| Resistencia mental (`resilience`) | Media de los cinco tras dos derrotas seguidas | Por jugador, con causa propia `resilience` |
| Concentración (`focus`) | Media de los cinco desde el game 4 | Por jugador |
| Constancia (`consistency`) | Ensancha la forma del día del equipo con la media | Por jugador ([decisión 5](#decisiones-del-usuario-29-11-2026)) |
| Comunicación (`communication`) | Vivos ponderados en pelea y fase tardía | Vivos ponderados también en objetivos y ganks, con curva de eslabón débil |
| Shotcalling (`shotcalling`) | El del líder, en peleas y objetivos | Igual: sigue siendo de equipo |
| Lado, confianza tras ganar y adaptación | De equipo | Igual |

### Lista de tests

| # | Comportamiento | Casos límite |
| --- | --- | --- |
| P1 | **Temple por jugador.** Con la misma semilla, cambiar solo el temple del mid no cambia nada en un game sin presión (hechos idénticos byte a byte) y en un game decisivo cambia su disputa de línea. | Sobre un estado fijo: la línea de top da la misma probabilidad; la de mid cambia; una pelea cambia en proporción a su peso (2.000 de 10.000). Game 1 de fase regular sin decisivo: nada. Playoffs sin decisivo: sí. |
| P2 | **Experiencia por jugador** contra la presión de la fase (#760): un novato rinde peor en sus disputas de una final o un internacional; en fase regular, nada. | Veterano con 100: 0 puntos en cualquier fase. Draft rápido (fase regular): nada. |
| P3 | **Resistencia por jugador** tras dos derrotas seguidas. La confianza tras ganar el game anterior sigue siendo de equipo e igual para los cinco. | Una sola derrota: nada. 0-2 con un jugador de resistencia 100: su aportación es 0. Causa `resilience` separada de `momentum`. |
| P4 | **Concentración por jugador** desde el game 4. | Game 3: nada. Game 5 de una Bo5. |
| P5 | **Equivalencia:** con los cinco vivos, el mismo valor mental en los cinco y pesos iguales, cada causa vale lo mismo que hoy (±1 por redondeo). | Valores 0, 50 y 100; pesos reales de pelea (no iguales): diferencia acotada. |
| P6 | **Monotonía (D5) sigue en pie** (propiedad): a igual resto, un vivo más nunca baja la probabilidad de su lado, también con valores mentales extremos. Invertir lados invierte la probabilidad. | Vivo con temple 0 en una final; muerto con temple 100; 1 contra 5. |
| P7 | **Comunicación por participante.** Un apoyo con poca comunicación empeora las peleas, objetivos y ganks en los que está vivo y con peso, y no cambia las disputas de línea de los demás ni las jugadas en las que está muerto. | Comunicación 50 o más: igual que hoy (lineal). Por debajo de 50 pesa el doble. Comunicación 0: aporta 0, nunca negativo. |
| P8 | **Shotcalling de equipo.** Cambiar el shotcalling de un jugador que no es líder no cambia nada; el del líder cambia peleas y objetivos aunque esté muerto. | Equipo sin líder: 0. |
| P9 | **Desglose:** el evento lista en `struggled` a los jugadores cuya aportación mental o de comunicación en esa disputa baja de un umbral, con su causa; la UI dice «Su mid acusó la presión». | Nadie bajo el umbral: sin campo. Un jugador con dos causas: solo la que más resta. Muertos: nunca. Log antiguo sin el campo: sin nota. ES y EN; lector de pantalla. |
| P10 | **Determinismo:** misma semilla, mismos hechos byte a byte en Linux y Windows. Sin tiradas nuevas, así que ningún flujo se mueve (salvo la decisión 5). | Golden por semilla con la `SIM_VERSION` nueva; los hechos de versiones anteriores siguen siendo legibles. |
| P11 | **Rendimiento:** `match.play` como mucho +5 % y el año IA contra IA en ≤ 60 s en el Arch del usuario. | Medir antes y después en la misma máquina. |

**Calibración.** K1 a K29 como están hoy, sin ensanchar ninguna banda: las que están en verde siguen en verde y las marcadas `test.fails` (K19 en parte y K23 a K27) siguen igual. Los pools sintéticos juegan un game 1 de fase regular, así que el mental no los mueve; la comunicación en objetivos y ganks sí puede mover K1 (el favorito tiene +10 en todo). El pool real se mueve más.

| Banda | Comprobación |
| --- | --- |
| K30: presión individual (#1568, estimada) | 7.200 pares en tres bloques de 2.400 (semillas iniciales 0, 4.000 y 8.000), con la misma semilla dentro de cada par y lados alternos en la partida decisiva de una final. Con temple 30 frente a 60 en el mid, su equipo gana **1–6 pp** menos. El IC normal del 95 % de la diferencia media de notas del mid queda bajo cero. En 300 semillas baja solo su probabilidad de ganar la línea. Al bajar el temple del top en vez del mid, solo baja la probabilidad de ganar top. En game 1 de fase regular no cambia nada: la ventaja mental es la misma con los dos temples (se comprueba en ella, sin partidas; [#1205](https://github.com/nbfrodri/riftlegends/issues/1205)). |

### Diseño

#### Un solo mecanismo: el de los vivos

El mental pasa a ser un factor de jugador más, con la misma regla que el resto de atributos desde #529: cada jugador aporta su valor en bruto (nunca negativo), la disputa lo pondera por el peso de su rol entre los vivos y después resta el centro. Un muerto aporta 0, así que la monotonía se cumple por construcción. Lo único nuevo es que el peso de cada causa depende del contexto de la serie y vale 0 cuando no toca.

| Causa | Valor del jugador | Centro | Peso | Cuándo cuenta |
| --- | --- | --- | --- | --- |
| `composure` | temple (con la curva de eslabón débil, decisión 3) | 50 | 20 % (60 % tras K30, [#767](#mental-por-jugador-implementado-767-29-11-2026)) | Game decisivo o fase distinta de la regular |
| `experience` | experiencia | 100 | `PRESSURE[fase]` / 100 por punto | Fase distinta de la regular (#760) |
| `resilience` (nueva) | resistencia mental | 100 | `SLUMP` / 100 por punto | Tras dos derrotas seguidas |
| `focus` | concentración | 50 | 20 % | Desde el game 4 |

Con los cinco vivos y pesos iguales sale la cuenta de hoy (P5). Lo que cambia es el reparto:

- **Línea:** solo cuentan sus dos laners. El temple del mid decide todo el término mental de su duelo; el de top no lo toca.
- **Jungla y ganks:** pesa sobre todo el jungla (4.000 de 10.000).
- **Pelea, objetivo y asedio:** cada vivo según su peso (unos 2.000).

Orden de magnitud: un mid con temple 30 en un game decisivo resta en su duelo lo mismo que unos 8 puntos de `lanes` (con la curva de la decisión 3). Es poco frente a la forma del día, pero se nota en la línea, que es donde juega.

**Sigue de equipo** (en `mentalEdge`, como ahora): el lado (F6), la confianza tras ganar el game anterior (`momentum`), el shotcalling del líder en peleas y objetivos (F11, aunque el líder esté muerto: canta igual) y la adaptación del coach (F12).

**Dónde vive.** `mentalEdge` devuelve, además de lo de equipo, el peso de cada causa mental para ese game. El perfil guarda por rol los valores en bruto de los cinco atributos mentales junto a los de área. `strength` en `contests/edge.ts` añade los términos mentales con la misma función de vivos que `liveCauses`, con su caché por pesos y vivos. La causa `momentum` deja de llevar la parte de la resistencia, que pasa a `resilience` (catálogos ES y EN: «la resistencia mental», «más resistencia mental»).

#### Comunicación en las disputas en las que participa

- **Dónde:** pelea (50 %) y fase tardía (40 %) como ahora; nuevas en objetivo y en jungla, que es la disputa de los ganks (decisión 4). Cada una pondera a los vivos por su peso, así que solo cuenta quien participa.
- **Eslabón débil:** por debajo de 50 cuenta el doble lo que falta. Valor efectivo = comunicación si es 50 o más; si no, `máx(0, 2 × comunicación − 50)`. Un 30 cuenta como 10. Nunca es negativo, así que la monotonía no cambia; de 50 para arriba es igual que hoy. Se calcula una vez por game en `playerFactors`, sin coste por disputa.
- **Atribución de asistencias:** ya usa la comunicación de cada jugador (`attribution/weights.ts`); no cambia.

#### Desglose visible

- **Hecho:** `match.event` gana `struggled`, opcional y por lado: lista de `{ role, cause }` con los jugadores vivos cuya aportación propia a `composure`, `experience`, `resilience`, `focus` o `communication` en esa disputa resta más que `STRUGGLE_POINTS` (constante de balance, punto de partida 20.000, el equivalente a 2 puntos de atributo). Una causa por rol, la que más resta. Solo aparece si hay alguien, como `down`. Es dato derivado de lo calculado, sin tiradas.
- **Texto:** una línea bajo el evento, en el mismo sitio que la nota de vivos (`numbers-note.tsx`):

| Causa | ES | EN |
| --- | --- | --- |
| `composure`, `experience` | «Su mid acusó la presión.» | «Their mid felt the pressure.» |
| `resilience` | «Su top no se levantó tras dos derrotas.» | «Their top did not recover from two losses.» |
| `focus` | «Su ADC perdió la concentración.» | «Their ADC lost focus.» |
| `communication` | «Su support coordinó mal la jugada.» | «Their support coordinated the play poorly.» |

Varios roles con la misma causa se unen con palabras («Su mid y su ADC acusaron la presión»), sin signos separadores. El lector de pantalla oye la misma frase.

#### Azar, versión y rendimiento

- **Sin tiradas nuevas** (salvo la decisión 5): ningún flujo se mueve, pero cambian las probabilidades con contenido real, así que sube `SIM_VERSION` (la siguiente libre tras #685, #708 y #760) y se regeneran los goldens con `pnpm goldens:update`.
- **Rendimiento:** los pesos mentales se fijan una vez por game y los términos se guardan en caché por pesos y vivos, como los de área. Unas 5 sumas más por disputa y lado, sin asignaciones nuevas en el bucle.

### Decisiones del usuario (29-11-2026)

El usuario acepta las siete recomendaciones.

| # | Pregunta | Opciones | Decisión |
| --- | --- | --- | --- |
| 1 | ¿Cuánto pesa el mental individual frente al de equipo? | A: todo por jugador (salvo lado, confianza tras ganar, shotcalling y adaptación). B: mitad media de equipo, mitad del jugador. | **A.** Es lo que pide #762 y el equipo ya lo nota por el peso de cada jugador en sus disputas. B diluye el efecto que se busca. |
| 2 | ¿Se suben los pesos mentales (20 % temple y concentración) para que un solo jugador se note más? | Mantener los de hoy o subirlos. | **Mantener** y medir con K30. El reparto por disputa ya concentra el efecto en la línea; si K30 sale por debajo de 1 pp, se suben ahí. |
| 3 | ¿Curva de eslabón débil (por debajo de 50 pesa el doble)? | Solo comunicación; comunicación y temple; ninguna. | **Comunicación y temple.** Son los dos donde un jugador malo arrastra la jugada. Experiencia, resistencia y concentración, lineales. |
| 4 | ¿En qué disputas cuenta la comunicación? | Solo pelea y fase tardía (hoy); más objetivo y ganks. | **Más objetivo (30 %) y jungla o ganks (20 %).** Son las jugadas que nombra #762. Se recalibra sin ensanchar bandas. |
| 5 | ¿La varianza de la constancia pasa a ser por jugador? | A: sigue la forma del día de equipo con la media. B: la forma se reparte en una tirada de equipo y una por jugador con su constancia, que pesa por presencia. | **B, en un issue aparte al final.** Encaja con el principio de #762, pero añade 5 tiradas por lado (flujo de la forma, minuto 0) y obliga a repartir `FORM` para mantener K1 y K4. Separarlo deja medir lo demás sin ese ruido. |
| 6 | ¿Banda nueva y de dónde sale su referencia? | K30 estimada; o medir en Leaguepedia el rendimiento en finales frente a fase regular. | **K30 estimada.** Los atributos mentales del contenido real ya son estimados (plan 11) y comparar finales con fase regular mezcla rival, meta y muestra pequeña: no aísla el temple. |
| 7 | ¿El jugador que acusa la presión muere más en las peleas? | Víctimas barajadas como hoy; víctimas ponderadas por su aportación mental. | **Como hoy** en este issue. Ponderar cambia el uso del flujo de bajas y mueve K6 y K18; los duelos de línea ya le dan consecuencias propias en su KDA y su nota. |

### Troceado (milestone «Fase 3.5 — Simulación por composiciones»)

| # | Issue | Área | Test que lo cierra | Depende de |
| --- | --- | --- | --- | --- |
| 1 | #767 Mental por jugador: temple, experiencia, resistencia y concentración por presencia de vivos; causa `resilience`; campo `struggled` en el contrato y los hechos | `area:match` | P1–P6, P8–P11, K30 y regresión K1–K29; `SIM_VERSION` | #760 |
| 2 | #768 Comunicación por participante: curva de eslabón débil y peso en objetivos y ganks | `area:match` | P7, P6 y regresión K1–K30; `SIM_VERSION` | 1 |
| 3 | #769 Nota «Su mid acusó la presión» en el registro de eventos | `area:ui` | P9 (componente, ES y EN, lector de pantalla) | 1 |
| 4 | #770 Constancia por jugador (decisión 5) | `area:match` | Varianza por jugador, K1, K4 y regresión; `SIM_VERSION` | 2 |

Tabla de [atributos de jugador](#atributos-de-jugador) y [registro de simulación](../decisions/simulacion.md) actualizados al aprobar.

### Mental por jugador implementado (#767, 29-11-2026)

| Tema | Qué quedó |
| --- | --- |
| Código | `mentalEdge` (`match/mental.ts`) deja en `general` solo el lado y la confianza tras ganar, y devuelve en `players` las causas por jugador que cuentan en ese game (`terms`: peso por punto y centro) con el valor de cada rol. `match/mental-players.ts` las suma en cada disputa con la regla de los vivos, en caché por pesos y vivos. Los valores viven en `MentalEdge` y no en el perfil: sin serie (partida suelta) no hay capa mental. |
| Temple | **60 %** por punto sobre 50 (antes 20 %). Con 20 %, K30 medía **0,5 pp**; la decisión 2 manda subirlo si baja de 1 pp. Con 40 % daba 1,0 pp justo; con 60 %, 1,5 pp (1,65 pp en 2.000 pares). Concentración sigue en 20 %: K30 no la mide. |
| Causas | `resilience` nueva (catálogos ES y EN), separada de `momentum`, que queda solo como confianza tras ganar. |
| Hecho | `match.event.struggled` por lado, con `{ role, cause }` y causa entre `composure`, `experience`, `resilience` y `focus`; `communication` llega con #768. `STRUGGLE_POINTS` 20.000, estricto: quien resta justo 20.000 no sale. |
| K30 | 600 pares del pool de control, el mid de un equipo con temple 30 frente a 60, game 5 decisivo de una final: el equipo de temple bajo gana **1,5 pp** menos; la nota del mid baja 0,25 y la media de sus compañeros 0,12. En game 1 de fase regular, 0 exacto. Solo 11 de los 600 pares cambian de ganador: la semilla común aísla el efecto. |
| Regresión | K1–K29 sin cambios: los pools de calibración juegan un game 1 de fase regular, donde no cuenta ninguna causa por jugador. La repetición de los tres primeros días de la temporada real sí cambia: sus Bo3 de fase regular tienen games 2 y 3 decisivos, donde cuenta el temple. Con la capa mental de equipo de #760 da el mismo resumen que antes. |
| Rendimiento | `match.play` en un game 5 decisivo de una final, 300 partidas del pool real: mediana de 877 ms antes y 894–899 ms después (**+2–3 %**; P11 pide ≤ 5 %). El año IA contra IA no se midió aparte: crece como mucho en esa proporción. |
| Versión | `SIM_VERSION` **26**. La partida de la semilla 42 (game 1, sin capa mental) no cambia salvo la cabecera. |

### Comunicación por participante implementada (#768, 01-12-2026)

| Tema | Qué quedó |
| --- | --- |
| Código | La comunicación pesa **30 %** en objetivos y **20 %** en la jungla (ganks), además del 50 % de pelea y el 40 % de fase tardía, con la regla de los vivos. `playerFactors` y `teamFactors` aplican la curva de eslabón débil, compartida con el temple en `match/weak-link.ts`. |
| Hecho | `struggled` admite la causa `communication`: un vivo cuya comunicación resta más de `STRUGGLE_POINTS` en la disputa y su fase, si resta más que su mental. La UI lo dice con #769. |
| Contenido | Con el contenido real y el ficticio nadie baja de 50 en comunicación (real: mínimo 62, mediana 71): hoy la curva no actúa y solo cuentan los pesos nuevos. |
| Calibración | K1–K30 en verde sin tocar bandas ni constantes. K1 (600 partidas, +10): control 67,83 % igual; empaquetado 68,50 → 68,67 %; campeones reales 66,17 % igual; real 64,33 → 64,50 %. Lado azul con equipos iguales (1.000): cambia como mucho 0,1 pp. |
| Neutrales | Las partidas de C1 (`neutral.test.ts`) se regeneran con el código anterior a #339 y a #374 más los dos pesos nuevos: coinciden byte a byte con las de ahora, así que los recursos siguen siendo neutros. |
| Rendimiento | 6.400 partidas de calibración: 45 s antes y 42 s después (ruido); sin coste medible. |
| Versión | `SIM_VERSION` **27**; goldens regenerados. |

### Constancia por jugador implementada (#770, 01-12-2026)

Decisión 5 de [#762](#decisiones-del-usuario-29-11-2026).

| Tema | Qué quedó |
| --- | --- |
| Código | `match/form.ts`. Cada lado tira primero su forma de equipo y después la de cada jugador, en orden de rol, en el flujo de la forma (minuto 0). La de cada jugador se multiplica por su varianza: 1 % más por cada punto de constancia bajo 50 (entre 50 % y 200 %), como antes hacía la media. Sin serie no hay capa mental y todas valen 100 %. |
| Disputas | La causa `form` suma la tirada de equipo y la de cada vivo por su peso en la disputa. Un muerto no aporta su forma; la monotonía (D5) la mantiene `numbers`, que vale mucho más. |
| Reparto de `FORM` | `PLAYER_FORM` = 600.000 (el rango de antes) y `TEAM_FORM` = 537.000 (600.000 × √0,8). Con cinco pesos iguales, una disputa recibe un quinto de la varianza de los jugadores, así que una pelea varía como antes. En su línea, un jugador varía más que antes. |
| Calibración | Sin tocar bandas ni otras constantes. K1–K30 en verde. El K4 de la partida suelta con contenido ficticio bajaba de 15,6 a 13,0 % con 700 semillas, pero con 4.000 da 15,3 % frente a 15,4 % con el modelo anterior: era ruido de una muestra en el borde. Por decisión del usuario (01-12) pasa de `risk.test.ts` a `calibration.test.ts` con 4.000 partidas, como K5 en #339; la banda no cambia. K1 (600 partidas, +10): control 67,83 → 66,50 %; empaquetado 68,67 → 67,50 %; campeones reales 66,17 → 65,83 %; real 64,50 → 64,17 %. K4 (1.000 partidas): control 17,6 → 15,4 %; empaquetado 16,5 → 16,1 %; campeones reales 16,8 % igual; real 17,6 → 16,3 %. El control queda cerca del suelo de K4 (15 %). |
| Neutrales | Las partidas de C1 (`neutral.test.ts`) se regeneran con el código anterior a #339 y a #374 más #768 y este cambio: coinciden byte a byte con las de ahora. |
| Oro final | Arreglo aparte: cuando el nexo cae en el segundo 0 de un minuto, el lado cobraba el oro pasivo de ese minuto y sus jugadores no (pasaba ya en ~1,5 % de las semillas). Ahora no lo cobra nadie, como cuentan las estadísticas de `match.ended`. Los hechos no cambian. |
| Versión | `SIM_VERSION` **29**; goldens regenerados. |

### Torres del nexo que reaparecen (#883, 02-12-2026)

Petición del usuario del 02-12. Desde la temporada 2025 (parche 25.S1.1) las torres del nexo vuelven 3 minutos después de caer. La [wiki](https://wiki.leagueoflegends.com/en-us/Turrets) dice que vuelven con el 40 % de la vida; el modelo solo distingue «en pie» o «caída».

| Tema | Qué quedó |
| --- | --- |
| Regla | `rules.nexusTowerRespawn` = 180 s. Cada torre del nexo guarda el segundo de partida en que vuelve (`SideMap.nexusTowers`, un par): segundo de la caída + 180 (#904). |
| Mapa | Una torre que ha vuelto hay que tirarla otra vez. El nexo solo cae con las dos torres caídas a la vez (y un inhibidor caído, como antes). Los puntos de `structures` cuentan solo las torres caídas en ese minuto. |
| Snapshot | `nexusTowers` pasa a ser las caídas al acabar el minuto y `nexusRespawns`, el segundo de partida en que vuelve cada una (la primera, antes), como `inhibitors` desde #904. La UI de #896 lo usa para el tiempo junto a cada torre. |
| Azar (J4) | Sin flujos nuevos. Con `nexusTowerRespawn` enorme, la partida es la de antes byte a byte (C1 de `neutral.test.ts` y el test de M3 en `map.test.ts`). |
| Calibración | Se hace con #904 (decisión del usuario del 02-12). Ver [Tiempos al segundo y recalibración](#tiempos-al-segundo-y-recalibración-904-02-12-2026). |
| Fin de partida (#1073) | Al caer el nexo no vuelve nada. El último snapshot es el mapa en el segundo del nexo, no al acabar el minuto: antes, una torre del nexo o un inhibidor que volvía entre el nexo y el fin del minuto salía en pie. Con la partida acabada, el mapa no muestra tiempos de reaparición. Los hechos no cambian (sin subir `SIM_VERSION`). |

Efecto medido (1.000 partidas por pool, mismas semillas; «antes» es la misma rama sin reaparición):

| Pool | Mediana (min) | Media (min) | P95 (min) | Bajas (mediana) | Torres (mediana) |
| --- | --- | --- | --- | --- | --- |
| Control | 31 → 36 | 31,95 → 36,65 | 43 → 50 | 26 → 30 | 16 → 22 |
| Empaquetado | 31 → 37 | 31,91 → 36,66 | 43 → 51 | 26 → 31 | 16 → 22 |
| Campeones reales | 31 → 36 | 31,62 → 35,95 | 43 → 50 | 27 → 31 | 16 → 22 |
| Real | 30 → 36 | 31,31 → 35,74 | 43 → 50 | 27 → 32 | 16 → 21 |

Fallan K2 (duración), K3 (bajas), K4, K6, K8, K16, K19, K20, K21 y K25. La causa: en el 87 % de las partidas el perdedor ya tenía una torre del nexo caída 3 minutos o más antes del final (de media, 8,5 minutos antes). La simulación tira las torres del nexo mucho antes de poder cerrar; ahora vuelven y hay que tirarlas otra vez (6,4 torres del nexo por partida frente a 2,2), y una ventana tras ace necesita dos torres más el nexo en lugar del nexo solo.

Pruebas sin aplicar (pool real, 1.000 partidas):

| Prueba | Mediana | P95 | Bajas |
| --- | --- | --- | --- |
| Un empuje del minuto tira las torres del nexo solo con la probabilidad del nexo | 37 | 52 | 34 |
| Con la ventana de cierre, ir a las torres del nexo antes que al barón o al dragón | 34 | 49 | 31 |
| Lo anterior y retirar una torre que ha vuelto cuesta el 40 % del tiempo (vuelve al 40 % de vida) | 32 | 48 | 29 |

### Tiempos al segundo y recalibración (#904, 02-12-2026)

Plan 35, issue 1. Los objetivos y las estructuras que reaparecen van al segundo, no al minuto:

| Tema | Qué quedó |
| --- | --- |
| Temporizadores | `ObjectiveTimers` guarda el segundo de partida desde el que se puede tomar cada objetivo: dragón 5:00, larvas 8:00, heraldo 15:00, barón 20:00 (antes, un minuto antes). Reaparición = segundo de la toma + `respawn`. |
| Salidas | Larvas en [8:00, 14:45) y heraldo en [15:00, 19:45), una sola vez: `herald.respawn` sale de las reglas y entra `herald.despawn` (1185). |
| Ventana del minuto (J4) | Cada disputa de objetivo declara `window(state)`: los segundos del minuto en que está vivo. El bucle lleva la primera tirada de su flujo a esa ventana (`desde + ⌊s × (hasta − desde) / 60⌋`), sin tiradas nuevas. Sin ventana, el mismo segundo de siempre. |
| Conversión | `objectiveUp(state, kind, at)` compara con el segundo del intento. |
| Inhibidores y torres del nexo | Vuelven 300 s y 180 s después del segundo en que cayeron. `target`, `inhibitorDown` y `nexusTowersDown` reciben un segundo. El snapshot da ese segundo en `inhibitors` y `nexusRespawns`. |
| Versión | `SIM_VERSION` **31** para #883 y #904 juntas (la 30 de #922 no llega a `main`); goldens regenerados. |

Recalibración con las torres del nexo que reaparecen. Ajustes probados uno a uno (1.000 partidas por pool, mismas semillas):

| Ajuste | Por qué | Efecto |
| --- | --- | --- |
| Tiempos al segundo | Inhibidores y torres del nexo ya no vuelven antes de tiempo | De 49 a 25 bandas en rojo |
| Una torre del nexo reconstruida cuenta el 80 % de una caída en la causa `structures` (`REBUILT_PERCENT`) | La base sigue abierta: vuelve con el 40 % de la vida y cae enseguida. Sin esto, el equipo que abrió la base pierde su ventaja al volver las torres y el que va detrás gana más (K16: 11 % de ganadores por detrás en oro) | Ganadores por detrás: 11 % → 4–5 %. Con el 100 % falla K4 (14,8 %); con el 60 %, K16 |
| Retirar una torre reconstruida en la ventana cuesta el 40 % del tiempo (`REBUILT_HEALTH`) | Vuelve con el 40 % de la vida ([wiki](https://wiki.leagueoflegends.com/en-us/Turrets), V26.01) | K21 (cierre tras ace tardío): 49 % → 60 % |
| Una torre reconstruida paga 250 de oro (`economy.rebuiltNexusTower`) | Recompensa de una torre del nexo en la wiki: 50 por jugador. La primera caída sigue pagando el oro calibrado de cualquier torre | K16, ventaja P90: 25.000 → 19.500 |
| `NEXUS_RAMP` de 3 a 6 | Un empuje casi nunca encuentra las dos torres del nexo caídas a la vez; la rampa vuelve a cortar las partidas largas | K2, P95: 47 → 44–45 |

Probado y descartado: ir a la base antes que al barón en la ventana de cierre (K19 del barón se va a 48 %), que un empuje no tire torres del nexo (partidas más largas), cierre «pegajoso» durante toda la ventana (K21 se pasa: 80 % y muertos al final 60 %), `closeWithUp` 1 (mediana 36), menos compromiso con ventaja de 2 (P95 47 y muertos al final 65 %) y más retraso de la ventana (sin efecto en K20).

Resultado (mediana y P95 de duración, en minutos):

| Pool | Antes de #883 | Con #883 sola | Ahora |
| --- | --- | --- | --- |
| Control | 31 / 43 | 36 / 50 | 33 / 45 |
| Real | 30 / 43 | 36 / 50 | 31 / 44 |

**Decisión del usuario (02-12): fallo esperado y seguir.** Siete comprobaciones quedan como `test.fails`, sin tocar sus límites, hasta que las recalibre la cadena del plan 35 (#905–#912), en [#935](https://github.com/nbfrodri/riftlegends/issues/935):

| Banda | Medido | Límite |
| --- | --- | --- |
| K20, margen 2 (los cuatro pools) | 70,3–71,8 % | ≤ 68 (pro 58) |
| K16, ganadores por detrás en oro (real) | 5,3 % | ≤ 5 % |
| K6, P10 de la cuota de bajas del jungla (real) | a 7,69 pp | ≤ 7,5 |
| K6, P10 de la participación del top (real) | a 9,09 pp | ≤ 9 |

K20 sube porque con las torres del nexo en pie siempre queda algo que tomar: tras una pelea ganada por 2 al final de la partida, la ventana tira torres del nexo (que cuentan como conversión) antes del nexo, que no cuenta. Antes de #883 esas ventanas iban directas al nexo. La medida es la misma que la del pipeline pro (`tools/data-pipeline/timelines.ts`): torres (también las del nexo y las reconstruidas), inhibidores, barón, heraldo y dragón, con el anciano incluido desde #904 (Riot lo da como `DRAGON`); ni el nexo ni las larvas. Los dos límites de K6 son escalones de 1/13 y 1/11 de las bajas de un equipo. Esto explica solo una parte: ver [#935](#recalibración-de-k20-k16-y-k6-sin-ensanchar-no-sale-935-06-12-2026).

K35 (#923, llegó a `main` en paralelo): con los tiempos al segundo, el P10 del primer barón ya queda a ≤ 2 min del pro y deja de ser fallo esperado. Las demás bandas de K35 siguen en `test.fails` hasta el plan 35.

Temporizadores de los fosos (#888, en `main` en paralelo): `pitTimers` da el segundo exacto en que aparece y se va cada objetivo, con la misma comprobación que la disputa (`objectiveUp` y `despawnOf`), no el inicio de su minuto.

C1 (`neutral.test.ts`): las partidas de referencia se regeneran con este código y los interruptores apagados, no portando el cambio al código anterior a #339 y #374. Los tiempos al segundo y las torres reconstruidas no leen definitivas ni hechizos.

### Recalibración de K20, K16 y K6 sin ensanchar: no sale (#935, 06-12-2026)

**Conclusión: no se puede sin tocar las bandas.** Las torres del nexo explican poco de K20; el exceso está en las peleas de los minutos 10 a 20, en los tres márgenes. Las cuatro comprobaciones siguen como `test.fails` y la simulación no cambia.

K20, margen 2, por minuto de la pelea: % convertidas (peleas). Pro: las 1.721 timelines de 2026 en caché, con la definición de `timelines.ts` (da el 58,4 % de la banda). Simulación: pool real, 1.000 partidas.

| Minuto | Pro | Antes de #883 | Ahora |
| --- | --- | --- | --- |
| 10–15 | 30,9 (514) | 70,6 (269) | 68,4 (269) |
| 15–20 | 64,2 (636) | 92,7 (357) | 92,3 (362) |
| 20–25 | 75,5 (732) | 75,9 (323) | 80,5 (339) |
| 25–30 | 78,0 (672) | 60,7 (234) | 81,7 (241) |
| 30–35 | 76,4 (420) | 52,1 (142) | 83,1 (160) |
| 35+ | 72,4 (246) | 45,3 (86) | 81,1 (95) |
| Total | 58,4 | 61,7 | 70,3 |

- Antes de #883, el exceso de los minutos 10 a 20 se compensaba con una conversión tardía muy por debajo del pro. #883 la sube a su nivel (unos 5 pp por encima) y el exceso queda a la vista.
- **Cota:** con la conversión desde el minuto 25 igual a la del pro y el resto como ahora, el margen 2 da 68,7 %, por encima del límite (68,42). Ningún ajuste de las torres del nexo basta.
- El margen 1 cumple por casualidad: la simulación tiene 4,9 peleas de margen 1 antes del minuto 10 por partida (pro 1,9), que casi nunca convierten, y convierte de más después (45,7 % frente a 25,5 % en 10–15; 78,5 % frente a 56,5 % en 15–20).
- La causa de fondo es el ritmo de las estructuras: mediana de 19 torres por partida (pro 12; K11 ya es fallo esperado, #357) y bases abiertas pronto. Entre los minutos 15 y 20, las ventanas con 2 de ventaja toman 63 inhibidores y 58 torres del nexo en 373 tomas; en el pro, un inhibidor es la primera toma en 9 de 1.149 conversiones antes del minuto 25.
- Las torres del nexo son la primera toma en el 32 % de las conversiones desde el minuto 25 en la simulación y en torno al 3 % en el pro (décima torre o más del perdedor).

Probado y descartado (pool real, 1.000 partidas, mismas semillas):

| Prueba | Razón de juego | Margen 2 | Otras bandas |
| --- | --- | --- | --- |
| Una toma de la ventana tiene que acabar antes de que vuelva el rival | La estructura cae cuando acaba el asedio | 72,3 | K16, por detrás: 5,5 % |
| Lo anterior y coste por vida de la torre del parche 26.01 (exterior 9.000, interior 5.000, de inhibidor 4.750, del nexo 3.500): 20 / 11 / 10 / 8 s | Torres exteriores con casi el doble de vida desde 26.01 | 70,7 | 10–15: 62,1 % (pro 30,9) |
| La ventana no tira torres del nexo si no puede cerrar | El pro casi nunca lo hace; vuelven a los 3 min | 72,1 | Más peleas tardías; K16, por detrás: 4,5 % |
| La primera caída de una torre del nexo paga 250, como la reconstruida | Recompensa de la wiki: 50 de oro global por jugador | 70,3 | K16: por detrás 6,4 % y P10 de la ventaja 1.648 (< 2.000) |

K16 (5,3 %) y los dos de K6 (escalones de 1/13 y 1/11) dependen de la duración y de las bajas por equipo. Ninguna prueba los mueve en la buena dirección sin cambiar el ritmo de las estructuras.

Opciones para el usuario:

1. **Esperar a la cadena del plan 35** (#905–#912), como se decidió el 02-12. No toca el ritmo de las torres, así que es poco probable que arregle K20.
2. **Un issue para el ritmo de las estructuras** (K11 de #357 y K20 por minuto) con las torres del parche 26.01: exteriores con 9.000 de vida, Bulwark y resistencias que bajan de 11:00 a 15:00. Ataca la causa, pero mueve muchas bandas (K2, K4, K19, K21).
3. **Medir K20 también por tramos de minutos** frente al pro, para que dos errores no se compensen. Cambia las bandas, así que lo decide el usuario.

### Ritmo de las estructuras del parche 26.01: no sale sin tocar la economía (#1109, 07-12-2026)

**Conclusión: K11 y K20 entran en banda, pero K16 se rompe en los cuatro pools.** El oro de la simulación se calibró con 19 torres por partida (1.500 de oro cada una). Con el ritmo del pro, el oro total, la ventaja del ganador y los ganadores por detrás en oro salen de banda. La simulación no cambia y las comprobaciones siguen como están.

#### Ritmo pro frente a la simulación

Pro: las 1.721 timelines de 2026 en caché (la fuente de K20). Simulación: pool real, 1.000 partidas, mismas semillas.

| Medida | Pro | Ahora | Candidata |
| --- | --- | --- | --- |
| Torres por partida (mediana; K11) | 12 | 19 | 15 |
| Torres caídas antes del 15:00 / 20:00 / 25:00 (media) | 0,5 / 3,1 / 5,4 | 3,3 / 8,8 / 13,6 | 0 / 3,7 / 8,5 |
| Primera torre (P10 / P50 / P90) | 12:50 / 15:46 / 18:20 | 11:11 / 11:52 / 13:44 | 15:12 / 15:59 / 17:59 |
| Primer inhibidor (P10 / P50 / P90) | 24:43 / 30:19 / 36:47 | 16:03 / 19:23 / 24:57 | 19:43 / 23:50 / 29:40 |
| Del primer inhibidor del ganador al final (P50 / P90, min) | 0,7 / 5,1 | — | 4,9 / 14,6 |
| Torres del ganador / del perdedor (mediana) | 9 / 2 | — | 11 / 4 |

- La simulación tira las torres mucho antes: los empujes del minuto empiezan en el 11:00, con un 22 % por calle.
- **El cierre es lento.** En el pro la partida acaba 0,7 min después de caer el primer inhibidor; en la simulación, 4,9. Antes no se notaba porque la base se abría en el minuto 19. Con la base abierta a su hora, las partidas duran más y el oro se reparte peor.

#### Candidata probada (sin aplicar)

Datos de la [wiki «Turret»](https://wiki.leagueoflegends.com/en-us/Turret), parche V26.01: vida de 9.000 (exterior), 5.000 (interior), 4.750 (de inhibidor) y 3.500 (del nexo); 60 de armadura y de resistencia mágica; la exterior pierde 10 de armadura y 15 de resistencia mágica por minuto del 11:00 al 15:00; Bulwark da a las torres de calle 30–50 de resistencias por pila (según los rivales cerca) al bajar al 90, 75, 55 y 30 % de vida, durante 20 s; desde 26.01 las placas ya no se quitan en el 14:00.

| Cambio | Razón de juego |
| --- | --- |
| Asedio en la ventana: segundos ∝ vida efectiva (vida × (1 + resistencias / 100), con Bulwark completo en las de calle). Referencia: `cost.tower` (11 s) es la torre del nexo. Exterior 50 s antes del 11:00 y 41 s desde el 15:00; interior 27 s; de inhibidor 26 s | Las torres de calle de 26.01 aguantan mucho más que la del nexo, sobre todo si las asedia un equipo entero de golpe |
| Los segundos de cualquier asedio (también inhibidor y nexo) se multiplican por 9 / minuto | El daño de los campeones crece con niveles y objetos; la vida de las torres no |
| Un asedio que no acaba antes de que el rival vuelva a estar igualado no se empieza | Los defensores vuelven y paran el asedio |
| Empujes desde el 15:00 (`PUSH_FROM` 16), con probabilidad ∝ 1 / vida efectiva (referencia: la interior) y `TAKE` 2200 → 2000 | La exterior tiene sus resistencias enteras hasta el 15:00; la primera torre pro cae a las 15:46 |
| La ventana solo va a las torres del nexo si puede cerrar | Vuelven a los 3 min: el pro no las tira si no va a acabar |

Resultado (1.000 partidas por pool; control / empaquetado / campeones reales / real):

| Banda | Límite | Ahora | Candidata |
| --- | --- | --- | --- |
| K11, torres (mediana, real) | 8–15 | 19 | **15** |
| K20, margen 1 | 28,8–48,8 | 38,9 / 39,0 / 39,6 / 38,9 | 29,3 / 29,3 / 29,5 / 29,5 |
| K20, margen 2 | 48,4–68,4 | 72,0 / 71,5 / 71,7 / 70,3 | **62,9 / 62,9 / 63,8 / 63,5** |
| K20, margen 3+ | 71,2–91,2 | 85,1 / 84,8 / 85,4 / 86,0 | 78,2 / 78,4 / 77,2 / 78,4 |
| K2, mediana / P5 / P95 (min) | 28–34 / ≥ 22 / ≤ 45 | 33 / 23 / 45 (real 31 / 22 / 44) | 32 / 24 / 44 (real 31 / 23 / 43) |
| K4, remontadas (%) | 15–30 | 16,6 / 16,8 / 17,9 / 16,0 | 25,7 / 24,5 / 23,0 / 22,5 |
| K19, con más vivos (torre, pp del pro) | ± 10 | −2,5 / −2,3 / −1,2 / −1,2 | −6,5 / −6,3 / −5,2 / −5,1 |
| K19, con más vivos (inhibidor, pp del pro) | ± 10 | −7,5 / −6,8 / −6,2 / −6,3 | 1,2 / 1,9 / 2,4 / 2,0 |
| K21, cierre tras ace tardío (pp del pro) | ± 12 | −2,3 / −3,5 / 1,9 / −2,5 | **12,3 / 12,4 / 13,2** / 8,9 |
| K21, 3+ muertos al caer el nexo (pp del pro) | ± 10 | −9,8 / −9,7 / −8,5 / −2,4 | −5,6 / −5,3 / −2,7 / 0,5 |
| K16, oro total a 30–34 min | ≥ 111.023 | 114.675 / 114.527 / 114.292 / 113.430 | **108.946 / 109.004 / 109.460 / 109.193** |
| K16, P90 de la ventaja del ganador | ≤ 20.000 | 19.816 / 19.664 / 19.626 / 19.468 | **20.986 / 21.074 / 21.361 / 21.151** |
| K16, P10 de la ventaja del ganador | ≥ 2.000 | 4.714 / 4.514 / 4.243 / 3.697 | **1.499 / 1.694 / 1.032** / 3.132 |
| K16, ganadores por detrás en oro | ≤ 5 % | 3,8 / 4,1 / 4,6 / 5,3 | **5,9 / 5,9 / 6,2** / 5,8 |
| K6, P10 de la cuota de bajas del jungla (real) | ≤ 7,5 pp | 7,69 | 7,14 |

En negrita, lo que pasa a verde (K11 y K20) o se rompe (K16 y K21). K6 del top sigue como estaba. K16 de los ganadores por detrás ya fallaba en el pool real.

#### Lo que no basta

| Prueba | Efecto |
| --- | --- |
| Solo el asedio de la ventana, sin tocar los empujes | K20 margen 2: 67,3; K11 18; K2 34 / 45 (en el límite); K19 de torre e inhibidor fuera |
| Empujes desde el 15:00 sin escalar por la vida | K11 18; K2 mediana 36 |
| Asedio escalado por el oro del equipo en lugar del minuto | K16 igual; con referencias de 30.000 o 50.000 de oro, K2 sube a 35–37 y K21 sale |
| Empujes que no tiran torres del nexo | K2 P95 57 |
| Empujes que tiran menos inhibidores (25 % o 0 %, en lugar del 58 %) | No acorta el cierre; K2 36–37 |
| Empujes con supersúbditos: más probabilidad de nexo y de torres del nexo con un inhibidor caído | K2 −1 min; K21 de muertos al final sale |
| Cerrar con 3 o 5 rivales vivos (`closeWithUp`) | K2 33; K21 de muertos al final, −30 a −35 pp |
| Empujes desde el 13:00 | Más remontadas: ganadores por detrás, 6,2–6,8 % |
| La candidata con `economy.passive` 1.230 → 1.400 y `economy.tower` 1.500 → 1.200 (pools control y real) | K16 total (115.531 / 115.368) y P90 (18.724 / 18.896) en verde; P10 (1.579 / 2.662) y ganadores por detrás (5,7 / 5,7 %) siguen fuera |

#### Opciones para el usuario

1. **Recalibrar también la economía y el cierre** en un plan propio: oro de las torres con las recompensas de 26.01, más oro de farmeo y un cierre más rápido con la base abierta (el pro acaba 0,7 min después del primer inhibidor). Toca `rules.json` (las carreras guardan su copia) y las bandas de K16, K21 y K2. Ataca la causa.
2. **Aplicar la candidata y dejar K16 (y K21 en tres pools) como fallo esperado** hasta esa recalibración. Arregla K11 y K20 (y K6 del jungla), pero rompe bandas que hoy pasan: la regla del issue no lo permite sin decisión del usuario.
3. **No tocar la simulación** y dejar K11 y K20 como fallos esperados hasta la opción 1.

**Decisión del usuario (07-12): opción 1**, en el [plan 38](38-estructuras-economia-y-cierre.md).

### Estructuras, oro y cierre de 26.01: resultado (#1115, 07-12-2026)

**Conclusión: la mecánica del [plan 38](38-estructuras-economia-y-cierre.md) entra con la opción B del usuario. K2, K4, K6, K11, K16, K19, K20 y K40 quedan en banda en los cuatro pools; solo K21 «3+ muertos al final» se sale (0,8 a 2,6 pp), como `test.fails` hasta el [#1133](https://github.com/nbfrodri/riftlegends/issues/1133) (resuelto en `SIM_VERSION` 33).** `SIM_VERSION` 32 y carreras guardadas migradas (v5).

Lo implementado:

- Vida efectiva por torre y segundos de asedio (`match/turrets.ts`); un asedio que no acaba antes de `until` no se empieza (E3).
- Empujes desde el 15:00 con probabilidad ∝ 1 / vida efectiva.
- Torres del nexo solo si la ventana cierra; con barón o anciano cierra contra un defensor más (C1).
- Opción B: el primer inhibidor solo cae con a lo sumo los defensores de cierre vivos (en un empuje) o uno más (en una ventana); con uno ya caído, el resto caen sin esa condición. Así el ganador acaba más rápido tras su primer inhibidor.
- Oro plano por torre y más peso del oro en la ventaja de la pelea; pesos de farmeo por rol recalibrados (K7).

Pool real, 1.000 partidas (antes = `main`; después = esta rama):

| Medida | Límite o pro | Antes | Después |
| --- | --- | --- | --- |
| K2 mediana / P95 | 28–34 / ≤ 45 | 31 / 44 | 29 / 44 |
| K4 remontadas | 15–30 | 16,0 | 21,2 |
| K6 participación del top, P10 | ≤ 9 pp | 9,1 | 8,0 |
| K6 muertes de la jungla, P10 | ≤ 7,5 pp | 7,7 | 6,7 |
| K11 torres (mediana) | 8–15 | 19 | 12 |
| K16 oro total 30–34 min | 111.023–135.695 | 113.430 | 116.550 |
| K16 ventaja del ganador: mediana / P90 / P10 | 7.500–13.000 / ≤ 20.000 / ≥ 2.000 | 12.468 / 19.468 / 3.697 | 10.137 / 19.566 / 2.113 |
| K16 ganadores por detrás | ≤ 5 % | 5,3 | 3,9 |
| K19 inhibidor con más vivos | 67,7 ± 10 | 61,4 | 74,6 |
| K20 margen 1 / 2 / 3+ | 28,8–48,8 / 48,4–68,4 / 71,2–91,2 | 38,9 / 70,3 / 86,0 | 29,6 / 64,3 / 83,4 |
| K21 cierre tras ace tardío | 61,8 ± 12 | 59,3 | 70,8 |
| **K21 3+ muertos al final** | 79,1 ± 10 | 76,7 | **68,3** |
| Primera torre P50 / primer inhibidor P50 | 15:46 / 30:19 | 11:52 / 19:21 | 16:00 / 24:37 |
| Del primer inhibidor del ganador al final, P50 (min) | 0,7 | 9,3 | 1,8 |

K21 «3+ muertos al final» en los cuatro pools: 66,5 / 67,1 / 67,1 / 68,3 (suelo 69,1). El cierre con un defensor más con barón o anciano (C1) acaba la partida con más vivos del lado perdedor. Seguimos en el [#1133](https://github.com/nbfrodri/riftlegends/issues/1133). El anciano del pool real quedaba 0,04 pp fuera de K35; con 4.000 partidas entra en banda (ver [la muestra de #1133](#muestra-de-las-bandas-cercanas-al-límite-1133-07-12-2026)).

Qué se aprendió (pool real, una palanca cada vez):

| Prueba | Efecto |
| --- | --- |
| Oro de torres por nivel con las proporciones de 26.01 | Ganadores por detrás 7,6 a 10,5 %: el oro lo decide quién tira más torres exteriores, no quien gana |
| Oro plano por torre y más peso del oro en la pelea | Ganadores por detrás 3,9 %, K16 en banda |
| `TAKE` de 600 a 4.000 | Por detrás 8 a 11 %; menos empujes empeoran la correlación |
| `SIEGE_MINUTE` 5 a 9 | Del primer inhibidor al final no se mueve; con 5, K21 de cierre se sale |
| Cierre pegajoso tras abrir la ventana | Rompe K21 |
| Empujes sin límite de defensores para el primer inhibidor | K19 con más vivos 95 % (pro 67,7) |
| Oro del pasivo repartido por rol sin recalibrar | K7: la jungla +2,4 pp y top / mid −1,3 pp |

## Ampliación 08-12: nivel y objetos por jugador (#338)

Fase 2 de 3 del cara a cara. Cada jugador sube de nivel con su experiencia y compra objetos genéricos con su oro. Sustituye a la curva de nivel por rol (`rules.levelCurve`, #527) y a la aceleración estimada por minuto (`rules.ultHaste`, #339). El nivel y los objetos pesan poco en las disputas: son picos de poder, no una segunda ventaja de oro.

### Cómo se le explica al jugador

Cada jugador gana experiencia farmeando, con sus bajas y asistencias y con los objetivos de su equipo, y sube de nivel hasta el 18. Morir le hace perder la experiencia de esos segundos, así que quien muere mucho se queda atrás. Con su oro compra objetos de una lista corta según su campeón, y uno defensivo o antisanación según el rival. Ir uno o dos niveles por delante de su rival de rol, o con un objeto más, da una ventaja pequeña en las disputas; los objetos también acortan la recarga de la ulti. En la partida se ven el nivel y los objetos de cada jugador en el cara a cara; en el resultado, los finales.

### Lista de tests

| # | Comportamiento | Casos límite |
| --- | --- | --- |
| L1 | El nivel sale de la experiencia acumulada con la tabla del juego (`rules.experience.levels`) y nunca pasa de 18. | 0 de experiencia (nivel 1), umbral exacto y 1 por debajo, más de la del 18. |
| L2 | Cada jugador gana experiencia por minuto según su rol, por sus bajas y asistencias (según el nivel de la víctima) y por los objetivos de su lado. Un muerto pierde la experiencia de los segundos que está muerto. | Baja sin asistentes, asistentes que se reparten la bolsa con restos, muerte que cruza el minuto, nexo en el segundo 0. |
| L3 | Propiedad: la experiencia y el nivel nunca bajan a lo largo de una partida. | Muertes, objetivos del rival y partidas largas. |
| L4 | El tiempo de muerte usa el nivel de la víctima y la ulti sube de rango con el nivel del jugador, no con la curva por rol. | Dos jugadores del mismo rol con distinto nivel; nivel 5 y 6 exactos. |
| O1 | Cada campeón tiene un build de seis objetos: el principal de su tipo (crítico, luchador, mago, tanque o utilidad), botas en segundo lugar y el resto del principal. | Campeón sin datos (el de su rol), daño mixto, carry mágico. |
| O2 | El rival cambia el build: armadura contra un equipo de daño físico, resistencia mágica contra uno mágico y un antisanación contra un rival con enchanter. | Reparto justo en el umbral y 1 por debajo; un solo antisanación por equipo; tanques que compran la defensa antes. |
| O3 | Un jugador tiene los objetos de su build cuyo precio acumulado cubre su oro ganado. Propiedad: más oro nunca da menos objetos. | Oro 0, precio exacto y 1 por debajo, más oro que el build entero. |
| O4 | La aceleración de la ulti es la suma de la de sus objetos al usarla. | Sin objetos (0) y build completo. |
| P1 | En una disputa, cada rol vivo en los dos lados suma puntos por los niveles y los objetos que saca a su rival del mismo rol, en proporción a lo que vale ese jugador en la disputa (causas `levels` e `items`). A igual nivel y objetos, cero. | Rival del rol muerto (cuenta en `numbers`, no aquí), lados invertidos, rol con peso 0. |
| P2 | El snapshot de cada minuto y `match.ended` traen el nivel y los objetos de cada jugador. Los logs antiguos, sin ellos, se leen igual. | Último snapshot al caer el nexo. |
| K41 | La mediana del nivel de cada rol en los minutos 5, 10, 15, 20, 25 y 30 está a ≤ 1 nivel de la mediana pro (`levelCurve` de las timelines, con el top acotado a 18). | Cuatro pools, 1.000 partidas. |
| R | Goldens con `SIM_VERSION` subida; K1–K5 y el resto de bandas vigentes en verde sin ensanchar. Carreras guardadas migradas. | Migración repetida, copia sin reglas. |

### Diseño

**Experiencia (`rules.experience`).** En el estado, como el oro (`paid`), una cuenta por jugador (`xp`).

| Fuente | Regla |
| --- | --- |
| Tabla | `levels`: experiencia total para los niveles 2 a 18 (280, 660, …, 18.360; cada nivel cuesta 100 más que el anterior). |
| Farmeo | `farm`: por minuto y rol, al acabar el minuto y solo por los segundos vivo en él. Así el nivel nunca baja: no se cobra por adelantado algo que una muerte quite después. Se calibra con K41. |
| Baja | El autor gana `kill` × nivel de la víctima antes del evento. |
| Asistencia | Una bolsa de `assist` × nivel de la víctima, repartida entre los asistentes; el primero se lleva el resto. |
| Objetivos | `objectives`: cada jugador del lado que lo toma (larva, dragón, heraldo, barón y anciano). |

Nivel 18 como máximo (decisión del issue). En las timelines de 2026 el top llega a 19 y 20 desde el minuto 35 por su misión de rol; no se modela, y K41 compara con el top acotado a 18. `kill`, `assist` y `objectives` son estimaciones; `farm` se calibra con K41.

**Objetos (`rules.items`).** Un catálogo corto de objetos genéricos con precio y aceleración de habilidad. La elección es una regla fija del código, sin azar:

| Objeto | Para quién |
| --- | --- |
| `crit` | Daño físico con tipo `carry` (tiradores) |
| `fighter` | El resto del daño físico (luchadores, asesinos y `engage` físicos) |
| `mage` | Daño mágico (más mágico que físico en su reparto), también los `engage` mágicos fuera del support (#1533) |
| `tank` | Tipo `tank` y los `engage` mágicos con primera línea de tanque (`frontline` ≥ 6, como en el perfil de daño: Thresh) |
| `utility` | Tipo `enchanter` y los `engage` mágicos de support (Nami, Seraphine; #1533) |
| `boots` | Todos, el segundo objeto |
| `armor` / `magicResist` | Contra un rival con al menos el 60 % de su daño físico o mágico (media del reparto de sus cinco campeones). El último objeto; el tanque, el tercero |
| `antiHeal` | Contra un rival con un enchanter (aproximación hasta que el contenido publique la curación de cada campeón). Uno por equipo: el primer jugador de daño por orden de rol, como cuarto objeto |

- **Compra.** Un jugador tiene los primeros objetos de su build cuyo precio acumulado cubre el oro que había ganado al acabar el último minuto (`banked`). El bucle abona el farmeo de un minuto al empezarlo y una muerte en él quita una parte, así que ese oro aún no compra: un objeto nunca aparece y desaparece (revisión del PR #1224). No hay componentes ni venta. El build de cada jugador se fija al empezar la partida.
- **Aceleración.** La ulti usa la suma de la aceleración de los objetos que tiene al usarla: `recarga = round(base × 100 / (100 + aceleración))`, como en #339.
- **`fullBuildGold`** sigue en 17.000: el build de un tirador cuesta 16.600.
- **Contraste con el pro (#1533).** `items-real.test.ts` compara el objeto principal de cada campeón real con la categoría que más compran los pros con él en ese rol (`item-builds.json`, plan 46): cada objeto de su lista pesa más cuanto antes aparece, sin las mejoras del objeto inicial de support, que compran todos. Hasta #1533 los 14 `engage` con build compraban tanque y no coincidía ninguno; ahora coinciden 13. Excepciones: Neeko support (el pro la construye sobre todo como maga; la simulación, utilidad, como al resto de `engage` mágicos de support) y 21 parejas de campeón y rol de otros tipos que el test lista (tanques con objetos de daño, como Galio mid; tiradores sin crítico, como Ezreal; magos en support, como Karma). Esos otros tipos no cambian en #1533.

**Picos de poder (`rules.spikes`).** Por cada rol con peso en la disputa y vivo en los dos lados: `puntos del jugador × diferencia × spikes.level / 10.000` (igual con objetos y `spikes.item`). `puntos del jugador` es lo que vale en `numbers` (`playerPoints`). Las dos causas, `levels` e `items`, van en el desglose. Un rival muerto ya cuenta en `numbers`, así que no suma aquí. Valores: un nivel, el 0,25 % de un jugador; un objeto, el 0,5 % (ver el resultado).

**Hechos y contrato.** Los hechos de los eventos no cambian de forma; nivel y objetos se derivan del estado. El snapshot y `match.ended` añaden por jugador `level` y `items` (opcionales: los logs antiguos no los tienen). Sin flujos de azar nuevos.

**Carreras guardadas.** La copia de las reglas cambia de forma: migración `withLevelsAndItems` que quita `levelCurve` y `ultHaste` y pone `experience`, `items` y `spikes` de esta versión, congelados. Carrera congelada del esquema que deja.

**UI.** El cara a cara y el resultado leen los campos nuevos en un issue aparte (diseño visual).

### Resultado (`SIM_VERSION` 37, 4.000 partidas por pool)

- **K41 en verde en los cuatro pools.** Con `farm` por minuto de 540 (top), 420 (jungla), 500 (mid), 400 (ADC) y 260 (support), 25 de las 30 medianas del pool real coinciden con la pro y las otras cinco están a un nivel: el top, uno por detrás en los minutos 15, 20 y 25; la jungla, uno por delante en el 30, y el support, uno por delante en el 15. En los minutos 35 y 40 (fuera de la banda) también cuadran: support 13 y 14 (pro 14 y 15), el resto 17 o 18.
- **Picos de poder a la cuarta parte de lo previsto** (aprobado por el usuario el 08-12). Con el 1 % y el 2 %, y también con la mitad, la ventaja final de oro del ganador pasaba del P90 pro (K16 P90 del pool real: 20.764 y 20.289, medido sobre `SIM_VERSION` 34): los niveles y los objetos hacen que quien va por delante gane más disputas, y la ventaja de oro ya cuenta lo que valen los objetos.

Bloque 0 (las semillas de los tests), frente a `main` con `SIM_VERSION` 36 (#906):

| Banda (límite) | Antes (36) | Después (37) |
| --- | --- | --- |
| K16 P90 del ganador, pool real (≤ 20.000) | 19.605 | 19.997 |
| K16 P90, los otros tres pools | 19.563 a 19.728 | 19.236 a 19.737 |
| K4 remontadas, pool real (15 a 30 %) | 23,5 | 23,6 |
| K19 inhibidor con más vivos, peor pool (≤ 77,7 %) | 76,6 | 76,9 |
| K21 cierre tras exterminio tardío, peor pool (≤ 73,8 %) | 73,2 | 72,8 |

**Tres bloques de semillas** (0, 4.000 y 8.000; 4.000 partidas por pool cada uno), con las mismas medidas en `main`:

| Banda | `main` (36) | Rama (37) |
| --- | --- | --- |
| K16 P90, pool real, bloques 4.000 y 8.000 | 20.899 y 20.357 | 20.832 y 20.197 |
| K16 P90, real-champions, bloques 4.000 y 8.000 | 20.477 y 20.273 | 20.741 y 19.977 |
| K16 P90, control y packaged, bloque 4.000 | 20.044 y 20.096 | 20.129 y 20.070 |
| K21 cierre tras exterminio, peor pool y bloque | 74,4 (fuera) | 72,8 |
| K19 inhibidor con más vivos, peor pool y bloque | 76,9 | 77,3 |

- **K16 P90 al límite.** Pasa en el bloque de los tests (el pool real, a 3 de su límite) y sale fuera en los bloques 4.000 y 8.000, igual que en `main`, que ya lo hacía; se sigue en #1192.
- **K6 bajas del mid, pool de control.** El test lo juzga con 1.000 partidas y pasa. Con 4.000, el P90 queda a 6,6 pp de la pro en el bloque 0 (límite 6,5; `main` da 5,5) y a 5,5 en los bloques 4.000 y 8.000. Es un escalón de 1/16 de las bajas del equipo, en un pool en que todos los campeones son `carry`.
- **Resto de bandas** igual que en `main`. Los únicos fallos son los ya aprobados: las bajas del top en el pool de control (K6), las partidas con anciano (K35, #905; en el pool real, del 23,6 al 25,1 %) y las partidas con alma en un bloque de control o de packaged, según la semilla (también fallan en `main`).

## Ampliación 08-12: CS y CS por minuto (#1174)

Petición del usuario: «Todas las estadísticas» de cada mapa muestra el CS total y el CS por minuto de cada jugador, como en las retransmisiones. Es un **dato derivado**: no cambia hechos, resultados, goldens ni `SIM_VERSION`.

### Cómo se le explica al jugador

El CS cuenta los súbditos y monstruos que remató cada jugador. La simulación no cuenta unidades: lleva el oro que farmea cada uno y lo pasa a CS. Un minuto de farmeo de su rol vale el CS por minuto que hacen los pros en ese rol mientras están vivos (#1869). Quien muere pierde el farmeo de esos segundos y quien gana las disputas de su línea farmea más. En el cara a cara se ve el CS durante la partida; en «Todas las estadísticas», el CS final y el CS por minuto.

### Lista de tests

| # | Comportamiento | Casos límite |
| --- | --- | --- |
| C1 | CS = oro de farmeo × CS pro por minuto vivo del rol / farmeo del rol en un minuto, redondeado a par. | Cero sin farmeo o con un rol que no farmea; medio exacto (0,5 y 1,5). |
| C2 | Propiedad: más oro de farmeo nunca da menos CS. | Cualquier rol y farmeo por minuto. |
| C3 | Vivo y sin disputas de línea, cada minuto jugado es un minuto del CS pro de cada rol mientras está vivo, sea cual sea el atributo de farmeo (el del jungla sí cuenta desde [#2247](42-estadisticas-pro.md#el-farmeo-de-la-jungla-2247)); si el nexo cae a mitad de minuto, solo cuentan los segundos jugados (9:30 son 9,5 minutos). Una muerte quita CS a la víctima y solo a ella; una disputa de línea ganada suma CS solo a su laner, y la baja que la acompañe no suma CS. | Muerte que llega al final de la partida; baja en solitario en top y en bot sin asistente. |
| C4 | El resultado lee el CS de cada jugador del último snapshot (el segundo del nexo) y la tabla muestra CS y CS/min con una cifra decimal, en ES y EN. Sin CS, una raya. Cabe en 1280×720. | Partida de 26 min; jugador sin snapshot. |
| C5 | Una serie guardada muestra el CS que cuentan sus hechos, no el que guardó; contar otra vez una partida recién jugada da sus mismos snapshots. Desde #1869 solo se recuentan las series anteriores a `SIM_VERSION` 39; las demás muestran el CS guardado, que es con el que se jugaron. | Serie guardada antes de #1174 con otro CS; partida sin snapshots. |
| K42 | CS por minuto de cada rol. La media está anclada a la pro por construcción (≤ 5 %: solo vigila que muertes y líneas no la desplacen). Lo que de verdad mide: P10–P90 dentro del rango pro; quien gana más disputas de su línea farmea más por minuto que su rival (top, mid, ADC y support), y quien muere menos que la mediana de su rol farmea más que quien muere más. | Cuatro pools, 1.000 partidas; más de 100 pares o jugadores por grupo. |

### Diseño

**Oro de farmeo.** Por jugador: su parte del ingreso pasivo (`FARM_SHARE`) por los minutos jugados, menos lo que no farmea muerto (#528), más el farmeo de las disputas de su línea que gana (su oro de línea hasta 150: lo que pagó la disputa menos el de sus bajas, así que una línea que pagó menos farmea menos, con baja o sin ella; lo que la presión de línea paga por encima de 150 son placas, #907; en bot, 80 % ADC y 20 % apoyo). El oro de una baja (la baja, el extra en solitario o la bolsa de asistencia que nadie se lleva) no es farmeo. La economía paga entero el último minuto; el CS solo cuenta los segundos jugados. Lo lleva el mismo libro que el oro de cada jugador (`trackPlayerStats`).

**De oro a CS (`creep-score.ts`).** `CS = oro de farmeo × CSM pro del rol / farmeo del rol en un minuto`, en enteros y redondeo a par. Desde #1869, ese CSM se divide por la parte de la partida que el pro está vivo ([por qué](#muertes-y-farmeo-como-en-el-pro-1869-1577-1898-1916)). El CSM pro (centésimas) sale de Leaguepedia, 4.756 líneas por rol de seis ligas (`CS × 60 / lengthSeconds`):

| Rol | Top | Jungla | Mid | ADC | Apoyo |
| --- | ---: | ---: | ---: | ---: | ---: |
| Media | 8,53 | 7,04 | 9,00 | 9,95 | 1,09 |
| P10–P90 | 7,29–9,74 | 5,97–8,11 | 7,78–10,21 | 8,78–11,11 | 0,78–1,42 |

**Por qué un valor por rol y no el oro de un súbdito.** El issue proponía dividir por el oro medio de un súbdito y de un monstruo. No cuadra con el oro de la simulación: el farmeo de cada rol incluye también el oro pasivo del juego y, en el apoyo, el de su objeto de apoyo, y sus pesos se calibraron con la cuota de oro (K7), no con el CS. Con un valor único por súbdito (unos 21 de oro) y quitando el pasivo, el top y el mid dan 8–9 CS/min, pero el ADC daría unos 13 y el apoyo más de 3. Por eso cada rol tiene su valor: su farmeo de un minuto entre su CSM pro (top unos 34 de oro por CS, jungla 46, mid 34, ADC 40 y apoyo 182). Si cambia `passive`, el valor se mueve con él.

**Contrato.** Sin campos nuevos: el CS ya iba en cada snapshot (`players[].cs`, antes una estimación cosmética por el atributo de farmeo); ahora sale del oro de farmeo. `match.ended` no cambia, así que los goldens y los logs guardados no se tocan. El resultado lee el CS del último snapshot.

**Series guardadas** (decisión del usuario del 09-12). Una serie del usuario guarda su timeline con el CS de cada snapshot; las guardadas antes de este cambio llevan el CS estético. Al verla (`season.matchView`), el CS de cada snapshot se cuenta otra vez desde sus hechos `match.event` con `recountCs`, igual que en la partida. No depende de la versión del contenido: el farmeo pasivo entre el de un minuto son los minutos vivo. Sin migración ni cambio de contrato.

**UI.** En «Todas las estadísticas», tras K/D/A: «CS» con el icono de súbditos y «CS/min» con una cifra decimal (como DPM), con su nombre en la cabecera de cada equipo.

### Resultado (`SIM_VERSION` 38, 1.000 partidas por pool, tras la revisión del PR)

K42 en verde en los cuatro pools. **La media no prueba nada** (hasta #1869): un minuto de farmeo vale el CS/min pro del rol, así que cuadra por construcción (pool real: top 8,31, jungla 6,75, mid 8,77, ADC 9,61 y apoyo 1,07, a ≤ 4 % de la pro; las muertes quitan algo más de lo que suman las líneas). Lo que K42 comprueba es la dirección de cada causa (pool real, CS/min):

| Rol | Gana su línea / la pierde | Muere menos / más que la mediana |
| --- | --- | --- |
| Top | 8,55 / 8,07 | 8,64 / 8,02 |
| Jungla | — | 6,93 / 6,52 |
| Mid | 9,02 / 8,52 | 9,10 / 8,47 |
| ADC | 9,79 / 9,44 | 9,94 / 9,32 |
| Apoyo | 1,08 / 1,06 | 1,09 / 1,04 |

 La dispersión es más estrecha que la pro (top P10–P90 7,85–8,75 frente a 7,29–9,74): como en K17, el oro de farmeo no recoge toda la variación de un jugador entre partidas. Los otros pools dan lo mismo a ±0,02. Antes de la revisión del PR, la baja de una disputa de línea contaba como farmeo y el último minuto entero como jugado: las medias eran 0,1–0,13 más altas. Goldens, `SIM_VERSION` y el resto de bandas, sin cambios.

## Ampliación 09-12: el lado del mapa favorece sus objetivos (#363)

Decisión del usuario del 23-11: el lado del mapa importa en los objetivos, con una ventaja explicada en el desglose. Con la elección dividida (#305), elegir lado tiene así un valor real.

**El dato pro dice lo contrario que el issue.** El issue pedía el dragón para el azul y el heraldo, las larvas y el barón para el rojo. En las 2.396 partidas de 2026 de las seis ligas, el azul se lleva más las larvas y el heraldo y el rojo, los dragones; el barón no favorece a nadie. **Decisión del usuario:** se sigue el dato, con el tamaño del pro (09-12; confirmada por el usuario el 10-12).

### Cómo se le explica al jugador

Cada foso queda más cerca de un lado del mapa. Como en el pro, el azul tiene más fáciles las larvas y el heraldo, y el rojo, los dragones; el barón y el anciano no favorecen a nadie. En el registro de la partida, esas disputas lo muestran como «el foso de su lado del mapa». Al elegir lado en el draft eliges también qué objetivos tendrás más fáciles. Con equipos iguales, el azul sigue ganando entre el 50 y el 54 % de las partidas.

### Lista de tests

| # | Comportamiento | Casos límite |
| --- | --- | --- |
| S1 | Las larvas y el heraldo dan la causa `pitSide` al azul; el dragón, al rojo; el barón y el anciano, a nadie. Un solo lado por foso, con puntos fijos. | Anciano con alma; barón |
| S2 | La disputa de cada foso suma la causa al lado favorecido; el evento la muestra vista desde el ganador. | Gana el lado no favorecido (puntos en negativo) |
| S3 | La ventana tras una pelea ganada que va a por el objetivo cuenta el mismo lado. | Rival con dos caídos que aún disputa |
| K43 | Ventaja del azul en cada foso medida como en el pro, a ≤ 4 pp. 4.000 partidas por pool. | Barón (pro 0,4 pp) |
| K5 | Sigue entre el 50 y el 54 %. | — |

### Dato pro

Leaguepedia, `ScoreboardGames` unida a `Tournaments` (`Year = 2026` y las seis ligas de `scope.ts`): `Team1VoidGrubs`, `Team1Dragons`, `Team1RiftHeralds`, `Team1Barons` y sus `Team2`, con `WinTeam`. `Team1` es el azul.

El azul gana el 55,1 % de esas partidas, pero en parte porque el equipo más fuerte suele elegir azul. Por eso la cuota bruta del azul mezcla lado y nivel. K43 mide **la mitad de la diferencia** entre la cuota del ganador cuando gana el azul y cuando gana el rojo: el nivel se cancela y queda el lado.

| Objetivo | Cuota del ganador si gana el azul | Si gana el rojo | Ventaja del azul (K43) | Cuota bruta del azul |
| --- | ---: | ---: | ---: | ---: |
| Larvas (7.071) | 65,4 % | 39,0 % | **+13,2 pp** | 63,4 % |
| Dragones (11.003) | 63,7 % | 74,1 % | **−5,2 pp** | 46,5 % |
| Heraldo (2.358) | 75,9 % | 50,9 % | **+12,5 pp** | 63,9 % |
| Barón (3.318) | 84,7 % | 84,0 % | **+0,4 pp** | 53,5 % |

Las 1.721 timelines de 2026 lo confirman: el azul toma el primer dragón en el 38,2 % de las partidas y el heraldo en el 64,5 %. El anciano no tiene dato propio (Leaguepedia lo cuenta con los dragones) y se deja sin lado.

### Diseño

- **Tabla `PIT_SIDE`** (`contests/pit-side.ts`): lado favorecido y puntos de cada foso. Larvas, azul, 1.800.000; dragón, rojo, 800.000; heraldo, azul, 2.100.000; barón y anciano, ninguno. Constantes de equilibrio calibradas con K43; no van en las reglas del contenido, así que las carreras guardadas no cambian de forma.
- **Dónde cuenta:** en la disputa de cada foso y en la ventana de conversión cuando va a por un objetivo. Se suma como la prioridad de la estrategia: los extras de una disputa pasan a ser una lista por lado. Sin tiradas nuevas.
- **Desglose:** causa `pitSide`, «el foso de su lado del mapa» / «the pit on their side of the map»; etiqueta «Foso» / «Pit side».
- **Tamaño.** Es grande por disputa (en el heraldo, unos 20 pp de probabilidad con equipos iguales) porque así sale en el pro. En la partida apenas mueve K5: el azul gana las larvas y el heraldo y el rojo, los dragones.

### Resultado

Medido con #363 en `SIM_VERSION` 46 sobre la base #1227 (`SIM_VERSION` 45), bloque de semillas 0, 4.000 partidas por pool.

| Pool | K5 azul | K43 larvas (pro +13,2) | Dragón (−5,2) | Heraldo (+12,5) | Barón (+0,4) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Control | 52,9 % | +12,2 | −4,1 | +13,0 | +0,9 |
| Empaquetado | 52,1 % | +12,4 | −4,6 | +12,9 | +0,7 |
| Campeones reales | 53,2 % | +11,9 | −4,4 | +12,5 | +0,6 |
| Real | 52,1 % | +11,4 | −4,2 | +11,9 | +1,1 |

*Historia (09-12, base #907 en `SIM_VERSION` 40):* el azul ganaba alrededor de 1 pp más con el lado del foso (de 52,2 a 53,1 % en control): las larvas y el heraldo valen algo más que los dragones que cede. K5 sigue en banda.

**Calibración frente a #1227** (bloques 0, 4.000 y 8.000). Cambian de veredicto:

| Banda | Pool y bloque | #1227 → #363 | Qué se hace |
| --- | --- | --- | --- |
| K16 P90 de la ventaja (≤ 20.000) | Control y empaquetado, bloque 4.000 | 19.953 → 20.100 y 19.926 → 20.106 | Nada: el test lee el bloque 0, que pasa (19.742 y 19.575), y el 8.000 también. No es banda nueva fuera de rango (usuario, 10-12) |
| K6 cuota de bajas del mid P90 | Control, bloque 4.000 | 6,6 → 5,5 | Vuelve a la banda; el fallo esperado de #1402, con 4.000 partidas, sigue fallando |
| K9 pick contra un equipo ciego | Bloque 8.000 | −0,17 → 0,17 | Nada: está por debajo de lo que K9 distingue ([plan 41](41-escala-de-composiciones.md)) |

**Muestras mayores** (decisión del usuario del 10-12, como las bandas de borde de #1197 y #1227), con los mismos límites:

- **K25 del pool real, al menos un shutdown en el 90 % de las partidas:** en el borde también en la base (#1227 da 0,900 con 1.000 partidas; #363, 0,899). Por bloques de 1.000, de 0,895 a 0,911. Se lee con 4.000: 0,901 en la base y en la rama.
- **F13, el equipo arriesgado remonta más:** con 450 semillas, las remontadas iban a una o dos de distancia (#363: 16/53 frente a 19/61; base: 0,288 frente a 0,282). Con 1.800: 0,360 frente a 0,325 en la rama y 0,352 frente a 0,321 en la base. Pasa por unos 0,8 errores típicos (diferencia 0,035, error 0,044), así que los pasos siguientes de la cadena deben vigilarlo.

*Historia (09-12, base #907):* con 1.000 partidas por pool, la mitad de los puntos (larvas 1.000.000, dragón 400.000, heraldo 1.000.000) daba K43 de +7,8 / −2,3 / +5,4.

**K31 no depende del lado del foso.** *Historia (09-12, base #907 en `SIM_VERSION` 40):* en el bloque de los tests (600 pares) bajaba de +2,2 a +0,5 pp, así que se midió con una sonda que apaga cada foso por separado (`PIT_SIDE` a nada) sobre las mismas semillas:

| Semillas (pares) | Sin lado del foso | Con lado del foso | Pares con distinto ganador |
| --- | ---: | ---: | ---: |
| 0–599 (600, el test) | +2,2 pp | +0,5 pp | 15 / 9 |
| 600–2.599 (2.000) | +1,8 pp | +2,1 pp | — |
| 2.600–4.599 (2.000) | +0,7 pp | +0,8 pp | 42 / 36 |
| Todas (4.600) | +1,4 pp | +1,3 pp | — |

- **No hay saturación:** con el lado del foso, la presión del mid gana igual o más larvas, dragones y ganks antes del minuto 14 (larvas +0,06 frente a +0,03 por partida en las semillas del test).
- **El ruido sí:** solo en 1 de cada 40 pares cambia el ganador, así que 600 pares son unos 15 pares que deciden; el error típico es de 0,5–0,65 pp. La propia base da +0,7 pp en las semillas 2.600–4.599, fuera del 1–5.
- Con #363 en `SIM_VERSION` 46 sobre la base #1227 (45), K31 pasa con los 600 pares del test, así que su muestra no cambia.

## Ampliación 16-12: campeones fuera de sus posiciones (#1289)

- **Estado:** aprobada por el usuario (16-12-2026), con sus [decisiones](#decisiones-del-usuario-16-12-2026-1289). Fase 7; un solo issue, [#1289](https://github.com/nbfrodri/riftlegends/issues/1289) (F1–F7), que espera al cierre de la 3.5 y va por la cadena `sim:`.
- **Ya decidido y no se reabre:** un campeón se puede poner en una posición en la que no se juega, pero rinde mucho peor en su línea y en lo propio del rol, además del −6 del meta; qué posiciones se juegan sale de los datos pro; la pantalla de roles avisa con el coste antes de confirmar; la IA casi nunca lo hace (petición del usuario del 09-12, #1289).

Hoy un campeón fuera de sus posiciones solo pierde en la causa del meta (−6 frente a −4 de un D, `OFF_ROLE` en `match/profile/factors.ts`). Un Lucian de jungla juega casi como un jungla D. Con esta ampliación, además, **rinde peor en lo propio del rol**.

### Cómo se le explica al jugador

Cada campeón se juega en unas posiciones: las que usan los pros. Puedes poner a un campeón en otra, pero le cuesta mucho: rinde peor en su línea y en lo que pide el rol (un jungla que no es jungla farmea y gankea peor; un support que no es support da menos visión y protección). Antes de confirmar los roles, la pantalla te avisa y te dice cuánto pierdes. La IA solo lo hace si no le queda otra.

| Dónde | Qué ve |
| --- | --- |
| Roles | Aviso junto al jugador («Lucian no se juega de jungla») con el coste en el tooltip, antes de confirmar |
| Registro de la partida | Causa «fuera de su posición» en las disputas del rol |
| Guía | Se amplía [Meta y parches](../guia/meta.md), al implementar |

### Lista de tests

| # | Comportamiento | Casos límite |
| --- | --- | --- |
| F1 | **Qué se juega:** un campeón se juega en una posición si tiene tier en ella en el contenido; si no, está fuera de posición | Campeón sin ninguna posición: la de más partidas pro de cualquier año |
| F2 | **Coste claro:** a igual resto, el mismo jugador con un campeón fuera de posición gana unos 20 puntos menos ([decisión 1](#decisiones-del-usuario-16-12-2026-1289); banda a fijar alrededor) que con uno de su posición y el mismo tier (Monte Carlo, 600 pares por lado) | Jugador con Versatilidad 100: la mitad del coste |
| F3 | El coste toca lo propio del rol: jungla (farmeo, ganks y objetivos), support (visión y protección), líneas (duelo de línea); cada uno con su causa | Campeón de top en mid: el coste de línea, menor que el de un jungla en bot |
| F4 | **A igual resto, poner a un campeón en su posición nunca empeora** frente a ponerlo fuera (fast-check) | Las 5 posiciones |
| F4b | **Más Versatilidad, igual o menos coste** (fast-check); con 100, la mitad ([decisión 2](#decisiones-del-usuario-16-12-2026-1289)) | Versatilidad 0 |
| F5 | La IA no asigna un campeón fuera de posición si tiene una asignación legal sin hacerlo | Fearless que deja solo opciones fuera de posición |
| F6 | Roles avisa con el coste antes de confirmar; confirmar lo permite | ES y EN; lector de pantalla |
| F7 | Bandas K1–K5 sin ensanchar (la IA casi nunca lo hace) | — |

### Diseño

- **Coste:** en las disputas del rol, los atributos del área del rol del jugador cuentan como si fueran un porcentaje más bajo (valor inicial a calibrar con F2). La Versatilidad lo reduce, hasta la mitad con 100 (F4b). Se suma al −6 del meta, que se mantiene.
- **Causa:** `offPosition`, con el campeón y la posición.
- **IA:** el reparto de roles (`ai/positions.ts`) suma una penalización grande a cualquier asignación fuera de posición.
- **`SIM_VERSION`:** sube; un paso `sim:` con goldens y F2 en el grupo lento.

### Decisiones del usuario (16-12-2026, #1289)

Las recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| 1 | ¿Cuánto pierde, en victorias, el mismo jugador con un campeón fuera de posición? | **Unos 20 puntos**: sale caro sin que sea imposible ganar con un pick sorpresa |
| 2 | ¿La Versatilidad del jugador lo suaviza? | **Sí, hasta la mitad del coste** con Versatilidad 100 |

## Detalle movido del registro de decisiones

Detalle de implementación y cifras que estaban en el [registro de decisiones](../decisions/README.md) hasta el 28-11-2026 (#658). La decisión vigente sigue en el registro; aquí queda el detalle.

### Registro: Muertes y segundo de cada disputa (#528)

2026-11-26. **Muertes y segundo de cada disputa** (#528, parte 2 del #523). `SideState.players` guarda `respawnAt` y `diedAt` por rol (sitio para la ulti de #339 y los hechizos de #374). Tiempo de muerte con la fórmula de la wiki en `rules.deathTimer` (BRW en décimas, TIF en milésimas de punto, medio hacia par) y el nivel de la curva de #527 en `rules.levelCurve` hasta #338. Víctimas, autores y asistentes están siempre vivos (un asistente que murió hace ≤ 10 s aún asiste); cada baja guarda `respawnAt` (opcional en el contrato) y el snapshot por minuto lo trae por jugador. Un muerto pierde su parte proporcional del oro pasivo (por minuto, sin cálculo por segundo). Cada disputa saca su segundo como **primera tirada** de su flujo y el minuto se resuelve en orden (segundo, ID) sobre el estado que dejan las anteriores. Las peleas ya no empiezan con menos de cinco vivos sin coste: la probabilidad crece con el cuadrado del lado con menos vivos (`FULL_TEAM_BOOST` 145 %), las bajas del perdedor van primero y los pesos de asistencias, `KILL_BASE`, `RAMPAGE_CHANCE` y el ancla de asistencias del apoyo se recalibran. Arista de K6 del jungla P10 ampliada a 7,5 (con muertos caben más bajas por partida). `SIM_VERSION` 16

Fuente: [plan 08](08-simulacion-de-partida.md#estado-por-jugador), [#528](https://github.com/nbfrodri/riftlegends/issues/528).

### Registro: `antiAp` y `antiAd` solo cuentan en la línea (#345)

2026-11-24. **`antiAp` y `antiAd` solo cuentan en la línea** (#345): `resistVsDamage` aporta como máximo 2 puntos en los matchups de línea y se retira de los counters de equipo, de modo que nunca entra en la valoración de composición. Regenera `matchups.json` y `counters.json`; sin cambio de `SIM_VERSION`

Fuente: [plan 08](08-simulacion-de-partida.md), [plan 11](11-datos-reales.md), [#345](https://github.com/nbfrodri/riftlegends/issues/345).

### Muestra de las bandas cercanas al límite (#1133, 07-12-2026)

Decisión del usuario (opción 2 de #1133): con 1.000 partidas por pool, las bandas que #1115 dejó en el borde dependían de la semilla. Se midió la base de #1138 en tres bloques de semillas independientes (1.000–3.999, 1.000 partidas cada uno):

| Medida (límite) | Semillas 0–999 | 1000–1999 | 2000–2999 | 3000–3999 |
| --- | --- | --- | --- | --- |
| K21 3+ muertos, control / real (suelo 69,1) | 66,5 / 68,3 | 67,7 / 69,0 | 67,6 / 72,0 | 67,0 / 71,3 |
| K21 cierre tras ace, control / real (límite 73,8) | 71,7 / 70,8 | 76,6 / 72,6 | 76,4 / 75,4 | 72,2 / 71,6 |
| K16 P10 de la ventaja, control / real (suelo 2.000) | 2.549 / 2.113 | 1.992 / 1.811 | sobre 2.000 / sobre 2.000 | 1.985 / sobre 2.000 |
| K2 P95, control / real (límite 45) | 45 / 44 | 45 / 43 | 45 / 44 | 46 / 44 |

Con una tasa del 70 %, 1.000 partidas dan un error típico de 1,4 pp (2,9 pp en el intervalo del 95 %), y las bandas de K21 tienen 0–3 pp de margen. K16 P10 y P90 salen de unas 260 partidas de 30–34 min y se mueven una partida con cualquier cambio. Con 4.000 el error típico baja a 0,7 pp y K16 sale de unas 1.000 partidas. K2 P95, K16, K21 y K35 usan ahora esa muestra (las semillas 0–3999, que K5 ya jugaba), compartida por pool.

Resultado con 4.000 partidas, sin tocar la simulación, las bandas ni las constantes: K2 P95, K16 y K35 (también el anciano del pool real) pasan en los cuatro pools. K21 «3+ muertos» falla en control, packaged y real-champions (11,2 a 11,9 pp de distancia al pro, límite 10) y pasa en el real; K21 «cierre tras ace» falla en control (12,5 frente a 12). Esas cuatro quedaron como `test.fails` hasta la [recalibración del mismo issue](#recalibración-de-k21-y-k16-1133-08-12-2026), que las devuelve a `test`.

### Recalibración de K21 y K16 (#1133, 08-12-2026)

Plan 38, [recalibración de #1133](38-estructuras-economia-y-cierre.md#recalibración-de-1133). `SIM_VERSION` 33, goldens regenerados y migración v8 de la copia de las reglas (`economy.inhibitor` 1.300 a 1.400).

**Causa.** C1 hacía acabar el 22 % de las partidas con tres defensores vivos (barón y un solo jugador más): el pro tiene 3+ muertos al caer el nexo en el 79 % y el sim, en el 67 %. Quitar C1 del todo arregla K21 (80 %) pero rompe K40 (del primer inhibidor al final: 181 s, límite 120) y K6 (participación del top, P10 a 9,1 pp, límite 9). Probado y descartado: barón solo con dos jugadores más (K2 49 min), anciano solo, más peleas con un inhibidor caído (K19 y K21 «ace» fuera), más letalidad al final (K16 P10 cae 500 en otros bloques), ir a la base antes que al objetivo (K21 «ace» a 79 %), la válvula del nexo con súbditos o abrir la ventana con súbditos (K21 «3+ muertos» a 40 a 65 %) y un retraso mayor al abrir la ventana (K2 y anciano se disparan). K21 «3+ muertos» y K40 se mueven juntos con cualquier palanca que cierre con defensores vivos: la salida fue sumar reglas que no tiran de lo mismo (plan 38, C1, E8, E9 y E10).

**Antes y después (4.000 partidas por pool, semillas 0 a 3.999; `!` es fuera de banda; control / packaged / real-champions / real):**

| Medida | Límite | Antes | Después |
| --- | --- | --- | --- |
| K2 mediana (min) | 28 a 34 | 30 / 30 / 29 / 29 | 31 / 31 / 30 / 30 |
| K2 P95 (min) | ≤ 45 | 45 / 45 / 44 / 44 | 44 / 44 / 43 / 42 |
| K11 torres, mediana | 8 a 15 | 12 / 12 / 12 / 12 | 14 / 14 / 14 / 13 |
| K16 ventaja del ganador, P90 | ≤ 20.000 | 18.649 / 18.789 / 18.791 / 19.340 | 19.413 / 19.728 / 19.503 / 19.458 |
| K16 ventaja del ganador, P10 | ≥ 2.000 | 2.273 / 2.174 / 2.397 / 2.337 | 2.189 / 2.227 / 2.260 / 2.647 |
| K16 ganadores por detrás (%) | ≤ 5 | 3,9 / 3,8 / 3,9 / 3,8 | 4,5 / 4,4 / 4,2 / 4,2 |
| K19 inhibidor con más vivos (%) | 67,7 ± 10 | 74,5 / 74,6 / 75,7 / 74,8 | 77,0 / 76,7 / 76,4 / 76,4 |
| K19 inhibidor con menos vivos (%) | ≤ 10 | 4,5 / 4,7 / 4,9 / 5,2 | 6,4 / 6,7 / 7,0 / 7,4 |
| K19 torre con más vivos (%) | 44,9 ± 10 | 50,9 / 51,2 / 52,1 / 52,1 | 46,1 / 46,3 / 47,4 / 47,3 |
| K20 margen 3+ (%) | 81,2 ± 10 | 82,6 / 82,6 / 81,9 / 82,2 | 78,9 / 78,9 / 78,4 / 78,8 |
| K21 cierre tras ace (%) | 61,8 ± 12 (≤ 73,8) | 74,3 `!` / 73,4 / 73,5 / 72,9 | 72,8 / 71,4 / 72,7 / 73,4 |
| K21 3+ muertos al final (%) | 79,1 ± 10 (≥ 69,1) | 67,2 `!` / 67,6 `!` / 67,8 `!` / 70,2 | 72,3 / 72,4 / 73,6 / 77,0 |
| K40 del primer inhibidor al final, P50 (s, pool real, 1.000) | ≤ 120 | 110 | 95 |

El resto de las bandas de `pnpm calibrate:match` (K4, K6, K19 barón, K20 márgenes 1 y 2) se mueve menos de 2 pp y sigue en banda; K2 P5 sube de 23 a 24 min en control y packaged.

**Tres bloques de semillas** (4.000 partidas cada uno, control / packaged / real-champions / real; el bloque 0 es el de los tests):

| Medida | Bloque | Antes | Después |
| --- | --- | --- | --- |
| K21 3+ muertos | 0 | 67,2 / 67,6 / 67,8 / 70,2 | 72,3 / 72,4 / 73,6 / 77,0 |
| | 4.000 | 66,0 / 65,8 / 66,5 / 69,9 | 72,7 / 72,6 / 73,6 / 77,5 |
| | 8.000 | 65,9 / 66,5 / 67,8 / 69,2 | 73,0 / 73,6 / 74,0 / 76,0 |
| K21 cierre tras ace | 0 | 74,3 / 73,4 / 73,5 / 72,9 | 72,8 / 71,4 / 72,7 / 73,4 |
| | 4.000 | 74,5 / 74,4 / 75,4 / 73,6 | 73,6 / 73,2 / 74,3 / 73,3 |
| | 8.000 | 74,1 / 74,1 / 77,1 / 72,6 | 72,9 / 72,2 / 75,8 / 73,1 |
| K16 P10 | 0 | 2.273 / 2.174 / 2.397 / 2.337 | 2.189 / 2.227 / 2.260 / 2.647 |
| | 4.000 | 2.043 / 2.048 / 2.551 / 2.684 | 2.028 / 2.123 / 2.493 / 2.417 |
| | 8.000 | 2.609 / 2.199 / 2.136 / 2.309 | 2.188 / 1.959 / 2.146 / 2.066 |

Fuera de banda después, en los bloques 4.000 y 8.000 (el 0 pasa entero): K21 «cierre tras ace» en real-champions (74,3 y 75,8 frente a 73,8; la base daba 75,4 y 77,1), K16 P90 en real-champions y real del bloque 4.000 (20.472 y 20.816) y en el real del 8.000 (20.246); la base ya daba 20.298 en el real del bloque 4.000 y K16 P10 en packaged del bloque 8.000 (1.959). Son las dos bandas de K16 y el ace de real-champions, que ya estaban al borde con la base. Las bandas K18 y K19 se miden ahora con las 4.000 partidas (como K2 P95, K5, K16, K21 y K35): con 1.000 salían unas 25 pentakills y unas pocas tomas de inhibidor, y un solo hecho cambiaba el veredicto.

### Anciano tras el alma (#905, 08-12-2026)

Plan 35, issue 2. El anciano sale **6 min después del segundo del dragón del alma** y reaparece 6 min después de tomarlo; sin alma no hay anciano.

| Tema | Qué quedó |
| --- | --- |
| Temporizador | `markObjective` fija el del anciano al marcar el cuarto dragón de un lado: segundo de la toma + `elder.respawn` (360). Antes del alma no se lee. |
| Reglas | `elder.first` (2100) sale de `rules.json` y del contrato: el anciano solo tiene `respawn`. Cambia `content_version`. |
| Carreras guardadas | Migración v9 (`withElderAfterSoul`): quita `elder.first` de la copia de las reglas y deja su `respawn`. Carrera congelada `schema-v8.sql`. |
| Fosos | `pitTimers` no cambia: con alma, el foso del dragón dice «Anciano» y su segundo exacto. |
| Versión | `SIM_VERSION` **34**; goldens regenerados. |

**Antes y después (4.000 partidas por pool, semillas 0 a 3.999; `!` es fuera de banda; control / packaged / real-champions / real):**

| Medida | Límite | Antes | Después |
| --- | --- | --- | --- |
| K35 partidas con alma (%) | 47,8 ± 8 | 55,1 / 54,9 / 53,6 / 52,2 | igual |
| K35 partidas con anciano (%) | 9,1 ± 8 (≤ 17,1) | 20,0 / 19,5 / 18,0 / 16,1 | 27,8 / 27,7 / 25,9 / 23,6 `!` (fallo esperado) |
| K16 ventaja del ganador, P90 | ≤ 20.000 | 19.413 / 19.728 / 19.503 / 19.458 | 19.575 / 19.755 / 19.575 / 19.603 |
| K21 cierre tras ace (%) | ≤ 73,8 | 72,8 / 71,4 / 72,7 / 73,4 | 71,6 / 70,8 / 72,0 / 73,6 |

El resto de las bandas de `pnpm calibrate:match` se mueve menos de 0,5 pp (K16, menos de 400 de oro) y sigue en banda. K35 solo se comprueba en el pool real.

**Por qué sube el anciano** (pool real, 2.000 partidas, frente a las 1.721 timelines pro):

| Medida | Sim | Pro |
| --- | --- | --- |
| Minuto del alma (P10 / P50 / P90) | 20:55 / 25:58 / 30:59 | 23:12 / 28:37 / 36:09 |
| Del alma al final, s (P10 / P50 / P90) | 66 / 339 / 902 | 85 / 254 / 547 |
| Partidas con alma que duran 6 min más | 47 % | 33 % |
| Anciano tomado si llega a salir | 92 % | 57 % |

Con la hora fija de 35:00, el anciano de un alma temprana tardaba más de 6 min y eso tapaba que el sim toma los dragones antes que el pro (K35, primer dragón P50, ya es fallo esperado). Con la regla del parche, el alma llega 2,5 min antes que en el pro y la partida sigue más tiempo tras ella.

**Decisión del usuario (08-12):** se mantiene la regla del parche. K35 anciano (pool real) pasa a `test.fails`, sin tocar su límite, hasta [#1197](https://github.com/nbfrodri/riftlegends/issues/1197) (los dragones no siempre se disputan al salir, la causa) y la cadena de dragones (#910 a #912). K6 participación del top P10 (pool real) estaba en el escalón de 1/11 de su límite: con 1.000 partidas daba 9,09 frente a 9 y con 4.000 da 7,7, así que se mide con las 4.000, como K2 P95, K5, K16, K18, K19, K21 y K35.

### Dragón sin pelea (#1197, 09-12-2026)

Plan 35, [dragón sin pelea](35-objetivos-del-parche.md#dragón-sin-pelea-1197-1347). Cada minuto que un dragón está vivo, su disputa empieza con la probabilidad de las timelines pro (`timelines.json`, K35 `dragonWait`): **29,01 %** el primero y **71,33 %** los siguientes (desde #1347, [29,87 % y 71,33 %](#dragones-por-segundos-y-con-tipo-1347-910)), en proporción a los segundos vivo de ese minuto y con el aumento por definitivas listas del barón (#339). Si no empieza, el dragón sigue en su foso. `SIM_VERSION` **43** (sobre #1228); goldens y fixtures neutros regenerados. Las reglas no cambian, así que no hay migración.

**Antes y después, medido sobre la base anterior** (`SIM_VERSION` 36, antes de los pasos de la cadena fusionados después; 4.000 partidas por pool, semillas 0 a 3.999; `!` es fuera de banda; control / packaged / real-champions / real). La medida sobre #1228 va debajo de la tabla:

| Medida | Límite | Antes | Después |
| --- | --- | --- | --- |
| K35 primer dragón P50 (s) | pro 437 ± 60 | 329 / 330 / 329 / 329 | 422 / 422 / 418 / 418 |
| K35 primer dragón P90 (s) | pro 659 ± 120 | 353 / 353 / 353 / 353 | 688 / 687 / 651 / 654 |
| K35 partidas con alma (%) | 47,8 ± 8 | 55,0 / 54,8 / 53,6 / 52,1 | 36,8 / 36,4 / 35,7 / 35,7 `!` (fallo esperado) |
| K35 partidas con anciano (%) | 9,1 ± 8 | 27,9 / 27,5 / 25,8 / 23,6 `!` | 13,9 / 14,3 / 13,3 / 12,7 |
| K2 mediana / P95 (min) | 28 a 34 / ≤ 45 | 31 / 31 / 30 / 30 y 44 / 44 / 43 / 42 | 31 / 31 / 31 / 30 y 44 / 44 / 44 / 43 |
| K16 ventaja del ganador, P90 | ≤ 20.000 | 19.625 / 19.728 / 19.563 / 19.617 | 19.647 / 19.699 / 19.749 / 19.961 |
| K16 ventaja del ganador, P10 | ≥ 2.000 | 2.156 / 2.255 / 2.387 / 2.635 | 2.521 / 2.696 / 2.851 / 2.844 |
| K20 margen 1 / 2 / 3+ (%, real) | pro ± 10 | 30,0 / 61,0 / 78,8 | 31,9 / 62,9 / 79,8 |
| K21 cierre tras ace (%) | ≤ 73,8 | 71,9 / 71,0 / 72,1 / 73,2 | 70,5 / 70,4 / 70,7 / 70,6 |
| K21 3+ muertos al final (%) | ≥ 69,1 | 72,5 / 72,5 / 73,3 / 76,6 | 72,2 / 72,4 / 74,3 / 76,1 |

El resto de las bandas de `pnpm calibrate:match` (K4, K6, K11, K19) se mueve menos de 2 pp y sigue en banda. K35 primer dragón P50 y P90 y K35 anciano dejan de ser `test.fails`; K35 primer barón sigue igual.

**Sobre #1228 (`SIM_VERSION` 43, tres bloques frente a `main`, [run](https://github.com/nbfrodri/riftlegends/actions/runs/48540809788)):** mismo veredicto. K35 anciano entra en banda en los cuatro pools y los tres bloques (de 24,7–28,2 % a 13,4–15,2 %) y K35 alma sale (de 53,6–56,5 % a 35,6–38,9 %; fallo esperado hasta #911). El P90 de K16 vuelve a la banda en los pools que estaban fuera, salvo el real (#1192). En el informe de 300 pares, K9 tempo contra escalado (fila sin banda) baja a −0,17 pp en el bloque 0: una partida neta. El resto, igual. K8 no está en el informe: con #1197 sola, la nota del pool real se separa 5,08 puntos (límite 5) y K8 falla; por eso #1197 se fusiona junto con #410, que la deja en 4,1 ([víctimas de la línea inferior](#víctimas-de-la-línea-inferior-por-rol-410-09-12-2026)). Desde #1373, K8 y el resto de bandas de los tests de pool salen en el informe ([scripts/README.md](../../scripts/README.md#calibración-de-la-simulación)).

**Anciano tomado al salir** (objetivo del issue: bajar del 92 % hacia el 57 % pro): no se mide en este paso. La disputa sin pelea solo cambia el dragón; el anciano conserva la tirada «sin pelea» del barón. Queda para la cadena de dragones (#910 a #912). El reparto lineal de los minutos parciales y las tomas tras pelea contadas dos veces se corrigen en [#1347](#dragones-por-segundos-y-con-tipo-1347-910).

**Por qué cae el alma** (pool real, 4.000 partidas, frente a las 1.721 timelines pro; medido sobre la base anterior):

| Medida | Antes | Después | Pro |
| --- | --- | --- | --- |
| Dragones por partida hasta el alma (4 / 5 / 6) | 38 / 40 / 18 % | 45 / 29 / 9 % | 42 / 32 / 12 % |
| Minuto del alma (P10 / P50 / P90) | 20:55 / 25:58 / 30:59 | 22:41 / 28:29 / 36:16 | 23:12 / 28:37 / 36:09 |
| Dragones del ganador de la partida | 55 % | 58 % | 68 % |
| Dragón para el mismo equipo que el anterior | 53 % | 52 % | 60 % |

El sim ya toma tantos dragones como el pro y al mismo ritmo, pero los reparte más entre los dos equipos, así que menos partidas llegan al alma. Antes lo tapaba tomándolos antes. **Decisión del usuario (09-12):** K35 alma (los cuatro pools) pasa a `test.fails`, sin tocar su límite, hasta el efecto de cada dragón y del alma ([#911](https://github.com/nbfrodri/riftlegends/issues/911)).

**Tres bloques de semillas** (4.000 partidas cada uno; control / packaged / real-champions / real; el bloque 0 es el de los tests):

| Medida | Bloque | Antes | Después |
| --- | --- | --- | --- |
| K35 primer dragón P50 (s) | 0 | 329 en los cuatro | 422 / 422 / 418 / 418 |
| | 4.000 | 330 en los cuatro | 426 / 426 / 419 / 420 |
| | 8.000 | 329 en los cuatro | 418 / 418 / 414 / 414 |
| K35 anciano (%) | 0 | 27,9 / 27,5 / 25,8 / 23,6 | 13,9 / 14,3 / 13,3 / 12,7 |
| | 4.000 | 26,9 / 26,4 / 24,9 / 23,5 | 14,0 / 14,1 / 13,3 / 12,5 |
| | 8.000 | 26,7 / 26,4 / 24,3 / 23,8 | 15,1 / 14,6 / 14,1 / 13,0 |
| K35 alma (%) | 0 | 55,0 / 54,8 / 53,6 / 52,1 | 36,8 / 36,4 / 35,7 / 35,7 |
| | 4.000 | 55,8 / 55,9 / 53,6 / 52,2 | 36,0 / 36,6 / 35,4 / 34,3 |
| | 8.000 | 56,1 / 55,4 / 54,1 / 53,5 | 37,8 / 37,5 / 36,1 / 35,8 |
| K16 P90 | 4.000 | 20.044 / 20.096 / 20.477 / 20.915 | 19.616 / 19.596 / 20.032 / 20.495 |
| | 8.000 | 19.797 / 19.743 / 20.273 / 20.349 | 19.941 / 19.933 / 19.844 / 20.299 |
| K16 P10 | 4.000 | 2.353 / 2.426 / 2.645 / 2.434 | 1.926 / 2.138 / 2.337 / 2.281 |
| K21 cierre tras ace | 8.000 | 71,7 / 70,8 / 74,4 / 72,4 | 70,1 / 71,0 / 71,4 / 70,5 |

El test de calibración completo pasa entero en el bloque 0. En los bloques 4.000 y 8.000, frente a `main` en los mismos bloques:

- **Entran en banda:** K16 P90 en control y packaged (4.000) y en real-champions (8.000), y K21 «cierre tras ace» en real-champions (8.000).
- **Salen, en el borde:** K16 P10 en control (4.000; 1.926 frente a 2.000), K6 cuota de bajas de la jungla P10 en real-champions (8.000; 7,69 frente a 7,5) y K5 en el real (8.000; azul gana el 49,5 %, suelo 50).
- **Igual que en `main`:** K18 (4.000) y K6 cuota del mid P90 en control (4.000), K16 P90 en real-champions (4.000) y en real (los dos bloques) y K6 jungla P10 en real (8.000). K25 «al menos un shutdown en el 90 % de las partidas» llega a su banda en el real del bloque 4.000, pero sigue siendo fallo esperado en el 0.

### Dragones por segundos y con tipo (#1347, #910)

E22, 21-12-2026, `SIM_VERSION` **70**. Reglas y diseño en el [plan 35](35-objetivos-del-parche.md#dragón-sin-pelea-1197-1347).

| Cambio | Antes | Ahora |
| --- | --- | --- |
| Los 60 s tras una pelea ganada (ventana de K20) | Contaban en la probabilidad pro, y la ventana de conversión sumaba sus tomas otra vez | Fuera de la probabilidad, tomas y tiempo |
| Probabilidad por minuto | 29,01 % el primero, 71,33 % los siguientes | **29,87 %** y **71,33 %** |
| Minuto incompleto (dragón y larvas) | En proporción a los segundos | `1 − (1 − p)^(s/60)`, con enteros exactos |
| Probabilidades de las jugadas | Constantes en código | `rules.plays`: dragón, larvas, ganks, bajas en línea, roams, torre en los dives y asedios. Mismos valores salvo el primer dragón |
| Tipo de dragón | No existía | Orden por partida y tipo de alma, **sin efecto** hasta [#911](https://github.com/nbfrodri/riftlegends/issues/911) |

Las carreras guardadas reciben `rules.plays` con el esquema v19. El orden de los dragones y el paso a `rules` no cambian ningún otro hecho: 1.200 partidas dan los mismos hechos antes y después de cada uno de esos dos pasos. Lo que mueve los goldens es la probabilidad del dragón y el minuto incompleto.

**Por qué salen las tomas y el tiempo:** en esa ventana no se distingue una toma sin pelea de una conversión, y quitar solo las tomas daría una probabilidad demasiado baja.

- **Tomas del perdedor en la ventana:** también salen, porque su tiempo ya está fuera (184 primeros dragones y 397 siguientes).
- **Ventanas que se solapan,** del mismo equipo o de los dos: cada segundo y cada toma se quitan una vez.
- **Bordes:** solo cuenta la parte de la ventana con el dragón vivo. Lo anterior a su salida no cuenta y el final de la partida la corta.

**Calibración** (pool real, 4.000 partidas por bloque; E21 y E22):

| Medida | Límite | Bloque 0 | Bloque 4.000 | Bloque 8.000 |
| --- | --- | --- | --- | --- |
| K35 partidas con alma (%) | 47,8 ± 8 | 43,7 y 45,4 | 43,3 y 44,4 | 43,6 y 45,4 |
| K35 partidas con anciano (%) | 9,1 ± 8 | 14,9 y 15,4 | 14,2 y 14,9 | 15,2 y 16,2 |
| K35 primer dragón P50 (min) | 7,3 ± 1 | 6,9 y 6,8 | 6,9 y 6,8 | 6,8 y 6,8 |
| K35 primer dragón P90 (min) | 11,0 ± 2 | 10,6 y 10,3 | 10,9 y 10,8 | 10,8 y 10,8 |
| K11 dragones, mediana | 3 a 6 | 5 y 5 | 5 y 5 | 5 y 5 |

Ninguna banda con test sale. En el informe, K9 tempo contra escalado, que no tiene test, baja en el bloque 0 de 0,00 a −0,17 pp (mínimo 0): una partida neta de 600. Entran cuatro medidas que estaban en su borde: K6 participación del top y K42 CS del jungla (bloque 4.000, real y campeones reales) y K6 bajas del jungla y del jungla asesino (bloque 8.000, control y campeones reales). `core-slow` pasa sin cambiar el tope de fallos esperados (22).

### Efectos de los dragones y Venganza (#911, #912)

E23, 22-12-2026, `SIM_VERSION` **71**. Reglas, tabla de puntos y medidas de la aceleración en el [plan 35](35-objetivos-del-parche.md#tipos-de-dragón).

| Cambio | Antes | Ahora |
| --- | --- | --- |
| Puntos de un dragón | 20.000 en cada una de las cinco disputas | Los mismos 100.000, repartidos según su tipo (`rules.drakes`) |
| Puntos del alma | 60.000 en cada disputa | Los mismos 300.000, según su tipo |
| Dragón hextech | Como los demás | 5 de aceleración a las definitivas de su lado (el 91 % de su valor) y 8.870 puntos en asedio |
| Definitiva en recarga al caer un hextech | Sin cambios | Se acorta lo que falta, en proporción a la aceleración con la que se usó. Un objeto comprado después no cuenta |
| Venganza del dragón | No existía | −20.000 por cada dragón que ya tiene el lado, solo al disputar el dragón elemental, también cuando va a por él quien ganó una pelea |
| Intento de conversión retrasado por un hecho ya contado | Se resolvía en su segundo antiguo, así que sus efectos contaban antes de tiempo | Espera a su nuevo segundo, por orden con las demás disputas |

Las carreras guardadas reciben `rules.drakes` con el esquema v20. Sin tiradas nuevas.

**Calibración** (pool real, 4.000 partidas por bloque; E22 y E23):

| Medida | Límite | Bloque 0 | Bloque 4.000 | Bloque 8.000 |
| --- | --- | --- | --- | --- |
| K35 partidas con alma (%) | 47,8 ± 8 | 45,4 y 45,5 | 44,4 y 44,2 | 45,4 y 45,5 |
| K35 partidas con anciano (%) | 9,1 ± 8 | 15,4 y 15,7 | 14,9 y 14,3 | 16,2 y 15,9 |
| K36 tipo de alma más lejos de la media (pp, unas 300 almas por tipo) | 6 | 3,1 | 4,2 | 3,6 |

**K36 en los tests:** 10.000 partidas de equipos iguales del pool de control, más de 600 almas por tipo. En 12.000 partidas de ese pool, la media de los seis tipos es el 65,8 % de victorias: infernal 66,8, montaña 65,7, océano 63,8, nube 63,6, hextech 67,4 y químtech 67,3.

En el informe cambian de lado cuatro medidas que ya estaban en su borde:

- **Salen:** K42 CS del jungla (bloque 4.000, control: 6,69 con el mínimo en 6,69) y K73 muertes en ganks de un laner móvil (bloque 8.000, real: 0,93 con el máximo en 0,93). En E22 ya fallaban en los otros dos bloques.
- **Entran:** K19 barón con más vivos (bloque 4.000, control) y K73 muertes del support melee (bloque 0, real).

**Fallos esperados:** el tope sigue en 22. Vuelve a pasar K73 de los supports y K31 pasa a fallo esperado hasta #1916. K19 del barón en control sigue hasta #1869: 51,76 % en las 4.000 partidas del test (mínimo 51,78) y 51,59 % en 12.000.

**Rendimiento:** simular una partida del pool real cuesta entre un 0,6 y un 1,5 % más de CPU que en E22 (máximo 2 %).

**K31 no llega a su mínimo.** En los 600 pares del test, el mid con Presión de línea 80 da a su equipo +0,33 pp de victorias (mínimo 1). No lo causa E23: con 12.000 pares, E22 da +0,81 pp y E23 +0,71 (error típico de 0,11). E22 pasaba por el bloque del test (+1,2), y solo la mitad de sus 20 bloques llega al mínimo. Más muestra no lo arregla: o la Presión de línea pesa poco o el mínimo es alto. Quedó como fallo esperado (usuario, 22-12) hasta E27: desde que el oro pesa según la disputa (#1926), cumple.

*Desde E26 (#1927), las victorias se leen en 4.000 pares*, el mínimo y el máximo. Con 600, el test pasaba por suerte y no distinguía 0,7 de 1. El oro sigue en los 600 primeros, y la primera disputa se lee en los 4.000 desde [#1916](#muertes-y-farmeo-como-en-el-pro-1869-1577-1898-1916). Los límites no cambian.

| Pares (E26) | 600 | 4.000 | 12.000 |
| --- | ---: | ---: | ---: |
| Victorias de más (pp, mínimo 1) | +1,83 | +0,48 | +0,77 |

### Oro de los objetivos, barón y reloj de las fases (#893, #1254, #1905)

E24, 22-12-2026, `SIM_VERSION` **72**.

| Cambio | Antes | Ahora |
| --- | --- | --- |
| Reloj de las fases | La media empezaba a las 13:00 y la tardía a las 25:00: el minuto 1 se juega desde 0:00 | Un solo reloj (`phase.ts`): 14:00 y 26:00 |
| Oro del dragón, cada larva y el heraldo | 400, 150 y 500, a partes iguales | 75, 30 y 100, solo para quien lo mata |
| Oro del barón y del anciano | 1.100 y 400, a partes iguales | 100 para quien lo mata y 150 para cada uno (850) |
| Primera torre de la partida | Sin extra | 300 más, a partes iguales |
| Quién lo mata | No se decía | El jungla (el smite); si no está libre, ADC, mid, top o support. Con los cinco en otra pelea, uno que siga en pie. Un muerto nunca: con los cinco muertos, esa parte no se paga |
| Barón sin pelea | 25 % por minuto desde el 20:00 | La tasa pro por tramo (20:00, 25:00 y 30:00), el primero aparte del resto. Mientras el ganador de la última pelea tiene más vivos (60 s como mucho), cero: ahí cuenta la cuota de abajo |
| Barón tras ganar una pelea | Siempre que estaba libre | La cuota pro de lo que toma el ganador, por tramo y vivos de ventaja en ese momento, el primero aparte del resto; con la base rival abierta, otra: con dos o más vivos de ventaja, bastante más baja |
| Empuje con el barón | +40 pp de tomar la estructura | +90 pp |

**Por qué el primer barón caía pronto.** Quien ganaba una pelea iba siempre al barón, desde el 20:00. En el pro, con un vivo de ventaja antes del 25:00, el barón es el 33 % de lo que toma. Todas las cuotas salen de `timelines.json` (K35 `baron`), sin ajustar ninguna.

**Por qué sobraban segundos barones.** Con lo anterior, el 47 % de las partidas tenía dos o más (pro 36,1). Dos causas:

- **El barón apenas ayudaba a cerrar.** Fuera de los 60 s tras ganar una pelea, los pros tiran 0,87 torres por minuto con el barón y 0,14 sin él; la simulación, 0,55 y 0,17. Con +90 pp tira 0,83.
- **Doble cuenta.** La tasa pro sin pelea deja fuera lo que toma quien acaba de ganar una, pero la simulación la aplicaba también ahí.

**La misma regla en los dos lados.** Las timelines y la simulación miden igual: la última pelea ganada, los vivos de ventaja al tomar algo (no las bajas de la pelea) y 60 s como mucho. Cada toma cuenta para una sola pelea. En el pro, 243 de los 1.686 barones de ganadores caen con el rival ya igualado o por delante: cuentan como barón sin pelea, porque la ventana de la simulación se cierra ahí. La elección no mira el tope de 60 s: con muertes largas, el ganador aún puede ir al barón pasado el minuto (6 de 1.325 en 1.000 partidas).

**Si no elige el barón y no hay nada más que tomar, no toma nada.** Se probó que fuera al barón y las partidas con dos o más subían al 45,8 % (pro 36,1 ± 5; sin ese cambio, 36,8). Los pros tampoco toman nada tras el 30 % de las peleas ganadas por dos con el primer barón libre. **Límite:** con más vivos y el barón libre, el ganador lo toma a 0,37 por minuto (pro 0,46; con el cambio probado, 0,54). El primero, entre el 20:00 y el 25:00, va cerca del pro (probabilidad por minuto 0,25 frente a 0,28); desde el 25:00 se queda corta, y desde el 30:00 es poco más de la mitad de la pro (0,30 frente a 0,53 el primero; 0,25 frente a 0,43 los siguientes).

El oro ya pagaba la primera sangre. Las carreras guardadas reciben las reglas nuevas con el esquema v21. El barón tras una pelea tira en un flujo propio (60).

**Calibración** (pool real, 4.000 partidas por bloque; antes es E23):

| Medida | Límite | Antes | Bloques 0, 4.000 y 8.000 |
| --- | --- | --- | --- |
| K35 primer barón P50 (min) | 24,9 ± 1 | 21,4 en los tres | 25,0, 25,0 y 24,9 |
| K35 primer barón P90 (min) | 30,2 ± 2 | 24,6, 24,6 y 24,7 | 30,1, 30,2 y 30,1 |
| K35 barones por partida (nueva) | 1,40 ± 0,15 | sin medir | 1,35, 1,34 y 1,37 |
| K35 partidas con dos o más barones (%, nueva) | 36,1 ± 5 | sin medir | 38,1, 37,3 y 38,9 |
| K35 partidas con alma (%) | 47,8 ± 8 | 45,5, 44,2 y 45,5 | 42,8, 42,5 y 43,8 |
| K19 barón con más vivos, control (%) | 61,8 ± 10 | 51,8, 51,8 y 51,2 | 54,8, 55,8 y 55,7 |
| K16 oro total a los 30–34 min | mínimo 111.023 | 114,6k, 114,7k y 114,9k | 112,2k, 112,2k y 112,5k |
| K16 ventaja del ganador, P90 | dentro | 16,9k, 17,3k y 17,1k | 16,5k, 16,2k y 16,3k |
| K8 distancia entre notas por rol | 5 | 4,73, 4,88 y 4,96 | 4,81, 4,86 y 4,84 |

En los cuatro pools y los tres bloques, las celdas fuera de su banda bajan de 119 a 104. El K9 de tempo contra escalado vuelve a cumplir en el bloque 0.

**Lo que empeora:** pool de control, P90 de la cuota de bajas del jungla en el bloque 8.000 (7,1 → 7,6; máximo 7,5; ya fallaba en los otros dos), y la parte de los pentakills que hace el ADC (50,8 → 49,8 % de unos 260; mínimo 50, error típico de 3).

**Robos de barón:** bajan de 37 a 14 en 2.000 partidas del pool real. Solo se roba un barón que se disputa sin pelea, y ahora es el 47 % de los que caen (pro 38 %). No hay dato pro de robos; los de dragón y heraldo no cambian (135 y 136). El barón que llega tras una pelea también se puede robar desde [#1924](#robar-el-barón-tras-una-pelea-1924) (decisión del usuario del 22-12).

**Fallos esperados:** el tope baja de 22 a 16 y, con los datos reales del 22-12 (#1871), queda en 18: en el pool real se salen por poco el máximo de K4 (30,3 %, #1672), la distancia entre notas de K8 (5,14, #1869) y K27 de rachas de 5 o más (74,5 %, #540, que ya contaba por otros pools). Lo decidió el usuario el 22-12. El P90 de la cuota de bajas del mid en control cumple en el test (6,3 pp; máximo 6,5). El P90 de la cuota de bajas del jungla con campeones reales se mide en 4.000 partidas: en 1.000 daba 7,86 pp y en los tres bloques, 7,1, 7,1 y 7,6, igual que en E23 (máximo 7,5). Decisión del usuario del 22-12.

### Primera sangre, bajas en solitario, shutdowns, aces y rachas (#540, #1672)

Paso E25 de la cadena, `SIM_VERSION` 73, esquema v22. La referencia son las 1.721 timelines de Riot de 2026.

| Causa | Qué cambia |
| --- | --- |
| Los duelos de top y mid mataban más que los pros, y por eso había tantas primeras sangres sin asistente | Las bajas de cada línea salen de `pro-plays.json` (`laneKills`). Las carreras guardadas las reciben con el esquema v22 |
| Un ace solo contaba a los caídos en la misma pelea | Cuenta a los cinco que siguen muertos en el segundo de la baja, aunque cayeran en varias jugadas del mismo minuto. Se escapan 3 de cada 1.000: un ace que acaba en el minuto siguiente y tiene ahí una muerte de otra jugada |
| La siguiente baja no dependía de las que ya llevaba cada uno | El peso pro de cada número de bajas (`kills.weights` de `timelines.json`). Se ajusta a la vez que el rol, así que la cuota de bajas por rol se mantiene cerca de la pro. Lo que sale en la partida es más, abajo |
| K24 y K25 medían cosas distintas en el pro y en la simulación | Misma regla en los dos lados (decisión del usuario del 22-12). K24 cuenta toda baja sin asistencias de un top o un mid (pro 1,08). K25, matar a quien lleva 3 bajas o más sin morir (pro 1,75 por partida, 78,4 % de las partidas). Los límites de K25 guardan la proporción que tenían |
| La puntuación de visión de un pro medio salía entre un 1,5 y un 3 % por encima de la pro | La media pro corresponde ahora al atributo medio de los jugadores reales (71) y no a 66 |

**Quién remata la siguiente.** En E25 el peso era el del pro tal cual y en la partida salía de más. Reajustado en [#1927](#sorteos-independientes-y-quién-remata-la-siguiente-1927).

**La visión y K8.** Con menos duelos ganados a solas, los supports participan en más bajas de su equipo, como en el pro, y su nota del pool real pasaba de su límite (64,3; máximo 64). La nota ya estaba alta porque su visión sobraba. Corregida la visión, K8 cumple en los cuatro pools. Refijar la referencia de participación (6.270 → 7.234) arreglaba el pool real, pero sacaba la distancia entre roles en el empaquetado (5,9) y en campeones reales (5,5; máximo 5), así que se descartó.

**Calibración** ([run](https://github.com/nbfrodri/riftlegends/actions/runs/51095780510), 4.000 partidas por bloque, datos del 22-12; antes es E24, bloque 0):

| Medida | Límite | Antes, control y real | Control, bloques 0, 4.000 y 8.000 | Real, bloques 0, 4.000 y 8.000 |
| --- | --- | --- | --- | --- |
| K23 primera sangre con asistente (%) | 80 a 95 | **69,4** y **73,5** | 84,7, 85,5 y 84,3 | 86,8, 87,3 y 87,3 |
| K24 bajas en solitario de top y mid | 0,9 a 1,5 | otra regla | 1,28, 1,26 y 1,26 | 1,22, 1,24 y 1,24 |
| K25 shutdowns por partida | 1,33 a 2,09 | 2,05 y **2,27** | 2,02, 2,02 y 2,01 | **2,20, 2,23 y 2,23** |
| K25 partidas con shutdown (%) | mínimo 72,7 | 85,1 y 88,7 | 84,9, 86,8 y 86,0 | 87,9, 88,3 y 88,1 |
| K26 aces por partida | 0,7 a 1,2 | **0,27** y **0,33** | **0,67, 0,67 y 0,65** | 0,78, 0,77 y 0,78 |
| K26 partidas con ace (%) | 55 a 80 | **24,5** y **29,0** | **51,2, 51,0 y 50,3** | 57,1, 57,0 y 56,9 |
| K27 racha de 5 o más (%) | 75 a 90 | **64,0** y 75,4 | **71,3, 71,8 y 71,4** | 77,8, 77,5 y 77,0 |
| K27 racha de 7 o más (%) | 33 a 50 | **21,7** y **31,4** | **27,2, 29,9 y 27,5** | 37,1, 35,1 y 35,1 |
| K8 distancia entre notas por rol | 5 | 1,2 y 4,8 | 2,3, 2,7 y 2,0 | 4,3, 3,8 y 4,2 |

Las celdas fuera de su límite bajan de 103 a 51 en los tres bloques; 21 de ellas, por la regla nueva de K25.

En negrita, lo que sigue fuera. Los pools empaquetado y de campeones reales quedan como el de control, un poco más cerca del pro.

**Lo que falta va en [#1926](https://github.com/nbfrodri/riftlegends/issues/1926).** En el pool real, el equipo que acaba ganando corta 1,1 rachas del rival por partida (pro 0,7); el que pierde corta las mismas que en el pro (1,1 y 1,0). Es decir, el que pierde llega a tener más jugadores con racha que en el pro, porque la ventaja de oro del rival pesa menos. El tope de fallos esperados baja de 16 a 12.

**Remontadas como en el pro (K4).** En 791 de las 1.721 partidas (46 %) un equipo iba 3.000 de oro o más por debajo a los 20:00, y remontó en 80: 10,1 % (error típico 1,1; `pace.comebacks` de `timelines.json`). Por decisión del usuario (22-12), K4 se mide con el oro total en los dos lados y su banda pasa de 15–30 % a **7–15 %**. Antes solo sumaba el oro de los eventos, una décima parte del total.

La simulación remonta casi tres veces lo que los pros en todos los pools, así que K4 es fallo esperado hasta #1926. 4.000 partidas por bloque; llegan a esa ventaja del 22 al 28 %:

| Pool | Remontadas, bloques 0, 4.000 y 8.000 (%) |
| --- | --- |
| Control | 28,8, 30,8 y 31,6 |
| Empaquetado | 27,6, 29,1 y 30,9 |
| Campeones reales | 27,7, 29,3 y 28,9 |
| Real | 28,1, 26,6 y 26,2 |
| Partida suelta con contenido ficticio (7.000) | 27,4 (459 de 1.674) |

En el pro, cuanto mayor es la ventaja, menos se remonta:

| Ventaja a los 20:00 | Partidas | Remontadas |
| --- | ---: | ---: |
| 3.000 a 4.000 | 236 | 18,2 % |
| 4.000 a 5.000 | 182 | 14,3 % |
| 5.000 a 8.000 | 282 | 3,9 % |
| 8.000 o más | 91 | 0,0 % |

**Primer inhibidor con barón (K19).** Con el buff del barón, el 45 % de los primeros inhibidores cae con los dos equipos completos (46,1, 44,6 y 45,8 % por bloque; E24 daba 43,5 %; pro 34,0 %). El test jugaba 600 partidas y lo dejaba pasar. Ahora usa las 4.000 del pool real y es fallo esperado hasta [#1951](https://github.com/nbfrodri/riftlegends/issues/1951) (decisión del usuario del 22-12).

**Muestras.** K8, K27 y K72 se leen en las 4.000 partidas que cada pool ya jugaba, sin cambiar sus límites. Con las 1.000 de antes fallan K8 del pool empaquetado (5,16; máximo 5) y K72 del real (64,9; máximo 64,5); con las 4.000 cumplen (4,97 y 63,5). Aprobado por el usuario (22-12).

**F13.** El riesgo encoge la ventaja de la partida, la lleve quien la lleve. Por eso se nota en el favorito: con estilo arriesgado pierde más ventajas (28,8 frente a 16,0 %), que son las remontadas del otro equipo. Las remontadas del propio favorito apenas cambian (40,0 frente a 37,5 %; error típico 2,0) y harían falta unas 90.000 semillas para verlo. El test compara las ventajas perdidas con sus 1.800 semillas de siempre; con 1.230 ya acierta el 99,9 % de las veces. Las cifras son de semillas que el test no juega.

### Aces y rachas contra las 1.721 timelines (#1927)

K26 y K27 seguían midiéndose contra la muestra de 317 partidas de #508. Por decisión del usuario (22-12) usan las mismas 1.721 timelines que K24 y K25, con la regla de la simulación (`kills.aces` y `kills.streaks` de `timelines.json`). Los límites guardan la proporción que tenían, así que **los mínimos bajan**.

| Medida | Pro antes | Límites antes | Pro ahora | Límites ahora |
| --- | ---: | --- | ---: | --- |
| K26 aces por partida | 0,94 | 0,70 a 1,20 | 0,91 | 0,68 a 1,17 |
| K26 partidas con ace (%) | 68 | 55 a 80 | 65,4 | 52,9 a 77,0 |
| K27 racha de 5 o más (%) | 84 | 75 a 90 | 80,2 | 71,6 a 86,0 |
| K27 racha de 7 o más (%) | 43 | 33 a 50 | 39,1 | 30,0 a 45,5 |

**Qué cambia por sí solo.** Con el código de E25, sin tocar la simulación, pasan de fallar a cumplir las rachas de los pools empaquetado y de campeones reales y los aces por partida del segundo. En negrita, lo que falla con los límites nuevos. Aquí K26 se lee todavía en 1.000 partidas; K27, en 4.000:

| Medida (muestra del test) | Control | Empaquetado | Campeones reales | Real |
| --- | ---: | ---: | ---: | ---: |
| K26 aces por partida (1.000) | **0,67** | **0,64** | 0,68 | 0,80 |
| K26 partidas con ace (1.000, %) | **50,6** | **48,8** | **51,5** | 58,1 |
| K27 racha de 5 o más (4.000, %) | **71,3** | 72,3 | 73,5 | 77,8 |
| K27 racha de 7 o más (4.000, %) | **27,2** | 31,4 | 32,7 | 37,1 |

### Sorteos independientes y quién remata la siguiente (#1927)

Paso E26 de la cadena, `SIM_VERSION` 74, sin migración.

**El fallo.** Las semillas que solo se diferencian en su última palabra (la primera baja de una pelea, la segunda…) daban primeras tiradas enlazadas. En una pelea, la primera y la quinta víctima casi nunca compartían rol: el 1,4 % de las veces, cuando debe ser el 21 %. `createRng` mezcla ahora la semilla y los flujos salen independientes ([plan 05](05-rng-determinismo.md)). Las semillas derivadas no cambian.

**Las bajas de una pelea ya cuentan para la siguiente.** Antes solo contaban al acabar la pelea. Ahora cuentan al momento, también la del gank antes de su intercambio y la primera de un roam, como en el pro.

**El peso, ajustado a lo que sale en la partida.** El peso se aplica encima del jugador y su campeón, que ya dan parte del efecto. Por eso se ajusta hasta que las partidas simuladas dan las proporciones de las 1.721 timelines, medidas en los dos lados con la misma función (`killer-weights.ts`):

| Veces que remata quien ya lleva bajas, frente a quien no | 1 | 2 | 3 | 4 | 5 | 6 | 7 o más |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pro | 1,23 | 1,39 | 1,54 | 1,65 | 1,78 | 2,06 | 2,39 |
| Simulación | 1,25 | 1,40 | 1,56 | 1,67 | 1,76 | 2,06 | 2,38 |
| Peso que usa | 1,20 | 1,30 | 1,42 | 1,48 | 1,56 | 1,76 | 2,01 |

| Cuota de bajas por rol (%) | Top | Jungla | Mid | ADC | Support |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pro | 18,08 | 22,04 | 24,59 | 30,24 | 5,05 |
| Simulación | 18,05 | 21,98 | 24,61 | 30,35 | 5,02 |

Regla fijada antes de ajustar: comprobar con partidas que el ajuste no ha visto y, si falla, repetir con más partidas y otro rango nuevo. Nunca se ajusta a una banda.

| Paso | Partidas del pool real |
| --- | --- |
| Ajuste 1 | 100.000 a 103.999 |
| Ajuste 2 | 104.000 a 107.999 |
| Ajuste 3 | 100.000 a 115.999 |
| Comprobación | 120.000 a 123.999: pasa a la primera, a menos de 1,3 errores típicos en los 12 valores |

La comparación sale en el informe de `pnpm calibrate:match` y la vigilan 12 tests.

**Calibración** (4.000 partidas por bloque, bloques 0, 4.000 y 8.000; antes es E25). En negrita, lo que está fuera:

| Medida | Límite | Pool | Antes | Ahora |
| --- | --- | --- | --- | --- |
| K27 racha de 5 o más (%) | 71,6 a 86,0 | Control | **71,3**, 71,8 y **71,4** | **68,9**, **68,5** y **69,2** |
| | | Empaquetado | 72,3, 73,1 y 72,0 | **70,6**, **71,2** y **70,5** |
| | | Campeones reales | 73,5, 74,4 y 73,5 | 72,1, 72,5 y 73,1 |
| | | Real | 77,8, 77,5 y 77,0 | 75,5, 74,9 y 75,6 |
| K27 racha de 7 o más (%) | 30,0 a 45,5 | Control | **27,2**, **29,95** y **27,5** | **26,3**, **26,7** y **26,5** |
| | | Empaquetado | 31,4, 32,2 y **29,98** | **28,4**, **28,4** y **28,4** |
| | | Campeones reales | 32,7, 32,3 y 31,8 | 30,0, 31,1 y 31,4 |
| | | Real | 37,1, 35,1 y 35,2 | 32,6, 31,9 y 34,4 |
| K26 aces por partida | 0,68 a 1,17 | Control | **0,68**, **0,67** y **0,66** | **0,65**, **0,66** y **0,67** |
| | | Empaquetado | **0,66**, **0,67** y **0,64** | **0,65**, **0,66** y **0,66** |
| | | Campeones reales | 0,682, 0,685 y **0,674** | **0,671**, **0,666** y **0,673** |
| | | Real | 0,79, 0,78 y 0,79 | 0,79, 0,78 y 0,80 |
| K5 victorias del azul (%) | 50 a 54 | Control | 52,7, 52,5 y 51,9 | 52,6, **54,2** y 52,8 |
| | | Empaquetado | 52,3, 51,6 y 51,2 | 52,8, **54,3** y 52,6 |
| | | Campeones reales | 51,9, 52,3 y 52,0 | 52,9, **54,3** y 52,2 |
| | | Real | 52,1, 51,7 y 51,4 | 52,6, 53,0 y 53,0 |
| K8 distancia entre notas por rol | 5 | Empaquetado | 4,97, 4,34 y 4,58 | 3,47, 3,22 y 3,27 |
| K19 primer inhibidor con barón y los mismos vivos (%) | pro 34,0 | Real | **46,1**, **44,6** y **45,8** | **43,7**, **44,8** y **44,0** |

**Por qué bajan las rachas.** Por el peso nuevo, no por la mezcla. El de antes contaba dos veces a los buenos rematadores: ya rematan más por sus atributos y su campeón, y el peso volvía a sumarlo. El de 7 bajas o más pasa de 2,39 a 2,01. Rachas de 5 y de 7 o más (%), media de 12.000 partidas:

| Pool | E25 | Solo la mezcla | Con el peso nuevo |
| --- | --- | --- | --- |
| Empaquetado | 72,5 y 31,2 | 72,1 y 30,7 | 70,8 y 28,4 |
| Real | 77,4 y 35,8 | 76,2 y 35,1 | 75,3 y 33,0 |

Quién remata ya es como en el pro. Lo que falta es que quien va en racha sobreviva: muere antes que en el pro. Va en [#1926](https://github.com/nbfrodri/riftlegends/issues/1926).

**Lo que mejora.** La cuota de bajas por rol del pool real queda casi igual que la pro: la distancia media baja de 1,9 a 0,0 pp en el jungla, de 2,3 a 1,0 en el ADC y de 1,1 a 0,1 en el top.

**Fallos esperados.** Decisión del usuario (23-12): los mínimos de K26 y K27 que se quedan fuera son fallos esperados hasta #1926, y K26 se lee en las 4.000 partidas que cada pool ya juega. Con 1.000, algún pool cumplía sin llegar al mínimo en 12.000. Ningún límite cambia.

| Mínimo | Límite | Pool | En el test (4.000) | En 12.000 |
| --- | ---: | --- | ---: | ---: |
| K27 racha de 5 o más (%) | 71,6 | Control | 68,9 | 68,9 |
| | | Empaquetado | 70,6 | 70,8 |
| K27 racha de 7 o más (%) | 30,0 | Control | 26,3 | 26,5 |
| | | Empaquetado | 28,4 | 28,4 |
| K26 aces por partida | 0,680 | Control | 0,65 | 0,660 |
| | | Empaquetado | 0,65 | 0,657 |
| | | Campeones reales | 0,67 | 0,670 |
| K26 partidas con ace (%) | 52,9 | Control | 49,6 | 50,2 |
| | | Empaquetado | 50,2 | 50,3 |
| | | Campeones reales | 50,8 | 50,9 |

El tope baja de 12 a 11, porque cada límite cuenta una vez aunque falle en varios pools: K73 (muertes en ganks de los laners móviles, pool real) vuelve a cumplir, con 0,92 y un máximo de 0,93.

### El oro pesa según la disputa, y quien queda con más vivos caza (#1926)

Paso E27 de la cadena, `SIM_VERSION` 75, esquema v25 de las carreras guardadas. Diseño A, aprobado por el usuario (22-12).

**El fallo.** Una ventaja de oro valía lo mismo en una línea que en una pelea, un asedio o un objetivo. En las timelines pro vale mucho más en los tres últimos, así que una ventaja del minuto 20 se quedaba en poco: la simulación remontaba casi tres veces más que los pros (K4).

**El oro, por tipo de disputa.** `goldLeadPoints` y `goldMaxPoints` pasan a tener un valor por disputa. Los puntos salen de la pendiente pro (cuánto sube la probabilidad por cada 1 % de ventaja, sin el nivel de los equipos) dividida entre la unidad del motor. No salen de ninguna banda. El tope sube en la misma proporción:

| Disputa | Puntos | Frente a la línea | Tope |
| --- | ---: | ---: | ---: |
| Línea y jungla (ganks, cazadas, invasiones y roams) | 10,0 M (igual) | 1 | 8,0 M |
| Pelea | 57,0 M ± 2,0 | 5,7 | 45,6 M |
| Objetivo | 61,9 M ± 1,6 | 6,2 | 49,5 M |
| Asedio y estructuras | 49,3 M ± 0,8 | 4,9 | 39,4 M |

Desde #1301 valen así desde el 20:00; antes, [pesan menos](#el-oro-pesa-menos-antes-del-2000-1301).

En un dive, quién ataca se sortea con el peso de la pelea; su duelo, con el de la línea.

**La persecución.** Desde el 14:00, un equipo con dos o más vivos de ventaja va a por los que quedan. Suma a la probabilidad de cazada de ese minuto (20 % con planes neutros) 17 puntos con dos vivos más, 47 con tres o más y 31 si al rival le queda uno o ninguno. Es otro umbral para la misma tirada, así que no mueve ningún otro sorteo (`chaseOf`, en `contests/hunt.ts`).

**Dónde se ve.** Si el equipo que caza tiene en pie al menos dos jugadores más que el rival, la cazada lleva la causa `chase`, sin puntos, y la etiqueta «Persecución». La frase completa se lee al pasar el ratón o enfocar la etiqueta (#2230). El tooltip de una pelea, un asedio, una estructura o un objetivo con el oro entre sus causas dice «Aquí el oro pesa más que en las líneas».

**Antes y después** (4.000 partidas por bloque, bloques 0, 4.000 y 8.000; antes es E26). En negrita, lo que está fuera:

| Medida | Límite | Pool | Antes | Ahora |
| --- | --- | --- | --- | --- |
| K74 gana quien va 3.000 a 5.000 por delante en el 20 (%) | 78,0 a 88,9 (pro 83,5) | Real | | 87,0, 88,9 y 88,1 |
| K74 oro que suma del 20 al 25 | 1.224 a 2.060 (pro 1.642) | Real | | 1.777, 1.932 y 1.852 |
| K4 remontadas (%) | 7 a 15 (pro 10,1) | Control | **28,6**, **30,6** y **29,6** | 11,1, 10,9 y 10,6 |
| | | Empaquetado | **29,5**, **28,3** y **27,9** | 11,3, 12,1 y 10,3 |
| | | Campeones reales | **28,6**, **28,8** y **30,3** | 11,2, 10,3 y 10,7 |
| | | Real | **26,2**, **25,1** y **25,7** | 10,6, 9,4 y 9,8 |
| K25 shutdowns por partida | 1,33 a 2,09 (pro 1,75) | Real | **2,20**, **2,24** y **2,26** | 1,94, 1,95 y 1,96 |
| K27 racha de 5 o más (%) | 71,6 a 86,0 | Control | **68,9**, **68,5** y **69,2** | 73,5, 71,7 y 72,7 |
| | | Empaquetado | **70,6**, **71,2** y **70,5** | 73,7, 73,4 y 74,5 |
| K27 racha de 7 o más (%) | 30,0 a 45,5 | Control | **26,3**, **26,7** y **26,5** | 31,9, 32,0 y 32,5 |
| | | Empaquetado | **28,4**, **28,3** y **28,4** | 33,2, 33,3 y 35,1 |
| K26 aces por partida | 0,68 a 1,17 | Control | **0,65**, **0,66** y **0,67** | 0,69, 0,69 y 0,70 |
| | | Empaquetado | **0,65**, **0,66** y **0,66** | 0,68, **0,68** y 0,71 |
| | | Campeones reales | **0,67**, **0,67** y **0,67** | 0,71, 0,70 y 0,71 |
| K26 partidas con ace (%) | 52,9 a 77,0 | Control | **49,6**, **49,8** y **51,1** | **51,4**, **51,0** y **52,4** |
| | | Empaquetado | **50,2**, **50,0** y **50,7** | **51,0**, **50,9** y **52,6** |
| | | Campeones reales | **50,8**, **50,1** y **51,8** | **52,1**, **51,8** y **52,9** |
| K15 temprana contra media, media contra tardía y temprana contra tardía (%) | 45 a 55 | | 48,3, 53,5 y 54,1 | 49,5, 48,8 y 49,3 |
| K5 victorias del azul (%) | 50 a 54 | Control | 52,6, **54,2** y 52,8 | 53,8, 52,3 y 52,8 |
| | | Empaquetado | 52,8, **54,3** y 52,6 | 53,9, 52,0 y 52,6 |
| | | Campeones reales | 52,9, **54,3** y 52,2 | 52,6, 52,9 y 53,3 |
| | | Real | 52,6, 53,0 y 53,0 | 52,1, 52,3 y 53,0 |
| K16 ventaja mediana del ganador | 7.500 a 13.000 (pro 10.557) | Empaquetado | 9.944, 9.990 y 10.129 | 12.316, 12.309 y 12.800 |
| K35 barones por partida | 1,25 a 1,55 (pro 1,40) | Real | 1,34, 1,34 y 1,34 | **1,23**, **1,24** y **1,23** |
| K35 partidas con 2 o más barones (%) | 31,1 a 41,1 (pro 36,1) | Real | 37,9, 37,3 y 37,3 | **30,8**, **30,8** y **30,6** |
| K73 muertes en ganks, laners móviles frente a inmóviles | 0,79 a 0,93 | Real | 0,92, 0,91 y **0,94** | **0,94**, 0,90 y **0,96** |
| K73 muertes en pelea, support melee frente a ranged | 1,32 a 1,45 | Real | 1,33, **1,31** y 1,35 | **1,31**, 1,32 y 1,36 |
| K43 ventaja del azul en las larvas (pp) | 9,2 a 17,2 | Empaquetado | 11,8, 11,8 y 11,0 | 10,8, 10,3 y 9,9 |
| | | Real | 11,5, 11,2 y 11,1 | 9,7, **9,0** y **8,8** |

K9 cumple en los tres bloques (el cruce más justo, front-to-back contra engage: 1,33, 0,83 y 1,50). También cumplen K14, F13 y las demás filas de K15 (duración y desgaste). K10 sigue en su fallo esperado (#1898).

**Quien lleva racha sobrevive más, que era lo que faltaba en K25 y K27.** Probabilidad de lograr otra baja antes de morir según la racha que se lleva, con la misma cuenta en los dos lados. Fuera quedan las rachas que acaban con la partida. 4.000 partidas por pool, antes de reajustar `POWER` y `blueSide`, que apenas mueven las rachas; el error típico entre 4 y 7 es de 0,6 pp en el pro y de 0,4 a 0,5 en la simulación:

| Racha que lleva (%) | | 1 | 2 | 3 | 4 a 7 | 8 o más |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Pro | | 52,8 | 61,7 | 69,2 | 76,9 | 85,6 |
| Control | Antes | 53,9 | 59,6 | 63,9 | 69,1 | 77,7 |
| | Ahora | 54,0 | 61,7 | 68,0 | 74,4 | 83,1 |
| Empaquetado | Antes | 54,7 | 59,9 | 65,4 | 69,7 | 80,4 |
| | Ahora | 54,9 | 62,2 | 68,7 | 74,8 | 84,8 |
| Campeones reales | Antes | 54,4 | 60,1 | 65,1 | 70,3 | 78,6 |
| | Ahora | 54,4 | 62,8 | 68,9 | 75,4 | 84,8 |
| Real | Antes | 54,5 | 60,2 | 65,3 | 70,1 | 78,8 |
| | Ahora | 54,4 | 62,3 | 68,6 | 75,3 | 83,9 |

Entre 4 y 7, el hueco con el pro baja de 7 pp a unos 2. El peso de quien remata no se toca: lo que cambia es que muere menos.

**La pendiente que sale en la partida.** Con los sorteos independientes de #1927, asedio y dragón quedan en torno a un 10 % por debajo del pro. Se anota y no se ajusta. Desde el 15:00, medido antes de reajustar `POWER` y `blueSide`:

| Pendiente del oro | Pro | Real | Control |
| --- | ---: | ---: | ---: |
| Pelea | 0,221 | 0,214 | 0,230 |
| Asedio | 0,203 | 0,182 | 0,170 |
| Dragón | 0,208 | 0,185 | 0,191 |
| Barón | 0,318 | 0,187 | 0,188 |

**La persecución suma cazadas y peleas del pro.** Los pros con dos vivos más logran 0,28 cazadas y 0,24 peleas de dos o más bajas por minuto (0,44 y 0,33 con tres o más). La simulación lo da casi todo como cazadas (0,43 y 0,76), así que el total cuadra y el reparto no.

**`POWER` y `blueSide`, reajustados.** Los dos equilibran la partida (K15 y K5) y se ajustaron con el oro antiguo. Con el nuevo, la ventaja de una composición temprana ya no se perdía y K15 daba 67,0, 66,5 y 79,8 %. El lado azul también llegaba más lejos (K5, hasta 55,1 %). El orden fue este:

1. Se midió una primera opción en los bloques 0, 4.000 y 8.000: `early` 35 y 20, `mid` 30, `late` 55 y `blueSide` 40.000.
2. Se hizo una primera pasada en semillas desde la 12.000, y con ella a la vista se escribió la regla de abajo.
3. Se eligió en las semillas del ajuste (12.000, 16.000 y 20.000) y se midió en los bloques. Los bloques ya se habían visto con la primera opción, así que no son una muestra sin estrenar.

- **`POWER`:** `early` 20 y 20, `mid` 25, `late` 50. La regla: múltiplos de 5, los tres cruces a menos de 2 puntos del 50 %, 2,5 min o más entre las victorias tempranas y las tardías y un desgaste de 5,5 pp o más. Entre los que cumplen, el que da menos puntos tempranos. Si empatan, el que deja su peor cruce más cerca del 50 % (añadido en #2005).
  - Se probó `early` de 20 a 40, así que 20 y 20 es el borde de lo probado. Por debajo también hay valores que cumplen: 15 y 20, 20 y 40 dan 50,3, 49,0 y 51,3 %, 2,63 min y 7,2 pp en las semillas desde la 12.000.
  - Lo elegido cumple en la media de las tres tandas del ajuste, no en cada una: se quedan cortos los minutos en la 16.000 (2,06), y el desgaste (4,9) y el cruce entre media y tardía (46,7) en la 20.000.
- **`blueSide`:** de 80.000 a 30.000. La regla: el mayor múltiplo de 10.000 que deja el pool más alto en 53,2 % o menos, un error típico por debajo del máximo de K5. Con 40.000 el control sale en 53,21 en las 12.000 partidas del ajuste, así que tocaban 30.000. Por error se tomó 40.000, y se corrigió después de ver los bloques: con 40.000, K5 se pasaba en el bloque 0 (54,1 y 54,2 %). No se movió nada más y los bloques se repitieron una vez.

| K15 (1.000 partidas por lado) | Límite del test | Bloques 0, 4.000 y 8.000 | Ajuste: 12.000, 16.000 y 20.000 |
| --- | --- | --- | --- |
| Temprana contra media (%) | 45 a 55 | 49,5, 49,8 y 50,4 | 49,1, 50,3 y 49,2 |
| Media contra tardía (%) | 45 a 55 | 48,8, 48,5 y 48,0 | 48,3, 50,2 y 46,7 |
| Temprana contra tardía (%) | 45 a 55 | 49,3, 49,4 y 50,5 | 50,7, 50,2 y 49,0 |
| Diferencia de duración (min) | 2 o más | 2,43, 2,40 y 2,48 | 2,75, 2,06 y 2,73 |
| Coste del desgaste (pp) | 5 o más | 5,6, 6,3 y 6,7 | 5,6, 6,6 y 4,9 |

**Lo plano que es.** Un paso de 5 puntos mueve un cruce de 2 a 4 pp, así que K15 admite uno o dos pasos alrededor de lo elegido. Varias parejas cumplen: `early` 25 y 20 da 51,7, 48,3 y 52,0 %. En `blueSide`, 10.000 mueven K5 de 0,2 a 0,4 pp, menos que el error típico de 4.000 partidas (0,8).

**Qué dicen los pros de `POWER`.** Lo que suma cada campeón temprano o tardío de más, sin el nivel de los equipos, en 2.378 partidas pro de 2026. La etiqueta del pico de cada campeón es una estimación, así que las cifras pro se quedan cortas:

| Por campeón de más | Pro | Simulación con `POWER` de antes | Con el nuevo |
| --- | ---: | ---: | ---: |
| Temprano: oro al 15 | +183 ± 49 | +568 | +202 ± 12 |
| Temprano: victorias (pp) | −0,1 ± 0,9 | +5,2 ± 0,7 | +0,7 ± 0,4 |
| Tardío: oro al 20 | −174 ± 86 | −325 | −268 ± 23 |
| Tardío: victorias (pp) | +1,5 ± 1,0 | −3,0 ± 0,6 | −0,8 ± 0,4 |

No contradicen el ajuste: contradicen lo de antes. A un campeón tardío le siguen faltando unos 2 pp, dos errores típicos.

**Qué dicen los pros del lado.** Con equipos iguales, el azul gana el 53,8 % (± 1,1) y va 281 de oro por delante en el 15 (± 59). En la simulación iba 26 por delante con 80.000 (42 ± 14 en el ajuste, con 60.000), así que el oro no cuenta el lado dos veces. Lo que pasaba es que `blueSide` había subido de 45.000 a 80.000 para compensar una ventaja que se diluía, y el oro ya no la diluye. Los fosos apenas cambian (K43). El de las larvas en el pool real ya estaba en su mínimo.

**Por qué bajan los barones (K35).** Medido antes de reajustar `POWER` (1,22 por partida; ahora, 1,23). Las partidas acaban antes: de 32,5 a 31,5 min de media, y del 68 al 60 % llegan vivas al 30:00. Eso explica el 70 % de la bajada. El resto es que se toman menos por minuto disponible (de 0,198 a 0,187). El tiempo con barón ya es el del pro (6,5 min por partida); lo que falta es ritmo: 0,187 por minuto frente a 0,213, y desde el 30:00, 0,33 frente a 0,42 a 0,51. Tras ganar una pelea, los pros toman el barón en menos de un minuto el 33 % de las veces y la simulación, el 23 %. Antes de este paso era el 24,5 %: lo tapaban las partidas largas.

**La cazada mata a uno solo.** Hay las mismas cazadas por partida que en el pro (0,27 con dos vivos más y 0,13 con tres o más) y llegan igual de tarde tras la última baja (27 s frente a 25). No son bajas de la pelea mal apuntadas. La diferencia es el tamaño: los pros matan a dos o más en el 46 y el 43 % de ellas, y la simulación en el 17 y el 7 %. Un prototipo con segunda baja, medido antes de reajustar `POWER`, sube las partidas con ace del pool real de 58 a 64 % (pro 65) y las de los otros tres a unos 58 %, dentro de K26. A cambio, K73 del support melee baja de 1,29 a 1,27 y las muertes sueltas desde el 14:00 de K63 se quedan en el borde. Va en el [paso siguiente](#la-persecución-mata-a-más-de-uno-1983).

**Tests que cambian de lado.** Dejan de ser fallos esperados K4 (la partida suelta y los cuatro pools), K25, los aces de K26, las dos rachas de K27 y K31 (+4,2 pp en los 4.000 pares del test y +4,5 en 12.000; antes, 0,5 y 0,8). El tope baja de 11 a 8. Ningún límite cambia. Quedan fuera cuatro medidas del pool real, y pasan a fallo esperado (decisión del usuario del 23-12):

| Test | Bloques 0, 4.000 y 8.000 | Límite | Hasta |
| --- | --- | --- | --- |
| K35 barones por partida | **1,23**, **1,24** y **1,23** | 1,25 | #1982 |
| K35 partidas con 2 o más barones (%) | **30,8**, **30,8** y **30,6** | 31,1 | #1982 |
| K73 muertes en pelea del support melee | **1,31**, 1,32 y 1,36 | 1,32 | #1869 |
| K73 muertes en ganks de los laners móviles | **0,94**, 0,90 y **0,96** | 0,93 | #1869 |

**K47 se lee en más partidas.** La mediana del daño por minuto del top con campeones reales sale un 5,02 % por debajo del pro en 1.000 partidas (máximo 5). El test pasa a leerla en las 4.000 que ese pool ya juega, con el mismo límite (decisión del usuario del 23-12): 4,4, 3,2 y 4,1 % en los tres bloques.

K26, partidas con ace, sigue de fallo esperado en los tres pools sin jugadores reales, ahora hasta #1983 (la segunda baja de la cazada). Fuera de la muestra de los tests, K43 de las larvas queda por debajo de su mínimo en el pool real, y en el bloque 8.000 también se salen otras dos filas de K73 de los laners móviles (dives, 0,95; bajo su torre sin gank, 0,94).

### La persecución mata a más de uno (#1983)

Paso E28 de la cadena, `SIM_VERSION` 76, sin migración.

**El fallo.** Un equipo con dos o más vivos de ventaja iba a por los que quedaban, pero solo mataba a uno. Los pros matan a dos o más en casi la mitad de esas peleas. Por eso faltaban partidas con ace (K26).

**La regla.** Tras cada baja, la persecución sigue o para, con su propia tirada, mientras quede un rival vivo. Quién muere, quién remata y los segundos entre bajas son los de una pelea ganada sin perder a nadie, porque el dato pro cuenta como pelea dos muertes a 15 s o menos (`contests/chase.ts`). La ventaja cuenta a quien está en pie, también al que sigue metido en otra disputa. Antes lo daba por caído, y en un 9 % de los minutos con persecución no había dos vivos más.

**De dónde sale la probabilidad.** Misma cuenta en los dos lados: peleas desde el 14:00 que su ganador empieza con dos o más vivos de ventaja y al menos dos rivales en pie, y cuántas matan a dos o más (`timelines.json`, `k26.chases`). Las demás disputas de la simulación ya dan una parte, así que la tirada pone solo lo que falta: (pro − lo que ya hay) / (1 − lo que ya hay), en un único paso y en semillas que los tests no usan (12.000 a 15.999). La regla se escribió antes de probar ningún valor.

| Ventaja | Pro | Ya había | Tirada (con el error del pro) | Sale en el ajuste |
| --- | ---: | ---: | ---: | ---: |
| Dos vivos más | 45,7 ± 2,3 % (216 de 473) | 18,1 % | 34 % (± 3) | 45,7 ± 1,5 % |
| Tres o más | 43,6 ± 3,4 % (95 de 218) | 5,9 % | 40 % (± 4) | 43,6 ± 2,1 % |

La tercera baja no se ajusta y sirve de comprobación: 19,7 % frente a 18,8 en el pro con dos vivos más, y 3,5 % frente a 6,0 con tres o más.

**Dónde se ve.** La cazada lleva la causa `chaseAgain`, sin puntos, y la etiqueta «Siguió la caza». Las bajas seguidas del mismo jugador llevan su multikill, y si muere un support melee, la causa `melee`, como en una pelea.

**Límite conocido: bajas después del nexo.** Las bajas de una persecución o de una pelea caen hasta 15 s después de la anterior, y el nexo puede caer entre medias. Esas bajas siguen contando. En 1.500 partidas del pool real hay 11 de persecuciones y 16 de peleas, que ya lo hacían. No cambian quién gana. Cuando cae el nexo ya han entrado en el oro, las rachas, la experiencia y lo que leen las disputas siguientes, así que quitarlas pide rehacer el minuto y va aparte.

**Antes y después** (4.000 partidas por bloque, bloques 0, 4.000 y 8.000; antes es E27). En negrita, lo que está fuera:

| Medida | Límite | Pool | Antes | Ahora |
| --- | --- | --- | --- | --- |
| K26 partidas con ace (%) | 52,9 a 77,0 (pro 65,4) | Control | **51,4**, **51,0** y **52,4** | 57,3, 57,1 y 58,7 |
| | | Empaquetado | **51,0**, **50,9** y **52,6** | 57,0, 56,6 y 58,9 |
| | | Campeones reales | **52,1**, **51,8** y **52,9** | 57,8, 58,1 y 59,0 |
| | | Real | 58,6, 58,1 y 57,6 | 64,3, 63,9 y 63,6 |
| K26 aces por partida | 0,68 a 1,17 (pro 0,91) | Control | 0,69, 0,69 y 0,70 | 0,80, 0,80 y 0,82 |
| | | Empaquetado | 0,68, **0,68** y 0,71 | 0,80, 0,79 y 0,82 |
| | | Campeones reales | 0,71, 0,70 y 0,71 | 0,82, 0,82 y 0,83 |
| | | Real | 0,86, 0,82 y 0,83 | 0,99, 0,95 y 0,96 |
| K63 muertes sueltas desde el 14:00 | 3,40 a 5,00 (pro 4,20) | Control | 3,63, 3,57 y 3,60 | 3,52, 3,45 y 3,49 |
| | | Empaquetado | 3,98, 3,89 y 3,93 | 3,87, 3,78 y 3,81 |
| | | Campeones reales | 3,55, 3,46 y 3,52 | 3,44, **3,34** y 3,41 |
| | | Real | 4,10, 4,04 y 4,08 | 3,99, 3,92 y 3,97 |
| K73 muertes en pelea, support melee frente a ranged | 1,32 a 1,45 | Real | **1,31**, 1,32 y 1,36 | **1,29**, **1,31** y 1,35 |
| K35 barones por partida | 1,25 a 1,55 (pro 1,40) | Real | **1,23**, **1,24** y **1,23** | **1,23**, **1,23** y **1,23** |
| K35 partidas con 2 o más barones (%) | 31,1 a 41,1 (pro 36,1) | Real | **30,8**, **30,8** y **30,6** | **30,8**, **30,5** y **30,7** |
| K5 victorias del azul (%) | 50 a 54 | Control | 53,8, 52,3 y 52,8 | 53,9, 52,3 y 52,6 |
| | | Empaquetado | 53,9, 52,0 y 52,6 | 53,9, 52,2 y 52,5 |
| | | Campeones reales | 52,6, 52,9 y 53,3 | 52,6, 53,1 y 53,1 |
| | | Real | 52,1, 52,3 y 53,0 | 52,0, 52,3 y 52,8 |

**K63 queda en el borde.** Las muertes sueltas desde el 14:00 bajan 0,11 por partida, y todo viene de cazadas que ahora matan a dos: hay las mismas cazadas por partida (4,21 antes y 4,20 ahora con campeones reales, bloque 0), y en 0,2 cae más de uno. La probabilidad sale de las timelines, así que no se ajusta por K63. Con campeones reales, el bloque 4.000 queda por debajo del mínimo (3,34; mínimo 3,40). El test lee las 1.000 primeras partidas del bloque 0 y cumple por poco (3,41).

**El barón tras una cazada (#1982) no entra aquí.** El usuario aprobó (23-12) que tras cazar a un rival suelto se pueda ir al barón, y solo al barón, siempre que K19 y K20 sigan en su banda. Los barones vuelven a su banda (K35: 1,35 por partida), pero la cuota de primeros inhibidores antes del 25:00 (K19) sube de 14,3 a 15,7 % (pro 11,1). En las 600 partidas del test pasa de 15,9 a 17,4 % y falla. Ya estaba alta antes, así que #1982 va con el paso 7, que trabaja en K19. Antes de elegirla se probaron tres formas, una vez cada una, en las semillas del ajuste: el ritmo pro tras la cazada (la aprobada), no frenar el ritmo normal (barones a 0,10 por minuto; pro 0,29) y que la cazada abra la ventana de objetivos (el primer barón sale de K35).

**K73 del support melee baja 1 o 2 centésimas** y ya era un fallo esperado (#1869). Las persecuciones que matan a dos cuentan ahora como pelea. En ellas quedan dos o tres rivales, así que lo más probable es que el peso del melee reparta menos; no se ha medido aparte. La víctima se elige con la regla de las peleas y no se cambia por esta banda.

**Tests que cambian de lado.** K26, partidas con ace, deja de ser fallo esperado en los tres pools sin jugadores reales, y el tope baja de 8 a 7. Ningún límite cambia. En las 730 filas de cada bloque solo cambian de lado las de K26, la de K63 y el bloque 4.000 de K73 del support melee. `calibration/chases.test.ts` compara con el pro, a cuatro errores típicos, cuántas persecuciones matan a dos o más en 4.000 partidas.

### Muertes y farmeo como en el pro (#1869, #1577, #1898, #1916)

Paso E29 de la cadena, `SIM_VERSION` 77, sin migración. Seis arreglos, cada uno en su causa. De dónde sale cada número:

| Número | Fuente |
| --- | --- |
| Zonas de las peleas y límites de K10 | Las 1.721 timelines (`timelines.json`, `k10`) |
| Movilidad en los ganks (0,86) y support melee en las peleas (1,38) | Las timelines (`pro-champions.json`) |
| Support melee cazado solo (1,61) y tiempo muerto por rol | Las timelines, en una medida aparte que no está publicada como agregado |
| CS por minuto | Leaguepedia, 4.756 líneas por rol de seis ligas |
| Fosos | Leaguepedia, la ventaja por lado que mide K43. `PIT_SIDE` se ajustó hasta igualarla en las semillas 12.000 a 27.999, fuera de los bloques de calibración |

**Ganks (#1577).** La movilidad pesaba al elegir la línea, con la media de los dos laners, y en top y mid solo hay una víctima posible, así que casi no decidía quién moría. Ahora la línea sale al azar, se elige la víctima y el gank sigue o no según su peso de movilidad (`gankGoesOn`). La probabilidad de gank sube lo justo para que haya los mismos con la mezcla de movilidad de los picks pro.

- El total se mueve con el draft: contra laners poco móviles hay más ganks y contra los móviles, menos. En el pool de control, que casi no tiene móviles, hay un 7,7 % más (de 1,51 a 1,62 por partida).
- El reparto por líneas no es el del pro. La primera baja de un gank cae en bot, top y mid el 41, 30 y 28 % de las veces en el pro, y el 33, 34 y 33 % aquí. Ya era así antes de este paso; va en [#1998](https://github.com/nbfrodri/riftlegends/issues/1998).

**Support melee.** La razón pro, 1,38, es de la pelea entera. Un 11 % de las muertes de un support en esos momentos no viene de una pelea: un 6 % son cazadas y persecuciones, y un 5 %, ganks, roams, líneas, invades y dives. Ahí el melee muere 0,98 veces lo que uno ranged (semillas 12.000 a 27.999, con las cazadas ya pesadas). El sorteo de la pelea apunta por eso a (1,381 − 0,11 × 0,98) / 0,89 = 1,43. Las cazadas usan ahora ese mismo peso. Como solo sortean una víctima, con los cinco vivos el melee cae 1,85 veces lo que el ranged. En las muertes en solitario desde el 14:00 sale 1,70 ± 0,03; en el pro, 1,61 ± 0,09. La cazada lleva la causa «el support melee del rival», como la pelea.

**Fosos.** La ventaja del lado del mapa se ajustó con el pool de control, y en el pool real el oro y los drafts la diluyen. `PIT_SIDE` se vuelve a medir en el pool real: larvas 250, dragón 120 y heraldo 240 puntos (antes 180, 80 y 210).

**CS.** El CS/min del pro ya incluye el tiempo que está muerto, y la simulación se lo quitaba otra vez. Un minuto de farmeo vale ahora el CS/min del pro entre la parte de la partida que está vivo:

| Rol | Top | Jungla | Mid | ADC | Support |
| --- | ---: | ---: | ---: | ---: | ---: |
| Muerto, % de la partida (pro) | 5,89 | 5,69 | 5,31 | 4,57 | 4,18 |
| CS por minuto vivo | 9,06 | 7,46 | 9,50 | 10,43 | 1,14 |

**Desde #2247** (`SIM_VERSION` 90), los 7,46 de la jungla son 7,16 de sus campos; los dragones, larvas y demás se cuentan aparte, y dos junglas ya no farmean igual ([plan 42](42-estadisticas-pro.md#el-farmeo-de-la-jungla-2247)).

Una serie guardada conserva el CS con el que se jugó, también si la actualización llega entre dos mapas: desde `SIM_VERSION` 39 el CS guardado ya es el bueno y se muestra tal cual. Solo se recuentan las series anteriores, con los valores de antes de este paso (#1174 entró sin subir la versión, así que las hay de la 38 con el CS inventado). Sin migración.

**Dónde se pelea desde el 14:00 (#1898).** Las seis zonas eran igual de probables, así que dos de cada tres peleas caían en la jungla. En el pro empieza allí el 22,3 % (1.881 de 8.429 peleas de dos o más muertes; `timelines.json`, `k10.zones`). El resto va a los fosos, con la regla de las peleas tempranas: el mapa no tiene río, y las de las líneas y las bases del pro van también ahí. El registro y el minimapa leen la zona de cada pelea, así que cambian con ella.

- La pelea en la jungla antes del 20:00 es pequeña (Escaramuzas en vez de Peleas en equipo). Con menos peleas allí, las pequeñas bajan del 22,7 al 12,4 % (K33, mínimo 10).

**K10 se compara con el pro.** El dato pro no dice quién empieza una pelea, así que se cuenta el total de los dos equipos (decisión del usuario del 23-12). La regla es la misma en los dos lados: momentos de dos o más muertes desde el 14:00 que empiezan con los diez vivos, sin los de la jungla antes del 20:00.

- **Límites: 3,09 a 4,14.** Son la media de la liga con menos peleas (LCS, 3,38) y la de la liga con más (LCP, 3,88), cada una tres errores típicos más allá (0,10 y 0,09). Es lo que se separa una liga pro de otra. La media de todas es 3,65.
- La regla usa solo las timelines, pero se escribió después de haber visto el total de la simulación en el diagnóstico (3,35 y 3,96 con otra cuenta).
- Con el total de antes la banda ya se cumplía. El cambio de zonas pasa la media de 0,3 por debajo del pro a 0,2 por encima.

| Peleas 5v5 por partida, los dos equipos (pro 3,65) | Antes | Ahora |
| --- | ---: | ---: |
| Con un draft de engage (600 partidas) | 3,34 | 3,89 |
| Pool real (4.000 partidas) | 3,34 | 3,87 |

**Tests que se cumplían por su muestra (#1916).**

- **K31, primera disputa de mid igual.** Fallaba en 2 de 3.943 pares: un roam en curso ya había sacado al mid de su línea. La regla deja fuera esos pares, como los de un roam anterior, y se lee en 4.000 pares en vez de 600.
- **K33, ganks de más.** Con 600 pares va de 2,2 a 5,2 pp según el grupo, con el mínimo en 2. Se lee en 2.400.
- **Peleas pequeñas en `probes.test.ts`.** Con 3 pares, algunos grupos no tienen ninguna. Usa 10.

**Antes y después** (pool real, 4.000 partidas por bloque, bloques 0, 4.000 y 8.000; antes es E28). En negrita, lo que está fuera:

| Medida | Límite | Antes | Ahora |
| --- | --- | --- | --- |
| K73 muertes en ganks, laner móvil frente a inmóvil | 0,79 a 0,93 (pro 0,86) | **0,94**, 0,90 y **0,96** | 0,86, 0,91 y 0,86 |
| K73 muertes en dives, lo mismo | 0,80 a 0,91 (pro 0,87) | 0,87, 0,89 y **0,94** | 0,85, 0,90 y 0,88 |
| K73 otras muertes bajo su torre, lo mismo | 0,78 a 0,92 (pro 0,85) | 0,83, 0,88 y **0,93** | 0,86, 0,89 y 0,89 |
| K73 muertes en pelea, support melee frente a ranged | 1,32 a 1,45 (pro 1,38) | **1,29**, **1,31** y 1,35 | 1,35, 1,36 y 1,37 |
| K42 CS por minuto del jungla | 6,69 a 7,39 (pro 7,04) | **6,68**, **6,68** y **6,68** | 7,08, 7,08 y 7,08 |
| K43 ventaja del azul en las larvas (pp) | 9,2 a 17,2 (pro 13,2) | 9,8, **9,0** y **8,8** | 12,6, 12,5 y 12,6 |
| K43 en los dragones (pp) | −9,2 a −1,2 (pro −5,2) | −3,6, −3,0 y −3,7 | −5,5, −5,3 y −5,8 |
| K43 en el heraldo (pp) | 8,5 a 16,5 (pro 12,5) | 10,9, 11,0 y 11,6 | 11,8, 12,3 y 13,2 |
| K5 victorias del azul (%) | 50 a 54 | 52,0, 52,3 y 52,8 | 53,0, 52,6 y 53,3 |
| K35 partidas con 2 o más barones (%) | 31,1 a 41,1 (pro 36,1) | **30,8**, **30,5** y **30,7** | 31,4, **30,4** y 31,3 |
| K35 barones por partida | 1,25 a 1,55 (pro 1,40) | **1,23**, **1,23** y **1,23** | **1,23**, **1,23** y **1,23** |
| K19 primer inhibidor con barón y los mismos vivos (%) | 4 errores típicos (pro 34,0) | **45,2**, **45,6** y **45,9** | **44,9**, **44,2** y **46,8** |
| K74 gana quien va 3.000 a 5.000 por delante en el 20 (%) | 78,0 a 88,9 (pro 83,5) | 86,8, 88,8 y 87,3 | 86,6, **89,3** y 88,6 |

El resto de mínimos y máximos no cambia de lado en ningún pool. De 21 filas fuera entre 2.190 se pasa a 9.

- **K74 sale en el bloque 4.000 por muestra.** En 16.000 partidas con otras semillas (12.000 a 27.999) da 88,0 ± 0,5 % (87,6 antes), dentro de la banda.
- **K35, partidas con dos o más barones, no está arreglada.** Cumple en la muestra del test, así que deja de ser fallo esperado, pero en 16.000 partidas da 30,8 % (30,1 antes). Sigue en #1982.

**Dos bandas pasan a leerse en 4.000 partidas** (decisión del usuario del 23-12), con el mismo límite. Cumplen en los tres bloques de 4.000, pero no en las 1.000 que leía su test:

| Medida (pp por debajo del pro) | Límite | Con 1.000 | Con 16.000 | Antes, en las mismas 16.000 |
| --- | ---: | ---: | ---: | ---: |
| K6 cuota de muertes del support, control | 3,5 | **3,52** | 3,27 | 2,51 |
| K7 cuota de oro del top P90, empaquetado | 2,0 | **2,02** | 1,95 | 1,93 |

El support de control baja porque ese pool no tiene ninguno melee: lo que los melee mueren de más lo mueren de menos los ranged.

**Fallos esperados:** el tope baja de 7 a 2. Quedan los barones por partida (#1982) y el primer inhibidor con barón (#1951). Ningún límite cambia, salvo que K10 mide otra cosa.

### Barones, inhibidores y nexo al ritmo de los pros (#1951, #1982, #1896)

Paso E30 de la cadena, `SIM_VERSION` 78, migración v26. El primer inhibidor con el barón caía demasiado contra los cinco defensores (K19) y los barones por partida se quedaban cortos (K35). Medido con las 1.721 timelines, el fallo no estaba en una sola tirada: el juego pegaba a la base en cuanto tenía ocasión y los pros esperan.

**Qué hacen los pros** (`pro-base.json`, solo agregados; «ventaja» es tener al rival con dos vivos o menos, o con tres y dos jugadores más):

| Situación | Pro |
| --- | --- |
| Primer inhibidor con barón y sin ventaja, por minuto, con 1 / 2 / 3 calles abiertas | 0,07 / 0,23 / 0,50 |
| Torre de base sin ventaja ni barón, por minuto y calle expuesta, con 1 / 2 / 3 calles | 0,9 / 1,9 / 2,9 % |
| El inhibidor sigue a esa torre | 43 % |
| Asedio al nexo por minuto de base abierta, sin barón, contra 3 / 4 / 5 vivos | 0,41 / 0,17 / 0,04 |
| Lo mismo con barón | 0,68 / 0,62 / 0,19 |
| Ese asedio acaba en pelea en la base, sin barón / con barón | 56 / 68 % |
| Con ventaja, el asedio acaba la partida si la ventaja dura / no dura hasta el nexo | 98 / 77 % |

**Qué cambia:**

- **Vuelta a la base.** Tomar el barón cierra la ventana, y durante 30 s el equipo no asedia con él: en el pro solo el 15 % de las estructuras siguientes caen en ese tiempo.
- **Asedio con barón según las calles abiertas** (`baronSiegeChance`), y torres de base sin ventaja, igual (`baseTurretChance`).
- **Asedio al nexo** (`nexus-siege.ts`): con un inhibidor caído, un empuje empieza por el nexo tantas veces como los pros según los vivos y el barón. Después hay una pelea en la base, el nexo o nada. Los súbditos grandes ya no abren el nexo por sí solos contra defensores vivos, y una ventana va al nexo solo si la ventaja dura los 14 s que tarda en caer.
- **Fosos tras una pelea ganada:** con la base abierta el ganador casi nunca va al barón (0,06 por minuto) ni al anciano (0,16); con la base cerrada, al anciano casi siempre (0,92).
- **Barón tras una cazada (#1982):** quien caza a un rival y queda con más vivos puede ir al barón al ritmo pro de ese minuto, 60 s como mucho. Solo al barón.
- **Último segundo del barón (#1896):** los datos cuentan el barón con menos de 180 s, como la simulación.

**De dónde sale cada constante.** Una tirada no es una toma: el empuje puede perderse y otras jugadas del minuto toman la suya. Cada probabilidad es la cuenta pro entre lo que la simulación saca de cada tirada, medido en 4.000 partidas del pool real con semillas 12.000 a 15.999, fuera de los bloques de calibración (`drawFor`). Ninguna sale de una banda. Las cuentas en bruto de la simulación van junto a cada constante, en `nexus-chances.ts`, `siege-chances.ts` y `baron-choice.ts`. `calibration/base-turrets.test.ts` comprueba los ritmos.

**Carreras guardadas.** La migración v26 añade el ritmo del barón tras una cazada a la copia de las reglas y quita `plays.baron.afterFight.open`, que ya no se usa.

**Calibración** (E29 → E30, pool real, 4.000 partidas por bloque, bloques 0, 4.000 y 8.000; la última columna suma las semillas 12.000 a 15.999): de 9 a 5 filas fuera entre las 2.198 de los cuatro pools. En negrita, lo que está fuera:

| Medida | Límite | Antes | Ahora | 16.000 partidas |
| --- | --- | --- | --- | ---: |
| K19 primer inhibidor con barón y los mismos vivos (%) | 4 errores típicos (pro 34,0) | **44,9**, **44,2** y **46,8** | 39,0, 37,6 y 37,5 | |
| K35 barones por partida | 1,25 a 1,55 (pro 1,40) | **1,23**, **1,23** y **1,23** | 1,42, 1,40 y 1,41 | |
| K35 partidas con 2 o más barones (%) | 31,1 a 41,1 (pro 36,1) | 31,4, **30,4** y 31,3 | **41,2**, 39,5 y 40,8 | 40,5 ± 0,4 |
| K25 shutdowns por partida | 1,33 a 2,09 (pro 1,75) | 2,01, 1,92 y 1,96 | **2,12**, 2,02 y 2,05 | 2,07 ± 0,01 |
| K74 gana quien va 3.000 a 5.000 por delante en el 20 (%) | 78,0 a 88,9 (pro 83,5) | 86,6, **89,3** y 88,6 | 86,1, **90,0** y 88,2 | 88,2 ± 0,5 |
| K16 oro total de 30 a 34 min, mediana | 111.023 a 135.695 | 111.308, 111.391 y 111.230 | 111.267, **110.895** y 111.280 | 111.236 ± 71 |
| K5 victorias del azul, control (%) | 50 a 54 | 53,9, 52,8 y 53,5 | 53,7, 52,3 y **54,1** | 53,3 ± 0,4 |

- **Las cinco filas que salen cumplen en 16.000 partidas**, todas a más de un error típico de su límite: cada una sale en un solo bloque.
- **K25 y los dos o más barones suben por este paso, no por E29.** Sin él, 1,96 shutdowns y 31 % de partidas con dos barones; con él y sin E29, 2,06 y 40 %.
- **Barón y después inhibidor:** el 42 % de los barones acaba en un inhibidor (pro 51 %; antes se buscaba esa cifra). El asedio por minuto se acerca al del pro: 0,08, 0,26 y 0,61 con 1, 2 y 3 calles abiertas (pro 0,07, 0,23 y 0,50).

**Los dos o más barones se leen en 12.000 partidas** (decisión del usuario, 24-12; mismo límite): las que el pool real ya juega para el P90 de la ventaja (K16), así que el test no tarda más. Con 4.000 da 41,24 % (máximo 41,1); con 12.000, 40,5, y con 16.000, 40,5 ± 0,4. Con 12.000 queda a solo unos 1,3 errores típicos del máximo.

**Tras la revisión.** Un asedio se para si no queda vivo nadie del equipo que asedia, y el nexo cae como pronto 10 s después de la última torre, también si esa la tomó un empuje. Queda un caso conocido, que se deja así: un empuje de calle que toma él mismo el nexo no espera esos 10 s (27 de 2.000 partidas). La tabla es anterior a este arreglo. En 4.000 partidas con las mismas semillas (12.000 a 15.999) cambian 276, con otro ganador en 4: los dos o más barones suben 0,25 ± 0,09 puntos, los barones por partida 0,005, las muertes 0,07, la duración 3,6 s y el oro total unos 200. Los tres bloques se repiten en el CI.

**Fallos esperados:** el tope baja de 2 a 0. K19 y los barones por partida cumplen en los tres bloques. Ningún límite cambia.

### Bajas tras el nexo (#1991)

`SIM_VERSION` 80 (la 79 la usa la IA de draft de #352). Sin migración.

Las bajas de una pelea o una persecución se reparten en segundos (hasta 15 s entre una y otra) y el nexo puede caer en medio. Las de después seguían contando: 51 de 8.000 partidas del pool real, a veces de una pelea del minuto anterior.

- **Regla:** ninguna baja llega después del nexo, y el oro, las bajas y las rachas del final son los de los eventos.
- **Cómo:** al caer el nexo se vuelven a contar los minutos desde esa pelea, sin las bajas tardías (`withoutLateKills`, en `telling.ts`). Las disputas y sus tiradas no se repiten, así que el ganador y el resto de los eventos no cambian. En las 8.000 partidas solo cambian esas 51.
- **Descartado:** deshacer oro, rachas y notas una a una (repite cada regla al revés) y aplicar cada baja en su segundo (mueve todas las partidas).

### Robar el barón tras una pelea (#1924)

El ganador de una pelea inicia el barón y el jungla rival se lo puede quitar.

| | Pro (1.721 timelines) |
| --- | --- |
| Barones con ventaja tras una pelea de dos o más muertes, con el jungla rival vivo desde que acabó | 240 |
| Se los lleva el rival | 6 (2,5 ± 1,0 %) |
| Con el jungla que murió en la pelea y ya ha vuelto | 0 de 221 |
| Con el jungla muerto | 3 de 533 (sin Castigo: tomas, no robos) |

- **De dónde sale:** Riot no marca los robos. En inferioridad y recién perdida la pelea, que el rival se lleve el barón se cuenta como un robo (`stolenBarons`, en `pro-base.json`).
- **Quién puede:** el jungla rival vivo desde que acabó la pelea. Muerto, o de vuelta de su muerte en ella, nunca.
- **Probabilidad:** la pro como media, 2,5 %. Los términos del robo de siempre (Castigo, visión, defensores y Castigo rival) la mueven en cada caso. Restan 73,6 ± 3,2 puntos básicos de media en 735 barones (4.000 partidas, semillas 12.000 a 15.999, medido con #2005), así que la base es 250 + 73.
- **Defensores:** ahora solo defienden el foso los que están vivos, también en los robos de dragón, heraldo y barón sin pelea. Un jungla muerto ya no aporta su Castigo.
- **Dónde lo ve el jugador:** como los demás robos, en el registro con su desglose, en el gráfico de oro y en el resultado.
- **El ganador va al barón un poco más a menudo** (`triesFor`): la cuota pro de barones tras una pelea solo cuenta los del ganador, así que se reparte entre los que no le roban.

**La fila que quedaba al borde** (peleas ganadas con dos muertes o más a las que sigue un barón del ganador) cumple desde [#2005](#barones-torres-exteriores-y-peleas-2005).

### Barones, torres exteriores y peleas (#2005)

`SIM_VERSION` 81, migración v27. Demasiadas partidas tenían dos o más barones (K35) y el primero caía algo pronto. Subir los asedios a su ritmo pro lo empeoraba, así que se buscó la causa.

**Causas**, con la misma cuenta en los dos lados (1.721 timelines; 4.000 partidas del pool real, semillas 12.000 a 15.999):

1. **Se sorteaba por intento, no por pelea.** Tras ganar una pelea con la base rival cerrada, los pros se llevan el primer barón en el 12, 41 y 69 % de los casos con 1, 2 y 3 o más vivos de ventaja. La simulación volvía a sortear en cada intento de la ventana.
2. **El barón caía al empezarlo.** Sus 14 s no contaban: del final de la pelea al barón pasaban 23 s de mediana (pro 34).
3. **Fuera de las peleas, un solo ritmo del 20:00 al 25:00.** En el pro sube de tramo en tramo.
4. **Las torres exteriores caían tarde.** Sin ventaja ni barón, los pros toman 0,105, 0,107 y 0,074 por minuto en pie desde el 15:00, el 20:00 y el 25:00; la simulación, 0,081, 0,051 y 0,036. Con las calles cerradas, quien ganaba una pelea no podía acabar la partida y volvía al barón.
5. **Las peleas llevaban un ritmo plano** del 14:00 al 25:00 y desde ahí. Los pros pelean 0,19, 0,28 y 0,35 veces por minuto desde el 14:00, el 22:00 y el 28:00. La simulación, 0,24 del 14:00 al 22:00 y 0,35 del 25:00 al 28:00. De ahí salían los shutdowns de más (K25). El paso de #1951 no los creó: solo alargó las partidas hasta los minutos que juegan los pros.

**Qué cambia:**

- **Una decisión por pelea** (`baron-choice.ts`). El ganador decide una vez si va al barón, con la cuota pro según sus vivos, si es el primero y el momento. En el minuto siguiente a la pelea solo lo toma su ventana.
- **El barón cae al acabar sus 14 s**, aunque para entonces los rivales hayan vuelto: en el pro, 9 de cada 100 partidas tienen un barón así.
- **Sin pelea y tras una cazada**, el ritmo pro por tramos (`pro-barons.json`).
- **Asedios:** las cuatro cuentas que quedaron fuera de #1951.
- **Torres exteriores** (`outerPace`): desde el 15:00, sin ventaja ni barón, al ritmo pro de cada tramo. Antes del 15:00 no se toca nada ([#2028](https://github.com/nbfrodri/riftlegends/issues/2028)).
- **Peleas** (`fight-rate.ts`): tres tramos en vez de dos.
- **Camino al nexo (#1869):** cada paso cuenta a los defensores vivos en su segundo. Si uno vuelve a mitad de camino, el equipo ya no va directo al nexo. Cambia 421 de 4.000 partidas.

**De dónde sale cada constante.** Como en #1951: la cuenta pro entre lo que la simulación saca de cada tirada, en 4.000 partidas con semillas 12.000 a 15.999. Las cuentas van junto a cada constante. Las exteriores y las peleas necesitan una segunda pasada: se midió con el ritmo pro puesto y se corrigió una vez contra el ritmo pro, nunca contra una banda. Las semillas 50.000 a 57.999, que no fijan nada, dan con la versión final:

| Medida (8.000 partidas) | Pro | Sim |
| --- | --- | --- |
| Exteriores sin ventaja ni barón, por minuto en pie, desde el 15:00 / 20:00 / 25:00 | 0,105 / 0,107 / 0,074 | 0,105 / 0,109 / 0,075 |
| Peleas de dos o más muertes por minuto, desde el 14:00 / 22:00 / 28:00 | 0,194 / 0,277 / 0,350 | 0,194 / 0,281 / 0,354 |
| Peleas ganadas a las que sigue un barón del ganador (%) | 40,5 | 39,2 |
| Muertes por partida (4.000 partidas) | 28,3 | 29,0 |

**Tras caer un inhibidor se pelea de más.** En los 30 s siguientes, desde el 25:00, la simulación pelea 0,87 ± 0,02 veces por minuto (8.000 partidas, semillas 50.000 a 57.999) y los pros, 0,77. Antes de #2005 ya daba 0,87 ± 0,03. `LATE_GOT` corrige el ritmo normal y no el de después de un inhibidor (`INHIBITOR_SHAPE`). Lo corrige [#2027](#torres-interiores-con-el-barón-2027-1848).

**Cómo se eligieron los tramos de las peleas.** El orden importa, así que va tal cual:

1. El primer corte (14:00, 22:00 y 28:00) salió de mirar la cuenta pro por tramos de 2 a 5 minutos, antes de medir ninguna banda con él.
2. Después se probaron tramos de 5 minutos, como los de otras tablas: 41,3 % de partidas con dos o más barones, fuera (máximo 41,1). Y celdas de 2 minutos, sin elegir cortes: 40,9 %.
3. La regla que decide se aplicó al final, ya vistas esas cifras, y solo mira la cuenta pro: dentro de un tramo, el ritmo de cada 2 minutos no debe variar más que por azar. El primer corte la cumple (chi cuadrado 6,6, 3,4 y 4,3 con 3, 2 y 4 grados de libertad). Los de 5 minutos, no (46,5 del 20:00 al 25:00 y 22,1 del 25:00 al 30:00, los dos con 2).

Las cifras de estos pasos (41,3 y 40,9 %) son de las semillas 0 a 11.999, los bloques del CI. El corte elegido da ahí 39,9 % y ya estaba medido antes de probar los otros. Por eso los bloques del CI no son una muestra nueva para esta elección. La confirmación en las semillas 50.000 a 65.999 sí lo es.

Como la regla llegó después, la prueba de verdad son semillas que nadie había usado. En las 30.000 a 45.999 cumplió todo el pool real (39,0 % con dos o más barones y 1,96 shutdowns). Luego hizo falta el reajuste de abajo, así que las cifras que valen son las de la confirmación.

**`POWER` y `blueSide`, reajustados** (decisión del usuario del 24-12). K15 no salía en el informe de calibración y se vio tarde: las composiciones tempranas y las medias ganaban a las tardías el 44,4 % (mínimo 45). Ya sale. Lo que mueve cada paso, en 8.000 partidas por cruce (± 0,56):

| Gana la primera (%) | Antes | + #1869 | + barón y asedios | + exteriores | + peleas |
| --- | --- | --- | --- | --- | --- |
| Temprana contra media | 50,1 | 50,0 | 49,3 | 49,2 | 49,0 |
| Media contra tardía | 46,4 | 46,3 | 45,0 | 44,8 | **44,4** |
| Temprana contra tardía | 46,0 | 45,9 | 44,7 | 45,1 | **44,4** |

Casi todo entra con el barón y los asedios, y el resto con las peleas. Encaja con que las dos cosas pasan más tarde que antes, cuando pesan las tardías, pero eso no se midió por separado.

Se aplicó la [regla de #1926](#el-oro-pesa-según-la-disputa-y-quien-queda-con-más-vivos-caza-1926) sin cambios, escrita antes de medir junto con la rejilla (`early` desde 20 y 20), en las semillas 12.000, 16.000 y 20.000 (1.000 partidas por lado en cada una). La regla no decía qué hacer si empatan los puntos tempranos. Se añadió, también antes de medir, **el desempate: gana el que deja su peor cruce más cerca del 50 %**. Queda en la regla para la próxima vez.

Con 20 y 20 no pasa ninguno de los 20 probados: los cruces se equilibran, pero las victorias tempranas y las tardías se separan menos de 2,5 min. Con 45 puntos tempranos pasan dos:

| `early` | `mid` | `late` | Temprana–media | Media–tardía | Temprana–tardía | Minutos | Desgaste (pp) | Pasa |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 20 y 20 (de antes) | 25 | 50 | 48,7 | 44,0 | 44,7 | 2,54 | 7,1 | No |
| 20 y 20 | 25 | 35 | 48,7 | 50,0 | 50,8 | 2,19 | 6,8 | No, minutos |
| 20 y 20 | 25 | 40 | 48,7 | 48,0 | 48,8 | 2,29 | 6,9 | No, minutos |
| 25 y 20 | 25 | 45 | 50,9 | 45,7 | 49,1 | 2,51 | 6,6 | No, media–tardía |
| 25 y 20 | 30 | 45 | 47,6 | 48,7 | 49,1 | 2,51 | 6,6 | No, temprana–media |
| 20 y 25 | 30 | 40 | 48,7 | 50,8 | 51,6 | 2,68 | 6,8 | Sí |
| **20 y 25** | **30** | **45** | **48,7** | **48,7** | **49,8** | **2,71** | **6,2** | **Sí, elegido** |

`blueSide` pasa de 30.000 a **20.000**: con 30.000 el pool más alto (control) da 53,44 % y con 20.000, 53,12 (la regla pide 53,2 o menos). No se reajustó nada más.

**Confirmación** (una sola vez, semillas 50.000 a 65.999, que nadie había usado; cuatro bloques de 4.000). «Antes» es la rama con #1991 y #1924, en las mismas semillas del pool real:

| Medida | Límite | Antes | Ahora |
| --- | --- | --- | --- |
| K35 partidas con 2 o más barones (%) | 31,1 a 41,1 (pro 36,1) | 40,4 ± 0,4 (un bloque fuera) | 39,1 ± 0,4 (38,2 a 40,3) |
| K35 barones por partida | 1,25 a 1,55 (pro 1,40) | 1,41 | 1,39 |
| K35 primer barón, mediana (min) | pro 24,9 ± 1 | 24,1 a 24,4 | 24,6 a 24,8 |
| K25 shutdowns por partida | 1,33 a 2,09 (pro 1,75) | 2,10 ± 0,01 (un bloque fuera) | 1,99 ± 0,01 (1,97 a 2,01) |
| K19 torres tomadas con más vivos (%) | pro 44,9 ± 10 | 53,1 a 53,4 | 46,4 a 46,6 |
| K74 gana quien va 3.000 a 5.000 por delante en el 20 (%) | 78,0 a 88,9 (pro 83,5) | 88,0 | 86,8 |
| K4 remontadas desde 3.000 abajo en el 20 (%) | 7 a 15 (pro 10,1) | 9,2 a 10,9 | 10,5 a 11,5 |
| K16 oro total de 30 a 34 min, mediana | 111.023 a 135.695 | 111.252 a 111.615 | 111.501 a 112.189 |
| K2 duración, mediana (min) | 28 a 34 | 32 | 32 a 33 |
| K5 victorias del azul (%), los cuatro pools | 50 a 54 | 51,0 a 51,7 (solo el real) | 50,0 a 53,7 |
| K15 temprana–media, media–tardía y temprana–tardía (%), 8.000 partidas | 45 a 55 | | 49,3, 48,6 y 49,0 |
| K15 minutos entre victorias / desgaste (pp) | 2 / 5 o más | | 2,7 (2,2 a 2,9) / 6,9 a 9,2 |

En los cuatro pools solo sale **una fila en un bloque**: K73, muertes en ganks bajo la torre propia de los laners móviles frente a los inmóviles, 0,78 en el bloque 62.000 (0,81 a 1,01). Antes de este cambio daba lo mismo, 0,78, en esas partidas. En total, las filas fuera del pool real pasan de 6 a 1.

**Bloques del CI (0, 4.000 y 8.000).** Entran cinco filas que estaban fuera: del pool real, K25 y K35 (dos o más barones) en el bloque 0 y K16 y K74 en el 4.000; del control, K5 en el 8.000. Salen por poco dos del bloque 4.000 que antes cumplían (el usuario decidió el 24-12 seguir y anotarlas):

| Fila | Antes | Ahora |
| --- | --- | --- |
| K5 azul, control (50 a 54 %) | 53,7, 52,3 y **54,05** | 53,2, **54,2** y 53,8 |
| K73 muertes en peleas, support melee frente a ranged, real (1,32 a 1,45) | 1,34, 1,34 y 1,35 | 1,34, **1,32** (justo por debajo) y 1,35 |

También cambia de signo en el bloque 4.000 K9 «pick over a blind team» (0,33 → −0,33 pp en 600 pares, dos partidas netas). Ningún test la juzga, porque su efecto es menor que lo que K9 distingue. Con 4.000 pares sube de 0,33 a 0,40.

Las dos de la tabla ya estaban cerca de su límite. Que sea ruido del bloque es una lectura, no una prueba. En 16.000 partidas con las mismas semillas, el control se mueve 0,14 ± 0,33 puntos (en el bloque 4.000, 1,95 ± 0,67) y K73 pasa de 1,343 a 1,338. En las semillas de la confirmación cumplen las dos, y K73 mejora (1,318 a 1,330).

**Acabar sin defensores no empeora.** Con la base abierta, nadie vivo y dos atacantes o más, la partida acaba en 60 s el 89 % de las veces, como antes (pro 96 %).

**Dónde lo ve el jugador.** El registro cuenta qué tomó el ganador tras cada pelea, y cada barón y cada torre llevan su desglose: la ventaja de vivos, el foso, la visión y, si sale de una cazada, su frase. Una exterior tomada sin ventaja lleva las mismas causas que cualquier empuje.

**Carreras guardadas.** La migración v27 quita `plays.baron` de la copia de las reglas, que ya no se usa, y pone `blueSide` en 20.000.

**Quedó fuera:** las torres interiores con el barón entran en [#2027](#torres-interiores-con-el-barón-2027-1848). El segundo barón es del mismo equipo en el 64 % de los casos (pro 73 %) y un 6–7 % de las partidas acaba sin barón (pro 4 %): [#2069](https://github.com/nbfrodri/riftlegends/issues/2069). Las interiores sin barón y cerrar con la base rival cerrada: [#2073](https://github.com/nbfrodri/riftlegends/issues/2073).

### Torres interiores con el barón (#2027, #1848)

`SIM_VERSION` 82, sin cambio de esquema. Con el barón, las torres interiores caen al ritmo de los pros. Los conteos salen de 1.721 timelines (`baronTowers` en `pro-base.json`), desde 30 s después del barón hasta que acaba.

- **Empujes:** con el barón y sin ventaja, el ritmo por interior expuesta es el pro según las calles abiertas: 0,23, 0,42 y 0,48 por minuto con ninguna, una y dos. Lo que rinde cada empuje (`BARON_INNER_GOT`) se mide por calles y por tramo.
- **Quien gana una pelea** decide una vez si va a por una interior: le sigue una en 60 s en el 79, el 52 y el 18 % de las peleas de los pros. Si abre una calle, decide otra vez si va a por la siguiente (41 y 17 %). Antes sorteaba cada minuto y las tiraba seguidas.
- **Exteriores:** con el barón y sin ventaja, un empuje ganado siempre tira la exterior.
- **Peleas tras un inhibidor:** su ritmo se divide por `LATE_GOT`, como el normal. Antes se quedaba sin esa corrección.
- **Informe:** fila nueva K19, torres de base por partida (#1848).

**Confirmación** (una sola vez, semillas 70.000 a 85.999, que nadie había usado; lista de aceptación escrita antes). «Antes» es `SIM_VERSION` 81 en las mismas partidas del pool real:

| Medida | Límite (pro) | Antes | Ahora |
| --- | --- | --- | --- |
| Interiores con barón y sin ventaja, por minuto, 20–25 | 0,237 a 0,334 (0,286) | 0,196, fuera | 0,300 |
| Las mismas, 25–30 | 0,304 a 0,395 (0,350) | 0,365 | 0,339 |
| Las mismas, 30+ | 0,299 a 0,414 (0,356) | 0,343 | 0,361 |
| Interiores con barón y ventaja, 20–25 | 0,323 a 0,723 (0,523) | 0,285, fuera | 0,517 |
| Las mismas, 25–30 | 0,387 a 0,701 (0,544) | 0,662 | 0,489 |
| Las mismas, 30+ | 0,274 a 0,609 (0,441) | 0,733, fuera | 0,409 |
| Exteriores con barón y sin ventaja, por minuto | (0,60) | 0,39 | 0,58 |
| Peleas por minuto tras un inhibidor | (0,77) | 0,86 | 0,82 |
| K19 torres de base por partida | 1,68 a 1,84 (1,76) | 1,76 | 1,75 |
| K35 partidas con 2 o más barones (%) | 31,1 a 41,1 (36,1) | 39,4 | 37,5 |
| K15 temprana–media, media–tardía y temprana–tardía (%), 8.000 partidas | 45 a 55 | 49,2, 49,0 y 49,9 | 49,1, 50,2 y 50,7 |
| Calles abiertas al primer inhibidor, 1 / 2 / 3 (%) | (17 / 38 / 44) | 20,5 / 39,0 / 40,5 | 20,6 / 41,0 / 38,4 |

- **Bandas** en cuatro bloques de los pools real, empaquetado y control: sale **una fila que antes cumplía**, K5 del empaquetado en el bloque 82.000 (54,2 %, antes 53,9; máximo 54). En las 16.000 partidas no se mueve (52,58 y 52,56). Entra K19 del primer inhibidor con barón en el 78.000. K73 del support melee sigue fuera en el 74.000 (1,31), como antes.
- **Calles abiertas:** #1848 partía de 31 / 44 / 25 %. Este paso no las acerca más: las tres calles bajan 2 puntos. Lo que falta (17 / 38 / 44) va en #2073.

**Bloques del CI (0, 4.000 y 8.000)** ([antes](https://github.com/nbfrodri/riftlegends/actions/runs/51857403772), [ahora](https://github.com/nbfrodri/riftlegends/actions/runs/51858204683)). Entran tres filas del bloque 4.000: K5 del control (54,2 → 53,7), K73 de las muertes en pelea del support melee (1,32 → 1,33) y K9 frente al equipo a ciegas (−0,33 → 0,17). Salen dos:

- **K47, mediana del top** (campeones reales, bloque 0): 562 → 560, a un 5,1 % del pro (máximo 5). Con la referencia de los tipos del pool queda a un 3,6 % ([K47](#k47-con-los-tipos-de-campeón-del-pool-2027)).
- **K9 frente al equipo a ciegas** (cruces, bloque 8.000): 0,00 → −0,17. En los otros dos bloques sube (0,67 → 0,83 y −0,33 → 0,17).

La fila de K9 y la de K5 del empaquetado en el bloque 82.000 quedan aceptadas por el usuario el 25-12.

**Desvío conocido dentro del barón** (medido en la revisión, sin corregir aquí). El ritmo total de las interiores cuadra (0,327 por minuto y torre expuesta; pros, 0,332), pero no su reparto:

| Minuto de reloj | Aquí | Pros |
| --- | ---: | ---: |
| El del propio barón | 0,388 | 0,119 |
| El tercero después | 0,066 | 0,280 |

- **Causa:** `takeChance` suma la ayuda del barón solo mientras `buffs.baron > minute`, y su presión (`baronPressure`) llega hasta el segundo 180. En el último trozo se asedia sin esa ayuda, y `BARON_INNER_GOT` lo compensa en la media. Ya pasaba antes de este paso (0,059 en `SIM_VERSION` 81).
- **Calles abiertas:** el ritmo de las interiores cuenta las del principio del minuto, no la que un empuje acaba de abrir en él. Afecta a 330 de 4.000 partidas (de 0,327 a 0,333 si se corrige).
- **Corregido en [#2073](#cerrar-la-partida-y-el-primer-barón-2073):** la ayuda llega al último segundo y los rendimientos se midieron otra vez.

**Descartado:**

- **Corregir también las interiores sin barón.** Se abren menos calles, las partidas se alargan y K35 sale (42,0 y 41,5 % en dos bloques; máximo 41,1). Los pros lo compensan porque quien toma el primer barón gana más (85,5 %; aquí, 80 %). Va en #2073, después de #2069.
- **Rendimiento solo por calles abiertas.** Los empujes rinden menos según avanza la partida: del 20:00 al 25:00 caían 0,365 por minuto, fuera (máximo 0,334).

### El oro en los barones (#2069)

`SIM_VERSION` 84. Sin migración ni reglas nuevas: las constantes van en el código (`baron-gold.ts` y `baron-hold.ts`). El equipo del primer barón se llevaba el segundo menos veces que en el pro: 64,8 %, y los pros, 73,1 ± 1,8 % (454 de 621).

**Causas** (1.721 timelines pro; 16.000 partidas del pool real, semillas 300.000 a 315.999). Tres reglas:

1. **Tras una cazada, ir al barón no dependía del oro.** En los pros, quien caza a uno se va más a por él cuanto más oro lleva. En la simulación daba igual.
2. **En los barones siguientes el oro pesaba como en cualquier objetivo.** En los pros decide más quién se lleva uno sin pelea del segundo en adelante que el primero.
3. **El barón ayudaba poco en las peleas a quien lo tiene.** En los pros tenerlo suma 0,957 ± 0,081 (logit) y cada 1 % de oro, 0,130 ± 0,016. En la simulación, 0,58 y 0,22: con el barón puesto seguía mandando el oro.

**Qué cambia:**

- **Tras una cazada** (`byPickersGold`), el ritmo pro del tramo se multiplica según la ventaja de oro de quien cazó. Con el primer barón, por 0,77 con el oro igualado y por 1,14 más con cada 1 % de ventaja; con los siguientes, por 0,92 y por 1,04.
- **Del segundo barón en adelante** (`LATER_GOLD`), el oro pesa en la disputa 4,5 veces lo que en los demás objetivos. El primero no cambia, porque ya sale como en el pro.
- **En una pelea con un barón puesto** (`HELD`), del segundo en que cae a los 180 s, quien lo tiene suma 2,2 millones de puntos (antes, 80.000) y el oro pesa el 11 % de lo que en otra pelea. En asedios y objetivos no cambia nada.
- **Lo que no se toca:** cuántos barones hay sin pelea y los de después de una pelea ganada.

**De dónde sale cada constante.** Las pendientes pro están en `pro-barons.json` (`gold`). Lo que pone la regla es esa pendiente entre lo que la simulación saca de ella, medido en las semillas 300.000 a 315.999, nunca contra una banda. El peso de 4,5 sale de la recta entre poner 2 y 3 veces el de ahora (0,289 y 0,329) y queda fuera de lo medido; por eso se jugó otra vez con todo puesto. Dio 0,363 ± 0,012 (pro 0,387 ± 0,040) y solo hubo que corregir, una vez, cuántos primeros barones siguen a una cazada (sobraba un 8 %).

**¿Es de verdad distinto el primero de los siguientes?** Se vio en los mismos datos pro de los que salen las constantes, así que se comprobó con datos que no la fijan: media muestra ajusta y la otra mitad juzga, en los dos sentidos. Las mitades (LCK y LEC, 885 partidas; CBLOL, LCP y LCS, 836) y el criterio se escribieron antes de mirar. Pendientes en logit por cada 1 % de oro, y ganancia de verosimilitud (log) en la mitad no vista frente a una sola pendiente:

| | Primero, por mitad | Siguientes, por mitad | Ganancia |
| --- | --- | --- | --- |
| Quién se lleva uno sin pelea | 0,240 y 0,226 | 0,370 y 0,391 | +2,6 y +1,6 |
| Ir al barón tras una cazada | 0,118 y 0,143 | 0,001 y 0,080 | −0,2 y +5,5 |

La primera se sostiene en los dos sentidos. La segunda, en la suma: ajustada en LCK y LEC no predice mejor la otra mitad. Cuánto depende del oro ir a los siguientes barones tras una cazada queda, por tanto, poco claro (0,043 ± 0,018).

**La tercera regla salió de mirar K74.** Con solo las dos primeras, la confirmación (semillas 340.000 a 371.999) cumplía la lista, pero K74 (gana quien va de 3.000 a 5.000 por delante en el 20) subía de 86,8 a 87,7 % y se salía en un bloque de ocho (89,0; máximo 88,9) y en el 4.000 del CI (89,6). Al buscar la causa:

| Primer barón | Con qué frecuencia (%): pros / 83 / dos reglas | Gana el que iba por delante (%): pros / 83 / dos reglas |
| --- | --- | --- |
| Del que va por delante | 77,8 ± 2,0 / 70,7 / 73,3 | 92,6 ± 1,5 / 94,4 / 95,0 |
| Del que va por detrás | 17,7 ± 1,9 / 22,2 / 20,0 | **39,2 ± 5,7 / 61,5 / 60,1** |
| De nadie | 4,5 ± 1,0 / 7,0 / 6,7 | 100 (19 partidas) / 91,0 / 89,4 |

El que va por detrás toma el barón y aun así pierde demasiadas peleas. Por eso se añadió la regla, y todo lo medido con esas semillas queda gastado.

- **Sus dos constantes salen de los pros, no de K74** (`holder` en `pro-barons.json`: 1.628 peleas con ganador y dos muertes o más, de 16 a 180 s después del barón, con los vivos descontados). Por mitades de ligas, 0,912 y 1,009, y 0,112 y 0,150: valen igual en las dos.
- **Lo que hay que poner** sale de dos rectas medidas en las semillas 300.000 a 315.999: el peso del oro a 0,5 y 0,2 (0,171 y 0,139 por 1 %), y 1,5 y 2,5 millones de puntos (0,745 y 1,042). Con las dos puestas da 0,930 y 0,128, a menos de un error estándar de los pros. No hubo que corregir nada.

**Confirmación con las tres reglas** (una sola vez, semillas 372.000 a 403.999, que nadie había usado; lista de aceptación escrita antes). «Antes» es `SIM_VERSION` 83 en las mismas 32.000 partidas del pool real. Los límites son la cifra pro y cuatro errores estándar suyos; los del ritmo tras una cazada, dos, y las bandas K llevan los de siempre:

| Medida | Límite (pro) | Antes | Ahora |
| --- | --- | --- | --- |
| El segundo barón es del equipo del primero (%) | 65,8 a 80,4 (73,1) | 65,3, fuera | 73,0 ± 0,4 |
| Quién se lleva uno sin pelea, del segundo en adelante (logit por 1 % de oro) | 0,227 a 0,547 (0,387) | 0,185, fuera | 0,354 ± 0,008 |
| Lo mismo, el primero | 0,141 a 0,373 (0,257) | 0,221 | 0,225 ± 0,007 |
| Ir al primero tras una cazada (logit por 1 % de oro) | 0,078 a 0,182 (0,130) | 0,017, fuera | 0,124 ± 0,003 |
| Ir a los siguientes tras una cazada | −0,029 a 0,115 (0,043) | −0,003 | 0,038 ± 0,003 |
| Primeros barones tras una cazada, frente al ritmo pro | 0,89 a 1,11 (1) | 1,00 | 1,03 ± 0,01 |
| Los siguientes, frente al ritmo pro | 0,84 a 1,16 (1) | 0,98 | 0,94 ± 0,02 |
| Tener el barón en una pelea (logit) | 0,633 a 1,281 (0,957) | 0,578, fuera | 0,910 ± 0,017 |
| Cada 1 % de oro en esa pelea (logit) | 0,066 a 0,194 (0,130) | 0,224, fuera | 0,126 ± 0,003 |
| K35 partidas con 2 o más barones (%) | 31,1 a 41,1 (36,1) | 38,2 | 38,1 |
| K4 remontadas desde 3.000 abajo en el 20 (%) | 7 a 15 (10,1 ± 1,1) | 11,1 | 11,4 |
| K74 gana quien va 3.000 a 5.000 por delante en el 20 (%) | 78,0 a 88,9 (83,5) | 86,3 ± 0,4 | 85,9 ± 0,4, los ocho bloques dentro (84,0 a 87,3) |
| K9, las nueve filas con banda (4.000 parejas front-to-back contra engage por lado; 1.000 en el resto) | cada una en la suya | todas dentro | todas dentro (front-to-back contra engage, 1,31; máximo 1,7) |
| K10 torres laterales, split y front-to-back | 1 a 3 más | 4 y 3 | 4 y 3 |
| K15 temprana–media, media–tardía y temprana–tardía (%), 8.000 partidas | 45 a 55 | 49,1, 49,4 y 50,3 | 48,8, 50,4 y 51,3 |

El equipo del primer barón gana la partida el 81,8 % de las veces (antes 79,4; pros 85,5 ± 0,9). El segundo barón del mismo equipo, según la ventaja de oro del equipo del primero:

| Ventaja de oro | Pros | Antes | Ahora |
| --- | ---: | ---: | ---: |
| Más de 3.000 por detrás | 17,8 ± 5,7 | 30,3 | 14,4 |
| Hasta 3.000 por detrás | 54,4 ± 5,6 | 43,1 | 33,6 |
| Hasta 3.000 por delante | 62,4 ± 4,2 | 56,8 | 64,4 |
| De 3.000 a 6.000 | 84,3 ± 2,9 | 68,0 | 81,2 |
| De 6.000 a 10.000 | 89,3 ± 2,4 | 79,3 | 88,9 |
| Más de 10.000 | 97,2 ± 2,7 | 86,9 | 92,7 |

Con el oro casi igualado y en contra se aleja de los pros (33,6 frente a 54,4 ± 5,6, 79 casos): ahí el equipo del primer barón tiene algo que el oro no cuenta.

**Bandas del informe** en ocho bloques de 4.000 de los pools real, empaquetado y control. Ninguna fila que cumplía de media deja de cumplir. En un solo bloque salen dos, y no se ha ajustado nada por ellas:

- **K73**, muertes en pelea del support melee frente al ranged, real, bloque 396.000: 1,32 las dos veces, justo por debajo de su mínimo al redondear. La media no se mueve (1,35).
- **K4** del control, bloque 388.000: 14,5 → 15,1 (máximo 15). La media del control sube de 12,5 a 13,2 y la del empaquetado, de 12,4 a 13,0: las remontadas de esos dos pools quedan más cerca de su máximo.

Fuera ya en 83 y sin cambios: K73 bajo la torre propia (real, 372.000) y otra vez K73 del support melee (380.000); K5 (control, 372.000 y 376.000) y K27 (control, 372.000 y 388.000).

**K5 del control es ruido.** Un bloque pasó de 53,7 a 54,1 (máximo 54) al añadir la tercera regla. En otras 32.000 partidas (340.000 a 371.999), jugadas con la tercera regla y sin ella, el azul se mueve −0,01 ± 0,09 puntos. El cambio entero, de 83 a 84, lo mueve 0,03 ± 0,12 (372.000 a 403.999).

**Bloques del CI (0, 4.000 y 8.000)** ([83](https://github.com/nbfrodri/riftlegends/actions/runs/51939238959), [84](https://github.com/nbfrodri/riftlegends/actions/runs/52018389676)): K74 da 84,1, 88,2 y 87,3. Sale una fila, K5 del control en el 4.000: 53,7 → 54,05 (máximo 54), dos partidas de más. Es la misma fila y el mismo bloque que ya salía por poco antes de `SIM_VERSION` 83. En ese bloque 96 partidas pasan al azul y 81 al rojo, y en las 32.000 del control de la confirmación el azul se mueve 0,03 ± 0,12 puntos.

**K4 también sube en el pool de campeones reales** (CI, bloques 0, 4.000 y 8.000): 13,0 → 13,7, 13,0 → 13,7 y 13,9 → 14,8 (máximo 15). En el empaquetado, el bloque 4.000 llega a 14,7 (antes 13,9).

**Dos defectos que encontró la revisión.** Quedan en este paso y se arreglan en el siguiente, [#2073](https://github.com/nbfrodri/riftlegends/issues/2073):

- **A quien va muy por delante, el barón le resta.** Quien lo tiene gana 2,2 millones de puntos, pero pierde el 89 % de los que le daba su oro. Con más de un 4,4 % de ventaja sale perdiendo: con un 5 %, gana la pelea el 68,0 % de las veces con el barón y el 70,3 % sin él. En el ajuste de los pros el cruce está hacia el 8 %.
- **El dragón anciano vale mucho menos que un barón en una pelea.** Sigue en 200.000 puntos. Con el oro igualado y uno cada equipo, gana el del barón el 63,8 %. En los pros valen casi lo mismo (0,94 y 0,92 en logit), aunque solo hay unas 110 peleas con un anciano.

| Peleas que gana quien tiene el barón, según su ventaja de oro (%) | Pros | 83 | 84 |
| --- | ---: | ---: | ---: |
| Del 4,4 al 7 % | 85,9 ± 1,8 | 85,7 | 82,4 |
| Del 7 al 10 % | 88,6 ± 2,0 | 90,8 | 86,0 |

**Decisión del usuario (26-12-2026): se mete así y se anota.** Vio las cifras de K5 (53,7 → 54,05; máximo 54; −0,01 ± 0,09, que es solo la tercera regla) y de K4 (11,1 → 11,4 en el pool real), y las otras dos opciones: quitar la tercera regla o esperar a mirar el lado azul del control. Ninguna banda, tope ni constante cambia. Quedan con poco margen K5 del control (media 53,1 de 54) y K4 del control (13,2 de 15), del empaquetado (13,0) y de campeones reales (hasta 14,8 en un bloque del CI).

**Decisión del usuario (27-12-2026):** con la cifra del cambio entero (0,03 ± 0,12) y los dos defectos delante, meterlo ya y arreglar los dos en el siguiente paso.

**K9 se jugó dos veces.** Por un error del guion, la primera salió de las semillas 340.000, ya gastadas, y no de las 372.000 de la lista. Se repitió desde 372.000 sin cambiar nada más, y es la que vale. Las nueve filas cumplen en las dos. Puntos de ventaja con `SIM_VERSION` 84:

| Fila de K9 | Límite | Desde 340.000 | Desde 372.000 |
| --- | --- | ---: | ---: |
| Engage contra poke | 0,5 a 10 | 4,60 | 3,55 |
| Poke contra front-to-back | 0,5 a 10 | 3,30 | 2,80 |
| Front-to-back contra dive, un protector | 0 a 10 | 1,20 | 1,30 |
| Front-to-back contra dive, dos protectores | 0,5 a 6,4 | 2,55 | 2,50 |
| Front-to-back contra engage | 0 a 1,7 | 1,13 | 1,31 |
| Dive contra poke | 0,5 a 10 | 2,30 | 1,70 |
| Split contra engage | 0,5 a 10 | 2,55 | 2,25 |
| Pick contra split | 0,5 a 10 | 2,85 | 1,95 |
| Escalado contra tempo, partida tardía | 0 a 10 | 0,55 | 1,50 |

**Dónde lo ve el jugador.** En una pelea con un barón puesto, el desglose lleva la línea «Barón» con su peso nuevo y la de «Oro» con el suyo, ya reducido, así que cuadra. Un barón tras una cazada de quien iba por delante en oro lleva la marca «Oro en la caza»: «Iban por delante en oro: así se va más a menudo al barón tras una cazada». Como la de la cazada, no suma puntos, porque explica por qué fueron y no quién ganó. El peso del segundo barón entra en la línea «Oro» de siempre, que ya es la cifra multiplicada, así que el desglose sigue cuadrando. El tooltip del peso del oro lo dice.

**Queda en [#2073](https://github.com/nbfrodri/riftlegends/issues/2073):** los pros van mucho más al barón si el cazado es el jungla, y el equipo del primer barón les lleva más oro que aquí (2.670 ± 90 los pros, 1.710 ± 20 la simulación).

### La química y el líder, de los cinco que juegan (#2143)

`SIM_VERSION` 85. Sin migración ni constantes nuevas.

- **Causa:** el snapshot marca titular a quien jugó más de la mitad de la temporada. En 8 posiciones de 6 clubes nadie llegaba, porque hubo relevos. El núcleo alineaba al primero de la lista, el que menos había jugado, y el pipeline calculaba la química y el líder con el último.
- **Datos:** el contenido marca un titular por posición, con la [regla del pipeline](../../tools/data-pipeline/README.md#quién-es-titular-2143). En las 8, el elegido es también quien jugó las tres últimas partidas del club.
- **Partida:** `teamFactors` solo promedia las parejas de química en las que juegan los dos.

| Club | Jugaba | Juega | Química antes → ahora | Líder | Nivel medio |
| --- | --- | --- | --- | --- | --- |
| Weibo | TheHank | Moham | 2,0 → 4,0 | Xiaohu | 79,6 → 81,2 |
| DRX | LazyFeel | Aiming | 12,3 → 12,3 | Nadie → Aiming | 76,0 → 79,4 |
| EDG | sinian | BuLLDoG | 13,3 → 13,3 | Nadie → BuLLDoG | 74,6 → 77,4 |
| LOUD | Mago | Kaze | 13,0 → 13,0 | Nadie → Kaze | 67,4 → 68,8 |
| Keyd | Wizer | zekas | 6,7 → 14,0 | Mireu | 67,2 → 65,0 |
| PaiN | tinowns y Marvin | Namiru y Hena | 12,7 → 11,0 | CarioK | 68,4 → 69,2 |

La química es la media de las parejas menos 50. Otras 12 posiciones con un solo jugador, marcado suplente, pasan a titular: juega el mismo, pero Inicio, la Base de datos y el nivel del staff ya lo cuentan.

**Carreras guardadas:** llevan su copia del contenido y conservan su alineación. Una pareja con alguien del banquillo deja de contar desde el primer día, no desde el primer fichaje. La ficha del equipo tampoco la enseña. En DRX, EDG y LOUD sigue sin jugar el líder hasta que cambie su plantilla. Migrarlas cambiaría a los titulares de una carrera en marcha.

### K1, el favorito sin el freno de las placas (#2028)

K1 mide cuánto gana un equipo con 10 puntos más en todos sus atributos. El máximo sube **de 75 a 78 %** en los pools de control, empaquetado y campeones reales; en el real sigue en 75 (decisión del usuario, 27-12). La partida no cambia por esto. 75 era un límite de diseño, no una cuenta de los pros.

**Causa.** Hasta #2028, ganar la línea contaba una placa por cada 120 de su oro. Ese oro ya era de la línea, y cada placa le quitaba después 120 al precio de la torre y una placa a los asedios. En los tres pools de jugadores iguales, todos tienen 60 en todo: con 60 la línea paga 102 (ninguna placa) y con 70, 142 (una). Así que solo se le cobraba al favorito. Con jugadores reales, casi siempre a los dos.

| 8.000 partidas, mismas semillas | Antes | Antes, sin esa regla | Con #2028 |
| --- | ---: | ---: | ---: |
| K1, control (%) | 70,5 | 74,9 | 75,4 |
| K1, empaquetado (%) | 70,0 | 75,0 | 74,7 |
| K1, real (%) | 70,7 | 71,7 | 71,9 |

Son semillas desde la 600.000, no las del CI, cuyos tres bloques dan de 74,3 a 75,2 en el control ([run](https://github.com/nbfrodri/riftlegends/actions/runs/52119785407)). Campeones reales, con 12.000: de 70,6 a 74,9. En el control, antes (1.000 partidas), el favorito tomaba 6,8 placas por partida ganando líneas y el rival ninguna, y cada torre exterior les pagaba 484 y 734; ahora, 520 y 572. Las placas tempranas por sí solas no mueven K1 de forma medible (+0,35 ± 0,30).

**Con los pros.** Quien va por delante en el 15:00 ha tomado el 61,1 ± 0,3 % de las placas; aquí, el 61,2 % en el real y el 60,0 % en el control.

La prueba lee 4.000 partidas por pool (antes 600, con 1,8 puntos de error; ahora 0,7), y K1 sale en el informe de calibración, que hasta ahora no lo mostraba.

### K27 en el control (#2028)

Con las [placas de antes del 15:00](45-variedad-de-eventos.md#placas-antes-del-1500-2028), K27 (partidas con una racha de 5 o más, mínimo 71,6 %) sale en dos de los tres bloques del CI del pool de control: 73,4, **71,4** y **71,6** (antes 72,9, 71,8 y 72,5). **Se mete y se anota** (decisión del usuario, 27-12). No cambian ni la banda ni la partida.

| Control, 32.000 partidas por versión (semillas 560.000 a 591.999) | Antes (85) | Ahora (86) | Diferencia |
| --- | ---: | ---: | ---: |
| Racha de 5 o más (%) | 72,18 | 72,08 | −0,10 ± 0,18 |
| Racha de 7 o más (%) | 31,52 | 31,50 | −0,02 ± 0,19 |

El cambio no la mueve. La fila está a medio punto de su mínimo y un bloque de 4.000 tiene un error de 0,7, así que uno de cada cuatro bloques, más o menos, sale por azar con cualquiera de las dos versiones. En los otros tres pools está dentro.

### K31, la presión de línea del mid (#2073)

K31 mide cuántas victorias más da a su equipo un mid con Presión de línea 80 en vez de 40, con todo lo demás igual. El máximo sube **de 5 a 6 puntos** (decisión del usuario, 27-12). La partida no cambia por esto. El 5 era un límite de diseño, no una cuenta de los pros.

| Mismas semillas, 32.000 parejas | Victorias de más (puntos) |
| --- | ---: |
| Antes de #2073 (86) | 5,31 ± 0,14 |
| Con #2073 (87) | 5,67 ± 0,15 |

El paso la sube 0,36 ± 0,16. La prueba lee 12.000 parejas (antes 4.000, con 0,4 puntos de error; ahora 0,23) y da 5,54. Suma unos 145 s de CPU al grupo lento. La fila sale en el informe de calibración, que hasta ahora no la mostraba, con 12.000 parejas por bloque: 5,5, 6,0 y 5,8. El segundo queda fuera por centésimas. Con una media de 5,7 y ese error, alrededor de uno de cada diez bloques pasa de 6 por azar.

### Cerrar la partida y el primer barón (#2073)

`SIM_VERSION` 87. Sin migración. El equipo del primer barón ganaba menos que en el pro (80 %; los pros, 85,5) y llegaba a él con menos oro. La causa estaba en lo que se hacía con la ventaja: las torres interiores sin barón caían de más con los defensores vivos y de menos con ventaja, y quien ganaba una pelea tarde casi nunca iba a acabar la partida.

**Qué cambia.** Cada cifra sale de las 1.721 timelines pro (`pro-leads.json`):

1. **Torres interiores sin barón** (`innerTowerChance`): cada una cae al ritmo de su tramo (15:00, 20:00, 25:00 y 30:00), con ventaja de vivos y sin ella.
2. **Primer inhibidor con ventaja y sin barón** (`firstInhibitorChance`): por minuto, según las calles abiertas. Antes eran tantas veces como tras una pelea.
3. **Acabar tras una pelea** (`closing.ts`): desde el 25:00, quien la gana con dos vivos más y la base cerrada decide una vez si va a por el nexo. Cuentan las calles abiertas, los vivos, el minuto y el tiempo que le queda al tercer caído: cada segundo por encima de 40 multiplica las opciones por 1,065. Si va, toma lo que quede de una calle y el nexo, a los tiempos medianos de los pros.
4. **Defensores que caen en ese camino** (`nexus-defence.ts`): al caer la primera torre del nexo, la tire quien la tire, mueren tantos como en el pro, según cuántos había para defender. Con uno, cae el 57 %; con dos, 1,4 de media, y con tres, 2,1. Son bajas como las de una persecución: mismas víctimas, asesinos, asistencias, oro y rachas.
5. **Primer barón tras una pelea** (`byWinnersGold`): cada 1 % de oro de ventaja multiplica por 1,07 las opciones de ir.
6. **Barón tras una baja suelta** (`pick-baron.ts`): el lado que la hace y queda con más vivos decide una vez por cada baja, como tras una pelea. Cuentan el tramo, su oro (cada 1 % multiplica las opciones por 1,20 en el primer barón y por 1,09 en los siguientes) y si el muerto es el jungla rival (por 2,71). Llega a él cuando llegan los pros, aunque el rival ya esté igualado. Antes era un ritmo por minuto mientras durase la ventaja, y se quedaba corto.

   **De qué jugada es cada barón** (`choices.ts` y, en los pros, `timeline-baron-takes.ts`): una pelea o una baja suelta que, con el barón vivo, deja a su lado con más vivos es una decisión y dura 60 s. Una baja suelta en ese minuto de una pelea así es parte de ella. El barón es de la última decisión abierta, y sin ninguna es un barón tranquilo. Cada uno cuenta una vez: de los 2.402 de los pros, 1.161 salen de una pelea, 392 de una baja suelta y 776 son tranquilos; los otros 73 no entran en ningún ritmo (59 los toma el rival de quien decidió y 14 caen con la base abierta).
7. **Los dos defectos de [#2069](#el-oro-en-los-barones-2069):** el barón ya nunca resta en una pelea a quien va muy por delante (`HELD.points` o lo que su oro deja de sumar, lo mayor), y el anciano pasa de 200.000 puntos a los que dan su efecto en el pro (0,776 en logit; tres de cada cuatro barones).

**Por qué el tiempo y los defensores.** Con las otras cinco piezas, la banda K21 «el perdedor acaba con tres caídos o más» se salía: real, 77,9 / 77,3 / 76,4 → 68,7 / 68,0 / 66,5 % en los tres bloques del CI; los otros pools, de unos 75,5 a entre 65 y 67 (mínimo 69,1; pros, 79,1). No se ajustó nada a esa banda. Al buscar la causa aparecieron dos cosas que los pros hacen y la simulación no:

- **Eligen por el tiempo.** Con tres caídos o más, cada 10 s que le quedan al tercero suman 0,63 ± 0,09 (logit): 0,59 en LCK y LEC y 0,69 en el resto. Aquí sumaban 0,08.
- **Matan a quien vuelve.** En los pros mueren 0,81 defensores entre la pelea y el nexo; aquí, 0,26.

**De dónde sale cada constante.** La regla pone el ritmo pro entre lo que la simulación saca de él, medido una vez en semillas ya gastadas y corregido una vez como mucho. Las del barón se midieron de nuevo en 404.000 a 419.999 con la definición única y se comprobaron en 420.000 a 435.999, sin corregir nada. Los defensores no necesitan ninguna.

**Lo que mueven las dos últimas piezas** (semillas ya gastadas, mismas partidas; «antes» es el paso con las otras cinco):

| Medida | Pros | Antes | Ahora |
| --- | ---: | ---: | ---: |
| El perdedor acaba con tres caídos o más, todas las partidas (%) | 80,9 | 69,0 | 78,3 y 78,0 |
| Lo mismo, al acabar con la base cerrada (%) | 79,8 ± 1,5 | 59,4 | 81,2 y 80,7 |
| Defensores muertos entre la pelea y el nexo | 0,81 | 0,26 | 0,83 y 0,81 |
| Muertes por partida | 28,3 ± 0,2 | 28,0 y 28,2 | 28,4 y 28,6 |

Dos cifras por celda: semillas 404.000 a 411.999 y 412.000 a 419.999, del pool real. El reparto de muertes por posición no se mueve más de 0,1 puntos.

**Las rachas suben hacia los pros.** K27 (racha de cinco o más, pool de control) pasa de 72,11 a 73,79 % (+1,68 ± 0,19; pros, 80,2) en 32.000 partidas contra #2028, y los ocho bloques quedan por encima del mínimo (71,6). De siete o más, de 30,9 a 32,7 %.

**El favorito no gana más.** K1 (un lado con 10 puntos más en todo) contra #2028, 12.000 partidas por pool con las mismas semillas: control +0,14, empaquetado −0,01, real +0,05 y campeones reales −0,03, todos ± 0,27. Los límites son los de [K1](#k1-el-favorito-sin-el-freno-de-las-placas-2028).

Las cifras de los tres párrafos anteriores son de la primera versión del paso; las de la final, en la confirmación.

**Confirmación.** Semillas 644.000 a 675.999, sin usar hasta ahora: 32.000 partidas del pool real por versión, contra la 86 final:

| Medida | Pros | 86 | 87 |
| --- | ---: | ---: | ---: |
| Primer inhibidor sin barón, ritmo frente al pro, con 1, 2 y 3 calles abiertas | 1 | 1,16 / 1,60 / 1,77 | 1,06 / 1,20 / 1,10 |
| Interiores con los defensores vivos, frente al pro, por tramo | 1 | 0,90 / 1,35 / 1,74 / 1,00 | 1,02 / 1,00 / 1,03 / 1,03 |
| Interiores con ventaja, frente al pro, por tramo | 1 | 0,61 / 0,78 / 1,42 / 1,51 | 0,99 / 1,08 / 1,02 / 1,13 |
| Peleas que acaban la partida en 60 s, con la base cerrada (%) | 32,6 | 27,9 | 31,2 |
| Lo mismo, con tres calles abiertas (%) | 69,5 | 52,1 | 67,3 |
| Cuánto pesan 10 s más del tercer caído (logit) | 0,63 ± 0,09 | 0,67 | 0,70 ± 0,02 |
| Defensores muertos por cierre | 0,81 | 0,26 | 0,87 |
| Primer barón tras una pelea, por cada 1 % de oro | × 1,07 | × 1,03 | × 1,07 |
| Barón tras una baja suelta si el muerto es el jungla (opciones) | × 2,71 | × 1,09 | × 2,94 |
| Gana la partida quien toma el primer barón (%) | 85,5 ± 0,9 | 82,5 | 84,0 |
| Partidas con dos barones o más (%) | 36,1 ± 1,2 | 36,3 | 35,0 |
| Partidas sin barón (%) | 4,1 ± 0,5 | 6,6 | 7,6 |
| El segundo barón es del equipo del primero (%) | 73,1 ± 1,8 | 73,5 | 74,2 |
| Minutos de media | 32,7 | 32,1 | 32,0 |
| Muertes por partida | 28,3 ± 0,2 | 28,1 | 28,2 |

- **Los inhibidores con dos y tres calles** quedan un 20 y un 10 % por encima. Los pros solo tienen 77 y 74 casos, con un error del 12 %, así que no se distingue del azar. Lo mismo vale para las interiores con ventaja desde el 30:00, un 13 % por encima con un 7 % de error en los pros.
- **Bandas, en los cuatro pools** (ocho bloques de 4.000 en cada uno): ninguna fila sale en control, real ni campeones reales. En empaquetado, K4 (remontadas, máximo 15 %) sale en dos bloques, con 15,3 y 15,1, y vuelve en otro donde la 86 daba 15,3. La media de los ocho no se mueve: 13,9 y 13,8.
- **K27**, racha de cinco o más: control 72,6 → 73,4, empaquetado 73,9 → 74,7, real 78,1 → 79,0 y campeones reales 75,0 → 76,5 (pros, 80,2). Ningún bloque queda bajo el mínimo.
- **K21, «tres caídos o más»:** 76,0 en control, 76,1 en empaquetado, 76,6 en real y 76,0 en campeones reales. Ningún bloque sale.
- **K1, 12.000 partidas por pool:** control 74,5 → 74,5, empaquetado 74,6 → 74,3, real 71,0 → 71,5 y campeones reales 74,5 → 74,5 (± 0,3).

**Calibración del CI** (bloques 0, 4.000 y 8.000): sale una fila nueva, [K31](#k31-la-presión-de-línea-del-mid-2073) en un bloque, con 6,0. K27 del control, que en la 86 salía en dos bloques, está dentro en los tres. Sigue fuera, como en la 86, el cruce K9 de tempo contra scaling al principio, en un bloque.

**Barón tras una baja suelta (K35).** La primera versión de este paso lo dejaba en 16,4 de cada 100 bajas sueltas (pros, 20,5; mínimo, unos 16,7). El ritmo por minuto no daba los barones que los pros toman tras otra muerte o ya igualados: 6,5 de cada 100; aquí, 2,2. Con una decisión por baja (32.000 partidas del pool real por versión, las de la confirmación, y ya con la definición única):

| Medida | Pros | Ritmo por minuto (86) | Una decisión (87) |
| --- | ---: | ---: | ---: |
| Barones por cada 100 bajas sueltas | 23,6 ± 0,9 | 21,4 | 22,6 |
| Primer barón, con el jungla rival muerto | 38,0 ± 2,4 | 18,7 | 30,6 |
| Los siguientes, con el jungla rival muerto | 51,6 ± 5,2 | 36,1 | 54,6 |
| Segundos hasta el barón, de media | 32,0 | 23,1 | 28,4 |

**Lo que encontró la revisión.** Nueve puntos; cada uno, con un test que fallaba antes de arreglarlo. Partidas de cada 1.000 en las que pasaba:

| Defecto | Partidas |
| --- | ---: |
| La decisión del barón se releía con el oro nuevo y un «no» pasaba a «sí» | 10 |
| Los motivos del barón se miraban al caer y no al decidir | 13 |
| Atacantes ocupados en otra baja contaban como muertos y su ventana se cerraba | 33 |
| Los defensores del nexo se contaban al caer la segunda torre si un empuje tiró la primera | 4 |
| La opción de disputar un foso pasaba del 100 % (sin efecto: ya era segura) | 53 |
| La ayuda del barón en los empujes acababa hasta un minuto antes que su presión | 351 |
| Dos jugadas con varias bajas en el mismo segundo usaban los mismos tiempos | 1 |
| La baja en el nexo y la torre contaban dos veces lo gastado | 123 |

El noveno era un caso de test que no entraba en su rama. La ayuda del barón pedía volver a medir lo que rinde un empuje a una interior (`BARON_INNER_GOT` y `AFTER_FIGHT_GOT`), en 16.000 partidas, y se comprobó en otras 16.000: 0,34 interiores por minuto expuesta (pros, 0,33) y, tras una pelea, 79, 52 y 18 % según las calles abiertas (pros, 79, 52 y 18). Por minuto tras el barón: 0,34 / 0,34 / 0,36 / 0,30; pros, 0,12 / 0,36 / 0,37 / 0,28. En el del propio barón siguen cayendo de más.

**Lo que encontró la última revisión**, con el mismo criterio:

| Defecto | Partidas |
| --- | ---: |
| Una baja suelta que podía dar barón no llegaba a decidir, porque otra jugada tenía su ventana | 76 |
| Una baja suelta seguía dando barón aunque acabara en una pelea que no gana nadie | 40 |
| Los defensores del nexo no caían si la primera torre no la tiraba quien cerraba | 32 |
| La ayuda del barón en los empujes no contaba en su último segundo | 350 |
| La opción de un empuje pasaba del 100 % (sin efecto: ya era segura) | 170 |

En los datos de los pros, seis barones contaban en dos ritmos y 276 en ninguno; con la definición única, ninguno y 73. En una partida de cada 1.000, dos disputas del mismo segundo comparten tiradas; `main` ya lo hacía y no se toca aquí.

**Queda lejos del pro:** las partidas sin barón (7,6 %; pros, 4,1) y las muertes del que cierra (0,01 por cierre; pros, 0,17). El peso del alma en las peleas va en [#2155](https://github.com/nbfrodri/riftlegends/issues/2155).

### El oro pesa menos antes del 20:00 (#1301)

Decisión del usuario del 29-12: corregir la ventaja de equipo al 15:00 en este paso. Con el oro real, los cinco roles iban por delante a la vez demasiado a menudo, y el equipo que iba ganando sacaba 2.302 de mediana (pros, 1.611).

**La causa.** #1926 midió cuánto pesa el oro en los pros **desde el 15:00** y la simulación lo aplicaba desde el primer minuto. Medido por tramos con el mismo método (oro de la última marca de cinco minutos, sin el nivel de los equipos; 1.579 partidas), antes del 20:00 pesa más o menos la mitad:

| Disputa, en millones de puntos | En uso (desde el 15:00) | Del 5:00 al 15:00 | Del 15:00 al 20:00 | Desde el 20:00 |
| --- | ---: | ---: | ---: | ---: |
| Pelea | 57,0 | 24,9 ± 3,2 | 33,2 ± 4,3 | 62,3 ± 2,2 |
| Asedio y estructuras | 49,3 | 25,9 ± 1,0 | 31,8 ± 1,3 | 56,0 ± 1,2 |
| Objetivo | 61,9 | 24,4 ± 2,2 | 49,6 ± 4,5 | 65,2 ± 2,2 |
| Baja suelta (línea y jungla usan 10) | 10 | 13,6 ± 2,7 | 12,7 ± 2,6 | 26,1 ± 1,8 |

**La regla.** `EARLY_WEIGHT` (`contests/gold.ts`) da a la pelea, al asedio y al objetivo la parte que toca de su peso: hasta el 15:00, el 43,7, el 52,5 y el 39,4 %; hasta el 20:00, el 58,2, el 64,5 y el 80,1 %. No cambian la línea ni la jungla, ni nada desde el 20:00. Las cifras salen de los pros, no de una banda. Lo de después del 20:00, algo corto, no se toca: es lo que aprobó el usuario en #1926.

**Cómo se repite.** `pnpm data:timelines` lo mide (`goldWeights`, en `tools/data-pipeline/timeline-gold-weight.ts`) y lo deja en `pro-gold.json`, que el núcleo no lee. Es una regresión logística de si el azul se lleva cada disputa, con tres términos: una constante, la ventaja de oro en % de lo que tienen los dos y el nivel de los equipos (sus victorias en su liga sin contar esa serie).

- **Se mide desde el 5:00**, la primera marca de oro, y se aplica **desde el 0:00**: antes del 5:00 no hay dato.
- **Partidas.** Las seis cifras salen de 1.579, en las que el oro final y la duración decían qué equipos jugaban. El pipeline los busca por el id de la partida y encuentra 1.703. Con las mismas 1.579 da las seis cifras exactas; con las 1.703, casi las mismas, y no se cambian:

| Parte de su peso (%) | Hasta el 15:00: en uso | Con 1.703 | Hasta el 20:00: en uso | Con 1.703 |
| --- | ---: | ---: | ---: | ---: |
| Pelea | 43,7 | 43,0 | 58,2 | 59,6 |
| Asedio | 52,5 | 51,9 | 64,5 | 65,2 |
| Objetivo | 39,4 | 40,2 | 80,1 | 82,0 |

**Lo que no lo causa.** El nivel de los equipos explica el 12 % de la ventaja en la simulación con equipos de la misma liga y del 9 al 12 % en los pros. Ir con uno más en pie, la forma y la presión de línea mueven cada una alrededor de un 2 %.

**Resultado al 15:00** (16.000 partidas del pool real, 1.030.000 a 1.045.999). La meta, escrita antes de medir: mediana y P90 a un 20 % o menos de los pros entre equipos de la misma liga, como juegan ellos.

| Ventaja del equipo | Pros | `main` (88) | Con el oro real | Ahora | Ahora, misma liga (2.622) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mediana | 1.611 | 1.432 | 2.302 (143 %) | 2.059 (128 %) | 2.090 (**130 %, no llega**) |
| P90 | 4.108 | 3.372 | 5.367 (131 %) | 4.952 (121 %) | 4.888 (119 %) |

**Lo que quedaba** (parte, resuelta en [#2186](38-estructuras-economia-y-cierre.md#placas-interiores-y-lo-que-vale-una-baja-2186)). Parte viene de lo que deja de ganar un muerto: aquí pierde todo su oro pasivo, también el de ambiente (20,4 cada 10 segundos en la wiki). Medido: con ese oro mientras está muerto, la mediana bajaría unos 100 de los 450 que sobran, y el P90 unos 240 de 840. El resto parece el farmeo que pierde, sin probar. Que un muerto pierda su oro pasivo es la [decisión 4 de #528](#decisiones-del-usuario-25-11-2026). El cambio con el oro de ambiente, decidido por el usuario el 29-12, va en [#2186](https://github.com/nbfrodri/riftlegends/issues/2186).

### Oro real de 26.01: K15 y el barón tras una baja suelta (#1301)

`SIM_VERSION` 89. Bajas, asistencias, torres e inhibidores pagan lo del parche ([plan 38](38-estructuras-economia-y-cierre.md#oro-real-de-2601-1301-28-12-2026)) y las primeras bajas llegan en los minutos de los pros ([plan 45](45-variedad-de-eventos.md#cuándo-llegan-las-primeras-bajas-1301)). Las ventajas al 15:00 pasan de la mitad de las de los pros a las suyas ([plan 42 §10](42-estadisticas-pro.md#resultado-1301)). Aquí, las dos cosas que hubo que volver a ajustar.

**`POWER` (K15), reajustado** (decisión del usuario del 28-12). El oro nuevo cambia lo que vale una ventaja temprana. Se aplicó la [regla de #1926](#el-oro-pesa-según-la-disputa-y-quien-queda-con-más-vivos-caza-1926), con el desempate de #2005, en nueve bloques de 1.000 partidas por lado (de 790.000 a 820.000), ya con el [oro más ligero antes del 20:00](#el-oro-pesa-menos-antes-del-2000-1301). La suma temprana más baja que pasa es 35:

| `early` | `mid` | `late` | Temprana–media | Media–tardía | Temprana–tardía | Minutos | Desgaste temprana–media / temprana–tardía | Pasa |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 10 y 20 (suma 30) | 25 | 40 | 47,2 | 50,3 | 48,8 | 2,36 | 6,7 / 6,2 | No, cruce y minutos |
| **15 y 20** | **25** | **45** | **49,8** | **48,7** | **49,7** | **2,52** | **6,8 / 6,3** | **Sí, elegido** |
| 10 y 25 | 25 | 45 | 50,1 | 48,7 | 49,7 | 2,66 | 6,9 / 6,3 | Sí, pero iguala al medio |
| 10 y 25 | 25 | 40 | 50,1 | 50,3 | 51,4 | 2,60 | 6,9 / 6,2 | Sí |
| 10 y 25 (antes del peso ligero) | 30 | 45 | 47,2 | 51,4 | 49,7 | 2,66 | 6,7 / 6,3 | No, cruce |

- **Lo que se probó con el código final:** sumas de 30 y 35. Las de 40 solo contaban si no pasaba ninguna de esas.
- **El empate.** 10 y 25 y 15 y 20 empatan en el criterio de la regla, el peor cruce (48,7), y en el siguiente. En el tercero va delante 10 y 25 (a 0,11 puntos del 50 %, frente a 0,22), una diferencia dentro del ruido.
- **Primero se construyó 10 y 25.** Cumplía en 0, 4.000 y 8.000. En su confirmación (1.010.000, 1.014.000, 1.018.000 y 1.022.000) cumplía todo salvo un desgaste de 4,9 (mínimo 5) en el 1.010.000. Se descartó después, por un test: con 25 en la fase media, un campeón temprano nunca iría por detrás de uno medio, y eso rompe lo que guarda el test de #1905: desde el 14:00 manda el medio. Se queda 15 y 20.
- **En las semillas del test y del CI** (0, 4.000 y 8.000), que fueron un límite al elegir y no una muestra sin estrenar: cruces de 48,2 a 50,1, de 2,4 a 2,9 minutos (mínimo 2) y desgaste de 5,7 a 8,4 (mínimo 5).
- **Confirmación**, una vez, en 1.030.000, 1.034.000, 1.038.000 y 1.042.000: cruces de 48,0 a 51,2, de 2,3 a 3,1 minutos y desgaste de 5,6 a 7,8, salvo en el 1.042.000, donde temprana contra tardía da **4,4, fuera**. Un bloque de 1.000 tiene un error de 0,7 a 0,9 puntos.

**`PICK_GOT` (K35), contado otra vez y sin cambios** (decisión del usuario del 28-12: contarlo con su método). En 16.000 partidas (850.000 a 865.999), el primer barón tras una baja suelta sale 0,997 ± 0,018 veces lo que tomarían los pros con ese oro, esos minutos y esos junglas, y los siguientes, 1,035 ± 0,031. Los dos quedan a menos de dos errores.

**Cuándo se mira el oro.** Los pros van a por ese barón 1,20 veces más por cada 1 % de oro, contado con la **última marca de cinco minutos** de su timeline, que no incluye la baja ni lo que llevó a ella. El juego lo leía en el momento, con esa baja ya cobrada, y el oro nuevo de una baja triplicaba el error. Ahora lee también la última marca (`goldMark`). Las peleas no cambian.

**K35 tras una baja suelta** (pros, 20,5 barones por cada 100; el test admite 4 errores). La cuenta del barón era la de los pros, pero no la ventaja de oro con la que se hacía. Comprobado: con la ventaja del cazador reducida a la de los pros, y nada más, bajaba a 21,6 y 20,8. Al corregir la ventaja vuelve a su banda en los siete bloques:

| Barones por cada 100 (errores) | 0 | 4.000 | 8.000 | 1.030.000 | 1.034.000 | 1.038.000 | 1.042.000 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Con el oro pesando igual toda la partida | 25,3 (4,75), fuera | 24,0 (3,48) | 23,9 (3,38) | | | | |
| Ahora | 23,6 (3,13) | 22,5 (1,97) | 22,6 (2,16) | 22,7 (2,23) | 22,2 (1,73) | 24,1 (3,55) | 22,6 (2,11) |

**Torres exteriores sin ventaja, contadas otra vez.** `OUTER_GOT` es lo que la simulación saca de cada empuje a una exterior ([#2005](#barones-torres-exteriores-y-peleas-2005)). Contado con su método en 16.000 partidas (850.000 a 865.999): de 802, 479 y 272 a 771, 427 y 208. El segundo valor se contó dos veces, porque con el peso ligero las ventajas son menores y con 401 caían 0,114 por minuto. Con los valores finales caen 0,108, 0,108 y 0,075 (pros, 0,105, 0,107 y 0,074).

| Banda (4.000 partidas, pool real) | Límite (pros) | Antes, bloque 0 | Ahora, bloque 0 | Ahora, 1.046.000 |
| --- | --- | ---: | ---: | ---: |
| K74 oro que suma del 20 al 25 | 1.224 a 2.060 (1.642) | 1.554 | 1.325 | 1.342 |
| K74 gana quien va 3.000 a 5.000 por delante (%) | 78,0 a 88,9 (83,5) | 84,4 | 80,3 | 81,2 |
| K16 ventaja del ganador, mediana | 7.500 a 13.000 | 12.296 | 11.022 | 11.096 |
| K16 ventaja del ganador, P90 | hasta 20.000 | 18.156 | 18.155 | 18.284 |
| K16 ganadores por detrás en oro (%) | hasta 5 | 1,0 | 2,9 | 2,8 |
| K4 remontadas de 3.000 o más en el 20 (%) | 7 a 15 | 11,4 | 12,1 | 12,0 |
| K15 temprano contra medio (%) | 45 a 55 | 52,3 | 49,0 | 50,3 |
| K15 medio contra tardío (%) | 45 a 55 | 50,5 | 49,4 | 47,4 |
| K15 temprano contra tardío (%) | 45 a 55 | 52,6 | 50,1 | 49,7 |
| K15 caída, temprano contra tardío (pp) | al menos 5 | 7,3 | 5,9 | 6,0 |
| K15 minutos entre medianas | al menos 2 | 3,05 | 2,50 | 2,42 |
| K1 +10 de nivel, pool real (%) | 60 a 75 | 71,7 | 71,0 | 70,2 |
| K31 presión de línea (pp) | 1 a 6 | 5,5 | 4,0 | 4,0 |
| K27 rachas de 7 o más (%) | 30,0 a 45,5 (39,1) | 38,7 | 39,2 | 40,0 |
| K35 partidas con alma (%) | 39,8 a 55,8 (47,8) | 50,6 | 49,2 | 48,9 |

**K5 queda más justo.** En 24.000 partidas iguales, el azul baja de 51,3 a 50,8 % en el pool real y de 51,5 a 50,9 en el empaquetado (mínimo 50). Cumple en los cuatro pools de los bloques 0, 4.000 y 8.000 (50,0 en el real del 0) y sale en uno del 1.046.000: 49,7. `blueSide` no se ha tocado: su reajuste, decidido por el usuario el 29-12, va en [#2186](https://github.com/nbfrodri/riftlegends/issues/2186).

**El oro por nivel de la víctima** (decisión del usuario del 29-12) mantiene K74 en su banda: el oro que suma quien va por delante da de 1.301 a 1.610 en siete bloques (mínimo 1.224). Con 300 y 150 fijos salía en cuatro de ocho.

**Una definitiva o un hechizo se gasta una sola vez.** Dos sucesos del mismo minuto podían gastar lo mismo: un roam tras la baja que lo trae, el empuje tras un asedio del nexo y la caída de los últimos defensores. Pasaba en el 18 % de las partidas, también en `main`. Ahora cada uno ve lo que gastó el anterior (`withPlayersOf`).

### Oro de placas, muertos y precio de la víctima: `blueSide` (#2186)

El oro que cambia está en el [plan 38](38-estructuras-economia-y-cierre.md#placas-interiores-y-lo-que-vale-una-baja-2186).

**Regla para `blueSide`, escrita antes de medir** (30-12). La de #1926 y #2005 solo miraba el máximo de K5 y dejó el mínimo al borde. Ahora mira los dos:

1. Se prueban múltiplos de 10.000, con el oro nuevo ya puesto y sin mover nada más.
2. Se miden los cuatro pools en tres bloques sin usar (2.100.000, 2.104.000 y 2.108.000), 12.000 partidas por pool y valor.
3. Pasa el valor que deja los cuatro pools entre 50,8 y 53,2 %: a un error típico de un bloque (0,8) de los límites de K5, que no cambian (50 y 54).
4. Si pasan varios, el que deja la media de los cuatro más cerca de 52 %, el centro. A igualdad, el más cercano a 20.000.
5. Se confirma una vez en 0, 4.000, 8.000 y en dos bloques sin usar (2.120.000 y 2.124.000). Si no pasa ninguno, o la confirmación falla, se para y se pregunta.

**Resultado: `blueSide` se queda en 20.000.** El oro nuevo ya aleja K5 del mínimo, y la regla elige el valor que había. K5 en los bloques del ajuste:

| `blueSide` | Control | Empaquetado | Campeones reales | Real | Media | Pasa |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 10.000 | 52,10 | 51,54 | 51,44 | 51,77 | 51,71 | Sí |
| **20.000** | **52,38** | **51,82** | **51,72** | **51,94** | **51,97** | **Sí, elegido** |
| 30.000 | 52,72 | 52,05 | 52,00 | 52,26 | 52,26 | Sí |

- **Confirmación** (0, 4.000, 8.000, 2.120.000 y 2.124.000): de 50,1 a 53,4, dentro de 50 a 54 en los 20 casos.
- **Repetida con el código final**, tras #2247 y sin los 50 de la baja en solitario: de 50,0 a 53,5, también los 20 dentro. La elección no se repite.
- **El pool real del bloque 0 queda en el mínimo exacto:** 2.000 de 4.000. Es ese bloque: los otros cuatro dan de 50,5 a 52,3, y los cinco juntos, 51,1. Con esa media, un bloque nuevo saldría por debajo de 50 unas 8 veces de cada 100, así que otro cambio de la simulación puede sacarlo.

### K4 con más partidas (#2186)

**Decisión del usuario (01-01-2027).** El límite no cambia, del 7 al 15 %. Cambia con cuántas partidas se juzga:

- **Tests:** los cuatro pools leen K4 en las 4.000 partidas que ya juegan. Antes, solo el real (#2022); los otros tres usaban 1.000. No se juega ninguna de más.
- **Informe de calibración:** los bloques se juzgan juntos, como K18. Cada uno imprime cuántas partidas tuvieron 3.000 de oro de diferencia en el minuto 20 y cuántas remontadas hubo; el veredicto sale de la suma.

**Por qué.** De 1.000 partidas, unas 420 llegan a esa diferencia: el error típico es de 1,7 puntos. El CI de #2186 falló con un 15,13 % en campeones reales, que con 4.000 da 14,7. Las cifras de #2186, en %:

| Pool | Bloque 0 | Bloque 4.000 | Bloque 8.000 | Los tres juntos |
| --- | ---: | ---: | ---: | ---: |
| Control | 14,5 | 14,6 | 12,9 | 14,00 |
| Empaquetado | 14,0 | 14,3 | 14,6 | 14,28 |
| Campeones reales | 14,7 | 14,7 | 13,3 | 14,25 |
| Real | 12,5 | 10,0 | 11,9 | 11,45 |

**Queda pendiente** por qué los tres pools de equipos iguales remontan más que los pros (unos 14 frente a 10,1). Va en un issue aparte.

### Víctimas de la línea inferior por rol (#410, 09-12-2026)

En la línea inferior la víctima ya no es siempre el ADC: muere el ADC o el apoyo del perdedor, entre los vivos, con el peso de sus muertes pro en la fase de líneas. Vale para la disputa de línea y para el gank al bot.

| Pieza | Valor |
| --- | --- |
| Pesos | ADC 2.271 y apoyo 2.589: sus muertes pro antes del 14:00 (Leaguepedia, 1.721 timelines de Riot de 2026). El apoyo muere en el 53 % de las bajas. En toda la partida el reparto es casi el mismo (12.538 y 14.451, 4.756 equipos) |
| Quién puede morir | Solo un vivo. Con el ADC muerto puede morir el apoyo; antes no había baja |
| Azar | Ámbito nuevo `matchVictim = 12` (semilla, game, minuto, disputa, evento y baja). Las tiradas de la disputa y de la atribución no cambian |
| Banda K6 de muertes | Cuota media de las muertes del equipo por rol a 3,5 pp o menos del pro, como la de bajas. Pro (4.756 equipos de 2026): top 20,25, jungla 21,28, mid 18,68, ADC 18,43, apoyo 21,35 |
| Nota | Todas las referencias (el 60) refijadas con el método de #348 (800 partidas de los pools real y de control), decisión del usuario del 09-12, sobre la base de entonces (`SIM_VERSION` 36); ver la tabla de abajo. Sobre #1197 no se refijan: K8 se cumple y no se ajusta a una semilla (decisión del usuario del 10-12). La visión conserva la media pro (decisión del 25-11) |
| Versión | `SIM_VERSION` 43, en el mismo PR que #1197 (decisión del usuario del 10-12: #1197 sola rompía K8 en el pool real) |

**Cuota de muertes por rol** (1.000 partidas, bloque 0; control / packaged / real-champions / real; pro entre paréntesis). Antes es #1197 sola:

| Rol | Antes | Después |
| --- | --- | --- |
| ADC (18,43) | 24,5 / 24,8 / 24,6 / 24,4 | 18,8 / 19,1 / 19,0 / 18,9 |
| Apoyo (21,35) | 13,0 / 13,1 / 13,3 / 13,5 | 18,9 / 19,0 / 19,1 / 19,1 |
| Top (20,25) | 25,1 / 24,4 / 24,2 / 24,2 | 25,0 / 24,4 / 24,2 / 24,2 |
| Jungla (21,28) | 13,3 / 13,5 / 13,6 / 13,8 | 13,3 / 13,4 / 13,6 / 13,8 |
| Mid (18,68) | 24,1 / 24,2 / 24,2 / 24,1 | 24,0 / 24,1 / 24,2 / 24,1 |

**Cerrado en #1227.** Top, jungla y mid quedaban fuera de la banda de muertes: el jungla solo moría en peleas, donde las víctimas se sorteaban por igual, y top y mid además en su duelo y en los ganks. Ver [Víctimas de peleas y ganks por rol](#víctimas-de-peleas-y-ganks-por-rol-1227-10-12-2026).

**Referencias de la nota** (método de #348: la media de la simulación puntúa 60 en cada métrica; 800 partidas de los pools real y de control; medidas sobre la base de `SIM_VERSION` 36). Las de muertes del apoyo y la jungla seguían en lo que se moría en #348 (1,1 por 30 min; hoy 2,55 y 1,81). #1132 rehace las de daño en otra rama:

| Rol | Métrica | Antes | Después |
| --- | --- | ---: | ---: |
| Top | Daño | 2.215 | 2.252 |
| Top | Presión | 4.675 | 4.479 |
| Top | Muertes | 325 | 427 |
| Jungla | KP | 6.490 | 6.683 |
| Jungla | Objetivos | 4.600 | 4.472 |
| Jungla | Muertes | 105 | 196 |
| Mid | Daño | 2.425 | 2.430 |
| Mid | Bajas | 1.789 | 1.780 |
| Mid | Muertes | 315 | 415 |
| ADC | Daño | 2.615 | 2.614 |
| ADC | Bajas | 2.598 | 2.636 |
| ADC | Muertes | 300 | 269 |
| Apoyo | KP | 6.630 | 6.270 |
| Apoyo | Asistencias | 565 | 817 |
| Apoyo | Muertes | 110 | 338 |

**K8** (1.000 partidas, bloque 0; nota media de top / jungla / mid / ADC / apoyo; distancia, límite 5). Antes es #1197 sola, con las referencias de `main`; en `main` los cuatro pools cumplen, y #1197 sola deja el real en 5,1 (fallo):

| Pool | Antes | Después |
| --- | --- | --- |
| control | 58,8 / 57,0 / 58,4 / 57,1 / 57,1 (1,9) | 61,0 / 58,5 / 60,6 / 59,5 / 58,1 (2,8) |
| packaged | 57,2 / 57,8 / 56,4 / 59,1 / 57,4 (2,7) | 59,3 / 59,4 / 58,5 / 61,5 / 58,3 (3,1) |
| real-champions | 56,6 / 57,6 / 57,9 / 59,0 / 57,6 (2,4) | 58,7 / 59,1 / 60,0 / 61,4 / 58,6 (2,8) |
| real | 56,1 / 58,4 / 57,3 / 58,6 / 61,2 (5,1) | 58,2 / 59,9 / 59,4 / 61,0 / 62,3 (4,1) |

**Calibración en tres bloques** (4.000 partidas por pool; semillas 0, 4.000 y 8.000; #1197 sola frente a #1197 con #410; [run](https://github.com/nbfrodri/riftlegends/actions/runs/48544054676)). Mismo veredicto en cada banda salvo:

- **K6 cuota de bajas del mid, P90, pool control:** de 6,3 a 6,6 en el bloque 0 y de 5,5 a 6,6 en el 8.000 (límite 6,5). Es el informe de 4.000 partidas; el test, con 1.000, pasa. `main` antes de #1197 ya daba 6,6 en el bloque 0. Aceptado por el usuario el 10-12 sin tocar la banda; el reparto por rol es de [#1227](https://github.com/nbfrodri/riftlegends/issues/1227).
- **K9 tempo contra escalado** (fila sin banda, informe de 300 pares): vuelve de −0,17 a 0,00 en el bloque 0.

**Las dos juntas frente a `main`** (`SIM_VERSION` 43; [run](https://github.com/nbfrodri/riftlegends/actions/runs/48552534496)): K35 anciano entra en banda en los cuatro pools y los tres bloques (13,3–15,2 %); K35 alma sale (35,3–38,7 %, fallo esperado hasta #911); el P90 de K16 vuelve a la banda en los tres casos de pool y bloque que estaban fuera, salvo el pool real (#1192); K6 cuota de bajas del mid P90, control, sale en el bloque 8.000 (6,6, aceptado arriba). K8 en local, bloque 0: los cuatro pools cumplen. El resto, igual.

**K6 cuota de bajas de la jungla, P10, con 4.000 partidas** (decisión del usuario del 10-12, como la participación del top P10 en #905): con #1197, en el pool packaged y 1.000 partidas, el P10 cae en un escalón de 1/13 de las bajas del equipo (7,69 frente al límite de 7,5); con las 4.000 da de 6,7 a 7,1 en los tres bloques. El límite no cambia; solo la muestra, que crece.

**K18 quién hace los pentakills, con 12.000 partidas** (decisión del usuario del 10-12, misma regla): hay unos 70 pentakills por 4.000 partidas, así que la cuota del ADC tiene un error típico de unos 6 puntos y las semillas decidían su veredicto cerca de 0,5. En el pool control, #1197 la dejaba en 0,486 (35 de 72; `main`, 0,529) y `main` mismo daba 0,452 en el bloque 4.000; con los tres bloques, 0,504 (`main`, 0,516). La cuota del ADC (0,5 a 0,9) y la del apoyo (hasta 0,05) se miden con las 12.000 partidas de los tres bloques. Los pentakills por partida siguen con 4.000. Mismos límites.

**Desde #1378** (decisión del usuario del 10-12): esas 12.000 partidas sumaban unas 48.000 al grupo lento de cada PR (`pentakills.test.ts`, 362 s en el CI). Las dos cuotas pasan al informe de [`calibrate.yml`](../../.github/workflows/calibrate.yml), que ya juega esos tres bloques: cada bloque imprime sus pentakills (total, del ADC y del apoyo) y el resumen y `scripts/calibration-diff.sh` juzgan la suma. Los PR de la cadena `sim:` las comparan con su base como el resto del informe; los tests de cada PR solo comprueban los pentakills por partida.

### Víctimas de peleas y ganks por rol (#1227, 10-12-2026)

En las peleas y los ganks la víctima ya no se sortea por igual: cada rol muere con el peso de sus muertes pro. Cierra la banda de muertes por rol de #410 para top, jungla y mid. Diseño aprobado por el usuario el 09-12; la referencia de muertes, refijada en #1227 (decisión del usuario del 10-12).

| Pieza | Valor |
| --- | --- |
| Gank | Solo cae un laner vivo de la línea atacada. Véase [plan 45, #1567](45-variedad-de-eventos.md) |
| Pelea | Las víctimas, sin repetir, con el peso de las muertes pro desde el 14:00: top 7.689, jungla 8.173, mid 7.120, ADC 6.597 y apoyo 7.653 |
| Duelo de línea | Sin cambios: muere el de la línea (en el bot, el ADC o el apoyo, #410) |
| Azar | El flujo `matchVictim` de #410. El barajado que elegía las víctimas de la pelea se sigue tirando y se descarta, así que las demás tiradas no se mueven |
| Nota | Referencia de muertes (el 60) refijada con el método de #348 sobre esta rama (`SIM_VERSION` 45; 800 partidas de los pools real y de control): top 427 → 372, jungla 196 → 312, mid 415 → 353, ADC 269 → 240 y apoyo 338 → 257. El P10 y el P90 de muertes de la jungla y el apoyo salían de lo que jugaba la simulación en #348; ahora son los pro (4.756 equipos de Leaguepedia): jungla 551 / 72 (antes 393 / 0) y apoyo 542 / 74 (antes 389 / 0). Es una decisión aparte de la referencia, aprobada de forma explícita por el usuario el 10-12. Sin la nueva referencia, K8 fallaba en los cuatro pools (jungla 54,3–55,0, distancia 7,7) |
| Versión | `SIM_VERSION` 45 (`main` + 1) |

**Cuota de muertes por rol** (1.000 partidas, bloque 0; control / packaged / real-champions / real; pro entre paréntesis). Antes es `main` (#410):

| Rol | Antes | Después |
| --- | --- | --- |
| Top (20,25) | 25,0 / 24,4 / 24,2 / 24,2 | 22,4 / 21,7 / 21,5 / 21,5 |
| Jungla (21,28) | 13,3 / 13,4 / 13,6 / 13,8 | 21,0 / 21,3 / 21,2 / 21,2 |
| Mid (18,68) | 24,0 / 24,1 / 24,2 / 24,1 | 21,2 / 21,4 / 21,5 / 21,4 |
| ADC (18,43) | 18,8 / 19,1 / 19,0 / 18,9 | 16,6 / 16,8 / 16,9 / 16,9 |
| Apoyo (21,35) | 18,9 / 19,0 / 19,1 / 19,1 | 18,8 / 18,8 / 18,9 / 18,9 |

Las 12 bandas de muertes de top, jungla y mid pasan a verde y pierden su fallo esperado.

**K8** (1.000 partidas, bloque 0; nota media de top / jungla / mid / ADC / apoyo; distancia, límite 5): control 60,2 / 58,4 / 60,6 / 60,2 / 58,3 (2,3); packaged 59,5 / 59,1 / 58,9 / 62,0 / 58,6 (3,4); campeones reales 58,9 / 59,1 / 60,1 / 62,0 / 59,1 (3,1); real 59,2 / 60,3 / 60,0 / 61,8 / 62,3 (3,1).

**Calibración en tres bloques frente a `main`** (4.000 partidas por pool; semillas 0, 4.000 y 8.000; [run](https://github.com/nbfrodri/riftlegends/actions/runs/48632957785)). Mismo veredicto en cada banda salvo:

| Banda | Pool y bloque | `main` → #1227 | Qué se hace |
| --- | --- | --- | --- |
| K42 media de CS por minuto de la jungla (pro 7,04, ≤ 5 %) | Los cuatro, los tres bloques | 6,74–6,77 → 6,66–6,68 | Fallo esperado hasta [#1389](https://github.com/nbfrodri/riftlegends/issues/1389): el jungla muere como en el pro y pierde los campamentos de esos minutos |
| K16 P90 de la ventaja (≤ 20.000) | Campeones reales, bloques 0 y 4.000 | 19.861 → 20.393 y 19.590 → 20.209 | Fallo esperado hasta [#1390](https://github.com/nbfrodri/riftlegends/issues/1390), junto a #1192 |
| K6 cuota de bajas del mid P90 (≤ 6,5) | Control, bloque 4.000 (en el 8.000 vuelve a la banda, 6,6 → 6,3) | 5,5 → 6,6 | Con 4.000 partidas en el test da 6,56: fallo esperado hasta [#1402](https://github.com/nbfrodri/riftlegends/issues/1402). Es la del 10-12, que #1227 no arregla |
| K6 participación del top P10 (≤ 9) | Real, bloque 4.000 | 8,4 → 9,1 | El test (4.000 partidas, bloque 0) pasa |
| K9 «pick over a blind team» (informe de 300 pares) | Bloque 8.000 | 0,17 → −0,17 | El test pareado pasa |

En los tests, con 1.000 partidas, tres bandas caían en su borde y pasan a 4.000 (decisión del usuario del 10-12, como la jungla P10): K6 cuota de bajas del mid P90 en control (6,99), K6 cuota de bajas del top P10 en campeones reales (6,67; con 4.000 pasa) y K47 P10 del daño por minuto del top en el pool real (10,10 %). Con 4.000, la del mid da 6,56 y la de K47 10,84 %: las víctimas nuevas mueven el daño del top. Las dos quedan como fallo esperado hasta #1402 y [#1403](https://github.com/nbfrodri/riftlegends/issues/1403) (decisión del usuario del 10-12). El tope de fallos esperados pasa de 16 a 19: #1227 quita 1 (muertes) y añade 4.

K18 (quién hace los pentakills) pasa al informe de #1378, arriba; K30 pasa sin cambios de muestra.
