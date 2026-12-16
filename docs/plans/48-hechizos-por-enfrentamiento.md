# Plan 48: hechizos de invocador según el enfrentamiento

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §7](#7-decisiones-del-usuario-16-12-2026); troceado en [§4](#4-troceado). Issue [#1267](https://github.com/nbfrodri/riftlegends/issues/1267).
- **Fase:** 7 (va a la cadena `sim:` cuando se apruebe y cierre la 3.5).
- **Depende de:** hechizos como recursos ([plan 08](08-simulacion-de-partida.md#ampliación-27-11-definitivas-y-hechizos-como-recursos-con-recarga-339-374), #374), pares pro por campeón y rol ([datos-reales.md](../decisions/datos-reales.md), #622), identidades y arquetipos (plan 08) y la pantalla de roles y Plan de partida ([plan 09](../archive/plans/09-draft-rapido-en-la-app.md)).
- **Ya decidido y no se reabre:** cada jugador lleva dos hechizos con su recarga real, que cuentan como la ulti solo donde ayudan y se gastan en los dos lados (28-11, [simulacion.md](../decisions/simulacion.md)); Exhaust vale más contra `dive` y `engage` y Cleanse contra dos tipos de CC duro o más (valores aprobados el 28-11); hechizos en el cara a cara y en el registro ([estilo-visual.md](../decisions/estilo-visual.md)); el par se elige según el rival y Ghost tiene jugada propia (petición del usuario del 09-12, #1267).

## 1. Objetivo y alcance

Hoy el par de hechizos es el más usado por el campeón en su rol, sin mirar al rival, y **Ghost** no hace nada. Con este plan el par se elige **antes de cada game según el enfrentamiento**, con su motivo, y Ghost sirve para perseguir y huir.

| Entra | Queda fuera |
| --- | --- |
| Elección del par por reglas del enfrentamiento, con el par pro como punto de partida; la hace el staff en todos los equipos | Runas y objetos |
| Jugada propia de Ghost | Castigo: sigue fijo en el jungla |
| Motivo en el desglose y en la pantalla de roles | Hechizos raros fuera del meta (Clarividencia, Bola de nieve fuera de ARAM) |
| Cuota de cada hechizo por rol calibrada contra Leaguepedia 2026 | |

## Cómo se le explica al jugador

Antes de cada game, cada jugador lleva los hechizos que mejor le van **contra su rival**, no siempre los mismos. Parte de lo que usan los pros con su campeón y cambia uno si el enfrentamiento lo pide: Ignite para matar en una línea favorable o contra curaciones, Exhaust contra quien se lanza encima, Cleanse contra mucho control, Teleport si el plan va a objetivos o la línea es mala, y **Ghost** para perseguir o escapar. En la pantalla de roles ves el par de cada jugador y, al pasar el ratón, por qué lo lleva.

| Dónde | Qué ve |
| --- | --- |
| Roles (tras el draft) | Los dos hechizos de cada jugador con el motivo en el tooltip («Exhaust: su rival es un asesino que se lanza»); los elige el staff, sin selector ([P1](#7-decisiones-del-usuario-16-12-2026)) |
| Cara a cara y registro | Como hoy; Ghost aparece cuando decide una persecución o una huida |
| Guía | Se amplía [Cómo se decide una partida](../guia/partida.md), al implementar |

## 2. Lista de tests

### Elección (`packages/core/match/spell-choice.ts`, pura)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| H1 | **Mismo campeón, rival distinto, par distinto** según la tabla de §3 | Rival que cumple dos reglas: gana la de más peso |
| H2 | Sin ninguna regla, el par es el pro del campeón en su rol, como hoy | Campeón sin par pro: el del rol |
| H3 | Solo se cambia un hechizo del par; Flash se mantiene salvo que el par pro no lo lleve | Par pro con Ghost y Teleport |
| H4 | Castigo nunca cambia en el jungla; nadie más lo lleva | Campeón de jungla en otra posición |
| H5 | Cada elección tiene su motivo en el desglose; sin cambio, «el par habitual» | ES y EN |
| H6 | Determinista y sin azar: misma partida, mismo par; no mueve ningún flujo | Golden con la elección apagada: mismos hechos que hoy |

### Ghost (`packages/core/match/spells.ts`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| G1 | Ghost listo ayuda en las peleas y cazadas donde persigue (tras ganar) o huye (al perder), y se gasta con su recarga | Ghost en recarga: sin efecto |
| G2 | **A igual resto, tener Ghost listo nunca empeora** la disputa en la que ayuda (fast-check) | Dos Ghost enfrentados |
| G3 | Ghost sale en el registro con su causa e icono cuando decide | Huida que no evita la muerte |

### Calibración (grupo lento)

| # | Comportamiento |
| --- | --- |
| K1 | Cuota de cada hechizo por rol en temporadas simuladas con draft de la IA, dentro de ±5 pp de Leaguepedia 2026 (banda nueva) |
| K2 | K12, K16, K28 y K29 de los hechizos, sin ensanchar |

### Interfaz

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | Roles muestra el par y el motivo, sin selector: lo elige el staff | Jugador con el par habitual: «el par habitual» |
| U2 | Capturas de Roles con los hechizos | 1280×720 |

## 3. Diseño

### Reglas

| Hechizo | Entra si | Sustituye |
| --- | --- | --- |
| Ignite | Línea favorable (matchup neto a favor) o rival con `sustain` | Teleport o Heal |
| Exhaust | Rival directo o jungla rival `dive` o `engage` | Heal o Ignite (bot y support) |
| Cleanse | Dos tipos de CC duro o más entre los rivales que llegan a él | Heal o Barrera |
| Teleport | Plan de objetivos o línea desfavorable (top y mid) | Ignite |
| Ghost | Campeón con arquetipo de persecución o kiteo contra rival con mucha movilidad | Teleport o Heal |

- Las reglas tienen peso; se aplica la de más peso si supera un umbral. Pesos y umbral en `rules.spellChoice`, a calibrar con K1.
- La elección usa solo el draft y el plan, que ya se conocen antes del game.

### Ghost

- Como los demás hechizos: valor por jugador vivo en las disputas `fight` y `jungle` (persecución y huida), con recarga real. Valor inicial, el de Heal (100 por 10.000); se calibra con K2.

### `SIM_VERSION`

Cambia los pares y Ghost ya cuenta: sube la versión y se regeneran los goldens, en un solo paso `sim:`.

## 4. Troceado

Issues del milestone de la Fase 7, en el tablero. Los `sim:` esperan al cierre de la 3.5 y van por la cadena.

| # | Issue | Tests | `sim:` |
| --- | --- | --- | --- |
| 1 | [#1267](https://github.com/nbfrodri/riftlegends/issues/1267) `sim`: pick summoner spells by matchup | H1–H6 | Sí |
| 2 | [#1667](https://github.com/nbfrodri/riftlegends/issues/1667) `sim`: Ghost chases and escapes, calibrated against pro spell shares | G1–G3, K1, K2 | Sí |
| 3 | [#1668](https://github.com/nbfrodri/riftlegends/issues/1668) `ui`: summoner spells and their reason in Roles | U1, U2 | No |

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Las reglas alejan la cuota del pro | K1 con banda; el par pro sigue de partida |
| Ghost desequilibra peleas | Valor bajo inicial y K2 sin ensanchar |

## 6. Qué cambia en otros planes

- [Plan 08](08-simulacion-de-partida.md): la sección de hechizos pasa de «par más usado» a «par elegido» y Ghost gana fila.

## 7. Decisiones del usuario (16-12-2026)

Todas las recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| P1 | ¿Quién elige el par del equipo del usuario? | **El staff, solo**; el usuario lo ve con su motivo en Roles |
| P2 | ¿Cuántos hechizos cambia una regla? | **Uno**; Flash casi siempre se queda |
