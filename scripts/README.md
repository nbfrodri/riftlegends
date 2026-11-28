# Scripts

Herramientas del proceso. Se ejecutan desde la copia principal del repositorio, no desde un worktree, porque `ship.sh` borra el worktree del PR al fusionarlo.

| Script | Qué hace |
| --- | --- |
| `session-context.sh` | Muestra el contexto de una sesión nueva: rama, worktrees, handoffs abiertos de `docs/handoffs/` e issues asignados. En Claude Code lo lanza el hook `SessionStart`. |
| `queue.sh` | Cola de fusión: espera a que termine un proceso y fusiona varios PR en orden con `ship.sh`. Para en el primer fallo. |
| `ship.sh` | Fusiona un PR: trae `origin/main` a la rama (merge, sin rebase), regenera las capturas visuales en el CI, espera el CI del PR, fusiona con squash, borra worktree y rama, y comprueba el CI de `main` en el commit fusionado. |
| `resolve-decisions.py` | Respaldo para los conflictos del registro de decisiones (`docs/decisions/*.md`): conserva las filas de `main` y vuelve a poner las que añadió o cambió la rama, en su sitio. |

Los archivos temporales van a `$RIFT_TMP` (por defecto `~/.cache/rift-tmp`).

## Fusionar

Solo PR con el visto bueno del usuario.

```sh
scripts/queue.sh 0 "670 feat/123-slug ../riftlegends-123" "671 fix/124-slug ../riftlegends-124" \
  > ~/.cache/rift-tmp/queue-670.log 2>&1 &
```

- El primer argumento es el PID al que esperar (`0`, ninguno). Sirve para encadenar una cola nueva detrás de otra en marcha: se pasa el PID de la anterior.
- Cada PR va entre comillas: número, rama y ruta del worktree.
- Una sola cola a la vez: dos colas en paralelo se pisan `main`.

## Leer el log

```sh
grep -E "^[0-9]+ (MERGED|main|CI|CONFL|NOT|baselines)|STOP|ALL-DONE" ~/.cache/rift-tmp/queue-670.log
```

| Línea | Significado |
| --- | --- |
| `670 changed captures: …` | Capturas que cambiaron al regenerarlas; abrirlas si no se esperaban. |
| `670 MERGED` | Fusionado. |
| `670 main CI success (RUN)` | El CI de `main` pasó en ese commit. Con otro resultado, la cola para: revisar el run. |
| `670 CI FAIL` | Falla un check del PR; debajo, cuáles. |
| `670 baselines failed RUN` | Falló la regeneración de capturas. |
| `670 NOT MERGED` | No se pudo fusionar (normalmente `main` se movió); el worktree se conserva. |
| `670 CONFLICTS: ficheros` | La fusión de `main` choca fuera de las capturas. |
| `STOP at …` | La cola paró en ese PR; los siguientes no se fusionaron. |
| `ALL-DONE` | Fusionados todos. |

Las líneas `hint:` de `gh` se pueden ignorar.

## Ante `CONFLICTS` o `STOP`

1. Ir al worktree del PR y fusionar `origin/main` a mano (`git fetch && git merge origin/main`).
2. Resolver los conflictos, pasar `verify` y hacer commit. Las capturas en conflicto no hace falta resolverlas: `ship.sh` toma las de `main` y las regenera.
3. Volver a encolar ese PR y los que quedaron detrás, en una cola nueva y con otro nombre de log (`queue-670b.log`).

Si el fallo es del CI (`CI FAIL` o `main CI failure`), diagnosticarlo antes de reencolar; nunca relajar un test para que pase.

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
