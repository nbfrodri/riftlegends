# Rift Legends: guía para agentes

Juego de gestión de esports de LoL para Windows y Linux. **Al empezar una sesión, ejecuta `scripts/session-context.sh`:** muestra los handoffs abiertos (`docs/handoffs/`, en `main`), los worktrees y los issues en curso. En Claude Code se ejecuta solo con un hook `SessionStart`, y `CLAUDE.md` importa el registro de decisiones. Antes de trabajar, lee el **[índice del registro de decisiones](docs/decisions/README.md)** (lo que vale para cualquier tarea), el fichero de decisiones del área de tu issue (la tabla del índice dice cuál), [IDEA.md](IDEA.md) y el [plan general](docs/plans/00-plan-general.md). No vuelvas a preguntar lo que ya está decidido ahí. Una decisión nueva o cambiada va, en el mismo PR, al final de la tabla de su área, con la forma que pide el índice.

## Delegación en Codex

El diseño visual y el trabajo mecánico o de mucha lectura se delegan en Codex. Desde el 15-12 se delega sin preguntar el modelo: `gpt-6.3-astra` con effort medium (high en revisiones grandes); si se agota su límite, se sigue con subagentes de Claude. Para no arrastrar historial largo, abre una sesión nueva con un encargo resumido en vez de retomar una sesión pesada.

## App de escritorio

Es una **app de escritorio instalable** (Electron) que funciona sin conexión, no una web: sin servidor, sin rutas por URL y con las fuentes empaquetadas. Las reglas completas están en [docs/libraries.md](docs/libraries.md#app-de-escritorio-no-web).

## Librerías

- Usa **solo** las librerías de [docs/libraries.md](docs/libraries.md). Si añades una nueva, actualiza el catálogo en el mismo PR y explica el motivo.
- Antes de usar la API de una librería, consulta su documentación actual con **Context7** (`resolve-library-id` y después `query-docs`).

## Idioma

- Código, identificadores, nombres de ramas, mensajes de commit y **títulos de PR** (Conventional Commit; al fusionar con squash son el commit de `main`): **inglés**.
- Documentación, ADR, planes, issues y descripción de los PR: **español**.
- Textos de la UI: siempre en los catálogos i18n (ES y EN).

## Estilo de escritura

Documentación, planes, ADR, issues, PR y respuestas al usuario: **claros, entendibles y breves**.

- Primero la conclusión; después solo el detalle necesario para actuar.
- Frases cortas y palabras corrientes. Si usas un término técnico, que se entienda por el contexto.
- Tablas y listas mejor que párrafos. Nada de relleno, repeticiones ni resúmenes de lo ya dicho.
- Cada dato en un solo sitio; en los demás, un enlace.

## Flujo de trabajo: plan → issues → tablero → PR

Vale para **todo**: las fases del plan general, las funciones nuevas que se añadan después y los cambios de algo ya hecho. Solo quedan fuera los arreglos pequeños, que van directos a un issue y su PR.

1. **Plan específico.** Cada sistema o función tiene su plan en `docs/plans/NN-nombre.md` (índice en el plan general). Empieza por la **lista de tests** (comportamientos y casos límite) y después el diseño. Si el sistema lo ve el jugador, lleva una sección **«Cómo se le explica al jugador»**: 3–5 frases de lo que ve y decide, y qué ve en pantalla. Es la base de la [guía del jugador](docs/guia/README.md), que se actualiza en el mismo PR. Un plan de una mecánica que cambia el rendimiento o la simulación dice dónde la ve el jugador: pantalla, valor (cifra, palabra o rango; lo oculto, como estimación) y su línea en el desglose.
2. **Troceado en issues.** Al aprobar un plan, se trocea en issues con la plantilla **"Tarea de plan"**: un issue por entregable pequeño y verificable, con su label `area:*`, el milestone de su fase y el test que lo cierra. Todos van al tablero:
   ```sh
   gh issue create --title "draft: validate fearless pick legality" \
     --label "type:task,area:draft" --milestone "Fase 2 — Draft rápido completo" \
     --project "Rift Legends" --body-file - <<'MD'
   ### Plan
   docs/plans/06-reglas-de-draft.md

   ### Objetivo
   ...

   ### Test que la cierra
   ...

   ### Notas y dependencias
   ...
   MD
   ```
   Siempre con `--title` y `--body-file` (o `--body`), porque `--template` solo funciona en modo interactivo y el comando se queda esperando. El cuerpo repite las secciones de la plantilla web "Tarea de plan". Con `--project` el issue entra en el tablero y el workflow del tablero le pone el estado *Todo*.
3. **Coger un issue.** El agente (Claude o Codex) se lo asigna, lo mueve a *In Progress* y crea su rama desde `main` (`feat/<nn>-slug`, `fix/<nn>-slug`, `docs/...`, `chore/...`):
   ```sh
   gh issue edit NN --add-assignee @me
   ITEM=$(gh project item-list 1 --owner nbfrodri --format json --jq '.items[]|select(.content.number==NN)|.id')
   gh project item-edit --project-id PVT_kwHOApPh984BsY9x --id "$ITEM" \
     --field-id PVTSSF_lAHOApPh984BsY9xzhqnVrM --single-select-option-id 47fc9ee4
   ```
4. **Trabajar con TDD** (ver más abajo) y hacer commits Conventional en la rama.
5. **PR.** Se abre contra `main` con la plantilla de PR y `Closes #NN` en la descripción. Al fusionar con squash, el issue se cierra y la tarjeta pasa sola a *Done*. Los PR de un mismo plan se pueden encadenar, pero cada uno cierra su issue.
6. **Fusión.** Con el visto bueno del usuario, el PR entra por la cola de fusión (`scripts/queue.sh`), que trae `main`, regenera las capturas, espera el CI y comprueba el de `main` tras fusionar. Uso, log y conflictos: [scripts/README.md](scripts/README.md).

### Ramas y versiones

- **Trunk-based:** solo existe `main`, más ramas cortas por issue. No hay ramas `develop` ni de entorno, porque es una app de escritorio sin servidores.
- **Preproducción:** pre-releases `vX.Y.Z-beta.N`, publicadas como *pre-release* en las releases de este repo (canal beta).
- **Producción:** releases `vX.Y.Z`. Los tags son anotados, siguen el formato que exige el hook de tack y no se mueven una vez publicados.
- Una rama `release/X.Y` solo se crea si hay que parchear una versión antigua.

Nada entra en `main` sin PR: el ruleset `protect-main` exige PR, solo admite squash, obliga a un historial lineal y prohíbe el force-push.

## TDD obligatorio

- Ciclo red → green → refactor: no se escribe código de producción sin ver antes fallar un test por la razón esperada.
- Núcleo, contratos, contenido y persistencia: tests unitarios y de propiedades (fast-check), golden tests por semilla y SQLite real en los tests de integración.
- `fc.assert` y `fc.sample` son asíncronos (fast-check 5): siempre `await` o `return`. Un `fc.assert` suelto pasa aunque la propiedad falle; lo prohíbe [`biome-plugins/no-floating-assert.grit`](biome-plugins/no-floating-assert.grit), que no ve una función auxiliar que devuelve la promesa y nadie espera.
- UI: tests de comportamiento de componentes antes de implementar, y un E2E con Playwright `_electron` para cada flujo de hito.
- Bugs: primero un test de regresión que reproduzca el fallo.
- **Ningún test intermitente.** Sin presupuestos medidos en tiempo de reloj en una máquina compartida ni esperas fijas: se espera a un evento o a un estado, y las simulaciones pesadas van al grupo lento. Un test nuevo o cambiado se ejecuta varias veces con la CPU cargada (`--repeat-each` o Vitest repetido) antes de abrir el PR. Un test intermitente se arregla en su causa, nunca subiendo su límite.
- Excepción: los spikes desechables de la Fase 1.

## Reglas del núcleo (`packages/core`)

- Sin DOM, Electron, `fs`, reloj ni `Math.random`. Solo el PRNG con nombre y semillas derivadas por hash.
- Enteros o punto fijo en las rutas que deciden resultados.
- Las decisiones de la IA y los resultados simulados devuelven un desglose explicable.
- Módulos pequeños (alrededor de 300 líneas como máximo, salvo motivo).

## Verificación

Sigue el [inicio rápido del README](README.md#inicio-rápido) para instalar Node.js, pnpm y las dependencias. Ejecuta los comandos desde la raíz del monorepo.

```sh
mise exec -- pnpm verify
mise exec -- pnpm test
mise exec -- pnpm test:fast
mise exec -- pnpm e2e
```

`verify` comprueba lint, duplicados, tipos, todos los tests y código sin uso con Knip. **Antes de abrir un PR**, en local: `verify:fast` en verde y los tests lentos de la zona que se toca (por ejemplo, los de persistencia si cambia la persistencia). El grupo lento entero lo ejecuta el CI en Linux y en Windows.

- **Complejidad:** `noExcessiveCognitiveComplexity` de Biome (15) es error en el código; tests, E2E y fixtures quedan fuera. Las funciones que ya lo pasaban llevan un `biome-ignore` que cita #1748; su número debe igualar `complexitySuppressions` de [`quality-ratchets.json`](quality-ratchets.json) y solo baja.
- **Duplicados:** `pnpm dup` pasa jscpd ([`.jscpd.json`](.jscpd.json)) por el código que no es de test; sus líneas duplicadas deben igualar `duplicatedLines` de `quality-ratchets.json`. Si bajan, se baja el tope; subirlo lo decide el usuario.

`test` ejecuta todos los tests de Vitest en dos grupos: primero el **rápido** y después el **lento** (calibración Monte Carlo, pantallas con el núcleo real y repeticiones de temporada; proyectos `*-slow` de [`vitest.config.ts`](vitest.config.ts)). El lento usa 2 workers; `RIFT_SLOW_WORKERS` los cambia. `test:fast` y `verify:fast` saltan el grupo lento, para iterar; `test:slow` ejecuta solo ese. Un test lento nuevo va al grupo lento, sin subir su límite de tiempo. La guarda del `title` nativo es una regla de Biome ([`biome-plugins/no-native-title.grit`](biome-plugins/no-native-title.grit)), no un test. `e2e` compila la app y la prueba con Playwright (`_electron`); en CI corre bajo Xvfb. En Linux local también, si Xvfb (`xorg-server-xvfb`) está instalado, para que las ventanas no quiten el foco; `RIFT_E2E_SHOW=1` las muestra. `e2e:visual` ejecuta las capturas de regresión visual (solo Linux, referencias generadas en el CI; ver [`e2e/visual/README.md`](apps/desktop/e2e/visual/README.md)) y no forma parte de `e2e`. El CI exige `verify` y `verify-windows` en cada PR (checks obligatorios en `protect-main`). En el CI, `verify` reúne cuatro jobs en paralelo: `unit` (`verify:fast`), `slow-tests`, `e2e` y `visual`; solo sale en verde si pasan los cuatro. `verify-windows` reúne dos jobs de Windows en paralelo, `test-windows` (`test`) y `e2e-windows` (`e2e`); lint, tipos y Knip solo corren en Linux. `bench.yml` (cada lunes y a mano, no obligatorio) ejecuta con `RIFT_BENCH=1` los benches de presupuestos (`season-size`, `library`, `backups`, `season-year`, `filters`, `odds`, `long-career`) y falla si se pasa alguno. `toolchain-update.yml` (cada lunes y a mano) abre un PR con la última Node 26.x y pnpm 12.x; su CI se aprueba a mano ([scripts/README.md](scripts/README.md#ci-de-los-pr-automáticos)). Un PR que solo cambia ficheros `.md` ejecuta `unit` y salta el resto de jobs; el CI de `main` lo ejecuta todo.

## Revisiones e informes

- Tras arreglar lo que pidió una revisión, la siguiente mira solo el cambio nuevo (cabeza revisada → cabeza nueva), con un modelo ligero si el cambio es pequeño.
- Los agentes entregan informes de 10 a 15 líneas: qué cambió, cómo se comprobó, qué falta y qué hay que decidir.
- El estado de cada fase vive solo en el [plan general](docs/plans/00-plan-general.md); el README y los handoffs enlazan.

## Legal

No se commitean assets de Riot (imágenes, sonidos, logos): se descargan en tiempo de ejecución. Los datos de la comunidad se usan con su atribución.
