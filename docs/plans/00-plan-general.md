# Plan general de Rift Legends

## Contexto

La decisión de stack está en el [ADR 0001](../decisions/0001-stack-tecnologico.md): **Electron + núcleo TypeScript + React**, con Godot + C# como plan B si el draft broadcast resulta demasiado caro de producir. El estilo visual es **Caja**, con barra lateral e icono Pulso ([ADR 0002](../decisions/0002-estilo-visual.md)). Este plan es el **mapa maestro**: fija la estructura, la arquitectura, las fases, sus criterios de salida y el índice de los **planes específicos** que se escribirán después, uno por sistema o función. No detalla la implementación de cada sistema; eso corresponde a cada plan específico.

Decisiones del desarrollador que lo condicionan: LoL real con el riesgo asumido; el nombre se mantiene; repo público (desde el 22-11-2026) con documentación en español y código en inglés; releases en el propio repo (decisión del 29-11, [plan 32](32-ajustes.md#5-decisiones-del-usuario-29-11-2026)); UI con i18n ES+EN desde el inicio; PC gaming medio; pruebas en Arch Wayland y Windows; primer hito = draft rápido completo; primero las ligas top y después las menores; jugadores reales al inicio y regens después; despido opcional al crear la carrera; sin draft local para dos jugadores por ahora; timeline de partida primero y minimapa después; DraftSim solo como fuente de ideas.

## Principios transversales

- **Núcleo puro y determinista.** `packages/core` no importa DOM, Electron, Node `fs` ni el reloj. Se rige por `(estado, comando, rng) → hechos`, usa un PRNG con nombre, semillas derivadas por hash `H(seed, ámbito, ids)` y enteros o punto fijo en las rutas que deciden resultados. Biome rechaza el azar del sistema, los relojes y los temporizadores en el código del núcleo, tanto por sus nombres globales (como `crypto` y `performance`) como por las importaciones de Node que los exponen.
- **Hechos como fuente de verdad.** Una tabla append-only `facts` guarda los hechos y las proyecciones (estadísticas, historial, Hall of Fame) se derivan de ella. El estado actual se persiste en la misma transacción. Sin event sourcing integral.
- **Contenido como datos.** Esquemas Zod en `packages/contracts`; todo el contenido se valida al cargar y cada carrera registra el `content_version` con que se jugó.
- **Una sola autoridad.** El `utilityProcess` del núcleo es el único que escribe en SQLite. El renderer envía comandos y recibe hechos y vistas por IPC tipado.
- **Explicabilidad (pilar 2).** Cada decisión de la IA y cada resultado simulado devuelve un desglose de factores que la UI puede mostrar.
- **Teclado primero en las pantallas densas**, con estados de foco visibles y escalado al 150 %.
- **Módulos pequeños** (lección de DraftSim): un fichero por concepto y nada por encima de ~300 líneas sin motivo.
- **TDD obligatorio (red → green → refactor).** No se escribe código de producción sin un test que falle antes por la razón esperada. Por capa:
  - *Núcleo, contratos, contenido y persistencia:* tests unitarios y de propiedades (fast-check) primero; golden tests de log de hechos por semilla; tests de integración con SQLite real (fichero temporal), sin mocks de la base de datos.
  - *UI:* tests de comportamiento de componentes (Vitest + Testing Library, por rol y texto, nunca por detalles de implementación) antes de implementar; E2E con Playwright `_electron` para cada flujo de hito escrito antes de cerrarlo. Lo visual puro (ritmo de animación, estilo) se valida manualmente o con capturas, no con TDD.
  - *Spikes (Fase 1):* exentos, porque son código desechable; lo que sobreviva se reescribe con TDD.
  - *Bugs:* primero un test de regresión que lo reproduzca y después el arreglo.
- **Cada plan específico empieza por su lista de tests** (comportamientos y casos límite) antes del diseño de implementación, y cada ticket define el test que lo cierra.
- **Cada plan de un sistema que ve el jugador lleva «Cómo se le explica al jugador»**, tras el objetivo: 3–5 frases de lo que ve y decide (no de la implementación) y qué ve en pantalla. La [guía del jugador](../guia/README.md) se escribe a partir de esas secciones y se actualiza en el mismo PR; será la base del tutorial (Fase 10b) y de la ayuda en el juego.
- **Calidad de los tests:** Stryker al cerrar cada fase sobre el núcleo, la persistencia y el host del núcleo, con los umbrales y mediciones del [plan 05](05-rng-determinismo.md#mutación).
- **Definición de hecho:** test rojo visto, verde, refactor, `pnpm verify` en verde y commit Conventional (preferiblemente `test:` + `feat:` o un único `feat:` con sus tests).

## Estructura del repositorio (monorepo pnpm)

```
apps/desktop/            Electron: main/, core-host/ (utilityProcess), preload/, renderer/ (React)
packages/core/           dominio puro: draft/, match/, competition/, roster/, market/, meta/,
                         career/, scouting/, training/, morale/, narrative/, history/, rng/, facts/
packages/contracts/      comandos, hechos y DTOs de vista compartidos (tipos + esquemas Zod de IPC)
packages/persistence/    SQLite: migraciones, repositorio de hechos, proyecciones, versionado de carreras
packages/i18n/           catálogos ES/EN (ICU, p. ej. i18next o FormatJS)
packages/ui-kit/         tokens del estilo visual elegido, componentes base, tablas
tools/data-pipeline/     snapshot de Leaguepedia → JSON con procedencia; sync de Data Dragon
docs/                    decisions/ (ADR), plans/, glossary.md, handoffs/
```

Tooling: pnpm workspaces, TypeScript estricto, Vite (renderer) más electron-vite o equivalente, Vitest, fast-check, Playwright (el `_electron` para E2E), Biome u oxlint junto con `tsc --noEmit`, lefthook, mise para fijar las versiones de Node y pnpm, `just` o scripts de pnpm con un solo `verify` (lint + typecheck + tests). AGENTS.md y CLAUDE.md llevarán los comandos y las reglas del núcleo.

## Arquitectura de flujo

Renderer (React) → `window.api.send(Command)` → main → utilityProcess (core + persistence) → valida el comando, ejecuta el núcleo, persiste estado y hechos en una sola transacción → emite `Fact[]` y las vistas actualizadas → renderer. El draft y el timeline de partida se presentan como reproducción de hechos, lo que permite saltar animaciones sin alterar el estado. La capa PixiJS se suscribe a los mismos hechos que el DOM.

## Fases

Cada fase termina con un hito verificable y un commit o PR fusionado en `main`. Las fases 0 y 1 son bloqueantes; desde la 4, algunas pueden avanzar en paralelo según dependencias.

### Fase 0 — Cimientos ✅ (terminada el 20-11-2026: planes 01 y 02, issues #12–#18 y #38–#45)
- Monorepo, tooling, `verify`, CI en GitHub Actions (Linux en cada push; matriz con Windows solo en `main` y en tags), AGENTS.md, glosario de dominio (draft, pick, ban, fearless, split, serie…), plantilla de ADR, LICENSE MIT/Apache y aviso de Riot.
- GitHub, hecho: Dependabot semanal con auto-merge de patch y minor, ruleset `protect-main` (PR obligatorio, solo squash, historial lineal, sin force-push y los checks de CI obligatorios), borrado de ramas al fusionar, labels, milestones por fase y plantillas. Los checks y el flujo vigentes están en [AGENTS.md](../../AGENTS.md) y en el [registro](../decisions/README.md#repositorio-y-proceso).
- Estilo visual elegido: **Caja** ([ADR 0002](../decisions/0002-estilo-visual.md)), con barra lateral izquierda de navegación → tokens en `packages/ui-kit`.
- **Salida:** `pnpm verify` en verde en CI; app Electron vacía que arranca en Windows y en Arch Wayland; ADR 0002 aceptado.

### Fase 1 — Spikes de validación (go/no-go del stack) ✅ (terminada el 20-11-2026: plan 03, issues #73–#78; **go**, [ADR 0003](../decisions/0003-go-no-go-fase1.md))
- **S1+S2:** secuencia *ban → cuenta atrás → lock-in* con el estilo elegido (DOM + Motion + PixiJS) y una tabla de 500 jugadores navegable con teclado; pedir al agente un retoque de ritmo.
- **S3:** mini-núcleo (draft legal + serie simulada) con guardado interrumpido y reapertura; golden test idéntico en Windows y Linux en CI.
- **S7+S8 reducido:** NSIS y AppImage en máquinas limpias; draft ficticio sin red; descarga de Data Dragon interrumpida y reanudada.
- **Salida:** se cumplen los criterios de descarte del ADR 0001, o se activa el plan B (A · Godot) con un ADR nuevo. El código de los spikes se tira o se rehace limpio.

### Fase 2 — Hito 1: Draft rápido completo (vertical slice) ✅ (terminada el 25-11-2026: planes 04 a 10)
- Reglas de draft (fases de pick y ban, lados, fearless, series Bo1/Bo3/Bo5, elección de lado del perdedor).
- IA de draft explicable (utility AI con desglose por factor; personalidades como vectores de pesos; dificultad como ruido derivado del RNG).
- Simulación de partida v1 (timeline por fases: líneas, objetivos, peleas, cierre; pivote estratégico) y pantalla de resultado con estadísticas básicas.
- Pantalla de draft broadcast completa, timeline animado e i18n ES/EN.
- Contenido: dataset ficticio y modo LoL real con la caché de Data Dragon.
- **Salida:** jugar una serie Bo5 fearless contra la IA de principio a fin; golden tests de draft y partida; E2E Playwright del flujo.

### Fase 3 — Pipeline de contenido real ✅ (terminada el 28-11-2026: plan 11)
- `tools/data-pipeline`: snapshot de Leaguepedia (equipos, plantillas y ligas top de 2026) en JSON versionado, con atribución CC BY-SA; sync de Data Dragon por parche; atributos de jugadores derivados de estadísticas (Oracle's Elixir o gol.gg cuando estén disponibles).
- Gestión de la caché de assets (integridad, reanudación, versión).
- **Salida:** `content_version` reproducible y un comando que regenera el snapshot.

### Fase 3.5 — Simulación por composiciones
- **Estado (22-12-2026):** en curso, con sus issues en el [hito](https://github.com/nbfrodri/riftlegends/milestone/13).
  Desde el 15-12 entraron E13–E18 ([#1596](https://github.com/nbfrodri/riftlegends/pull/1596), [#1605](https://github.com/nbfrodri/riftlegends/pull/1605), [#1680](https://github.com/nbfrodri/riftlegends/pull/1680), [#1793](https://github.com/nbfrodri/riftlegends/pull/1793), [#1810](https://github.com/nbfrodri/riftlegends/pull/1810) y [#1825](https://github.com/nbfrodri/riftlegends/pull/1825)). Los asedios respetan el orden de caída de las estructuras, las torres interiores caen al ritmo pro y las peleas crecen con la partida.
  E19 ([#1848](https://github.com/nbfrodri/riftlegends/issues/1848), calles de la base e inhibidores, `SIM_VERSION` 67) devuelve K19 de torres de base a su banda. Deja seis bandas fuera hasta [#1869](https://github.com/nbfrodri/riftlegends/issues/1869) y el [tope de fallos esperados](../audits/2026-12-09-fallos-esperados.md) en 19.
  E20 ([#1251](https://github.com/nbfrodri/riftlegends/issues/1251) y [#355](https://github.com/nbfrodri/riftlegends/issues/355), `SIM_VERSION` 68) separa las composiciones del pro y hace que cada una elija sus jugadas. K10 y el P10 del top de K6 quedan como fallo esperado ([#1898](https://github.com/nbfrodri/riftlegends/issues/1898), [#1869](https://github.com/nbfrodri/riftlegends/issues/1869)) y el tope sigue en 19.
  E21 ([#354](https://github.com/nbfrodri/riftlegends/issues/354), `SIM_VERSION` 69) hace viables las composiciones tempranas, medias y tardías y desgasta a la temprana que no convierte, con K15 en verde. Cuatro bandas salen por poco hasta #1869 y el tope sube a 22.
  E22 ([#1347](https://github.com/nbfrodri/riftlegends/issues/1347) y [#910](https://github.com/nbfrodri/riftlegends/issues/910), `SIM_VERSION` 70) corrige la probabilidad pro del dragón, pasa las de las jugadas a `rules` y da tipo a cada dragón y al alma, sin efecto todavía.
  La IA de draft ya lee los cruces de composiciones ([#352](https://github.com/nbfrodri/riftlegends/issues/352), `SIM_VERSION` 79). Los dragones están hechos ([#911](https://github.com/nbfrodri/riftlegends/issues/911), [#912](https://github.com/nbfrodri/riftlegends/issues/912) y [#913](https://github.com/nbfrodri/riftlegends/issues/913)).
  Para cerrar la fase, todas las bandas deben pasar y el tope debe bajar a cero. Después vienen Stryker y la auditoría ([#1381](https://github.com/nbfrodri/riftlegends/issues/1381)).
- Decisión del usuario del 23-11-2026; diseño en el [plan 08](08-simulacion-de-partida.md) (#326, #320).
- Estadísticas por rol con oro por jugador; nota común por rol; identidades de composición y sus cruces; la composición decide las jugadas (cazada, asedio, dive, presión lateral, invasión y roam, del [plan 45](45-variedad-de-eventos.md)).
- Ventaja de oro relativa con saturación por full build; early, mid y late viables.
- Hechos: nivel y objetos (#338), ultis (#339), head2head (#337), cruces y su escala (#351, #1228), perfil de daño (#350), víctimas por rol (#410, #1227) y lado del mapa (#363).
- **Salida (aprobada por el usuario el 11-12):**
  1. **La composición decide la partida:** identidades que se distinguen en el pro (#1251), planes por identidad que cambian la mezcla de jugadas (#355, K10) y curvas de poder (#354, K15), sobre los tipos de evento del plan 45 (E1–E6).
  2. **Calibrada contra el pro:** bandas del plan 08 en verde, sin `test.todo` de K15, y el tope del trinquete de fallos esperados ([inventario](../audits/2026-12-09-fallos-esperados.md)) en **0**.
  3. Goldens con `SIM_VERSION` subida, Stryker y auditoría rotativa (#1381).

<a id="orden-de-trabajo-aprobado-el-11-12-2026"></a>

#### Orden de trabajo

**Cadena en serie acordada el 21-12-2026.** Si un paso conjunto saca nuevas bandas de rango, se separan sus cambios. #1432 puede entrar cuando esté listo: no sube `SIM_VERSION` ([cuándo sube](05-rng-determinismo.md#cuándo-sube-sim_version)). Hecho hasta el paso 3 (E22). El 22-12 el usuario añadió #1905 al paso 5 colocó #1751 y #1750 entre dos pasos y puso #1927 justo después de E25, antes de #1926.

| Paso | Issues | Trabajo |
| --- | --- | --- |
| E19 | #1848 | Abrir varias calles antes del primer inhibidor (K19). Hecho. |
| 1 | #1251 + #355 | Distinguir las composiciones por visión y daño en área y elegir jugadas según su identidad (K10). Es E20. Hecho. |
| 2 | #354 | Aplicar las curvas de poder y el desgaste temprano (K15). Es E21. Hecho. |
| 3 | #1347 + #910 | Resolver la disputa del dragón por segundos, pasar las constantes a `rules` y fijar el orden de los dragones y el tipo de alma. Es E22. |
| 4 | #911 + #912 | Aplicar los efectos de cada dragón, el alma y la venganza del dragón. Es E23. |
| 5 | #893 + #1254 | Ajustar el oro de objetivos al parche 26.1 y calibrar cuándo cae el primer barón y cuántos caen por partida (K35). |
| 5, añadido el 22-12 | #1905 | Empezar cada fase de la partida en su minuto y no uno antes. Va en el mismo paso que #893 y #1254. |
| 6 | #540 + #1672 | Calibrar primera sangre, shutdowns, aces, rachas y remontadas (K23–K27 y K4). Es E25. Lo que queda de K25 a K27, y las remontadas, medidas como en el pro (K4), van en #1926. |
| 6, añadido el 22-12 | #1927 | Hacer independientes los sorteos con semillas vecinas y reajustar el peso de quien ya lleva bajas. Es E26. Va antes que #1926 porque cambia las rachas con las que se calibra. |
| 6, después de #1927 | #1926 | Dar al oro su peso en cada disputa y calibrar lo que falta de shutdowns, aces, rachas y remontadas (K25–K27 y K4). Es E27. |
| 6, después de #1926 | #1983 | Que la persecución mate a más de uno, como en el pro (K26). Es E28 y baja el tope de fallos esperados a 7. |
| 7 | #1869 + #1577 + #1898 + #1916 | Quién muere según su campeón, el CS, el lado de los fosos y dónde se pelea, como en el pro (K73, K42, K43 y K10). Es E29 y baja el tope de fallos esperados a 2. |
| 7, después de E29 | #1951 + #1982 + #1896 + lo que queda de #1869 | El barón, la base y el nexo al ritmo de los pros: primeros inhibidores con barón (K19), barones por partida (K35) y asedios al nexo con defensores vivos. Es E30 y deja el tope de fallos esperados en 0. |
| 7, hecho antes de E25 | #1811 + #1255 | El grupo de control se juzga por tipo de campeón (K6 y K8; decisión del 22-12). Solo tests, sin `SIM_VERSION`. |
| 7, después de #1991 | #2005 + #1924 + lo que queda de #1869 | El primer barón cuando lo toman los pros, robos tras una pelea, torres exteriores desde el 15:00, ritmo de las peleas (K35 y K25) y curvas de poder reajustadas (K15). `SIM_VERSION` 81. |
| 7, después de #2005 | #2027 + lo que queda de #1848 | Torres interiores con el barón al ritmo de los pros, peleas tras un inhibidor y fila de torres de base (K19) en el informe. `SIM_VERSION` 82. Las interiores sin barón van en #2073. |
| 7, después de #2027 | #2069 | El oro en los barones y quién se lleva el segundo, como en el pro. `SIM_VERSION` 84. |
| 7, después de #2143 | #2028 | Placas al ritmo de los pros del 2:00 al 15:00 y torres exteriores que caen con la quinta. `SIM_VERSION` 86. |
| 7, después de #2028 | #2073 | Interiores sin barón, cerrar la partida tras una pelea, primer barón por oro y jungla (una decisión por pelea o baja suelta), y los dos defectos de #2069 (barón y anciano). `SIM_VERSION` 87. |
| 8 | #352 | Usar los cruces de composiciones en las elecciones y bloqueos de la IA (C9). Hecho. |
| Entre dos pasos | #1751 | Quitar trabajo por minuto que nadie lee en las partidas de la IA. Mismo resultado, sin `SIM_VERSION`. Hecho. |
| Entre dos pasos | #1750 | No guardar los hechos del draft que nadie lee en las series entre equipos de la IA. Cambia los hechos, así que sube `SIM_VERSION`. |
| Cierre | #1381 | Ejecutar Stryker y la auditoría rotativa. |

Los PR `sim:` se preparan en ramas apiladas y se fusionan en serie. Cuando el paso anterior entra en `main`, el siguiente incorpora `main`, sube `SIM_VERSION` en uno, regenera los goldens, recalibra y abre su PR.

**En paralelo** (sin subir `SIM_VERSION`)

| Issue | Trabajo | Cuándo |
| --- | --- | --- |
| #913 + #1831 | Mostrar el tipo de dragón y las marcas de support melee y poca movilidad en la interfaz, en un PR. | Hecho. |

### Fase 4 — Competición ✅ (terminada el 09-12-2026: planes 12, 31 y 33)
- Formatos: liga, grupos, Swiss propio (restricciones de región, sin revanchas) y eliminatorias simple y doble; calendario y ligas top; First Stand, MSI y Worlds.
- **Formatos como datos, configurables al crear la carrera** (decisión del 22-11-2026): por defecto, el formato real de la temporada de cada competición (p. ej. tres splits con round robin y playoffs de doble eliminación; Swiss en Worlds). Al crear la carrera, el usuario puede cambiar por competición: número de splits, vueltas del round robin, Bo1/Bo3/Bo5 por fase, grupos o Swiss, eliminación simple o doble y plazas internacionales por región. Queda fijo durante la carrera salvo para temporadas futuras. Los mismos bloques sirven al modo Torneo.
- Modo **Torneo** (IDEA §6) como primer consumidor ([plan 31](../archive/plans/31-competicion-y-torneo.md)).
- **Sección «Competición» (petición del usuario, 22-11-2026; [plan 31](../archive/plans/31-competicion-y-torneo.md)):**
  - temporada actual de todas las ligas, no solo la propia;
  - clasificación de cada split;
  - calendario y resultados;
  - cuadros visuales de los playoffs (simple o doble eliminación) y de los internacionales (grupos, Swiss y eliminatorias);
  - página de cada equipo: plantilla, racha y forma, partidos y estadísticas.
- **Todas las partidas con el mismo motor** (decisión del 22-11-2026): las de otras regiones y equipos se juegan con el draft de la IA y la simulación por minuto, pero sin animación. Así sus picks, resultados y estadísticas son reales y alimentan el meta y el historial. La partida solo se ve animada si el usuario la abre. El presupuesto de tiempo de esta fase lo comprueba. Si no se cumple, se optimiza el motor antes que inventar un modo «rápido» que falsee los datos.
- **Salida:** simular un año competitivo completo IA contra IA de forma determinista y en un tiempo acotado (presupuesto a fijar en su plan).

### Fase 5 — Carrera v1
- **Estado (16-12-2026): ✅ cerrada.** Hecho: menú principal, «Continuar», directiva, copias, exportar e importar, los tests y medidas de persistencia, los arreglos de la [auditoría del 08-12](../audits/2026-12-08-auditoria.md) y el turno 1 de la auditoría ([informe](../audits/2026-12-14-auditoria-turno-1.md)). Mutación completa del núcleo (#1252): 88,27 % ([plan 05](05-rng-determinismo.md#mutación), [run](https://github.com/nbfrodri/riftlegends/actions/runs/49602394125)). Cierre #1454 ([milestone](https://github.com/nbfrodri/riftlegends/milestone/6)).
- Elección de equipo, avance de calendario, bucle diario (IDEA §4), objetivos de la directiva y [despido opcional](14-carrera.md#6-ampliación-despido-y-cambios-de-club-1059), guardado y carga con migraciones y versionado de carreras.
- **Menú principal y carrera separados (decisión del 26-11-2026):** fuera de cualquier carrera, un menú principal con Carrera (nueva o cargar), Draft rápido, Torneo y Sandbox. Dentro de una carrera, la barra lateral solo muestra lo de la carrera (Inicio, Calendario, Plantilla, Mercado, Competición, Entrenamiento…); el usuario juega lo que le toca y practica con scrims (plan 20). Hasta esta fase la barra lateral mezcla ambos.
- **Gestor de carreras:** carreras ilimitadas (un SQLite por carrera, cada una con su propio equipo), pantalla de cargar y crear carrera, autoguardado, modo ironman opcional, backups rotativos con restauración, y exportar e importar el fichero de una carrera.
- Proyecciones: clasificación, estadísticas, palmarés y head-to-head.
- Pantallas densas: plantilla, calendario, clasificación y perfil de jugador o equipo.
- **Ficha de jugador en todas partes (petición del usuario, 22-11-2026):** cualquier sitio donde salga un jugador lleva a su ficha. Esto incluye el mercado, la plantilla, el draft, los roles, los resultados, las noticias y el historial.
  - **Ficha rápida:** al pasar el ratón o con clic derecho, con nivel, rol, nacionalidad, los 25 atributos y sus campeones principales con su maestría.
  - **Perfil completo:** con un clic, en su propia pantalla, con atributos, estadísticas, maestrías, contrato, trayectoria y palmarés.
  - **Una sola pieza:** es el mismo componente en todas las pantallas, con la misma pista visible de que se puede abrir (como la ficha de campeón, #318).
- **Salida:** jugar un split completo y playoffs; cerrar y reabrir la carrera con un resultado idéntico al de continuar sin cerrar.

### Fase 6 — Jugadores, mercado y temporadas
- **Estado (26-12-2026):** avanza en paralelo a la 3.5, con sus issues en el [hito](https://github.com/nbfrodri/riftlegends/milestone/7) y en este [orden](#orden-de-trabajo-de-la-fase-6). Los cambios de la partida esperan al cierre de la 3.5; los que solo afectan a la carrera, no.
  Ya se puede jugar una segunda temporada. El despido y el cambio de club ya tienen sus pantallas (#1104). También avanzaron el staff, la evolución por edad, las estadísticas, el valor de mercado y los datos de segundas divisiones.
  Ya se fusionaron los PR de mánagers de la IA ([#1823](https://github.com/nbfrodri/riftlegends/pull/1823)), atributos y academias de segundas divisiones ([#1819](https://github.com/nbfrodri/riftlegends/pull/1819)), clasificación mundial ([#1844](https://github.com/nbfrodri/riftlegends/pull/1844) y [#1846](https://github.com/nbfrodri/riftlegends/pull/1846)) y caché compartida de la interfaz ([#1827](https://github.com/nbfrodri/riftlegends/pull/1827)).
- Evolución por edad, pools de campeones, contratos, renovaciones, agentes libres, academias, **regens**, offseason y bucle de varias temporadas.
- **Segundas divisiones y leyendas (23-11-2026):** jugadores de LCK CL, LDL, ERL, NACL y Circuito Desafiante en el snapshot (plan 11), que sirven también de liga de academias; **leyendas** históricas como agentes libres al empezar la carrera, con atributos que mezclan su prime y su edad actual ([IDEA §8](../../IDEA.md#8-novedades-respecto-a-draftsim)); jugadores reales sin equipo como agentes libres desde el primer día (petición del 17-12). Plan en el [plan 53](53-segundas-divisiones-y-leyendas.md) (aprobado; troceado en #1796–#1806).
- **Staff** (plan 29): head coach, assistant coach, analistas, coaches por posición y psicólogo, con mercado y contratos. Cada rol mejora un solo sistema, salvo el head coach, que mejora tres (draft, adaptación entre games y plan de partida); su efecto se ve en el desglose. El usuario es el manager: draftea él (con sugerencias del assistant coach) o delega en el head coach.
- **Nacionalidad e idioma:** el dato y la bandera llegan con los datos reales (plan 11); el efecto en la química, con el plan 21, y las plazas de importados, con el plan 17.
- **Finanzas** (plan 30): ingresos, gastos, sueldos, traspasos y buyouts, reglas salariales por liga y presupuesto de la directiva.
- **Segunda temporada de la carrera:** antes de crearla, los ids de serie llevan el año ([plan 13](13-persistencia.md#persistencia-packagespersistence)).
- **Mundo vivo (petición del usuario, 24-12-2026):** [plazas de Worlds ganadas en el MSI](12-plazas-extra-de-worlds.md) (#2032–#2035) y [managers en peligro y residencia](52-managers-en-peligro-y-residencia.md) (#2045–#2048).
- **Noticias de la carrera** ([plan 22](22-noticias-y-rumores.md), #2043, #2044 y #2081): adelantadas desde la Fase 8 por el usuario el 25-12.
- **Salida:** 10 temporadas simuladas con distribuciones de edad, nivel, fichajes **y saldo de los clubes** dentro de bandas Monte Carlo acordadas (ningún club IA se arruina ni acumula dinero sin límite).
- **Mercado vivo (petición del usuario, 23-11-2026):** los clubes de la IA también fichan. Hacen ofertas por jugadores de otros equipos, incluidos los del usuario, pagan buyouts y negocian renovaciones según sus necesidades de plantilla, su presupuesto y su ambición.
  - **Ofertas al usuario:** las que le llegan las puede aceptar, rechazar o contraofertar. Pagar el buyout fuerza la salida del jugador.
  - **Movimientos entre clubes de la IA:** se ven en las noticias y en el mercado.
- **Propuesta del usuario para el plan 17 (21-11-2026):** ventanas de fichajes durante la temporada (entre fases) y en la offseason. En la lista del mercado, al pulsar un jugador su fila se despliega hacia abajo con la ficha (los 25 atributos), sus estadísticas y las acciones: hacer una oferta, seguirle o pedir un informe de scouting. Alternativa a valorar: un panel lateral fijo. Se decide al redactar el plan.

#### Orden de trabajo de la Fase 6

Revisado el 26-12-2026. Cada oleada empieza cuando se libera lo que necesita de la anterior; no hace falta que acabe entera.

| Oleada | Partida (`sim:`, en serie) | Carrera y datos | Pantallas |
| --- | --- | --- | --- |
| **0, ahora** | Cerrar la [3.5](#orden-de-trabajo) (#1381) | #2043, #2084–#2086, #2050, #1799; #1056, #1690 y #1708, #1230 y #1415 | #1886 primero; #2044 (tras #2043), #2034, #2047, #2108; #1782, #1336 y #1338 |
| **1, tras #1886, #2043 y #2084–#2086** | La 3.5, si sigue abierta | #1595 y #1741, y después #1432 y #1433; #1763, #1711, #1621; #2087–#2089; correo (#2121 y #2122); #1722 y #2109; #1911 y #1800; #2116 | #1887 y #1888, #1943, #1890, #1944; #1723 y #1724 |
| **2, tras #1381 y #1432** | #1289, #1704, #1374 y #1332, #1301, #1442 y #998, #1443 y, al final, #1235–#1240 | #1444 y #1710; #1689, #1691, #1692; #1801, #1803, #1804; #2091–#2093 en serie, #2095; #2139 y, después, #1625; #2117 (tras #1743) | #1743, #1434, #1712; correo (#2123) y #2090; #1276 y #2140 (tras #2139), #1626, #1783, #2080, #2081 |
| **3** | — | #1693 y #1694, y después #1942; #1705; #1233; #1765 y #1945; #1802, #1806; #2094 | #1706, #1234, #1805, #1695; #2118 y #2119 |
| **4, cierre** | — | Calibraciones de diez temporadas: #1623, #1624, #1678, #1696, #1766, #2021, #2048 y #2096; #1382 | #2124 (correo) |

- **Lo que marca el ritmo:** la cadena `sim:` y `packages/core/career/next-season.ts`, que tocan #1741, #1432, #1444, #1710 y #1693, de uno en uno.
- **Migraciones,** una cada vez: #1433, #1800, #1694, #1705 y #1233.
- **#1595 va antes que #1432:** sin él, una serie de otro año se volvería a jugar con los atributos de hoy.
- **Por decidir:** #1452 (compactar las temporadas cerradas), cuando se mida el fichero con #1750.
- **Van juntos en un PR:** #1432 + #1433, #1693 + #1694, #1690 + #1708, #1374 + #1332, #1887 + #1888, #1336 + #1338, #1723 + #1724, #1625 + #1626, #1230 + #1415, #1623 + #1624 + #1678, y lo que queda de #1622 (instrucciones del director) con #1621. **#1765 + #1945, obligatorio:** si los contratos del staff acaban antes de que la IA contrate, sus clubes se quedan sin nadie.

### Fase 7 — Profundidad de gestión
- **Estado (16-12-2026):** planes aprobados por el usuario el 16-12 y troceados: scouting ([plan 19](19-scouting.md); el SoloQ, #1056, va en la Fase 6), entrenamiento, maestría y scrims ([plan 20](20-entrenamiento-y-scrims.md), #1096, #1489), moral y química ([plan 21](21-moral-y-quimica.md), #1055), probabilidad de victoria ([plan 37](37-probabilidad-de-victoria.md)), táctica ([plan 47](47-tactica.md), #1048, #1307–#1309) y hechizos por enfrentamiento ([plan 48](48-hechizos-por-enfrentamiento.md), #1267); sus issues, en la sección de troceado de cada plan. Aprobados antes: meta ([plan 18](18-meta-y-parches.md), #993–#1002 (#998, en la Fase 6), #1455), backdoor ([plan 36](36-backdoor.md), #917–#919), trabajo en equipo ([plan 34](34-atributos-nuevos.md), #909) y buffs de objetivos ([plan 08](08-simulacion-de-partida.md), #362). Lo que cambia la partida espera al cierre de la 3.5 y va por la cadena `sim:`.
- Meta y parches entre splits (tiers dinámicos, notas de parche generadas).
- **Petición del usuario (22-11-2026), parches y maestría:**
  - **Parches:** cada cierto tiempo, un parche sube o baja el tier de algunos campeones y cambia sus counters y sinergias. Las notas del parche explican qué cambió.
  - **Cómo evoluciona el meta:**
    - **Meta que emerge:** el tier de cada campeón sale de las partidas simuladas de la propia carrera (presencia y % de victorias, por región y global). Cada región tiene su tendencia y los internacionales las mezclan.
    - **Parches:** como Riot, nerfean lo que domina (mucha presencia o % de victorias alto) y mejoran lo olvidado. La IA de draft reacciona al tier nuevo.
  - **Meta propio de cada carrera:** cada carrera parte de la tier list del contenido con el que empezó, y sus parches salen de su propia semilla. Dos carreras acaban con metas distintas; el draft rápido usa la tier list actual del contenido.
  - **Maestría:** cada jugador tiene una maestría de 0 a 100 con cada campeón. Sube jugando partidas oficiales y scrims, y entrenándolo (plan 20), con coste de oportunidad: pocos campeones por semana. Baja despacio si no se juega.
  - **Límites de la maestría:** el techo depende de su rol y su versatilidad. Un parche fuerte o un rework puede bajarla.
  - **Efecto y dónde se ve:** pesa en la partida y en la IA de draft (comfort picks), y se ve en el perfil del jugador, en el draft y en la ficha de campeón.
- **Propuesta del usuario (21-11-2026):** dirigir la partida como coach más allá del «Plan de partida» del plan 09: pausas tácticas en momentos clave (p. ej. minutos 15 y 25) para cambiar de plan (el «pivote estratégico»), ejecutadas mejor o peor según el shotcalling; y palancas nuevas (línea a la que se juega, invadir o defender la jungla, splitpush o agruparse), cada una con su efecto en la simulación y su calibración.
- Scouting e información imperfecta: de rivales y **búsqueda de talento** (lista abierta más enviar a alguien del staff a una región, lo único que descubre regens; [IDEA §8](../../IDEA.md#8-novedades-respecto-a-draftsim)).
- Entrenamiento con coste de oportunidad (elegir qué atributos de cada jugador mejorar) y **scrims** ([IDEA §8](../../IDEA.md#8-novedades-respecto-a-draftsim)). Para el plan 20: los games de un scrim no son oficiales; o registran su propia serie o el pliegue de las proyecciones los filtra, porque si no cuentan en la competición de la siguiente serie oficial ([plan 13](13-persistencia.md), #1333).
- Moral, química y vestuario.
- **Forma de los jugadores:** [plan 57](57-forma-de-los-jugadores.md) (#1453), aprobado el 26-12. Pasa aquí desde la Fase 6 (decisión del usuario, 26-12).
- **Composiciones contra el rival (#320):** pasa a la Fase 3.5 (simulación por composiciones).
- **Probabilidad de victoria (idea aprobada por el usuario, 03-12-2026, plan 37):** estimación Monte Carlo con semillas distintas de la real, para no adelantar el resultado. Antes de la serie, un rango que da el analista (más estrecho cuanto mejor es; sin analista, «favorito» o «igualado»), nunca una cifra exacta. Tras el draft, cuánto la movió el draft.
- **Rivalidades y ánimo de la afición (petición del usuario, 24-12-2026):** [plan 54](54-rivalidades-y-animo-de-la-aficion.md) (#2036–#2040).
- **Salida:** cada sistema influye en resultados de forma explicable (visible en el desglose) y probada con tests de propiedades.

### Fase 8 — Narrativa e historial
- **Rumores de fichajes** ([plan 22](22-noticias-y-rumores.md), aprobado el 24-12; #2041, #2042 y #2079). Los premios son del [plan 27](27-historial.md) y las rivalidades, del [plan 54](54-rivalidades-y-animo-de-la-aficion.md).
- **Historial completo:** palmarés por año y competición, historial de partidos de cualquier equipo, head-to-head, Hall of Fame y récords, Title Playground, y perfiles de jugadores y equipos con sus movimientos.
- **Salida:** las historias se generan solo a partir de hechos; golden tests de narrativa por semilla.

### Fase 9 — Presentación avanzada
- Minimapa animado 2D (PixiJS) que reproduce los hechos de partida, celebraciones, pulido broadcast del draft y sonido.
- **Propuesta del usuario para el plan 23 (21-11-2026):** inventario de objetos **visual** en el timeline, el minimapa y el resultado. Cada jugador acumula oro durante la partida y compra componentes, objetos y botas según su campeón; la build sale de un flujo de RNG propio y **no cambia la simulación**. Requisitos: oro por jugador durante la partida (en eventos o snapshots), objetos de Data Dragon en el modo real y objetos inventados en el ficticio. Los objetos como mecánica quedan descartados; solo se valorarían «picos de objeto» abstractos si la calibración o los playtests lo piden.
- **Petición del usuario (22-11-2026):** el minimapa refleja el estado del mapa por equipo (torres, inhibidores, nexo y objetivos), el mismo que muestra el panel por equipo de «Partida en curso» (#310).
- **Probabilidad de victoria en directo (plan 37):** gráfica durante la partida, como en las retransmisiones, y entera en el resultado con los momentos clave. Medir antes el coste de estimar cada minuto en el PC medio.
- **Salida:** presupuestos de fluidez (60 fps en el PC gaming medio) en Windows y Arch Wayland.

### Fase 10 — Expansión de alcance
- Ligas menores y ascensos, modo **Sandbox/Realidades** (edición de meta y plantillas, simulación IA contra IA). Desde la Fase 5, la entrada «Sandbox» del menú principal abre la temporada de exhibición IA contra IA ([plan 14](14-carrera.md#5-decisiones-del-usuario-01-12-2026)).
- **Ascensos y descensos (23-11-2026):** opción por liga al crear la carrera. Por defecto, franquicias como en la realidad (subir comprando plaza o por invitación por méritos). Con ascensos: al final de la temporada, uno baja y uno sube directo, más una serie de promoción entre el penúltimo de primera y el subcampeón de segunda ([IDEA §8](../../IDEA.md#8-novedades-respecto-a-draftsim)).
- **Editor de formatos al crear la carrera** (#1518; decisión del 22-11, movido aquí por el usuario el 26-12): se elige junto a los ascensos (#1517). Hasta entonces, los formatos reales. Necesita su plan.
- **Salida:** subir desde una liga menor hasta una liga top en una carrera.

### Fase 10b — Tutorial guiado (al final)
- **Petición del usuario (22-11-2026):** tutorial guiado del juego, al final del desarrollo, cuando las pantallas estén estables. Recorre el draft rápido, la ficha de campeón, la partida y la carrera, y se puede repetir desde Ajustes. Parte de la [guía del jugador](../guia/README.md) y de la sección «Cómo se le explica al jugador» de cada plan (#1003).
- **Librería candidata:** [Driver.js](https://driverjs.com/) (MIT, sin dependencias, sin framework, funciona sin red). React Joyride (MIT) es la alternativa; Shepherd.js (AGPL o comercial) e Intro.js (GPL o comercial) quedan descartadas por licencia. Se confirma con Context7 y se añade a `docs/libraries.md` en su plan.

### Fase 11 — Distribución
- electron-builder (NSIS, AppImage, tar.gz) y un workflow que publica las releases en este mismo repo, con notas en inglés, guía de SmartScreen y aviso de Riot.
- **Actualizador dentro de la app** (`electron-updater` sobre las releases de este repo): botón «Buscar actualizaciones» en Ajustes, comprobación opcional al arrancar, descarga diferencial en segundo plano, «Reiniciar para actualizar», canal estable o beta, y migración de las carreras guardadas al arrancar la versión nueva.
- **Salida:** release etiquetada instalable desde cero en Windows y Linux, con migración de una carrera de la versión anterior.

## Índice de planes específicos (`docs/plans/NN-*.md`)

Cada plan se crea al empezar su fase con `to-spec` o `dev-workflow`, y se trocea en tickets con `to-tickets`. La referencia de funcionalidades heredadas de DraftSim está en el [inventario de DraftSim](../research/draftsim-inventario.md).

| Nº | Plan | Fase |
|---|---|---|
| 01 | Cimientos del monorepo, tooling y CI | 0 |
| 02 | Estilo visual y `ui-kit` (ADR 0002) | 0 |
| 03 | Spikes S1+S2, S3 y S7+S8 | 1 |
| 04 | [Contratos de IPC, comandos y hechos](../archive/plans/04-contratos-ipc.md) (hecho) | 2 |
| 05 | [RNG, determinismo y golden tests](05-rng-determinismo.md) (hecho) | 2 |
| 06 | [Reglas de draft y series (fearless)](../archive/plans/06-reglas-de-draft.md) (hecho) | 2 |
| 07 | [IA de draft explicable y personalidades](../archive/plans/07-ia-de-draft.md) (hecho) | 2 |
| 08 | [Simulación de partida v1 y timeline](08-simulacion-de-partida.md) (hecho) · [Ampliación de estadísticas y composiciones](08-simulacion-de-partida.md#ampliación-23-11-estadísticas-por-rol-y-composiciones-326-320) (aprobada, en curso) · [Tiempos de muerte y disponibilidad por jugador](08-simulacion-de-partida.md#ampliación-25-11-tiempos-de-muerte-y-disponibilidad-por-jugador-523) (aprobada, en curso) y [Definitivas y hechizos como recursos](08-simulacion-de-partida.md#ampliación-27-11-definitivas-y-hechizos-como-recursos-con-recarga-339-374) (aprobada; definitivas y hechizos, hechos) y [Atributos por jugador](08-simulacion-de-partida.md#ampliación-29-11-atributos-por-jugador-762) (aprobada) · [Campeones fuera de sus posiciones](08-simulacion-de-partida.md#ampliación-16-12-campeones-fuera-de-sus-posiciones-1289) (aprobada, #1289, Fase 6) | 2–3 y 6 |
| 09 | [Draft rápido en la app: draft broadcast, partida y resultados](../archive/plans/09-draft-rapido-en-la-app.md) (hecho) | 2 |
| 10 | [Contenido: dataset ficticio, iconos y caché de Data Dragon](../archive/plans/10-contenido.md) (hecho) | 2–3 |
| 11 | [Datos reales: Leaguepedia, campeones reales y atributos de jugadores](11-datos-reales.md) (hecho) | 3 |
| 12 | [Formatos de competición y Swiss propio](12-formatos-de-competicion.md) (hecho); [plazas extra de Worlds ganadas en el MSI](12-plazas-extra-de-worlds.md) (aprobado, #2009; troceado en #2032–#2035) | 4 y 6 |
| 13 | [Persistencia, hechos, proyecciones y migraciones](13-persistencia.md) (hecho) | 5 |
| 14 | [Carrera: calendario, bucle diario y directiva](14-carrera.md) (aprobado) | 5 |
| 15 | [Plantilla](15-plantilla.md) (aprobado; hecho #1889, sigue #1890) | 6 |
| 16 | Jugadores, evolución y regens: [curvas de edad por grupo de atributos](16-curvas-de-edad.md) (aprobado, #1057; hechos #1430, #1431 y #1435, siguen #1432–#1434); [regens y retiradas de jugadores y staff](16-regens-y-retiradas.md) (aprobado; hechos #1686, #1687 y #1688, siguen #1689–#1696) | 6 |
| 17 | Mercado, contratos y offseason: [decisiones de los jugadores](17-decisiones-de-jugadores.md) (aprobado, #1062; troceado en #1614–#1620 y #1624); [pantalla del Mercado y sus acciones](17-mercado.md) (aprobado; troceado en #1880–#1888) | 6 |
| 18 | [Meta, estilos regionales y la lectura de cada equipo](18-meta-y-parches.md) (aprobado, en curso) | 7 |
| 19 | [Scouting, información imperfecta y SoloQ](19-scouting.md) (aprobado; troceado en #1056 y #1636–#1641; hecho #1636) | 6 y 7 |
| 20 | [Entrenamiento, maestría y scrims](20-entrenamiento-y-scrims.md) (aprobado; troceado en #1642–#1648, #1096 y #1489) | 7 |
| 21 | [Moral, química e idioma](21-moral-y-quimica.md) (aprobado, #1055; troceado en #1649–#1655); [química con el staff y el manager](21-quimica-con-staff-y-manager.md) (aprobado; troceado en #1770–#1780) | 7 |
| 22 | [Noticias y rumores de fichajes](22-noticias-y-rumores.md) (aprobado, #2011; troceado en #2041–#2044, #2079 y #2081) | 6 y 8 |
| 23 | Minimapa y presentación avanzada | 9 |
| 24 | Ligas menores y Sandbox | 10 |
| 25 | Empaquetado y publicación de releases | 11 |
| 26 | i18n ES/EN y accesibilidad (transversal) | 0–11 |
| 27 | [Historial, premios y perfiles de carrera](27-historial.md) (aprobado; troceado en #1714–#1728): historial por temporada, premios y carrera del jugador en la Fase 6; Hall of Fame, récords y partidos en la 8 | 6 y 8 |
| 28 | [Gestor de carreras: múltiples partidas, autoguardado, ironman, backups y export/import](28-gestor-de-carreras.md) (hecho) | 5 |
| 29 | [Staff](29-staff.md): ficha, puestos y edad (aprobado, #1060; troceado en #1436–#1444); [sugerencias en el draft](29-staff-sugerencias-en-el-draft.md) (aprobado, #1089; troceado en #1625 y #1626, tras #1276); [contratar, despedir y pagar al staff](29-staff-contratacion.md) (aprobado, #1936; troceado en #1938–#1945); roles y draft delegado, en ampliaciones | 6 |
| 30 | [Finanzas](30-finanzas.md): presupuesto de la directiva, contratos y director deportivo (aprobado, #1061; troceado en #1608–#1613 y #1621–#1623); [afición, prestigio y popularidad](30-aficion-y-prestigio.md) (aprobado, #2008; troceado en #2013–#2021) | 6 |
| 31 | [Sección «Competición» y modo Torneo](../archive/plans/31-competicion-y-torneo.md) (hecho) | 4 |
| 32 | [Ajustes con pestañas](32-ajustes.md) (hecho salvo las actualizaciones, #703) | 4 y 11 |
| 33 | [Sorteo en vivo](33-sorteo-en-vivo.md) (hecho) | 4 |
| 34 | [Cinco atributos nuevos de jugador](34-atributos-nuevos.md) (aprobado, en curso) | 3.5, 5 y 7 |
| 35 | [Objetivos que siguen el parche actual](35-objetivos-del-parche.md) (aprobado, en curso) | 3.5 |
| 36 | [Backdoor: una jugada rara para acabar la partida](36-backdoor.md) (aprobado; a la Fase 7 por el triaje del 11-12) | 7 |
| 37 | [Probabilidad de victoria (Monte Carlo): rango del analista y efecto del draft](37-probabilidad-de-victoria.md) (aprobado; troceado en #1656–#1658); gráfica en directo, en la Fase 9 | 7 y 9 |
| 38 | [Estructuras, economía y cierre del parche 26.01](38-estructuras-economia-y-cierre.md) (hecho, #1113–#1115) | 3.5 |
| 39 | [Cierre y peleas tardías](39-cierre-y-peleas-tardias.md) (aprobado, #1192; [ampliación del 09-12](39-cierre-y-peleas-tardias.md#9-ampliación-09-12-por-qué-la-base-se-queda-abierta) aprobada; **aparcado hasta terminar la cadena (09-12)**, [lo medido](https://github.com/nbfrodri/riftlegends/issues/1192#issuecomment-7537108784)) | 3.5 |
| 40 | [Naturalezas de jugador](40-naturalezas-de-jugador.md) (aprobado; a la Fase 6 por el triaje del 11-12, salvo #1231 y #1232) | 3.5 y 6 |
| 41 | [Escala de los cruces de composición](41-escala-de-composiciones.md) (hecho, #1228) | 3.5 |
| 42 | [Estadísticas de pro play y comparador](42-estadisticas-pro.md) (aprobado; a la Fase 6 por el triaje del 11-12, salvo #1329, #1330 y #1333); [GD@15 y solo kills](42-estadisticas-pro.md#10-ampliación-26-12-gd15-y-solo-kills-1301) (aprobado, #1301) | 3.5 y 6 |
| 43 | [Tipos con marca para ids, lados y unidades](43-tipos-con-marca.md) (aprobado, #1291) | Mantenimiento |
| 44 | [Invariantes de coherencia con fast-check](44-invariantes.md) (hecho, #1292) | Mantenimiento |
| 45 | [Variedad de eventos de la partida](45-variedad-de-eventos.md) (aprobado; #1394–#1401 hechos, sigue la recalibración) | 3.5 |
| 46 | [Objetos reales en pantalla](46-objetos-reales.md) (hecho, #1498) | Mantenimiento |
| 47 | [Táctica: plan de partida en vivo, palancas, pausas y adaptación](47-tactica.md) (aprobado, #1048; troceado en #1307–#1309 y #1659–#1666) | 7 |
| 48 | [Hechizos de invocador según el enfrentamiento](48-hechizos-por-enfrentamiento.md) (aprobado; troceado en #1267, #1667 y #1668) | 7 |
| 49 | [La personalidad del jugador en todos los sistemas](49-personalidad.md) (aprobado; troceado en #1709–#1713, #1715 y #1717–#1719) | 6 y 7 |
| 50 | [Jugadores con varios roles y cambios de rol](50-roles-del-jugador.md) (aprobado, #1684; troceado en #1700–#1708) | 6 |
| 51 | [Ranking mundial de equipos](51-ranking-mundial.md) (aprobado; hechos #1731–#1735, sigue #1736): puntos tipo Elo por serie, flechas semanales y gráfica por equipo; solo lee resultados | 6 |
| 52 | [Clubes de la IA que gestionan como el usuario: manager de la IA, perfil, despidos y relevos](52-ia-de-los-clubes.md) (aprobado; troceado en #1758, #1760–#1769 y #1604); [managers en peligro y residencia](52-managers-en-peligro-y-residencia.md) (aprobado, #2012; amplía también el 17; troceado en #2045–#2048) | 6 y 7 |
| 53 | [Segundas divisiones, academias, leyendas y agentes libres reales](53-segundas-divisiones-y-leyendas.md) (aprobado; troceado en #1796–#1806) | 6 |
| 54 | [Rivalidades entre clubes y ánimo de la afición](54-rivalidades-y-animo-de-la-aficion.md) (aprobado, #2010; troceado en #2036–#2040) | 7 |
| 55 | [Decisiones en las noticias](55-decisiones-en-las-noticias.md) (aprobado; troceado en #2084–#2096 para la Fase 6, #2097–#2104 para la 7 y #2105 para la 8) | 6, 7 y 8 |
| 56 | [Correo del mánager](56-correo-del-manager.md) (aprobado; #2121–#2124; paso 1 hecho) | 6 |
| 57 | [Forma de los jugadores](57-forma-de-los-jugadores.md) (aprobado, #1453; troceado en #2112–#2115) | 7 |
| 58 | [Búsqueda de candidatos](58-busqueda-de-candidatos.md) (aprobado; troceado en #2116–#2119 para la Fase 6, #1638 y #2120 para la 7) | 6 y 7 |
| 59 | [Ayuda del coach y draft en sus manos](59-draft-con-el-coach.md) (aprobado; troceado en #2139, #1276 y #2140, antes que #1625 y #1626) | 6 |

## Riesgos y dependencias clave

- La Fase 1 depende del **estilo visual elegido** (Fase 0).
- Los contratos de IPC (04) y el RNG (05) se fijan antes de cualquier sistema de dominio.
- La persistencia (13) llega en la Fase 5, pero el esquema de hechos se diseña ya en la Fase 2 para no migrar pronto.
- **Carreras aisladas de los datos nuevos (decisión del 22-11-2026):** cada carrera guarda una copia del contenido con el que empezó y su `content_version`. Las actualizaciones del snapshot real (workflow semanal) solo llegan a las carreras nuevas y al draft rápido; una carrera en curso nunca cambia ni se corrompe al actualizar el juego. El plan 13 lo convierte en tests (cargar una carrera tras cambiar el contenido empaquetado da el mismo mundo).
- Riesgos residuales del ADR 0001: PI y nombre, coste del draft broadcast, gráficos en Linux, divergencia de carreras y SmartScreen.

## Verificación de este plan

- Cada fase define su salida como un criterio comprobable (test, E2E o prueba manual en Windows y Arch Wayland) y cada plan específico la refina.
- Revisión periódica: al terminar cada fase se actualiza este documento (estado, desviaciones y ADR nuevos).
- **Cierre de cada fase:** además de actualizar este documento, se ejecutan el Stryker de los tres ámbitos ([plan 05](05-rng-determinismo.md#mutación)) y una **auditoría rotativa** de dos áreas, en solo lectura, con su informe en `docs/audits/` y un issue por hallazgo. Las áreas van por turnos:

  | Turno | Áreas |
  | --- | --- |
  | 1 | Seguridad (IPC, Electron, ficheros importados) y datos y persistencia |
  | 2 | Rendimiento y arquitectura |
  | 3 | Interfaz y accesibilidad, e i18n y textos |
  | 4 | Tests y deuda (fallos esperados, tests intermitentes) y dependencias |

  Después del turno 4 se vuelve al 1. El cierre de la Fase 5 hace el turno 1. Cada informe dice qué turno fue, para que el siguiente cierre sepa cuál le toca.

- **Issue de cierre por fase:** cada milestone de fase lleva un issue «chore: close phase N with mutation testing and the rotating audit», que se hace y se cierra el último. El milestone se cierra en GitHub solo cuando ese issue está cerrado. La Fase 5 cierra con #1454 (auditoría, turno 1), tras la mutación de #1252; la Fase 4 no tuvo campaña completa del núcleo y la cubre la de la Fase 5.
