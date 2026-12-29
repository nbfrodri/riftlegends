# Plan 29, ampliación: sugerencias del staff en el draft

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §6](#6-decisiones-del-usuario-16-12-2026); troceado en [§4](#4-troceado). Issue [#1089](https://github.com/nbfrodri/riftlegends/issues/1089). Ampliación del [plan 29](29-staff.md) (§4, fila «Sugerencias en el draft»), prevista en el triaje del 11-12.
- **Fase:** 6.
- **Depende de:** [#1276](https://github.com/nbfrodri/riftlegends/issues/1276) (adelantado a la Fase 6 por [P1](#6-decisiones-del-usuario-16-12-2026)) y su [plan 59](59-draft-con-el-coach.md): la consulta de la ayuda (#2139) y su panel (#2140), puestos del staff ([plan 29](29-staff.md), [#1600](https://github.com/nbfrodri/riftlegends/issues/1600)), lectura del meta de cada equipo ([plan 18](18-meta-y-parches.md#lectura-de-cada-equipo)) e IA de draft ([plan 07](../archive/plans/07-ia-de-draft.md)).
- **Ya decidido y no se reabre:** el assistant coach sugiere picks y bans con su razón, que es el desglose de la IA de draft ([IDEA §7](../../IDEA.md#staff)); la sugerencia usa sus atributos Preparación, Lectura en vivo y Gestión de pools ([plan 29 §4](29-staff.md#4-qué-sistema-lee-cada-atributo)); un puesto vacío no aporta (11-12); cada equipo draftea con la lectura del meta de su staff (03-12); en draft rápido y Torneo, sin staff, la ayuda es la de #1276.

## 1. Objetivo y alcance

Cuando el usuario draftea él en la carrera, en su turno puede **pedir una recomendación** a su assistant coach. La recomendación propone campeones con su razón, y **su calidad sale del assistant**: de sus atributos y de la lectura del meta que tiene el staff. Un buen assistant acierta más; uno flojo se equivoca como se equivocaría la IA de un coach flojo, y su error se ve en el desglose.

| Entra | Queda fuera |
| --- | --- |
| Calidad de «Pedir ayuda» en la carrera según el assistant coach | El botón, su desglose y el draft delegado en todos los modos (#1276) |
| La sugerencia usa la lectura del meta del staff | Calcular esa lectura: la da el [plan 18](18-meta-y-parches.md#lectura-de-cada-equipo) con los analistas o el head coach (#997) |
| Número de opciones, límite de consultas y si sale sola | Probabilidad de victoria tras el draft (plan 37) |
| Línea del assistant en el desglose | Contratar al assistant (ampliación de contratación del plan 29) |

## Cómo se le explica al jugador

Cuando draftees tú en la carrera, en tu turno puedes pulsar «Pedir ayuda» y tu assistant coach te propone campeones con su razón, igual que la lectura de la IA. No elige por ti: la propuesta queda marcada y tú decides. Lo bien que acierta depende de tu assistant: su preparación contra el rival, su lectura del draft en vivo y cómo conoce los campeones de tus jugadores, y de cómo lee el meta tu staff. Si no tienes assistant, no hay a quién pedir ayuda. En draft rápido y Torneo la ayuda la da el coach del equipo, como siempre.

| Dónde | Qué ve |
| --- | --- |
| Tablero del draft, tu turno | «Pedir ayuda» junto a confirmar |
| Panel de la sugerencia | Tres campeones, ordenados, cada uno con «Motivos» y «En contra» en palabras y barras, como la lectura de la IA |
| Cabecera del panel | «Tu assistant coach, *nombre*», su nivel en el puesto y «Lee el meta según tu staff» |
| Sin assistant | El botón desactivado, con «Sin assistant coach» en el tooltip |
| Assistant buscando candidatos al empezar la serie ([plan 58](58-busqueda-de-candidatos.md#qué-deja-de-hacer)) | El botón desactivado, con «Tu assistant coach está buscando candidatos» |
| Guía | La sección de la ayuda en `docs/guia/draft.md` y en `docs/guia/staff.md`, al implementar |

## 2. Lista de tests

### Núcleo (`packages/core/ai`, `staff`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| T1 | **Determinista:** mismo draft, misma semilla y mismo staff dan la misma sugerencia; pedirla otra vez o tras cerrar y reabrir, igual | Reabrir a mitad del draft |
| T2 | **Usa la lectura del meta del staff:** si el staff lee mal un campeón, la sugerencia sigue su lectura y no el tier real | Lectura igual a la real: igual que sin lectura |
| T3 | **Su desglose coincide con el de la IA de draft:** con los mismos ajustes (dificultad, personalidad, lectura), la sugerencia y su desglose son los de `ai.decided` para ese turno | Turno de veto y turno de pick |
| T4 | **Más atributo nunca empeora la sugerencia:** a igual resto, subir Preparación, Lectura en vivo o Gestión de pools no baja su nivel de dificultad (fast-check) | Justo en un umbral |
| T5 | **Solo lee sus tres atributos:** cambiar cualquier otro atributo del assistant no cambia la sugerencia (fast-check) | Assistant con Creatividad extrema |
| T6 | **Pedir ayuda no cambia nada:** con y sin pedirla, mismos hechos del rival, del draft y de la partida | Pedirla en todos los turnos |
| T7 | Nunca sugiere un campeón ilegal (vetado, elegido o bloqueado por fearless) | Último pick con pocos campeones libres |
| T8 | Sin assistant en la carrera no hay ayuda: el botón se desactiva y nadie la sustituye ([P6](#6-decisiones-del-usuario-16-12-2026)) | Assistant ascendido a head coach a mitad de serie: cuenta desde la siguiente serie. Assistant que vuelve de una búsqueda a mitad: igual |
| T9 | En draft rápido y Torneo, la ayuda es la de #1276, sin cambios | Equipo sin coach |

### UI (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | «Pedir ayuda» abre el panel con tres opciones ordenadas ([P2](#6-decisiones-del-usuario-16-12-2026)); elegir una la deja como vista previa, sin confirmarla | Cambiar de turno con el panel abierto: se cierra |
| U2 | La cabecera nombra al assistant y su nivel; las razones salen en palabras y barras, sin cifras en punto fijo ni signos | ES y EN; lector de pantalla |
| U3 | Sin límite de consultas ni sugerencia que salga sola: solo al pulsar ([P3 y P4](#6-decisiones-del-usuario-16-12-2026)) | Pulsar dos veces en el mismo turno: la misma sugerencia |
| U4 | Cabe en el tablero a los cuatro tamaños de #503 sin mover el tablero; capturas visuales; E2E de pedir ayuda en una serie de la carrera | |

## 3. Diseño

La sugerencia es la **IA de draft del propio equipo** ejecutada para el turno del usuario, sin confirmar, con estos ajustes:

| Ajuste | De dónde sale |
| --- | --- |
| Dificultad | La media de Preparación, Lectura en vivo y Gestión de pools da uno de los tres niveles, con los umbrales del head coach ([P5](#6-decisiones-del-usuario-16-12-2026)) |
| Lectura del meta | La del staff del equipo ([plan 18](18-meta-y-parches.md#lectura-de-cada-equipo)) |
| Personalidad | La del equipo, la misma que usa el draft delegado (plan 29 §4: los atributos dicen cuánto sabe; la personalidad, cómo draftea) |
| Opciones | La elegida y sus dos primeras alternativas de `ai.decided` |

- **RNG:** un flujo propio (`assist`, derivado de semilla, serie, game y turno), separado del de la IA rival, así que pedir ayuda no cambia nada más (T6).
- **Sin hecho nuevo:** no hay límite de consultas y la sugerencia se recalcula igual tras reabrir.
- **Desglose:** las causas son las de la IA; la cabecera nombra al assistant y su puesto, como pide el plan 29 (S6).
- **`SIM_VERSION` y goldens:** sin cambios. La IA rival y la partida no cambian.

## 4. Troceado

Issues del milestone de la Fase 6, en el tablero, cada uno con su label `area:*`. #1625 va tras #2139 y #1626, tras #1625 y #2140 ([plan 59 §4](59-draft-con-el-coach.md#4-troceado-y-orden-con-1625-y-1626)).

| # | Issue | Tests |
| --- | --- | --- |
| 1 ✅ | [#1625](https://github.com/nbfrodri/riftlegends/issues/1625) En carrera, `draft.advice` usa los puestos al iniciar la serie. Devuelve `assistant` con `name` y `level`, o `null` y `options` vacías si falta. En draft rápido y Torneo se omite `assistant`. | T1–T9 |
| 2 ✅ | [#1626](https://github.com/nbfrodri/riftlegends/issues/1626) El panel compartido muestra el nombre y nivel del assistant. En carrera, `draft.view.assistant` dice cómo estaba al empezar la serie: disponible, sin assistant o buscando candidatos. Solo se consulta `draft.advice` al pedir ayuda. | U1–U4 |

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| #1276 iba en la Fase 7 | Adelantado a la Fase 6 ([P1](#6-decisiones-del-usuario-16-12-2026)) |
| Una sugerencia mala parece un fallo del juego | La cabecera dice quién la da y su nivel; el desglose enseña por qué |
| El draft delegado y el rival aún usan el tier del contenido | #998 podrá pasar la lectura a `decideTurn`, como ya hace la ayuda |

## 6. Decisiones del usuario (16-12-2026)

Todas las recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| P1 | #1276 estaba en la Fase 7. ¿Qué se mueve? | **#1276 se adelanta a la Fase 6** |
| P2 | ¿Cuántas opciones da? | **Tres**, ordenadas, cada una con su desglose |
| P3 | ¿Límite de consultas por draft? | **Sin límite**: pedirla otra vez da lo mismo |
| P4 | ¿Aparece sola? | **Solo al pedirla** |
| P5 | ¿Cómo decide el assistant la calidad? | **La media de sus tres atributos** da uno de los tres niveles de dificultad, como el head coach |
| P6 | ¿Qué pasa sin assistant en la carrera? | **No hay ayuda**: el botón se desactiva («Sin assistant coach») |
