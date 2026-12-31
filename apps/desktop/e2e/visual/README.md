# Tests visuales

El menú principal se captura a 1366×768 en español, solo y con el tooltip Caja de «Cerrar». También hay capturas del draft rápido, Campeones, Mercado desde Sandbox y cada pestaña de Ajustes. Se captura la pantalla de carga inicial con el contenido real todavía sin preparar (`startup.spec.ts`) y la de una carrera mientras main retiene `career.load` (`career-entry.spec.ts`). Corren con `pnpm e2e:visual`, fuera del `pnpm e2e` normal, y solo en Linux (en otros sistemas el test se omite).

El tablero del draft se captura también con la ficha de campeón fijada, con la ficha de jugador abierta, con la «Lectura de la IA» abierta y con un campeón elegido sin confirmar (vista previa en la fila del jugador), y en otra serie con el tiempo por turno activado (barra del temporizador llena: el test congela `performance.now`). «Lado y orden» se captura también antes del mapa 3, con los campeones bloqueados agrupados por mapa.

Las pantallas de Competición y Torneo (plan 31, E2) se capturan con la semilla 198 (la de la temporada de exhibición se fija en el renderer; la del torneo, en su campo): resumen, clasificación, calendario (día, semana y mes), página de equipo, configuración del torneo, pantalla de campeón, cuadro de doble eliminación y Swiss por balance. Los dos pasos de «Nueva carrera» se capturan a 1280×720 con la LPL y el contenido real (`new-career.spec.ts`, #1506 y #2007): el club como póster, el cara a cara y «Ajustes de la carrera». La ceremonia del sorteo del cuadro del MSI, ya completa, se captura aparte (`draw.spec.ts`) con el contenido real, la caché de prueba y la misma semilla. Los puestos hacia Worlds de la LCK antes del MSI, con la plaza en juego y su tooltip, en `competition-places.spec.ts` (#2034).

Los managers de la IA (plan 52, V4) se capturan en una carrera ficticia con semilla fija, tras cambiar de club (`career-managers.spec.ts`, #1762): el aviso de Inicio, la ficha del club que se deja y la trayectoria de su nuevo manager.

Noticias (plan 22, #2044) se captura a 1280×720 en una carrera ficticia ya jugada y congelada (`career-news.spec.ts` y `e2e/careers/news.rlcareer`), que no cambia con la versión de la simulación: el aviso de Inicio, la última semana con cada noticia en grande, una semana sin partidos y la primera de la carrera.

Correo (planes 55 y 56, #2090) se captura a 1280×720 en una carrera con el contenido real a la que la directiva pide una decisión (`career-mail.spec.ts`): la tarjeta con sus tres opciones, una elegida y la decisión respondida.

Correo (planes 55 y 56, #2090) se captura a 1280×720 en una carrera con el contenido real a la que la directiva pide una decisión (`career-mail.spec.ts`): la tarjeta con sus tres opciones, una elegida y la decisión respondida.

La vista Staff de un equipo (plan 29, #1935) se captura a 1280×720 en una carrera con el contenido real (`team-staff.spec.ts`): un equipo real y otro con los once puestos cubiertos, rellenado con gente de otros clubes. La pantalla Staff de la carrera (#1441) se captura igual en `career-staff.spec.ts`: tal como empieza, con un selector abierto y tras ascender al assistant. La reunión de pretemporada antes y después de pedir más, el margen en Inicio y Finanzas (plan 30, #1622), en `career-finances.spec.ts`. El Mercado de la carrera y el valor en la ficha (plan 17, #1884), en `career-market.spec.ts`. El Historial de una carrera ficticia tras su primer título, con el club y un jugador (plan 27, #1723), en `career-history.spec.ts`.

## Por qué solo en el CI

La tipografía se rasteriza distinto en cada distribución, así que las capturas de referencia solo valen en la imagen del CI (`ubuntu-latest` bajo Xvfb). **No se generan ni se commitean desde una máquina local.** Las referencias viven en `__screenshots__/<spec>/`, una carpeta por spec (sin sufijo de plataforma, porque el test solo existe en Linux).

## Umbral

`maxDiffPixelRatio: 0.002` (0,2 % de los píxeles, unos 2.100 a 1366x768): absorbe el ruido de suavizado de bordes, pero no un elemento movido ni un color distinto. Las animaciones están desactivadas y el cursor de texto oculto. Se configura en `playwright.visual.config.ts`.

Playwright fija el tamaño del área visible del renderer. Antes de cada captura, `captureScreen` oculta y muestra el `body` para repintar desde cero (Chromium conserva trazas del pintado anterior y los bordes redondeados salían 1 nivel distintos entre ejecuciones, #501), espera a dos fotogramas idénticos byte a byte, quita el puntero a todos los elementos (a veces un botón quedaba en hover; solo el tooltip usa `captureHovered`, que pasa por `hoverTooltip` de [`e2e/hover.ts`](../hover.ts)). El puntero real del sistema nunca llega a la ventana: `launchApp` hace que lo ignore, porque le quitaba el hover a Playwright y cerraba el tooltip (#780, #828, #2053). Después comprueba que las fuentes Caja estén cargadas y espera a que se decodifiquen las imágenes de la pantalla.

## Regenerar las referencias

La cola de fusión (`scripts/ship.sh`) las regenera sola al fusionar. A mano:

1. Lanza el workflow **Visual baselines** (Actions > Visual baselines > Run workflow) sobre la rama del PR.
2. Descarga el artefacto `visual-baselines` y revisa a mano las que cambian.
3. Copia su contenido a `apps/desktop/e2e/visual/__screenshots__/` (conservando la carpeta de cada spec) y commitéalo.

El paso `Visual regression` del job `visual` falla si una captura cambia, y sube el informe y los diffs como artefacto `visual-diffs`.

## Cambio visual intencionado

Repite los pasos de arriba con tu rama: el workflow regenera las imágenes, las revisas en el PR y las commiteas junto al cambio.
