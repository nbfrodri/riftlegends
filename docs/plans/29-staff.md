# Plan 29: staff

- **Estado:** borrador, pendiente de aprobación del usuario. Esta primera parte es la **ficha del staff** ([#1060](https://github.com/nbfrodri/riftlegends/issues/1060)). Contratación, mercado y contratos del staff, el director deportivo ([#1061](https://github.com/nbfrodri/riftlegends/issues/1061)) y las recomendaciones en el draft ([#1089](https://github.com/nbfrodri/riftlegends/issues/1089)) llegan como ampliaciones de este plan.
- **Fase:** 6.
- **Depende de:** datos reales ([plan 11](11-datos-reales.md)), persistencia ([plan 13](13-persistencia.md)), carrera ([plan 14](14-carrera.md)), meta ([plan 18](18-meta-y-parches.md), entrada `analysis`), IA de draft ([plan 07](../archive/plans/07-ia-de-draft.md)) y la ficha de jugador con radar ([#858](https://github.com/nbfrodri/riftlegends/issues/858)).
- **Ya decidido y no se reabre:** los cinco roles del staff y que cada uno mejora un sistema visible en su desglose (22-11); el manager no tiene atributos (05-12); nacionalidad e idioma también para el staff (22-11); la IA de cada equipo sale de su coach y su staff (21-11); lo no medido se estima y se marca (22-11); la propuesta de 25 atributos de #1060 (aprobada en líneas generales el 04-12).

## 1. Objetivo y alcance

Hoy un coach es un nombre, una personalidad de draft y una nota de 0 a 5 que solo decide la dificultad de la IA. Con este plan cada miembro del staff tiene una **ficha como la de los jugadores**: 25 atributos de 0 a 100 en cinco áreas, radar, nacionalidad, idioma, edad y un **nivel en su rol**. Los atributos cambian con la edad. Cada sistema lee del staff solo los atributos de su tabla (§4).

| Entra | Queda fuera |
| --- | --- |
| Catálogo de 25 atributos y su peso en cada rol | Contratar, despedir, sueldos y contratos del staff (ampliación de este plan, con los planes 17 y 30) |
| Staff real desde Leaguepedia: rol, nacionalidad, nacimiento y atributos estimados | Director deportivo (#1061) |
| Ficha, radar y comparación en la Base de datos y en el perfil de equipo | Botón de recomendación en el draft (#1089) |
| Curvas de edad del staff al cerrar cada temporada | Efectos en entrenamiento, scouting, moral y fichajes: solo la interfaz (§4); cada efecto llega con su plan |
| Primeros consumidores: IA de draft (dificultad y pockets), adaptación entre games y `analysis` del plan 18 | Atributos del manager |
| Migración de las carreras guardadas | |

## Cómo se le explica al jugador

Tu staff tiene fichas como las de tus jugadores: 25 atributos en cinco áreas (Draft, Táctica, Gestión, Desarrollo y Mentalidad), con radar, bandera, idioma y edad. Cada rol aprovecha solo algunos atributos, así que la misma persona rinde distinto como head coach que como analista: la ficha muestra su **nivel en su rol** y, al pasar el ratón, qué atributos cuentan. Cada sistema dice en su desglose qué miembro del staff lo mejora y cuánto (p. ej. «Lectura del meta 78: tu analista»). Con los años, el staff gana experiencia, análisis y reputación y nunca pierde por físico; alguno pierde algo de creatividad y apertura. De los coaches reales solo se conoce quiénes son: sus atributos son estimados y la ficha lo avisa.

| Dónde | Qué ve |
| --- | --- |
| Base de datos > Staff (antes «Entrenadores») | Tabla con foto, bandera, rol, equipo, edad y nivel en su rol; un clic abre la ficha |
| Ficha del staff | Las cinco áreas con barras y media, radar, nivel en su rol, «Comparar con» otro miembro del staff o la media de su rol, y el aviso «Atributos estimados» |
| Tooltip de cada atributo | Qué significa y qué sistema lo usa («Lo usa el head coach en el draft») |
| Tooltip del nivel en su rol | Los atributos que cuentan en ese rol y su peso |
| Perfil de equipo | Su staff por rol, con nivel; un rol vacío dice «Sin contratar» |
| Desglose de la IA de draft y de la partida | La causa con el miembro del staff que la aporta |
| Guía | Una página nueva, `docs/guia/staff.md`, al implementar |

## 2. Lista de tests

### Contratos y contenido (`packages/contracts`, contenido ficticio)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | `STAFF_ATTRIBUTES` tiene las 25 claves sin repetir, cinco por área, en el orden de §3 | Ninguna clave coincide con una de `PLAYER_ATTRIBUTES` salvo las compartidas a propósito (`communication`, `macro`, `experience`, `composure`) |
| C2 | `STAFF_ROLES` son `headCoach`, `assistantCoach`, `analyst`, `positionalCoach` y `psychologist`; el coach de posición lleva su posición | Coach de posición sin posición: el esquema lo rechaza |
| C3 | El esquema del contenido exige los 25 atributos enteros 0–100, rol, `estimated` opcional, nacionalidad e idiomas | 101, −1, decimales, atributo de más |
| C4 | **Añadir el staff no cambia ninguna partida** mientras ningún sistema lo lea: mismos hechos; solo cambia `content_version` | Golden de la semilla 42 y de la temporada real |
| C5 | Contenido ficticio: la media de Draft de cada head coach da la misma dificultad que su `rating` actual | Coach en el umbral exacto |

### Nivel en el rol (`packages/core/staff`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | **El rol decide qué atributos cuentan:** cambiar un atributo con peso 0 en un rol no cambia su nivel en ese rol (fast-check) | Los 25 atributos a 0 salvo uno |
| R2 | **Monótono:** subir un atributo nunca baja el nivel en ningún rol (fast-check) | De 99 a 100 |
| R3 | Nivel = media ponderada entera con redondeo mitad hacia par; todo a 100 da 100 y todo a 0 da 0 | Pesos de la tabla de §3 |
| R4 | La misma persona tiene niveles distintos según el rol | Analista puro: alto como analista, bajo como psicólogo |

### Sistemas (`packages/core/ai`, `match`, `meta`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| S1 | **A igual resto, más atributo nunca empeora su sistema** (fast-check): más Draft no baja la dificultad, más Lectura del meta o Análisis no sube el error del plan 18, más Ajustes entre games no baja la adaptación | Cada atributo de la tabla de §4, de 0 a 100 |
| S2 | **Un coach más creativo nunca reduce la probabilidad de pocket picks:** con la misma semilla y el mismo draft, la probabilidad del comodín (`wildcard`) no baja al subir Creatividad | Dificultad sin comodín (Difícil); personalidad `pocket` |
| S3 | **Cada sistema lee solo su tabla:** cambiar un atributo que no está en la fila del sistema no cambia sus hechos (fast-check) | Psicólogo con atributos extremos y draft igual |
| S4 | Un rol vacío no aporta: el sistema usa el valor base de §4 y nunca falla | Equipo sin analista: `analysis` sale del head coach |
| S5 | Con varios candidatos (dos analistas o analista y head coach) cuenta el mejor | Empate |
| S6 | **Desglose:** `ai.decided` y las causas de la partida nombran al miembro del staff que aporta | ES y EN; log antiguo sin él se lee igual |
| S7 | Draft rápido y Torneo usan el staff del contenido como la carrera; sin staff, `balanced` y Normal como hoy | Equipo del contenido ficticio sin coach |

### Edad (`packages/core/staff`, cierre de temporada)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | **Sin declive físico:** ningún atributo baja solo por la edad salvo Creatividad y Mente abierta (fast-check sobre edades 25–70) | 70 años |
| E2 | Experiencia, Análisis, Macro, Reputación y Detectar talento nunca bajan con la edad; suben menos cuanto más altos están | Atributo a 100 |
| E3 | Creatividad y Mente abierta bajan como mucho lo que dice §5 y solo desde la edad de §5 | Personalidad creativa: la mitad |
| E4 | Experiencia y Reputación suben además por lo vivido en la temporada (playoffs, finales, internacionales, títulos), con tope anual | Temporada sin playoffs |
| E5 | Determinista: misma semilla y mismos hechos, mismos cambios; un hecho `staff.developed` por persona con el desglose por atributo | Reabrir la carrera antes y después del cierre |
| E6 | Sin fecha de nacimiento, la edad se estima desde su primer año en Leaguepedia y se marca | Año de nacimiento sin día |

### Datos reales (`tools/data-pipeline`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | El snapshot trae del staff nacionalidad y nacimiento con la misma consulta que los jugadores | Sin país: idioma de su liga y marcado |
| P2 | El rol sale de la regla de §6 | Equipo con un solo coach; con seis |
| P3 | Los atributos se estiman con §6 y van todos en `estimated`; dos ejecuciones sin red dan los mismos bytes | Coach sin partidas en la temporada |
| P4 | Solo se publican rol, atributos, nacionalidad, idiomas y nacimiento | Fixture grabado |

### Persistencia (`packages/persistence`, `core-host`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M1 | Una carrera guardada sin staff se migra al abrir: genera los atributos con la regla de §6 desde su copia del contenido, sin cambiar sus hechos | Carrera del esquema v2 |
| M2 | Abrir, jugar y reabrir da lo mismo que seguir sin cerrar | Cerrar justo tras `staff.developed` |

### UI (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | Base de datos > Staff: tabla con foto, bandera, rol, equipo, edad y nivel en su rol, con filtros por rol y liga | Coach de posición: su posición junto al rol |
| U2 | La ficha del staff reutiliza la de jugador: áreas con barras y media, radar de cinco ejes y «Comparar con» | Sin foto |
| U3 | Con todos los atributos estimados, un solo aviso «Atributos estimados» en la cabecera y ningún «*» por atributo | Atributo medido entre estimados: vuelve el «*» de #858 |
| U4 | Tooltip del nivel: atributos que cuentan en el rol y su peso; tooltip de cada atributo: qué significa y quién lo usa | ES y EN; lector de pantalla |
| U5 | Perfil de equipo: staff por rol, con «Sin contratar» en los vacíos | Equipo sin staff |
| U6 | Cabe sin saltos de línea a 1280×720, 1366×768 y 1920×1080 (como #1039) | Nombre largo |
| U7 | Captura visual de la ficha y de la tabla | |

## 3. Catálogo de atributos y peso por rol

25 atributos de 0 a 100, cinco por área. Las claves en inglés van en el código; las etiquetas, en los catálogos i18n.

| Área | Atributo | Clave | Qué decide |
| --- | --- | --- | --- |
| Draft | Lectura del meta | `metaReading` | Valorar bien tiers y parches |
| | Preparación | `preparation` | Bans dirigidos y counters al rival |
| | Gestión de pools | `poolManagement` | Aprovechar la maestría de sus jugadores |
| | Creatividad | `creativity` | Pockets, flex y drafts inesperados |
| | Lectura en vivo | `liveReading` | Ajustar entre picks según el rival |
| Táctica | Plan de partida | `gamePlan` | Acierto del plan sugerido (#1048) |
| | Ajustes entre games | `betweenGames` | Cambiar de plan tras perder un mapa |
| | Pausas tácticas | `tacticalPauses` | Cambios a mitad de partida |
| | Macro | `macro` | Rotaciones y objetivos que enseña |
| | Fases tardías | `lateGame` | Cerrar partidas y no tirar ventajas |
| Gestión | Comunicación | `communication` | Que el equipo siga el plan |
| | Motivación | `motivation` | Recuperar la moral tras derrotas |
| | Manejo de egos | `egoManagement` | Química y conflictos |
| | Disciplina | `discipline` | Constancia y ética de trabajo del equipo |
| | Idiomas | `languageSkill` | Comunicarse con importados (los idiomas que habla son un dato aparte) |
| Desarrollo | Entrenamiento | `training` | Cuánto suben los atributos entrenados |
| | Trabajo con jóvenes | `youthDevelopment` | Crecimiento de regens y academia |
| | Especialidad de rol | `roleExpertise` | Bonus a jugadores de su posición |
| | Detectar talento | `talentSpotting` | Precisión al valorar jugadores |
| | Recuperación | `recovery` | Frenar el declive de veteranos y cuidar la forma |
| Mentalidad | Experiencia | `experience` | Playoffs, finales e internacionales |
| | Mente abierta | `openMindedness` | Aceptar ideas y adaptarse a parches |
| | Análisis | `analysis` | Leer datos del rival y del meta |
| | Temple | `composure` | Decidir bien bajo presión |
| | Reputación | `reputation` | Atraer fichajes y ofertas |

**Nivel en el rol:** media ponderada entera de los atributos con peso en ese rol (R3). Pesos propuestos (el resto pesa 0):

| Rol | Peso 2 | Peso 1 |
| --- | --- | --- |
| Head coach | Las cinco de Draft | Las cinco de Táctica, Comunicación, Motivación, Manejo de egos, Experiencia |
| Assistant coach | Preparación, Lectura en vivo, Plan de partida, Ajustes entre games | Lectura del meta, Entrenamiento, Análisis |
| Analista | Análisis, Preparación, Lectura del meta | Detectar talento, Mente abierta |
| Coach de posición | Especialidad de rol, Entrenamiento | Trabajo con jóvenes, Recuperación, Comunicación |
| Psicólogo | Motivación, Manejo de egos, Temple | Recuperación, Comunicación |

Las tablas de pesos van como datos en `packages/core/staff`; los números finales se ajustan al calibrar, no son decisión del usuario.

## 4. Qué sistema lee cada atributo

Un sistema lee una **calidad** 0–100: la media entera de sus atributos en el miembro del staff que lo lleva. Con varios candidatos cuenta el mejor (S5). Con el rol vacío, el valor base (S4). Esta tabla es la interfaz para los planes que aún no existen, como hizo el plan 18 con `analysis`.

| Sistema | Quién | Atributos | Base sin staff | Desde |
| --- | --- | --- | --- | --- |
| Dificultad de la IA de draft y draft delegado | Head coach | Media del área Draft | Normal | Este plan |
| Comodín de la IA (pockets) | Head coach | Creatividad | Comodín actual | Este plan |
| Adaptación entre games (`team.adaptation`, `match/mental.ts`) | Head coach | Ajustes entre games | 50 | Este plan |
| Lectura del meta (`analysis` del plan 18) | Mejor analista o head coach | Lectura del meta, Análisis | 50 | Este plan |
| Sugerencias en el draft (#1089) | Assistant coach | Preparación, Lectura en vivo, Gestión de pools | — | Ampliación #1089 |
| Plan de partida (#1048) | Head coach | Plan de partida, Pausas tácticas, Fases tardías, Macro | — | Plan de táctica |
| Entrenamiento (plan 20) | Coach de posición; si no, assistant | Entrenamiento, Especialidad de rol, Recuperación | — | Plan 20 |
| Jóvenes y regens (plan 16) | Coach de posición | Trabajo con jóvenes | — | Plan 16 |
| Scouting (plan 19) | Analista | Detectar talento | — | Plan 19 |
| Moral y química (plan 21) | Psicólogo; si no, head coach | Motivación, Manejo de egos, Temple, Disciplina, Idiomas | — | Plan 21 |
| Atraer fichajes (plan 17) | Head coach | Reputación | — | Plan 17 |
| Partidas decisivas | Head coach | Experiencia, Temple | — | Plan de táctica |

- **IA de draft:** la media de Draft sustituye a `coachRating` (0–50) y decide la dificultad con dos umbrales; la Creatividad multiplica la probabilidad del comodín, con un mínimo para que en Difícil un coach creativo también arriesgue (S2). Pesos de personalidad, temperatura y lookahead no cambian. Es un paso `sim:`: sube `sim_version` y recalibra la temporada IA contra IA.
- **Personalidad de draft:** sigue saliendo del estilo de draft del equipo (plan 11). Los atributos dicen cuánto sabe; la personalidad, cómo draftea.
- **Desglose:** cada causa lleva el id del miembro del staff, y la vista pone su nombre y rol.

## 5. Edad

Al cerrar cada temporada, un hecho `staff.developed` por persona con su desglose. Enteros, sin azar salvo el ritmo propio por semilla.

| Grupo | Atributos | Con la edad |
| --- | --- | --- |
| Suben | Experiencia, Análisis, Macro, Reputación, Detectar talento | +1 a +3 por año hasta ~45, después +0 a +1; menos cuanto más alto (E2) |
| Pueden bajar | Creatividad, Mente abierta | Desde los 40, de 0 a −2 por año según el ritmo propio (pregunta 5) |
| Resto | Las otras 18 | No cambian con la edad; las cambian la experiencia vivida y, en su plan, el entrenamiento del staff |

- **Lo vivido:** Experiencia y Reputación suben además por playoffs, finales, internacionales y títulos, con tope anual (E4).
- **Sin declive físico** (E1) y sin retirada forzada por edad: la retirada del staff llega con la contratación.

## 6. Staff real y ficticio

- **Identidad:** nombre, nacionalidad, idiomas (los de su país; sin país, el de su liga) y nacimiento desde Leaguepedia, con la consulta de los jugadores (P1).
- **Rol:** el snapshot actual dice «Coach» en 713 de 721 apariciones, así que el rol no sale directo (pregunta 2).
- **Atributos:** todos estimados y marcados (pregunta 3).
- **Roles sin datos:** Leaguepedia no lista psicólogos ni, casi nunca, coaches de posición (pregunta 6).
- **Contenido ficticio:** atributos escritos a mano para los 8 coaches, con la media de Draft que da su dificultad actual (C5).
- **Carreras guardadas:** su copia del contenido no tiene staff; al abrir se genera con esta misma regla (M1).

## 7. Preguntas para el usuario

1. **¿Cuántos sistemas mejora el head coach?** La regla del 22-11 dice un sistema por rol, pero la propuesta de #1060 le da Draft, Táctica y Gestión.
   - **A (recomendada):** el head coach es la excepción: draft, adaptación y plan de partida, cada uno con su línea en el desglose. Los demás roles, uno.
   - B: regla estricta: el head coach solo draft; Táctica pasa al assistant y Gestión al psicólogo.
   - C: un sistema por rol, pero el head coach suple a los roles vacíos.
2. **¿Cómo sacamos el rol del staff real?**
   - **A (recomendada):** buscar en Leaguepedia los roles concretos (head coach, assistant, analista, coach de posición); si no constan, el primero de la plantilla es head coach, el segundo assistant y el resto analistas, marcado como estimado.
   - B: solo por el orden de la plantilla, sin buscar más.
   - C: solo el head coach es real; el resto, vacío.
3. **¿Cómo estimamos los atributos del staff real?**
   - **A (recomendada):** desde lo que se sabe: Draft por los resultados de draft del equipo (como su personalidad), Experiencia y Reputación por años y títulos en Leaguepedia, y el resto alrededor del nivel del equipo con variación por semilla.
   - B: todos alrededor de 50 con variación por semilla.
   - C: un perfil fijo por rol, igual para todos.
4. **¿Cómo de fino es el efecto de los atributos de Draft en la IA?**
   - **A (recomendada):** la media de Draft decide la dificultad (tres niveles, como hoy) y la Creatividad, los pockets. Poca recalibración.
   - B: cada atributo mueve su parámetro de forma continua (Preparación los bans dirigidos, Gestión de pools el peso del comfort, Lectura en vivo el lookahead). Más fino, más calibración.
   - C: solo la media de Draft; la Creatividad no hace nada aún.
5. **¿Qué frena la pérdida de Creatividad y Mente abierta con la edad?**
   - **A (recomendada):** un ritmo propio por semilla, como el pico de los jugadores (#1057); a la mitad para las personalidades creativas (`pocket`, `flex`, `architect`).
   - B: solo baja si Mente abierta está por debajo de 50.
   - C: no bajan nunca: la edad solo suma.
6. **¿Qué pasa con los roles que no tienen datos reales (psicólogo, coaches de posición)?**
   - **A (recomendada):** empiezan vacíos («Sin contratar») y no aportan; con la ampliación de contratación, la IA los cubre y el usuario los contrata.
   - B: al crear la carrera se generan personas ficticias para cubrirlos, como los regens.
   - C: esos roles no existen hasta la ampliación de contratación.

## 8. Troceado previsto

Tras aprobar el plan, en este orden:

| # | Issue | Área | Tests |
| --- | --- | --- | --- |
| 1 | `feat(contracts)`: staff attributes, roles and role level | `area:core` | C1–C3, R1–R4 |
| 2 | `data`: real staff roles, nationality, birth date and estimated attributes | `area:data-pipeline` | P1–P4, C4 |
| 3 | `feat(persistence)`: migrate saved careers to staff attributes | `area:persistence` | M1–M2 |
| 4 | `feat(desktop)`: staff table and card with radar | `area:ui` | U1–U7 |
| 5 | `sim`: head coach draft quality and creativity drive the AI | `area:draft` | C5, S1–S3, S6–S7 |
| 6 | `sim`: head coach adaptation and analysts' meta reading | `area:match` | S1, S3–S6 |
| 7 | `feat(core)`: staff age curves at season close | `area:core` | E1–E6 |

Los pasos 5 y 6 cambian partidas: van a la cadena `sim:` cuando la Fase 6 se abra.
