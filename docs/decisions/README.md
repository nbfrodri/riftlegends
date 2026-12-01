# Registro de decisiones

Decisiones **vigentes**, para no volver a preguntar lo ya decidido. Este índice se carga en cada sesión y recoge lo que vale para cualquier tarea. Lo de cada área está en su fichero: léelo antes de trabajar en ella.

| Área del issue | Fichero |
| --- | --- |
| `area:draft` (reglas, IA de draft, tablero del draft rápido) | [draft.md](draft.md) |
| `area:match`, `area:core` cuando toca la partida | [simulacion.md](simulacion.md) |
| `area:data-pipeline`, `area:content` | [datos-reales.md](datos-reales.md) |
| `area:competition` | [competicion.md](competicion.md) |
| `area:ui` en pantallas de partida, resultado, fichas, campeones, mercado o base de datos | [estilo-visual.md](estilo-visual.md) |
| Producto, técnica, proceso y reglas visuales de toda la app | este índice |

**Cómo se escribe una fila:** la decisión en una o dos frases, si la aprobó el usuario y un enlace al plan, ADR o issue. Las cifras de calibración, las constantes, `sim_version` y el detalle de implementación viven en el plan o en el código, salvo que el valor sea la decisión. Máximo 400 caracteres sin contar las URL; lo comprueba `packages/ui-kit/test/decision-log.test.ts`.

**Cómo se añade o cambia:** en el mismo PR que toma la decisión, en la tabla de su área y al final de la tabla. Una decisión sustituida se borra (queda en el historial de git) y la nueva fila dice en media frase qué cambió, si importa. Los ficheros se fusionan con `merge=union` ([scripts/README.md](../../scripts/README.md#conflictos-en-el-registro-de-decisiones)).

## Producto y alcance

| Fecha | Decisión | Fuente |
| --- | --- | --- |
| 2026-11-19 | Juego de gestión de esports de LoL para **escritorio** (Windows y Linux), no web. DraftSim solo aporta ideas, no código | [IDEA.md](../../IDEA.md), [inventario de DraftSim](../research/draftsim-inventario.md) |
| 2026-11-19 | **Contenido real de LoL** asumiendo el riesgo; el nombre "Rift Legends" se mantiene; sin assets de Riot en el repo ni en los binarios (descarga en tiempo de ejecución) | [ADR 0001](0001-stack-tecnologico.md), [NOTICE.md](../../NOTICE.md) |
| 2026-11-19 | Primer hito: **draft rápido completo** contra la IA. Primero las ligas top y después las menores. Jugadores reales con regens. Sin despido ni draft local para dos jugadores por ahora. Timeline de partida y después minimapa | [IDEA.md §12](../../IDEA.md), [plan general](../plans/00-plan-general.md) |
| 2026-11-19 | **Carreras ilimitadas**, autoguardado, ironman opcional, backups y export/import. Historial completo (palmarés, partidos, Hall of Fame, perfiles) | Planes 27 y 28 del [plan general](../plans/00-plan-general.md) |
| 2026-11-19 | Interfaz con **i18n ES/EN** desde el inicio. PC gaming medio como objetivo. Pruebas en Arch Wayland y Windows | [ADR 0001](0001-stack-tecnologico.md) |
| 2026-11-21 | **Scrims** en la Fase 7 (plan 20): peticiones y bloques automáticos, mejoran forma, química, campeones, preparación y meta, revelan información en ambos sentidos y se pueden jugar con draft propio | [IDEA §8](../../IDEA.md#8-novedades-respecto-a-draftsim) |
| 2026-11-22 | El usuario es el **manager** y contrata al **staff** (head coach, assistant coach, analistas, coaches por posición y psicólogo); cada rol mejora un solo sistema, visible en el desglose. Antes de cada serie elige si draftea él o delega en el head coach. **Finanzas** con sueldos, traspasos y reglas salariales por liga | [IDEA §5 y §7](../../IDEA.md#5-rol-del-jugador), planes 29 y 30 |
| 2026-11-22 | **Nacionalidad e idioma** de jugadores y staff, con bandera. Idioma de trabajo por equipo: quien no lo habla comunica peor y baja la química hasta que lo aprende; compartir nacionalidad suma química. Plazas de importados y residencia por liga | [IDEA §7](../../IDEA.md#nacionalidad-e-idioma), planes 11, 17 y 21 |
| 2026-11-22 | **Formatos de competición como datos**: por defecto los reales de la temporada; al crear la carrera el usuario puede cambiar por competición splits, round robin, Bo, grupos o Swiss, eliminación simple o doble y plazas internacionales. Fijos durante la carrera salvo para temporadas futuras | [plan general, Fase 4](../plans/00-plan-general.md), plan 12 |
| 2026-11-22 | **Meta propio de cada carrera**: la tier list parte del contenido con el que empezó la carrera y cambia con parches simulados con su semilla; cada carrera evoluciona distinta. **Maestría** de 0 a 100 por jugador y campeón, entrenable con coste de oportunidad | [plan general, Fase 7](../plans/00-plan-general.md), planes 18 y 20 |
| 2026-11-23 | **Scouting y origen de los jugadores:** lista abierta más ojeadores por región (únicos que descubren regens); jugadores de segundas divisiones reales, que son también la liga de las academias; **leyendas** históricas como agentes libres al empezar la carrera, con su prime mezclado con su edad actual. El modo Sandbox / Realidades se mantiene al final (Fase 10) | [IDEA §8](../../IDEA.md#8-novedades-respecto-a-draftsim) |
| 2026-11-23 | **Ascensos y descensos** por liga, elegibles al crear la carrera. Por defecto, franquicias (se sube comprando plaza o por invitación por méritos). Con ascensos: al final de la temporada, descenso y ascenso directos más una serie de promoción (penúltimo de primera contra subcampeón de segunda) | [IDEA §8](../../IDEA.md#8-novedades-respecto-a-draftsim) |
| 2026-11-26 | **Menú principal y carrera separados**: Carrera, Draft rápido, Torneo y Sandbox se eligen en un menú principal; dentro de una carrera la barra lateral solo muestra lo de la carrera y la práctica son los scrims. Draft rápido y Torneo no van dentro del Sandbox. Se ordena en la Fase 5 (plan 28) | [plan general, Fase 5](../plans/00-plan-general.md), [IDEA §6](../../IDEA.md#6-modos-de-juego) |
| 2026-12-01 | **Copias de la carrera** (plan 28), aprobado por el usuario: sin guardados manuales, todo se guarda solo. Copia al empezar cada mes del juego (las 3 últimas) y otra antes de migrar o restaurar. «Restaurar» reemplaza la carrera y guarda la actual como copia, así que se puede deshacer | [plan 28](../plans/28-gestor-de-carreras.md#5-decisiones-del-usuario-01-12-2026) |
| 2026-12-01 | **Ironman y exportar** (plan 28), aprobado por el usuario: el ironman solo impide restaurar copias, salvo para recuperar un fichero dañado; exportar e importar siguen. El fichero exportado es el SQLite tal cual, con extensión `.rlcareer`, e importar crea siempre una carrera nueva | [plan 28](../plans/28-gestor-de-carreras.md#5-decisiones-del-usuario-01-12-2026) |

## Técnica

| Fecha | Decisión | Fuente |
| --- | --- | --- |
| 2026-11-19 | **Electron + núcleo TypeScript + React**; plan B Godot + C# si el draft broadcast sale caro | [ADR 0001](0001-stack-tecnologico.md) |
| 2026-11-19 | Núcleo puro y determinista en un `utilityProcess`; SQLite por carrera con hechos append-only; sin event sourcing integral | [ADR 0001](0001-stack-tecnologico.md) |
| 2026-11-19 | **TDD obligatorio** (los spikes desechables quedan exentos) | [AGENTS.md](../../AGENTS.md) |
| 2026-11-19 | Catálogo obligatorio de librerías: shadcn/ui sobre Base UI con Tailwind v4, TanStack, Motion + PixiJS (sin GSAP), Lucide + game-icons e i18next. Context7 para consultar su documentación | [libraries.md](../libraries.md) |
| 2026-11-19 | Actualización desde la app con `electron-updater` (botón, canal estable o beta) | [ADR 0001](0001-stack-tecnologico.md) |
| 2026-11-20 | Endurecimiento previo a los spikes: #64 (Electron) y #66 (reloj del núcleo); el resto de la revisión, en paralelo | [plan 03](../plans/03-spikes.md) |
| 2026-11-20 | **Go: se confirma Electron** y no se activa el plan B (Godot). T1–T7 en verde; quedan como requisito de la primera release pública la instalación en máquinas limpias con SmartScreen y T1 en un Windows con GPU | [ADR 0003](0003-go-no-go-fase1.md) |
| 2026-11-20 | Driver de SQLite: **`node:sqlite`** dentro del `utilityProcess`, sin módulos nativos; AppImage con el runtime estático | [ADR 0003](0003-go-no-go-fase1.md) |
| 2026-11-20 | El ritmo de cada escena animada se centraliza en un módulo de parámetros compartido con su medidor (T3 costó ≈90 s) | [ADR 0003](0003-go-no-go-fase1.md) |
| 2026-11-20 | IPC: main solo hace de **relevo** (comprueba el marco emisor); el `utilityProcess` valida con Zod y decide. Sin `MessagePort` directo | [plan 04](../archive/plans/04-contratos-ipc.md) |
| 2026-11-20 | Comandos **idempotentes por `expectedPosition`** (posición del siguiente hecho), en lugar de IDs aleatorios | [plan 04](../archive/plans/04-contratos-ipc.md) |
| 2026-11-20 | Hechos con **claves con nombre** y forma canónica ordenada (no tuplas) | [plan 04](../archive/plans/04-contratos-ipc.md) |
| 2026-11-20 | En la Fase 2 la sesión vive **en memoria**; SQLite llega con el plan 13 (Fase 5) | [plan 04](../archive/plans/04-contratos-ipc.md) |
| 2026-11-20 | RNG: `xoroshiro128plus` de `pure-rand` 8.4.2, semillas por FNV-1a de 32 bits (vectores de S3) y **un flujo por ámbito** con registro de números fijos | [plan 05](../plans/05-rng-determinismo.md) |
| 2026-11-20 | **Punto fijo con escala 10.000** y redondeo mitad hacia par en las rutas que deciden resultados | [plan 05](../plans/05-rng-determinismo.md) |
| 2026-11-20 | Goldens con cabecera `sim_version`/`content_version`; cambiar bytes obliga a subir `sim_version` | [plan 05](../plans/05-rng-determinismo.md) |
| 2026-11-20 | Job **`core-windows`** (tests del núcleo) en cada PR, obligatorio en `protect-main` | [plan 05](../plans/05-rng-determinismo.md) |
| 2026-11-20 | **Stryker** sobre `packages/core` al cerrar cada fase: `break` 70 %, objetivo 80 % | [plan 05](../plans/05-rng-determinismo.md) |
| 2026-11-22 | Los datos brutos de los spikes se consultan en el commit archivado (#296) | [Evidencias](https://github.com/nbfrodri/riftlegends/blob/b9cacab637026e481880578b6ccdb33941754fb7/docs/research/spikes-2026-11/) |
| 2026-11-29 | **Ajustes de main en `userData/settings.json`**, validados con Zod y escritos con temporal y renombrado; si el archivo está dañado o es de otra versión, valores por defecto. El renderer los lee y cambia por IPC con el marco emisor comprobado. La ventana recuerda tamaño, posición, maximizada y pantalla completa; F11 alterna desde main y oculta la barra de título | [#698](https://github.com/nbfrodri/riftlegends/issues/698) |
| 2026-11-29 | **Restablecer ajustes** en Ajustes > Datos, con confirmación: borra las claves `riftlegends.*` y main vuelve a ventana, sin maximizar y al 100 % (o la mayor escala que quepa). Tamaño y posición de la ventana se conservan. **Main recarga la página**, porque bloquea las navegaciones de la propia página. No toca la caché; el idioma vuelve al del sistema | [#701](https://github.com/nbfrodri/riftlegends/issues/701) |
| 2026-11-29 | **Persistencia de la carrera**, aprobada por el usuario: un módulo `career` con un estado y una posición; cada sesión nombra su módulo, sin prefijos ni `claims`; las series guardan hechos compactos y el timeline de la IA se regenera solo con las mismas versiones; tipos desde los catálogos; torneo y exhibición en memoria; hechos en JSON canónico | [plan 13](../plans/13-persistencia.md#6-decisiones-del-usuario-29-11-2026) |
| 2026-11-29 | **Presupuestos de la carrera** (#720): un año real con hechos compactos ocupa como máximo 64 MB de fichero (medido: 58 MB) y guardar un comando, 50 ms en el p95 (medido: 96 ms, así que el estado se parte en tablas en #727). Lo comprueba `season-size.bench` | [plan 13](../plans/13-persistencia.md#7-medidas-720) |
| 2026-11-29 | **Golden de la temporada real** (#656): los tests de la temporada viven en el núcleo y sus 3 primeros días con semilla fija son un golden con una línea por hecho (día, tipo y hash corto). Excepción aprobada por el usuario: en un golden con contenido real, una actualización de datos que solo cambia su `content_version` lo regenera sin subir `sim_version` | [plan 05](../plans/05-rng-determinismo.md#goldens), #656 |

## Repositorio y proceso

| Fecha | Decisión | Fuente |
| --- | --- | --- |
| 2026-11-19 | Licencia dual MIT o Apache-2.0; publicar sin firma de código hasta tener SignPath (el repo ya es público) | [README](../../README.md) |
| 2026-11-19 | **Trunk-based**: solo `main` y ramas cortas por issue; beta = `vX.Y.Z-beta.N`; estable = `vX.Y.Z` | [AGENTS.md](../../AGENTS.md) |
| 2026-11-19 | Flujo **plan → issues "Tarea de plan" → tablero → rama → PR con `Closes #NN`**; solo squash; `main` protegida (PR obligatorio sin aprobaciones, historial lineal y sin force-push) | [AGENTS.md](../../AGENTS.md) |
| 2026-11-19 | CI de GitHub Actions: `verify` (Ubuntu) y `core-windows` (tests del núcleo y contratos en Windows, desde el 20-11) en cada PR, ambos **obligatorios** en `protect-main`; `verify-windows` en `main` y en tags. Dependabot semanal con auto-merge de patch y minor | [ci.yml](../../.github/workflows/ci.yml), [plan 01](../archive/plans/01-cimientos.md) |
| 2026-11-19 | El diseño visual y el trabajo mecánico se delegan en **Codex**; el usuario elige modelo y effort entre las opciones que se le presentan | [AGENTS.md](../../AGENTS.md) |
| 2026-11-20 | Todo lo escrito (documentación, planes, issues, PR y respuestas) debe ser **claro, entendible y breve** | [AGENTS.md](../../AGENTS.md) |
| 2026-11-21 | El flujo plan → issues → PR se aplica también a las funciones nuevas y a los cambios posteriores al plan general; solo los arreglos pequeños van directos a issue y PR | [AGENTS.md](../../AGENTS.md) |
| 2026-11-22 | El repo principal pasa a ser **público** (sin minutos de GitHub Actions en el privado). Código en inglés y documentación en español; las releases siguen en el repo público de releases. Firma de código con SignPath (solicitud pendiente) | [#316](https://github.com/nbfrodri/riftlegends/issues/316) |
| 2026-11-28 | **Tests rápidos y lentos** (#651): Vitest corre primero el grupo rápido y después el lento, con menos workers; `test:fast` y `verify:fast` saltan el lento. En el CI, `verify` reúne cuatro jobs en paralelo. Muestras, bandas y límites no cambian | [AGENTS.md](../../AGENTS.md#verificación), [ci.yml](../../.github/workflows/ci.yml), [#651](https://github.com/nbfrodri/riftlegends/issues/651) |

## Estilo visual general

| Fecha | Decisión | Fuente |
| --- | --- | --- |
| 2026-11-19 | Ventana **sin marco** con barra de título propia; **solo tema oscuro**; i18n ES/EN con selector en Ajustes; tests visuales con capturas en el CI de Linux | [plan 02](../archive/plans/02-ui-kit-shell.md) |
| 2026-11-19 | El botón **minimizar se oculta** en compositores Wayland en mosaico que no lo soportan (Hyprland, sway, river y niri); en el resto se muestra | [#54](https://github.com/nbfrodri/riftlegends/issues/54) |
| 2026-11-19 | Estilo **Caja** (Frecuencia con Unbounded + Archivo), **barra lateral izquierda** fija y plegable, e icono **Corte · Puntera** | [ADR 0002](0002-estilo-visual.md), [design/](../../design/README.md) |
| 2026-11-20 | Ventana de **1280×720 como mínimo** (1366×768 por defecto); el botón de plegar la barra lateral se llama «Contraer» / «Collapse». Desde el 27-11 es **un botón solo icono en la cabecera**, junto al club (debajo del escudo con la barra plegada), con el nombre y Alt+B en el tooltip; **Ajustes queda fijo en el pie**, fuera del scroll (#614) | [#62](https://github.com/nbfrodri/riftlegends/issues/62), [#614](https://github.com/nbfrodri/riftlegends/issues/614) |
| 2026-11-20 | Posiciones con **jerga competitiva**: Top, Jungla/Jungle, Mid, ADC y Support en ES y EN (el identificador interno sigue siendo `bot`) | [#114](https://github.com/nbfrodri/riftlegends/issues/114) |
| 2026-11-20 | **Iconos de rol propios** en el estilo Caja, que funcionan sin red y en el modo ficticio; los oficiales se descargarán de CommunityDragon en el modo LoL real (plan 10) | [#114](https://github.com/nbfrodri/riftlegends/issues/114) |
| 2026-11-20 | La **`DataTable` se virtualiza** con TanStack Virtual (#91): sin virtualizar, 500 filas no cumplen el presupuesto | [S2](../research/spikes-2026-11/s2-dense-table.md) |
| 2026-11-22 | **Barras de desplazamiento** Caja en toda la app, definidas una sola vez en el CSS global: finas, con pista transparente y sin flechas. Ningún elemento cambia el estilo de su barra, porque en Chromium anula esas reglas | [plan 02](../archive/plans/02-ui-kit-shell.md#registro-barras-de-desplazamiento-307), [styles.css](../../packages/ui-kit/styles.css) (#307) |
| 2026-11-22 | Las capturas visuales esperan los recursos de cada pantalla (#317) | [Tests visuales](../../apps/desktop/e2e/visual/README.md) |
| 2026-11-23 | **Un solo tooltip Caja** en toda la app (`Tooltip` del ui-kit): un único popup que se abre desde el documento, sin hooks por disparador. Prohibido el `title` nativo (lo vigila una regla de Biome); cada disparador conserva su nombre accesible | [plan 02](../archive/plans/02-ui-kit-shell.md#registro-un-solo-tooltip-caja-315), [#315](https://github.com/nbfrodri/riftlegends/issues/315) |
| 2026-11-23 | **Sin línea inferior para marcar lo seleccionado** en toda la app: controles segmentados, botones, pestañas y opciones usan relleno o borde completo. Un test de guarda lo comprueba en `apps/desktop` y `packages/ui-kit` | [#376](https://github.com/nbfrodri/riftlegends/issues/376) |
| 2026-11-23 | **Botones sin flechas** en toda la app: dicen con texto lo que hacen («Empezar serie», «Ver resultado», «Ver»); ni iconos de flecha o chevron dentro ni botones de solo flecha. Otros iconos solo si añaden significado. Lo comprueba un test de guarda | [#376](https://github.com/nbfrodri/riftlegends/issues/376) |
| 2026-11-23 | **Hover y pulsado visibles** en todos los botones y controles de la app: al pasar el ratón cambian el fondo o el borde (el botón principal se vuelve blanco); al pulsar, la utilidad compartida `press` oscurece y baja 1 px (solo oscurece con movimiento reducido). Nada de eso en los desactivados; el anillo de foco se mantiene | [#376](https://github.com/nbfrodri/riftlegends/issues/376) |
| 2026-11-24 | **Listas con scroll: barra en el borde del panel**, con su sitio reservado para que el contenido no cambie de ancho. Una sola utilidad del ui-kit, `scroll-edge` | [plan 02](../archive/plans/02-ui-kit-shell.md#registro-listas-con-scroll-barra-en-el-borde-del-panel-471), [#471](https://github.com/nbfrodri/riftlegends/issues/471) |
| 2026-11-24 | **Nada subrayado en la app, tampoco los enlaces**: un enlace se distingue por su color o se ve como botón (`buttonStyle`, variante `secondary` con borde). El CSS base quita el subrayado de `<a>` y un test de guarda prohíbe `underline` en `apps/desktop` y `packages/ui-kit` | [#253](https://github.com/nbfrodri/riftlegends/issues/253) |
| 2026-11-24 | **Cursor de mano** en todo lo que se puede pulsar (botones, casillas, filas y opciones); cursor normal en lo desactivado. Lo comprueba un test de guarda | [#399](https://github.com/nbfrodri/riftlegends/issues/399) |
| 2026-11-24 | **Botones sin subrayado** al pasar el ratón: el hover solo cambia el fondo o el borde. Lo comprueba un test de guarda | [#399](https://github.com/nbfrodri/riftlegends/issues/399) |
| 2026-11-24 | La `DataTable` usa **filas alternas en dos tonos** (según el índice de la fila) en lugar de una línea cada 5 filas | [#399](https://github.com/nbfrodri/riftlegends/issues/399) |
| 2026-11-25 | **Cursor del juego** (#515): Kenney Cursor Pack (CC0), espada como flecha y guante como mano, en una sola regla global; texto y redimensionar siguen siendo del sistema. Se apaga en Ajustes. Kenney figura en Créditos | [plan 02](../archive/plans/02-ui-kit-shell.md#registro-cursor-del-juego-515), [#515](https://github.com/nbfrodri/riftlegends/issues/515), [NOTICE.md](../../NOTICE.md) |
| 2026-11-26 | **Sin el punto medio como separador** en ningún texto de la interfaz, tampoco para el lector de pantalla ni en tooltips, ni sustituido por otro signo. Las partes se unen con palabras o con jerarquía visual. Lo vigila un test de guarda | [plan 02](../archive/plans/02-ui-kit-shell.md#registro-sin-el-punto-medio-como-separador-586), [#586](https://github.com/nbfrodri/riftlegends/issues/586) |
| 2026-11-26 | La `DataTable` tiene **anchos de columna fijos**, que no cambian al hacer scroll; en la Base de datos y el Mercado todas las columnas declaran ancho (petición del usuario del 27-11). Las columnas numéricas van centradas. Cabe en 1280×720 sin scroll horizontal | [plan 02](../archive/plans/02-ui-kit-shell.md#registro-anchos-de-columna-fijos-578-609), [#578](https://github.com/nbfrodri/riftlegends/issues/578), [#609](https://github.com/nbfrodri/riftlegends/issues/609) |
| 2026-11-27 | **Logos en los selectores**: cada opción de equipo, liga o competición lleva su logo, decorativo, en la lista y en el botón. La semilla del Torneo es un campo de texto numérico, sin botones | [plan 02](../archive/plans/02-ui-kit-shell.md#registro-logos-en-los-selectores-608), [#608](https://github.com/nbfrodri/riftlegends/issues/608) |
| 2026-11-28 | **Sin texto explicativo de relleno** (lista elegida por el usuario): fuera las notas que explican lo evidente o repiten lo que ya se ve. Se quedan las que explican algo que no se ve, como las reglas de fearless o la personalidad del coach | [plan 02](../archive/plans/02-ui-kit-shell.md#registro-sin-texto-explicativo-de-relleno-680), [#680](https://github.com/nbfrodri/riftlegends/issues/680) |
