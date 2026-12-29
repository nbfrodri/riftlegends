# Plan 50: jugadores con varios roles y cambios de rol

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §9](#9-decisiones-del-usuario-16-12-2026); troceado en [§10](#10-troceado). Hechos #1700, #1701, #1702, #1703 y #1708. Issue [#1684](https://github.com/nbfrodri/riftlegends/issues/1684).
- **Fase:** 6. Lo que cambia la partida espera al cierre de la 3.5 y va por la cadena `sim:` ([§7](#7-qué-cambia-la-partida-y-qué-espera)).
- **Depende de:** datos reales ([plan 11](11-datos-reales.md): `history.ts`), campeones fuera de posición ([plan 08, #1289](08-simulacion-de-partida.md#ampliación-16-12-campeones-fuera-de-sus-posiciones-1289)), entrenamiento ([plan 20](20-entrenamiento-y-scrims.md)), curvas de edad ([plan 16](16-curvas-de-edad.md)), staff ([plan 29](29-staff.md): coach de posición), decisiones de los jugadores ([plan 17](17-decisiones-de-jugadores.md)), scouting ([plan 19](19-scouting.md)) y regens y retiradas (ampliación del plan 16, en redacción en paralelo; [§6](#6-relación-con-regens-y-retiradas)).
- **Ya decidido y no se reabre:** un campeón fuera de sus posiciones cuesta unos 20 puntos de victorias y la Versatilidad lo reduce hasta la mitad (16-12, [simulacion.md](../decisions/simulacion.md)); la mejora se entrena con coste de oportunidad, coach de posición, ética y edad (16-12, [plan 20](20-entrenamiento-y-scrims.md#7-decisiones-del-usuario-16-12-2026)); support +1 año en la curva de edad (11-12, [plan 16](16-curvas-de-edad.md#10-decisiones-del-usuario-11-12-2026)); un puesto de coach por posición (11-12, [plan 29](29-staff.md#7-decisiones-del-usuario-11-12-2026)); los atributos de los rivales se ven como rangos ([plan 19](19-scouting.md)).

## 1. Objetivo y alcance

Hoy cada jugador tiene un solo rol y juega siempre en él. Con este plan cada jugador tiene un **dominio** de 0 a 100 en cada una de las cinco posiciones: 100 en su rol principal, un valor alto en los roles que ya ha jugado (desde Leaguepedia) y poco o nada en el resto. Jugar en una posición con poco dominio cuesta en la partida, el dominio se entrena y sube jugando, y la IA mueve a un jugador de posición cuando le falta alguien.

| Entra | Queda fuera |
| --- | --- |
| Dominio por (jugador, posición), principal y secundarios desde el historial de Leaguepedia | Rol por partida en ligas menores o SoloQ real (sin datos) |
| Alineación: quién juega cada posición, para el usuario y para la IA | Cambiar de posición entre mapas de una serie (la alineación vale para toda la serie) |
| Coste en la partida de jugar con poco dominio, junto al del campeón fuera de posición | Moral o peticiones por jugar fuera de su rol (plan 21, si hace falta) |
| Reconversión: entrenar otra posición (plan 20) y subir dominio jugando | Draft rápido y Torneo: siguen con las plantillas del contenido, todos en su rol |
| Cambio del rol principal en la pretemporada | Fichajes por necesidad de posición: los decide el mercado (plan 17) leyendo el dominio |
| Regens con rol secundario (con el plan de regens) | |
| Ficha, alineación, entrenamiento y causa en el registro de la partida | |

## Cómo se le explica al jugador

Cada jugador tiene su posición principal y, a veces, otras en las que ya ha jugado: Caps jugó de ADC en 2020 y Zven de support en 2022 y 2023. En la ficha ves su **dominio** en cada posición. Puedes alinear a cualquiera en cualquier posición, pero con poco dominio rinde peor en lo propio de esa posición (un mid de ADC farmea y se posiciona peor), y la Versatilidad lo suaviza. Si quieres reconvertir a alguien, entrénale esa posición y dale partidas en ella: su dominio sube semana a semana, y si acaba jugando más en la nueva, en la pretemporada pasa a ser su posición principal.

| Dónde | Qué ve |
| --- | --- |
| Ficha del jugador | «Posiciones»: la principal y las que domina, con su dominio (rango, si no es tuyo) y un tooltip con de dónde sale |
| Plantilla > Alineación | Las cinco posiciones con su jugador; al elegir, cada candidato con su **nivel en esa posición** y aviso con el coste si la domina poco, antes de guardar |
| Entrenamiento | Opción «Posición: ADC» en el foco del jugador, con lo que subió la semana anterior |
| Preparación (plan 20) | La alineación de la serie y el aviso si alguien juega fuera de su principal |
| Registro de la partida | Causa «fuera de su posición» en las disputas de la posición, con el dominio |
| Guía | Una página nueva, `docs/guia/posiciones.md`, al implementar |

## 2. Lista de tests

### 2.1 Datos (`tools/data-pipeline`)

| # | Comportamiento | Casos límite |
| --- | --- | --- |
| D1 | `history.json` guarda, por temporada, las partidas por posición; `games` es su suma y `careerStrength` no cambia | Fila sin `IngameRole`: cuenta su `Role`; sin ninguno, suma a `games` y a ninguna posición |
| D2 | **Dominio secundario:** con 5 o más partidas en una posición que no es la principal, `40 + round(55 × w / (w + 20))`, con `w` = partidas ponderadas 0,85 por año (como `careerStrength`: la temporada anterior cuenta entera) más las de la temporada actual con peso 1 | 4 partidas: no hay secundario; un jugador con dos secundarios |
| D3 | El principal es el rol del contenido (temporada actual), aunque tenga más partidas en otra posición | Ghost: principal support, ADC 89 |
| D4 | `players.json` lleva `roles` (`[{ role, mastery }]`) solo con los secundarios, ordenados por posición; mismos bytes en dos ejecuciones; solo ids del contenido | Jugador sin historial: sin `roles` |
| D5 | Test con el contenido real: Caps ADC 60–70, Zven support 75–90, Xiaohu top 70–85 | Datos actualizados: el test dice qué jugador cambió |

### 2.2 Núcleo (`packages/core/players/roles.ts`, puro, sin azar)

| # | Comportamiento | Casos límite |
| --- | --- | --- |
| R1 | `roleMastery`: 100 en el principal, el valor del estado en los secundarios y 0 en el resto, salvo las posiciones cercanas (mid–top y ADC–support), que parten de 25 | Secundario por debajo de 25 en una cercana: se queda el mayor |
| R2 | **Nivel en la posición:** en el principal, su nivel; en otra, nivel + (media ponderada con los pesos de esa posición − con los de la principal) × 1,3, con los pesos de `contracts/player-level.ts`, redondeo mitad hacia par | ADC, con seis atributos clave |
| R3 | **Coste:** `coste = MÁX × (100 − dominio) / 100 × (1 − Versatilidad / 200)`, en punto fijo; 0 con dominio 100 | Versatilidad 100: la mitad |
| R4 | **Más dominio o más Versatilidad, igual o menos coste** (fast-check) | Dominio 0 y 100 |
| R5 | **Junto al campeón fuera de posición:** los dos multiplican los mismos atributos, `(1 − coste_posición) × (1 − coste_campeón)`, cada uno con su causa; añadir uno nunca mejora (fast-check) | Mid en jungla con Lucian: los dos |
| R6 | **Principal nuevo:** en la pretemporada, la posición con más dominio; en empate, la actual. Nunca cambia a mitad de temporada | Dos posiciones a 100 |

### 2.3 Partida (`packages/core/match`, cadena `sim:`)

| # | Comportamiento | Casos límite |
| --- | --- | --- |
| S1 | A igual resto, el mismo jugador con dominio 0 y Versatilidad 0 gana unos 15 puntos menos ([P1](#9-decisiones-del-usuario-16-12-2026)) que en su principal (Monte Carlo, 600 pares por lado, como F2 del plan 08) | Dominio 64: proporcional a R3 |
| S2 | El coste toca los atributos clave de la posición (los de `player-level.ts`) en las disputas de esa posición, no la maestría de campeones, que ya cuenta aparte | Mid de ADC con un ADC que nunca jugó: coste de posición más la reserva de maestría de hoy (`versatility / 2`) |
| S3 | Causa `offRole` con la posición y el dominio; ninguna en el principal | ES y EN |
| S4 | Con todos en su principal, la partida da los mismos bytes que antes | Golden de temporada |
| S5 | Bandas K1–K5 sin ensanchar | — |

### 2.4 Carrera (`packages/core/career`, `training`)

| # | Comportamiento | Casos límite |
| --- | --- | --- |
| C1 | **Alineación:** `career.setLineup` acepta cinco jugadores distintos de tu equipo, uno por posición; hecho `lineup.set`; por defecto, los titulares del contenido | Jugador de otro equipo o repetido, o más importados titulares que plazas ([D6](17-mercado.md#7-decisiones-del-usuario-21-12-2026)): rechazado con motivo |
| C2 | Si un titular sale del equipo, su hueco lo cubre la regla de la IA (C3) y Inicio lo avisa | Sin nadie: el de más nivel en esa posición |
| C3 | **IA:** elige la alineación que maximiza la suma del nivel en la posición menos el coste; empate por id | 5 titulares en su principal: nunca mueve a nadie (fast-check) |
| C4 | **IA con hueco:** sin nadie en una posición, mueve al mejor candidato | Equipo sin ADC y con un suplente mid con ADC 64: juega él de ADC |
| C5 | **Sube jugando:** cada partida oficial en la posición suma `k × (100 − dominio) / 100`; un game de scrim, la mitad | Principal a 100: no cambia |
| C6 | **Sube entrenando:** foco «Posición» del plan 20, con la calidad del coach de **esa** posición, la ética y la edad; el entrenamiento solo llega a 90; de 90 a 100, solo con partidas oficiales | Sin coach de esa posición: valor base |
| C7 | Más ética, mejor coach o menos edad nunca dan menos subida (fast-check); de 0 a 60 en un split ([P2](#9-decisiones-del-usuario-16-12-2026)) | Ética 0 |
| C8 | **Baja sin jugar:** desde la cuarta semana sin jugar ni entrenar, 1 punto cada 2 semanas, hasta la mitad de su máximo; vale también para el principal | Perkz un año de ADC: mid de 100 a 76 |
| C9 | En la pretemporada aplica R6 y emite `player.mainRoleChanged`; la curva de edad usa el principal nuevo (support +1) | Reconvertido a support |
| C10 | Determinista: mismos hechos, mismo dominio y misma alineación de la IA | Reabrir a mitad de semana |

### 2.5 Regens (con la ampliación del plan 16)

| # | Comportamiento | Casos límite |
| --- | --- | --- |
| G1 | Un 10 % de los regens nace con una posición secundaria de 40 a 60, elegida por las parejas de §3 con su peso; flujo `regens.roles` | Regen support: lo más probable, ADC o jungla |
| G2 | Misma semilla, mismos secundarios | — |

**Hecho en #1708** (`drawSecondRole`, en `players/regen-traits.ts`), con la hornada de #1690. El flujo `regens.roles` es el ámbito `regenRoles` = 30. El regen lleva el campo `roles` del contenido, así que la ficha y los filtros de #1703 lo leerán sin cambios. Jungla y ADC no forman pareja: ningún pro ha jugado las dos.

### 2.6 Persistencia e interfaz

| # | Comportamiento | Casos límite |
| --- | --- | --- |
| H1 | Migración: una carrera guardada toma los secundarios de su copia del contenido; sin `roles`, solo el principal; alineación por defecto | Carrera de antes del plan |
| H2 | El estado guarda solo los dominios distintos de los de R1 (secundarios y lo entrenado) | 10 temporadas: tamaño dentro de los presupuestos del plan 13 |
| U1 | Ficha: «Posiciones» con la principal y las de dominio 40 o más; de otros equipos, rango según el plan 19 | Sin secundarios: solo la principal |
| U2 | Alineación en 1280×720 con selectores del ui-kit; al elegir a alguien con poco dominio, aviso con el coste antes de guardar; guardar lo permite | ES y EN; lector de pantalla |
| U3 | Base de datos y Mercado: el filtro de posición puede incluir a quien tiene dominio 60 o más | Filtro sin la opción: solo el principal |

### 2.7 Bandas (grupo lento)

| # | Comportamiento | Casos límite |
| --- | --- | --- |
| B1 | 10 temporadas IA contra IA, 20 semillas: como mucho un 3 % de las series con algún titular fuera de su principal | Con regens y retiradas |
| B2 | Cada reconversión de la IA cubre un hueco real (C4) | — |

## 3. Datos: qué da Leaguepedia

**Fuente.** `ScoreboardPlayers` tiene, por jugador y partida, `Role` (el de la plantilla) e `IngameRole` (el que jugó). El pipeline ya los lee así en `games.ts`: primero `IngameRole` y, si falta, `Role`. Hoy `history.ts` cuenta solo las partidas por jugador y año (`GROUP BY SP.Link`), sin el rol. Basta con agrupar también por `SP.IngameRole`.

**Comprobación (16-12-2026).** La caché local no tiene el rol por año: el historial solo guarda partidas por jugador, y los marcadores con rol son de la temporada actual, en la que ningún jugador del contenido jugó dos posiciones. Se hizo **una sola consulta** agregada con el cliente del pipeline (su ritmo de Cargo y huellas en los desambiguadores, caché aparte): partidas por jugador, año e `IngameRole` en las ligas principales de 2019 a 2025, con el mismo filtro que `history.ts`. Fueron 9 páginas y 4.474 filas.

| Dato | Valor |
| --- | --- |
| Pros con 10+ partidas en 2019–2025 | 1.508 |
| Con 10+ partidas en una segunda posición | 54 (3,6 %) |
| Parejas de esos 54 | mid–top 17, ADC–support 10, mid–ADC 6, jungla–support 6, mid–support 4, top–support 3, jungla–top 3, jungla–mid 3, top–ADC 2 |
| Jugadores del contenido con 5+ partidas en otra posición | 21 de 385 |

**Ejemplos reales** (partidas por año en ligas principales; dominio con la fórmula de D2; Versatilidad del contenido):

| Jugador | Principal hoy | Historial | Dominio secundario | Versatilidad |
| --- | --- | --- | --- | --- |
| Perkz (hoy staff, fuera del contenido de jugadores) | Mid (hasta 2024) | ADC: 51 en 2019 y 33 en 2020; mid desde 2021 | ADC 75 | — |
| Caps (G2) | Mid | 2020: 35 de mid y 34 de ADC (el cambio con Perkz) | ADC 64 | 85 |
| Zven (Cloud9) | ADC | Support: 32 en 2022 y 59 en 2023; ADC antes y después | Support 82 | 63 |
| Xiaohu (Weibo) | Mid | Top toda la temporada 2021 (97); mid el resto | Top 79 | 81 |
| Ghost (KT) | Support | ADC 335 partidas en 2019–2025; support en 2026 | ADC 89 | 72 |
| Kakkun (DFM) | ADC | Mid en 2022 y 2024; ADC en 2025 | Mid 73 | 73 |
| Hiro02 (TSW) | Top | Mid en 2021 y 2023, jungla 7 en 2024 | Mid 75, jungla 53 | 69 |
| Vsta (SHG) | Support | ADC en 2020 (35) | ADC 64 | 82 |
| ShowMaker (DK) | Mid | ADC 10 partidas | ADC 51 | 90 |

**Contenido publicado (#1701, 22-12-2026):** 22 de 385 jugadores tienen secundario, dos de ellos dos (Hiro02 y Artemis). Las segundas divisiones no llevan `roles`, porque no tienen historial.

Ghost y Kakkun son reconversiones recientes: el principal es la posición de la temporada actual, aunque el historial tenga más partidas en otra.

## 4. Diseño

### Dominio

- Estado por (jugador, posición), entero 0–100. El principal vale 100 al crear la carrera; los secundarios salen de `roles` del contenido (D2); el resto, de R1.
- **Posiciones cercanas** (mid–top, ADC–support): parten de 25 porque son las parejas que más se dan en los datos (§3) y comparten línea o tipo de juego.
- La subida acumula en punto fijo y el entero sube al cruzar cada punto, como la mejora del plan 20 (T5).

### Coste en la partida

- Usa el mismo camino que el campeón fuera de posición del plan 08: en las disputas de la posición, los atributos clave de esa posición cuentan como un porcentaje más bajo. Los dos costes se multiplican (R5).
- `MÁX` se calibra para que S1 dé lo que fijó P1 (unos 15 puntos). La Versatilidad lo reduce hasta la mitad, igual que en el plan 08.
- La maestría de campeones no cambia: un mid de ADC con Jinx, que nunca jugó, ya pierde por la reserva de maestría. Por eso el coste de posición es menor que el de campeón (P1: unos 15 puntos frente a 20).

### Alineación

- Dato de la carrera por equipo: `Map<Role, PlayerId>`. Hoy el núcleo elige a los titulares por `player.role` (`content/content-index.ts`); pasa a leer la alineación, y el pool de cada jugador se filtra por la posición que juega.
- La del usuario cambia con `career.setLineup` y vale hasta que la cambie; la de la IA se calcula antes de cada serie (C3) sin hecho propio, porque sale del estado.
- Un cambio en el que nadie pierde se guarda al momento; el aviso con «Guardar» y «Cancelar» sale solo si alguien pierde ([plan 15](15-plantilla.md)).
- El nivel en la posición (R2) es lo que ve el usuario para decidir. La partida no lo usa: lee los atributos con el coste.

### Reconversión

- Plan 20: el foco de la semana suma la opción «Posición» en lugar del área de atributos (mismo coste de oportunidad). «Lo decide el coach» la elige si el jugador fue titular fuera de su principal en la última serie.
- La IA entrena igual: si mueve a alguien (C4), su coach le da el foco de esa posición mientras dure.

### Hechos

| Hecho | Campos |
| --- | --- |
| `lineup.set` | `team`, `positions` (cinco ids) |
| `training.applied` (plan 20) | Suma la subida de dominio por jugador, con desglose |
| `player.mainRoleChanged` | `player`, `from`, `to` (pretemporada) |

La subida por partidas sale de las series ya guardadas (cada línea lleva su posición), sin hecho nuevo.

### Hecho en #1702

`packages/core/players/roles.ts` tiene R1–R6 como funciones puras. Nadie las lee todavía.

- `MÁX` es un parámetro de `offRoleCost`: su valor sale de S1 (#1704).
- El coste lleva dos causas, el dominio que falta y lo que devuelve la Versatilidad. Al juntarlo con el del campeón, el factor lleva una por cada coste.
- R1 da los dominios **al crear la carrera**, con el principal a 100. R6 recibe los de la carrera, donde el principal puede haber bajado (C8); si siempre valiera 100, nunca cambiaría.
- Si dos posiciones nuevas empatan por encima de la actual, gana la primera en el orden Top, Jungla, Mid, ADC y Support.

### Hecho en #1703

- `content.database` da a cada jugador `positions`: la principal y las de dominio 40 o más, de más a menos (`knownPositions`). La ficha y los filtros leen ese campo.
- **Ficha:** las posiciones van bajo el nombre, en el retrato (#2002), y sustituyen al rol suelto. El tooltip dice qué cuesta jugar ahí, sin cifra: la fija S1 (#1704).
- **Filtros:** «Incluir posiciones secundarias» suma a quien tiene dominio 60 o más en una posición elegida. Su fila lleva el icono de esa posición y el dominio. Sin posición elegida, la opción está desactivada.
- **Valor exacto para todos**, también de otros equipos y fuera de una carrera (el del contenido), como el resto de atributos. El rango llega con el scouting (#1641).

## 5. Qué cambia en otros planes

- [Plan 08](08-simulacion-de-partida.md#ampliación-16-12-campeones-fuera-de-sus-posiciones-1289): el coste de campeón y el de posición se multiplican (R5).
- [Plan 11](11-datos-reales.md): `history.ts` agrupa por posición y `players.json` suma `roles`. La consulta nueva invalida la caché del historial: unas 14 peticiones (2 páginas por año) y unos 3 minutos en el workflow; sube `content_version`.
- [Plan 16](16-curvas-de-edad.md): el ajuste del rol usa el principal de la pretemporada (C9).
- [Plan 17](17-decisiones-de-jugadores.md): `minutes` cuenta como titular en cualquier posición; las necesidades de plantilla de la IA cuentan a quien tiene dominio 60 o más.
- [Plan 19](19-scouting.md): el dominio de otros equipos se ve como rango.
- [Plan 20](20-entrenamiento-y-scrims.md): foco «Posición» (C6).
- [Plan 29](29-staff.md): el coach de posición entrena y ayuda a quien juega su posición, no a quien la tiene de principal.
- [Plan 42](42-estadisticas-pro.md): cada partida se compara con la media de la posición jugada.

## 6. Relación con regens y retiradas

El plan de regens y retiradas (ampliación del plan 16, rama `docs/regens-retirements`) se escribe a la vez. Puntos de contacto:

| Ese plan | Este plan |
| --- | --- |
| G2: el rol de cada regen va a la posición con más hueco en su región | Ese rol es su principal; G1 de este plan le añade a veces un secundario |
| Los huecos por región cuentan titulares por rol | Cuentan por principal; un secundario no tapa un hueco |
| Exjugadores al staff como coach «de su posición» | Su posición es el principal al retirarse |
| Agente libre: la curva sigue y baja el juego en equipo | Sus dominios bajan como en C8 |
| Retiradas que vacían una posición de un equipo IA | C4 lo cubre hasta que el mercado ficha; B1 lo mide |

Si los regens llegan antes, G1 se añade a su generador; si llega antes este plan, el generador de regens lee el campo `roles` ya existente.

## 7. Qué cambia la partida y qué espera

| Pieza | ¿Cambia la partida? | Espera al cierre de la 3.5 |
| --- | --- | --- |
| Datos: posiciones en `history.json` y `roles` en `players.json` (D1–D5) | No; solo `content_version` | No (excepción del 15-12 para la cabecera de los goldens) |
| Núcleo puro: dominio, nivel en la posición, coste (R1–R6) | No, hasta que la partida lo lea | No |
| Ficha con posiciones y filtro (U1, U3) | No | No |
| Coste en la partida y causa (S1–S5) | **Sí** | **Sí**, por la cadena `sim:` |
| Alineación del usuario y de la IA (C1–C4, U2) | **Sí**: cambia quién juega | **Sí** |
| Subida, bajada, entrenamiento y principal nuevo (C5–C10) | **Sí**, a través de la alineación y el coste | La lógica pura no; aplicarla en la carrera, sí |
| Regens con secundario (G1, G2) | Sí, con los regens | Con el plan de regens |

## 8. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Los atributos son percentiles dentro de la posición principal: el «farmeo» de un mid no es el de un ADC | R2 solo orienta al usuario; la partida usa el coste, calibrado con S1 |
| Doble castigo con la maestría de campeones | El coste toca solo los atributos clave de la posición (S2) y P1 lo deja por debajo del de campeón |
| La IA mueve jugadores de más | C3 nunca mueve con cinco en su principal; B1 en el grupo lento |
| Microgestión de la alineación | Por defecto, los titulares del contenido; solo se toca si el usuario quiere |
| Caché del historial invalidada | 14 peticiones al ritmo de Cargo; `--offline` falla hasta que el workflow guarde la caché nueva |

## 9. Decisiones del usuario (16-12-2026)

Todas las recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| P1 | ¿Cuánto pierde, en victorias, un jugador en una posición que nunca jugó (dominio 0, Versatilidad 0)? | **Unos 15 puntos**: la maestría de campeones ya le cuesta aparte; con Versatilidad 70, unos 10, y Caps de ADC (64, Versatilidad 85), unos 3 |
| P2 | ¿Cuánto tarda una reconversión, de una posición nunca jugada a dominio 60? | **Un split** (unas 12 semanas) entrenándola y jugando en ella |
| P3 | ¿Cómo cambia el rol principal? | **Solo, en la pretemporada:** la posición con más dominio (R6) |
| P4 | ¿Dónde se cambia la alineación? | **En Plantilla**, y vale hasta que la cambies; la preparación la muestra y avisa |
| P5 | ¿Hasta dónde llega la IA? | **Solo mueve a alguien cuando le falta una posición** y lo entrena mientras tanto; el mercado rellena |

## 10. Troceado

Issues del milestone de la Fase 6, en el tablero. **Espera** = espera al cierre de la 3.5; **`sim:`** = va por la cadena y sube `SIM_VERSION`.

| # | Issue | Tests | Depende de | Espera |
| --- | --- | --- | --- | --- |
| 1 | [#1700](https://github.com/nbfrodri/riftlegends/issues/1700) `data`: games per position in the player history (IngameRole) | D1 | — | No |
| 2 | [#1701](https://github.com/nbfrodri/riftlegends/issues/1701) `data`: secondary positions with mastery in the player content | D2–D5 | #1700 | No; solo `content_version` |
| 3 | [#1702](https://github.com/nbfrodri/riftlegends/issues/1702) `core`: position mastery, level in a position and off-role cost | R1–R6 | #1701 | No (lógica pura) |
| 4 | [#1703](https://github.com/nbfrodri/riftlegends/issues/1703) `ui`: positions on the player card and secondary positions in filters | U1, U3 | #1701, #1702 | No |
| 5 | [#1704](https://github.com/nbfrodri/riftlegends/issues/1704) `sim`: off-role cost in the match with its cause | S1–S5 | #1702, #1289 | `sim:` |
| 6 | [#1705](https://github.com/nbfrodri/riftlegends/issues/1705) `career`: lineup for the user and the AI, with saved-career migration | C1–C4, C10, H1, H2, B1, B2 | #1702, #1704 | Sí |
| 7 | [#1706](https://github.com/nbfrodri/riftlegends/issues/1706) `ui`: lineup in the squad screen with the off-role warning | U2 | #1705 | Sí, para guardarla |
| 8 | [#1707](https://github.com/nbfrodri/riftlegends/issues/1707) `training`: position mastery rises, decays and changes the main role | C5–C9 | #1702, #1642 | La lógica pura no; aplicarla, sí |
| 9 | [#1708](https://github.com/nbfrodri/riftlegends/issues/1708) `core`: regens born with a secondary position | G1, G2 | #1702, plan de regens | Con los regens |
