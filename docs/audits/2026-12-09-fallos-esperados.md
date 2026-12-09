# Fallos esperados y tests apartados (09-12-2026)

Estado: vigente. La deuda de tests solo puede bajar; la vigila [`test-debt.test.ts`](../../packages/ui-kit/test/test-debt.test.ts) ([#1249](https://github.com/nbfrodri/riftlegends/issues/1249)). Cuando se cierre un issue, se borra su fila y se baja el tope en el mismo PR.

**Tope: 18**

## Qué cuenta

El test lee el código fuente; no ejecuta nada. Cuenta como una unidad cada sitio del fuente que es:

- un `test.fails` o `it.fails` escrito tal cual;
- un `"misses"`: el estado que convierte un límite de la calibración en `test.fails` (en un mapa de estados, en una llamada de banda o en un ternario). No cuentan el tipo ni el `=== "misses"` que lo lee;
- un `.skip(` incondicional (su primer argumento es un título) y `xit`, `xtest` o `xdescribe`.

No cuentan los apartados por la máquina o el entorno, que se ejecutan en otro sitio: `skipIf`, `runIf` y `test.skip(condición, motivo)` (Windows, root, Xvfb, el `RIFT_BENCH` de los benches, la pantalla pequeña del E2E).

Un sitio puede dar varios tests: un `"misses"` dentro de `describe.each(POOLS)` es un fallo esperado por pool. El tope cuenta sitios, no tests.

## Inventario

Cada fila es un fichero, el issue que lo cierra y cuántos sitios cubre. El test comprueba que la suma por fichero coincide con el fuente, que cada fila cita un issue y que el total es el tope.

| Fichero | Issue | Sitios | Qué |
| --- | --- | --- | --- |
| `packages/core/match/calibration/calibration.test.ts` | #1228 | 1 | K9, «engage over poke»: −0,17 pp. Se revisa la escala de los cruces |
| `packages/core/match/calibration/calibration.test.ts` | #1197 | 1 | K35, anciano: demasiados ancianos porque los dragones no siempre se disputan al salir |
| `packages/core/match/calibration/calibration.test.ts` | #1192 | 1 | P90 de la ventaja del ganador, pool real: 19.997 frente al límite de 20.000 |
| `packages/core/match/calibration/calibration.test.ts` | #902 | 4 | K35, primer dragón y primer barón (P50 y P90): hasta que el plan 35 mueve los objetivos a su parche (cadena #910 a #912). El issue está cerrado y no hay otro abierto para esto |
| `packages/core/match/calibration/calibration.test.ts` | #326 | 1 | K6, top del pool control: todos los campeones son carry y su cuota de bajas sube al 23,8 %. El issue está cerrado y el límite es el del rol entero |
| `packages/core/match/calibration/calibration.test.ts` | #508 | 10 | K23 a K27, jugadas especiales contra las timelines pro. Pendientes de calibrar; el issue está cerrado y no hay otro abierto |

## Cómo cambia

- Un arreglo que devuelve un límite a `test` (o borra un skip) baja el tope en su PR.
- Subir el tope lo decide el usuario. Los PR de la cadena `sim:` que cambian la cuenta (#1247 y #907) lo ajustan en el suyo.
