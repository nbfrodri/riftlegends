# Plan 32 — Ajustes con pestañas

- **Estado:** hecho salvo las actualizaciones dentro de la app (#703, Fase 11); aprobado (29-11-2026) y troceado en #691 a #703 con las [decisiones del usuario](#5-decisiones-del-usuario-29-11-2026). Issue #681.
- **Fase:** transversal. Las pestañas y los ajustes de juego entran ya; las actualizaciones necesitan además el empaquetado de la Fase 11 ([plan general](00-plan-general.md#fase-11--distribución)).
- **Depende de:** nada para las pestañas. Las actualizaciones dependen del plan 25 (empaquetado y publicación de releases), que aún no existe.

## 1. Objetivo y alcance

Ajustes pasa de una lista de tarjetas a **pestañas horizontales arriba**, como las de un navegador, con los ajustes nuevos que pidió el usuario el 28-11 (#681).

| Entra | Queda fuera |
| --- | --- |
| 8 pestañas: General, Pantalla, Sonido, Partida, Accesibilidad, Datos, Atajos y Créditos | Editar atajos (la pestaña solo los lista) |
| Ajustes nuevos de pantalla, partida, accesibilidad y datos | Ajustes de la carrera (dificultad, ironman): plan 28 |
| Actualizaciones en la app: botón, canal estable o beta, estado | Publicar binarios y el workflow de releases: plan 25 |
| La pestaña en la ruta, para que «Volver» la conserve | Sincronizar ajustes entre equipos |

Sin librerías nuevas: `electron-updater` ya está en [libraries.md](../libraries.md), y `Tabs` y `AlertDialog` vienen de Base UI.

## 2. Lista de tests

Cada ajuste tiene un test de componente con su **valor por defecto**, el **cambio** y la **persistencia** (en `localStorage` o en main, según la [tabla de la sección 3](#dónde-vive-cada-ajuste)). Un valor guardado que no es válido vuelve al valor por defecto sin romper la app.

### Pestañas y ruta

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | `/ajustes` abre General; `/ajustes?tab=sound` abre Sonido | `tab` desconocido o vacío: General, sin error |
| P2 | Cambiar de pestaña cambia `tab` en la ruta con `replace`; al ir a otra pantalla y pulsar «Volver», vuelve la misma pestaña | Ir y volver dos veces no apila entradas de historial |
| P3 | `/ajustes/creditos` lleva a `/ajustes?tab=credits` | El enlace de Créditos de otras pantallas sigue funcionando |
| P4 | Teclado WAI-ARIA: `tablist`, `tab` con `aria-selected` y `aria-controls`, `tabpanel` con `aria-labelledby`. Flechas izquierda y derecha entre pestañas, Inicio y Fin a la primera y la última, una sola parada de tabulación en la lista | La flecha en la última pestaña vuelve a la primera (`loopFocus`) |
| P5 | La pestaña elegida se marca con relleno y borde completo, nunca con una línea inferior (#376) ni insignias | Lo vigila la guarda de #376 |
| P6 | E2E: recorre las pestañas visibles a 1280×720 y ninguna tiene scroll de página. Solo se ven las que ya tienen ajustes (decisión del usuario, 29-11): cada pieza añade la suya con su primer ajuste, y un `?tab=` de una pestaña oculta abre General | En inglés (textos más largos) tampoco |

### General

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| G1 | Idioma: igual que hoy (selector, `riftlegends.language`, gana al idioma del sistema) | Tests actuales, movidos a la pestaña |
| G2 | Cursor del juego: igual que hoy (#515) | Tests actuales, movidos |
| G3 | Canal de actualización: estable por defecto; beta se guarda en main y sobrevive a un reinicio | Con una beta instalada y canal estable, no se ofrece bajar de versión |
| G4 | «Buscar actualización» muestra en texto: buscando, al día, versión nueva con progreso de descarga, lista para instalar («Reiniciar para actualizar») o error | Sin red: «No se pudo comprobar», sin bloquear nada |
| G5 | Sin versiones publicadas en el repo, dice «Aún no hay versiones publicadas», no un error | Texto atenuado, sin tono de error ([decisión 7](#5-decisiones-del-usuario-29-11-2026)) |
| G6 | Fuera de la app instalada (desarrollo, tar.gz) el botón está desactivado y explica por qué | El tooltip Caja lo explica; nunca un `title` nativo |
| G7 | Moneda (#1970): dólares por defecto; euros cambia al momento cómo se ve todo el dinero, a 1 € = 1,13 $, y se recuerda. El núcleo, los hechos y las carreras siguen en dólares | En euros, las partes de un desglose suman su total. «Restablecer ajustes» vuelve a dólares |

### Pantalla

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | Escala de la interfaz: 100 % por defecto; 90, 110 y 125 % aplican `setZoomFactor` en main al momento y tras reiniciar | El tamaño mínimo de la ventana crece con la escala; una escala que no cabe en la pantalla se desactiva y su tooltip lo explica ([decisión 2](#5-decisiones-del-usuario-29-11-2026)) |
| D2 | Modo ventana por defecto; «Pantalla completa» y F11 alternan, y el modo se recuerda al reiniciar | En pantalla completa la barra de título propia se oculta |
| D3 | La ventana recuerda tamaño, posición y si estaba maximizada | Si el monitor guardado ya no existe, la ventana se abre centrada en el principal con el tamaño mínimo garantizado. En un escritorio en mosaico no se recuerda la maximizada ([#787](https://github.com/nbfrodri/riftlegends/issues/787)) |
| D4 | Un archivo de ajustes de main dañado o de otra versión no impide arrancar | Se ignora y se usan los valores por defecto |

### Sonido

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| S1 | Volumen general y de efectos con silencio: igual que hoy (#472) | Tests actuales, movidos |
| S2 | Música de fondo (#835): volumen propio con silencio y selector de pista, «Todas (aleatorio)» por defecto; el cambio suena al momento y se guarda en `riftlegends.sound`. Con la ventana en segundo plano se pausa, como los efectos (usuario, 02-12). Empieza al mostrarse el menú principal, no en la pantalla de carga (#1326) | Un ajuste guardado antes de la música conserva sus volúmenes y toma los valores por defecto de la música |
| S3 | Cambio de pista con fundido cruzado de 3 s (#1036): al acabar una pista en «Todas (aleatorio)» y al elegir otra en Ajustes. Los efectos del draft bajan la música al 50 % con una rampa corta y la devuelven poco a poco (#1084) | En silencio, con volumen 0 o en segundo plano no hay fundido: la pista nueva empieza a su volumen. Elegir otra durante un fundido corta la más antigua. Cerca del final, el fundido dura lo que quede. Una pista que no carga se salta en «Todas»; elegida, queda en silencio |

### Partida

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| J1 | Temporizador del draft: apagado por defecto; el valor elegido es el inicial en el draft rápido y en la serie del usuario en Torneo y Competición | En la pantalla de cada serie se puede cambiar solo para esa serie, sin tocar el ajuste |
| J2 | Duración por turno: 20, 30, 45 o 60 s, 30 s por defecto; la barra, el texto del lector de pantalla y el `draft.timeout` usan la duración elegida | Los tics de los últimos 10 s (#505) siguen igual; con la duración más corta también caben |
| J3 | Velocidad por defecto de la partida: ×1, entre ×0,25, ×0,5, ×1, ×4 y ×16 (#2231); cada serie empieza con ella | Cambiarla dentro de la partida vale para el resto de la serie, no cambia el ajuste |
| J4 | Fearless por defecto: hard; es el valor inicial en el draft rápido y en Torneo | La serie y el torneo aún pueden elegir otro |
| J5 | Al llegar tu serie: «Parar» por defecto (como hoy) | Con «Simular», la juega la IA como una serie suya, cada equipo con su coach, y el avance sigue ([decisión 4](#5-decisiones-del-usuario-29-11-2026)) |

### Accesibilidad

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | «Reducir movimiento»: «Como el sistema» por defecto; «Siempre» reduce aunque el sistema no lo pida | Con el sistema en reducir y el ajuste en «Como el sistema», reduce |
| A2 | Con «Siempre», `useReducedMotion`, las variantes `motion-safe` y `motion-reduce` de Tailwind y los bloques `@media (prefers-reduced-motion)` del CSS se comportan igual que con el sistema en reducir | Un test recorre los cuatro bloques `@media` actuales para que ninguno se quede fuera |
| A3 | Colores para daltonismo: apagado por defecto; encendido cambia los dos colores de lado en toda la app (draft, partida, resultado, gráfico de oro, temporizador) | Ningún componente usa un color de lado fijo: todo pasa por `--color-side-blue` y `--color-side-red` |
| A4 | La paleta para daltonismo (azul `#88d6ff` y naranja `#ffb35c`) cumple AA (≥ 4,5) sobre `canvas`, `panel` y `surface`, y la diferencia entre los dos lados, simulada para protanopía, deuteranopía y tritanopía, es ≥ 60 (ΔE CIELAB) | La paleta actual da 28 en protanopía: el test lo deja documentado |
| A5 | Con reducir movimiento (del sistema o forzado), la partida se reproduce a la velocidad elegida; solo se quitan las animaciones | Hoy salta al final: el test de `usePlayback` que lo fija cambia |

### Datos

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | Contenido oficial: igual que hoy (plan 10) | Tests actuales, movidos |
| C2 | Muestra cuánto ocupa la caché (`userData/assets`) en MB, con una cifra | Caché vacía: «0 MB»; carpeta sin permisos: «No se pudo medir» |
| C3 | «Vaciar caché» pide confirmación; al confirmar borra la caché y vuelve a la pantalla de carga, que descarga de nuevo o deja continuar sin red con las imágenes de reserva (#555) | Desactivado mientras se descarga; cancelar no borra nada |
| C4 | «Restablecer ajustes» pide confirmación y vuelve a los valores por defecto los de `localStorage` y los de main | No toca la caché ni las carreras; el idioma vuelve al del sistema |

### Atajos y Créditos

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| K1 | Atajos lista cada atajo con su tecla (`Kbd`) y qué hace, en ES y EN: Alt+B, I, Escape, F11, clic derecho en el pool, flechas, Inicio, Fin, Re Pág y Av Pág del calendario, Intro y Espacio | Un test comprueba que cada atajo tiene texto en los dos catálogos |
| R1 | Créditos: la pantalla actual dentro de su pestaña | Su test de librerías contra los `package.json` sigue igual |

### Capturas

Una captura por pestaña en `e2e:visual`, para el visto bueno del usuario.

## 3. Diseño

### Pestañas

Cada ajuste muestra solo la pista que ayuda a elegir (#2230). Pantalla conserva el atajo F11. La escala explica en el tooltip por qué una opción no cabe.

- Un componente `Tabs` nuevo en `packages/ui-kit` sobre `Tabs` de Base UI 1.9 (`Tabs.Root` controlado con `value` y `onValueChange`, `Tabs.List`, `Tabs.Tab` y `Tabs.Panel`). Base UI ya da los roles, las flechas y `loopFocus`.
- **Activación al enfocar** (`activateOnFocus`): los paneles son ligeros y así una flecha basta para ver la pestaña, como recomienda WAI-ARIA cuando el panel se muestra al momento.
- Aspecto de pestaña de navegador en estilo Caja: la elegida tiene el fondo `panel` y se une al panel de debajo con un borde completo; las demás, fondo `canvas` y texto atenuado; hover y pulsado con `press` (#376). Sin líneas inferiores ni insignias.
- La pestaña va en la búsqueda de la ruta, como `view` en el hub: `validateSearch` con `parseSettingsSearch` y `navigate({ search, replace: true })`. Valores en inglés: `general`, `display`, `sound`, `match`, `accessibility`, `data`, `shortcuts` y `credits`. La ruta `/ajustes/creditos` redirige con `beforeLoad`.
- Cada pestaña es un panel que cabe en 1280×720 sin scroll de página. Si una crece, scroll dentro del panel (`scroll-edge`).

### Dónde vive cada ajuste

Regla: en el **renderer** (`localStorage`) lo que solo usa la interfaz; en **main** (archivo `settings.json` en `userData`) lo que necesita Electron antes de que cargue la página o fuera de ella.

| Ajuste | Dónde | Clave o campo | Quién lo usa |
| --- | --- | --- | --- |
| Idioma | Renderer | `riftlegends.language` (existe) | i18n |
| Cursor del juego | Renderer | `riftlegends.gameCursor` (existe) | `styles.css` |
| Moneda | Renderer | `riftlegends.currency` | `useMoney` (`money.ts`), el único sitio que da formato al dinero |
| Sonido | Renderer | `riftlegends.sound` (existe) | `sound/` |
| Temporizador y duración | Renderer | `riftlegends.draftTimer` | `setup-screen.tsx`, `turn-controls.tsx`, `tournament-screen.tsx` (hoy `timer: false` fijo) |
| Velocidad por defecto | Renderer | `riftlegends.matchSpeed` | `match/playback.ts` |
| Fearless por defecto | Renderer | `riftlegends.fearless` | `setup-screen.tsx`, `tournament-setup.tsx` |
| Al llegar tu serie | Renderer | `riftlegends.mySeries` | `competition/advance.ts` |
| Reducir movimiento | Renderer | `riftlegends.reduceMotion` | `useReducedMotion` (ui-kit), variantes de Tailwind y CSS |
| Daltonismo | Renderer | `riftlegends.palette` | Tokens de lado en `tokens.css` |
| Escala | Main | `zoom` | `webContents.setZoomFactor`, tamaño mínimo de la ventana |
| Pantalla completa y ventana | Main | `window` (tamaño, posición, maximizada, pantalla completa) | `createMainWindowOptions`, `setFullScreen`, `getNormalBounds` |
| Canal de actualización | Main | `updateChannel` | `autoUpdater.allowPrerelease` |

**Renderer.** Hoy hay tres módulos casi iguales (leer, validar, guardar, avisar a quien escucha). Con seis ajustes más, el primero que se añada crea un ayudante `storedSetting(key, parse, fallback)` en `apps/desktop/src/renderer/settings/` y los tres actuales pasan a usarlo. Cada ajuste sigue en su archivo; cualquier lectura o escritura que falle no bloquea la app.

**Main.** Un módulo `main/settings.ts` lee `settings.json` al arrancar (validado con Zod; si falla, valores por defecto), escribe con archivo temporal y renombrado, y expone `settings:get` y `settings:set` por IPC con la misma comprobación del marco emisor que el resto de canales. El renderer los usa a través de `window.riftlegends.settings` en el preload.

**Restablecer.** Borra las claves `riftlegends.*` de `localStorage` y pide a main que vuelva a los valores por defecto; después recarga la página.

### Cómo consume cada pantalla su ajuste

- **Temporizador.** `pacing.turnMs` deja de ser una constante y sale del ajuste. El núcleo no cambia: solo recibe `draft.timeout` cuando la interfaz lo manda. El ajuste da el valor inicial de los controles de la serie; el control de cada serie sigue ahí.
- **Velocidad.** `usePlayback` recibe la velocidad inicial. La de la serie en curso vive en la sesión de draft, para que un Bo5 no vuelva a ×1 en cada mapa.
- **Fearless.** Valor inicial del control en el draft rápido y en Torneo. El núcleo no cambia.
- **Al llegar tu serie.** Hoy el núcleo siempre para (`competition.seriesPending`) y el avance se detiene. Con «Simular», el avance manda un comando nuevo del núcleo (`season.simulateSeries`) que juega la serie pendiente como una serie de la IA, cada equipo con su coach, y registra el mismo hecho `competition.seriesRecorded` que las series de la IA ([decisión 4](#5-decisiones-del-usuario-29-11-2026)).
- **Reducir movimiento.** Con «Siempre», el renderer pone `data-motion="reduce"` en `<html>`. `useReducedMotion` mira el atributo y la consulta del sistema. En CSS se redefinen `motion-safe` y `motion-reduce` con `@custom-variant` (Tailwind v4 permite sustituir variantes, como hace con `dark`), y los cuatro bloques `@media (prefers-reduced-motion)` de `styles.css` y del ui-kit añaden el mismo selector. Afecta a 8 archivos con el hook y 9 con las variantes. La reproducción de la partida deja de depender de reducir movimiento: sigue a la velocidad elegida y solo se quitan las animaciones ([decisión 5](#5-decisiones-del-usuario-29-11-2026)).
- **Daltonismo.** El tema es `@theme static`, así que las utilidades usan `var(--color-side-*)`. Basta redefinir las dos variables con `html[data-palette="cvd"]`. Ya no hay colores de lado fijos en el código (el barrido de PixiJS usa un azul de acción, no de lado).
- **Escala.** Main aplica `setZoomFactor` al cargar y al cambiar. Como el diseño exige al menos 1280×720 de vista, el tamaño mínimo de la ventana pasa a ser 1280×720 por la escala (a 125 %, 1600×900). Las escalas que no caben en el área de trabajo de la pantalla se desactivan ([decisión 2](#5-decisiones-del-usuario-29-11-2026)). Al arrancar, una escala guardada que ya no cabe pasa a la mayor que sí; si no cabe ninguna (pantalla menor que 1152×648), se queda en 100 %, o en 90 % si era la guardada (#788).

### Actualizaciones

Qué hay hoy y qué falta:

| Pieza | Estado |
| --- | --- |
| `electron-updater` en el catálogo | Sí (6.8) |
| electron-builder y su `publish` (genera `latest.yml`, `beta.yml` y los blockmaps) | **No existe**: es del plan 25 |
| Dónde se publican | En el **repo principal**, que ya es público ([decisión 6](#5-decisiones-del-usuario-29-11-2026)); no hace falta crear `riftlegends-releases` |
| Tags `vX.Y.Z-beta.N` y releases marcadas como *pre-release* | Decidido en AGENTS.md, sin ninguna publicada |

Diseño en la app:

- `main/updater.ts` envuelve `autoUpdater` con un adaptador, para probarlo con uno falso. Solo se activa si `app.isPackaged` y el formato lo admite (NSIS y AppImage; tar.gz se actualiza a mano, ADR 0001).
- Canal: con el proveedor de GitHub, beta es `allowPrerelease = true`. Pasar de beta a estable no baja de versión (`allowDowngrade = false`): se espera a la siguiente estable mayor.
- Flujo: «Buscar actualización», descarga en segundo plano con progreso, «Reiniciar para actualizar» (`quitAndInstall`). Eventos de `autoUpdater` (`checking-for-update`, `update-available`, `update-not-available`, `download-progress`, `update-downloaded`, `error`) traducidos a un estado del contrato del preload.
- Comprobación al arrancar: encendida por defecto y en silencio (sin red no avisa), con su interruptor en General ([decisión 8](#5-decisiones-del-usuario-29-11-2026)).

### Datos

- **Tamaño de la caché:** main suma los archivos de `userData/assets` y lo devuelve por IPC (`assets:size`).
- **Vaciar:** `assets:clear` espera al cerrojo de sincronización, borra la carpeta y deja el estado en `missing`; el renderer vuelve a la pantalla de carga (#555).
- **Confirmación:** un `AlertDialog` del ui-kit sobre Base UI, compartido con «Restablecer ajustes».

## 4. Entregables (un issue por fila)

| # | Issue | Área | Milestone | Test que lo cierra | Depende de |
| --- | --- | --- | --- | --- | --- |
| E1 (#691) | `ui: settings as browser-style tabs` (componente `Tabs`, las pestañas con ajustes actuales (General, Sonido, Datos y Créditos), `tab` en la ruta, redirección de Créditos) | `area:ui` | Fase 4 | P1 a P6, G1, G2, S1, C1 y R1 | — |
| E2 (#692) | `draft: default turn timer and its duration in settings` (incluye el ayudante `storedSetting`) | `area:draft` | Fase 4 | J1 y J2 | #691 |
| E3 (#693) | `match: default playback speed in settings` | `area:match` | Fase 4 | J3 | #692 |
| E4 (#694) | `draft: default fearless mode in settings` | `area:draft` | Fase 4 | J4 | #692 |
| E5 (#695) | `competition: what to do when my series comes up` | `area:competition`, `area:core` | Fase 4 | J5 y un test del núcleo del comando nuevo | #692 |
| E6 (#696) | `ui: force reduced motion from settings` | `area:ui` | Fase 4 | A1, A2 y A5 | #692 |
| E7 (#697) | `ui: colour-blind side palette` | `area:ui` | Fase 4 | A3 y A4 | #692 |
| E8 (#698) | `ui: remember window size and full screen` (incluye `main/settings.ts`) | `area:ui`, `area:infra` | Fase 4 | D2, D3 y D4 | #691 |
| E9 (#699) | `ui: interface scale` | `area:ui` | Fase 4 | D1 | #698 |
| E10 (#700) | `content: show and clear the asset cache` (incluye `AlertDialog`) | `area:content` | Fase 4 | C2 y C3 | #691 |
| E11 (#701) | `ui: reset settings` | `area:ui` | Fase 4 | C4 | #698 y #700 |
| E12 (#702) | `ui: keyboard shortcuts list` | `area:ui`, `area:i18n` | Fase 4 | K1 | #691 |
| E13 (#703) | `infra: in-app updates and channel` (adaptador, IPC, UI de General; actualiza la fila de releases del registro y el ADR 0001) | `area:infra` | Fase 11 | G3 a G6, con un `autoUpdater` falso | #698 y el plan 25 para probarlo de verdad |
| E14 (#1970) | `feat(settings): show money in dollars or euros` | `area:ui` | Fase 6 | G7 | #1612 |

Cada PR que cambie una decisión vigente (por ejemplo, el temporizador del Torneo, hoy apagado por #490) actualiza el registro de decisiones en el mismo PR. E1 añade la fila de las pestañas.

## 5. Decisiones del usuario (29-11-2026)

El usuario aceptó las nueve recomendaciones.

| # | Tema | Decisión |
| --- | --- | --- |
| 1 | Paleta para daltonismo | Azul actual (`#88d6ff`) y naranja `#ffb35c`. Cumple AA (≥ 7,9) y la diferencia simulada en protanopía sube de 28 a 77. Los lados se siguen llamando azul y rojo, como en LoL |
| 2 | Escala por encima del 100 % | El tamaño mínimo de la ventana es 1280×720 por la escala; las escalas que no caben en la pantalla se desactivan con una explicación |
| 3 | Duraciones del temporizador | 20, 30, 45 y 60 s; 30 s por defecto |
| 4 | Al llegar tu serie | «Parar» (por defecto) o «Simular»: la juega la IA como una serie suya, cada equipo con su coach, con un comando nuevo y el mismo hecho `competition.seriesRecorded`. El plan 29 solo cambiará quién decide |
| 5 | Partida con reducir movimiento | Se sigue reproduciendo a la velocidad elegida; solo se quitan las animaciones. Hoy salta al final |
| 6 | Dónde se publican las releases | En el **repo principal**, que ya es público. **Cambia una decisión vigente** (repo público aparte, ADR 0001 y filas del 19-11 y 22-11 del registro): la fila del 22-11, AGENTS.md y el plan general se actualizaron el 11-12; el ADR 0001 se anota en el PR de E13 |
| 7 | Sin releases publicadas | «Aún no hay versiones publicadas», en texto atenuado, no un error |
| 8 | Buscar al arrancar | Encendido por defecto y en silencio, con su interruptor en General |
| 9 | Milestone | E1 a E12 en la Fase 4; E13 en la Fase 11 |
