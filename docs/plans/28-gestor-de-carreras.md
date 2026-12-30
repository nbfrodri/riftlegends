# Plan 28: gestor de carreras

- **Estado:** hecho; aprobado (01-12-2026) con las [decisiones del usuario](#5-decisiones-del-usuario-01-12-2026). Ampliación: [paso «Ajustes de la carrera»](#6-ampliación-paso-ajustes-de-la-carrera-1506) (#1506), aprobada el 13-12-2026.
- **Fase:** 5, Carrera v1 ([plan general](00-plan-general.md#fase-5--carrera-v1)).
- **Depende de:** [plan 13](13-persistencia.md) (un SQLite por carrera, #725; guardar y reabrir con `career.load`, #729; migraciones, #730) y [plan 14](14-carrera.md) (menú principal y selector de equipo).

## 1. Objetivo y alcance

El usuario tiene **todas las carreras que quiera**, cada una en su fichero, y las crea, carga, copia, restaura, exporta, importa y borra desde el menú principal. Nunca pierde una carrera por un cierre, un fallo de disco o una actualización.

| Entra | Queda fuera |
| --- | --- |
| Pantalla «Nueva carrera»: nombre, contenido, equipo e ironman | Reglas de la elección de equipo y objetivos (plan 14) |
| Pantalla «Cargar» y «Continuar» del menú | Esquema, transacción por comando y migraciones (plan 13) |
| Guardado continuo y aviso si falla una escritura | Guardar el torneo o la exhibición (plan 13, P5: siguen en memoria) |
| Copias automáticas rotativas y copia de seguridad antes de migrar o restaurar | Renombrar carreras, carpetas o etiquetas |
| Restaurar una copia; ironman | Dificultad de la carrera (decidido: la IA sale del coach, 21-11) |
| Exportar e importar el fichero de una carrera | Sincronizar en la nube |

**Ya decidido y no se reabre:** un SQLite por carrera en `userData/careers/<id>.sqlite`, con id generado por el host; el renderer nunca manda rutas (plan 13, P9); cada comando se guarda en una transacción antes de responder (ADR 0003, plan 13 P1); una base más nueva que la app no se abre (`career-too-new`, plan 13 P7).

## Cómo se le explica al jugador

Puedes tener todas las carreras que quieras y cada una se guarda sola. El juego conserva las 3 últimas copias mensuales y avisa en Inicio si falla una. Hace una copia antes de actualizar la carrera y, si está sana, también antes de restaurar. Con **ironman** solo puedes restaurar la última copia válida para recuperar una carrera dañada. Exportar crea un fichero `.rlcareer` para guardarlo o pasarlo a otro ordenador e importarlo crea siempre una carrera nueva.

| Dónde | Qué ve |
| --- | --- |
| Menú principal, Carrera | «Continuar» (la última), «Nueva» y «Cargar» |
| Nueva carrera | Equipo; después, en «Ajustes de la carrera», nombre, Ironman (No o Sí) y Despido y cambios de club (§6) |
| Cargar | Cada carrera con equipo, fecha del juego, última vez abierta, tamaño e ironman; «Abrir», «Exportar» y «Borrar», e «Importar» arriba; «Copias» y «Restaurar» llegan con #809 |

Guía: [copias y guardado](../guia/copias.md).

## 2. Lista de tests

Los de `packages/persistence` usan SQLite real en ficheros temporales, sin mocks.

### Lista y carga

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| L1 | `careers.list` lee solo la tabla `meta` de cada fichero: id, nombre, equipo, contenido, fecha del juego, ironman, última vez abierta, tamaño y estado (`ok`, `upgrade` si es de una versión anterior, `too-new`, `damaged` o `unreadable`, L7). Orden: la última abierta primero | Carpeta vacía o inexistente: lista vacía. Un fichero que no es una carrera: `damaged`. Ficheros `-wal` y `-shm`: no cuentan |
| L2 | «Cargar» muestra una fila por carrera con escudo, nombre, equipo, fecha del juego, última vez abierta, tamaño e «Ironman» en texto; acciones «Abrir», «Copias», «Exportar» y «Borrar» | `too-new`: «Abrir» desactivado y el motivo en el tooltip. `damaged`: «No se puede abrir» y, si hay copias, «Restaurar copia» |
| L3 | «Abrir» manda `career.load` (plan 13) y lleva al Inicio de la carrera; `meta.last_opened` se actualiza con la fecha real del host | Fallo al abrir: mensaje en la fila y la lista sigue |
| L4 | «Continuar» del menú abre la última carrera abierta que se pueda abrir | Ninguna se puede abrir: «Continuar» no aparece |
| L5 | Una segunda instancia de la app no arranca: enfoca la ventana abierta (`requestSingleInstanceLock`) | Fichero bloqueado por otro proceso: `career-busy` y no se escribe nada |
| L6 | `PRAGMA quick_check` al abrir; si falla, `career-damaged` y la fila lo dice | Fichero truncado; fichero de otra app con una tabla `meta` |
| L7 | Una carrera que el disco no deja leer es `unreadable`, nunca `damaged` (decisión del usuario del 22-12, #1866). Su fila dice «No se ha podido leer», el motivo y «Reintentar», que vuelve a leer la lista. Sin «Borrar» ni «Restaurar copia», porque puede estar sana | Bloqueada por otro programa o sin permiso: el mismo estado con ese motivo. Si sigue sin leerse, la fila no cambia y «Reintentar» conserva el foco; si se lee, el foco pasa a la fila y el lector de pantalla lo dice. Exportarla responde `career-unreadable` con el motivo y vuelve a leer la lista, igual que si está dañada |

### Nueva carrera

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| N1 | «Nueva carrera» pide equipo (selector del plan 14) y, en «Ajustes de la carrera» (§6), nombre e ironman (apagado), sin elegir contenido: siempre el real (#989); «Empezar» crea el fichero, manda `career.create` y abre el Inicio | Nombre vacío: «Equipo Año». Más de 60 caracteres: no deja escribir más. Dos carreras con el mismo nombre: válido, el id las distingue |
| N2 | Nombre e ironman viven en `meta`, no en el estado del núcleo: no cambian hechos ni simulación | |
| N3 | Ironman se elige solo al crear y una línea dice qué cambia ([P3](#5-decisiones-del-usuario-01-12-2026)) | No aparece en Ajustes ni en la carrera |
| N4 | Si crear falla (disco lleno, `career.create` rechazado), no queda ningún fichero a medias | ES y EN. Proceso matado al crear: la carrera queda completa (con nombre e ironman) o no existe, porque etiqueta y primer comando van en una sola transacción (#967). #975 corta el proceso en cada escritura de crear, guardar, copiar, exportar, restaurar, importar y migrar (`crash.test.ts`, `crash-migrate.test.ts`); encontró que entre abrir la conexión y confirmar quedaba un fichero vacío listado como dañado, así que crear escribe en `<id>.sqlite.part` y lo renombra al confirmar, ya sincronizado |

### Guardado continuo

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| G1 | No hay botón «Guardar»: cada comando aceptado ya está en disco al responder (plan 13, P1) | |
| G2 | Si una escritura falla, un diálogo dice «No se pudo guardar» con el motivo en palabras; la carrera queda en el último estado guardado y el siguiente comando lo vuelve a intentar | Disco lleno; carpeta de solo lectura |
| G3 | Cerrar la app con una carrera abierta espera al comando en curso, hace checkpoint del WAL y cierra la base | Proceso matado: al reabrir, lo mismo que el último `COMMIT` (plan 13, P2) |

### Copias

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| B1 | Al cruzar el primer día de un mes del juego, la copia conserva el estado del guardado que cruzó el mes o, si su lectura arranca tarde, el de uno posterior del mismo mes (#2199). Se guardan las 3 últimas y la cuarta borra la más antigua ([P1](#5-decisiones-del-usuario-01-12-2026)) | Un «Continuar» que cruza dos meses deja una sola copia, al final. Dos guardados que cruzan sendos meses dejan una copia distinta de cada uno. Si aún se escribe una copia cuando se cruzan dos meses más, solo se hace la del último, también con un disco normal si la carrera es muy larga (#1837) |
| B2 | Antes de migrar o subir de versión (plan 13, #730) y antes de restaurar, se hace una copia de seguridad aparte, que no rota con las mensuales; se guarda la última | La migración falla: el fichero original no cambia y la copia está |
| B3 | Una copia pasa `quick_check` y, abierta, da los mismos hechos y estado que la carrera en esa posición | Copia hecha con la serie del usuario a medias |
| B4 | «Copias» lista las de una carrera con fecha del juego y fecha real; «Restaurar» guarda la actual como copia de seguridad y pone la elegida en su lugar ([P2](#5-decisiones-del-usuario-01-12-2026)) | Copia de un esquema anterior: se migra al abrirla |
| B5 | Ironman impide restaurar una carrera sana. Si la carga rechaza el estado o faltan hechos, la lista la marca como dañada y solo se puede restaurar la última copia válida | Se salta una copia más reciente dañada. Si se repara o se sustituye el fichero, vuelve a regir el bloqueo. Una carrera bloqueada por otro programa da `career-busy` y no se toca. Sin ironman, restaurar sobre una carrera dañada conserva `safety` incluso sin abrirla antes (#1549) |
| B6 | «Borrar» pide confirmación (`AlertDialog` del ui-kit) y borra el fichero, `-wal`, `-shm` y sus copias | No se puede borrar la carrera abierta: «Cargar» solo existe fuera de la carrera |
| B7 | Las copias se guardan comprimidas y cada una se comprueba antes de sustituir a otra: se descomprime y se compara byte a byte con la carrera de la que salió (#1452) | No coincide: la anterior sigue y sale el aviso de copia fallida. Copias sin comprimir de versiones anteriores, solas o mezcladas: se listan, se comprueban, se restauran y se sustituyen al rotar. Copia cortada: no se ofrece. Copia con solo la etiqueta o el tamaño final dañados: se lista y se restaura. Copia con el contenido dañado: restaurarla da `unknown-backup` y la carrera no cambia. Disco lleno al descomprimir: `save-failed` y no se pierde nada. Proceso matado en cualquier escritura: la carrera y todas las copias siguen enteras |

### Exportar e importar

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| X1 | «Exportar»: main abre el diálogo de guardar (nombre por defecto `<nombre>.rlcareer`) y el host escribe ahí una copia coherente (la instantánea del worker, #1406). El renderer nunca manda la ruta | Diálogo cancelado: nada. Ruta sin permiso: mensaje |
| X2 | «Importar» (en «Cargar»): main abre el diálogo de abrir; el host comprueba que es SQLite, que `meta` es válida (Zod) y `quick_check`, la copia a la carpeta de carreras con un id nuevo y la migra si es antigua | `too-new`: `career-too-new` y no se copia. No es una carrera: `career-invalid`. El mismo fichero dos veces: dos carreras |
| X3 | La importada conserva nombre e ironman; si el nombre ya existe, añade « (2)» | |
| X4 | Exportar e importar da los mismos hechos y estado (propiedad sobre carreras cortas) | |
| X5 | El host solo lee tablas del fichero importado; nunca ejecuta SQL que venga en él | `meta` con campos de más o de otro tipo: `career-invalid` |

### Rendimiento (benchmark fuera del CI, como `season-size.bench`)

| ID | Comportamiento |
| --- | --- |
| V1 | `careers.list` con 20 carreras de un año tarda menos de 500 ms |
| V2 | Una copia mensual de una carrera de 64 MB o de 5 temporadas (262 MB) no retrasa el siguiente comando más de 100 ms (copia asíncrona y escritura en partes sincronizadas, #1200) |
| V3 | La memoria extra de la copia mensual no pasa de 1,25 veces el fichero más 32 MB, y la de exportar, de eso más 64 MB (aceptado el 16-12, [#1417](https://github.com/nbfrodri/riftlegends/issues/1417)) |

### E2E (`_electron`)

| ID | Comportamiento |
| --- | --- |
| E1 | Crear dos carreras; «Cargar» lista las dos; abrir la segunda, jugar un día, volver al menú; «Continuar» abre la segunda; exportarla e importarla da tres; borrar una deja dos |
| E2 | Carrera sin ironman: avanzar hasta pasar un mes, restaurar la copia y la fecha vuelve atrás. Con ironman, «Copias» no aparece |

## 3. Diseño

### Ficheros

```
userData/careers/
  <id>.sqlite                      la carrera (y su -wal y -shm)
  backups/<id>/
    month-<AAAA-MM>.sqlite         copias mensuales, las 3 últimas (comprimidas, #1452)
    safety.sqlite                  la carrera antes del último restaurar (#809)
    safety-migrate.sqlite          la carrera antes de la última migración (B2)
```

`meta` (plan 13) suma `name`, `ironman`, `team`, `content_label` y `last_opened`. La fecha del juego ya está ahí. `last_opened` la escribe el host con su reloj: el núcleo no la ve.

`CareerLibrary` (#804), en `packages/persistence/library.ts`:

- Las columnas nuevas llegan con la migración a v2 (`MIGRATIONS[0]`, plan 13). Una carrera v1 toma `team` y `content_label` (`real` o `fictional`) de su hecho `career.created`; el nombre queda vacío y la lista la marca `upgrade` hasta abrirla.
- Listar abre cada fichero sin escribir y lee solo `meta`; `quick_check` se hace al abrir, porque recorre todo el fichero (V1: 20 carreras de 58 MB en 19 ms el 02-12).
- **Abrir una carrera larga (#1966):** `quick_check` sigue leyendo todo el fichero (L6). Las series de las temporadas cerradas se validan una vez. Al aceptarlas el host, el fichero guarda en `projections_checked` una huella SHA-256 por temporada con la versión de la validación (`CLOSED_SEASON_CHECK`), del esquema y de la simulación. Al volver a abrirla se comparan las huellas: si las filas son las mismas no se vuelven a leer sus registros, y si algo cambió se validan otra vez, así que un daño se ve al abrir, como antes. Es una caché, sin migración: exportar la quita, e importar quita la que traiga el fichero y guarda la suya tras validarlo. Una tabla que no es la que escribe la app cuenta como vacía, y si no se puede escribir (disco lleno), la carrera se abre igual y se valida otra vez la próxima. Antes de `quick_check` el fichero se lee de principio a fin, porque página a página el disco es unas 5 veces más lento. No se hace si una copia mensual, de cualquier sesión, o una exportación aún leen la carrera: cerrar el fichero quitaría los bloqueos de SQLite y otro programa podría borrar el `-wal` en uso. Cifras en el [plan 13, §7](13-persistencia.md#abrir-una-carrera-larga-1966).
- Un id que no cumple el formato de `careerId` no nombra ningún fichero: `unknown-career` sin tocar el disco. Así ningún id sale de la carpeta de carreras.
- Borrar marca primero las copias (renombra `backups/<id>/` a `backups/.deleting-<id>/`, #1366), después quita el fichero, `-wal`, `-shm` y `-journal`, y por último la carpeta marcada. El fichero va primero porque el `-wal` puede tener los últimos guardados (#1835). Si falla y el fichero sigue (otro programa lo retiene), las copias vuelven a `backups/<id>/` y la carrera sigue en la lista, con sus copias y su `-wal`, y se puede volver a borrar. Si el fichero ya no está, la carrera está borrada y lo que quede lo quita el siguiente arranque. Un arranque que encuentra una marca mira el fichero: si ya no está, termina el borrado; si sigue, deshace la marca y devuelve las copias que falten (#1835). Así ningún arranque borra una carrera con la que el jugador pudo seguir, aunque la marca no se pudiera leer o deshacer antes. Si queda la marca de un borrado fallido, volver a borrar o abrir «Copias» la deshace antes de nada; si no se puede, no se borra nada. Al deshacerla, una copia que la carrera volvió a escribir sustituye a la antigua del mismo nombre, y nunca se mueve nada a través de un enlace. El arranque resuelve las marcas antes de barrer los temporales, porque una marca puede guardar la copia que apartó una restauración a medias. `delete-steps.test.ts` corta el borrado y el arranque en cada paso y comprueba que, mientras exista el fichero, no falta ninguna copia. Una carrera abierta no se borra ni se abre dos veces (`career-busy`); «Menú principal» la cierra al salir (#813).
- Un fichero con disparadores (`trigger`) o vistas, o cuyo `meta` no es una tabla, se lista como `damaged` y no se abre, así que su SQL nunca se ejecuta (X5).
- `open` acepta una comprobación del host antes de marcar `last_opened`: una carrera con reglas más nuevas se rechaza sin escribir nada (plan 13, P7), y si ya lo dice su `meta`, antes de abrirla, porque abrir puede rehacer sus proyecciones (#1835).

El host (#805):

- Crea y abre las carreras con la biblioteca.
- `career.create` de la sesión de carrera lleva además `name` (de 1 a 60 caracteres, sin espacios a los lados) e `ironman`. El host los quita antes de pasar el comando al núcleo y los guarda en `meta`.
- La operación `library` atiende `list` y `remove`; su esquema está en `packages/contracts/careers.ts`. Main solo comprueba el marco emisor y pasa el texto. El renderer llama a `window.riftlegends.careers` (`list` y `remove`), solo con ids.

### Quién hace qué

| Proceso | Hace |
| --- | --- |
| Renderer | Pantallas; llama a `window.riftlegends.careers` (preload) |
| Main | Relevo con el marco emisor comprobado (como los ajustes); diálogos de exportar e importar; `requestSingleInstanceLock` |
| `utilityProcess` | `CareerLibrary` de `packages/persistence`: listar, crear, borrar, copiar, restaurar, exportar e importar. Es el único que abre los SQLite |

Las operaciones del gestor no son de una sesión: tocan ficheros, no el estado del núcleo. Van por una operación nueva del host, `library`, con su esquema Zod en `packages/contracts/careers.ts`, junto a `open`, `send` y `query`. Las rutas de exportar e importar las pone main a partir de su diálogo; el renderer solo manda ids.

### Copias

- **Cómo:** la mensual fija una instantánea al guardar y la escribe comprimida, con un `datasync` por cada MB (#1200, #1470, [#1452](#hecho-en-1452)). La de seguridad usa `VACUUM INTO` y la exportación toma su propia instantánea en un worker (#1406).
- **Cuándo:** al cruzar el primer día de un mes del juego (B1) y antes de cada operación que reemplaza el fichero (B2).
- **Coste:** una copia comprimida ocupa algo menos de la cuarta parte de la carrera (17 MB con 74). La copia mensual y la exportación tienen la carrera entera en memoria: unas 1,05 veces el fichero (73 MB con 65 MB y 268 MB con 262 MB, medido el 16-12). Si se juntan varios meses hay como mucho dos: la que se escribe y la del último, que espera; al cerrar la carrera, la que espera se suelta (#1837). Se acepta y lo vigila V3 cada semana; comprimir le suma unos 35 MB fijos ([medida](13-persistencia.md#copias-comprimidas-1452)). Acotarla exige copiar fila a fila desde la lectura fijada (el SQLite de Node no trae `sqlite_dbpage` y `VACUUM INTO` no cabe en esa lectura), unas 3,4 veces más lento y con la lectura abierta toda la copia ([#1417](https://github.com/nbfrodri/riftlegends/issues/1417)).

**Hecho en #808** (`packages/persistence/backups.ts`):

- **Mensuales:** las hace la carrera que abre o crea `CareerLibrary`. Tras cada `save`, si la fecha del juego guardada (la del estado, no el reloj) está en otro mes, empieza una copia `month-<AAAA-MM>` del mes al que llega. Un comando que cruza dos meses hace una sola. Se borran las que pasan de 3, por orden de nombre.
- La copia se escribe en el temporal del helper atómico, que la sincroniza y la renombra. `backedUp()` espera a las copias en curso y a las que están en cola. #809 lo usa antes de restaurar.
- Al cerrar se cancelan las lecturas en cola. El cierre espera hasta 5 s por lector antes del checkpoint (#1574). Si la copia en curso no arranca, se registra el fallo. Si una lectura ya fijada sigue activa, SQLite puede conservar `-wal` y `-shm` y la copia puede terminar después del cierre. Si el núcleo se reinicia en el mismo proceso, respeta su temporal. Borrar y restaurar esperan también a las copias de aperturas anteriores.
- **Por qué por partes (#1200):** al usar `backup()` para escribir directamente a disco, el `fsync` del siguiente comando se retrasaba de 200 a 650 ms en el runner de `bench.yml`. Cada parte se sincroniza antes de escribir la siguiente.
- V2 y V3 los mide `backups.bench`; con el disco del runner lento, V2 no se juzga y se repite en otro (cifras en el [plan 13, §7](13-persistencia.md#7-medidas-720)).
- Si una copia falla, el comando ya guardado sigue, no queda fichero a medias y el error va a `onCopyError` (por defecto, `console.error`). Desde #1367, Inicio avisa con el motivo (ver «Hecho en #1365, #1366 y #1367»).
- **Copia de seguridad:** `open` la hace (desde #809 se llama `safety-migrate`) con `VACUUM INTO`, síncrona y con `fsync`, antes de migrar, y solo ocupa el lugar de la anterior justo antes de confirmar la migración (#2070): una carrera que no se abre conserva la copia que tenía, y también una que se abre pero cuya copia no se podría restaurar. La hace si va a migrar el esquema o si la carrera tiene un `sim_version` anterior al de la app (la subida de `career.load`). Si la copia falla, la carrera no se abre. #809 la usará antes de restaurar.
- Cada copia se escribe con la escritura atómica común (#973): un temporal con nombre único en la misma carpeta, `fsync` y renombrado. Las rutas salen solo del id ya validado y de un mes `AAAA-MM` comprobado.

**Hecho en #1470.** Tras confirmar el guardado que cruza el mes, un worker fija esa versión del WAL y la serializa en su transacción de lectura. La siguiente escritura espera hasta 100 ms a que el worker fije la versión. Si vence el plazo, el guardado sigue y la copia lee la carrera más tarde (#2199). El worker libera la lectura antes de que los datos esperen su turno para escribirse.

**Hecho en #1837.** Mientras el disco no terminaba una copia, cada mes nuevo dejaba otra carrera entera en memoria. Ahora solo espera una: la del último mes ocupa el sitio de la que esperaba, que se queda sin copia. No pasa solo con un disco lento: el final de una temporada cruza septiembre, octubre y noviembre en unos 2 s cada uno, y copiar una carrera de 760 MB tarda más de 4 s incluso en un SSD. El mes más nuevo se copia siempre o se avisa de su fallo, salvo que se cierre antes la carrera. Cada copia sigue siendo la de su mes, el motivo de un fallo se conserva y borrar o restaurar esperan también al lector del mes saltado.

**Hecho en #2199.** Si el worker no arrancaba en esos 100 ms, el mes se quedaba sin copia hasta el siguiente. Ahora el mismo worker lee la carrera en cuanto arranca, tal como esté entonces:

- La copia puede ser de uno o varios guardados después del que cruzó el mes, siempre del mismo mes. «Copias» muestra su fecha real.
- Solo espera el primer guardado, como antes: los demás no esperan a esa lectura. No hay reintentos: es un único worker.
- Si antes de leer llega el guardado que cruza al mes siguiente, la lectura se abandona y el mes nuevo hace su copia. Se registra sin aviso al jugador, salvo si el mes abandonado esperaba detrás de otra copia: ese se suelta sin registro, como en #1837.
- Cerrar la carrera cancela la lectura en espera que no ha arrancado. A la de la copia en curso le da hasta 5 s para arrancar, como en #1574, así que puede terminar en lugar de cancelarse. Borrar y restaurar esperan a que acabe, y ninguna lee lo que se guarde al reabrir.

#### Hecho en #1452

Las copias son lo que más ocupa: con diez temporadas, las cinco sumaban unos 1,7 GB. Ahora van comprimidas (`packages/persistence/packed.ts`); la carrera abierta y el fichero exportado no cambian.

- **Gzip de nivel 1, no zstd:** zstd ocupa y tarda menos, pero en Node 26 sigue siendo experimental y una copia tiene que poder leerse dentro de años.
- **Mismo nombre, otro contenido.** Una copia sigue siendo `month-<AAAA-MM>.sqlite`, `safety.sqlite` o `safety-migrate.sqlite`, y el formato se reconoce por sus primeros bytes. Así rotar, borrar, marcar y limpiar temporales no distinguen formatos y nunca hay dos copias del mismo mes. Una versión anterior del juego no lista las comprimidas.
- **Etiqueta.** El fichero empieza con un miembro gzip vacío cuya cabecera guarda la fila `meta` y el tamaño de la carrera, con su suma de comprobación. «Copias» lee solo eso, sin descomprimir. Si la etiqueta o el tamaño final están dañados, descomprime la copia y lee sus datos de la propia carrera: mientras su CRC coincida, se ofrece y se restaura. La lista de carreras la cuenta sin descomprimirla, así que una carrera dañada con solo una copia cortada ofrece «Restaurar copia» y el diálogo sale vacío. Cualquier programa de gzip saca el SQLite.
- **Mensual:** se escribe en el temporal del helper atómico, se comprueba y solo entonces se renombra. Si la comprobación falla cuenta como error del disco, así que Inicio lo avisa. Se comprime y descomprime fuera del hilo del núcleo.
- **De seguridad:** se escribe sin comprimir, como antes, para no alargar la restauración ni la actualización. Justo después se comprime en segundo plano y sustituye a la primera si pasa la comprobación, con su misma fecha. Si falla o el proceso muere, queda la que ya había, sin comprimir, y se vuelve a intentar al abrir la carrera. Borrar o restaurar la carrera espera a que acabe.
- **Restaurar:** descomprime en un temporal, sin escribir nunca más de lo que dice la etiqueta, y desde ahí sigue como antes. Mientras dura, la carrera está reservada: abrirla o borrarla da `career-busy`.

Medido el 30-12 con una carrera real de dos temporadas, en el portátil con carga alta (tres pasadas): cifras en el [plan 13, §7](13-persistencia.md#copias-comprimidas-1452).

### Restaurar

Cierra la sesión, guarda la carrera actual en `safety.sqlite` si está sana, reemplaza el fichero por la copia elegida y reabre con `career.load`. Ni una migración ni la recuperación de una carrera dañada pisan esa copia (#809, #1549).

### Ironman

Un dato de `meta`. Sin efecto en la simulación. En la Fase 5 solo oculta y rechaza restaurar copias (B5), porque todo lo demás ya se guarda solo y una serie empezada no se abandona.

### Pantallas

| Pantalla | Contenido |
| --- | --- |
| Nueva carrera | Paso 1: selector de equipo del plan 14 y «Siguiente». Paso 2 «Ajustes de la carrera» (§6): equipo, nombre, Ironman y Despido y cambios de club con su línea, «Volver» y «Empezar» |
| Cargar | Lista de carreras (L2 y L7), «Importar» arriba; «Copias» abre un diálogo con las copias y «Restaurar» |

Las dos caben en 1280×720 sin scroll de página, con los textos en ES y EN. Los avisos de error son texto en la fila o un diálogo, nunca insignias.

«Cargar» y «Continuar» (#807):

- «Abrir» y «Continuar» abren una sesión `career`, mandan `career.load` y pasan la sesión ya cargada a `/carrera` (`search.session`). Un rechazo se ve en la fila, o en la casilla Carrera del menú, y la lista se vuelve a leer. `/carrera` es el layout de la carrera (#813, plan 14).
- Los nombres de los equipos salen de `content.database` del contenido de cada carrera, en una sesión `quick` propia.
- La casilla Carrera del menú muestra «Continuar» si alguna carrera se puede abrir, «Nueva» siempre y «Cargar» si hay alguna guardada (#806).
- «Copias» y «Restaurar copia» de una carrera dañada llegan con #809. Una carrera dañada no se exporta (#810).
- Main pide `requestSingleInstanceLock` antes de abrir nada: una segunda instancia sale y la primera se restaura y toma el foco (L5).

«Nueva carrera» (#806, ruta `/nueva-carrera`):

- El paso del club (§6.6); nombre, «Ironman» y «Despido y cambios de club» (No o Sí, como los ajustes de dos opciones) con su línea van en el paso «Ajustes de la carrera» (§6, #1506). Cada paso cabe en 1280×720 con la LPL.
- **Sin elegir contenido** (#989, decisión del usuario del 03-12): la carrera usa el de la app, que para el jugador es siempre el real. El ficticio solo llega por la costura de test (`?content=fictional`, que main añade con `RIFT_E2E_CONTENT`), así que los E2E siguen creando carreras ficticias.
- `career.teams` se pide en una sesión `career` propia. «Empezar» abre otra, manda `career.create` con semilla aleatoria y pasa la sesión a `/carrera` (`search.session`), como «Abrir».
- Nombre vacío: «Equipo Año», con el año de `career.teams` (`year`, el de la primera temporada); el campo lo muestra como texto de ejemplo. El campo no deja pasar de 60 caracteres; si el host rechaza el nombre (`invalid-command` en `payload.name`), el aviso sale bajo el campo.

### Errores nuevos

`career-busy`, `career-damaged`, `career-unreadable` (#1866), `career-invalid`, `export-failed`, `ironman`, `save-failed` y `unknown-backup` (#809), traducidos en los catálogos. `career-too-new` y `unknown-career` ya los define el plan 13.

### Hecho en #811

- **WAL:** cada carrera se abre en WAL con `synchronous=FULL`. Un `COMMIT` está en disco antes de la respuesta, así que un proceso matado reabre en el último `COMMIT`. Mientras está abierta, la carrera tiene a su lado `-wal` y `-shm`.
- **Guardado fallido (G2):** si el disco impide escribir un comando o `career.create`, el host responde `save-failed` con `reason`: `disk-full` (SQLite `FULL`, `ENOSPC`), `read-only` (`READONLY`, `CANTOPEN`, `PERM`, `EACCES`, `EROFS`) o `disk-error` (`IOERR`, `CORRUPT`, `NOTADB`, `EIO`). La sesión sigue como en disco y el siguiente comando lo vuelve a intentar. Cualquier otro error sigue reiniciando el `utilityProcess`.
- **Diálogo:** `CoreProvider` abre «No se pudo guardar» con el motivo cuando un comando de cualquier pantalla responde `save-failed`; la pantalla recibe el rechazo igual.
- **Cierre (G3):** en `before-quit`, main retiene la salida y manda `close` al core, que llega detrás de los mensajes ya enviados. El host hace `wal_checkpoint(TRUNCATE)`, cierra cada base y responde; después main para el proceso. Si no responde a tiempo, lo mata: lo guardado ya está en disco.
- **Pendiente:** el disco lleno se prueba con el error real de SQLite (`max_page_count`), no llenando un disco. Abrir con `career.load` una carrera en una carpeta de solo lectura sigue reiniciando el core; el mensaje en la fila es de #807 (L3).

### Hecho en #810

- **Canales:** `window.riftlegends.careers.export(id)` e `import()`, sin rutas. Main comprueba el marco emisor y el id, busca la carrera en la lista (sin diálogo si no existe, está dañada o no se ha podido leer) y abre su diálogo en Documentos con el filtro `.rlcareer`. Cancelar responde `{ ok: true, canceled: true }`. Solo main manda al core las operaciones `export` e `import`, con la ruta del diálogo; el core exige una ruta absoluta.
- **Exportar:** la instantánea del worker a una copia plana en la carpeta de carreras (desde #1366), modo de diario `DELETE` (un solo fichero, sin `-wal`), sin las tablas `projections_*` (se rehacen al abrir, #731), con las páginas liberadas puestas a cero (`secure_delete`); esa copia se comprime con gzip (`node:zlib`) al temporal con nombre único, que se sincroniza (`fsync`) y se renombra. La copia plana se borra siempre (#981). Solo se borra lo que creó la exportación: ningún otro fichero de esa carpeta, aunque se llame `<ruta>.part` (#964). Si no se puede escribir, `export-failed` con `reason` (`exportFailed.reason.*` en los catálogos). Dentro de la carpeta de carreras o de sus subcarpetas, con la ruta real (enlaces resueltos), no se exporta: `reason` `careers-folder` (decisión del usuario del 02-12). Si pasa del límite de 1 GiB de importar, tampoco: `reason` `too-large` (#1836), y el fichero que hubiera en el destino se conserva.
- **Por qué sin `backup()` (#1406):** el `backup()` de Node 26 rechaza con «not an error» (`errcode` 0) si su primer paso encuentra la carrera bloqueada por otra conexión o por una transacción de escritura abierta en la conexión de origen. Para exportar, la conexión de solo lectura espera hasta 5 s. Si el bloqueo dura más, devuelve `export-failed` con `reason` `read-only` (#1160).
- **Importar:** el fichero del usuario no se abre con SQLite. Se escribe (solo si es un fichero normal de hasta 1 GB, leído como mucho hasta ese límite) en `<id>.sqlite.part`, con un id nuevo del host. Si empieza por la firma de gzip (el formato desde #981) se descomprime según se lee, con 1 GB como máximo de salida y unos pocos trozos de 256 KB en memoria (#1837), y si no descomprime (truncado, dañado o que se expande de más) es `career-invalid`; si no, es el formato anterior y se deja tal cual. En la copia: cabecera SQLite, `quick_check` con `trusted_schema=OFF`, sin disparadores ni vistas, las tablas e índices **idénticos** a los de un esquema que la app conoce y `meta` validada con Zod. Después se migra, el host valida con Zod el estado guardado, la copia del contenido (#1165; unos 70 ms con el contenido real) y las series ([`saved-career.ts`](../../packages/contracts/saved-career.ts), #966), el núcleo la lee como en `career.load` y solo entonces se renombra a `<id>.sqlite`. Al abrir una carrera se hace la misma validación; si falla, `career-damaged`. Cualquier fallo borra la copia: `career-invalid`, `career-too-new` (esquema o reglas de `meta`, con la misma regla que abrir y también al restaurar, #1835), `career-busy` si otro programa bloquea la copia, o `save-failed` si falla el disco, también al leer el fichero del usuario o al revisar la copia (#1836).
- **Restos:** al arrancar, el host borra las copias de importaciones sin terminar: ficheros normales `<id>.sqlite.part` (id válido) y sus diarios, sin seguir enlaces (decisión del usuario del 02-12). También los temporales del escritor atómico que dejó un núcleo matado: `.<id>.sqlite.<16 hex>.tmp` en la carpeta de carreras y `.<copia>.sqlite.<16 hex>.tmp` en `backups/<id>/`, con sus diarios; ningún otro nombre (#1164).
- La importada conserva nombre e ironman; con nombre repetido, « (2)», « (3)»… sin pasar de 60 caracteres. `last_opened` es la hora de la importación, así que sale primera (el usuario lo aprobó el 02-12).
- **Sesiones:** el host identifica la carrera abierta por el id de su fichero, no por el del estado: una copia importada comparte el id interno con su original.
- **Orden:** el core atiende los mensajes de uno en uno también mientras una exportación espera a su copia. Lo que lee o escribe una carrera entera (exportar, importar, `career.load` y `backups`, `check` y `restore` de `library`) tiene 60 s de tiempo máximo en main, en lugar de 10 s (#1948): pasado ese tiempo, main reinicia el núcleo. Abrir una carrera de dos temporadas sin leer aún del disco tardó de 12 a 17 s.
- **Botones en «Cargar»:** «Exportar» en cada fila, entre «Abrir» y «Borrar», desactivado en una carrera dañada; su rechazo sale en la fila. «Importar» en la cabecera; su rechazo sale bajo el título y la importada entra en la lista (desde #1490, además se abre). Cancelar un diálogo no muestra nada. Los avisos de `export-failed` y `save-failed` añaden su motivo (`exportFailed.reason.*`, `saveFailed.reason.*`).

### Hecho en #809

- **Petición:** la operación `library` suma `backups` (id) y `restore` (id y `copy`). `copy` solo puede ser `safety` o `month-AAAA-MM` (Zod en el host y otra vez en la biblioteca): nombra un fichero de `backups/<id>/`, nunca una ruta. El preload suma `careers.backups(id)` y `careers.restore(id, copy)` por el mismo canal, así que main no cambia.
- **Lista de copias:** las de `backups/<id>/` cuya `meta` se lee, de la última guardada a la primera, con la fecha del juego y la de escritura del fichero (`savedAt`). Una carrera dañada dice en la lista cuántas copias tiene (`copies`), o `null` si el disco no deja saberlo: la lista sale igual y «Restaurar copia» sigue ahí, para volver a leerlas al abrirla.
- **Restaurar:** el host cierra la sesión y espera a las copias en curso. Valida la copia temporal como al importar, incluidos el estado y las series (#1550). Si falla la validación, conserva la carrera y `safety`. Si pasa, guarda la carrera actual en `safety` salvo que esté dañada y reemplaza el fichero con el escritor atómico (#1163). Restaurar `safety` deshace la última restauración.
- **Historial:** al abrir, se comprueba que las posiciones cubran desde 0 hasta la posición del estado menos uno y se coteja el JSON del último comando. Al importar o restaurar se coteja todo el historial (#1551). Un fallo da `career-damaged` al abrir, `career-invalid` al importar y `unknown-backup` al restaurar. Si el esquema o las reglas son posteriores, se devuelve `career-too-new`.
- **Detección de daños (#1549, aprobada por el usuario el 14-12).** Para mantener el coste de L1, no se leen todas las carreras al arrancar. La lista recuerda durante la sesión los daños detectados al abrir la carrera o sus «Copias» (desde #1948, también si no es ironman), atados al fichero (tamaño, fecha de cambio e inodo): si el fichero cambia, la marca deja de valer. Al reiniciar, el daño vuelve a verse al hacer una de esas operaciones.
- **Qué es daño.** Solo lo que dice el contenido: `quick_check` falla, la `meta` no se lee, faltan hechos o hay filas que esta versión no escribe (`CareerUnreadable`), o el estado o las series guardadas no son válidos. Un bloqueo de otro programa es `career-busy`; un fallo del disco, `save-failed` (`career-unreadable` en `check`); un esquema o reglas posteriores, `career-too-new`. Ninguno cuenta como daño.
- **Un hecho antiguo ilegible (#2070).** Si al abrir hay que rehacer las proyecciones, se leen los hechos antiguos que las forman. Uno cuyo JSON no se lee, sin tipo o con otra posición que la de su fila es daño: `career-damaged`, con sus copias a mano, también en ironman. Migrar, rehacer las proyecciones y leer la carrera van en una sola transacción, así que si resulta dañada su fichero queda como estaba. Con las proyecciones al día, abrir solo lee algunos hechos antiguos (el inicio de cada temporada que hace falta, las directivas, las finanzas y los movimientos del staff) y el daño en otro no impide abrirla; ninguna consulta de la sesión lee hechos después. `check` lee lo mismo que abrir y, si abrir fuera a escribir, lo prueba en una copia. Un contexto o un movimiento ilegible en las proyecciones es caché: se rehacen. Límite: un hecho legible al que le falta un campo no se distingue de un error del juego y sigue siendo `internal-error`, con su registro.
- **Restaurar una carrera larga (#1978):** la carrera y la copia se siguen leyendo y validando enteras, una vez cada una. Se quita lo repetido: la copia ya preparada se lee de principio a fin antes de su `quick_check` (en discos que clonan ficheros, como Btrfs, estaba fuera de la memoria y se leía página a página), y también la carrera, si ninguna conexión la tiene abierta. Lo que el host valida al restaurar o importar queda anotado en el fichero, así que abrirlo después no vuelve a leer las temporadas cerradas. Cifras en el [plan 13, §7](13-persistencia.md#restaurar-una-carrera-larga-1978).
- **Ironman.** `restore` vuelve a leer la carrera, con el estado, las series y las posiciones de los hechos. Si está sana, responde `ironman`. Si está dañada, comprueba las copias de la más reciente a la más antigua y solo permite la primera que supera la validación de restauración. Desde #1978 la elegida se valida una sola vez, ya preparada; si no la supera, responde `unknown-backup`. `backups` hace lo mismo, pero solo si la carrera o alguna copia es ironman; si no, lista las copias sin leer la carrera, que se lee aparte con `check` (#1948).
- **Borrar** también espera a las copias en curso, así que `remove` y `restore` son asíncronos y el host atiende `library` en su cola, como exportar. Una carrera jugada en esta sesión de la app se puede borrar desde «Cargar» (decisión del usuario del 02-12), porque «Menú principal» cierra su sesión al salir (plan 14, M5). Borrar no cierra sesiones: si una aún tiene la carrera abierta, `career-busy` y no se borra nada.
- **Dos copias de seguridad** (decisión del usuario del 02-12): `safety` antes de restaurar y `safety-migrate` antes de migrar o subir de versión. Cada una guarda la última, así que abrir una copia restaurada de una versión anterior ya no pisa el deshacer. «Copias» muestra las dos («Copia de seguridad» y «Copia antes de actualizar»).
- **Pantalla:** «Copias» (no en ironman) y, en una carrera dañada con copias, «Restaurar copia» abren un diálogo con las copias; «Restaurar» pide confirmación en un segundo diálogo. Al restaurar, el diálogo se cierra y la fila muestra la fecha de la copia (desde #1490, la carrera se abre). Los rechazos salen en el diálogo. Con las 5 copias posibles cabe en 1280×720.
- **Confirmación** (#1830): dice qué pasa con la carrera actual. Sana: se guarda y se puede deshacer. De una versión posterior: se guarda, pero solo se podrá volver a ella al actualizar el juego. Dañada, también ironman: no se guarda y no se puede deshacer. Si ninguna copia de una ironman dañada es válida, el diálogo lo dice.
- **La confirmación no se fía de la lista** (#1948): al abrir «Copias», el renderer pide también `check`, que lee la carrera entera con la misma función con la que `restore` decide si la guarda. Responde `ok`, `too-new` o `damaged`. Va aparte de `backups` porque tarda (con contenido real y la máquina cargada, de 3 a 13 s; con el fichero sin leer aún del disco, de 8 a 10 s con una temporada, 77 MB, y 17 s con dos, 156 MB): las copias salen enseguida y la confirmación pone «Cargando», con «Restaurar» desactivado, hasta tener la respuesta. Un bloqueo es `career-busy` y un fallo del disco, `career-unreadable` con su motivo: no deja restaurar.
- **Solo se guarda lo que se podría restaurar** (#1948): la carrera pasa la misma validación que su copia al restaurarla. Si un hecho antiguo está mal, hay un índice de más o la `meta` no vale, `check` dice `damaged`, no se guarda y se conserva la `safety` anterior. Añade 0,6 a 0,8 s con dos temporadas, sin otro `quick_check`. Si aun así se abre, la lista no la marca como dañada y una ironman no se restaura. La lista se vuelve a leer al cerrar «Copias» si `check` encontró daño. El nombre sigue la misma regla que al crear la carrera; cambiar los límites de `meta` exige una versión nueva del esquema, o las carreras ya creadas se darían por dañadas.
- **Reglas posteriores con el mismo esquema** (#1948): `restore` las trata como un esquema posterior y como hace `open`: guarda la carrera sin juzgar su estado, que esta versión puede no conocer. Sí comprueba lo que no depende de las reglas (tablas, `meta` y hechos) y, si está mal, no la guarda.
- **Límite conocido** (#1948): de un esquema posterior solo se comprueba el `quick_check`. Si tiene otro daño, se guarda y reemplaza a la `safety` anterior; se sabrá al actualizar el juego.
- **Abrir una carrera con más de una temporada** (#1961): la consulta de los hechos de las directivas releía todos los hechos por cada uno y no terminaba en minutos; ahora los lee una vez.
- **Una restauración cada vez** (#1830): hasta que el host responde, el diálogo dice «Restaurando la copia», sus botones se desactivan y Escape no lo cierra. Desde #1978, a los 150 ms lo tapa la pantalla de carga.
- **Filas de «Cargar»** (petición del usuario del 02-12): todas comparten columnas (subgrid). Fecha del juego, última apertura y tamaño van en tres columnas iguales y centradas entre el nombre y los botones, también el tamaño de una carrera dañada. Lo comprueba `e2e/load-screen-layout.spec.ts` a 1280×720 y 1920×1080.

### Hecho en #1490

- **Pantalla de carga al entrar en una carrera** (decisión del usuario del 12-12): «Abrir», «Continuar», «Nueva carrera», importar y restaurar tapan la app con una pantalla como la de carga inicial: escudo, nombre, temporada, fecha del juego y «Abriendo la carrera», o «Actualizando la carrera» si la lista la marca `upgrade`. Sin barra de progreso ni consejos: la actividad son tres marcas que se encienden por turnos, quietas con movimiento reducido.
- **Importar y restaurar abren la carrera** al terminar (antes se quedaban en «Cargar»; confirmado por el usuario el 13-12). La pantalla sale después del diálogo de main: el renderer no sabe cuándo se cierra el diálogo de abrir. Al restaurar sale desde que se confirma (#1978), con la fecha de la copia: dice «Restaurando la copia» y, cuando ya está en su sitio, «Abriendo la carrera». Si falla, se quita y «Copias» vuelve con el motivo.
- **Qué sabe la pantalla:** de la lista, todo; de «Nueva carrera», escudo, nombre y temporada (la fecha llega con la carrera). Lo que no se sabe no se muestra.
- **Cuándo se quita:** cuando Inicio tiene la temporada, la carrera, los nombres y la clasificación, o si la carrera abre en una serie a medias o con un error. Un rechazo (`career-damaged`, `career-too-new`, `save-failed`…) la quita y deja el error de siempre en la pantalla de origen, con el foco donde estaba. Al llegar a Inicio el foco va a su título.
- **Medido** (E2E, Xvfb): una carrera nueva tarda unos 80 ms en abrir con el contenido ficticio y unos 320 ms con el real.
- **Espera de 150 ms** (decisión del usuario del 13-12): la pantalla solo sale si la carga dura más, así que una carga rápida no parpadea; una vez visible no tiene duración mínima. Mientras tanto la app no queda inerte ni pierde el foco, pero los botones de entrar siguen desactivados: en «Cargar», ninguna fila actúa ni se importa mientras una carrera se abre.
- Una subida de `sim_version` o rehacer las proyecciones dicen «Abriendo la carrera»: la lista solo distingue el esquema.

### Hecho en #812

- `e2e/career-manager.spec.ts` recorre E1 y E2 con el core real, a 1280×720 y con los diálogos de main simulados. Tarda unos 5 s.
- La carrera aún no tiene su «Continuar» (#813 a #817): los días se juegan por el puente de main, con una sesión propia que carga la carrera y simula la serie del usuario.
- «Continuar» se comprueba con una carrera abierta que no es la última creada. La fecha de la copia mensual sale de la lista, no de una fecha fija del calendario.

## 4. Troceado en issues

Milestone «Fase 5 — Carrera v1», labels `area:persistence`, `area:ui` y, en #805, `area:infra`. Creados el 01-12-2026.

| # | Issue | Tests | Depende de |
| --- | --- | --- | --- |
| #804 | `feat(persistence): career library that lists, creates and deletes career files` | L1, L6, N2, N4, B6 (núcleo), V1 | #729 |
| #805 | `feat(desktop): careers IPC through main and the preload` | L1 por IPC, X5 | #804 |
| #806 | `feat(desktop): new career screen with name, content, team and ironman` | N1, N3 | #805 y #803 (plan 14) |
| #807 | `feat(desktop): load screen, Continue and a single app instance` | L2 a L5, B6 (pantalla) | #805 y #802 (plan 14) |
| #808 | `feat(persistence): monthly rotating backups and a safety copy before replacing a career` | B1 a B3, V2 | #804, #730 |
| #809 | `feat(desktop): restore a backup, ironman rules and damaged careers` | B4, B5 | #807, #808 |
| #810 | `feat(desktop): export and import a career file` | X1 a X4 | #805, #808 |
| #811 | `feat(desktop): report failed saves and close the career cleanly` | G1 a G3 | #729 |
| #812 | `test(e2e): manage careers end to end` | E1, E2 | #806, #807, #809, #810 |

## 5. Decisiones del usuario (01-12-2026)

El usuario aceptó las cinco recomendaciones.

| # | Tema | Decisión |
| --- | --- | --- |
| P1 | Cuándo se copia | Al empezar cada mes del juego, guardando las 3 últimas, más una copia de seguridad antes de migrar o restaurar |
| P2 | Qué hace «Restaurar» | Reemplaza la carrera y guarda la actual como copia de seguridad, así que se puede deshacer |
| P3 | Qué cambia el ironman | No se pueden restaurar copias, salvo para recuperar un fichero dañado; exportar e importar siguen |
| P4 | Formato del fichero exportado | El SQLite comprimido con gzip y sin las tablas `projections_*`, con extensión `.rlcareer`; se importa también el formato anterior, el SQLite tal cual (cambiado en #981, aprobado por el usuario el 03-12) |
| P5 | Guardados manuales | No hay: todo se guarda solo y «Exportar» hace de copia manual |

### Hecho en #981

Carrera de un año real (contenido real, equipo T1, semilla 9):

| Fichero | Tamaño |
| --- | --- |
| SQLite de la carrera (formato anterior) | 71,4 MiB (74,9 MB) |
| SQLite con proyecciones, comprimido con gzip | 10,1 MiB |
| **`.rlcareer` nuevo (sin proyecciones y comprimido)** | **9,8 MiB (10,3 MB)** |

Un 86 % menos. Las proyecciones apenas pesan una vez comprimidas (unos 0,3 MiB). Un `VACUUM` además de `secure_delete` bajaba a 9,1 MiB, pero tardaba más y no compensa. Exportar tarda unos 7 s con esa carrera.

### Hecho en #1365, #1366 y #1367

Hallazgos B2 a B4 de la [auditoría de tolerancia a cortes](../audits/2026-12-10-tolerancia-a-cortes.md).

| Issue | Qué cambia |
| --- | --- |
| #1365 | `finish` (crear, restaurar, copias, exportar, ajustes) sincroniza la carpeta tras renombrar, salvo en Windows, que no abre carpetas. Esa sincronización es de mejor esfuerzo: si el disco no la admite (`EINVAL`, `EACCES`, `ENOTSUP`…), la escritura ya está hecha y no se da por fallida. Importar publica con `finish`: `fsync`, hasta 10 intentos si Windows retiene el fichero y carpeta sincronizada |
| #1366 | Borrar marca primero las copias (`backups/.deleting-<id>`); al arrancar, el host termina los borrados marcados cuya carrera ya no está (diarios y copias) y deshace los demás (#1835). Si el borrado falla y la carrera sigue, la marca se deshace: el arranque no borra la carrera que el jugador conserva. Una carrera cuyo fichero falta por otra razón (movido, en cuarentena, ilegible) conserva sus copias, que son la forma de rehacerla. Main borra los temporales `.settings.json.<16 hex>.tmp`. La copia plana de exportar va a la carpeta de carreras (`.export.<16 hex>.tmp`), que se barre; en la del usuario solo puede quedar el temporal comprimido. Ojo: esa copia, del tamaño de la carrera sin comprimir, ocupa ahora el disco de la carpeta de carreras, no el de destino. Todos los barridos son de mejor esfuerzo: lo que no se puede borrar (`EACCES`, `EBUSY`) se registra y el arranque sigue, así que ni el núcleo entra en un bucle de reinicios ni main se queda sin ventana |
| #1367 | La consulta `career.copyStatus` dice si se escribe una copia mensual y por qué falló la última (`disk-full`, `read-only` o `disk-error`). Solo cuentan los motivos del disco: un `SQLITE_BUSY` u otro error sin motivo va al log, no avisa y el mes siguiente se reintenta. Inicio lo muestra en su lista de avisos, con el motivo de «No se pudo guardar», y pregunta cada segundo mientras se escribe la copia. El aviso se quita cuando una copia posterior sale bien; no se guarda al cerrar la carrera |

## 6. Ampliación: paso «Ajustes de la carrera» (#1506)

- **Estado:** aprobado por el usuario el 13-12-2026 (diseño A: dos pasos, nombre en el segundo, «Siguiente», «Volver» y «Empezar»; el despido entra ya aunque no pueda llegar hasta #1429, #1101 y #1102). Hecho en #1506.
- **Fase:** 6. Aprobado por el usuario el 12-12: tras elegir equipo, un paso que reúne los ajustes ya decididos en el registro. Sin ajustes nuevos: la dificultad de la IA no entra.
- **Regla:** un ajuste solo aparece cuando su lógica existe y cambia algo en la carrera. Nada de casillas que no hacen nada.

### 6.1 Qué lógica existe hoy

| Ajuste | Decisión | Lógica en `main` | Entra |
| --- | --- | --- | --- |
| Ironman | 01-12 (P3) | Sí: dato de `meta`, oculta y rechaza restaurar copias (#809). Hoy está al pie de «Nueva carrera» | Ya (se mueve al paso) |
| Despido y cambios de club, activado por defecto | 05-12 ([plan 14 §6](14-carrera.md#6-ampliación-despido-y-cambios-de-club-1059)) | En parte: `career.create` acepta `sacking` (por defecto `true`) y lo guarda en el hecho y el estado (#1097); confianza y despido (#1098), reputación (#1099) y ofertas (#1100) hechos. Faltan cambiar de club (#1101), la espera y el fin (#1102) y la segunda temporada (#1429): sin ella no hay historial y el despido no llega. «Nueva carrera» no manda `sacking`, así que hoy toda carrera nueva lo lleva activado sin elegirlo | Ya: se guarda de verdad, aunque no pueda llegar hasta la segunda temporada |
| Ascensos y descensos por liga (franquicias por defecto) | 23-11 | No: sin plan (plan 24), sin issue y sin segundas divisiones en la carrera; Fase 10 en el [plan general](00-plan-general.md) | Con su lógica |
| Editor de formatos por competición | 22-11 y 26-12 (P5 del plan 14) | No: sin plan; llega en la Fase 10 con los ascensos (#1518) | Con su lógica |

### 6.2 Cómo se le explica al jugador

Al crear una carrera eliges primero tu equipo y después, en «Ajustes de la carrera», cómo quieres jugarla. Ahí le pones nombre y decides si es **ironman** (no se pueden restaurar copias) y si la directiva puede **despedirte** y otros clubes ficharte («Despido y cambios de club», activado por defecto). Cada ajuste lleva una línea con lo que cambia y queda fijo durante toda la carrera. Cuando lleguen, en este mismo paso elegirás también los ascensos y descensos de cada liga y podrás editar los formatos de las competiciones.

| Dónde | Qué ve |
| --- | --- |
| Nueva carrera, paso 1 | La liga en escalera con lo que pide cada directiva; el club elegido con sus titulares, su staff y su dinero; «Comparar» y «Siguiente» (§6.6) |
| Nueva carrera, paso 2 «Ajustes de la carrera» | Escudo y nombre del equipo elegido, nombre de la carrera, Ironman (No) y Despido y cambios de club (Sí), cada uno con su línea; «Volver» y «Empezar» |

### 6.3 Lista de tests

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| J1 | Paso 1: el selector de equipo del plan 14 y «Siguiente». Pasar al paso 2 no manda `career.create` ni crea ningún fichero | Sin equipos cargados o con error de carga: «Siguiente» desactivado |
| J2 | Paso 2: equipo elegido, nombre, Ironman en «No» y Despido y cambios de club en «Sí», cada uno con su línea | ES y EN; el texto más largo cabe en 1280×720 sin scroll de página |
| J3 | «Empezar» manda `career.create` con equipo, nombre, `ironman` y `sacking` elegidos y abre el Inicio | Las cuatro combinaciones de los dos ajustes. Nombre vacío: «Equipo Año» (N1) |
| J4 | «Volver» lleva al paso 1 con la liga y el equipo elegidos; volver al paso 2 conserva nombre y ajustes | Cambiar de equipo en el paso 1 cambia el nombre por defecto, no el escrito |
| J5 | Los rechazos de `career.create` salen en el paso 2: nombre bajo su campo, `invalid-format` del equipo y los demás bajo los botones | Rechazo con el equipo ya no válido: el aviso dice que hay que volver a elegirlo |
| J6 | Teclado completo: tabulador en orden, flechas dentro de cada control de dos opciones, Intro en los botones; el lector oye el nombre de cada ajuste y su línea | Foco al título del paso al cambiar de paso |
| J7 | Integración en el host con SQLite real: una carrera creada con `sacking: false` reabre con `sacking = false` y sin `board` en `career.overview`; con ironman, `meta` lo conserva | `sacking` ausente en el comando: `true` (D1) |
| J8 | E2E `_electron` (contenido ficticio): crear una carrera con Ironman «Sí» y Despido «No», salir al menú y reabrirla desde «Cargar»: la fila dice «Ironman» y «Copias» no aparece | 1280×720 |
| J9 | Captura visual de los dos pasos en `e2e/visual/new-career.spec.ts`, a 1280×720 con la LPL; el club, como póster y cara a cara (#2007) | — |
| J10 | *(Con su issue)* Ascensos y descensos: una fila por liga de la carrera, «Franquicias» por defecto, y el valor llega a `career.create` | Liga sin segunda división: sin fila |
| J11 | *(Con su issue)* «Editar formatos» abre el editor por competición; al volver, los cambios siguen y llegan a `career.create` | Volver sin cambios: formatos reales |

### 6.4 Diseño

| Tema | Diseño |
| --- | --- |
| Pasos | Misma ruta `/nueva-carrera`, con el paso en el estado local de la pantalla (app de escritorio, sin rutas nuevas). El estado de los dos pasos vive en `NewCareerScreen`, que pinta el paso 1 (`careers/club/club-step.tsx`, §6.6); el paso 2 es `careers/career-settings-step.tsx`. El título de cada paso recibe el foco al cambiar de paso |
| Paso 1 | Título «Nueva carrera», el club (§6.6) y «Siguiente». El nombre y el Ironman salen de aquí |
| Paso 2 | Título «Ajustes de la carrera». Arriba, escudo, nombre y liga del equipo elegido. Debajo, columna «Carrera»: nombre (con «Equipo Año» como ejemplo), Ironman y Despido y cambios de club, cada uno con su `SegmentedControl` No/Sí y su línea. Pie: «Volver» (secundario) y «Empezar» |
| Sitio para lo que llegue | Columna derecha «Competiciones» para ascensos por liga y «Editar formatos». No se dibuja hasta que llegue su primer ajuste: sin columnas vacías |
| Contrato | Sin cambios: `career.create` ya acepta `sacking`. El renderer lo manda siempre |
| `meta` y «Cargar» | Sin columna `sacking` en `meta` hasta que algo la lea (#1104); «Cargar» sigue mostrando solo Ironman |
| Textos | Catálogos ES y EN. Se quedan solo las líneas que explican lo que no se ve (ironman y despido). Sin `title` nativo, sin flechas en «Siguiente» y «Volver», sin punto medio |
| Plan 14 | La casilla de D4 (plan 14 §6.2) pasa a ser la fila de este paso; #1104 se queda con el medidor, las ofertas y «Tu trayectoria» (editado el 13-12) |

### 6.5 Troceado propuesto

| Issue | Contenido | Tests | Depende de |
| --- | --- | --- | --- |
| #1506 (se reduce) | `ui: career settings step when creating a career`: los dos pasos, Ironman y Despido y cambios de club; guía del jugador actualizada | J1 a J9 | — |
| #1517, Fase 10 | `ui: promotion and relegation per league in the career settings step` | J10 | Plan 24 y su lógica |
| #1518, Fase 10 | `ui: open the formats editor from the career settings step` | J11 | #1429 y el plan del editor de formatos |

### 6.6 Paso 1: el club (#2007)

Diseño aprobado por el usuario el 24-12-2026, combinado de tres versiones.

**Cómo se le explica al jugador.** Cada club está en un escalón según su puesto en el mundo, encima de lo que pide su directiva. El que eliges se abre como un póster: sus cinco titulares con su nivel, los suplentes, el staff y lo que podrás gastar en fichajes y en sueldos el primer día. Con «Comparar» lo ves cara a cara con otro club, puesto por puesto.

| Tema | Diseño |
| --- | --- |
| Datos | `career.teams` da de cada club `worldPlace`, `starters`, `substitutes`, `staff` (con su puesto y el nivel en él) y `money` (fichajes, sueldos con sus partes y el tope que cuenta). Salen de las funciones de la carrera (`openingMoney`, `clubFinances`, `aiPositions`, `lineupsOf`, `openingRanking`), sin crear una. Ninguna cifra depende de la semilla |
| Escalera | Radios nativos en un grupo. Alto del escalón, del último al primero de la liga en el mundo. Los clubes a los que se pide lo mismo comparten la franja; la frase entera va en el tooltip |
| Alturas | El póster y el cara a cara miden lo mismo: lo que piden sus fotos según el ancho de la ventana. La escalera se queda con el resto, así que al pulsar «Comparar» no se mueve nada (#2066) |
| Póster | Retrato o silueta con el escudo, nivel, staff que hay (los puestos vacíos no se dibujan) y dos barras, a escala del club más rico de la liga |
| Comparar | Empieza con el siguiente club de la liga. La escalera y las ligas eligen entonces el rival; «Elegir este club» los intercambia. Entre ligas, las barras usan la escala de las dos |
| Estimado | Un * en los niveles del staff y en los sueldos; el tooltip dice por qué |

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| J12 | Lo que se ve de un club es lo que tiene la carrera creada con él: dinero, objetivos, plantilla, niveles, puestos y ranking | Tres clubes de cada liga, con dos semillas cada uno (grupo lento) |
| J13 | Escalera, póster y cara a cara con el ratón y con el teclado; el foco no se pierde al cambiar de vista | Último club de la liga; liga con un solo club; rival de otra liga |
| J14 | Sin staff, sin suplentes y sin fotos la pantalla sigue completa | Contenido ficticio |
| J15 | Mientras llegan los datos dice «Cargando los clubes» y «Siguiente» está desactivado | Error de carga: su mensaje y «Reintentar» |
