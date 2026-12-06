<div align="center">

<img src="design/brand/icon/icon-256.png" alt="Icono de Rift Legends" width="128" height="128">

# Rift Legends

**Gestión de esports de League of Legends para escritorio**

Diriges un equipo profesional: preparas el draft, gestionas la plantilla y compites temporada tras temporada.

![Estado](https://img.shields.io/badge/estado-preproducción-8a63d2?style=flat-square)
![Plataformas](https://img.shields.io/badge/plataformas-Windows%20·%20Linux-2b2d42?style=flat-square&logo=linux&logoColor=white)
![Licencia](https://img.shields.io/badge/licencia-MIT%20o%20Apache--2.0-2b2d42?style=flat-square)
![TDD](https://img.shields.io/badge/desarrollo-TDD-c2185b?style=flat-square)

</div>

> [!NOTE]
> Fan project gratuito y no oficial, sin afiliación con Riot Games ([aviso legal](NOTICE.md)). Hoy se juega, con contenido ficticio o con el **modo LoL real** (173 campeones, 385 jugadores y los equipos de las seis ligas top de 2026): el **draft rápido** Bo5 fearless contra la IA, el **Torneo** y una **carrera v1** (elegir equipo, avanzar con «Continuar», directiva, varias carreras con copias, exportar e importar). Se está cerrando la Fase 5 y se trabaja en la **Fase 3.5** (simulación por composiciones); el estado de cada fase está en el [plan general](docs/plans/00-plan-general.md).

## El juego

| | |
| --- | --- |
| **El draft es el momento estrella** | Picks y bans con presentación de retransmisión, fearless y una IA que explica sus decisiones |
| **Las decisiones importan** | Cada resultado se puede rastrear hasta sus causas: composición, forma, estrategia y meta |
| **Historias emergentes** | Rachas, rivalidades, dinastías y regens que surgen de la simulación, no de un guion |
| **Realismo competitivo** | LCK, LPL, LEC, LCS, CBLOL y LCP, con First Stand, MSI y Worlds |
| **Gestión del club** | Staff que contratas (head coach, assistant coach, analistas…), finanzas, contratos y buyouts, y química según nacionalidad e idioma |
| **Respeto por tu tiempo** | Juegas el draft con sugerencias del assistant coach o lo delegas en el head coach, y avanzas rápido |

La visión completa está en [IDEA.md](IDEA.md).

## Stack

App de escritorio instalable que funciona sin conexión: no es una web ni tiene servidor.

![Electron](https://img.shields.io/badge/Electron-2b2e3a?style=for-the-badge&logo=electron&logoColor=9feaf9)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?style=for-the-badge&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232a?style=for-the-badge&logo=react&logoColor=61dafb)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_v4-0f172a?style=for-the-badge&logo=tailwindcss&logoColor=38bdf8)
![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-000000?style=for-the-badge&logo=shadcnui&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003b57?style=for-the-badge&logo=sqlite&logoColor=white)
![Vite](https://img.shields.io/badge/electron--vite-1a1a2e?style=for-the-badge&logo=vite&logoColor=ffd62e)
![TanStack](https://img.shields.io/badge/TanStack-ff4154?style=for-the-badge&logo=reactquery&logoColor=white)
![Zod](https://img.shields.io/badge/Zod-3e67b1?style=for-the-badge&logo=zod&logoColor=white)
![i18next](https://img.shields.io/badge/i18next_ES·EN-26a69a?style=for-the-badge&logo=i18next&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-1a1a2e?style=for-the-badge&logo=vitest&logoColor=6e9f18)
![Biome](https://img.shields.io/badge/Biome-60a5fa?style=for-the-badge&logo=biome&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-1a1a2e?style=for-the-badge&logo=pnpm&logoColor=f69220)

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
  UI["Renderer<br/>React · PixiJS"] -- comandos --> Main["Electron main"]
  Main --> Core["Núcleo TS<br/>utilityProcess"]
  Core -- hechos y vistas --> UI
  Core <--> DB[("SQLite<br/>por carrera")]
  Core -. contenido validado .-> Content["Datos<br/>Leaguepedia · CommunityDragon"]
```

## Hoja de ruta

| Fase | Hito |
| --- | --- |
| 0–3 · Cimientos, spikes, draft rápido y datos reales | Hechas: monorepo y CI, stack validado, serie Bo5 fearless contra la IA, y equipos, jugadores y campeones reales de 2026 |
| **3.5 · Simulación por composiciones** | **En curso:** estadísticas por rol, identidades de composición que deciden las jugadas, oro por jugador, nivel, objetos y ultis |
| 4 · Competición | Hecha en lo esencial: formatos como datos, temporada de las seis ligas, internacionales y Torneo; quedan tests y rendimiento |
| 5 · Carrera v1 | Casi cerrada: menú principal, «Continuar», directiva, guardado con copias, exportar e importar; quedan tests y medidas |
| 6–8 | Staff, finanzas, mercado y regens, meta por parches, scouting, moral y narrativa (algunos planes ya aprobados) |
| 9–11 | Minimapa, ligas menores, Sandbox y releases |

El detalle está en el [plan general](docs/plans/00-plan-general.md), y el trabajo en curso en el [tablero](https://github.com/users/nbfrodri/projects/1).

## Cómo se trabaja

```mermaid
flowchart LR
  P["Plan específico"] --> I["Issues<br/>Tarea de plan"] --> B["Tablero"] --> R["Rama + TDD"] --> PR["PR · Closes #NN"] --> M["main"]
```

Rojo → verde → refactor en todo el código de producción. Commits Conventional y squash a `main` mediante PR. Las reglas completas están en [AGENTS.md](AGENTS.md).

## Inicio rápido

Necesitas Git y [mise](https://mise.jdx.dev/getting-started.html). Desde la raíz del repositorio clonado, instala las versiones de Node.js y pnpm fijadas en `mise.toml`, instala las dependencias y comprueba el monorepo.

```sh
mise install
mise exec -- pnpm install --frozen-lockfile
mise exec -- pnpm verify
```

`pnpm verify` ejecuta el lint, la comprobación de tipos, los tests y Knip para detectar código sin uso. Para ejecutar solo los tests:

```sh
mise exec -- pnpm test
```

Los tests van en dos grupos, rápido y lento. Para iterar sin el lento (calibración y pantallas con el núcleo real), usa `pnpm test:fast` o `pnpm verify:fast`; `verify` y `test` los ejecutan todos.

La mutación de `packages/core` (Stryker, unos 3 minutos; se ejecuta al cerrar cada fase, no en cada PR) tiene su propio script y un workflow manual (`Mutation`):

```sh
mise exec -- pnpm mutation
```

Para arrancar la app de escritorio en modo desarrollo y para ejecutar los tests de extremo a extremo (compila la app y la prueba con Playwright):

```sh
mise exec -- pnpm dev
mise exec -- pnpm e2e
```

### Datos reales

El contenido real sale de Leaguepedia (CC BY-SA) y se guarda como snapshot JSON en `packages/core/content/real/`. Un workflow semanal lo regenera y abre un PR; la app no consulta Leaguepedia. Los retratos, nombres de campeón, iconos y logos se descargan a una caché local al arrancar con red. Los roles, el tier (hasta tres temporadas), los counters y las sinergias de cada campeón mezclan una base de reglas con nombre con los datos pro, según el tamaño de la muestra.

```sh
mise exec -- pnpm data:snapshot   # descarga el snapshot de Leaguepedia
mise exec -- pnpm data:content    # genera jugadores y equipos (sin red)
mise exec -- pnpm data:champions  # genera los campeones (roles, tier, counters y sinergias)
```

El detalle está en [tools/data-pipeline](tools/data-pipeline/README.md).

## Documentación

| Documento | Para qué |
| --- | --- |
| [IDEA.md](IDEA.md) | Visión del juego, pilares, bucles y sistemas |
| [docs/](docs/README.md) | Decisiones, planes, glosario, librerías e investigación |
| [design/](design/README.md) | Estilo visual (Caja), app con barra lateral e icono |
| [AGENTS.md](AGENTS.md) | Reglas y flujo de trabajo para agentes y personas |

## Licencia

El código se distribuye bajo [MIT](LICENSE-MIT) o [Apache-2.0](LICENSE-APACHE), a elección de quien lo use. Los nombres, imágenes y demás propiedad intelectual de League of Legends pertenecen a Riot Games y no están cubiertos por estas licencias ([NOTICE.md](NOTICE.md)).
