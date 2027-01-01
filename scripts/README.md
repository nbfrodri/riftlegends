# Scripts

Herramientas del proceso. Se ejecutan desde la copia principal del repositorio, no desde un worktree, porque `ship.sh` borra el worktree del PR al fusionarlo.

| Script | Qué hace |
| --- | --- |
| `session-context.sh` | Muestra el contexto de una sesión nueva: rama, worktrees, handoffs abiertos de `docs/handoffs/` e issues asignados. En Claude Code lo lanza el hook `SessionStart`. |
| `queue.sh` | Cola de fusión: espera a que termine un proceso y fusiona varios PR en orden con `ship.sh`. No espera al CI de `main` de un PR para pasar al siguiente: lo vigila `main-ci.sh` en segundo plano. Para en el primer fallo, si el CI de `main` de un PR ya fusionado salió rojo o si el último CI terminado de `main` está rojo; al final espera al CI de `main` de todos. Salta los PR que ya están en `main`. |
| `ship.sh` | Fusiona un PR: trae a la rama las ramas de abajo ya fusionadas (si está apilada) y `origin/main` (merge, sin rebase), regenera las capturas visuales en el CI, espera el CI del PR, fusiona con squash, borra worktree y rama, y lanza `main-ci.sh`. |
| `main-ci.sh` | Espera el CI de `main` en el commit fusionado y deja el resultado en `$RIFT_TMP/mainci-PR.status`. `ship.sh` lo lanza en su propia sesión (`setsid`), así que termina aunque la cola pare o se mate. |
| `dedupe-decisions.mjs` | Quita para `ship.sh` las filas repetidas del registro de decisiones: misma fecha y título (la clave del test de guarda) y mismo texto, salvo espacios o un punto final; se queda con la primera. Si el texto cambia, no toca nada y falla. |
| `merge-locale.mjs` | Fusión a tres bandas de un catálogo i18n para `ship.sh`: conserva las claves de los dos lados y falla si los dos dan textos distintos a la misma clave. |
| `queue-lib.sh` | Funciones comunes: `gh` con reintentos ante errores de red (`error connecting to api.github.com`, 5 intentos cada 15 s) y `wait_for` (`RIFT_WAIT_MAX_TRIES` baja su número de intentos; solo lo usan los tests). |
| `resolve-decisions.py` | Respaldo para los conflictos del registro de decisiones (`docs/decisions/*.md`): conserva las filas de `main` y vuelve a poner las que añadió o cambió la rama, en su sitio. |
| `calibration-diff.sh`, `calibration-cache.sh` y `calibration-report.mjs` | [Calibración de la simulación](#calibración-de-la-simulación): comparan las bandas de dos ramas y reutilizan lo ya calibrado de cada commit. |
| `duplication.mjs` | `pnpm dup`: compara las líneas duplicadas con el tope de `quality-ratchets.json`. |
| `mutation-score.mjs` | Suma los trozos de la mutación del núcleo en el workflow `Mutation` ([plan 05](../docs/plans/05-rng-determinismo.md#mutación)). |
| `toolchain-update.mjs` | Sube Node y pnpm en `mise.toml` y `package.json` a las versiones que recibe, solo dentro de su versión mayor. Lo usa el workflow semanal [`toolchain-update.yml`](../.github/workflows/toolchain-update.yml), que regenera `pnpm-lock.yaml` con el pnpm nuevo (#1513) y abre o actualiza un PR en `chore/toolchain-update`. Su CI se aprueba a mano ([PR automáticos](#ci-de-los-pr-automáticos)). |

## CI de los PR automáticos

Los PR de `toolchain-update.yml` y `data-snapshot.yml` los abre `github-actions[bot]`, y GitHub deja su CI en espera de aprobación (`action_required`). Sin aprobarlo, el PR no tiene `verify` ni `verify-windows` (#1513). Cada vez que aparece uno:

1. Busca el run del CI en espera de la rama (`chore/toolchain-update` o `chore/data-snapshot`):
   ```sh
   gh run list --workflow ci.yml --branch chore/data-snapshot --status action_required --json databaseId --jq '.[0].databaseId'
   ```
2. Apruébalo: `gh api -X POST repos/nbfrodri/riftlegends/actions/runs/<id>/approve`.
3. Vigílalo como cualquier PR (`gh pr checks <n> --watch`).

## Calibración de la simulación

La calibración de tres bloques se ejecuta en [GitHub Actions](../.github/workflows/calibrate.yml). En local se usa `verify:fast` y los tests del módulo que se toca.

```sh
mise exec -- scripts/calibration-diff.sh main mi-rama > calibration-diff.md
```

Cómo la usa un agente en un PR `sim:` (o en cualquiera que mueva bandas):

1. En local, solo `verify:fast` y `vitest run <ruta>` de los módulos que toca. Ni `test:slow` ni `calibrate:match` de tres bloques.
2. Sube la rama (`git push`): el workflow calibra lo que está en GitHub.
3. Ejecuta `scripts/calibration-diff.sh <rama-base> <rama>`. La base suele estar ya calibrada y se reutiliza; lo que falta tarda unos 4 min.
4. Pega en el PR las filas que cambian o salen de banda y enlaza el resumen del run.

El script resuelve las dos referencias en GitHub, reutiliza los artefactos `calibration-<sha>` mientras estén vigentes y lanza y espera las calibraciones que falten. Escribe la comparación en Markdown. Requiere `gh` autenticado, `jq` y Node.js.

El workflow manual acepta `ref` y `blocks`. Los bloques por defecto son `0,4000,8000`, con 4.000 partidas por bloque y pool y 300 pares por lado para cada cruce de K9. Las curvas de poder (K15) van en esa misma tabla, con 1.000 partidas por lado. Cada bloque deja el JSON de las bandas y el job final publica la tabla en su resumen y como artefacto. Para comparar un subconjunto, pasa `CALIBRATION_BLOCKS=0` al script. Los subconjuntos tienen su propio artefacto.

K18 (quién hace los pentakills) se juzga con los bloques juntos (12.000 partidas por pool): cada bloque cuenta los pentakills del ADC y del apoyo, y el resumen y el script añaden la tabla «K18 pentakills by role» con la suma. No está en los tests de cada PR (#1378); un informe de antes de #1378 sale con «—».

K4 (remontadas) también se juzga con los bloques juntos desde #2186: cada bloque cuenta las partidas con 3.000 de oro de diferencia en el minuto 20 y las remontadas. Los tests de cada PR la comprueban además en sus 4.000 partidas. Un informe de un commit anterior sale con «—».

Los **duelos entre coaches** (#2256) se juzgan igual, con los bloques juntos: 40.020 partidas por duelo, con un error de 0,25 puntos. Un coach fuerte debe ganar del 53 al 55 % contra uno medio, y el primer consejo de un buen assistant, el 52 % o más. Cada bloque los juega a la vez que lo demás, en otro núcleo del runner, con `pnpm calibrate:duel`. En cada PR solo se comprueba, sin jugar partidas, que un coach difícil valora los mains como debe. Un informe de una rama sin los duelos sale con «—».

Desde #1373, la tabla de cada pool lleva una fila con veredicto por cada banda que los tests de pool de `calibration.test.ts` comprueban sobre esas partidas (K3, K5, K7, K8, K17, K20 por margen, K22–K27, K39, K40, K43, K47, K62–K67, la cuota de muertes de K6, las bandas por tipo de campeón y las causas de K42), con los mismos límites. Como en los tests, K47 y las bandas por tipo solo salen en los pools con campeones reales, y K11, K35, K39, K40, K65 y K66 solo en el real. El informe juzga cada banda sobre las 4.000 partidas del bloque y algunos tests sobre las 1.000 primeras: los límites son los mismos, pero un veredicto puede ser distinto. [`calibration-report-coverage.test.ts`](../packages/core/test/calibration-report-coverage.test.ts) falla si una banda de los tests de pool no tiene fila ni motivo para no tenerla. Quedan fuera las sondas con su propia muestra fija (K12, K13, K28 y K29): no dependen del bloque. K1 juega sus propias partidas, con un favorito y las semillas del bloque, y sale desde #2028 con los cruces de K9. Un informe de antes de #1373 sale con «—» en esas filas.

## Capturas del README

Las capturas del README llevan assets de Riot (modo LoL real), así que **no se commitean**: se suben como adjuntos de GitHub y el README las enlaza. Las genera un script reproducible, en español a 1920×1080:

```sh
mise exec -- pnpm readme:shots
```

- Compila la app, la abre en un Xvfb propio con el contenido real y la descarga de assets de siempre (necesita red solo para eso), y juega un Bo5 de draft rápido, una carrera nueva y la base de datos.
- Guarda `hero`, `match`, `map`, `series`, `career` y `database` en `$RIFT_TMP/readme-shots/` (por defecto `~/.cache/rift-tmp/readme-shots/`), fuera del repo. Las reduce con ImageMagick (`magick`) a PNG de menos de 400 KB. `README_SHOTS_DIR` cambia la carpeta.
- La caché de assets queda en `$RIFT_TMP/readme-profile/`, así que las siguientes veces no descarga. Cada ejecución crea una carrera nueva.
- El test está en [`apps/desktop/e2e/readme-shots/`](../apps/desktop/e2e/readme-shots/readme-shots.spec.ts), fuera de `pnpm e2e`. Para actualizar el README: ejecuta el script, sube las imágenes a un issue o PR (arrastrar y soltar) y pega las URLs `user-attachments` en lugar de los marcadores `README-*`.

Los archivos temporales van a `$RIFT_TMP` (por defecto `~/.cache/rift-tmp`). Los PR fusionados por la cola dejan su último commit en `$RIFT_TMP/merged-heads` (ver [Ramas apiladas](#conflictos-al-traer-main)). Los tests de `ship.sh` y `queue.sh` están en [`test/queue.test.ts`](test/queue.test.ts): usan repos git reales y un `gh` simulado ([`test/fake-gh.sh`](test/fake-gh.sh)).

## Fusionar

Solo PR con el visto bueno del usuario.

```sh
scripts/queue.sh 0 "670 feat/123-slug ../riftlegends-123" "671 fix/124-slug ../riftlegends-124" \
  > ~/.cache/rift-tmp/queue-670.log 2>&1 &
```

- El primer argumento es el PID al que esperar (`0`, ninguno). Sirve para encadenar una cola nueva detrás de otra en marcha: se pasa el PID de la anterior.
- Cada PR va entre comillas: número, rama y ruta del worktree.
- Una sola cola a la vez: dos colas en paralelo se pisan `main`.
- **Ramas apiladas** (una rama creada desde otra aún sin fusionar): se encolan detrás de la de abajo. Antes de traer `main`, `ship.sh` trae el último commit de la rama de abajo ya fusionada, y resuelve solo los conflictos de su fusión con squash (ver [Conflictos al traer `main`](#conflictos-al-traer-main)).
- Si un PR ya está entero en `main` (otro PR lo incluyó), `ship.sh` no lo fusiona: dice `already in main` y la cola sigue con el siguiente. Hay que cerrarlo a mano.

### Qué hace `ship.sh` cuando GitHub tarda

| Situación | Qué hace |
| --- | --- |
| El run de capturas no sale en la lista | Toma su id de la salida de `gh workflow run`. Si no viene, busca el run nuevo de la rama (no el de antes) cada 15 s durante 30 min; si no aparece, para con `no captures run`. |
| El PR no tiene checks del CI | Los espera 5 min. Si no llegan, sube un commit vacío (`ci: retrigger checks`) y espera otros 5 min; si siguen sin llegar, para con `no CI checks`. |
| El CI de `main` tras fusionar | Lo comprueba `main-ci.sh`, separado de la cola, y deja el resultado en `$RIFT_TMP/mainci-PR.status`. Si el run no aparece en 30 min, o no termina en 6 h, el resultado es `missing`. |
| `gh` falla por la red | Reintenta 5 veces, cada 15 s, si el error es de conexión (`error connecting to api.github.com` y parecidos). Otros errores no se reintentan. |

## Leer el log

```sh
grep -E "^[0-9]+ (MERGED|main|CI|CONFL|NOT|baselines|no|kept|joined|already|decision|dropped)|STOP|ALL-DONE" ~/.cache/rift-tmp/queue-670.log
```

| Línea | Significado |
| --- | --- |
| `670 changed captures: …` | Capturas que cambiaron al regenerarlas; abrirlas si no se esperaban. |
| `670 MERGED` | Fusionado. |
| `670 main CI checked in background` | Fusionado; el CI de `main` se comprueba en segundo plano. |
| `670 main CI success (RUN)` | El CI de `main` pasó en ese commit. Sale antes del siguiente PR si fue rojo, o al final. Con otro resultado (`failure`, `cancelled`, `missing`), la cola para: revisar el run. |
| `670 CI FAIL` | Falla un check del PR; debajo, cuáles. |
| `670 kept branch: fichero` | Conflicto resuelto con la versión de la rama (rama apilada). |
| `670 joined keys: fichero` | Conflicto en un catálogo i18n resuelto con las claves de los dos lados. |
| `670 already in main: …` | La rama no añade nada a `main`; no se fusiona y la cola sigue. Cerrar el PR. |
| `670 dropped repeated decision rows: LOG` | Tras fusionar, quitó las filas del registro de decisiones que `merge=union` repitió y lo guardó en un commit. El log dice cuáles. |
| `670 decision rows differ …` | Tras fusionar, dos filas tienen la misma fecha y título pero texto distinto: los dos lados cambiaron la misma fila. No toca nada; la fusión queda en el worktree sin subir. El log nombra las dos filas: borrar la que sobra y hacer commit. |
| `670 decision log check failed …` | Tras fusionar, el test del registro de decisiones falla (por ejemplo, una fila demasiado larga). La fusión queda en el worktree sin subir; ver el log que indica. |
| `670 baselines failed RUN` | Falló la regeneración de capturas. |
| `670 download failed RUN` / `670 no captures downloaded RUN` | Falló la descarga o no llegó ningún PNG con contenido. El envío se detiene. |
| `670 push failed: RAMA` | Git rechazó el envío o no pudo completarlo. Se conserva el worktree. |
| `670 no captures run …` | El run de capturas no apareció en 30 min. Reencolar. |
| `670 no CI checks: pushed an empty commit` | GitHub no lanzó los checks; se relanzaron con un commit vacío. |
| `670 no CI checks after the empty commit` | Tampoco con el commit vacío: mirar el estado de GitHub Actions y reencolar. |
| `670 NOT MERGED` | No se pudo fusionar (normalmente `main` se movió); el worktree se conserva. |
| `670 CONFLICTS: ficheros` | La fusión de `main` choca fuera de las capturas y `ship.sh` no la puede resolver sola. |
| `STOP at …` / `STOP before …` | La cola paró en ese PR o antes de él porque el CI de `main` falló o no se pudo consultar. Los siguientes no se fusionaron. |
| `ALL-DONE` | Fusionados todos. |

Las líneas `hint:` de `gh` se pueden ignorar.

## Ante `CONFLICTS` o `STOP`

1. Ir al worktree del PR y fusionar `origin/main` a mano (`git fetch && git merge origin/main`).
2. Resolver los conflictos, pasar `verify` y hacer commit. Las capturas en conflicto no hace falta resolverlas: `ship.sh` toma las de `main` y las regenera. Con `decision log check failed`, la fusión ya está hecha: borrar la fila que sobra y hacer commit.
3. Volver a encolar ese PR y los que quedaron detrás, en una cola nueva y con otro nombre de log (`queue-670b.log`).

Si el fallo es del CI (`CI FAIL` o `main CI failure`), diagnosticarlo antes de reencolar; nunca relajar un test para que pase.

## Conflictos al traer `main`

`ship.sh` fusiona con rerere desactivado (no repite resoluciones grabadas), en este orden:

1. **Ramas de abajo ya fusionadas.** Cada commit de `$RIFT_TMP/merged-heads` con el que la rama comparte historia fuera de `main` (la rama salió de él o de un commit anterior de esa rama). Así entran los últimos cambios de la rama de abajo (por ejemplo, arreglos de revisión posteriores a crear la apilada) antes de que choquen con su squash en `main`. Los de PR sin relación no se tocan.
2. **`origin/main`.**

En cada fichero en conflicto:

| Fichero | Qué hace |
| --- | --- |
| Capturas (`__screenshots__`) | Toma las del otro lado; después se regeneran. |
| Catálogos i18n (`packages/i18n/locales/*.json`) | Une las claves de los dos lados con `merge-locale.mjs` (`joined keys`). Si los dos dan un texto distinto a la misma clave, para. |
| La versión del otro lado ya está en un commit propio de la rama (no alcanzable desde él) | Se queda con la de la rama: es la fusión con squash de la rama de abajo de una pila, que la rama ya tiene y mejoró. Lo dice `kept branch`. |
| Cualquier otro | Aborta esa fusión y para con `CONFLICTS`. |

Después, si la fusión cambió `docs/decisions/`, quita las filas repetidas (ver abajo), pasa `packages/ui-kit/test/decision-log.test.ts` en el worktree (necesita sus dependencias instaladas; `RIFT_DECISIONS_CHECK` cambia el comando) y para si falla. Por último, si la rama ya no añade nada a `main`, no la fusiona (`already in main`).

## Conflictos en el registro de decisiones

Los PR añaden filas al final de las mismas tablas de `docs/decisions/`. `.gitattributes` fusiona esos ficheros con `merge=union`: el `git merge origin/main` de `ship.sh` conserva las filas de los dos lados y no para. Los ADR (`docs/decisions/0*.md`) siguen con la fusión normal.

- Si los dos lados tienen la **misma fila** (por ejemplo, la rama trajo un commit que entró en `main` con squash), quedan las dos copias. Tras fusionar, `ship.sh` las quita con `dedupe-decisions.mjs` si tienen la misma fecha y título (la clave del test de guarda `packages/ui-kit/test/decision-log.test.ts`) y el mismo texto, salvo espacios o un punto final. Se queda con la primera y hace commit solo si quitó alguna (`dropped repeated decision rows`, #1460).
- Si los dos lados **cambian la misma fila** de forma distinta, también quedan las dos versiones, pero no se quita ninguna: `ship.sh` para (`decision rows differ`) y el log nombra las dos filas. Borra la que sobra y haz commit.
- GitHub no usa `merge=union`: puede decir que el PR tiene conflictos aunque la cola lo fusione sin problema.
- Si aun así para en esos ficheros (por ejemplo, con un git sin `.gitattributes`), desde la raíz del worktree:

```sh
python3 scripts/resolve-decisions.py
git diff docs/decisions/   # revisar las filas ADDED y CHANGED que imprime
git add docs/decisions/
```

El script también corrige los enlaces a planes que se movieron desde que se abrió la rama.

**Ramas abiertas antes de #658** (registro en un solo `README.md`): su `.gitattributes` no tiene `merge=union`, así que la fusión de `main` para en `docs/decisions/README.md`. No uses el script: devolvería las filas antiguas. Toma la versión de `main` (`git checkout --theirs docs/decisions/README.md`) y pasa a mano la fila nueva de la rama, ya con la forma del índice, al final de la tabla de su área.
