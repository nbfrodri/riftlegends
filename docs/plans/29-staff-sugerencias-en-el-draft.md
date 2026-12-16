# Plan 29, ampliación: sugerencias del staff en el draft

- **Estado:** propuesto (16-12-2026), pendiente de aprobación. Issue [#1089](https://github.com/nbfrodri/riftlegends/issues/1089). Ampliación del [plan 29](29-staff.md) (§4, fila «Sugerencias en el draft»), prevista en el triaje del 11-12. Las preguntas abiertas están en [§6](#6-preguntas-para-el-usuario).
- **Fase:** 6.
- **Depende de:** [#1276](https://github.com/nbfrodri/riftlegends/issues/1276) (botón «Pedir ayuda» con su desglose en todos los modos, hoy en la Fase 7; ver [P1](#6-preguntas-para-el-usuario)), puestos del staff ([plan 29](29-staff.md), [#1600](https://github.com/nbfrodri/riftlegends/issues/1600)), lectura del meta de cada equipo ([plan 18](18-meta-y-parches.md#lectura-de-cada-equipo)) e IA de draft ([plan 07](../archive/plans/07-ia-de-draft.md)).
- **Ya decidido y no se reabre:** el assistant coach sugiere picks y bans con su razón, que es el desglose de la IA de draft ([IDEA §7](../../IDEA.md#staff)); la sugerencia usa sus atributos Preparación, Lectura en vivo y Gestión de pools ([plan 29 §4](29-staff.md#4-qué-sistema-lee-cada-atributo)); un puesto vacío no aporta (11-12); cada equipo draftea con la lectura del meta de su staff (03-12); en draft rápido y Torneo, sin staff, la ayuda es la de #1276.

## 1. Objetivo y alcance

Cuando el usuario draftea él en la carrera, en su turno puede **pedir una recomendación** a su assistant coach. La recomendación propone campeones con su razón, y **su calidad sale del assistant**: de sus atributos y de la lectura del meta que tiene el staff. Un buen assistant acierta más; uno flojo se equivoca como se equivocaría la IA de un coach flojo, y su error se ve en el desglose.

| Entra | Queda fuera |
| --- | --- |
| Calidad de «Pedir ayuda» en la carrera según el assistant coach | El botón, su desglose y el draft delegado en todos los modos (#1276) |
| La sugerencia usa la lectura del meta del staff | Calcular esa lectura con los analistas ([#1455](https://github.com/nbfrodri/riftlegends/issues/1455), Fase 7): hasta entonces, la entrada provisional del plan 18 |
| Número de opciones, límite de consultas y si sale sola | Probabilidad de victoria tras el draft (plan 37) |
| Línea del assistant en el desglose | Contratar al assistant (ampliación de contratación del plan 29) |

## Cómo se le explica al jugador

Cuando draftees tú en la carrera, en tu turno puedes pulsar «Pedir ayuda» y tu assistant coach te propone campeones con su razón, igual que la lectura de la IA. No elige por ti: la propuesta queda marcada y tú decides. Lo bien que acierta depende de tu assistant: su preparación contra el rival, su lectura del draft en vivo y cómo conoce los campeones de tus jugadores, y de cómo lee el meta tu staff. Si no tienes assistant, no hay a quién pedir ayuda. En draft rápido y Torneo la ayuda la da el coach del equipo, como siempre.

| Dónde | Qué ve |
| --- | --- |
| Tablero del draft, tu turno | «Pedir ayuda» junto a confirmar |
| Panel de la sugerencia | Los campeones propuestos según [P2](#6-preguntas-para-el-usuario), cada uno con «Motivos» y «En contra» en palabras y barras, como la lectura de la IA |
| Cabecera del panel | «Tu assistant coach, *nombre*», su nivel en el puesto y «Lee el meta según tu staff» |
| Sin assistant | El botón desactivado con el motivo en el tooltip, según [P6](#6-preguntas-para-el-usuario) |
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
| T8 | Sin assistant en la carrera, se cumple [P6](#6-preguntas-para-el-usuario) | Assistant ascendido a head coach a mitad de serie: cuenta desde la siguiente serie |
| T9 | En draft rápido y Torneo, la ayuda es la de #1276, sin cambios | Equipo sin coach |

### UI (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | «Pedir ayuda» abre el panel con las opciones de [P2](#6-preguntas-para-el-usuario); elegir una la deja como vista previa, sin confirmarla | Cambiar de turno con el panel abierto: se cierra |
| U2 | La cabecera nombra al assistant y su nivel; las razones salen en palabras y barras, sin cifras en punto fijo ni signos | ES y EN; lector de pantalla |
| U3 | Límite de consultas según [P3](#6-preguntas-para-el-usuario), visible junto al botón | Límite agotado |
| U4 | Cabe en el tablero a los cuatro tamaños de #503 sin mover el tablero; capturas visuales; E2E de pedir ayuda en una serie de la carrera | |

## 3. Diseño

La sugerencia es la **IA de draft del propio equipo** ejecutada para el turno del usuario, sin confirmar, con estos ajustes:

| Ajuste | De dónde sale |
| --- | --- |
| Dificultad | Del assistant, según [P5](#6-preguntas-para-el-usuario) |
| Lectura del meta | La del staff del equipo ([plan 18](18-meta-y-parches.md#lectura-de-cada-equipo)); hasta #1455, la entrada provisional `analysis` |
| Personalidad | La del equipo, la misma que usa el draft delegado (plan 29 §4: los atributos dicen cuánto sabe; la personalidad, cómo draftea) |
| Opciones | La elegida y sus alternativas de `ai.decided`, según [P2](#6-preguntas-para-el-usuario) |

- **RNG:** un flujo propio (`assist`, derivado de semilla, serie, game y turno), separado del de la IA rival, así que pedir ayuda no cambia nada más (T6).
- **Sin hecho nuevo** si no hay límite de consultas: la sugerencia se recalcula igual. Con límite, un hecho `draft.adviceRequested` por consulta, para que el contador sobreviva a cerrar la app.
- **Desglose:** las causas son las de la IA; la cabecera nombra al assistant y su puesto, como pide el plan 29 (S6).
- **`SIM_VERSION` y goldens:** sin cambios. La IA rival y la partida no cambian.

## 4. Troceado propuesto

Se crean al aprobar el plan, con `area:draft` y el milestone de la Fase 6, tras #1276.

| # | Issue | Tests |
| --- | --- | --- |
| 1 | `feat(core)`: draft advice quality from the assistant coach and the staff meta reading | T1–T9 |
| 2 | `feat(desktop)`: advice panel names the assistant and respects the query limit | U1–U4 |

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| #1276 está en la Fase 7 y esto en la 6 | [P1](#6-preguntas-para-el-usuario) |
| Una sugerencia mala parece un fallo del juego | La cabecera dice quién la da y su nivel; el desglose enseña por qué |
| Con la lectura provisional, todos los assistants leen el meta igual | Cambia sola con #1455; T2 ya prueba el enganche |

## 6. Preguntas para el usuario

| # | Pregunta | Opciones | Recomendación |
| --- | --- | --- | --- |
| P1 | #1276 está en la Fase 7. ¿Qué se mueve? | **A.** Adelantar #1276 a la Fase 6. **B.** Pasar esta ampliación a la Fase 7, tras #1276 | **A**: la ayuda y el draft delegado son la base del staff en el draft, y #1276 no toca la simulación |
| P2 | ¿Cuántas opciones da? | **A.** Una. **B.** Tres, ordenadas, cada una con su desglose. **C.** Según el nivel del assistant, de una a tres | **B**: la IA ya calcula las alternativas y el usuario sigue decidiendo |
| P3 | ¿Hay límite de consultas por draft? | **A.** Sin límite: una por turno, que siempre da lo mismo. **B.** Un número por draft según el nivel del assistant | **A**: pedirla otra vez no da nada nuevo (T1), así que un límite solo añade un contador |
| P4 | ¿Aparece sola? | **A.** Solo al pedirla. **B.** Un ajuste «Mostrar siempre la sugerencia», apagado por defecto | **A**: es lo que pide el issue; el ajuste se puede añadir después |
| P5 | ¿Cómo decide el assistant la calidad? | **A.** La media de sus tres atributos da uno de los tres niveles de dificultad, como el head coach. **B.** Cada atributo afina su parte: Preparación los counters y vetos dirigidos, Lectura en vivo mirar adelante, Gestión de pools la maestría | **A**: igual que el head coach (decisión del 11-12) y fácil de explicar |
| P6 | ¿Qué pasa sin assistant en la carrera? | **A.** No hay ayuda: el botón se desactiva («Sin assistant coach»). **B.** Ayuda el head coach con su calidad. **C.** Ayuda genérica de nivel Normal | **A**: un puesto vacío no aporta (11-12) y así contratar un assistant se nota |
