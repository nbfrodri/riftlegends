# Plan 29: staff

- **Estado:** aprobado por el usuario (11-12-2026): el plan y sus decisiones ([§7](#7-decisiones-del-usuario-11-12-2026)); troceado en [§8](#8-troceado). Paso 1 hecho ([#1436](https://github.com/nbfrodri/riftlegends/issues/1436), ver [§3](#nivel-en-el-puesto)); paso 2 hecho ([#1437](https://github.com/nbfrodri/riftlegends/issues/1437), ver [§6](#6-staff-real-y-ficticio)); paso 3 hecho ([#1438](https://github.com/nbfrodri/riftlegends/issues/1438), ver [§6](#6-staff-real-y-ficticio)); paso 4 hecho: la lógica pura ([#1439](https://github.com/nbfrodri/riftlegends/issues/1439)) y el comando ([#1600](https://github.com/nbfrodri/riftlegends/issues/1600)), ver [§3](#nivel-en-el-puesto); hechas también las pantallas (#1440 y #1441). Paso 9 hecho (#1444, [edad y rol conocido](#5-edad)). Siguen #1442 y #1443. Esta primera parte es la **ficha del staff y sus puestos** ([#1060](https://github.com/nbfrodri/riftlegends/issues/1060)). Contratación, mercado y contratos del staff, el director deportivo ([#1061](https://github.com/nbfrodri/riftlegends/issues/1061)) y las recomendaciones en el draft ([#1089](https://github.com/nbfrodri/riftlegends/issues/1089)) llegan como ampliaciones de este plan. La de [contratación](29-staff-contratacion.md) tiene su propio estado.
- **Fase:** 6.
- **Depende de:** datos reales ([plan 11](11-datos-reales.md)), persistencia ([plan 13](13-persistencia.md)), carrera ([plan 14](14-carrera.md)), meta ([plan 18](18-meta-y-parches.md), entrada `analysis`), IA de draft ([plan 07](../archive/plans/07-ia-de-draft.md)) y la ficha de jugador con radar ([#858](https://github.com/nbfrodri/riftlegends/issues/858)).
- **Ya decidido y no se reabre:** los cinco roles del staff y que cada uno mejora un sistema visible en su desglose (22-11; el head coach es la excepción desde el 11-12); el manager no tiene atributos (05-12); nacionalidad e idioma también para el staff (22-11); la IA de cada equipo sale de su coach y su staff (21-11); lo no medido se estima y se marca (22-11); la propuesta de 25 atributos de #1060 (aprobada en líneas generales el 04-12).

## 1. Objetivo y alcance

Hoy un coach es un nombre, una personalidad de draft y una nota de 0 a 5 que solo decide la dificultad de la IA. Con este plan cada miembro del staff tiene una **ficha como la de los jugadores**: 25 atributos de 0 a 100 en cinco áreas, radar, nacionalidad, idioma, edad y su **rol conocido** (el de Leaguepedia). Los roles son **puestos** del equipo: el manager decide quién ocupa cada uno, y cada persona rinde en un puesto según sus atributos, no según su etiqueta. Los atributos cambian con la edad. Cada sistema lee solo los atributos de su tabla (§4) en quien ocupa el puesto.

| Entra | Queda fuera |
| --- | --- |
| Catálogo de 25 atributos y su peso en cada puesto | Contratar, despedir, sueldos y contratos del staff ([ampliación](29-staff-contratacion.md)) |
| Staff real desde Leaguepedia: rol conocido, nacionalidad, nacimiento y atributos estimados | Director deportivo (#1061, en el [plan 30](30-finanzas.md#director-deportivo)) |
| Puestos del equipo; el usuario los asigna en la pantalla Staff de la carrera | Botón de recomendación en el draft (#1089, [ampliación propuesta](29-staff-sugerencias-en-el-draft.md)) |
| La IA mantiene los roles conocidos y asciende al cubrir un head coach vacante | Efectos en entrenamiento, scouting, moral y fichajes: solo la interfaz (§4); cada efecto llega con su plan |
| Ficha, radar y comparación en la Base de datos y en el perfil de equipo | Atributos del manager |
| Curvas de edad del staff al cerrar cada temporada | |
| Primeros consumidores: IA de draft (dificultad y pockets), adaptación entre games y `analysis` del plan 18 | |
| Migración de las carreras guardadas | |

## Cómo se le explica al jugador

Tu staff tiene fichas como las de tus jugadores: 25 atributos en cinco áreas (Draft, Táctica, Gestión, Desarrollo y Mentalidad), con radar, bandera, idioma, edad y su rol conocido. Head coach, assistant coach, analista, coach de posición y psicólogo son **puestos**, y tú decides quién ocupa cada uno en la pantalla Staff: puedes ascender a tu assistant a head coach o subir a un analista. Cada puesto aprovecha solo algunos atributos, así que la misma persona rinde distinto en cada uno: al elegir, ves su **nivel en ese puesto** y, al pasar el ratón, qué atributos cuentan. Un puesto vacío no aporta nada, y cada persona ocupa un solo puesto. Cada sistema dice en su desglose quién lo mejora y cuánto (p. ej. «Lectura del meta 78: tu analista»). Con los años, el staff gana experiencia, análisis y reputación y nunca pierde por físico; alguno pierde algo de creatividad y apertura. De los coaches reales solo se conoce quiénes son y su rol: sus atributos son estimados y la ficha lo avisa.

| Dónde | Qué ve |
| --- | --- |
| Carrera > Staff (pantalla nueva) | Los puestos de tu equipo, cada uno con quien lo ocupa y su nivel en él, y un selector para cambiarlo; debajo, el staff sin puesto. El cambio cuenta desde la siguiente serie |
| Selector de un puesto | Tu staff ordenado por nivel en ese puesto, con su rol conocido y su puesto actual; «Vacío» deja el puesto sin nadie |
| Base de datos > Staff (antes «Entrenadores») | Tabla con foto, bandera, rol conocido, equipo, edad y nivel en su rol; un clic abre la ficha |
| Ficha del staff | Rol conocido y puesto actual, la rueda con los 25 atributos en cinco áreas, nivel en cada puesto, «Comparar con» otro miembro del staff o la media de su rol, y el aviso «Atributos estimados» |
| Tooltip de cada atributo | Qué significa y qué puesto lo usa («Lo usa el head coach en el draft») |
| Tooltip del nivel en un puesto | Los atributos que cuentan en ese puesto y su peso |
| Perfil de equipo | Su staff como personas: el head coach en grande y el resto a su lado, con su nivel en el puesto y las cinco áreas; un puesto vacío dice «Sin contratar» ([qué se ve](#qué-se-ve-en-el-equipo)) |
| Desglose de la IA de draft y de la partida | La causa con el miembro del staff y su puesto |
| Guía | Una página nueva, `docs/guia/staff.md`, al implementar |

## 2. Lista de tests

### Contratos y contenido (`packages/contracts`, contenido ficticio)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | `STAFF_ATTRIBUTES` tiene las 25 claves sin repetir, cinco por área, en el orden de §3 | Solo comparte claves con `PLAYER_ATTRIBUTES` a propósito: `communication`, `macro`, `experience` y `composure` |
| C2 | `STAFF_ROLES` son `headCoach`, `assistantCoach`, `analyst`, `positionalCoach` y `psychologist`; el coach de posición lleva su posición | Coach de posición sin posición: el esquema lo rechaza |
| C3 | El esquema del contenido exige por persona los 25 atributos enteros 0–100, rol conocido, `estimated` opcional, nacionalidad e idiomas, y por equipo sus puestos (§3) | 101, −1, decimales, atributo de más; una persona en dos puestos |
| C4 | **Añadir el staff no cambia ninguna partida** mientras ningún sistema lo lea: mismos hechos; solo cambia `content_version` | Golden de la semilla 42 y de la temporada real |
| C5 | Contenido ficticio: la media de Draft de cada head coach da la misma dificultad que su `rating` actual | Coach en el umbral exacto |

### Nivel en el puesto (`packages/core/staff`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | **El puesto decide qué atributos cuentan:** cambiar un atributo con peso 0 en un puesto no cambia el nivel en ese puesto (fast-check) | Los 25 atributos a 0 salvo uno |
| R2 | **Monótono:** subir un atributo nunca baja el nivel en ningún puesto (fast-check) | De 99 a 100 |
| R3 | Nivel = media ponderada entera con redondeo mitad hacia par; todo a 100 da 100 y todo a 0 da 0 | Pesos de la tabla de §3 |
| R4 | **Atributos, no etiqueta:** dos personas con los mismos atributos y distinto rol conocido tienen el mismo nivel en cada puesto y el mismo efecto en cada sistema | Analista y head coach idénticos |

### Puestos y asignación (`packages/core/staff`, `career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | **Asignar:** `staff.assign` pone a una persona del equipo del usuario en un puesto vacío; desde la siguiente serie el sistema de ese puesto usa sus atributos | Primer día de la carrera |
| P2 | **Reasignar:** mover al assistant a head coach deja vacío el puesto de assistant; con `swap`, los dos cambian a la vez en un solo comando | Head coach a analista y analista a head coach |
| P3 | **Puesto vacío:** «Vacío» quita a la persona del puesto; el sistema usa su valor base (§4) y la persona queda sin puesto | Vaciar el de head coach: la IA de draft del equipo usa Normal |
| P4 | **Un solo puesto por persona:** asignar a quien ya ocupa otro lo saca del anterior, que queda vacío; el estado nunca tiene a nadie en dos puestos (fast-check sobre secuencias de comandos) | Asignarla al puesto que ya ocupa: sin cambios ni hecho |
| P5 | (Cambia con los [siete puestos](29-staff-puestos.md)) Cupos: 1 head coach, 1 assistant, hasta 3 analistas, 1 coach por posición (5) y 1 psicólogo; quien no cabe queda sin puesto y no aporta | Equipo real con seis coaches |
| P6 | Solo el equipo del usuario se reasigna; un comando sobre otro equipo o con una persona de otro equipo responde `wrong-action` | Persona inexistente |
| P7 | Idempotente por `expectedPosition`; un hecho `staff.assigned` con el antes y el después; cerrar y reabrir da lo mismo | Reintento del mismo comando |
| P8 | **IA:** sus equipos ocupan los puestos con el rol conocido; si el de head coach queda vacío, asciende a quien tenga más nivel de head coach entre su assistant y sus analistas, con un hecho `staff.promoted` | Empate: el de más Experiencia; sin nadie, Normal |
| P9 | **Carrera:** al cerrar la temporada, el rol conocido de cada persona pasa a ser el puesto que ocupa, así que un assistant ascendido es head coach en la Base de datos y en la IA | Sin puesto: conserva su rol conocido |

### Sistemas (`packages/core/ai`, `match`, `meta`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| S1 | **A igual resto, más atributo nunca empeora su sistema** (fast-check): más Draft no baja la dificultad, más Lectura del meta o Análisis no sube el error del plan 18, más Ajustes entre games no baja la adaptación | Cada atributo de la tabla de §4, de 0 a 100 |
| S2 | **Un coach más creativo nunca reduce la probabilidad de pocket picks:** con la misma semilla y el mismo draft, la probabilidad del comodín (`wildcard`) no baja al subir Creatividad | Dificultad sin comodín (Difícil); personalidad `pocket` |
| S3 | **Cada sistema lee solo su tabla:** cambiar un atributo que no está en la fila del sistema no cambia sus hechos (fast-check) | Psicólogo con atributos extremos y draft igual |
| S4 | Un puesto vacío no aporta: el sistema usa el valor base de §4 y nunca falla | Equipo sin analista: `analysis` sale del head coach |
| S5 | Con varios candidatos (dos analistas, o analista y head coach) cuenta el mejor | Empate |
| S6 | **Desglose:** `ai.decided` y las causas de la partida nombran al miembro del staff y su puesto | ES y EN; un log antiguo sin él se lee igual |
| S7 | Draft rápido y Torneo usan los puestos del contenido como la carrera; sin staff, `balanced` y Normal como hoy | Equipo del contenido ficticio sin coach |

### Edad (`packages/core/staff`, cierre de temporada)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | **Sin declive físico:** ningún atributo baja solo por la edad salvo Creatividad y Mente abierta (fast-check sobre edades 25–70) | 70 años |
| E2 | Experiencia, Análisis, Macro, Reputación y Detectar talento nunca bajan con la edad; suben menos cuanto más altos están | Atributo a 100 |
| E3 | Creatividad y Mente abierta bajan como mucho lo que dice §5, solo desde la edad de §5 y a la mitad en las personalidades creativas | `pocket`, `flex` y `architect` |
| E4 | Experiencia y Reputación suben además por lo vivido en la temporada (playoffs, finales, internacionales, títulos), con tope anual | Temporada sin playoffs |
| E5 | Determinista: misma semilla y mismos hechos, mismos cambios; un solo `staff.developed` con el desglose por atributo de cada persona que cambia | Reabrir la carrera antes y después del cierre |
| E6 | Sin fecha de nacimiento, la edad se estima desde su primer año en Leaguepedia y se marca | Año de nacimiento sin día |

### Datos reales (`tools/data-pipeline`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | El snapshot trae del staff nacionalidad y nacimiento con la misma consulta que los jugadores | Sin país: idioma de su liga y marcado |
| D2 | El rol conocido sale de Leaguepedia; si no consta, por orden de la plantilla (§6), marcado como estimado | Equipo con un solo coach; con seis; sin head coach en Leaguepedia (P8 lo cubre al crear la carrera) |
| D3 | Los atributos se estiman con §6 y van todos en `estimated`; dos ejecuciones sin red dan los mismos bytes | Coach sin partidas en la temporada |
| D4 | Solo se publican rol conocido, atributos, nacionalidad, idiomas y nacimiento | Fixture grabado |

### Persistencia (`packages/persistence`, `core-host`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M1 | Una carrera guardada sin staff se migra al abrir: genera atributos y puestos con la regla de §6 desde su copia del contenido, sin cambiar sus hechos | Carrera del esquema v2 |
| M2 | Abrir, jugar y reabrir da lo mismo que seguir sin cerrar | Cerrar justo tras `staff.assigned` o `staff.developed` |

### UI (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | Base de datos > Staff: tabla con foto, bandera, rol conocido, equipo, edad y nivel en su rol, con filtros por rol y liga | Coach de posición: su posición junto al rol |
| U2 | La ficha del staff reutiliza la de jugador: la rueda de 25 atributos, nivel en cada puesto y «Comparar con» ([plan 42](42-estadisticas-pro.md#la-ficha-desde-2002)) | Sin foto: la silueta, hasta que haya una fuente que se pueda descargar (#1900, fuera de la Fase 6 desde el 26-12) |
| U3 | Con todos los atributos estimados, un solo aviso «Atributos estimados» en la cabecera y ningún «*» por atributo | Atributo medido entre estimados: vuelve el «*» de #858 |
| U4 | Tooltip del nivel: atributos que cuentan en el puesto y su peso; tooltip de cada atributo: qué significa y quién lo usa | ES y EN; lector de pantalla |
| U5 | Perfil de equipo: cada persona con su puesto, su nivel en él y sus áreas, y «Sin contratar» en los vacíos; un clic abre su ficha | Equipo sin staff; alguien sin puesto; tres analistas; los cinco coaches de posición |
| U6 | **Carrera > Staff:** un selector por puesto con tu staff ordenado por nivel en ese puesto; elegir manda `staff.assign` y la fila cambia al responder; «Vacío» deja el puesto libre | Elegir a quien ocupa otro puesto: ese puesto pasa a «Vacío» en la misma vista |
| U7 | Cabe sin saltos de línea a 1280×720, 1366×768 y 1920×1080 (como #1039) | Nombre largo |
| U8 | Capturas visuales de la ficha, la tabla y la pantalla Staff; E2E de ascender al assistant a head coach y verlo en la siguiente serie | |

## 3. Catálogo de atributos, puestos y pesos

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

### Rol conocido y puestos

- **Rol conocido:** dato de la persona. Sale de Leaguepedia (§6), se ve en la ficha y en la Base de datos y es el que usa la IA para ocupar los puestos de sus equipos. Al cerrar la temporada pasa a ser el puesto que ocupa (P9): así un assistant ascendido queda como head coach.
- **Puesto:** dato del equipo. Cupos: 1 head coach, 1 assistant, hasta 3 analistas, 1 coach por posición y 1 psicólogo (P5). Quien no cabe queda sin puesto.
- **Director deportivo:** sexto puesto, uno por club, hecho en #1621 ([plan 30](30-finanzas.md#director-deportivo)); vacío al empezar, como el psicólogo.
- **Una persona, un solo puesto** (P4). Que alguien cubra dos puestos a la vez esconde el hueco de un puesto vacío y hace ilegible el desglose; para eso está ascender o, con la ampliación, contratar.
- **Cuándo cuenta:** un cambio vale desde la siguiente serie; una serie empezada no cambia de staff.
- **IA:** ocupa los puestos con el rol conocido y no reordena su staff. Si queda vacío el de head coach (al crear la carrera, o con despidos y salidas en la ampliación de contratación), asciende al de más nivel de head coach entre su assistant y sus analistas (P8).

### Nivel en el puesto

Media ponderada entera de los atributos con peso en ese puesto (R3). Pesos propuestos (el resto pesa 0):

| Puesto | Peso 2 | Peso 1 |
| --- | --- | --- |
| Head coach | Las cinco de Draft | Las cinco de Táctica, Comunicación, Motivación, Manejo de egos, Experiencia |
| Assistant coach | Preparación, Lectura en vivo, Plan de partida, Ajustes entre games | Lectura del meta, Entrenamiento, Análisis |
| Analista | Análisis, Preparación, Lectura del meta | Detectar talento, Mente abierta |
| Coach de posición | Especialidad de rol, Entrenamiento | Trabajo con jóvenes, Recuperación, Comunicación |
| Psicólogo | Motivación, Manejo de egos, Temple | Recuperación, Comunicación |

Las tablas de pesos van como datos en `packages/core/staff`; los números finales se ajustan al calibrar, no son decisión del usuario.

**Hecho en #1436.** El catálogo, los roles y los esquemas están en `packages/contracts/staff.ts`; el nivel y sus pesos, en `packages/core/staff/level.ts`. El contenido aún no lleva staff: lo añade #1437, sin cambiar ninguna partida.

- **Rol conocido:** `{ role }`; el coach de posición lleva además `position`, y ningún otro rol la admite.
- **Puestos:** un objeto por equipo. Un puesto ausente está vacío; `analysts` admite hasta 3 y `positionalCoaches` uno por posición. El esquema rechaza a una persona en dos puestos.
- **Estimado:** `estimated` marca atributos y también `role`, `languages` y `birthDate` (D1, D2 y E6).
- **Idiomas:** códigos ISO 639-1, al menos uno; nacionalidad y nacimiento, opcionales como en los jugadores.

**Hecho en #1439.** La lógica pura de los puestos está en `packages/core/staff/positions.ts` (P2–P5 y P8); el comando `staff.assign` y sus hechos, que la guardan en la carrera, son [#1600](https://github.com/nbfrodri/riftlegends/issues/1600).

- **Plazas:** head coach, assistant, tres plazas de analista en orden, un coach por posición y psicólogo. Vaciar una plaza de analista corre las siguientes; asignar a una plaza libre la pone tras las ocupadas.
- **IA:** reparte a su staff en el orden del contenido; cada uno toma la primera plaza libre de su rol conocido.
- **Ascenso:** con empate de nivel y de Experiencia, gana el assistant y después los analistas en su orden.

**Hecho en #1600.** El comando y sus hechos están en `packages/core/career/staff.ts` (P1, P6 y P7, y los hechos de P8).

- **`staff.assign { team, post, person, swap }`:** `person` (o `null` para vaciar) del equipo del usuario a `post`. Otro equipo, alguien que no es del equipo, sin carrera o despedido: `wrong-action`. Una plaza de analista más allá de la siguiente libre: `invalid-command`. Un comando que deja los puestos igual (se comparan los ocupantes, no la plaza pedida): `no-change`, código nuevo con texto ES/EN, porque todo comando aceptado emite hechos.
- **Cambio de club:** el club que deja el manager vuelve a los puestos de su IA (se borra su entrada de `staffPositions`), y el nuevo empieza con los de la suya.
- **`staff.assigned`:** equipo, puesto, persona y los puestos antes y después. El estado guarda los del equipo en `staffPositions`.
- **`staff.promoted`:** al crear la carrera, uno por cada equipo sin head coach (también el del usuario, que empieza con los puestos de su IA), al final del bloque de `career.created`. También durante la carrera, cuando un club de la IA pierde a su head coach y asciende a otro (#1941). Si el usuario deja su club o lo despiden, el reparto de la IA va en un `staff.assigned`, con los puestos de antes y de después. Una carrera migrada (#1438) no los tiene: sus hechos no cambian.
- **IA:** sus puestos salen del contenido con `aiPositions` cada vez que se piden y no se guardan.
- **Cuándo cuenta:** el comando vale en cualquier momento. Ningún sistema lee aún los puestos; el primero que los lea (#1442, #1443) toma los del inicio de cada serie.

**Hecho en #1938.** El staff sigue a los hechos, como los jugadores desde #1880 (`packages/core/career/rosters.ts`). Es el primer paso de la ampliación de contratación ([#1936](https://github.com/nbfrodri/riftlegends/issues/1936)); aún no hay comando que emita estos hechos.

- **Club:** `staff.signed` y el fin de contrato (`contract.expired` o `contract.released`, con `staff`) deciden dónde está cada persona. Quien queda libre sigue en la Base de datos, sin equipo ni puesto.
- **Puestos:** quien deja un club pierde el suyo también en `staffPositions`, sea del usuario o de la IA, y los analistas corren su plaza. Volver al club no se lo devuelve. `staff.signed` no reparte puestos: eso solo lo hacen `staff.assigned` y `staff.promoted`, que van en su mismo bloque.
- **Historial:** un head coach que se fue antes de la final no figura en el título.

### Pantalla Staff de la carrera

Hecho en [#1441](https://github.com/nbfrodri/riftlegends/issues/1441), con el aspecto de la vista Staff del equipo (#1935).

- **Un selector por puesto:** tu staff de mayor a menor nivel en ese puesto, con su puesto actual y, si es otro, su rol conocido; al final, «Vacío».
- **Se guarda al momento** con `staff.assign`, sin `swap`. Un aviso dice quién pasa a dónde, qué puesto queda vacío (el de analista, solo si no queda ninguno) y quién se queda sin puesto.
- **Coaches de posición:** de dos en dos, no en la tira de cinco de la vista del equipo, para que a 1280×720 quepa el nombre junto al selector.
- **Analistas:** solo se ve la siguiente plaza libre, porque no dejan huecos entre ellos. Quien ya es analista no sale en el selector de otro analista: las tres plazas son iguales.
- **Bloqueado mientras la carrera avanza**, con el motivo. Sin club, lo dice.
- **No dice qué mejora cada puesto** hasta que su sistema lea al staff ([qué se ve en el equipo](#qué-se-ve-en-el-equipo)).
- El nivel en el puesto está en el selector; el tooltip del puesto dice qué atributos cuentan.

## 4. Qué sistema lee cada atributo

Un sistema lee una **calidad** 0–100: la media entera de sus atributos en quien ocupa el puesto. Con varios candidatos cuenta el mejor (S5). Con el puesto vacío, el valor base (S4). Esta tabla es la interfaz para los planes que aún no existen, como hizo el plan 18 con `analysis`. El head coach es el único puesto que mejora varios sistemas, cada uno con su línea en el desglose (decisión 1).

| Sistema | Puesto | Atributos | Base sin staff | Desde |
| --- | --- | --- | --- | --- |
| Dificultad de la IA de draft y draft delegado | Head coach; si falta, assistant (30-12) | Media del área Draft | Normal | #1442 |
| Comodín de la IA (pockets) | Head coach | Creatividad | Comodín actual | Este plan |
| Adaptación entre games (`team.adaptation`, `match/mental.ts`) | Head coach | Ajustes entre games | 50 | Este plan |
| Lectura del meta (`analysis` del plan 18) | Mejor analista o head coach | Lectura del meta, Análisis | 50 | #997 (`metaAnalysis`); su nombre en el desglose, [#1455](https://github.com/nbfrodri/riftlegends/issues/1455) |
| Rango de la probabilidad de victoria ([plan 37](37-probabilidad-de-victoria.md)) | Mejor analista | Análisis | Sin rango: una palabra | #1657 (`winChance`); en la previa y en Plan de partida, [#1658](https://github.com/nbfrodri/riftlegends/issues/1658) |
| Sugerencias en el draft (#1089) | Assistant coach | Preparación, Lectura en vivo, Gestión de pools | — | Ampliación #1089 |
| Plan de partida (#1048) | Head coach | Plan de partida, Pausas tácticas, Fases tardías, Macro | — | Plan de táctica |
| Entrenamiento (plan 20) | Coach de posición | Entrenamiento, Especialidad de rol, Recuperación | — | Plan 20 |
| Jóvenes y regens (plan 16) | Coach de posición | Trabajo con jóvenes | — | Plan 16 |
| Conocer a los rivales (plan 19) | Analista | Detectar talento | — | Plan 19 |
| Búsqueda de candidatos ([plan 58](58-busqueda-de-candidatos.md)) y regiones (plan 19) | Quien hace el encargo: analista, assistant o director deportivo | Detectar talento | No se puede encargar | #2117 y #1638 |
| Moral y química (plan 21) | Psicólogo | Motivación, Manejo de egos, Temple, Disciplina, Idiomas | — | Plan 21 |
| Confianza de los jugadores en su coach | Head coach y coach de posición | Comunicación (acelera la confianza en él; entra en su sistema de plan de partida o de entrenamiento) | — | Ampliación [química con el staff y el manager](21-quimica-con-staff-y-manager.md) |
| Atraer fichajes (plan 17) | Head coach | Reputación | — | Plan 17 |
| Partidas decisivas | Head coach | Experiencia, Temple | — | Plan de táctica |

- **IA de draft:** la media de Draft sustituye a `coachRating` (0–50) y decide la dificultad con dos umbrales; la Creatividad multiplica la probabilidad del comodín, con un mínimo para que en Difícil un coach creativo también arriesgue (S2). Pesos de personalidad, temperatura y lookahead no cambian. Es un paso `sim:`: sube `sim_version` y recalibra la temporada IA contra IA.
- **Personalidad de draft:** sigue saliendo del estilo de draft del equipo (plan 11). Los atributos dicen cuánto sabe; la personalidad, cómo draftea.
- **Desglose:** cada causa lleva el id del miembro del staff, y la vista pone su nombre y su puesto.

### Qué se ve en el equipo

**Hecho en [#1935](https://github.com/nbfrodri/riftlegends/issues/1935).** La vista Staff del equipo ocupa toda la página: el head coach en grande, el resto en filas y los coaches de posición en una tira de cinco. Con pocas personas, las filas crecen y muestran la media de cada área. En la Base de datos, la tarjeta del equipo lista al staff en filas como las de los jugadores. Quien no tiene puesto sale como «Sin puesto», con su rol conocido.

**Lo que mejora cada puesto solo se muestra cuando su sistema ya lee al staff** (decisión del usuario, 22-12). Hoy no lo lee ninguno, así que no hay ningún texto. Cada uno llega a esta vista con su issue:

| Texto | Puesto | Llega con |
| --- | --- | --- |
| Draft | Head coach | [#1442](https://github.com/nbfrodri/riftlegends/issues/1442) |
| Ajustes entre games | Head coach | [#1443](https://github.com/nbfrodri/riftlegends/issues/1443) |
| Plan de partida | Head coach | [#1659](https://github.com/nbfrodri/riftlegends/issues/1659) |
| Sugerencias en el draft | Assistant coach | [#1626](https://github.com/nbfrodri/riftlegends/issues/1626) |
| Lectura del meta | Analista (o head coach) | [#1455](https://github.com/nbfrodri/riftlegends/issues/1455) |
| Valor de mercado | Analista | [#1677](https://github.com/nbfrodri/riftlegends/issues/1677) |
| Entrenamiento | Coach de posición | [#1642](https://github.com/nbfrodri/riftlegends/issues/1642) |
| Moral | Psicólogo | [#1649](https://github.com/nbfrodri/riftlegends/issues/1649) |

## 5. Edad

**Hecho en #1444.** Al abrir la pretemporada, `staff.developed` reúne a quienes cambian de atributos o de rol conocido. Cada atributo lleva el nuevo valor, los puntos por edad y los puntos por lo vivido. El estado guarda los cambios acumulados en `staffDevelopment`, opcional en carreras anteriores. El puesto al cierre confirma el rol, incluida la posición. Sin puesto se conserva el anterior.

Cuenta la edad del 15 de enero de la temporada que empieza. Al crear la carrera real, si falta el nacimiento, se estiman 25 años en la primera incorporación al staff de Leaguepedia y se marca `birthDate`. Sin ambos datos solo cuentan los resultados y el puesto. Solo se sortea el ritmo propio, con la semilla de la carrera y el identificador de la persona.

| Grupo | Atributos | Con la edad |
| --- | --- | --- |
| Suben | Experiencia, Análisis, Macro, Reputación, Detectar talento | +1 a +3 por año hasta ~45, después +0 a +1; menos cuanto más alto (E2) |
| Pueden bajar | Creatividad, Mente abierta | Desde los 40, de 0 a −2 por año según el ritmo propio de cada persona, fijado por semilla (como el pico de los jugadores, #1057); a la mitad en las personalidades creativas (`pocket`, `flex`, `architect`) |
| Resto | Las otras 18 | No cambian con la edad; las cambian la experiencia vivida y, en su plan, el entrenamiento del staff |

- **Lo vivido:** Experiencia y Reputación suben por los resultados del club al cierre (E4). A calibrar, +1 por playoffs de liga, final, participación internacional y título, hasta +4 al año por atributo. El campeón suma también la final si la hubo.
- **Dónde se ve:** el nivel y los atributos nuevos, en la ficha y la Base de datos; las causas de cada cambio, en [#2207](https://github.com/nbfrodri/riftlegends/issues/2207).
- **Sin declive físico** (E1) y sin retirada forzada por edad: la retirada del staff llega con la contratación.

## 6. Staff real y ficticio

- **Identidad:** nombre, nacionalidad, idiomas (los de su país; sin país, el de su liga) y nacimiento desde Leaguepedia, con la consulta de los jugadores (D1).
- **Rol conocido:** el snapshot actual dice «Coach» en 713 de 721 apariciones. El pipeline busca en Leaguepedia el rol concreto (head coach, assistant, analista, coach de posición); si no consta, el primero de la plantilla es head coach, el segundo assistant y el resto analistas, marcado como estimado (D2).
- **Atributos**, todos estimados y marcados (D3):
  - Draft, desde los resultados de draft del equipo, como su personalidad.
  - Experiencia y Reputación, desde sus años y títulos en Leaguepedia.
  - El resto, alrededor del nivel del equipo con variación por semilla.
- **Puestos sin datos:** Leaguepedia no lista psicólogos ni, casi nunca, coaches de posición. Esos puestos empiezan vacíos («Sin contratar») y no aportan; con la ampliación de contratación, la IA los cubre y el usuario los contrata.
- **Contenido ficticio:** atributos escritos a mano para los 8 coaches, con la media de Draft que da su dificultad actual (C5).
- **Carreras guardadas:** su copia del contenido no tiene staff; al abrir se genera con esta misma regla (M1).

**Hecho en #1437.** El staff real va en `match.staff` del contenido real (`staff.json`); el detalle de las fuentes y las fórmulas está en el [README del pipeline](../../tools/data-pipeline/README.md#staff-plan-29).

- **Quién:** los coaches de la última plantilla de cada equipo; 149 personas en los 58 equipos.
- **Rol conocido:** la última incorporación al equipo en `RosterChanges` hasta el final de esa plantilla; un rol posterior a la temporada no cuenta. «Coach» a secas no es un rol concreto.
- **Títulos:** como el palmarés de los jugadores: hasta la temporada anterior, ligas principales e internacionales, sin clasificatorios.
- **Puestos:** el contenido no los guarda; salen de `aiPositions` con el rol conocido.
- **Versión:** el staff entra en la versión de contenido de la carrera, no en la de exhibición (draft rápido, Torneo y la temporada de exhibición), porque ninguna partida lo lee. Entra en ella con el primer paso `sim:` que lo lea ([#1442](https://github.com/nbfrodri/riftlegends/issues/1442)).
- **Ficticio:** sigue sin staff hasta C5 (#1442).

**Hecho en #1438.** Esquema v15 (carrera congelada `schema-v14.sql`):

- **Contenido:** una copia sin staff recibe el de sus equipos tras `teams`, desde `packages/persistence/staff-v15.json`, copia congelada del `staff.json` de esta versión (la regla de §6 ya aplicada). Una copia con staff, o sin equipos con staff (el ficticio), no cambia.
- **Estado:** `staffPositions`, los puestos que fijó el manager por equipo; vacío al migrar y al crear. Un equipo que no está ahí tiene los de `aiPositions`, que no se guardan porque salen del contenido. Lo rellena `staff.assign` ([#1600](https://github.com/nbfrodri/riftlegends/issues/1600)) sin otra subida de esquema.
- **Hechos:** no cambian (M1). Abrir, jugar y reabrir lo comprueba la prueba de formatos congelados (#968) con la v14.

## 7. Decisiones del usuario (11-12-2026)

| # | Pregunta | Decisión |
| --- | --- | --- |
| 1 | ¿Cuántos sistemas mejora el head coach? | **Es la excepción:** draft, adaptación y plan de partida, cada uno con su línea en el desglose. Los demás puestos, uno |
| 2 | ¿De dónde sale el rol del staff real? | **Roles de Leaguepedia**; si no constan, por orden de la plantilla y marcado como estimado |
| 3 | ¿Cómo se estiman sus atributos? | **Desde los datos:** Draft por los resultados de draft del equipo, Experiencia y Reputación por años y títulos, el resto alrededor del nivel del equipo con variación por semilla |
| 4 | ¿Cómo de fino es el efecto de Draft en la IA? | **La media de Draft decide la dificultad** (tres niveles, como hoy) y la **Creatividad, los pockets** |
| 5 | ¿Qué frena la pérdida de Creatividad y Mente abierta? | **Ritmo propio por semilla**, a la mitad en las personalidades creativas |
| 6 | ¿Qué pasa con los puestos sin datos reales? | **Empiezan vacíos** y no aportan hasta la ampliación de contratación |
| 7 | Petición del usuario: «depende del jugador a qué gente del staff asigna a qué puestos» | **Los roles son puestos que asigna el manager** (§3): el rol de Leaguepedia es el conocido, que usa la IA; el usuario puede ascender a un assistant o a un analista; cada uno rinde según sus atributos, no su etiqueta. La IA asciende al cubrir un head coach vacante |
| 8 | ¿Una persona puede ocupar dos puestos? | **No: un solo puesto por persona**; asignarla a otro deja vacío el anterior |
| 9 | ¿Cuántos puestos tiene un equipo? | **1 head coach, 1 assistant, hasta 3 analistas, 1 coach por posición y 1 psicólogo**; quien no cabe queda sin puesto |

## 8. Troceado

| # | Issue | Área | Tests |
| --- | --- | --- | --- |
| 1 | [#1436](https://github.com/nbfrodri/riftlegends/issues/1436) `feat(contracts)`: staff attributes, known roles, team positions and position level | `area:core` | C1–C3, R1–R4 |
| 2 | [#1437](https://github.com/nbfrodri/riftlegends/issues/1437) `data`: real staff roles, nationality, birth date and estimated attributes | `area:data-pipeline` | D1–D4, C4 |
| 3 | [#1438](https://github.com/nbfrodri/riftlegends/issues/1438) `feat(persistence)`: migrate saved careers to staff attributes and positions | `area:persistence` | M1–M2 |
| 4 | [#1439](https://github.com/nbfrodri/riftlegends/issues/1439) `feat(core)`: assign staff positions, one per person, and AI promotion to head coach | `area:career` | P2–P5, P8 (lógica pura) |
| 4b | [#1600](https://github.com/nbfrodri/riftlegends/issues/1600) `feat(core)`: staff.assign command and staff position facts | `area:career` | P1, P6, P7 |
| 5 | [#1440](https://github.com/nbfrodri/riftlegends/issues/1440) `feat(desktop)`: staff table and card with radar | `area:ui` | U1–U5, U7, U8 (ficha y tabla) |
| 6 | [#1441](https://github.com/nbfrodri/riftlegends/issues/1441) `feat(desktop)`: career Staff screen to assign positions (hecho, [cómo se ve](#pantalla-staff-de-la-carrera)) | `area:ui` | U6, U7, U8 (pantalla y E2E) |
| 7 | [#1442](https://github.com/nbfrodri/riftlegends/issues/1442) `sim`: head coach draft quality and creativity drive the AI | `area:draft` | C5, S1–S3, S6–S7 |
| 8 | [#1443](https://github.com/nbfrodri/riftlegends/issues/1443) `sim`: head coach adaptation between games | `area:match` | S1, S3–S6 (adaptación). La lectura del meta de los analistas sale a [#1455](https://github.com/nbfrodri/riftlegends/issues/1455), en la Fase 7 |
| 9 | [#1444](https://github.com/nbfrodri/riftlegends/issues/1444) `feat(core)`: staff age curves and known role update at season close (hecho, [§5](#5-edad)) | `area:core` | E1–E6, P9, M2 |

Dependencias: 1 antes de todo; 2, 3 y 4 tras 1; 4b tras 2, 3 y 4; 5 tras 2; 6 tras 4b y 5; 7 y 8 tras 4 y van a la cadena `sim:` cuando la Fase 6 se abra; 9 tras 4.
