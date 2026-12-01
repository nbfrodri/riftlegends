# Plan 28: gestor de carreras

- **Estado:** propuesta (01-12-2026), pendiente de las [preguntas](#5-preguntas-para-el-usuario).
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

## 2. Lista de tests

Los de `packages/persistence` usan SQLite real en ficheros temporales, sin mocks.

### Lista y carga

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| L1 | `careers.list` lee solo la tabla `meta` de cada fichero: id, nombre, equipo, contenido, fecha del juego, ironman, última vez abierta, tamaño y estado (`ok`, `upgrade` si es de una versión anterior, `too-new` o `damaged`). Orden: la última abierta primero | Carpeta vacía o inexistente: lista vacía. Un fichero que no es una carrera: `damaged`. Ficheros `-wal` y `-shm`: no cuentan |
| L2 | «Cargar» muestra una fila por carrera con escudo, nombre, equipo, fecha del juego, última vez abierta, tamaño e «Ironman» en texto; acciones «Abrir», «Copias», «Exportar» y «Borrar» | `too-new`: «Abrir» desactivado y el motivo en el tooltip. `damaged`: «No se puede abrir» y, si hay copias, «Restaurar copia» |
| L3 | «Abrir» manda `career.load` (plan 13) y lleva al Inicio de la carrera; `meta.last_opened` se actualiza con la fecha real del host | Fallo al abrir: mensaje en la fila y la lista sigue |
| L4 | «Continuar» del menú abre la última carrera abierta que se pueda abrir | Ninguna se puede abrir: «Continuar» no aparece |
| L5 | Una segunda instancia de la app no arranca: enfoca la ventana abierta (`requestSingleInstanceLock`) | Fichero bloqueado por otro proceso: `career-busy` y no se escribe nada |
| L6 | `PRAGMA quick_check` al abrir; si falla, `career-damaged` y la fila lo dice | Fichero truncado; fichero de otra app con una tabla `meta` |

### Nueva carrera

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| N1 | «Nueva carrera» pide nombre, contenido (real o ficticio), equipo (selector del plan 14) e ironman (apagado); «Empezar» crea el fichero, manda `career.create` y abre el Inicio | Nombre vacío: «Equipo Año». Más de 60 caracteres: no deja escribir más. Dos carreras con el mismo nombre: válido, el id las distingue |
| N2 | Nombre e ironman viven en `meta`, no en el estado del núcleo: no cambian hechos ni simulación | |
| N3 | Ironman se elige solo al crear y una línea dice qué cambia ([P3](#p3-qué-cambia-el-ironman)) | No aparece en Ajustes ni en la carrera |
| N4 | Si crear falla (disco lleno, `career.create` rechazado), no queda ningún fichero a medias | ES y EN |

### Guardado continuo

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| G1 | No hay botón «Guardar»: cada comando aceptado ya está en disco al responder (plan 13, P1) | |
| G2 | Si una escritura falla, un diálogo dice «No se pudo guardar» con el motivo en palabras; la carrera queda en el último estado guardado y el siguiente comando lo vuelve a intentar | Disco lleno; carpeta de solo lectura |
| G3 | Cerrar la app con una carrera abierta espera al comando en curso, hace checkpoint del WAL y cierra la base | Proceso matado: al reabrir, lo mismo que el último `COMMIT` (plan 13, P2) |

### Copias

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| B1 | Al cruzar el primer día de un mes del juego, tras el `COMMIT`, el host hace una copia con `backup()` de `node:sqlite`; se guardan las 3 últimas y la cuarta borra la más antigua ([P1](#p1-cuándo-se-copia)) | Un «Continuar» que cruza dos meses: una sola copia, al final |
| B2 | Antes de migrar o subir de versión (plan 13, #730) y antes de restaurar, se hace una copia de seguridad aparte, que no rota con las mensuales; se guarda la última | La migración falla: el fichero original no cambia y la copia está |
| B3 | Una copia pasa `quick_check` y, abierta, da los mismos hechos y estado que la carrera en esa posición | Copia hecha con la serie del usuario a medias |
| B4 | «Copias» lista las de una carrera con fecha del juego y fecha real; «Restaurar» guarda la actual como copia de seguridad y pone la elegida en su lugar ([P2](#p2-qué-hace-restaurar)) | Copia de un esquema anterior: se migra al abrirla |
| B5 | Ironman: ni «Copias» ni «Restaurar» en la interfaz, y el host rechaza `careers.restore` con `ironman` | Excepción: una carrera ironman `damaged` ofrece su última copia para recuperarla |
| B6 | «Borrar» pide confirmación (`AlertDialog` del ui-kit) y borra el fichero, `-wal`, `-shm` y sus copias | No se puede borrar la carrera abierta: «Cargar» solo existe fuera de la carrera |

### Exportar e importar

| ID | Comportamiento | Caso límite |
| --- | --- | --- |
| X1 | «Exportar»: main abre el diálogo de guardar (nombre por defecto `<nombre>.rlcareer`) y el host escribe ahí una copia coherente con `backup()`. El renderer nunca manda la ruta | Diálogo cancelado: nada. Ruta sin permiso: mensaje |
| X2 | «Importar» (en «Cargar»): main abre el diálogo de abrir; el host comprueba que es SQLite, que `meta` es válida (Zod) y `quick_check`, la copia a la carpeta de carreras con un id nuevo y la migra si es antigua | `too-new`: `career-too-new` y no se copia. No es una carrera: `career-invalid`. El mismo fichero dos veces: dos carreras |
| X3 | La importada conserva nombre e ironman; si el nombre ya existe, añade « (2)» | |
| X4 | Exportar e importar da los mismos hechos y estado (propiedad sobre carreras cortas) | |
| X5 | El host solo lee tablas del fichero importado; nunca ejecuta SQL que venga en él | `meta` con campos de más o de otro tipo: `career-invalid` |

### Rendimiento (benchmark fuera del CI, como `season-size.bench`)

| ID | Comportamiento |
| --- | --- |
| V1 | `careers.list` con 20 carreras de un año tarda menos de 500 ms |
| V2 | Una copia mensual de una carrera de 64 MB no retrasa el siguiente comando más de 100 ms (copia por pasos, `rate` de `backup()`) |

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
    month-<AAAA-MM>.sqlite         copias mensuales, las 3 últimas
    safety.sqlite                  la última copia de seguridad
```

`meta` (plan 13) suma `name`, `ironman`, `team`, `content_label` y `last_opened`. La fecha del juego ya está ahí. `last_opened` la escribe el host con su reloj: el núcleo no la ve.

### Quién hace qué

| Proceso | Hace |
| --- | --- |
| Renderer | Pantallas; llama a `window.riftlegends.careers` (preload) |
| Main | Relevo con el marco emisor comprobado (como los ajustes); diálogos de exportar e importar; `requestSingleInstanceLock` |
| `utilityProcess` | `CareerLibrary` de `packages/persistence`: listar, crear, borrar, copiar, restaurar, exportar e importar. Es el único que abre los SQLite |

Las operaciones del gestor no son de una sesión: tocan ficheros, no el estado del núcleo. Van por una operación nueva del host, `library`, con su esquema Zod en `packages/contracts/careers.ts`, junto a `open`, `send` y `query`. Las rutas de exportar e importar las pone main a partir de su diálogo; el renderer solo manda ids.

### Copias

- **Cómo:** `backup(db, path, { rate })` de `node:sqlite` (Node 22.16 o posterior; la app usa Node 26). Copia por pasos sin bloquear la base y sirve tal cual para exportar (consultado con Context7).
- **Cuándo:** al cruzar el primer día de un mes del juego (B1) y antes de cada operación que reemplaza el fichero (B2).
- **Coste:** 3 copias de un año ocupan hasta unos 190 MB (64 MB por año, plan 13). Con varios años, el tamaño crece; se revisa en la Fase 6.

### Restaurar

Cierra la sesión, hace la copia de seguridad de la actual, reemplaza el fichero por la copia elegida y reabre con `career.load`. Así un restaurar se puede deshacer restaurando `safety.sqlite`.

### Ironman

Un dato de `meta`. Sin efecto en la simulación. En la Fase 5 solo oculta y rechaza restaurar copias (B5), porque todo lo demás ya se guarda solo y una serie empezada no se abandona.

### Pantallas

| Pantalla | Contenido |
| --- | --- |
| Nueva carrera | Nombre, contenido (dos opciones), selector de equipo del plan 14, interruptor «Ironman» con su línea, «Empezar» |
| Cargar | Lista de carreras (L2), «Importar» arriba; «Copias» abre un diálogo con las copias y «Restaurar» |

Las dos caben en 1280×720 sin scroll de página, con los textos en ES y EN. Los avisos de error son texto en la fila o un diálogo, nunca insignias.

### Errores nuevos

`career-busy`, `career-damaged`, `career-invalid`, `ironman` y `save-failed`, traducidos en los catálogos. `career-too-new` y `unknown-career` ya los define el plan 13.

## 4. Troceado en issues

Milestone «Fase 5 — Carrera v1», labels `area:persistence` y `area:ui`. Se crean al aprobar el plan.

| # | Issue | Tests | Depende de |
| --- | --- | --- | --- |
| 1 | `feat(persistence): career library that lists, creates and deletes career files` | L1, L6, N2, N4, B6 (núcleo), V1 | #729 |
| 2 | `feat(desktop): careers IPC through main and the preload` | L1 por IPC, X5 | #1 |
| 3 | `feat(desktop): new career screen with name, content, team and ironman` | N1, N3 | #2, selector de equipo del plan 14 |
| 4 | `feat(desktop): load screen, Continue and a single app instance` | L2 a L5, B6 (pantalla) | #2, menú principal del plan 14 |
| 5 | `feat(persistence): monthly rotating backups and a safety copy before replacing a career` | B1 a B3, V2 | #1, #730 |
| 6 | `feat(desktop): restore a backup, ironman rules and damaged careers` | B4, B5 | #4, #5 |
| 7 | `feat(desktop): export and import a career file` | X1 a X4 | #2, #5 |
| 8 | `feat(desktop): report failed saves and close the career cleanly` | G1 a G3 | #729 |
| 9 | `test(e2e): manage careers end to end` | E1, E2 | #3, #4, #6, #7 |

## 5. Preguntas para el usuario

### P1. Cuándo se copia

| Opción | A favor | En contra |
| --- | --- | --- |
| **A. Al empezar cada mes del juego**, las 3 últimas | Puntos de vuelta claros («principios de marzo»); no depende de cuánto se juegue | Unos 3 meses de margen como mucho |
| B. Al cerrar la carrera (menú o salir), las 3 últimas | Nunca durante el juego | Una sesión larga sin cerrar no deja copias |
| C. Cada N minutos reales | Margen constante en tiempo real | Copias en mitad de un avance; puntos de vuelta sin sentido en el juego |

**Recomendación: A**, más la copia de seguridad antes de migrar o restaurar (B2).

### P2. Qué hace «Restaurar»

| Opción | A favor | En contra |
| --- | --- | --- |
| **A. Reemplaza la carrera** y guarda la actual como copia de seguridad | Una sola carrera; se puede deshacer | La copia de seguridad anterior se pierde |
| B. Crea una carrera nueva desde la copia | No toca la original | La lista se llena de copias de la misma carrera |

**Recomendación: A.**

### P3. Qué cambia el ironman

| Opción | A favor | En contra |
| --- | --- | --- |
| **A. Sin restaurar copias** (salvo recuperar un fichero dañado); exportar e importar siguen | Protege contra el «guardar y repetir» sin perder la carrera por un fallo | Exportar e importar un fichero viejo sigue siendo posible |
| B. Además, sin exportar | Cierra ese hueco | No se puede pasar la carrera a otro ordenador |

**Recomendación: A.** Es un reto que el usuario se pone a sí mismo; no hace falta blindarlo.

### P4. Formato del fichero exportado

| Opción | A favor | En contra |
| --- | --- | --- |
| **A. El SQLite tal cual**, con extensión `.rlcareer` | Sin código de más; se abre con cualquier visor de SQLite | Unos 60 MB por año |
| B. SQLite comprimido con `node:zlib` | Mucho más pequeño | Comprimir y descomprimir al exportar e importar |

**Recomendación: A.** Si el tamaño molesta con varios años, B se añade sin cambiar nada más.

### P5. Guardados manuales

| Opción | A favor | En contra |
| --- | --- | --- |
| **A. No hay**: todo se guarda solo y «Exportar» hace de copia manual | Menos pantallas; el ironman tiene sentido | Quien quiera un punto fijo tiene que exportar |
| B. «Crear copia ahora», fuera de la rotación | Punto de vuelta cuando el usuario quiera | Otra lista de copias que gestionar |

**Recomendación: A.**
