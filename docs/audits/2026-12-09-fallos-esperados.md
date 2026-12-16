# Fallos esperados y tests apartados (09-12-2026)

Estado: vigente. La deuda de tests solo puede bajar; la vigila [`test-debt.test.ts`](../../packages/ui-kit/test/test-debt.test.ts) ([#1249](https://github.com/nbfrodri/riftlegends/issues/1249)). Cuando se cierre un issue, se borra su fila y se baja el tope en el mismo PR.

**Tope: 19**. Con #1397: de 20 a 19, el P90 de la ventaja del ganador vuelve a pasar en el pool real; de 19 a 18, K30 en la final vuelve a pasar; de 18 a 19, K40 del pool real pasa a fallo esperado hasta #1484; aprobado por el usuario el 12-12. Con #1399: de 19 a 20, el P90 de la cuota de bajas del mid del pool control pasa a fallo esperado hasta #1402; aprobado por el usuario el 13-12. Con #1400: de 20 a 18, K8 y el P90 del mid del pool control vuelven a pasar; de 18 a 22, la media de bajas del jungla del pool control, el mid tanque del pool real, K30 y las peleas de dos o más muertes antes del 14:00 pasan a fallo esperado hasta #1536; aprobado por el usuario el 13-12. Con #1539 sigue en 22: K30 cambia un fallo esperado por otro; aprobado por el usuario el 14-12. Con #1535 baja de 22 a 21: vuelven a pasar los tres sitios de #1536 de los roams y fallan K18 en el bloque 0 y la mediana del daño del ADC del pool de campeones reales; aprobado por el usuario el 14-12. Después baja de 21 a 20: sin respuesta tras un gank a un jungla, las peleas de dos o más muertes antes del 14:00 vuelven a pasar. Con #1548 baja de 20 a 19: vuelven a pasar, en su límite, el jungla asesino del pool de campeones reales y K40 del pool real (−2), y el P90 de la ventaja del ganador, medido en 12.000 partidas (−1); la comparación de notas de K30 pasa a fallo esperado hasta #1568 y la cuota de muertes del support del pool control hasta #1571 (+2); aprobado por el usuario el 14-12 y el 15-12. Con #1568 baja de 19 a 18. K30 mide la caída absoluta de la nota del mid y el efecto directo del temple en su línea, por decisión del usuario del 15-12. Con #1567 baja de 18 a 17. El jungla del pool real vuelve a cumplir K42 en las 1.000 partidas del test y en los tres bloques de 4.000 (#1389). En E11 sube de 17 a 19 por dos casos del pool control, las muertes del mid en K6 y las partidas con pentakill en K18 (decisión del usuario del 15-12, #1571). Con E15 (#1474) sigue en 19: vuelven a pasar K18 de control y de campeones reales y la mediana del daño del ADC de campeones reales (−3); fallan K18 del pool empaquetado (#1536), K4 de la partida suelta (#1672) y K40 del pool real (#1673) (+3); aprobado por el usuario (16-12).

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
| `packages/core/match/calibration/calibration.test.ts` | #1255 | 1 | K6, top del pool control: todos los campeones son carry y su cuota de bajas sube al 23,8 % (media). Desde #1396 y #1467 su P10 de bajas pasa, y desde #1397 su P90 de bajas también (vuelve a `holds`, aprobado por el usuario el 12-12); falla su P10 de participación (el mismo sitio, que sigue contando 1). K8 vuelve a pasar con #1400 (3,0; aprobado por el usuario el 13-12) |
| `packages/core/match/calibration/calibration.test.ts` | #1471 | 2 | Bajas por equipo bajo el pro (12,9–13,7 frente a 14,1) desde #1396 y #1467: K47, mediana del daño por minuto del jungla en el pool de campeones reales (6,1 %), y K25, partidas con shutdown en el pool real (84 %) (aprobado por el usuario el 11-12) |
| `packages/core/match/calibration/calibration.test.ts` | #1473 | 1 | K31 (0,83 pp), banda estimada de presión de línea (aprobado por el usuario el 11-12). K30 vuelve a pasar con #1397 (1,7 pp; 1,2 en 2.400 pares) |
| `packages/core/match/calibration/calibration.test.ts` | #1536 | 1 | K18, partidas con pentakill en el bloque 0 de un pool sin equipos reales. Desde E15 (#1474) es el empaquetado: 47 de 4.000 partidas (1,175 %; mínimo 1,2). Control y campeones reales vuelven a pasar (1,25 %), y la mediana del daño por minuto del ADC del pool de campeones reales también (aprobado por el usuario el 16-12) |
| `packages/core/match/calibration/calibration.test.ts` | #1571 | 2 | K6 del pool control, solo con carries (véase #1255). En 1.000 partidas, el support queda en el 17,74 % de las muertes y el mid en el 22,45 %, a 3,61 y 3,77 pp del pro. El límite es 3,5 pp. El support ya fallaba en E10 y el mid se añade en E11 |
| `packages/core/match/calibration/calibration.test.ts` | #1672 | 1 | K4 de la partida suelta con contenido ficticio: desde E15 (#1474) solo 1.413 de 4.900 partidas van 3.000 de oro abajo en el 20:00 (mínimo 1.500); la tasa queda en el 27,0 % (aprobado por el usuario el 16-12) |
| `packages/core/match/calibration/calibration.test.ts` | #1673 | 1 | K40 del pool real: desde E15 (#1474), 133 s en las 4.000 partidas del test (máximo 120; 2,2 min en el bloque 0 y 2,3 en los otros dos) (aprobado por el usuario el 16-12) |
| `packages/core/match/calibration/calibration.test.ts` | #540 | 7 | K23 a K27, jugadas especiales contra las timelines pro. Desde #1395 a #1467 pasan los suelos de la mediana y el P90 de K23 y el techo de K24 |

## Cómo cambia

- Un arreglo que devuelve un límite a `test` (o borra un skip) baja el tope en su PR.
- Subir el tope lo decide el usuario. Los PR de la cadena `sim:` que cambian la cuenta (#1247 y #907) lo ajustan en el suyo.
