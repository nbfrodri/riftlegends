# Plan 59: ayuda del coach y draft en sus manos

- **Estado:** aprobado por el usuario (26-12-2026), con las [decisiones de §6](#6-decisiones-26-12-2026); troceado en [§4](#4-troceado-y-orden-con-1625-y-1626). Hechos los pasos [1](#hecho-en-2139) (#2139) y [2 y 3](#hecho-en-1276-y-2140) (#1276 y #2140). Faltan #1625 y #1626. Issue [#1276](https://github.com/nbfrodri/riftlegends/issues/1276), que absorbió #408.
- **Fase:** 6.
- **Depende de:** nada para empezar. La IA de draft ([plan 07](../archive/plans/07-ia-de-draft.md)) y el tablero ya están hechos.
- **Ya decidido y no se reabre:** la ayuda da tres opciones con su desglose, solo al pulsar y sin límite, y en la carrera la da el assistant: sin él, no hay ayuda ([ampliación del plan 29](29-staff-sugerencias-en-el-draft.md)). El draft delegado lo hace el head coach; sin él, dificultad Normal ([plan 29 §4](29-staff.md#4-qué-sistema-lee-cada-atributo)). «Delegar» en la previa sigue simulando la serie entera. Un draft delegado se puede ver en directo y recuperar en cualquier turno (24-11 y 09-12).

**Conclusión.** La IA ya sabe hacer todo esto con cualquier equipo; lo que falta es dejar que actúe por el tuyo cuando se lo pidas. Son dos botones en el tablero: **«Pedir ayuda»**, que propone y no toca nada, y **«Que draftee el coach»**, que juega tus turnos hasta que pulses «Recuperar el control». Sin estado nuevo, sin migración y sin subir `SIM_VERSION`.

## Cómo se le explica al jugador

En tu turno puedes pedir ayuda: salen tres campeones con sus motivos y tú decides. Si prefieres mirar, deja el draft a tu coach: elige por ti al ritmo del rival y ves por qué hace cada veto y cada pick. Lo recuperas cuando quieras y el turno siguiente vuelve a ser tuyo. La partida se juega y se ve igual, drafteara quien drafteara. En la carrera te ayuda tu assistant y draftea tu head coach; en draft rápido y Torneo, las dos cosas las hace el coach del equipo.

| Dónde | Qué ve |
| --- | --- |
| Tablero, tu turno | «Pedir ayuda» y «Que draftee el coach», junto a confirmar |
| «Lado y orden» | «Que draftee el coach», para ceder el draft antes de empezar |
| Panel de la ayuda | Tres campeones ordenados, con «Motivos» y «En contra» en palabras y barras; «No lo juega» si el campeón no es de las listas del jugador (#2256) |
| Tablero con el coach al mando | «Draftea *nombre*» y «Recuperar el control», siempre a la vista |
| Lectura de la IA | Las decisiones de los dos equipos, cada una con el logo del suyo |
| Guía | `docs/guia/draft.md` y `docs/guia/carrera.md` |

## 1. Lista de tests

### Núcleo (`packages/core/draft`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| N1 | `draft.ai` con `coach: true` resuelve el turno del equipo del usuario con la personalidad y el nivel de su coach, y emite `ai.decided` con su desglose | Equipo sin coach: equilibrado y Normal |
| N2 | Sin `coach: true`, el turno del usuario sigue respondiendo `wrong-action`, como hoy | Reintento con la misma posición: no elige dos veces |
| N3 | **Ceder toda la serie da la misma serie que «Delegar»:** mismos vetos, picks, roles y resultado con la misma semilla, si no se cambia el plan de partida | Bo5 con fearless |
| N4 | Mezclar turnos propios y del coach siempre da un draft legal (fast-check) | Dos picks seguidos: uno del coach y otro del usuario |
| N5 | `draft.advice` da tres opciones legales, cada una con su desglose; pedirla otra vez da lo mismo | Menos de tres campeones libres |
| N6 | **Pedir ayuda no cambia nada:** con y sin ella, mismos hechos | Pedirla en todos los turnos y ceder después |
| N7 | `draft.advice` solo responde en un turno de veto o pick del usuario | Turno del rival, roles o serie acabada: `wrong-action` |

### Pantallas (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | Al ceder, el coach resuelve también el turno en curso, con el ritmo de Ajustes (#1010) | Había un campeón marcado: se quita |
| U2 | «Recuperar el control» devuelve el siguiente turno; una decisión que ya se está mostrando se termina | Pulsarlo entre dos picks seguidos del coach |
| U3 | Con el coach al mando no hay temporizador ni se puede elegir en el pool; las fichas se siguen abriendo | Ceder con 1 s en el reloj: cuenta una sola acción |
| U4 | «Lectura de la IA» muestra las decisiones de los dos equipos | ES y EN; el lector oye de quién es cada una |
| U5 | Al cerrar y reabrir a mitad del draft, sigue en el mismo paso y el mando es del usuario | Cerrar durante un turno del coach |
| U6 | Elegir una opción de la ayuda la deja como vista previa, sin confirmarla; al cambiar de turno el panel se cierra | Draft rápido y Torneo: cabecera con el coach del equipo |
| U7 | Todo cabe a los cuatro tamaños de #503 sin mover el tablero; capturas | Nombre de coach largo |
| U8 | E2E en draft rápido, Torneo y carrera: ceder, recuperar y llegar a la partida normal. En la carrera, además, ceder desde antes del primer veto y ver el draft entero con la lectura en cada decisión | — |
| U9 | «Que draftee el coach» está también en «Lado y orden», y la cesión sigue en los mapas siguientes hasta recuperar el control | Recuperarlo entre dos mapas |

## 2. Qué hay y qué falta

| Pieza | Hoy | Falta |
| --- | --- | --- |
| Delegar la serie | Hecho: la previa y «Al llegar tu serie: Simular». Da el resultado, sin ver el draft en directo | Nada |
| IA para el equipo del usuario | Hecho en #2139 (`draft.ai { coach: true }`) y #1276 (el botón) | Nada |
| Ver decidir a la IA | Hecho para los dos equipos: ritmo, amagos y lectura (#1276) | Nada |
| Tres opciones con desglose | Hecho en #2139 (la consulta `draft.advice`) y #2140 (el panel); en la carrera, con el assistant (#1625 y #1626) | — |
| Partida tras el draft | La misma, drafteara quien drafteara | Nada |
| Nivel del head coach | La nota del coach del contenido | Sus atributos, con #1442 |
| Meta que lee tu staff | Calculada (#997) | Usada en la ayuda (#1625); falta en la IA (#998, Fase 6 por P4) |

## 3. Diseño

- **Quién manda vive en la pantalla,** no en el núcleo: con el coach al mando, el tablero envía `draft.ai { coach: true }` en tus turnos. No se guarda nada nuevo; por eso al reabrir el mando vuelve a ti.
- **Mismo azar que «Delegar»:** el turno cedido usa el flujo `ai` de ese paso, que hoy queda sin usar en tus turnos. De ahí sale N3.
- **Ayuda:** la consulta `draft.advice` ejecuta la misma decisión sin aplicarla, con un flujo propio (`assist`). Para no duplicar la IA, `aiTurn` se parte en decidir y aplicar.
- **Con el coach al mando** también elige lado y orden y reparte los roles, como la IA de cualquier equipo ([P3](#6-decisiones-26-12-2026)). El plan de partida es el del equipo, sin enviar ninguno desde la pantalla; con el [plan 47](47-tactica.md) (A4) lo elegirá el coach.
- **Paridad:** la IA rival no cambia y no sabe si drafteas tú o tu coach.
- **Versión:** `SIM_VERSION` y goldens, sin cambios: ninguna serie que ya existe se juega distinta.

### Hecho en #2139

| Pieza | Qué da |
| --- | --- |
| `draft.ai { coach: true }` | El turno del usuario entero: lado, orden, veto, pick o roles. En el turno del rival responde `wrong-action` (`expected: "ai"`); sin `coach`, el del usuario sigue respondiendo `expected: "human"` |
| `draft.advice` | `game`, `step`, `team`, `action` y hasta tres `options`, cada una con `champion`, `total`, `components` y `reply`. La primera es la que elegiría el coach y no siempre la de más total: un coach flojo se equivoca igual aconsejando |
| Flujo `assist` | Ámbito 28 del registro; el 22 es del SoloQ (#1056) |

- **Mismo hecho, dos equipos:** `ai.decided` y `ai.sideDecided` llevan `team`; con él, la pantalla sabe de quién es cada decisión (U4).
- **Los roles pueden llegar en otro orden** que al delegar: el rival enseña los suyos antes que el usuario. El reparto es el mismo.
- **Meta:** el coach lee lo mismo que la IA de cualquier equipo, hoy la tier list del contenido, porque la lectura de cada staff aún no está conectada. #998 la conecta para todos en `contextOf` (`ai-decision.ts`). La ayuda de la carrera ya la usa (#1625).
- **Solo con un usuario:** en una serie sin IA o con dos equipos humanos no hay ayuda ni se puede ceder el turno. Ningún modo del juego la empieza así.
- **Puesto de head coach vacío:** aún draftea el coach del contenido, también si dejas el puesto vacío con `staff.assign`. Leer quién ocupa el puesto, y la dificultad Normal sin nadie, llega con [#1442](https://github.com/nbfrodri/riftlegends/issues/1442).
- **En la carrera**, la consulta usa al [assistant del inicio de la serie](29-staff-sugerencias-en-el-draft.md#4-troceado). El panel es el mismo y nombra al assistant (#1626).

### Hecho en #1276 y #2140

- **También en los roles y entre mapas:** «Que draftee el coach» está además en el reparto de roles, y «Recuperar el control», en el resultado de cada mapa.
- **En el turno del rival** también se puede ceder: su decisión se termina y el coach toma tu turno siguiente.
- **Ceder y recuperar en el mismo turno** no cambia nada más: el reloj sigue donde estaba y los intercambios de roles se conservan. El segundo clic de un doble clic no cuenta.
- **Si el núcleo rechaza el turno** del rival o del coach (disco lleno, por ejemplo), la barra del turno dice «No se pudo guardar» y ofrece «Reintentar» en el sitio de confirmar. En «Lado y orden» y los roles, en el pie. Antes, el turno del rival se quedaba parado.
- **Tres motivos por opción**, decisión del usuario (28-12): los de más peso y todo lo que tiene en contra. El resto, en el tooltip de «+N», también con el teclado. También aprobó los dos botones de arriba, que no estaban en la tabla.
- **Ayuda:** el panel sale sobre el pool, encima de la barra del turno, y no mueve el tablero. Se cierra con Escape, al pulsar fuera, al ceder el draft y al cambiar de turno. No enseña la respuesta que espera del rival (`reply`).
- **«Lectura de la IA»:** en las decisiones de tu coach, `reply` se titula «Respuesta que espera del rival».

## 4. Troceado y orden con #1625 y #1626

| Orden | Issue | Tests | Depende de |
| --- | --- | --- | --- |
| 1 | [#2139](https://github.com/nbfrodri/riftlegends/issues/2139) `feat(core)`: the coach can act or advise on the user's turn | N1–N7 | — |
| 2 | [#1276](https://github.com/nbfrodri/riftlegends/issues/1276) `feat(desktop)`: hand the draft over to the coach and take it back | U1–U5, U7–U9 | 1 |
| 3 | [#2140](https://github.com/nbfrodri/riftlegends/issues/2140) `feat(desktop)`: ask for help in quick draft and Torneo | U6, U7 | 1 |
| 4 | [#1625](https://github.com/nbfrodri/riftlegends/issues/1625): la calidad de la ayuda en la carrera sale del assistant | T1–T9 de su plan | 1 |
| 5 | [#1626](https://github.com/nbfrodri/riftlegends/issues/1626): el panel nombra al assistant | U1–U4 de su plan | 3 y 4 |

- 2, 3 y 4 pueden ir en paralelo; 2 y 3 tocan el mismo tablero, así que mejor seguidos o en un PR.
- En la carrera, «Pedir ayuda» no aparece hasta el paso 5: así nunca hay una ayuda sin assistant, que contradiría lo decidido.
- 4 y 5 van juntos en un PR, como ya dice el [plan general](00-plan-general.md#orden-de-trabajo-de-la-fase-6).

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Clic en «Recuperar el control» mientras el coach decide | El núcleo ya ha elegido: se muestra y el siguiente turno es tuyo (U2) |
| Dos botones más en un tablero lleno | U7 a cuatro tamaños; con el coach al mando, uno sustituye a los dos |
| Partir `aiTurn` cambia una elección de la IA | Los goldens de draft no se tocan: si uno cambia, está mal |

## 6. Decisiones (26-12-2026)

Del usuario:

| # | Pregunta | Decisión |
| --- | --- | --- |
| P2 | En una serie de varios mapas, ¿cuánto dura? | **Hasta que recuperes el control**, que es un clic |
| P3 | Con el coach al mando, ¿qué más decide? | **También lado, orden y roles.** Los roles se pueden cambiar hasta «Jugar», como ahora |
| P4 | La IA que draftea usa la fuerza real de cada campeón hasta #998. ¿Se adelanta? | **#998 pasa a la Fase 6**, junto a #1442 en la cadena `sim:`. Si no, ceder el draft daría mejor información que pedir ayuda |

Técnica, no del usuario:

| # | Pregunta | Decisión |
| --- | --- | --- |
| P1 | ¿Desde dónde se cede el draft antes de empezar? | **Desde «Lado y orden»**, con el mismo botón del tablero. La previa sigue con dos opciones: jugar o delegar |
