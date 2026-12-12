# Auditoría: tolerancia a cortes en las escrituras a disco (10-12-2026)

Estado: hallazgos con issue (#1360 a #1367). Cuando se cierren, archivar en `docs/archive/audits/`.

- **Alcance:** `main` en `c626ee1a`. Todo lo que escribe en disco: carreras SQLite, copias, exportar e importar, ajustes de main, `localStorage` y la caché de assets. No hay `electron-updater` ni ficheros de log propios (los errores van a `console.error`).
- **Escenarios:** proceso cerrado o matado, corte de luz, disco lleno, sin permiso y red caída a mitad de una descarga.
- **Método:** lectura del código y de sus tests, en solo lectura. Una prueba desechable de la caché (no commiteada) confirmó A1. No se ejecutaron la suite completa ni los E2E.

## Resumen

**Las carreras están bien protegidas.** Cada guardado es una transacción en WAL con `synchronous = FULL`. Crear, migrar, copiar, restaurar, exportar e importar escriben aparte y renombran ya sincronizado. Un test de propiedades corta el proceso antes de cada escritura (#975) y comprueba que la carrera queda entera o no existe.

**El punto débil es la caché de assets.** Su verificación es de todo o nada: un solo fichero opcional dañado deja la app sin abrir sin conexión (A1). Las fotos y los logos pierden su progreso si se cierra la app a mitad (M2), y una conexión lenta nunca acaba los ficheros grandes (M3).

| Gravedad | Hallazgos |
| --- | --- |
| Alta | 1 |
| Media | 3 |
| Baja | 4 |

## Hallazgos

| Id | Gravedad | Escritor | Escenario | Evidencia | Issue |
| --- | --- | --- | --- | --- | --- |
| A1 | Alta | Catálogo de campeones | Un tile, splash, icono de definitiva o minimapa dañado o ausente invalida el catálogo entero. Sin red, la app no abre y pide «Conéctate una vez…»; con red, lo descarga todo otra vez. Probado: tile sobrescrito y arranque sin red, `{ state: "missing" }` | `main/assets/store.ts:100-123`, `renderer/assets/startup-gate.tsx:53-79` | #1360 |
| M1 | Media | Rehacer la versión activa | `rm` de la carpeta activa y después `rename` de staging. Un corte en medio deja `current.json` apuntando a nada; sin red, la app no abre | `main/assets/store.ts:295-296` | #1361 |
| M2 | Media | Fotos y logos | El manifiesto solo se escribe al final. Si se cierra la app antes, el siguiente arranque borra y vuelve a bajar lo ya descargado (323 fotos, unos 140 MB) | `main/assets/riot-images.ts:213-233` | #1362 |
| M3 | Media | Descargas | El plazo de 15 s cubre la respuesta entera, no la inactividad. Fotos, logos y sonidos borran su `.part` y no reanudan. Con una conexión lenta, un fichero grande nunca acaba | `main/assets/transport.ts:90`, `riot-images.ts:213-221`, `sounds.ts:138-143` | #1363 |
| B1 | Baja | Caché, errores de disco | Disco lleno o sin permiso al bajar el catálogo: el motivo se pierde y la pantalla pide conexión | `main/assets/ipc.ts:8-10`, `catalog-sync.ts:248-255` | #1364 |
| B2 | Baja | Renombrados de persistencia | Sin `fsync` de la carpeta tras renombrar. Importar renombra sin el reintento de Windows. Un corte de luz justo después puede deshacer crear, importar o restaurar (la carrera sigue entera) | `persistence/atomic.ts:60-68`, `library.ts:453` | #1365 |
| B3 | Baja | Restos de un corte | Temporal de los ajustes en `userData`, temporales de exportar (uno sin comprimir) en la carpeta del usuario y copias de una carrera borrada a medias. Nadie los barre | `main/settings.ts:41-45`, `persistence/transfer.ts:46-79`, `library.ts:369-377` | #1366 |
| B4 | Baja | Copias mensuales | Si fallan (disco lleno), solo se registra en consola; el jugador cree tener copias | `core-host/host.ts:286`, `persistence/library.ts:211-212` | #1367 |
| — | En curso | `addMinimap` | Escribe en el catálogo activo antes que el manifiesto; un corte desajusta los digests. Lo arregla #1345 (#1310) | `main/assets/store.ts:306-325` | #1345 |

## Inventario de escritores

Rutas relativas a `packages/` o a `apps/desktop/src/`. «Tras un corte» resume qué deja el proceso muerto en cualquier paso.

### Carreras (`persistence`)

| Escritor | Tras un corte | `fsync` | Temporales | Lectores validan | Test que lo prueba | Riesgo |
| --- | --- | --- | --- | --- | --- | --- |
| Guardar un comando (`store.ts:155-164`, 288-291) | Último COMMIT | WAL + `FULL` | No usa | Zod al cargar (`CareerUnreadable`), #966 | `close.test.ts` «reopens at the last COMMIT when the process died in the middle of a command»; `transaction.test.ts` | Bajo |
| Crear (`library.ts:315-337`) | Entera o ausente | `finish` | `<id>.sqlite.part`, barrido al arrancar | `quick_check` + `readMeta` | `create-crash.test.ts`; `crash.test.ts` «lists no damaged career when it dies while creating» | Bajo (B2) |
| Migrar (`store.ts:250-277`) | Esquema anterior | Transacción | No usa | `CareerTooNew` | `crash-migrate.test.ts`; `migrations.test.ts` «leaves the file as it was when a migration fails» | Bajo |
| Subir `sim_version` (`career.load`) | Copia `safety-migrate` antes | `VACUUM INTO` + `finish` | Atómico | Igual | `backups.test.ts` «leaves the career as it was and its copy when the migration fails»; `core-host/career-upgrade.test.ts` | Bajo |
| Proyecciones (`projections.ts:268-288`) | Se rehacen al abrir | Transacción | No usa | Zod | `projections.test.ts` «do not depend on the batch: the club survives a cut right after career.created» | Bajo |
| Cerrar al salir (`main/core-bridge.ts:133-137`, 160-171) | Checkpoint o WAL intacto | `TRUNCATE` | — | — | `core-bridge.test.ts` «holds the quit until the core has closed, then quits once» | Bajo |
| Disco lleno o sin permiso al guardar (`failure.ts`) | Sesión en el último guardado | — | — | — | `save-failure.test.ts` «answers save-failed, keeps the saved session and is retried by the next command» | Bajo |
| Copia mensual (`backups.ts:38-81`) | Copia vieja o ninguna | `writeAtomic` | Únicos, barridos (#1164) | `copiesIn` lee `meta` | `backups.test.ts` «keeps the command when a copy fails, leaves no half copy and reports it» | Bajo (B4) |
| Copia `safety` y restaurar (`backups.ts:94-104`, 151-172) | Carrera anterior o la copia | `writeAtomic` | Únicos | `quick_check` antes de reemplazar | `restore-sync.test.ts`; `restore.test.ts` «refuses a copy that fails its check and keeps the career» | Bajo (B2) |
| Borrar (`library.ts:369-377`) | Carrera borrada y copias huérfanas | — | — | — | `library.test.ts` «deletes the file, its journals and its backups, and nothing else» (sin corte) | Bajo (B3) |
| Exportar (`transfer.ts:45-80`) | Fichero del usuario intacto | `writeAtomic` | Únicos, pero no se barren | — | `transfer.test.ts`; `crash.test.ts` (operación `export`) | Bajo (B3) |
| Importar (`library.ts:414-458`, `transfer.ts:88-141`) | Ninguna carrera nueva | `fsync` de la copia y checkpoint | `<id>.sqlite.part`, barrido | Cabecera, `quick_check`, esquema exacto, Zod | `crash.test.ts` (operación `import`); `transfer.test.ts` | Bajo (B2) |
| `setMeta` (`meta.ts:100-112`) | Valor anterior | `synchronous = FULL` | No usa | `readMeta` | Cubierto por `crash.test.ts` (`reopen`) | Bajo |

### Main y renderer

| Escritor | Tras un corte | `fsync` | Temporales | Lectores validan | Test | Riesgo |
| --- | --- | --- | --- | --- | --- | --- |
| `settings.json` (`main/settings.ts:41-45`) | Fichero anterior | `writeAtomic` | Únicos, no se barren | Zod; dañado da los valores por defecto | `test/main-settings.test.ts` «ignores %s and uses the defaults», «writes through a temporary file and leaves only settings.json» | Bajo (B3) |
| `localStorage` `riftlegends.*` (`renderer/settings/stored-setting.ts:47-58`, `draft/board/ai-decision-panel.tsx:39-45`) | Lo gestiona Chromium | — | — | `parse` con valor por defecto; `try` en lectura y escritura | `test/stored-setting.test.tsx` «a stored value that is not valid gives the fallback» | Bajo |

### Caché de assets (`main/assets`)

| Escritor | Tras un corte | `fsync` | Temporales | Lectores validan | Test | Riesgo |
| --- | --- | --- | --- | --- | --- | --- |
| Descarga (`download.ts`) | `.part` con checkpoint; se reanuda con ETag | Fichero y checkpoint | Nombre fijo por fichero, bajo bloqueo | Tamaño, SHA-256 y firma | `cache-tiles.test.ts` «A3 resumes an interrupted tile without fetching the champion data again» | Medio (M3) |
| `writeJson` (`disk.ts:132-148`) | JSON anterior | Sí | `<ruta>.tmp` fijo, se borra en la siguiente | `readJson` tolera JSON dañado | Indirecto | Bajo |
| Nueva versión en staging (`store.ts:195-299`) | Staging a medias; la versión activa sigue | Ficheros, manifiesto y carpeta raíz | `staging-<v>`, podado | `verifyCatalog` | `cache.test.ts` «D2 keeps the previous cache when a new version is incomplete» | Bajo |
| Rehacer la versión activa (`store.ts:295-296`) | Puede quedar sin versión activa | — | — | — | Ninguno | Medio (M1) |
| `addMinimap`, `addUltimates` (`store.ts:306-357`) | Manifiesto anterior | Manifiesto y carpeta, no las subcarpetas | — | `verifyCatalog`, todo o nada | `cache-ult-icons.test.ts`, `cache-minimap.test.ts` (sin corte) | Alto (A1, #1345) |
| `current.json` (`store.ts:438-444`) | Puntero anterior | Sí, y carpeta | — | `isVersion` | `cache.test.ts` «D2 still opens the previous cache offline if activation fails» | Bajo |
| Borrar la caché (`store.ts:162-187`, `cache.ts:56-89`) | Manifiesto primero; quedan ficheros sin listar | Sí | — | Igual | `cache-clear.test.ts` (C3) | Bajo |
| Fotos y logos (`riot-images.ts:170-235`) | Pierde el progreso de la sesión | Ficheros; manifiesto al final | Borra `.part` | Hash por imagen | `cache-photos.test.ts`, `cache-logos.test.ts` (sin corte) | Medio (M2, M3) |
| Sonidos (`sounds.ts:117-152`) | Cada sonido entero o ausente | Sí | Borra `.part` | Hash por sonido | `sounds.test.ts` | Bajo (M3) |
| Bloqueos (`sync-lock.ts`) | Bloqueo de un proceso muerto | — | Carpetas únicas | PID vivo o antigüedad > 1 h | `cache-locks.test.ts` «D0 reclaims a cache lock left by a dead process» | Bajo |

## Lo que ya está bien cubierto

- **Escritura atómica común** (`persistence/atomic.ts`, #973): temporal propio con `wx`, `fsync`, renombrado con reintento en Windows y borrado solo de lo suyo. Tests: `atomic.test.ts` y `atomic-rename-retry.test.ts`. Solo `library.ts:453` (importar) y `main/assets/disk.ts` (caché, con su propio `fsync`) renombran por su cuenta.
- **Corte del proceso en cada escritura** (#975): `crash.test.ts` combina guardar, reabrir, exportar, restaurar e importar, y comprueba cada imagen del disco tras `removeLeftovers`.
- **Datos dañados dan un estado claro**: carrera dañada en la lista (`career-damaged`), importación rechazada (`career-invalid`), ajustes y `localStorage` con valores por defecto, cada imagen verificada por hash.
- **Disco lleno al guardar** (#811, #1160): `save-failed` con el motivo, la sesión sigue y nada cuelga el núcleo.

## No cubierto

- **Corte de luz real.** `crash.test.ts` copia el disco tal como lo ve el proceso, así que modela un proceso matado, no datos sin `fsync` perdidos. B2 es lo único que depende de eso en las carreras.
- **Borrar una carrera** no entra en las operaciones de `crash.test.ts`.
- **Herramientas de desarrollo** (`tools/data-pipeline`, `scripts/`): no se instalan con la app.
