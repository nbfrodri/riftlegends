# Fallos esperados y tests apartados (09-12-2026)

Estado: vigente. La deuda de tests solo puede bajar; la vigila [`test-debt.test.ts`](../../packages/ui-kit/test/test-debt.test.ts) ([#1249](https://github.com/nbfrodri/riftlegends/issues/1249)). Cuando se cierre un issue, se borra su fila y se baja el tope en el mismo PR.

**Tope: 16**. Con #1397: de 20 a 19, el P90 de la ventaja del ganador vuelve a pasar en el pool real; de 19 a 18, K30 en la final vuelve a pasar; de 18 a 19, K40 del pool real pasa a fallo esperado hasta #1484; aprobado por el usuario el 12-12. Con #1399: de 19 a 20, el P90 de la cuota de bajas del mid del pool control pasa a fallo esperado hasta #1402; aprobado por el usuario el 13-12. Con #1400: de 20 a 18, K8 y el P90 del mid del pool control vuelven a pasar; de 18 a 22, la media de bajas del jungla del pool control, el mid tanque del pool real, K30 y las peleas de dos o más muertes antes del 14:00 pasan a fallo esperado hasta #1536; aprobado por el usuario el 13-12. Con #1539 sigue en 22: K30 cambia un fallo esperado por otro; aprobado por el usuario el 14-12. Con #1535 baja de 22 a 21: vuelven a pasar los tres sitios de #1536 de los roams y fallan K18 en el bloque 0 y la mediana del daño del ADC del pool de campeones reales; aprobado por el usuario el 14-12. Después baja de 21 a 20: sin respuesta tras un gank a un jungla, las peleas de dos o más muertes antes del 14:00 vuelven a pasar. Con #1548 baja de 20 a 19: vuelven a pasar, en su límite, el jungla asesino del pool de campeones reales y K40 del pool real (−2), y el P90 de la ventaja del ganador, medido en 12.000 partidas (−1); la comparación de notas de K30 pasa a fallo esperado hasta #1568 y la cuota de muertes del support del pool control hasta #1571 (+2); aprobado por el usuario el 14-12 y el 15-12. Con #1568 baja de 19 a 18. K30 mide la caída absoluta de la nota del mid y el efecto directo del temple en su línea, por decisión del usuario del 15-12. Con #1567 baja de 18 a 17. El jungla del pool real vuelve a cumplir K42 en las 1.000 partidas del test y en los tres bloques de 4.000 (#1389). En E11 sube de 17 a 19 por dos casos del pool control, las muertes del mid en K6 y las partidas con pentakill en K18 (decisión del usuario del 15-12, #1571). Con E15 (#1474) sigue en 19: vuelven a pasar K18 de control y de campeones reales y la mediana del daño del ADC de campeones reales (−3); fallan K18 del pool empaquetado (#1536) y K40 del pool real (#1673) (+2); baja a 18. K4 de la partida suelta sube de 4.900 a 5.400 partidas para seguir con más de 1.500 que van 3.000 abajo (1.568; tasa 27,2 %), en lugar de marcarlo; aprobado por el usuario (16-12). Con #1478 baja de 18 a 12: con las torres interiores al ritmo pro y el barón presionando la base sus 3 minutos vuelven a pasar la mediana del daño por minuto del jungla del pool de campeones reales (#1471), K31 (#1473), K18 del pool empaquetado (#1536), K35 de partidas con alma (#911) y las dos cuotas de muertes de K6 del pool control (#1571); K40 sigue fallando (#1673, 135 s) y K25 del pool real pasa de #1471 a #540 (decisión del usuario del 18-12). Después sube de 12 a 18, igual que en `main`: K4 de control, del empaquetado y de la partida suelta (#1672), el P10 de la cuota de bajas del top del pool control en K6 (#1811), la media de CS del jungla del pool real en K42 (#1812) y la mediana del daño del support del pool real en K47 (#1813) se salen por poco; decisión del usuario del 20-12. Con #1471 baja de 18 a 16: con las peleas pro de cada tramo, K40 del pool real vuelve a pasar (1,7, 1,8 y 1,9 min en los tres bloques; #1673), y en las 1.000 partidas del test K4 vuelve a pasar en control y en el empaquetado y falla en el pool real (#1672). K4 de la partida suelta se separa en dos tests: la muestra sigue marcada y la tasa pasa (29,6 %); decisión del usuario del 20-12.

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
| `packages/core/match/calibration/calibration.test.ts` | #1254 | 2 | K35, primer barón P50 y P90 |
| `packages/core/match/calibration/calibration.test.ts` | #1255 | 1 | K6, top del pool control: todos los campeones son carry y su cuota de bajas sube al 23,8 % (media). Desde #1396 y #1467 su P10 de bajas pasa, y desde #1397 su P90 de bajas también (vuelve a `holds`, aprobado por el usuario el 12-12); falla su P10 de participación (el mismo sitio, que sigue contando 1). K8 vuelve a pasar con #1400 (3,0; aprobado por el usuario el 13-12) |
| `packages/core/match/calibration/calibration.test.ts` | #1672 | 2 | K4: desde E18 (#1471), 32,9 % en el pool real (1.000 partidas; máximo 30), y la muestra de la partida suelta: 1.154 partidas 3.000 abajo de 5.400 (mínimo 1.500); su tasa, 29,6 %, es un test aparte que pasa (decisión del usuario del 20-12) |
| `packages/core/match/calibration/calibration.test.ts` | #1811 | 1 | K6, P10 de la cuota de bajas del top del pool control: 7,1 pp desde E17 (#1478; máximo 6,5) (decisión del usuario del 20-12) |
| `packages/core/match/calibration/calibration.test.ts` | #1812 | 1 | K42, media de CS del jungla del pool real: 5,09 % bajo el pro desde E17 (#1478; máximo 5 %) (decisión del usuario del 20-12) |
| `packages/core/match/calibration/calibration.test.ts` | #1813 | 1 | K47, mediana del daño por minuto del support del pool real: 6,0 % desde E17 (#1478; máximo 5 %) (decisión del usuario del 20-12) |
| `packages/core/match/calibration/calibration.test.ts` | #540 | 8 | K23 a K27, jugadas especiales contra las timelines pro. Desde #1395 a #1467 pasan los suelos de la mediana y el P90 de K23 y el techo de K24. Desde #1478 también K25 (partidas con shutdown) del pool real, que venía de #1471 (88 %; decisión del usuario del 18-12) |

## Cómo cambia

- Un arreglo que devuelve un límite a `test` (o borra un skip) baja el tope en su PR.
- Subir el tope lo decide el usuario. Los PR de la cadena `sim:` que cambian la cuenta (#1247 y #907) lo ajustan en el suyo.
