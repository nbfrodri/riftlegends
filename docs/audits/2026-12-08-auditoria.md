# Auditoría: todo el proyecto (08-12-2026)

Estado: hallazgos con issue (A1 a B6) o ya cubiertos (B7). Cuando se cierren todos, archivar en `docs/archive/audits/`.

- **Alcance:** `main` en `fb506179` (incluye #1155 y #1157). Monorepo entero, CI y documentación. Solo lectura.
- **Método:** lectura del código, `grep`, estado de los issues con `gh` y una prueba aislada de `career/sacking.ts` con Vitest (desde el worktree `riftlegends-943`, ver «No cubierto»). No se ejecutaron la suite completa, los E2E ni la calibración.
- **Auditoría anterior (28-11):** sus 10 hallazgos con issue están cerrados salvo #660, #661 y #663, que siguen abiertos. Lo que quedó «sin issue» sigue sin arreglar en parte (B6).

## Resumen

El proyecto está sano. El núcleo cumple sus reglas: no usa reloj, `Math.random`, DOM ni `fs`; tiene un solo módulo de más de 300 líneas, con su excepción declarada; los flujos de RNG están registrados. Los catálogos ES y EN tienen las mismas 1.676 claves. Las guardas visuales escanean de verdad y fallan si no encuentran ficheros. La seguridad de Electron está bien: hay `sandbox` y `contextIsolation`, se comprueba el marco en todos los canales, la navegación está bloqueada y la importación se lee como datos.

Lo importante:

1. **Despido por un fallo aislado** (latente): una primera temporada desastrosa, protegida por D10, deja la confianza a cero. Después, cualquier temporada algo floja despide como «repetido». El test de propiedad excluye justo ese caso.
2. **El host no responde cuando algo lanza una excepción**: con disco lleno al abrir una carrera que hay que migrar, o con `EBUSY` al borrar en Windows, el núcleo se cuelga 10 s o se reinicia y se pierden todas las sesiones.
3. **Los presupuestos de tamaño y de guardado no se comprueban**: el bench que los vigila solo corre con `RIFT_BENCH`, y ningún workflow define esa variable.
4. **El handoff y el plan general están desfasados**: dan por abiertos issues cerrados y una `SIM_VERSION` antigua.

| Gravedad | Hallazgos |
| --- | --- |
| Crítica | 0 |
| Alta | 1 |
| Media | 3 |
| Baja | 7 |

## Hallazgos

| Id | Gravedad | Área | Hallazgo | Evidencia | Impacto | Arreglo | Tamaño | Issue |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | Alta (latente) | core/career | Una temporada protegida cuenta para la confianza: tras una primera temporada con todo incumplido, una segunda con la mitad o menos incumplida despide como «repetido» | `packages/core/career/sacking.ts:73-81`, `handlers.ts:82-86`, test `sacking.test.ts:95-96` (`fc.pre(!grave(a))`, «A grave first season has already sacked the user», falso por D10) | Rompe la decisión «nunca por un fallo aislado» (T2). Reproducido: [0/3, 2/4] y [0/3, 3/5] dan confianza 0 y motivo `repeated`; 2/4 sola da 9.667. Se activará cuando la offseason llene `history` (hoy siempre `[]`, `career.ts:155`). Lo mismo con temporadas jugadas sin la opción antes de `career.enableSacking` | Que no entre en la ventana una temporada en la que la directiva no podía despedir (primera de la carrera o del club, u opción desactivada). Cambiar el test: modelar D10 en lugar de excluir el caso | S | #1159 |
| M1 | Media | core-host | Una excepción en el host nunca recibe respuesta | `apps/desktop/src/core-host/index.ts:16-19` (sin `catch`); disparadores: `core-host/career.ts:252` y `:258-261` (`refusalOf` y `throw` con errores de disco al abrir o al guardar la subida), `core-host/careers.ts:23-24` con `persistence/failure.ts:23-30` (sin `EBUSY`) | Con disco lleno al abrir una carrera que pide la copia `safety-migrate`, o con un fichero bloqueado al borrar o restaurar en Windows, main espera 10 s (`core-timeout`) y mata el núcleo, o el núcleo muere por el rechazo no gestionado (`core-restarted`). Se pierden todas las sesiones abiertas y no sale el diálogo «No se pudo guardar». Los datos en disco quedan bien | `catch` en `index.ts` que responde `internal-error` con el id y lo registra. En `load`, usar `saveFailure` como en `run` y responder `save-failed`. Añadir `EBUSY` a `failure.ts` | S | #1160 |
| M2 | Media | perf/CI | Los presupuestos de la carrera (64 MB al año, p95 de 50 ms por guardado) no se miden nunca | `apps/desktop/src/core-host/season-size.bench.test.ts:91` y `:111` (`skipIf(!RIFT_BENCH)`); `grep RIFT_BENCH .github` no encuentra nada | El registro dice «Lo comprueba `season-size.bench`», pero nada lo ejecuta. Desde la última medida se han añadido proyecciones (#731, #1155) y hechos de carrera; una regresión no avisa | Workflow programado (semanal y al cerrar fase) con `RIFT_BENCH=1` que ejecute los benches de `core-host`, `persistence` y `core`. No cambiar los límites | S | #1161 (relacionado con #982 y #429) |
| M3 | Media | docs | Handoff y plan general desfasados | `docs/handoffs/2026-12-06-fase35-y-cierre-fases4-5.md`: pendientes #1073, #1074, #1075, #773 y #764 (cerrados); `SIM_VERSION` 31 (el código tiene 32, `packages/core/version.ts:9`); issues de la Fase 6 «por crear» (existen #1100 a #1105); intermitentes #961 y #963 (cerrados). `docs/plans/00-plan-general.md:79` dice «paso 0 hecho», pero #1115 (paso 1), #1113 y #1114 están cerrados; `:141` da por abiertos #773 y #1075 | `session-context.sh` imprime el handoff al empezar cada sesión, así que los agentes arrancan con un estado falso | Actualizar las dos tablas o archivar el handoff | S | #1162 |
| B1 | Baja | persistence | Restaurar una copia renombra el fichero sin `fsync` | `packages/persistence/backups.ts:167-175` (`copyFileSync` y `renameSync`, sin pasar por `writeAtomic`) | Un corte de luz justo después de restaurar puede dejar la carrera vacía o a medias. La copia `safety` sí está sincronizada, así que se puede recuperar. Contradice la decisión de escritura atómica común (#973) | Escribir el `.part` con `fsync` antes del renombrado, o reutilizar el helper de `atomic.ts` | S | #1163 |
| B2 | Baja | persistence | Quedan temporales huérfanos de las copias mensuales al salir | `packages/persistence/atomic.ts:52-57` (temporal `.month-AAAA-MM.sqlite.<hex>.tmp`), `store.ts:65` (la copia sigue aunque se cierre la carrera), `apps/desktop/src/main/core-bridge.ts:133-137` (mata el núcleo en cuanto responde a `close`), `library.ts:440-448` (solo limpia `<id>.sqlite.part`) | Salir durante una copia deja un fichero del tamaño de la carrera en `backups/<id>/` hasta que se borra la carrera | Que `removeLeftovers` borre esos temporales al arrancar, o que `close` espere a `backedUp()` dentro de su plazo | S | #1164 |
| B3 | Baja | persistence/core | La copia del contenido no se valida al abrir ni al importar | `packages/core/career/saved-career.ts:95` (`readState(saved.content) as SeasonContent`); `checkSavedCareer` (`packages/contracts/saved-career.ts:125-140`) solo valida el estado y las series | Un `.rlcareer` con JSON válido pero contenido mal formado pasa la importación y falla al jugar (excepción, M1) o da `NaN` en la simulación. La decisión #966 cubre el estado y las series, pero no el contenido | Esquema Zod del contenido de la carrera, aplicado en `readSaved` (`career-damaged` o `career-invalid`) | M | #1165 |
| B4 | Baja | perf | Cada consulta de carrera lee y valida todas las proyecciones | `apps/desktop/src/core-host/career.ts:115-117`, `:143` y `:162` llaman a `store.projections()`, que lee las cuatro tablas enteras con Zod (`packages/persistence/projections.ts:291`) | `career.headToHead`, `career.playerRecords` y `career.trajectory` cuestan más con cada temporada (filas jugador × campeón × año). Sin medir | Consultas por tabla con `WHERE` (año y equipos, jugadores, trayectoria) | S | #1166 (relacionado con #982) |
| B5 | Baja | seguridad/tests | La CSP y el E2E T3 nombran un esquema que no existe | `apps/desktop/src/renderer/index.html:5` y `apps/desktop/test/csp.test.ts:23` (`rl-asset:`); `apps/desktop/e2e/launch.spec.ts:149` filtra `rl-asset:`; el esquema real es `rift-asset` (`apps/desktop/src/main/assets/protocol.ts:9`) | La CSP permite un esquema sin uso. T3 marcaría como petición externa una imagen de la caché propia, así que solo pasa porque la pantalla de inicio no pide ninguna | Quitar `rl-asset:` de la CSP y de su test, y aceptar `rift-asset:` en T3 | S | #1167 |
| B6 | Baja | arquitectura | Pendientes de la auditoría del 28-11 que siguen sin issue: el pipeline importa internos del núcleo, `match` depende de `ai/content-index` y hay un ciclo `ai` ↔ `draft` | `tools/data-pipeline/league-format-check.ts:2-3`, `international-check.ts:6-7`; `packages/core/match/state.ts:9`, `match/mental.ts:10`; `ai/context.ts` y `ai/lookahead.ts` importan `../draft/`, y `draft/ai-turn.ts` y `draft/options.ts` importan `../ai/` | Acoplamiento que Knip y las guardas de capas no ven | Mover `content-index` a un módulo común; exportar lo que usa el pipeline desde el `index` del núcleo | M | #1168 |
| B7 | Baja | tests | Stryker no se ejecuta desde el 22-11, aunque las Fases 4 y 5 están casi cerradas | `gh run list --workflow mutation.yml`: última ejecución el 22-11 | La regla dice que se ejecuta al cerrar cada fase; no se sabe la cobertura de mutación de `career` ni de `persistence` | Ejecutarlo al cerrar las Fases 4 y 5 | S | #974 y #670 |

## Issues propuestos

### A1 (#1159)

- **Título:** `fix(career): keep seasons the board could not sack from emptying the trust`
- **Labels:** `type:bug`, `area:career`
- **Milestone:** Fase 6 — Jugadores, mercado y temporadas

```md
### Plan
docs/plans/14-carrera.md (§6, T2 y D10)

### Objetivo
Una temporada en la que la directiva no podía despedir (la primera de la carrera o del club, o jugada sin la opción) no deja la confianza a cero para la siguiente. Hoy `boardTrust` toma las dos últimas temporadas sin mirar eso, y una primera temporada con todo incumplido hace que una segunda con la mitad incumplida despida como «repetido» ([0/3, 2/4] y [0/3, 3/5] dan confianza 0).

### Test que la cierra
`sacking.test.ts` y `career-sacking.test.ts`: la propiedad de T2 sin `fc.pre(!grave(a))`, con la primera temporada protegida. Con una temporada protegida, el despido solo llega si la temporada siguiente es grave. Rojo hoy con [0/3, 2/4].

### Notas y dependencias
Es latente: `history` siempre está vacío hasta que la offseason cierre temporadas (#1101, #1102). Conviene arreglarlo antes. El medidor de Inicio (T4) también mostraría 0 en toda la segunda temporada.
```

### M1 (#1160)

- **Título:** `fix(core-host): answer every request when a handler throws`
- **Labels:** `type:bug`, `area:persistence`
- **Milestone:** Fase 5 — Carrera v1

```md
### Plan
Arreglo pequeño, sin plan. Relacionado con el plan 28 (G2, «No se pudo guardar»).

### Objetivo
El núcleo responde a cada mensaje aunque algo lance una excepción. Hoy `core-host/index.ts` no captura el rechazo de `host.handle`: main espera 10 s y mata el núcleo, o el proceso muere, y se pierden todas las sesiones. Casos reales: disco lleno al abrir una carrera que hay que migrar (`career.ts`, `load` vuelve a lanzar con `refusalOf`) y `EBUSY` al borrar o restaurar en Windows (`failure.ts` no lo conoce).

### Test que la cierra
- `host`: un módulo que lanza responde `{ ok: false }` con el mismo id, y el siguiente mensaje se atiende.
- `career.load` con la copia o el guardado fallando por disco responde `save-failed` con el motivo.
- `saveFailure` traduce `EBUSY`.

### Notas y dependencias
No cambia el contrato si se usa un código de error que ya exista. Registrar la pila en el log del núcleo.
```

### M2 (#1161)

- **Título:** `ci: run the career size and save budget benches on a schedule`
- **Labels:** `type:chore`, `area:infra`
- **Milestone:** Mantenimiento

```md
### Plan
docs/plans/13-persistencia.md (§7, medidas de #720)

### Objetivo
Los presupuestos del registro (64 MB al año real, p95 de 50 ms por guardado) se comprueban solos. Hoy los benches solo corren con `RIFT_BENCH` y ningún workflow define esa variable.

### Test que la cierra
Un workflow `bench.yml` (programado cada semana y con `workflow_dispatch`) con `RIFT_BENCH=1` ejecuta `season-size.bench`, `library.bench`, `backups.bench` y `season-year.bench`, y falla si se pasan los límites. Primera ejecución en verde o con el fallo diagnosticado.

### Notas y dependencias
Los límites no cambian. Relacionado con #982 y #429.
```

### M3 (#1162)

- **Título:** `docs: refresh the 06-12 handoff and the phase status in the general plan`
- **Labels:** `type:docs`, `area:infra`
- **Milestone:** Mantenimiento

```md
### Plan
docs/plans/00-plan-general.md

### Objetivo
El handoff y el plan general dicen el estado real: #1073, #1074, #1075, #773 y #764 están cerrados; `SIM_VERSION` es 32; los issues de la Fase 6 existen (#1100 a #1105); #961 y #963 están cerrados; en la Fase 3.5 están hechos el paso 1 (#1115), #1113 y #1114.

### Test que la cierra
`scripts/session-context.sh` no muestra issues cerrados como pendientes. Comprobación a mano con `gh issue view`.

### Notas y dependencias
Si el handoff ya no aporta nada, archivarlo.
```

### B1 (#1163)

- **Título:** `fix(persistence): sync a restored copy before it replaces the career`
- **Labels:** `type:bug`, `area:persistence`
- **Milestone:** Fase 5 — Carrera v1

```md
### Plan
docs/plans/28-gestor-de-carreras.md (B4)

### Objetivo
Restaurar una copia escribe el fichero entero y lo sincroniza antes de renombrarlo, como el resto de escrituras (#973). Hoy `restoreCopy` usa `copyFileSync` y `renameSync` sin `fsync`.

### Test que la cierra
`restore.test.ts`: el `.part` se sincroniza antes del renombrado (espía sobre el helper o sobre `fsync`), y un fallo al sincronizar deja la carrera como estaba.

### Notas y dependencias
Reutilizar `atomic.ts` si encaja con el nombre `<id>.sqlite.part` que limpia `removeLeftovers`.
```

### B2 (#1164)

- **Título:** `fix(persistence): remove copy temporaries a killed core left behind`
- **Labels:** `type:bug`, `area:persistence`
- **Milestone:** Fase 5 — Carrera v1

```md
### Plan
docs/plans/28-gestor-de-carreras.md (B1 y G3)

### Objetivo
Salir de la app mientras se escribe una copia mensual no deja ficheros temporales del tamaño de la carrera en `backups/<id>/`. Hoy main mata el núcleo en cuanto responde a `close`, y `removeLeftovers` solo limpia `<id>.sqlite.part`.

### Test que la cierra
`library.test.ts`: un `.month-AAAA-MM.sqlite.<hex>.tmp` en `backups/<id>/` desaparece al crear la biblioteca, y un fichero del usuario con otro nombre se queda.

### Notas y dependencias
Otra opción: que `close` espere a `backedUp()` dentro de su plazo de 10 s.
```

### B3 (#1165)

- **Título:** `fix(persistence): validate a career's content copy on open and import`
- **Labels:** `type:bug`, `area:persistence`
- **Milestone:** Fase 5 — Carrera v1

```md
### Plan
docs/plans/13-persistencia.md (#966)

### Objetivo
Al abrir o importar una carrera, la copia del contenido se valida con Zod como el estado y las series. Hoy `readCareer` la convierte con `as SeasonContent`.

### Test que la cierra
`transfer.test.ts` del host: un `.rlcareer` con el contenido mal formado (por ejemplo, un jugador sin atributos) da `career-invalid` al importar y `career-damaged` al abrir.

### Notas y dependencias
Cuidar el coste: el contenido real es grande. Medir la validación con el bench de M2.
```

### B4 (#1166)

- **Título:** `perf(core-host): read only the projection rows a career query needs`
- **Labels:** `type:task`, `area:persistence`
- **Milestone:** Fase 5 — Carrera v1

```md
### Plan
docs/plans/13-persistencia.md (#731)

### Objetivo
`career.headToHead`, `career.playerRecords` y `career.trajectory` leen solo sus filas. Hoy cada una lee y valida las cuatro tablas de proyecciones enteras.

### Test que la cierra
Mismas respuestas que ahora en `career-player-records.test.ts`, `career-trajectory.test.ts` y los tests de head-to-head. Un test de `persistence` comprueba que la consulta de un par de equipos no lee filas de jugadores.

### Notas y dependencias
Medir antes y después con una carrera de varias temporadas (#982).
```

### B5 (#1167)

- **Título:** `fix(desktop): name the real asset scheme in the CSP and the offline E2E`
- **Labels:** `type:bug`, `area:infra`
- **Milestone:** Mantenimiento

```md
### Plan
Arreglo pequeño, sin plan.

### Objetivo
La CSP solo permite los esquemas que existen (`rift-asset:`), y el E2E T3 acepta las imágenes de la caché propia. Hoy ambos nombran `rl-asset:`, que no está registrado.

### Test que la cierra
`csp.test.ts` sin `rl-asset:`. T3 de `launch.spec.ts` filtra `rift-asset:` y pasa con una imagen de la caché cargada.

### Notas y dependencias
Ninguna.
```

### B6 (#1168)

- **Título:** `refactor(core): break the ai and draft import cycle and export what the pipeline uses`
- **Labels:** `type:chore`, `area:core`
- **Milestone:** Mantenimiento

```md
### Plan
Auditoría del 28-11 (docs/audits/2026-11-28-improvement-proyecto.md, «Más hallazgos»).

### Objetivo
`match` no depende de `ai`; `ai` y `draft` no se importan en ciclo; el pipeline usa el núcleo por su `index` y no por rutas internas.

### Test que la cierra
Una guarda en `packages/core/test` que falla con un ciclo entre carpetas del núcleo y con imports de `match` a `ai`. Otra en `tools/data-pipeline` que solo permite importar `packages/core/index`.

### Notas y dependencias
Sin cambios de comportamiento: los goldens no cambian.
```

## No cubierto

- **`node_modules` del repo principal roto:** `node_modules/vitest` apunta a `~/.cache/rift-tmp/wt-pre1144/…`, que ya no existe, así que `pnpm vitest` falla en `/home/phobos/Projects/riftlegends`. La prueba de A1 se ejecutó desde `riftlegends-943`, que tiene `sacking.ts` igual que `main`.
- No se ejecutaron la suite, los E2E, la calibración ni Stryker. No se midieron tiempos (B4 está sin medir).
- Del pipeline de datos solo se revisaron sus imports del núcleo.
- La accesibilidad se revisó solo a través de las guardas existentes, no en la app.
