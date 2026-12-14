# Auditoría del turno 1: seguridad y datos, cierre de la Fase 5 (#1454)

**Tres hallazgos de gravedad media y dos de gravedad baja.** Prioridad para la recuperación de carreras. SQLite puede dar por bueno un fichero que el juego no puede abrir.

## Alcance y método

Revisión de `1a2312a01` en Linux. Seguí los mensajes desde el preload hasta el núcleo, las descargas hasta la caché y las carreras desde el guardado hasta su reapertura. Revisé también los contratos de validación, las migraciones y el orden de los hechos.

En una copia temporal, Vitest pasó 1099 pruebas de escritorio y persistencia y omitió 5 de rendimiento. Reproduje los cinco casos por separado con ajustes locales y carreras ficticias en SQLite real. Simulé el error de disco de A4. Sin E2E ni pruebas en Windows.

Se mantienen en sus informes los casos del [08-12](2026-12-08-auditoria.md) (#1160, #1163–#1167) y del [10-12](2026-12-10-tolerancia-a-cortes.md) (#1345, #1360–#1367).

## Hallazgos

Rutas relativas a `packages/persistence/`, salvo `main/`, que parte de `apps/desktop/src/`.

| ID | Gravedad | Archivo y línea | Fallo y caso comprobado | Corrección propuesta | Título del issue |
| --- | --- | --- | --- | --- | --- |
| A1 | media | `library.ts:276-285,306-315` | Una carrera ironman con estado `{}` y metadatos intactos pasa `quick_check`. Figura como `ok`, abrir devuelve `career-damaged` y tanto listar como restaurar su copia sana devuelve `ironman`. | Cuando falle la carga por daño, reflejarlo en la lista y confirmar el daño en el host antes de permitir recuperar solo la última copia válida. | `fix(careers): allow ironman recovery after saved state validation fails` |
| A2 | media | `backups.ts:193-201`, `library.ts:415-431` | Restaurar comprueba SQLite y los metadatos. Una copia con estado `{}` sustituyó una carrera sana y devolvió éxito. Al abrirla dio `career-damaged`. La anterior quedó en `safety`. | Probar la carga del temporal con las mismas validaciones que al importar antes de sustituir la carrera o sobrescribir `safety`. | `fix(persistence): validate backup contents before restoring a career` |
| A3 | media | `store.ts:204-212`, `projections.ts:297-316` | Al faltar el hecho 0 de una carrera de tres hechos, importar y abrir tuvieron éxito. La posición siguió en 3 con solo dos filas. El historial queda incompleto. | Antes de aceptar la carrera, comprobar que las posiciones cubren desde 0 hasta la posición del estado menos uno y que coinciden con las del JSON. | `fix(persistence): reject gaps in saved career facts` |
| A4 | baja | `transfer.ts:141-149`, `library.ts:464-465` | Si se llena el disco al escribir el SQLite descomprimido de un `.rlcareer` válido, el bloque que captura los errores de gzip convierte también `ENOSPC` en `career-invalid`. | Separar la escritura de la descompresión y dejar que el host traduzca el error a `save-failed` con motivo `disk-full`. | `fix(persistence): preserve disk errors when unpacking career imports` |
| A5 | baja | `main/settings.ts:29-36`, `main/index.ts:69` | Antes de abrir la ventana, main lee y analiza todo `settings.json` de forma síncrona y sin límite. Aceptó ajustes con 1 MiB de espacios. El coste de arranque crece con el fichero. | Acotar la lectura antes de analizar el JSON y usar los valores por defecto si supera el límite. | `fix(settings): bound settings file reads at startup` |

## Sin hallazgos

- **IPC y Electron.** Comprobación del marco emisor, canales específicos del preload, relevo al `utilityProcess`, validación con Zod, aislamiento, sandbox, navegación, ventanas externas, permisos, CSP y DevTools en la app empaquetada.
- **Caché y protocolo `rift-asset`.** Orígenes HTTPS permitidos de CommunityDragon, límites de descarga, validación de JSON, rutas, enlaces y tipos de respuesta.
- **Persistencia.** Límites de entrada y descompresión, versiones de esquema, migraciones transaccionales, WAL con `FULL`, escrituras atómicas y exportación. Con carreras íntegras, los reintentos y la reapertura conservaron los hechos y el estado en las pruebas de determinismo.
