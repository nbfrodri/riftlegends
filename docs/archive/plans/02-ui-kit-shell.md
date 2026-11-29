# Plan 02 — `ui-kit`, estructura de la app e i18n

- **Estado:** hecho (20-11-2026; PR #47, #48, #50, #51, #54, #58, #60–#63 y #70)
- **Fase:** 0 · Cimientos ([plan general](00-plan-general.md))
- **Objetivo:** la app de escritorio con el aspecto de **Caja** ([ADR 0002](../decisions/0002-estilo-visual.md)): tokens y fuentes empaquetadas, componentes base de shadcn/ui re-estilados, ventana sin marco con barra de título propia, barra lateral con navegación, i18n ES/EN con selector de idioma y una tabla densa base. Sin lógica de juego.

## Decisiones del usuario (19-11-2026)

- **Barra de título propia**, con ventana sin marco.
- Alcance: **barra lateral y navegación**, **i18n mínima**, **selector de idioma** y **tabla densa base**.
- **Solo tema oscuro.** Los tokens son variables CSS, así que un tema claro se podría añadir más adelante.
- **Tests visuales** con capturas de Playwright en el CI de Linux.

## Fuera de alcance

Pantallas reales de draft y mercado (spike S1 y S2 y Fase 2), animación broadcast con PixiJS, caché de assets `rl-asset://` (plan 10), mando o gamepad, y tema claro.

## Tests primero (criterios de aceptación)

| # | Comportamiento | Test | Tipo |
| --- | --- | --- | --- |
| T1 | Los tokens de `ui-kit` coinciden con el ADR 0002 (lienzo `#101420`, panel `#191f2f`, superficie `#222b3e`, texto `#f4f6ff` y `#b6c0d2`, acción `#a8deff` con texto `#101828`, azul `#88d6ff`, rojo `#ff9eab`, radio de 2 px) | Unit: lee `tokens.css` y compara con una tabla esperada | Unit |
| T2 | Todas las parejas texto/fondo declaradas cumplen **WCAG AA** (≥ 4,5:1; ≥ 3:1 para texto grande) | Unit: calcula el contraste de cada pareja | Unit |
| T3 | Las fuentes (Unbounded y Archivo) se cargan **desde el paquete**, sin red | E2E: `document.fonts.check()` para ambas y ninguna petición fuera de `file:`/`rl-asset:` | E2E |
| T4 | La ventana es sin marco y la barra de título propia minimiza, maximiza o restaura y cierra mediante IPC; la zona de arrastre no tapa los botones | Unit de `createMainWindowOptions()` (`frame: false`, seguridad intacta) + E2E de maximizar y restaurar | Unit + E2E |
| T5 | La barra lateral muestra Inicio, Calendario, Draft, Plantilla, Mercado, Scouting, Entrenamiento, Competición, Noticias, Historial y Ajustes. Draft, Mercado y Ajustes navegan; el resto aparece deshabilitado como «Próximamente» | Tests de componente (Testing Library, por rol y nombre) | Componente |
| T6 | **Alt+B** pliega y despliega la barra; flechas, Inicio/Fin y Enter navegan; el foco es visible; al entrar en Draft se pliega sola y se puede desplegar | Componente + E2E | Componente + E2E |
| T7 | La navegación usa **historial en memoria**: la URL de la ventana no cambia | E2E: `location.href` constante tras navegar | E2E |
| T8 | Todos los textos del shell salen de los catálogos; ES y EN tienen **las mismas claves**; idioma inicial según el del sistema (ES o EN; si no, EN) | Unit de paridad de catálogos + componente con cada idioma | Unit + componente |
| T9 | En **Ajustes**, el selector de idioma cambia la UI al instante y la preferencia persiste al reiniciar | Componente + E2E (relanzar la app) | Componente + E2E |
| T10 | `DataTable` ordena por columna (clic y teclado), filtra por texto, permite moverse por filas con flechas, alinea las cifras (tabulares, a la derecha) y anuncia el orden con `aria-sort` | Tests de componente con 36 filas de datos ficticios | Componente |
| T11 | Con `prefers-reduced-motion`, las transiciones del shell se desactivan | Componente (media query simulada) | Componente |
| T12 | Las capturas del shell (Draft vacío con la barra plegada, Mercado con la tabla y Ajustes) coinciden con las de referencia | Playwright `toHaveScreenshot` en el CI de Linux | Visual |

Verificación manual: en Arch Wayland (Hyprland) y en Windows, arrastrar la ventana por la barra de título, maximizar y restaurar con doble clic, y comprobar que los botones responden.

## Diseño

### Paquetes

```
packages/ui-kit/      tokens.css (@theme de Tailwind v4), fuentes (@fontsource-variable),
                      components.json de shadcn; components/ (button, tooltip, select,
                      scroll-area… según se necesiten), data-table/, sidebar/, title-bar/
packages/i18n/        i18next + react-i18next, locales/es.json y locales/en.json, detección de idioma
apps/desktop/         renderer: router (TanStack Router, createMemoryHistory), rutas
                      draft, mercado y ajustes; main: ventana sin marco + IPC de controles
```

### Decisiones

- **Tailwind v4** con `@tailwindcss/vite` en el renderer de electron-vite. Los tokens viven en `packages/ui-kit/tokens.css` (`@theme`) como única fuente de verdad, y los tests T1 y T2 los vigilan.
- **shadcn/ui sobre Base UI**, inicializado en `packages/ui-kit` (soporte de monorepo de la CLI). Solo se añaden los componentes que se usan, re-estilados con los tokens: nada de los estilos por defecto de shadcn.
- **Ventana sin marco:** `frame: false`; barra de título en React con `app-region: drag` y botones con `no-drag`; canales IPC `window:minimize`, `window:toggle-maximize` y `window:close`, más el evento del estado maximizado. El preload sigue exponiendo una API mínima y tipada (`window.riftlegends.window.*`). En Windows se valora `titleBarOverlay` si los botones dibujados dan problemas con el snap.
- **Router:** TanStack Router con `createMemoryHistory` y rutas tipadas (`/draft`, `/mercado` y `/ajustes`; `/` redirige a Draft, como en la maqueta). El plegado automático se activa con la ruta Draft en cada entrada; el resto de pantallas comparte el ancho que eligió el usuario.
- **i18n:** `packages/i18n` con i18next y claves tipadas. El idioma inicial sale de `app.getLocale()`, que main entrega al renderer por IPC (`window.riftlegends.systemLocale()`, solo al marco principal). Los E2E fijan el idioma con `--lang` para no depender de la máquina. Los datos de ejemplo del shell (club y fecha) usan claves `placeholder.*` en los catálogos hasta que existan las carreras. La preferencia de idioma se guarda en `localStorage`, permitido para preferencias de UI ([libraries.md](../libraries.md)).
- **DataTable:** TanStack Table, todavía sin virtualización; el spike S2 medirá 500 filas y decidirá si hace falta TanStack Virtual.
- **Iconos:** Lucide en la barra lateral.
- **Tests visuales:** Playwright `toHaveScreenshot` en un proyecto aparte (`pnpm e2e:visual`), solo en el CI de Linux, con las capturas de referencia en el repo. `pnpm e2e:visual --update` las regenera y obliga a revisarlas en el PR.

## Troceado en issues (Tarea de plan · milestone «Fase 0 — Cimientos»)

| Orden | Issue | Labels | Test que lo cierra |
| --- | --- | --- | --- |
| 1 | `ui-kit`: Tailwind v4, tokens de Caja y fuentes empaquetadas | `type:task`, `area:ui` | T1, T2 y T3 |
| 2 | `ui-kit`: shadcn/ui sobre Base UI con los componentes base re-estilados | `type:task`, `area:ui` | Tests de componente de cada componente añadido |
| 3 | `i18n`: paquete i18next, catálogos ES/EN y detección de idioma | `type:task`, `area:i18n` | T8 |
| 4 | Ventana sin marco y barra de título propia | `type:task`, `area:ui` | T4 y la prueba manual |
| 5 | Shell: barra lateral, router en memoria, Alt+B y plegado en Draft | `type:task`, `area:ui` | T5, T6, T7 y T11 |
| 6 | Ajustes con selector de idioma persistente | `type:task`, `area:i18n` | T9 |
| 7 | `DataTable` base en la pantalla de Mercado | `type:task`, `area:ui` | T10 |
| 8 | Tests visuales con capturas en el CI de Linux | `type:chore`, `area:infra` | T12 |

Dependencias: 1 → 2 → 5 → 6, 7 → 8; 3 → 5; 4 → 5.

## Riesgos

- **Barra de título en Wayland y Windows:** el doble clic y el snap de Windows pueden comportarse distinto con botones dibujados; alternativa con `titleBarOverlay` en Windows.
- **Capturas inestables:** fuentes y antialiasing distintos entre máquinas. Por eso solo se comparan en el CI de Linux, con un umbral de diferencia pequeño.
- **shadcn en monorepo con Base UI:** si la CLI no encaja con `packages/ui-kit`, se copian los componentes a mano y se documenta.

## Detalle movido del registro de decisiones

Detalle de implementación y cifras que estaban en el [registro de decisiones](../../decisions/README.md) hasta el 28-11-2026 (#658). La decisión vigente sigue en el registro; aquí queda el detalle.

### Registro: Barras de desplazamiento (#307)

2026-11-22. **Barras de desplazamiento** Caja en toda la app, definidas una sola vez en el CSS global con `::-webkit-scrollbar` (8 px, pista transparente, pulgar `line` que pasa a `muted` al pasar el ratón, sin flechas). Ningún elemento usa `scrollbar-color` ni `scrollbar-width` (salvo `none`), porque en Chromium anulan esas reglas

Fuente: [styles.css](../../../packages/ui-kit/styles.css) (#307).

### Registro: Un solo tooltip Caja (#315)

2026-11-23. **Un solo tooltip Caja** en toda la app (`Tooltip` del ui-kit sobre Base UI): panel oscuro con borde y flecha, título opcional en negrita, texto, atajo opcional con `Kbd` y sombra suave; entrada rápida con Motion y sin animación con movimiento reducido. Un único popup que el `TooltipProvider` abre escuchando en el documento; los disparadores no montan hooks, para no penalizar el pool del draft (S1). Prohibido el `title` nativo en los elementos de `apps/desktop/src` y `packages/ui-kit` (lo vigila una regla de Biome desde #651); cada disparador conserva su nombre accesible

Fuente: [#315](https://github.com/nbfrodri/riftlegends/issues/315).

### Registro: Listas con scroll: barra en el borde del panel (#471)

2026-11-24. **Listas con scroll: barra en el borde del panel**, con un hueco como el de la rejilla y su sitio reservado (`scrollbar-gutter: stable`) para que el contenido no cambie de ancho. Una sola utilidad del ui-kit: `scroll-edge` si la lista es su propio panel y `scroll-edge-<relleno>` si está dentro de un panel con ese relleno derecho (entra en él hasta 16 px y el contenido sigue alineado). Se usa en el pool del draft, Campeones, fichas y paneles del tablero, filtros del mercado y eventos de la partida; la tabla del mercado deja 8 px entre las filas y su barra

Fuente: [#471](https://github.com/nbfrodri/riftlegends/issues/471).

### Registro: Cursor del juego (#515)

2026-11-25. **Cursor del juego** (#515): Kenney Cursor Pack 1.1 (CC0), versión Outline: `tool_sword_b` como flecha (punto activo 4,3) y `gauntlet_point` como mano (2,2), en PNG 1× y 2× empaquetados en `public/cursors/`. Una sola regla global en `styles.css`: variables `--cursor-arrow` y `--cursor-pointer` con `image-set` y respaldo `default` / `pointer`; las utilidades `cursor-default` y `cursor-pointer` las usan, así que la guarda del 24-11 (#399) sigue valiendo. Texto, redimensionar y no permitido siguen siendo del sistema. Ajustes > «Cursor del juego» (sí por defecto, en `localStorage`) lo apaga. Kenney figura en Créditos

Fuente: [#515](https://github.com/nbfrodri/riftlegends/issues/515), [NOTICE.md](../../../NOTICE.md).

### Registro: Sin el punto medio como separador (#586)

2026-11-26. **Sin el punto medio «·» como separador** en ningún texto de la interfaz, tampoco en etiquetas para el lector de pantalla ni en tooltips. Las partes se unen con palabras («Veto 2 de Forge», «Ventaja de oro de Forge», «Mapa 1, 32:10, 14–9 bajas») o con jerarquía visual (tamaño, color, dos líneas): en el MVP de la serie, la etiqueta queda sola (desde #680 no hay frase debajo: el equipo ya lo nombra la cabecera del ganador); en los efectos activos, el tiempo con otro color; en Créditos, la licencia atenuada. Tampoco se sustituye por otro signo separador («\|», «/», «–», «•»). Lo vigila un test de guarda sobre los catálogos i18n, `apps/desktop/src` y `packages/ui-kit`

Fuente: [#586](https://github.com/nbfrodri/riftlegends/issues/586).

### Registro: Anchos de columna fijos (#578, #609)

2026-11-26. La `DataTable` tiene **anchos de columna fijos**: cada columna declara su ancho y las que no lo declaran (equipo, nombre) se reparten el resto. Así no cambian al hacer scroll, aunque la tabla esté virtualizada. Cabe en 1280×720 sin scroll horizontal; el texto que no cabe se corta con puntos suspensivos y se lee entero en el tooltip Caja. **En la Base de datos y el Mercado todas las columnas declaran ancho** (#609, petición del usuario del 27-11): el sobrante se reparte entre todas y la distancia entre columnas queda pareja; la Edad tiene ancho de sobra para quedar centrada entre sus vecinas. **Las columnas numéricas de todas las `DataTable` van centradas** bajo su cabecera centrada

Fuente: [#578](https://github.com/nbfrodri/riftlegends/issues/578), [#609](https://github.com/nbfrodri/riftlegends/issues/609).

### Registro: Logos en los selectores (#608)

2026-11-27. **Logos en los selectores**: cada opción de equipo, liga o competición lleva su logo (escudo propio o trofeo de reserva), en la lista y en el botón, con un icono opcional por opción en `Select` y `SearchSelect` del ui-kit; el icono es decorativo y no cambia el nombre accesible. En el calendario, la cabecera de los días dibuja sus propios bordes (`border-separate`) y no deja hueco al hacer scroll. La semilla del Torneo es un campo de texto numérico, sin botones +/−

Fuente: [#608](https://github.com/nbfrodri/riftlegends/issues/608).

### Registro: Marco «Brillo» en los retratos (#417)

2026-11-24. **Marco «Brillo» en los retratos** de campeón (tier list, lista completa y pool del draft) con un solo componente, `PortraitFrame`: borde de 2 px del color de línea y radio de 4 px; al pasar el ratón el borde pasa al color de acción con un brillo suave (150 ms, sin animación con movimiento reducido), que sustituye al aumento de brillo de la imagen. Sin esquinas ni sombra interior. El foco sigue siendo el contorno; en el pool, la seleccionada mantiene anillo y tinte del color de acción (#365) y las no disponibles no brillan

Fuente: [#417](https://github.com/nbfrodri/riftlegends/issues/417).

### Registro: Filtros del mercado en un panel lateral (#385)

2026-11-24. **Filtros del mercado en un panel lateral** a la izquierda de la tabla: arriba, atajos que se combinan y se quitan con otro clic (Jóvenes, hasta 21 años; Top nivel, 80 o más; En forma; Fin de contrato, este año; Baratos, el tercio de salarios más bajos), que solo ajustan las secciones; después posición con iconos, edad y nivel con deslizadores de dos tiradores, forma y contrato (este año, el próximo, cualquiera) con botones segmentados, equipo con buscador y salario con deslizador; «Limpiar filtros» al final. Los filtros activos son chips sobre la tabla. Un clic en el equipo o la posición de una fila filtra por ese valor. Cabe en 1280×720 sin saltos de línea. Se ordena por cualquier cabecera. Liga y región, nacionalidad, agentes libres, buyout, pool de campeones y vistas guardadas esperan a que el mercado lea jugadores reales

Fuente: [#385](https://github.com/nbfrodri/riftlegends/issues/385).

### Registro: Sin texto explicativo de relleno (#680)

2026-11-28. **Sin texto explicativo de relleno** (#680, lista elegida por el usuario): fuera las notas que explican lo evidente o repiten lo que ya se ve. Por ejemplo, «Atributos sobre 100», la nota al pie de la nota del mapa y el «/ 100» del MVP, las notas de formato y tiempo por turno, el aviso del sorteo, la base de cada lado, «Gana quien llegue a N mapas», la ayuda de primera visita del pool, el estado «El quinteto está listo», el título repetido, la intro y las pistas de cada palanca del plan, la frase del MVP, «Promedio de todos los mapas», la intro y dos notas del Torneo, y las descripciones de Sonido, Cursor, Créditos y librerías. Se quedan las que explican algo que no se ve: reglas de fearless, personalidad del coach, picks de cada orden, tecla I, estado vacío de la ficha, plazas del preset, semilla y contenido

Fuente: [#680](https://github.com/nbfrodri/riftlegends/issues/680).
