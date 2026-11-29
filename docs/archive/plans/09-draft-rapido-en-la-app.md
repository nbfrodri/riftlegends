# Plan 09 — Draft rápido en la app: draft broadcast, partida y resultados

- **Estado:** hecho (22-11-2026). Aprobado el 21-11-2026. Redactado por Claude con las decisiones del usuario (al final).
- **Fase:** 2 · Draft rápido completo ([plan general](../../plans/00-plan-general.md)).
- **Objetivo:** jugar en la app una serie contra la IA de principio a fin. Incluye configurar la serie, elegir lado, el draft broadcast, los roles, ver la partida en un timeline animado y el resultado del game y de la serie. Cierra la salida de la Fase 2: una Bo5 fearless contra la IA, con un E2E del flujo.

## Contexto

- **Núcleo listo:** reglas y series (plan 06), IA explicable (plan 07) y simulación con `match.play` (plan 08). La UI solo envía comandos y lee vistas y hechos; nunca decide ni simula.
- **IPC (plan 04):** el `core-host` usa hoy el catálogo de depuración. Este plan lo pasa al catálogo del draft, con el contenido cargado en la sesión.
- **Estilo Caja y spike S1:** el draft broadcast ya se midió (≤ 100 ms p95 al confirmar, ≥ 55 FPS, movimiento reducido). Se reutilizan su escena y sus umbrales. Los parámetros de ritmo van en un módulo compartido ([ADR 0003](../../decisions/0003-go-no-go-fase1.md)).
- **Contenido (plan 10):** el dataset ficticio de 60+ campeones, los nombres, el coach de cada equipo y la caché de Data Dragon llegan con el plan 10. Hasta entonces se empaqueta el fixture ficticio actual (40 campeones, 2 equipos) como contenido de producción mínimo.
- **La partida animada es presentación:** la UI reproduce los `match.event` que devuelve `match.play`, a la velocidad elegida. No vuelve a simular.

## Lista de tests

### Flujo y núcleo

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| Q1 | El `core-host` abre sesiones del draft con el contenido cargado | Un comando inválido o de otra sesión se rechaza igual que hoy |
| Q2 | La IA de cada equipo sale de su coach en el contenido; la configuración solo dice qué equipo controla el usuario | Un equipo sin coach usa una IA por defecto documentada |
| Q3 | Una vista `match.view` devuelve los hechos de un game jugado | Tras reabrir la pantalla, el resultado se reconstruye sin volver a simular |
| Q4 | `match.view` incluye el estado del mapa minuto a minuto: estructuras, objetivos, buffs y, por jugador, bajas, muertes, asistencias, oro y CS estimado | El mapa cuadra con los eventos y las estadísticas finales coinciden con `match.ended`. El CS es visual |
| Q7 | `match.play` acepta la estrategia del equipo del usuario (ritmo, objetivos y riesgo) y una vista sugiere una según su draft, con el porqué | Sin estrategia, la del contenido; la del rival sale de su coach; misma semilla y misma estrategia, misma partida |
| Q5 | Una vista `series.summary` da el MVP de la serie y los gaps por línea de cada game, con su explicación | Sin games jugados, vacía; un gap solo se marca por encima de un umbral documentado |
| Q7 | `match.plan` sugiere ritmo, prioridad de objetivos y riesgo a partir de ambos drafts. `match.play` aplica la estrategia elegida al equipo humano durante ese game | Misma semilla y estrategia, mismos hechos. Sin estrategia se mantienen los bytes de los goldens. El ritmo rápido refuerza el inicio y el riesgo alto acerca las disputas al 50 % |

### Pantallas (tests de componentes)

| # | Pantalla | Comportamiento | Caso límite |
| --- | --- | --- | --- |
| U1 | Configuración | Elegir mi equipo, rival, formato, fearless y temporizador; empezar | No deja elegir el mismo equipo dos veces; fearless hard y temporizador apagado por defecto |
| U2 | Lado | Ambos equipos eligen, por turno, lado del mapa u orden del draft | Prioridad por sorteo en el primer mapa y por derrota en los siguientes |
| U3 | Draft | Bans y picks por turno, con filtro por rol, búsqueda, teclado y confirmación | Los campeones vetados, elegidos o bloqueados por fearless no se pueden confirmar y dicen por qué |
| U4 | Draft | En el turno de la IA, la UI envía `draft.ai` tras una pausa de presentación | Con el temporizador apagado nunca hay `draft.timeout` |
| U5 | Draft | Al pasar el ratón por un jugador se ven sus atributos | Del rival se ve lo mismo por ahora (el scouting llega en el plan 19) |
| U6 | Panel de la IA | Plegable; muestra los puntos de cada decisión de la IA y sus alternativas | Plegado por defecto; recuerda su estado como preferencia de UI |
| U7 | Roles | Propone un reparto por posiciones y deja intercambiar con teclado o ratón | No confirma un reparto con roles repetidos |
| U8 | Partida | Timeline minuto a minuto: reloj, oro, kills, gráfica de ventaja de oro, feed de eventos y **objetivos detallados** (torres por línea, inhibidores, dragones y alma, heraldos, barones, elders y buffs con su tiempo) | Velocidad ×1, ×4 y ×16, pausa y saltar al final; con movimiento reducido va directo al final |
| U9 | Resultado del game | Ganador, estadísticas por jugador y las 3 disputas decisivas con sus causas | Las causas se traducen; una clave desconocida se muestra tal cual, sin romper |
| U11 | Cara a cara | En la partida, las cinco líneas cara a cara (azul contra rojo): bajas/muertes/asistencias, CS y oro al minuto actual, y quién va por delante, con el oro con signo («+300 oro»), el CS en palabras y el color del líder. Se alterna con el mapa desde el pie, sin cambiar la altura de la pantalla | Se actualiza con ×1, ×4, ×16 y al saltar; «Igualados» si no hay diferencia |
| U12 | Plan de partida | Antes de cada game, elegir ritmo, objetivos y riesgo con la explicación de cada opción en palabras y la sugerencia según el draft | Confirmar sin cambiar nada usa la sugerencia; la elección se ve en la partida |
| U10 | Serie | Marcador, **cada game de la serie consultable** (ganador, duración, estadísticas y disputas), **MVP de la serie** y **gaps por línea** | Al terminar la serie no se puede seguir jugando |

### E2E y rendimiento

| # | Comportamiento |
| --- | --- |
| E1 | E2E con Playwright `_electron`: una Bo5 contra la IA de principio a fin, saltando las partidas (sin fearless hasta el plan 10; hecho en #198) |
| E2 | Capturas de regresión visual de configuración, draft, roles, partida y resultado (CI de Linux) |
| E3 | El draft cumple los umbrales del S1 al confirmar un pick (≤ 100 ms p95, ≥ 55 FPS) |
| E4 | Todos los textos están en ES y EN; ningún texto fijo en los componentes |

## Diseño

### Flujo

Configuración → lado → draft → roles → plan de partida → partida → resultado del game → (siguiente game o) resultado de la serie.

Una sola ruta, `/draft`, con sub-pantallas según la fase de `draft.view` (`side`, `bans1`…`roles`, `result`, `over`) y un estado local de presentación (plan elegido, partida en reproducción, resultado visto).

### Núcleo

- `core-host` con `draftCommands`, `draftQueries` y `draftDispatcher`. La sesión se abre con `draftStateWith(contenido, contenido de partida)`.
- `series.start` indica por equipo `null` (humano), `"coach"` o ajustes explícitos. Con `"coach"`, la personalidad y el `coachRating` salen del coach del equipo en el contenido; sin coach, `balanced` con dificultad `normal`.
- Contenido empaquetado: el fixture ficticio vive en `packages/core/content/` como contenido de producción mínimo (los fixtures de test lo reexportan). Cada equipo de `matchContent.teams` gana un `name` (nombre propio, sin i18n) y un `coach` `{ name, personality, rating }`, ambos opcionales. El plan 10 lo amplía.
- `match.view { game }` devuelve `{ game, facts }` con los hechos `match.*` guardados en la serie; un game sin jugar responde `game-not-played`.
- El `core-host` combina el catálogo del draft (primero) con el de depuración, que siguen usando la sonda del renderer y el E2E del IPC.

#### Plan de partida (Q7)

- Tras asignar los roles de ambos equipos, `match.plan {}` devuelve `{ game, team, strategy, causes }` para el único equipo con `null` en `series.start.ai`. Fuera de esa fase devuelve `wrong-action`. Si faltan datos de campeones devuelve `invalid-command` con `path: content`.
- `match.play { strategy }` sustituye las tres opciones del contenido de ese equipo para ese game. `match.play {}` usa el contenido. Con dos humanos (incluido `ai` omitido) o dos equipos de IA, la sugerencia y la estrategia explícita devuelven `invalid-command` con `path: strategy`.
- La sugerencia cuenta los campeones por fase y arquetipo, sin azar. El ritmo da doble peso al inicio o escalado propio y busca jugar fuera del pico rival. La ventaja temprana y la iniciación favorecen dragón. El pico de medio juego, el poke y la presión lateral favorecen barón. La iniciación favorece asumir riesgos y el poke y el escalado favorecen jugar seguro.
- Las causas son contribuciones en punto fijo (escala 10.000). Se suman por prefijo. En `tempo.*`, un total positivo indica `fast` y uno negativo `slow`. En `objectives.*`, positivo indica `dragon` y negativo `baron`. En `risk.*`, positivo indica `risky` y negativo `safe`. Cero indica `balanced`.

### UI

| Pieza | Ubicación |
| --- | --- |
| Pantallas del flujo | `apps/desktop/src/renderer/draft/` (una por fase) |
| Escena broadcast (Motion + PixiJS) | `apps/desktop/src/renderer/draft/broadcast/`, con el ritmo en el módulo compartido |
| Reproductor del timeline | `apps/desktop/src/renderer/match/` |
| Componentes reutilizables (cartas, marcador, tabla de estadísticas) | `packages/ui-kit` |
| Textos | catálogos i18n ES y EN |

**Base del flujo** (`renderer/draft/`, issue 2): `DraftScreen` abre la sesión y elige la sub-pantalla con `stageOf(view, presentation)`. Cada etapa (`setup`, `side`, `draft`, `roles`, `match`, `result`) es una entrada de `draftStages` en `stages.tsx`: para sustituir un marcador de posición se cambia su entrada por un componente sin props que lee el flujo con `useDraftSession()` (`view`, `options`, `mine`, `send`, `present`). Las etapas comparten `PageHeader`. La partida conserva el marcador previo y añade el reloj. El estado de presentación (`present("side" | "match" | "result" | null)`) cubre lo que el núcleo no sabe: las dos elecciones antes del draft, la partida en reproducción y el resultado visto. La query `series.options` da equipos (nombre, coach y atributos de sus jugadores) y el pool con los roles de cada campeón. Mientras no haya clasificación (plan 10), el orden del contenido es el sembrado. Componentes nuevos en `ui-kit`: `IconButton` y `SegmentedControl`.

En el draft (U4), la IA elige lado, veta, selecciona y asigna roles tras una pausa. El temporizador opcional limita cada veto y elección del usuario. La escena muestra el hecho confirmado por el núcleo. Con movimiento reducido, el resultado se muestra y se anuncia de inmediato. El [módulo de ritmo](../../../apps/desktop/src/renderer/draft/broadcast/pacing.ts) fija los tiempos de la escena y del [medidor de Electron](../../../apps/desktop/e2e/draft-broadcast.spec.ts).

En la partida (U8), un minuto de juego dura 5 segundos reales a ×1, 1,25 a ×4 y 0,3125 a ×16. El reloj se actualiza cuatro veces por segundo. El feed revela cada evento al llegar a su segundo. El marcador y el mapa muestran el último minuto completo y pasan a la última instantánea al caer el nexo.

Sin imágenes de Riot: en el modo ficticio, los campeones se muestran con iniciales y un color generado. El arte real llega con la caché de Data Dragon (plan 10).

## Troceado en issues (Tarea de plan · milestone «Fase 2 — Draft rápido completo»)

| Orden | Issue | Test que lo cierra |
| --- | --- | --- |
| 1 | Núcleo: `core-host` con el catálogo del draft, contenido empaquetado, IA desde el coach y `match.view` | Q1–Q3 |
| 2 | Configuración de la serie y elección de lado | U1, U2 |
| 3 | Tablero del draft: bans, picks, rejilla, filtros, búsqueda y teclado | U3, U5 |
| 4 | Turnos de la IA, temporizador y escena broadcast | U4, E3 |
| 5 | Panel de explicación de la IA | U6 |
| 6 | Asignación de roles | U7 |
| 7 | Reproductor del timeline de partida | U8 |
| 8 | Resultado del game y de la serie | U9, U10 |
| 9 | E2E de la Bo5 fearless, capturas visuales e i18n completo | E1, E2, E4 |
| 10 | Núcleo: estado del mapa por minuto en `match.view` y `series.summary` (MVP y gaps por línea) | Q4, Q5 |
| 11 | Núcleo: estrategia del usuario en `match.play` y sugerencia según el draft (#216) | Q7 |
| 12 | Pantalla «Plan de partida» entre roles y partida | U12 |

1 primero; 2, 3, 6 y 10 en paralelo tras 1; 7 y 8 tras 10; 4 y 5 tras 3; 9 cierra el plan. Las maquetas aprobadas están en [design/visual-style/quick-draft/](../../../design/visual-style/quick-draft/index.html).

## Riesgos

- **Contenido mínimo:** 40 campeones no bastan para una Bo5 con fearless hard (60 picks). El E1 se juega **sin fearless** (el pool de 40 tampoco alcanza para soft en Bo5) y pasará a hard con el plan 10 (#233).
- **Rendimiento del broadcast:** la escena real es más rica que la del spike. E3 lo vigila en el CI y en el Arch del usuario.
- **Pantallas en paralelo:** comparten `ui-kit` y los catálogos i18n. Cada issue declara qué ficheros toca.

## Decisiones del usuario (21-11-2026)

1. El plan cubre el **flujo completo**: configuración, draft, roles, partida y resultados.
2. La partida se ve en un **timeline animado**, con velocidades y botón de saltar.
3. El desglose de la IA va en un **panel opcional y plegable**.
4. Se configuran equipos, formato y fearless, y temporizador. **La personalidad y la dificultad de la IA no las elige el jugador:** salen del coach y del staff de cada equipo.
5. Reparto: **Codex `gpt-6.2-astra` (high)** para lo visual (issues 3, 4 y 7) y **subagentes de Claude** (Sonnet, medium) para el resto. Claude redacta, trocea, revisa e integra.
6. El E2E de la Bo5 usa fearless soft hasta que el plan 10 traiga 60+ campeones.
8. Tras la pregunta del usuario sobre cómo dirigir a sus jugadores: pantalla **«Plan de partida»** antes de cada game con las tres palancas que ya usa la simulación (ritmo, objetivos y riesgo) y una sugerencia según el draft.
7. Tras ver las maquetas: objetivos detallados en la partida; en resultados, cada game de la serie, el **MVP de la serie** y los **gaps por línea**; rejilla de draft densa (~24 campeones) con ficha y panel de la IA plegables; jerga Top/Mid/Bot en el feed, y el icono del juego en la barra lateral (ADR 0002).

## Detalle movido del registro de decisiones

Detalle de implementación y cifras que estaban en el [registro de decisiones](../../decisions/README.md) hasta el 28-11-2026 (#658). La decisión vigente sigue en el registro; aquí queda el detalle.

### Registro: Ficha compartida del draft (#318)

2026-11-23. El draft comparte una ficha Caja entre el pool, las elecciones y los vetos. (apertura sustituida por la fila siguiente). Las relaciones usan cinco grados expresados con palabras y explican la interacción cuando el contenido aporta un motivo.

Fuente: [#318](https://github.com/nbfrodri/riftlegends/issues/318), [plan 11](../../plans/11-datos-reales.md).

### Registro: Apertura de la ficha de campeón (#365)

2026-11-23. La ficha de campeón **solo se abre con clic derecho o con la tecla I**, nunca al pasar el ratón ni al enfocar; Escape la cierra. Al pasar el ratón o enfocar una casilla del pool aparece el icono de clic derecho (`MouseRight` de Lucide). La casilla seleccionada lleva marco y tinte del color de acción, distinto del foco (contorno) y del hover (más brillo, desde #417 el brillo del marco); sin icono de información

Fuente: [#365](https://github.com/nbfrodri/riftlegends/issues/365).

### Registro: Temporizador de turno (#419, #505)

2026-11-24. El **temporizador de turno** del draft (opcional) es una sola línea **sobre el tablero**, de borde a borde: cubre la columna azul, el pool y la columna roja, en el hueco que hay encima (no añade altura ni hace scroll a 1280×720). Lleva el color del lado que elige y se acorta por los dos lados hacia el centro en todo el turno (una transición lineal de `transform`). Sin cifras ni etiqueta visibles: el nombre y el tiempo restante son para el lector de pantalla. Con movimiento reducido, la línea baja por pasos cada segundo. Desde #505 mide **8 px**, con un **brillo suave** del color del lado y un tono más claro (`brightness-125`) en los últimos 10 s, a la vez que los tics

Fuente: [#419](https://github.com/nbfrodri/riftlegends/issues/419), [#505](https://github.com/nbfrodri/riftlegends/issues/505).

### Registro: Barras sobre el tablero (#430)

2026-11-24. **Barras sobre el tablero** (ficha de jugador y lectura de la IA): van bajo el marcador y encima del tablero. Al abrirse, el panel **cae hacia abajo** sobre el tablero, superpuesto, con el borde de su color, sombra y scroll interno (máximo 62 % del alto o 440 px). Ni el tablero ni la página se mueven a 1280×720 ni a 1366×768

Fuente: [#430](https://github.com/nbfrodri/riftlegends/issues/430).

### Registro: Clic en vacío quita la selección (#469)

2026-11-24. **Clic en vacío quita la selección** en el draft: un clic fuera de campeones, jugadores, botones, controles, la barra de turno y los paneles abiertos quita el campeón elegido (y su vista previa) y el jugador de la ficha, que muestra «Haz clic en un jugador». Escape hace lo mismo si no hay nada que cerrar (con la ficha de campeón abierta, primero la cierra). Un solo manejador en el tablero, ninguno por casilla (S1)

Fuente: [#469](https://github.com/nbfrodri/riftlegends/issues/469).

### Registro: Vista previa del pick (#435)

2026-11-24. En el draft, la **vista previa del pick sin confirmar pulsa** (solo el retrato, sin borde; ~1,2 s por ciclo, ritmo en `pacing`) y la fila dice «Eligiendo»; al confirmar queda fija. Con movimiento reducido no pulsa y el retrato queda atenuado

Fuente: [#435](https://github.com/nbfrodri/riftlegends/issues/435).

### Registro: Huecos de veto (#436, #494)

2026-11-24. En el draft, cada equipo muestra desde el inicio sus **5 huecos de veto** (3 y 2, separados por fase), vacíos con el icono de veto atenuado. Cada veto ocupa su hueco; un veto saltado deja el hueco con borde discontinuo; el hueco del turno activo lleva el color del lado y **pulsa** (sin pulso con movimiento reducido). El tamaño no cambia durante el draft. **Animación de veto**: solo el veto nuevo entra en su hueco (escala y opacidad), pasa a gris y recibe el sello del icono de veto en 520 ms (`banStampMs` en `pacing.ts`; CSS con solo transform y opacity). Los vetos ya presentes no se repiten al volver a montar; con movimiento reducido aparece directamente en su estado final. **Vista previa del veto**: en el turno de veto del usuario, el campeón elegido en el pool sin confirmar aparece en el hueco activo y pulsa solo el retrato, sin borde (misma clase `draft-pending` y `pendingPulseMs` que la vista previa del pick, #435). Sobre el retrato, en color, se ve la **misma raya diagonal** de un veto confirmado (`BAN_STRIKE`), que no pulsa: se lee «este se vetará» (#494). Con movimiento reducido, retrato atenuado y sin pulso, con la raya. Al deseleccionar se vacía; al confirmar, el sello parte de la vista previa (sin la entrada)

Fuente: [#436](https://github.com/nbfrodri/riftlegends/issues/436), [#494](https://github.com/nbfrodri/riftlegends/issues/494).

### Registro: Roles: intercambio en dos clics (#432)

2026-11-24. **Roles: intercambio en dos clics.** «Intercambiar» en un campeón y después un clic (o Enter/Espacio) en cualquier otro del equipo; Escape o un clic en el mismo lo cancela. El elegido pulsa con el borde del color de acción (fijo con movimiento reducido) y los demás se marcan como elegibles. Los dos retratos se cruzan a su fila en 250 ms con salida suave (inmediato con movimiento reducido). El lector anuncia a quién se busca pareja y el resultado. Cada fila muestra la foto oficial del jugador (silueta si falta), en los dos equipos. En Roles ya no se muestra el aviso del último pick del draft

Fuente: [#432](https://github.com/nbfrodri/riftlegends/issues/432).

### Registro: Lectura de la IA (#407)

2026-11-24. **Lectura de la IA** de un vistazo: una entrada por decisión, la última arriba y abierta. Cada una lleva acción (veto o pick), retrato del campeón y, en los picks, icono de rol y jugador. Los motivos son palabras con una barra corta por factor, ordenados por peso, separados en «Motivos» y «En contra» (el lector de pantalla lee el peso como alto, medio o bajo). Las otras opciones llevan retrato y el motivo en palabras por el que quedaron detrás. Sin números en punto fijo, porcentajes ni signos

Fuente: [#407](https://github.com/nbfrodri/riftlegends/issues/407).

### Registro: Sonidos del draft (#472)

2026-11-25. **Sonidos del draft** (#472): seleccionar, elegir (pick del rival), confirmar mi pick (lock) y banear. Sonidos **oficiales** de la selección de campeones del cliente, descargados de CommunityDragon (parche fijo, hash SHA-256, tamaño y cabecera Ogg comprobados) a la caché opcional; sin caché, sonidos propios sintetizados en el juego. Web Audio directo, decodificados al abrir el draft. Ajustes: volumen general y de efectos con deslizador y silencio (por defecto 50 % × 80 %), guardados en `localStorage`. Sin sonido con la ventana en segundo plano; un sonido repetido corta al anterior

Fuente: [#472](https://github.com/nbfrodri/riftlegends/issues/472).

### Registro: Cuenta atrás del temporizador (#505)

2026-11-25. **Cuenta atrás del temporizador** (#505): con el temporizador activo, en los últimos **10 s** del turno del usuario suena un tic por segundo (a 10, 9 … 1 s). Es el que usa el cliente: su plugin de selección de campeones toca `sfx-cs-timer-tick.ogg` desde `actionSoundThreshold` = 10 s en la acción propia (la variante `-small` es de otras fases). Oficial de CommunityDragon 16.23 (36.044 bytes, SHA-256 y OggS comprobados; mismo mecanismo que #472) y, sin caché, un tic sintetizado. Un temporizador por tic, calculado desde el límite del turno (sin render por fotograma, S1); se cancela al confirmar o cambiar de turno; nunca en turnos de la IA; volumen de efectos y silencio con la ventana en segundo plano

Fuente: [#505](https://github.com/nbfrodri/riftlegends/issues/505).

### Registro: Clic de botón (#493)

2026-11-25. **Clic de botón** (#493): un sonido corto en todos los botones de la app, con el volumen de efectos. Oficial del cliente (`sfx-uikit-generic-click-small`, mismo mecanismo y comprobaciones que el draft) y, sin caché, uno propio sintetizado. **Un solo oyente en el documento**, ningún gancho por botón (S1), montado desde la raíz. No suena en botones desactivados ni en los marcados con `data-silent-click`: casillas del pool (ya tienen «select») y Confirmar del draft (ya tiene lock o ban). Nunca dos a la vez

Fuente: [#493](https://github.com/nbfrodri/riftlegends/issues/493).

### Registro: Sonido de intercambio en Roles (#512)

2026-11-25. **Sonido de intercambio en Roles** (#512): al completar el intercambio suena `sfx-cs-notif-traderequest-accepted` del cliente (el aviso de intercambio aceptado; idéntico a `swaprequest-accepted`), mismo parche, tamaño, SHA-256 y cabecera Ogg que #472; sin caché, uno propio sintetizado. No suena al empezar ni al cancelar. No se usa `sfx-cs-button-trade-click`, que es el clic del botón. El botón «Intercambiar» ya no dispara el clic genérico (#493) porque detiene la propagación

Fuente: [#512](https://github.com/nbfrodri/riftlegends/issues/512).

### Registro: Splash en las filas de pick (#438, #494, #549)

2026-11-25. En las filas de pick, con contenido real, el arte es el **splash centrado del aspecto base** (1280×720, `splashPath` del JSON de cada campeón en CommunityDragon), descargado y verificado como la tile (hosts exactos, JPEG, 1 MB máximo, SHA-256; unos 17 MB más de caché). Cubre el 85 % de la fila, ampliado 1,5× con la cara a la derecha del centro, y se funde con el jugador con un degradado suave (transparente a la izquierda, entero desde el 78 %). Los nombres llevan sombra para leerse sobre el arte. Solo 4 campeones tienen punto focal propio (Braum, Illaoi, Orianna y Tryndamere), revisados con una hoja de contactos de todos. Sin splash (contenido ficticio o fallo), la tile con su punto focal de #438, que también se funde desde su borde izquierdo (#549). Decisión del usuario del 25-11

Fuente: [#438](https://github.com/nbfrodri/riftlegends/issues/438), [#494](https://github.com/nbfrodri/riftlegends/issues/494), [#549](https://github.com/nbfrodri/riftlegends/issues/549).

### Registro: El tablero del draft llena toda la ventana (#503)

2026-11-25. **El tablero del draft llena toda la ventana** a cualquier tamaño: columnas, pool, vetos y barra de turno llegan al borde inferior de la página (solo queda su margen). Las filas de pick crecen con la ventana y el pool muestra más filas de campeones con su propio scroll; nunca hay scroll de página. Lo comprueba un E2E a 1280×720, 1366×768, 1920×1080 y 2560×1440

Fuente: [#503](https://github.com/nbfrodri/riftlegends/issues/503).

### Registro: Cara a cara en espejo (#337)

2026-11-23. **Cara a cara en espejo**: una fila por rol, el jugador azul a la izquierda, el rojo a la derecha y el rol en el centro. Cada lado muestra retrato del campeón, nombre del jugador (campeón como texto secundario), K/D/A, CS y oro. La ventaja de oro es una barra que crece hacia el equipo que va por delante (escala: la mayor ventaja del minuto, mínimo 1.000) con la cifra en una línea; la lectura completa (oro y CS en palabras) queda para el lector de pantalla

Fuente: [#337](https://github.com/nbfrodri/riftlegends/issues/337).

### Registro: El MVP de la serie sale siempre del equipo ganador (#437)

2026-11-24. **El MVP de la serie sale siempre del equipo ganador** (`mvpOf` filtra por el equipo con más mapas ganados; con victorias igualadas, todos). Es una consulta sobre los hechos guardados: no cambia la simulación ni `SIM_VERSION`. El resultado muestra el logo del ganador, la foto del MVP con el campeón que más jugó (o el de su mejor mapa) y, en las diferencias por rol, los dos jugadores de cada línea (en espejo desde #507, fila siguiente)

Fuente: [#437](https://github.com/nbfrodri/riftlegends/issues/437).

### Registro: Diferencias por rol en espejo (#507)

2026-11-25. **Diferencias por rol en espejo** (resultado del mapa y de la serie): jugador del primer equipo a la izquierda y del segundo a la derecha (foto o silueta, campeón, nombre en blanco y nota; en la serie, la media), y en el centro el icono del rol con dos barras, nota y oro, que crecen hacia quien va por delante, con la cifra sin signo («14,8 pts», «980 oro»). El lector de pantalla oye quién supera a quién («Kelpo, 14,8 puntos por encima de Slagwick»). Empate: sin barra, «Igualados». La fila con más diferencia de nota lleva borde del color de acción. La cabecera de la tabla solo la lee el lector de pantalla, para caber en 1280×720

Fuente: [#507](https://github.com/nbfrodri/riftlegends/issues/507).

### Registro: Cara a cara con columnas fijas y más grande (#433, #502)

2026-11-25. **Cara a cara con columnas fijas y más grande**: en cada lado, foto oficial del jugador de 48 px de alto (silueta si no hay) en el borde exterior con el retrato del campeón de 28 px sobre su esquina inferior interior, (desde #548, junto a la foto y alineado con su cabecera). Filas de 56 a 72 px según la ventana. K/D/A, CS y oro tienen ancho fijo, cifras tabulares de 15 px, icono sobre la etiqueta y al menos 16 px entre columnas (#450). **Nombre y K/D/A en el color normal del texto**, nunca en azul o rojo; el lado lo marcan las cabeceras de equipo. Para caber en 1280×720 sin scroll, la columna izquierda de la partida gana ancho (1,7 : 1) a costa del gráfico de oro y los eventos. Los nombres largos se recortan con puntos suspensivos y se leen enteros en el tooltip Caja; nunca mueven los retratos ni las cifras

Fuente: [#433](https://github.com/nbfrodri/riftlegends/issues/433), [#502](https://github.com/nbfrodri/riftlegends/issues/502).

### Registro: Cara a cara alineado con sus cabeceras (#548)

2026-11-25. **Cara a cara alineado con sus cabeceras**: cada columna empieza donde empieza su cabecera, en el lado del jugador (azul a la izquierda, rojo a la derecha, en espejo). Nombre y campeón van junto a la foto, no centrados; la cabecera «Jugador» usa las mismas pistas fijas de la fila (foto 38 px, insignia 16 px visibles y nombre), así que no depende de la fuente. K/D/A, CS y oro se alinean igual que su cabecera; si un número no cabe, desborda hacia la línea central. Tamaños de #502 y visión de #510 sin cambios

Fuente: [#548](https://github.com/nbfrodri/riftlegends/issues/548).

### Registro: Visión (#510)

2026-11-25. **Visión** con el ojo oficial del marcador (Lucide `Eye` sin caché; el oficial es oscuro y se invierte): en el resultado, columna con solo el icono (nombre en el tooltip) para no recortar el campeón a 1280×720; en el cara a cara, en el tooltip de cada jugador y, sin columna fija, junto al campeón solo en las filas de jungla y apoyo. Solo existe la puntuación final (`match.ended`), así que el cara a cara la muestra al acabar la partida. El tooltip Caja admite una línea extra con icono (`extra`)

Fuente: [#510](https://github.com/nbfrodri/riftlegends/issues/510).

### Registro: Resultado del mapa sin recortes a 1280×720 con nombres largos (#524)

2026-11-25. **Resultado del mapa sin recortes a 1280×720 con nombres largos** (p. ej. «Thundershield1» y «Nunu & Willump»): en las estadísticas, la columna de participación se titula «KP» (nombre completo en el tooltip y el lector de pantalla), texto de 13 px e iconos de cabecera de 16 px; en las diferencias por rol, nombre de 11 px y centro más estrecho (194 px, barra de 22 px). La rejilla pasa a 1,17 : 1, con unos 3,5 px de margen en cada panel. **Columnas numéricas centradas** bajo su cabecera centrada, con al menos 12 px entre columnas; el sobrante del ancho se reparte entre ellas (más separación a 1366×768). Jugador y campeón ocupan solo lo que piden sus nombres

Fuente: [#524](https://github.com/nbfrodri/riftlegends/issues/524).

### Registro: Muertos en el cara a cara (#531)

2026-11-27. **Muertos en el cara a cara** (#531): el jugador muerto se ve con foto y campeón en gris y atenuados, y encima de la foto los segundos que faltan para reaparecer, en texto normal (sin fondo, insignia ni brillo). Se calcula en cada segundo de la reproducción con `respawnAt` y `fightSecond` de cada baja; al reaparecer vuelve el color. Un log antiguo sin `respawnAt` no pinta a nadie en gris. Ninguna columna cambia de ancho ni se mueve. El lector oye «muerto, reaparece en 12 segundos» / «dead, respawns in 12 seconds». El paso a gris dura 200 ms y es inmediato con movimiento reducido

Fuente: [#531](https://github.com/nbfrodri/riftlegends/issues/531).
