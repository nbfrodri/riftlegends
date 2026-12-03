# Scripts

Herramientas del proceso. Se ejecutan desde la copia principal del repositorio, no desde un worktree, porque `ship.sh` borra el worktree del PR al fusionarlo.

| Script | Qué hace |
| --- | --- |
| `session-context.sh` | Muestra el contexto de una sesión nueva: rama, worktrees, handoffs abiertos de `docs/handoffs/` e issues asignados. En Claude Code lo lanza el hook `SessionStart`. |
| `queue.sh` | Cola de fusión: espera a que termine un proceso y fusiona varios PR en orden con `ship.sh`. Para en el primer fallo o si el CI de `main` de un PR ya fusionado salió rojo; al final espera al CI de `main` de todos. |
| `ship.sh` | Fusiona un PR: trae `origin/main` a la rama (merge, sin rebase), regenera las capturas visuales en el CI, espera el CI del PR, fusiona con squash, borra worktree y rama, y comprueba en segundo plano el CI de `main` en el commit fusionado. |
| `resolve-decisions.py` | Respaldo para los conflictos del registro de decisiones (`docs/decisions/*.md`): conserva las filas de `main` y vuelve a poner las que añadió o cambió la rama, en su sitio. |

Los archivos temporales van a `$RIFT_TMP` (por defecto `~/.cache/rift-tmp`). Los tests de `ship.sh` y `queue.sh` están en [`test/queue.test.ts`](test/queue.test.ts): usan repos git reales y un `gh` simulado ([`test/fake-gh.sh`](test/fake-gh.sh)).

## Fusionar

Solo PR con el visto bueno del usuario.

```sh
scripts/queue.sh 0 "670 feat/123-slug ../riftlegends-123" "671 fix/124-slug ../riftlegends-124" \
  > ~/.cache/rift-tmp/queue-670.log 2>&1 &
```

- El primer argumento es el PID al que esperar (`0`, ninguno). Sirve para encadenar una cola nueva detrás de otra en marcha: se pasa el PID de la anterior.
- Cada PR va entre comillas: número, rama y ruta del worktree.
- Una sola cola a la vez: dos colas en paralelo se pisan `main`.
- **Ramas apiladas** (una rama creada desde otra aún sin fusionar): se encolan detrás de la de abajo. Al traer `main`, `ship.sh` resuelve solo los conflictos de la fusión con squash de la rama de abajo (ver [Conflictos al traer `main`](#conflictos-al-traer-main)).

### Qué hace `ship.sh` cuando GitHub tarda

| Situación | Qué hace |
| --- | --- |
| El run de capturas no sale en la lista | Toma su id de la salida de `gh workflow run`. Si no viene, busca el run nuevo de la rama (no el de antes) cada 15 s durante 30 min; si no aparece, para con `no captures run`. |
| El PR no tiene checks del CI | Los espera 5 min. Si no llegan, sube un commit vacío (`ci: retrigger checks`) y espera otros 5 min; si siguen sin llegar, para con `no CI checks`. |
| El CI de `main` tras fusionar | Lo comprueba en segundo plano y deja el resultado en `$RIFT_TMP/mainci-PR.status`. Si el run no aparece en 30 min, el resultado es `missing`. |

## Leer el log

```sh
grep -E "^[0-9]+ (MERGED|main|CI|CONFL|NOT|baselines|no|kept)|STOP|ALL-DONE" ~/.cache/rift-tmp/queue-670.log
```

| Línea | Significado |
| --- | --- |
| `670 changed captures: …` | Capturas que cambiaron al regenerarlas; abrirlas si no se esperaban. |
| `670 MERGED` | Fusionado. |
| `670 main CI checked in background` | Fusionado; el CI de `main` se comprueba en segundo plano. |
| `670 main CI success (RUN)` | El CI de `main` pasó en ese commit. Sale antes del siguiente PR si fue rojo, o al final. Con otro resultado (`failure`, `cancelled`, `missing`), la cola para: revisar el run. |
| `670 CI FAIL` | Falla un check del PR; debajo, cuáles. |
| `670 kept branch: fichero` | Conflicto resuelto con la versión de la rama (rama apilada). |
| `670 baselines failed RUN` | Falló la regeneración de capturas. |
| `670 no captures run …` | El run de capturas no apareció en 30 min. Reencolar. |
| `670 no CI checks: pushed an empty commit` | GitHub no lanzó los checks; se relanzaron con un commit vacío. |
| `670 no CI checks after the empty commit` | Tampoco con el commit vacío: mirar el estado de GitHub Actions y reencolar. |
| `670 NOT MERGED` | No se pudo fusionar (normalmente `main` se movió); el worktree se conserva. |
| `670 CONFLICTS: ficheros` | La fusión de `main` choca fuera de las capturas y `ship.sh` no la puede resolver sola. |
| `STOP at …` / `STOP before …` | La cola paró en ese PR (o antes de él, por un CI de `main` rojo); los siguientes no se fusionaron. |
| `ALL-DONE` | Fusionados todos. |

Las líneas `hint:` de `gh` se pueden ignorar.

## Ante `CONFLICTS` o `STOP`

1. Ir al worktree del PR y fusionar `origin/main` a mano (`git fetch && git merge origin/main`).
2. Resolver los conflictos, pasar `verify` y hacer commit. Las capturas en conflicto no hace falta resolverlas: `ship.sh` toma las de `main` y las regenera.
3. Volver a encolar ese PR y los que quedaron detrás, en una cola nueva y con otro nombre de log (`queue-670b.log`).

Si el fallo es del CI (`CI FAIL` o `main CI failure`), diagnosticarlo antes de reencolar; nunca relajar un test para que pase.

## Conflictos al traer `main`

`ship.sh` fusiona `origin/main` en la rama con rerere desactivado (no repite resoluciones grabadas). En cada fichero en conflicto:

| Fichero | Qué hace |
| --- | --- |
| Capturas (`__screenshots__`) | Toma las de `main`; después se regeneran. |
| La versión de `main` ya está en un commit propio de la rama (no alcanzable desde `main`) | Se queda con la de la rama: es la fusión con squash de la rama de abajo de una pila, que la rama ya tiene y mejoró. Lo dice `kept branch`. |
| Cualquier otro | Aborta la fusión y para con `CONFLICTS`. |

## Conflictos en el registro de decisiones

Los PR añaden filas al final de las mismas tablas de `docs/decisions/`. `.gitattributes` fusiona esos ficheros con `merge=union`: el `git merge origin/main` de `ship.sh` conserva las filas de los dos lados y no para. Los ADR (`docs/decisions/0*.md`) siguen con la fusión normal.

- Si dos PR cambian la **misma fila**, quedan las dos versiones. El test de guarda `packages/ui-kit/test/decision-log.test.ts` las detecta como fila repetida: borra la que sobra.
- GitHub no usa `merge=union`: puede decir que el PR tiene conflictos aunque la cola lo fusione sin problema.
- Si aun así para en esos ficheros (por ejemplo, con un git sin `.gitattributes`), desde la raíz del worktree:

```sh
python3 scripts/resolve-decisions.py
git diff docs/decisions/   # revisar las filas ADDED y CHANGED que imprime
git add docs/decisions/
```

El script también corrige los enlaces a planes que se movieron desde que se abrió la rama.

**Ramas abiertas antes de #658** (registro en un solo `README.md`): su `.gitattributes` no tiene `merge=union`, así que la fusión de `main` para en `docs/decisions/README.md`. No uses el script: devolvería las filas antiguas. Toma la versión de `main` (`git checkout --theirs docs/decisions/README.md`) y pasa a mano la fila nueva de la rama, ya con la forma del índice, al final de la tabla de su área.
