# Plan 33: sorteo en vivo

- **Estado:** hecho; aprobado por el usuario el 29-11-2026 ([decisiones](#5-decisiones-del-usuario-29-11-2026)). Issue #705.
- **Fase:** 4, Competición ([plan general](00-plan-general.md#fase-4--competición)).
- **Depende de:** [plan 12 §6](12-formatos-de-competicion.md#6-sorteos-reales-de-los-internacionales-27-11-2026) (sorteos #626, #627, #628 y #631) y del hub del [plan 31](../archive/plans/31-competicion-y-torneo.md). Relacionado con #677 (el cuadro ya no muestra niveles) y #648 (bombos de First Stand en tooltip y lector).

## 1. Objetivo y alcance

El usuario **ve los sorteos de los internacionales como una ceremonia**, equipo a equipo. Desde #677 el cuadro no enseña niveles ni la línea del sorteo, así que la ceremonia es el sitio donde el sorteo sí se ve.

Lo que pidió el usuario y cómo se resolvió cada duda está en las [decisiones del usuario](#5-decisiones-del-usuario-29-11-2026).

| Entra | Queda fuera |
| --- | --- |
| Ceremonia de First Stand, MSI, play-in, ronda 1 del Swiss y cuartos de Worlds | Sorteos de las ligas (no sortean, decisión 3 del plan 12) |
| Parada del avance y reanudación | Cambiar cómo se sortea: el resultado sigue siendo el de #626 (plan 12 §6, «Procedimiento») |
| «Ver sorteo» en el hub | Torneos personalizados (el editor no ofrece sorteo) |
| Motivo de cada regla relajada en el paso que la rompe | Guardar la ceremonia en disco (plan 13: sale de los hechos) |
| | Sonido (decisión D3) |

## Cómo se le explica al jugador

Los internacionales sortean sus grupos y cruces como en la realidad. Cuando se conocen los equipos, el avance se para y el sorteo se ve como una ceremonia, equipo a equipo, con «Siguiente» y «Saltar». Cada sorteo tiene sus reglas (por ejemplo, nunca dos equipos de la misma liga en un grupo); si una bola obliga a romper una, el motivo sale en ese mismo paso. Las ligas no sortean: su cuadro es fijo por sembrado.

| Dónde | Qué ve |
| --- | --- |
| Ceremonia | Bombos o niveles a la izquierda, el equipo recién sacado en el centro con su liga y su destino, y los grupos o series a la derecha |
| Pie | El último paso en texto, «Equipo 4 de 8» y los botones |
| Hub de la competición | «Ver sorteo» para volver a verlo |

Guía: [competición](../guia/competicion.md#sorteos).

## 2. Lista de tests

### Núcleo y contratos (`packages/core/competition`, `packages/contracts/competition`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| SV1 | `competition.draw` devuelve, para una fase con sorteo, los orígenes (bombos o niveles con sus equipos), los destinos (grupos o series de la primera ronda), los pasos y `relaxed` | Fase sin sorteo o con equipos aún sin conocer: el error `invalid-stage-ref` que ya existe |
| SV2 | **El último paso deja el resultado guardado**: aplicar los pasos en orden da exactamente los grupos de la fase (First Stand) o los cruces de `competition.drawn` (MSI y Worlds) | Propiedad con fast-check sobre semillas, con y sin reglas relajadas |
| SV3 | Cada equipo aparece en un solo paso y sale de su bombo o nivel; ningún destino recibe dos equipos en el mismo hueco | Cuadros de 2, 4 y 8; grupos de 4 |
| SV4 | **Orden reproducible sin tiradas**: misma semilla, mismos pasos; consultar la ceremonia no consume RNG | El log de hechos de una temporada es idéntico byte a byte con y sin consultas. `SIM_VERSION` y el golden del año (#429) no cambian |
| SV5 | Orden de los pasos: bombo a bombo (o nivel a nivel según `meet`), y dentro de cada uno, destino a destino (grupo A antes que B; serie 1 antes que 2) | MSI: los cruces 1 contra 4 antes que los 2 contra 3; Worlds: los 3-0 contra 3-2 antes que el resto |
| SV6 | El orden en que se listan los equipos dentro de un bombo o nivel no depende del resultado (va por plaza de entrada) | Dos semillas con resultados distintos: mismos bombos en el mismo orden |
| SV7 | First Stand: las dos fases de grupos dan la misma ceremonia (dueña: la primera fase) | Pedirla con `groupB` |
| SV8 | Cuartos de Worlds: el nivel lleva el balance del Swiss («3-0») cuando todos sus equipos lo comparten; si no, solo el número | Torneo desde el preset con plazas editadas |
| SV9 | Cada regla de `relaxed` va en **un solo paso**: el primero cuya bola hace que lo colocado hasta ahí la rompa. Ningún paso lleva una regla que no esté en `relaxed` | MSI con tres equipos de una región en un cuadro de 4 (`regionHalf`); First Stand con dos equipos de la misma liga en un grupo (`league`); Swiss con `region` o `rematch` |
| SV10 | `season.overview` lista por competición sus sorteos con su estado (`waiting` hasta conocer los equipos, `ready` después) | Temporada sin internacionales: lista vacía. Repetir la consulta no cambia nada |

### Pantalla (tests de componentes)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| SV11 | Al abrir, todos los equipos están en sus bombos o niveles y todos los huecos vacíos («Por sortear») | ES y EN |
| SV12 | «Siguiente» coloca **un** equipo en su hueco y marca el último colocado; el contador dice «Equipo 3 de 8» | Pulsar durante la animación: termina la actual al momento y empieza la siguiente |
| SV13 | «Saltar» coloca todos los que faltan y deja el resultado final, igual al del hub | En el último paso, «Saltar» no se muestra |
| SV14 | En el paso que rompe una regla, el pie dice el motivo en palabras junto al paso («Misma región en la misma mitad: no había otro hueco posible») y el destino afectado lleva el borde de aviso; al terminar, el botón «Continuar» (desde el avance) o «Cerrar» (desde el hub) | Sin reglas relajadas, ningún motivo. Con «Saltar», los motivos quedan en la lista del resultado, en su grupo o serie |
| SV15 | Volver a ver empieza de cero y da los mismos pasos | Abrirla dos veces seguidas |
| SV16 | Movimiento reducido: ninguna llamada a `animate`; cada paso coloca al equipo sin moverlo | Cambiar la preferencia con la ceremonia abierta |
| SV17 | Teclado: el foco empieza en «Siguiente» y pasa a «Continuar» o «Cerrar» al terminar; Intro y Espacio avanzan; Escape equivale a «Saltar» y, al final, a cerrar | Desde el avance, un clic fuera no cierra |
| SV18 | Lector: una región `polite` anuncia cada paso («Bombo 1: T1, al grupo A»; «Nivel 1: Gen.G, cuartos 1»); el motivo de una regla relajada se anuncia en el mismo paso; al saltar, «Sorteo completo» y el resultado se lee por grupos o series | Nombres largos: enteros en la etiqueta y en el tooltip Caja |
| SV19 | Cabe en 1280×720 y 1366×768 sin scroll de página ni dentro del diálogo | El caso más grande: ronda 1 del Swiss de Worlds, 16 equipos |

### Avance y hub

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| SV20 | El avance (día, fase o temporada) se para al cerrar el día en que un sorteo pasa a `ready` y abre su ceremonia, también en la temporada de exhibición y en «Solo ver» | Dos sorteos el mismo día: una ceremonia tras otra |
| SV21 | Al cerrar la ceremonia el avance sigue con el mismo modo y destino (D4) | En «Jugar día» no sigue: el día ya terminó. «Parar» durante la ceremonia no aplica |
| SV22 | Si en el mismo día queda pendiente la serie del usuario, primero la ceremonia y después «Tu serie»; el avance no sigue hasta jugarla | Torneo con mi equipo en MSI |
| SV23 | El hub muestra «Ver sorteo» junto al selector de fase cuando la fase elegida tiene un sorteo `ready` | Antes del sorteo no aparece; después de jugar la fase sigue |
| SV24 | E2E con el preset MSI de Torneo: avanzar abre la ceremonia, «Siguiente» coloca un equipo, «Saltar» completa y el cuadro del hub coincide; «Ver sorteo» la repite. Otro con el preset First Stand | 1280×720 y 1366×768; captura visual del estado final |

## 3. Diseño

### De dónde sale el orden de cada bola

El sorteo de #626 no extrae equipo a equipo: elige al azar un resultado válido (plan 12 §6, «Procedimiento»). La ceremonia **reconstruye** un orden de extracción a partir del resultado, con una regla fija y sin tiradas. Es lo que hacen las ceremonias reales: se saca una bola del bombo y va al siguiente hueco libre. Como el usuario no conoce el resultado, cada bola es una sorpresa, y el último paso siempre coincide con lo guardado (SV2).

| Sorteo | Orígenes | Destinos | Orden de los pasos |
| --- | --- | --- | --- |
| First Stand | 4 bombos de 2 | 2 grupos de 4 | Bombo 1 a 4; en cada bombo, grupo A y después B |
| MSI | 4 niveles de 2 | 4 series de cuartos | Por cada pareja de `meet` en su orden: en cada serie (orden del cuadro) que la cumple, el equipo del primer nivel y después su rival. Después, las series que quedan |
| Cuartos de Worlds | 3 niveles (2, 3 y 3) | 4 series | Igual: primero los 3-0 contra 3-2; después el resto |
| Play-in de Worlds | 1 nivel de 4 | 2 series | Serie 1 y después 2; en cada una, el mejor sembrado primero |
| Ronda 1 del Swiss de Worlds | 4 bombos de 4 | 8 series | Bombo 1 contra 4 y después 2 contra 3, serie a serie |

Alternativas descartadas (decisión D1):

| Opción | Por qué no |
| --- | --- |
| Guardar el orden en `competition.drawn` | Cambia los hechos para la misma semilla: sube `SIM_VERSION` y el golden del año, y los grupos necesitarían un hecho nuevo |
| Flujo RNG cosmético propio para el orden | Un ámbito más que registrar, sin ganar nada que el usuario note |

### Consulta nueva: `competition.draw`

`competition.draw { competition, stage }` lee el estado de la temporada (los hechos y la semilla), no tira dados y no emite hechos. Funciona igual tras cargar una carrera (plan 13), porque la temporada se reconstruye desde sus hechos.

| Campo | Contenido |
| --- | --- |
| `stage`, `stages` | Fase dueña del sorteo y fases que llena (First Stand: `groupA` y `groupB`) |
| `kind` | `groups` o `pairs` |
| `rule` | Lo que la cabecera explica: `pots` con `avoidSameLeague`, o `tiers` con `meet` y `avoid` |
| `origins` | Bombos o niveles: número, balance opcional (SV8) y equipos por plaza de entrada (SV6) |
| `destinations` | Grupos con su número de huecos, o series de la primera ronda con su id del cuadro |
| `steps` | `{ team, origin, destination, slot, relaxed? }` en orden. `relaxed` lista las reglas que ese paso rompe por primera vez (SV9) |
| `relaxed` | Reglas que el resultado rompe, las mismas de `competition.drawn` |

- **Brackets** (MSI, play-in y cuartos de Worlds): el resultado sale de `draw` de la fase (el mismo dato que `competition.drawn` y `competition.bracket`).
- **Ronda 1 del Swiss** (Worlds): el bombo de cada equipo sale de su sembrado (`seedStage`) y los cruces, de `competition.paired` de la ronda 1, con su `relaxed` (`region`, `rematch`).
- **Grupos** (First Stand): los equipos de cada grupo ya están en el estado de sus fases; el bombo de cada equipo es su plaza de entrada (`split` de `stage-draw.ts`). No hace falta hecho nuevo.
- La regla de orden vive en un módulo puro, `competition/draw-steps.ts` (unas 100 líneas), con sus tests de propiedades.

`season.overview` suma `draws: [{ stage, status }]` por competición (SV10). Es lo que usa el avance para saber que un sorteo acaba de conocerse.

**Qué paso rompe una regla.** Con el orden fijo, `draw-steps.ts` coloca los equipos uno a uno y, tras cada paso, comprueba las reglas de `relaxed` sobre lo colocado con la misma función que ya las detecta (`brokenRules` para el cuadro; choque de liga para los grupos; región y revancha para el Swiss). La primera vez que una regla sale rota, ese paso la lleva. Es la bola que obliga a relajarla: con lo que ya había, no le quedaba un hueco limpio.

### Avance

`useSeasonAdvance` ya consulta `season.overview` tras cada tanda. Compara los sorteos `ready` con los de la consulta anterior:

1. Si aparece uno nuevo, guarda la cola de ceremonias y para el bucle, como hace con `competition.seriesPending`.
2. La pantalla que avanza (Competición o Torneo) abre la ceremonia.
3. Al pulsar «Continuar», si no hay serie pendiente, el avance sigue con el mismo modo, destino y día final (SV21).

No hace falta comando ni hecho nuevo: la parada es solo de la interfaz.

### Ceremonia

Un diálogo nativo (`<dialog>` modal, como la ficha de jugador, #544) que ocupa la mayor parte de la ventana. Lo abren el avance y el botón «Ver sorteo» del hub (pestañas Clasificación y Cuadro, junto al selector de fase).

```
┌──────────────────────────────────────────────────────────────────┐
│ [logo] Sorteo de los grupos                                      │
│ Un equipo de cada bombo por grupo, nunca dos de la misma liga    │
├───────────────────────────┬──────────────────────────────────────┤
│ Bombo 1  [BLG] [ HLE ]    │ Grupo A            Grupo B           │
│ Bombo 2  [ G2 ] [ FLY]    │ [BLG]              [HLE ]            │
│ Bombo 3  [ CFO] [ VKS]    │ [ FLY]             [ G2 ]            │
│ Bombo 4  [ GEN] [ AL ]    │ [Por sortear]      [Por sortear]     │
│                           │ [Por sortear]      [Por sortear]     │
├───────────────────────────┴──────────────────────────────────────┤
│ Bombo 2: G2 Esports, al grupo B   Equipo 4 de 8   Saltar Siguiente│
└──────────────────────────────────────────────────────────────────┘
```

| Parte | Cómo se ve |
| --- | --- |
| Cabecera | Logo de la competición, «Sorteo de los grupos» o «Sorteo del cuadro» y la regla en una línea atenuada. Si la competición tiene más de un sorteo, el título nombra la fase: «Sorteo del cuadro: Swiss» (#825) |
| Orígenes | Una fila por bombo o nivel con su título («Bombo 1», «Nivel 1» o «3-0», visibles solo aquí, #677) y sus equipos como casillas Caja: logo (o escudo propio) y nombre corto. Al salir, en su sitio queda un hueco discontinuo |
| Destinos | Grupos: columnas con sus huecos. Cuadro: las series de la primera ronda como las casillas del cuadro (#486), con su ronda. Un hueco vacío dice «Por sortear» |
| Último colocado | Borde del color de acción hasta el paso siguiente; sin brillos ni insignias |
| Regla relajada | En su paso, el motivo en palabras en el pie (los textos del hub de #628 y uno nuevo para la liga en los grupos) y el grupo o la serie afectados con el borde de aviso (`warn`) |
| Pie | El último paso en texto, el contador y los botones «Saltar» y «Siguiente» (al final, «Continuar» o «Cerrar»). Sin flechas ni signos separadores |

**Animación.** La casilla viaja de su bombo a su hueco con FLIP: se pinta en el destino, se mide dónde estaba y `animate` de `motion/mini` la lleva con `transform` de esa distancia a cero, como el intercambio de Roles (#432). Solo `transform` y `opacity` (S1). No se usa `layoutId` de `motion/react`: la app solo usa `motion/mini` y no hace falta más (consultado en la documentación actual de Motion con Context7).

**Ritmo** en `pacing.ts`, junto a `bracketDrawMs`:

| Parámetro | Valor | Uso |
| --- | --- | --- |
| `drawBallMs` | 480 | Viaje de la casilla al hueco |
| `ease` | El de siempre | Curva de salida suave |

Con movimiento reducido (`useReducedMotion`) no hay viaje: la casilla aparece en su hueco.

**Accesibilidad.** Foco, teclas, región `polite` y etiquetas de SV17 y SV18. Cada grupo es una lista con su título; cada serie lleva «Cuartos 1: Gen.G contra T1».

**Textos.** En los catálogos ES y EN (`packages/i18n/locales`), con los nombres de fase y ronda que ya existen.

### Efectos

| Tema | Efecto |
| --- | --- |
| RNG y `SIM_VERSION` | Sin cambios: ninguna tirada nueva ni hecho nuevo (SV4) |
| Goldens | Sin cambios |
| Sonido | Ninguno (D3) |
| Hub | Solo el botón «Ver sorteo». El cuadro sigue sin niveles (#677); #648 puede reutilizar los orígenes de la consulta para su tooltip |
| Persistencia (plan 13) | Nada que guardar: la ceremonia se reconstruye |
| Registro de decisiones | La fila va en `docs/decisions/competicion.md` con el primer issue |

## 4. Troceado en issues

Milestone «Fase 4 — Competición», label `area:competition`.

| # | Issue | Tests | Depende de |
| --- | --- | --- | --- |
| 1 | #711: `core`: consulta `competition.draw` para cuadros (MSI y cuartos de Worlds) y grupos (First Stand), con `draw-steps.ts` y la regla relajada en su paso | SV1 a SV9 | — |
| 2 | #712: `core`: `season.overview` con el estado de cada sorteo | SV10 | #711 |
| 3 | #713: `ui`: ceremonia sin animación (orígenes, destinos, pasos, motivo de la regla relajada, botones, teclado, lector, textos) | SV11 a SV15, SV17 a SV19 | #711 |
| 4 | #714: `ui`: viaje FLIP y `drawBallMs` en `pacing.ts` (con vídeo en el PR) | SV12, SV16 | #713 |
| 5 | #715: `ui`: el avance se para, abre la ceremonia y sigue al cerrarla, en Competición y Torneo | SV20 a SV22 | #712, #713 |
| 6 | #716: `ui`: «Ver sorteo» en el hub, E2E de MSI y First Stand y captura visual | SV23, SV24 | #713, #715 |
| 7 | #717: `core` y `ui`: play-in y ronda 1 del Swiss de Worlds | SV1 a SV4, SV9, SV19 | #711, #713 |

## 5. Decisiones del usuario (29-11-2026)

| # | Tema | Decisión |
| --- | --- | --- |
| — | Alcance | Todos los sorteos de los internacionales con un mismo componente |
| — | Momento | Al avanzar el calendario, el avance se para cuando se conocen los equipos y se abre la ceremonia; se puede volver a ver desde el hub |
| — | Movimiento reducido | Sin animación: cada paso coloca al equipo directamente |
| D1 | Orden de extracción | Se **reconstruye** del resultado guardado, sin guardarlo ni tirar dados. `SIM_VERSION` no sube |
| D2 | Reglas relajadas | El motivo se explica **en el paso exacto** en que sale la bola que obliga a relajar la regla, no en una nota final |
| D3 | Sonido | Ninguno |
| D4 | Al cerrar la ceremonia | El avance sigue solo, con el mismo modo y destino |
| D5 | Exhibición y «Solo ver» | También se paran y abren la ceremonia |
| D6 | Más sorteos | Entran el play-in y la ronda 1 del Swiss de Worlds, en un issue aparte al final |
| D7 | Ritmo | Bola a bola, con «Siguiente» y «Saltar» |
