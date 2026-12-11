# Plan general de Rift Legends

## Contexto

La decisión de stack está en el [ADR 0001](../decisions/0001-stack-tecnologico.md): **Electron + núcleo TypeScript + React**, con Godot + C# como plan B si el draft broadcast resulta demasiado caro de producir. El estilo visual es **Caja**, con barra lateral e icono Pulso ([ADR 0002](../decisions/0002-estilo-visual.md)). Este plan es el **mapa maestro**: fija la estructura, la arquitectura, las fases, sus criterios de salida y el índice de los **planes específicos** que se escribirán después, uno por sistema o función. No detalla la implementación de cada sistema; eso corresponde a cada plan específico.

Decisiones del desarrollador que lo condicionan: LoL real con el riesgo asumido; el nombre se mantiene; repo público (desde el 22-11-2026) con documentación en español y código en inglés; releases en un repo público aparte; UI con i18n ES+EN desde el inicio; PC gaming medio; pruebas en Arch Wayland y Windows; primer hito = draft rápido completo; primero las ligas top y después las menores; jugadores reales al inicio y regens después; sin despido ni draft local para dos jugadores por ahora; timeline de partida primero y minimapa después; DraftSim solo como fuente de ideas.

## Principios transversales

- **Núcleo puro y determinista.** `packages/core` no importa DOM, Electron, Node `fs` ni el reloj. Se rige por `(estado, comando, rng) → hechos`, usa un PRNG con nombre, semillas derivadas por hash `H(seed, ámbito, ids)` y enteros o punto fijo en las rutas que deciden resultados. Biome rechaza el azar del sistema, los relojes y los temporizadores en el código del núcleo, tanto por sus nombres globales (como `crypto` y `performance`) como por las importaciones de Node que los exponen.
- **Hechos como fuente de verdad.** Una tabla append-only `facts` guarda los hechos y las proyecciones (estadísticas, historial, Hall of Fame) se derivan de ella. El estado actual se persiste en la misma transacción. Sin event sourcing integral.
- **Contenido como datos.** Esquemas Zod en `packages/content`; todo el contenido se valida al cargar y cada carrera registra el `content_version` con que se jugó.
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
packages/content/        esquemas de contenido, dataset ficticio mínimo, cargador y validación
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
- **Estado (10-12-2026):** en curso, con `SIM_VERSION` 43. Hechos los pasos 0 a 9 de la cadena salvo el 5b (aparcado), más el 5c y el 25 (#1197 y #410). Sigue el paso 10 (#354). Decisión del usuario del 08-12: **todo el trabajo nuevo va a la Fase 3.5**; la Fase 6 (desde #1101) espera a que cierre, y lo ya empezado se termina.
- Decisión del usuario del 23-11-2026; diseño en el [plan 08](08-simulacion-de-partida.md) (#326, #320).
- Estadísticas por rol con oro por jugador; nota común por rol; identidades de composición y sus cruces; la composición decide las jugadas (cazada, asedio con poke, dive bajo torre, presión en banda, invasión).
- Ventaja de oro relativa con saturación por full build; early, mid y late viables.
- Nivel y objetos simplificados (#338, hecho); ultis con enfriamientos reales (#339, hecho); head2head en la partida (#337, hecho).
- **Salida:** bandas Monte Carlo del plan 08 en verde y goldens con `SIM_VERSION` subida.

#### Orden de trabajo (aprobado el 03-12-2026)

Cada PR `sim:` sube `SIM_VERSION` y regenera los goldens. Desde el 08-12 (decisión del usuario) **la cadena se prepara en paralelo y se fusiona en serie**: cada paso trabaja en una rama apilada sobre la del anterior y abre su PR cuando el anterior entra en `main`. Al fusionarse el anterior, trae `main`, sube `SIM_VERSION` a uno más que la de `main`, regenera los goldens y recalibra. Lo que no sube `SIM_VERSION` (datos, UI, planes) va en paralelo.

**Cadena en serie**

| # | Issue | Qué | Depende de |
| --- | --- | --- | --- |
| 0 | #883, #904 | Hecho. Torres del nexo y objetivos a su segundo (#934; el #922 se cerró sin fusionar) | — |
| 1 | #1115 | Hecho (07-12). Ritmo de las estructuras, oro y cierre del [plan 38](38-estructuras-economia-y-cierre.md); cerró #935 y #1109 | #1113, #1114 |
| 2 | #326 | Hecho (08-12). Bajas y daño por tipo de campeón y duración; la nota por rol ya estaba (#348) | — |
| 3 | #905 | Hecho (08-12). Anciano seis minutos tras el alma | #904 |
| 4 | #338 | Hecho (08-12). Nivel y objetos por jugador; picos pequeños por K16 | #326 |
| 5 | #906 | Hecho (08-12). Conocimiento del matchup | #900, #905 |
| 5b | #1192 | Cierre y peleas tardías ([plan 39](39-cierre-y-peleas-tardias.md)): línea del nexo, súbditos contra defensores vivos y bajas por margen, aparcado hasta terminar la cadena (09-12), [lo medido](https://github.com/nbfrodri/riftlegends/issues/1192#issuecomment-7537108784) | #906 |
| 5c | #1197 | Hecho (10-12, con #410). Dragón sin pelea: los dragones se disputan al ritmo pro, no siempre al salir ([plan 35](35-objetivos-del-parche.md#dragón-sin-pelea-1197)); K35 alma, fallo esperado hasta #911 | #905 |
| 6 | #350 | Hecho (09-12). Perfil de daño contra la primera línea y control contra carries inmóviles; sustituye al ±4 de daño mixto | #338 |
| 6b | #1132 | Hecho (10-12). Daño por minuto por rol como el pro: daño del equipo por su marcador y reparto por bajas, asistencias y forma del día (banda K47). Mide las bajas de #338 y #350 | #350, #1174 |
| 7 | #907 | Hecho (09-12). Presión de línea: oro de cada línea ganada y prioridad en ganks, dragón y larvas antes del minuto 14 | #906 |
| 8 | #351 | Hecho (09-12). Cruces de identidades y tope global; su escala, con el [plan 41](41-escala-de-composiciones.md) (#1228, 10-12) | #350 |
| 9 | #908 | Hecho (09-12). Escaramuzas: deciden los ganks y las peleas pequeñas | #907 |
| 10 | #354 | Curvas de poder | #351 |
| 11 | #909 | Trabajo en equipo | #908 |
| 12 | #355 | Planes de juego por identidad | #351 |
| 13 | #910 | Orden de dragones y tipo de alma | #909 |
| 14 | #356 | Jugadas nuevas (cazada, asedio, dive, banda, invasión) | #355 |
| 15 | #911 | Efecto de cada dragón y del alma | #910 |
| 16 | #523 | Tiempos de muerte y ventaja numérica | #356 |
| 17 | #912 | Venganza del dragón | #911, #902 |
| 18 | #893 | Oro de los objetivos del parche 26.1 | #912 |
| 19 | #915 | Torres del nexo abiertas con un inhibidor caído | #912 |
| 20 | #918 | Calibrar el backdoor | #915, #916, #917 |
| 21 | #362 | Buffs de objetivos | — |
| 22 | #363 | Hecho (10-12). El lado favorece sus objetivos: el azul, larvas y heraldo; el rojo, el dragón, como en el pro | — |
| 23 | #357 | Calibrar la mezcla de jugadas y los totales | #354, #356 |
| 24 | #540 | Calibrar K23–K27 | #523 |
| 25 | #410 | Hecho (10-12, con #1197). Víctimas del bot por rol: en el bot muere el ADC o el apoyo vivo, no siempre el ADC | — |
| 25b | #1227 | Hecho (10-12). Víctimas de peleas y ganks por rol: cada rol muere con el peso de sus muertes pro; referencia de muertes refijada | #410 |
| 26 | #320 | Composiciones contra resistencias y estilos | su plan nuevo |
| 27 | #1395 | Ganks, líneas y larvas variables ([plan 45](45-variedad-de-eventos.md), E1) | #1227, #363, #1394 |
| 28 | #1040 | Flash en línea, robos y objetivos (plan 45) | #1395 |
| 29 | #1396 | Cazadas fuera de pelea (plan 45, E2) | #1040 |
| 30 | #1397 | Asedios con placas y presión lateral (plan 45, E3) | #1396 |
| 31 | #1398 | Dives (plan 45, E4) | #1397 |
| 32 | #1399 | Invasiones, también a nivel 1 (plan 45, E5) | #1398 |
| 33 | #1400 | Roams del mid (plan 45, E6) | #1399 |

**En paralelo** (sin `SIM_VERSION`). Hechos: #900, #902, #903, #916, #1113 y #1114; el resto sigue abierto.

| Issue | Qué | Cuándo |
| --- | --- | --- |
| #320 (plan) | Plan nuevo, ya | antes de implementar #320 |
| #900 | 25 atributos (PR #925) | antes de #906 |
| #902 | Tiempos de objetivos pro (PR #923) | antes de #912 |
| #903 | Presión de línea medida (PR #932) | — |
| #916 | Caídas del nexo pro (PR #936) | antes de #918 |
| #1113 | Oro por minuto y ritmo de las estructuras pro (plan 38) | antes de #1115 |
| #1114 | Informe de diagnóstico de la calibración (plan 38) | antes de #1115 |
| #913 | Tipo de dragón en la UI | después de #910 (espera a la cadena) |
| #917 | Backdoor, apagado por defecto | después de #922 y #932; antes de #918 |
| #919 | Backdoor en la UI | después de #917 (espera a la cadena) |
| #532 | Rendimiento con tiempos de muerte | junto a #523 |
| #352, #364 | IA de draft: cruces, orden de pick y lado | al final, tras #350, #351 y #363 |
| #358 | UI de identidades, causas, ultis y estadísticas por rol | al final (espera a sus dependencias de simulación) |
| #1394 | Resumen de las timelines con autor, posición, placas y larvas (plan 45, E0) | antes de #1395 |
| #1401 | Marcas del minimapa de los tipos nuevos (plan 45) | desde #1396 |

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
- **Estado (10-12-2026):** falta el cierre. Hechos: menú principal, «Continuar», directiva, copias, exportar e importar, los tests y medidas de persistencia (#968, #974, #975, #981), #948 y los arreglos de la [auditoría del 08-12](../audits/2026-12-08-auditoria.md). Quedan el bench semanal de guardado y copias, que falla en `main` (#1200), y el issue de cierre (#1252) ([milestone](https://github.com/nbfrodri/riftlegends/milestone/6)).
- Elección de equipo, avance de calendario, bucle diario (IDEA §4), objetivos de directiva (sin despido), guardado y carga con migraciones y versionado de carreras.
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
- **Estado (08-12-2026):** en espera hasta que cierre la Fase 3.5 (decisión del 08-12). Hecho el despido: opción, confianza, reputación, ofertas y trayectoria (#1097 a #1100, #1103). Quedan #1101, #1102, #1104 y #1105, la segunda temporada (#1429), las curvas de edad del [plan 16](16-curvas-de-edad.md) (#1430–#1435) y los planes por escribir (#1060, #1061, #1062 y #1089).
- Evolución por edad y forma, pools de campeones, contratos, renovaciones, agentes libres, academias, **regens**, offseason y bucle de varias temporadas.
- **Segundas divisiones y leyendas (23-11-2026):** jugadores de LCK CL, LDL, ERL, NACL y Circuito Desafiante en el snapshot (plan 11), que sirven también de liga de academias; **leyendas** históricas como agentes libres al empezar la carrera, con atributos que mezclan su prime y su edad actual ([IDEA §8](../../IDEA.md#8-novedades-respecto-a-draftsim)).
- **Staff** (plan 29): head coach, assistant coach, analistas, coaches por posición y psicólogo, con mercado y contratos. Cada rol mejora un solo sistema y su efecto se ve en el desglose. El usuario es el manager: draftea él (con sugerencias del assistant coach) o delega en el head coach.
- **Nacionalidad e idioma:** el dato y la bandera llegan con los datos reales (plan 11); el efecto en la química, con el plan 21, y las plazas de importados, con el plan 17.
- **Finanzas** (plan 30): ingresos, gastos, sueldos, primas, traspasos y buyouts, reglas salariales por liga y presupuesto de la directiva.
- **Segunda temporada de la carrera:** antes de crearla, los ids de serie llevan el año ([plan 13](13-persistencia.md#persistencia-packagespersistence)).
- **Editor de formatos al crear la carrera** (decisión del 22-11; llega aquí por la decisión del 01-12 del [plan 14](14-carrera.md#5-decisiones-del-usuario-01-12-2026)): en la Fase 5 la carrera usa los formatos reales.
- **Salida:** 10 temporadas simuladas con distribuciones de edad, nivel, fichajes **y saldo de los clubes** dentro de bandas Monte Carlo acordadas (ningún club IA se arruina ni acumula dinero sin límite).
- **Mercado vivo (petición del usuario, 23-11-2026):** los clubes de la IA también fichan. Hacen ofertas por jugadores de otros equipos, incluidos los del usuario, pagan buyouts y negocian renovaciones según sus necesidades de plantilla, su presupuesto y su ambición.
  - **Ofertas al usuario:** las que le llegan las puede aceptar, rechazar o contraofertar. Pagar el buyout fuerza la salida del jugador.
  - **Movimientos entre clubes de la IA:** se ven en las noticias y en el mercado.
- **Propuesta del usuario para el plan 17 (21-11-2026):** ventanas de fichajes durante la temporada (entre fases) y en la offseason. En la lista del mercado, al pulsar un jugador su fila se despliega hacia abajo con la ficha (los 25 atributos), sus estadísticas y las acciones: hacer una oferta, seguirle o pedir un informe de scouting. Alternativa a valorar: un panel lateral fijo. Se decide al redactar el plan.

### Fase 7 — Profundidad de gestión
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
- Scouting e información imperfecta: de rivales y **búsqueda de talento** (lista abierta más ojeadores por región, únicos que descubren regens; [IDEA §8](../../IDEA.md#8-novedades-respecto-a-draftsim)).
- Entrenamiento con coste de oportunidad (elegir qué atributos de cada jugador mejorar) y **scrims** ([IDEA §8](../../IDEA.md#8-novedades-respecto-a-draftsim)).
- Moral, química y vestuario.
- **Composiciones contra el rival (#320):** pasa a la Fase 3.5 (simulación por composiciones).
- **Probabilidad de victoria (idea aprobada por el usuario, 03-12-2026, plan 37):** estimación Monte Carlo con semillas distintas de la real, para no adelantar el resultado. Antes de la serie, un rango que da el analista (más estrecho cuanto mejor es; sin analista, «favorito» o «igualado»), nunca una cifra exacta. Tras el draft, cuánto la movió el draft.
- **Salida:** cada sistema influye en resultados de forma explicable (visible en el desglose) y probada con tests de propiedades.

### Fase 8 — Narrativa e historial
- Noticias, titulares, prensa (ink si hace falta), rivalidades y premios (MVP, All-Pro).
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
- **Salida:** subir desde una liga menor hasta una liga top en una carrera.

### Fase 10b — Tutorial guiado (al final)
- **Petición del usuario (22-11-2026):** tutorial guiado del juego, al final del desarrollo, cuando las pantallas estén estables. Recorre el draft rápido, la ficha de campeón, la partida y la carrera, y se puede repetir desde Ajustes. Parte de la [guía del jugador](../guia/README.md) y de la sección «Cómo se le explica al jugador» de cada plan (#1003).
- **Librería candidata:** [Driver.js](https://driverjs.com/) (MIT, sin dependencias, sin framework, funciona sin red). React Joyride (MIT) es la alternativa; Shepherd.js (AGPL o comercial) e Intro.js (GPL o comercial) quedan descartadas por licencia. Se confirma con Context7 y se añade a `docs/libraries.md` en su plan.

### Fase 11 — Distribución
- electron-builder (NSIS, AppImage, tar.gz) y un workflow que publica en el repo público `riftlegends-releases` con notas en inglés, guía de SmartScreen y aviso de Riot.
- **Actualizador dentro de la app** (`electron-updater` sobre el repo de releases): botón «Buscar actualizaciones» en Ajustes, comprobación opcional al arrancar, descarga diferencial en segundo plano, «Reiniciar para actualizar», canal estable o beta, y migración de las carreras guardadas al arrancar la versión nueva.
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
| 08 | [Simulación de partida v1 y timeline](08-simulacion-de-partida.md) (hecho) · [Ampliación de estadísticas y composiciones](08-simulacion-de-partida.md#ampliación-23-11-estadísticas-por-rol-y-composiciones-326-320) (aprobada, en curso) · [Tiempos de muerte y disponibilidad por jugador](08-simulacion-de-partida.md#ampliación-25-11-tiempos-de-muerte-y-disponibilidad-por-jugador-523) (aprobada, en curso) y [Definitivas y hechizos como recursos](08-simulacion-de-partida.md#ampliación-27-11-definitivas-y-hechizos-como-recursos-con-recarga-339-374) (aprobada; definitivas y hechizos, hechos) y [Atributos por jugador](08-simulacion-de-partida.md#ampliación-29-11-atributos-por-jugador-762) (aprobada) | 2–3 |
| 09 | [Draft rápido en la app: draft broadcast, partida y resultados](../archive/plans/09-draft-rapido-en-la-app.md) (hecho) | 2 |
| 10 | [Contenido: dataset ficticio, iconos y caché de Data Dragon](../archive/plans/10-contenido.md) (hecho) | 2–3 |
| 11 | [Datos reales: Leaguepedia, campeones reales y atributos de jugadores](11-datos-reales.md) (hecho) | 3 |
| 12 | [Formatos de competición y Swiss propio](12-formatos-de-competicion.md) (hecho) | 4 |
| 13 | [Persistencia, hechos, proyecciones y migraciones](13-persistencia.md) (hecho) | 5 |
| 14 | [Carrera: calendario, bucle diario y directiva](14-carrera.md) (aprobado) | 5 |
| 15 | Pantallas densas y navegación por teclado | 5 |
| 16 | Jugadores, evolución y regens: [curvas de edad por grupo de atributos](16-curvas-de-edad.md) (aprobado, #1057; troceado en #1430–#1435); regens y retiradas, por escribir | 6 |
| 17 | Mercado, contratos y offseason | 6 |
| 18 | [Meta, estilos regionales y la lectura de cada equipo](18-meta-y-parches.md) (aprobado, en curso) | 7 |
| 19 | Scouting e información imperfecta | 7 |
| 20 | Entrenamiento y scrims | 7 |
| 21 | Moral y química | 7 |
| 22 | Narrativa, noticias y premios | 8 |
| 23 | Minimapa y presentación avanzada | 9 |
| 24 | Ligas menores y Sandbox | 10 |
| 25 | Empaquetado y repo de releases | 11 |
| 26 | i18n ES/EN y accesibilidad (transversal) | 0–11 |
| 27 | Historial: palmarés, partidos, Hall of Fame, récords y perfiles | 8 |
| 28 | [Gestor de carreras: múltiples partidas, autoguardado, ironman, backups y export/import](28-gestor-de-carreras.md) (hecho) | 5 |
| 29 | [Staff](29-staff.md): ficha, puestos y edad (aprobado, #1060; troceado en #1436–#1444); contratación, roles y draft delegado, en ampliaciones | 6 |
| 30 | Finanzas: ingresos, gastos, contratos y buyouts | 6 |
| 31 | [Sección «Competición» y modo Torneo](../archive/plans/31-competicion-y-torneo.md) (hecho) | 4 |
| 32 | [Ajustes con pestañas](32-ajustes.md) (hecho salvo las actualizaciones, #703) | 4 y 11 |
| 33 | [Sorteo en vivo](33-sorteo-en-vivo.md) (hecho) | 4 |
| 34 | [Cinco atributos nuevos de jugador](34-atributos-nuevos.md) (aprobado, en curso) | 3.5 y 5 |
| 35 | [Objetivos que siguen el parche actual](35-objetivos-del-parche.md) (aprobado, en curso) | 3.5 |
| 36 | [Backdoor: una jugada rara para acabar la partida](36-backdoor.md) (aprobado, en curso) | 3.5 |
| 37 | Probabilidad de victoria (Monte Carlo): rango del analista, efecto del draft y gráfica en directo | 7 y 9 |
| 38 | [Estructuras, economía y cierre del parche 26.01](38-estructuras-economia-y-cierre.md) (aprobado) | 3.5 |
| 39 | [Cierre y peleas tardías](39-cierre-y-peleas-tardias.md) (aprobado, #1192; [ampliación del 09-12](39-cierre-y-peleas-tardias.md#9-ampliación-09-12-por-qué-la-base-se-queda-abierta) aprobada; **aparcado hasta terminar la cadena (09-12)**, [lo medido](https://github.com/nbfrodri/riftlegends/issues/1192#issuecomment-7537108784)) | 3.5 |
| 40 | [Naturalezas de jugador](40-naturalezas-de-jugador.md) (aprobado; se implementa tras la cadena de la Fase 3.5) | 3.5 |
| 41 | [Escala de los cruces de composición](41-escala-de-composiciones.md) (hecho, #1228) | 3.5 |
| 42 | [Estadísticas de pro play y comparador](42-estadisticas-pro.md) (aprobado, #1318) | 3.5 |
| 43 | [Tipos con marca para ids, lados y unidades](43-tipos-con-marca.md) (propuesto, #1291) | Mantenimiento |
| 45 | [Variedad de eventos de la partida](45-variedad-de-eventos.md) (aprobado, #1391; troceado en #1394–#1401) | 3.5 |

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

- **Issue de cierre por fase:** cada milestone de fase lleva un issue «chore: close phase N with mutation testing and the rotating audit», que se hace y se cierra el último. El milestone se cierra en GitHub solo cuando ese issue está cerrado. La Fase 5 usa #1252; la Fase 4 no tuvo campaña completa del núcleo y la cubre la de la Fase 5.
