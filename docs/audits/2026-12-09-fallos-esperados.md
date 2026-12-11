# Fallos esperados y tests apartados (09-12-2026)

Estado: vigente. La deuda de tests solo puede bajar; la vigila [`test-debt.test.ts`](../../packages/ui-kit/test/test-debt.test.ts) ([#1249](https://github.com/nbfrodri/riftlegends/issues/1249)). Cuando se cierre un issue, se borra su fila y se baja el tope en el mismo PR.

**Tope: 20** (de 19 a 20 con K20 margen 2 hasta #1465, aprobado por el usuario el 11-12)

## Qué cuenta

El test lee el código fuente; no ejecuta nada. Cuenta como una unidad cada sitio del fuente que es:

- un `test.fails` o `it.fails` escrito tal cual;
- un `"misses"`: el estado que convierte un límite de la calibración en `test.fails` (en un mapa de estados, en una llamada de banda o en un ternario). No cuentan el tipo ni el `=== "misses"` que lo lee;
- cada nombre de un conjunto `NOMBRE_UNTIL_<issue>`: las filas que un bucle de tests aparta con `(NOMBRE_UNTIL_1228.has(fila) ? test.skip : test)(...)`;
- un `.skip(` incondicional (su primer argumento es un título) y `xit`, `xtest` o `xdescribe`.

No cuentan los apartados por la máquina o el entorno, que se ejecutan en otro sitio: `skipIf`, `runIf` y `test.skip(condición, motivo)` (Windows, root, Xvfb, el `RIFT_BENCH` de los benches, la pantalla pequeña del E2E).

El selector en sí, `(cond ? test.skip : test)` o `(cond ? test.fails : test)`, no es un sitio: cuenta lo que lo alimenta (los `"misses"` y los conjuntos `_UNTIL_`). Un selector en un fichero sin nada que lo alimente falla.

Un sitio puede dar varios tests: un `"misses"` dentro de `describe.each(POOLS)` es un fallo esperado por pool. El tope cuenta sitios, no tests.

## Inventario

Cada fila es un fichero, el issue que lo cierra y cuántos sitios cubre. El test comprueba que la suma por fichero coincide con el fuente, que cada fila cita un issue y que el total es el tope.

| Fichero | Issue | Sitios | Qué |
| --- | --- | --- | --- |
| `packages/core/match/calibration/calibration.test.ts` | #911 | 1 | K35, partidas con alma: desde #1197 los dragones salen al ritmo pro, pero se reparten más que en el pro y menos partidas llegan al alma (aprobado por el usuario el 09-12) |
| `packages/core/match/calibration/calibration.test.ts` | #1254 | 2 | K35, primer barón P50 y P90 |
| `packages/core/match/calibration/calibration.test.ts` | #1192 | 1 | P90 de la ventaja del ganador, pool real: 19.997 frente al límite de 20.000 |
| `packages/core/match/calibration/calibration.test.ts` | #1390 | 1 | P90 de la ventaja del ganador, pool de campeones reales: desde #1227, 20.393 y 20.209 en dos de tres bloques (aprobado por el usuario el 10-12) |
| `packages/core/match/calibration/calibration.test.ts` | #1389 | 1 | K42, media de CS por minuto de la jungla: desde #1227 el jungla muere como en el pro y pierde los campamentos de esos minutos, un 5,2–5,4 % bajo el pro (aprobado por el usuario el 10-12) |
| `packages/core/match/calibration/calibration.test.ts` | #1402 | 1 | K6, cuota de bajas del mid P90, pool control: aceptada el 10-12 en 6,6 y #1227 no la arregla (6,56 con 4.000 partidas; aprobado por el usuario el 10-12) |
| `packages/core/match/calibration/calibration.test.ts` | #1403 | 1 | K47, P10 del daño por minuto del top, pool real: las víctimas de #1227 mueven su daño, 10,84 % del pro con 4.000 partidas (aprobado por el usuario el 10-12) |
| `packages/core/match/calibration/calibration.test.ts` | #1255 | 1 | K6, top del pool control: todos los campeones son carry y su cuota de bajas sube al 23,8 % |
| `packages/core/match/calibration/calibration.test.ts` | #540 | 10 | K23 a K27, jugadas especiales contra las timelines pro |
| `packages/core/match/calibration/calibration.test.ts` | #1465 | 1 | K20, margen 2 en los cuatro pools: la simulación casi no tiene peleas de varias muertes antes del 14:00, donde el pro convierte poco (72 % frente al límite de 68,42; aprobado por el usuario el 11-12) |

## Cómo cambia

- Un arreglo que devuelve un límite a `test` (o borra un skip) baja el tope en su PR.
- Subir el tope lo decide el usuario. Los PR de la cadena `sim:` que cambian la cuenta (#1247 y #907) lo ajustan en el suyo.
