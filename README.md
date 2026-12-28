<div align="center">

<img src="design/brand/icon/icon-256.png" alt="Icono de Rift Legends" width="96" height="96">

# Rift Legends

**Gestión de esports de League of Legends para escritorio**

![Licencia](https://img.shields.io/badge/licencia-MIT%20o%20Apache--2.0-2b2d42?style=flat-square)
![Plataformas](https://img.shields.io/badge/plataformas-Windows%20y%20Linux-2b2d42?style=flat-square&logo=linux&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-2b2e3a?style=flat-square&logo=electron&logoColor=9feaf9)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232a?style=flat-square&logo=react&logoColor=61dafb)

<img src="https://github.com/user-attachments/assets/3041b26d-44cf-4ba2-b4e8-2355670d81b7" alt="El draft de Rift Legends con presentación de retransmisión" width="100%">

</div>

Diriges un equipo profesional: preparas el draft, gestionas la plantilla y compites temporada tras temporada.

> **In English:** Rift Legends is a free, offline desktop management game about professional League of Legends esports (Windows and Linux). You run a team: draft with a broadcast-style presentation against an explainable AI, manage the roster and staff, and play whole seasons across the six top leagues. Spanish and English UI. Unofficial fan project.

**Estado:** en desarrollo, con el draft rápido, el Torneo y una carrera de varias temporadas [ya jugables](#qué-se-puede-jugar-hoy); el avance de cada fase está en el [plan general](docs/plans/00-plan-general.md).

**Descarga:** aún no hay release. Aquí irá el botón de descarga cuando se publique la primera.

<table>
<tr>
<td><img src="https://github.com/user-attachments/assets/141a0aa8-6a6a-4ab2-ace4-6fa3ecbe6e77" alt="Partida en directo con minimapa, oro y eventos"></td>
<td><img src="https://github.com/user-attachments/assets/3548dbec-347d-4068-9b06-6b2d9fd98bc3" alt="Resultado de un mapa"></td>
</tr>
<tr>
<td><img src="https://github.com/user-attachments/assets/3dd868b2-9a4b-4ba7-8b23-8e65e3888f56" alt="Resultado de una serie al mejor de cinco"></td>
<td><img src="https://github.com/user-attachments/assets/d4199721-ec3f-4ecf-9562-81095c423397" alt="Inicio de una carrera"></td>
</tr>
<tr>
<td colspan="2"><img src="https://github.com/user-attachments/assets/635e3709-ef63-4d14-bc6f-bc41bacc5e49" alt="Base de datos de jugadores"></td>
</tr>
</table>

> [!NOTE]
> Fan project gratuito y no oficial, sin afiliación con Riot Games ([aviso legal](NOTICE.md)). Se juega con equipos, jugadores y campeones reales. Las capturas son del 08-12-2026: desde entonces han cambiado sobre todo el Inicio de la carrera y la Base de datos.

## El juego

La idea completa; lo que ya funciona, en [Qué se puede jugar hoy](#qué-se-puede-jugar-hoy).

| | |
| --- | --- |
| **El draft es el momento estrella** | Picks y bans con presentación de retransmisión, fearless y una IA que explica sus decisiones |
| **Las decisiones importan** | Cada resultado se puede rastrear hasta sus causas: composición, forma, estrategia y meta |
| **Historias emergentes** | Rachas, rivalidades, dinastías y regens que surgen de la simulación, no de un guion |
| **Realismo competitivo** | LCK, LPL, LEC, LCS, CBLOL y LCP, con First Stand, MSI y Worlds |
| **Gestión del club** | Staff que contratas (head coach, assistant coach, analistas…), finanzas, contratos y buyouts, y química según nacionalidad e idioma |
| **Respeto por tu tiempo** | Juegas el draft con sugerencias del assistant coach o lo delegas en el head coach, y avanzas rápido |

La visión completa está en [IDEA.md](IDEA.md).

## Qué se puede jugar hoy

Aún no hay instalador: se juega [desde el código](#inicio-rápido).

| Modo | Qué hay |
| --- | --- |
| **Draft rápido** | Una serie Bo1, Bo3 o Bo5 con fearless contra la IA: draft, roles, plan de partida, partida en directo y resultado |
| **Torneo** | First Stand, MSI, Worlds o uno a tu medida |
| **Carrera** | Temporadas de las seis ligas con internacionales; objetivos, despido y ofertas de otros clubes; mercado, contratos y finanzas; puestos del staff; ranking, noticias e historial |
| **Sandbox** | Una temporada de la IA contra la IA para mirar |

Aún faltan, entre otras cosas, el entrenamiento, los scrims, el scouting, los parches, la evolución por edad y los regens. La [guía del jugador](docs/guia/README.md) explica cada sistema y marca lo que está en camino.

## Stack

App de escritorio instalable que funciona sin conexión: no es una web ni tiene servidor.

| Capa | Tecnología |
| --- | --- |
| Núcleo | TypeScript puro y determinista (PRNG con semilla), en un proceso aparte |
| Persistencia | Un SQLite por carrera: estado actual más hechos *append-only* |
| Interfaz | React, shadcn/ui sobre Base UI, Tailwind, TanStack Table, Router y Query |
| Presentación | Motion para la UI y PixiJS (WebGL2) para el draft *broadcast* y el minimapa |
| Calidad | Vitest, fast-check, Testing Library, Playwright y Stryker |

El motivo de cada elección está en el [ADR 0001](docs/decisions/0001-stack-tecnologico.md), y el catálogo completo de librerías en [docs/libraries.md](docs/libraries.md).

```mermaid
flowchart LR
  UI["Renderer<br/>React y PixiJS"] -- comandos --> Main["Electron main"]
  Main --> Core["Núcleo TS<br/>utilityProcess"]
  Core -- hechos y vistas --> UI
  Core <--> DB[("SQLite<br/>por carrera")]
  Core -. contenido validado .-> Content["Datos<br/>Leaguepedia y CommunityDragon"]
```

## Hoja de ruta

| Fase | Hito |
| --- | --- |
| 0 a 3 | Cimientos, spikes, draft rápido y datos reales |
| 3.5 | Simulación por composiciones, calibrada con partidas pro |
| 4 y 5 | Competición, Torneo y carrera con guardado |
| 6 | Jugadores, mercado y temporadas |
| 7 y 8 | Meta por parches, scouting, entrenamiento, moral, táctica y narrativa |
| 9 a 11 | Minimapa animado, ligas menores, edición en el Sandbox, tutorial y releases |

Qué está hecho y qué falta de cada fase, en el [plan general](docs/plans/00-plan-general.md#fases); el trabajo en curso en el [tablero](https://github.com/users/nbfrodri/projects/1).

## Cómo se trabaja

```mermaid
flowchart LR
  P["Plan específico"] --> I["Issues<br/>Tarea de plan"] --> B["Tablero"] --> R["Rama + TDD"] --> PR["PR con Closes #NN"] --> M["main"]
```

Rojo → verde → refactor en todo el código de producción. Commits Conventional y squash a `main` mediante PR. Las reglas completas están en [AGENTS.md](AGENTS.md).

## Inicio rápido

Necesitas Git y [mise](https://mise.jdx.dev/getting-started.html). Desde la raíz del repositorio clonado, instala las versiones de Node.js y pnpm fijadas en `mise.toml`, instala las dependencias y comprueba el monorepo.

```sh
mise install
mise exec -- pnpm install --frozen-lockfile
mise exec -- pnpm verify
```

`pnpm verify` ejecuta el lint, el tope de código duplicado, la comprobación de tipos, los tests y Knip para detectar código sin uso. Para ejecutar solo los tests:

```sh
mise exec -- pnpm test
```

Los tests van en dos grupos, rápido y lento. Para iterar sin el lento (calibración y pantallas con el núcleo real), usa `pnpm test:fast` o `pnpm verify:fast`; `verify` y `test` los ejecutan todos.

La mutación (Stryker) del núcleo, la persistencia y el host del núcleo se ejecuta al cerrar cada fase, no en cada PR, con el workflow manual `Mutation`; la del núcleo tarda horas. En local, este script lanza la de `packages/core` (los demás ámbitos, en el [plan 05](docs/plans/05-rng-determinismo.md#mutación)):

```sh
mise exec -- pnpm mutation
```

Para arrancar la app de escritorio en modo desarrollo y para ejecutar los tests de extremo a extremo (compila la app y la prueba con Playwright):

```sh
mise exec -- pnpm dev
mise exec -- pnpm e2e
```

La app instalada no tiene los atajos del navegador (recargar, zoom ni DevTools). Para depurar un fallo que reporte un jugador, ábrela con el argumento `--devtools`: Ctrl+Shift+I o F12 abren las DevTools.

### Datos reales

El contenido real sale de Leaguepedia (CC BY-SA) y se guarda como snapshot JSON en `packages/core/content/real/`. Un workflow semanal lo regenera y abre un PR; la app no consulta Leaguepedia. Los retratos, nombres de campeón, iconos y logos se descargan a una caché local al arrancar con red. Los roles, el tier (hasta tres temporadas), los counters y las sinergias de cada campeón mezclan una base de reglas con nombre con los datos pro, según el tamaño de la muestra.

```sh
mise exec -- pnpm data:snapshot   # descarga el snapshot de Leaguepedia
mise exec -- pnpm data:content    # genera jugadores y equipos (sin red)
mise exec -- pnpm data:champions  # genera los campeones (roles, tier, counters y sinergias)
```

Los demás comandos `data:*` (staff, contratos, logos, fotos, palmarés…) y el detalle están en [tools/data-pipeline](tools/data-pipeline/README.md).

## Documentación

| Documento | Para qué |
| --- | --- |
| [IDEA.md](IDEA.md) | Visión del juego, pilares, bucles y sistemas |
| [docs/guia/](docs/guia/README.md) | Guía del jugador: cómo funciona cada sistema |
| [docs/](docs/README.md) | Decisiones, planes, glosario, librerías e investigación |
| [design/](design/README.md) | Estilo visual (Caja), app con barra lateral e icono |
| [AGENTS.md](AGENTS.md) | Reglas y flujo de trabajo para agentes y personas |

## Licencia

El código se distribuye bajo [MIT](LICENSE-MIT) o [Apache-2.0](LICENSE-APACHE), a elección de quien lo use. Los nombres, imágenes y demás propiedad intelectual de League of Legends pertenecen a Riot Games y no están cubiertos por estas licencias ([NOTICE.md](NOTICE.md)).
