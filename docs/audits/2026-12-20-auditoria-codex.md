# Auditoría de Codex verificada (20-12-2026)

Estado: hallazgos con issue (#1828 a #1840) y propuestas de triaje pendientes del usuario. Cuando se cierren, archivar en `docs/archive/audits/`.

- **Alcance:** `main` en `d786caf2a`. Cinco informes en solo lectura de Codex remoto: datos y persistencia, rendimiento y arquitectura, interfaz y accesibilidad, tests y CI, y triaje de issues y PR.
- **Método:** cada hallazgo se comprobó contra el código, sus llamadas y GitHub, sin fiarse del informe. Pruebas desechables, sin commitear: una de `season.playDay` por lotes (R1), un renombrado en un repo de prueba (T15), Biome sobre una copia de `calendar-fixtures.ts` (T13) y el contraste con los tokens (I9). No se ejecutaron la suite completa, los E2E ni la calibración.

## Resumen

**Lo más grave es R1:** si falla el guardado del segundo lote de un día, el reintento pierde para siempre los hechos de esas series. Las proyecciones y las estadísticas dejan de cuadrar con la temporada. El resto son casos límite de recuperación, diálogos que prometen algo falso, guardas de CI que pasan sin evidencia y dos mecánicas de E10 que no se ven.

Codex exageró la gravedad y no comprobó si un camino real de la app llega a cada caso: de sus 15 hallazgos críticos o altos, solo R1 sigue alto. No inventó código: ninguno es falso, aunque 3 de rendimiento son ciertos y de coste despreciable.

| Área | Confirmados | Parciales | Descartados | Ya en un issue |
| --- | --- | --- | --- | --- |
| Datos y persistencia (D) | 6 | 7 | 0 | 0 |
| Rendimiento y arquitectura (R) | 11 | 2 | 3 | 1 |
| Interfaz, accesibilidad e i18n (I) | 15 | 3 | 0 | 0 |
| Tests, deuda y CI (T) | 17 | 5 | 0 | 0 |
| Triaje de issues y PR | 18 | 10 | 6 | — |

Gravedad tras verificar: 1 alta (R1), 10 medias y el resto bajas. I17 junta dos hallazgos de Codex. Las notas de la cadena `sim:` y las propuestas de triaje no llevan issue nuevo.

## Datos y persistencia

| Id | Hallazgo | Gravedad | Evidencia | Verificación | Issue |
| --- | --- | --- | --- | --- | --- |
| D1 | Restaurar `safety` escribe la carrera actual en esa copia antes del último renombrado; si este falla, se pierde el punto que se quería recuperar | Media | `persistence/backups.ts:211-219`, `atomic.ts:159-176` | Confirmado | #1829 |
| D2 | Un error de E/S pasajero al leer la meta cuenta como daño: se restaura sin copia de seguridad | Media | `library.ts:297-310`, `:445-463`, `:483-498` | Confirmado | #1829 |
| D3 | Un JSON roto en la migración no marca la carrera como dañada: «Abrir» da `internal-error` y una ironman no ofrece copias. Restaurar sí la ve dañada | Baja | `library.ts:544-583`, `store.ts:307-333`, `careers/load-screen.tsx:177-210` | Parcial: solo con el JSON roto y el SQLite sano | #1829 |
| D4 | La rotación mensual ordena por nombre: tras restaurar una copia anterior, la copia nueva se borra al momento | Media | `backups.ts:60-70` | Confirmado | #1829 |
| D5 | Un borrado marcado que falla al arrancar deja la carrera en la lista; el siguiente arranque la borra con lo jugado | Baja | `leftovers.ts:133-165` | Parcial: corte, fichero bloqueado y jugar una carrera ya borrada | #1835 |
| D6 | Borrar quita el WAL antes que el fichero; si el fichero falla, queda sin su WAL | Baja | `leftovers.ts:138-142`, `store.ts:153-160` | Parcial: cerrar hace checkpoint; solo pierde datos tras matar el proceso | #1835 |
| D7 | `syncProjections` no comprueba que existan todas las tablas de proyecciones (igual que R14) | Baja | `projections.ts:288-300` | Parcial: ningún camino de la app lo produce | #1835 |
| D8 | `closedSeasons` no detecta que falte la primera temporada archivada, o todas | Baja | `contracts/saved-career.ts:183-188` | Parcial: ningún camino de la app lo produce | #1835 |
| D9 | Una carrera de `sim_version` mayor reescribe sus proyecciones antes de rechazarse | Baja | `library.ts:548-571`, `meta.ts:44-49` | Parcial: solo escribe la caché, contra «no se escribe nada» (#730) | #1835 |
| D10 | `copyImport` no mira los bytes que escribe `writeSync` | Baja | `transfer.ts:109-124` | Parcial: en un fichero normal solo pasa con el disco lleno | #1836 |
| D11 | Un error de E/S en `quick_check` al importar sale como `career-invalid` | Baja | `transfer.ts:226-275` | Confirmado | #1836 |
| D12 | El nombre con « (2)» puede partir un emoji | Baja | `transfer.ts:293-302` | Confirmado | #1836 |
| — | La confirmación de restaurar promete deshacer también con una carrera dañada | Media | — | Confirmado: es I1 | #1830 |

## Rendimiento y arquitectura

| Id | Hallazgo | Gravedad | Evidencia | Verificación | Issue |
| --- | --- | --- | --- | --- | --- |
| R1 | El segundo lote de `playDay` cambia el `dayLog` de la sesión retenida; tras `save-failed`, el reintento salta esas series y sus hechos no se guardan nunca | **Alta** | `core/competition/season-day.ts:39`, `season-play.ts:103-140`, `persistence/command.ts:48-64` | Confirmado con prueba: el log retenido pasa de 53 a 107 hechos | #1828 |
| R2 | Una carrera abierta con otra `SIM_VERSION` a mitad de día graba las series nuevas con la versión vieja: salen como no reproducibles | Baja | `season-play.ts:84-90`, `career/saved-season.ts:164-175`, `season-records.ts:102-110` | Confirmado | #1828 |
| R3 | Reiniciar Torneo o la exhibición no cierra la sesión anterior en el núcleo | Baja | `renderer/tournament/tournament-run.ts:35-52`, `competition/season.ts:31-65` | Confirmado; memoria sin medir | #1838 |
| R4 | Exportar no aplica el límite de 1 GiB de importar | Baja | `transfer.ts:36`, `:52-88` | Confirmado; unas 20 temporadas | #1836 |
| R5 | Cargar valida y tira las series de todas las temporadas cerradas | Baja | `store.ts:290-293`, `contracts/saved-career.ts:200-221` | Confirmado | #1837 |
| R6 | Rehacer las proyecciones lee todos los hechos de una vez (en cada importación) | Baja | `projections.ts:300-318` | Confirmado | #1837 |
| R7 | Con el disco lento pueden quedar varias instantáneas mensuales en memoria; #1417 aceptó una | Baja | `backups.ts:75-109` | Confirmado | #1837 |
| R8 | Importar lee y descomprime el fichero entero en memoria | Baja | `transfer.ts:141-151` | Confirmado | #1837 |
| R9 | Al salir de la carrera quedan en la caché del renderer claves de la sesión con `gcTime` infinito | Baja | `careers/careers.tsx:214-226`, `career-series.tsx:25-34`, `career-layout.tsx:60-69` | Confirmado | #1838 |
| R10 | `localeCompare` sin idioma en el núcleo: el top 5 de campeones del perfil cambia con el idioma del sistema | Baja | `core/competition/team-profile.ts:101` | Confirmado; no toca la simulación | #1840 |
| R11 | Abrir una serie de la IA la simula una vez por mapa | — | `season-records.ts:98-120` | Ya en un issue | #1776 (PR #1820) |
| R12 | La serie del usuario ya terminada se sigue guardando en cada comando hasta la siguiente | Baja | `season-human.ts:133-150`, `career/saved-season.ts:74-76` | Confirmado; #1824 cubre solo la serie en curso | Propuesta P14 |
| R13 | Cada `useCoreQuery` se suscribe a los hechos; dos pantallas invalidan la misma clave | Baja | `renderer/core/index.tsx:85-89`, `:141-152` | Parcial: las peticiones IPC dobles no se comprobaron | Propuesta P15 |
| R14 | Igual que D7 | Baja | `projections.ts:288-300` | Duplicado de D7 | #1835 |

## Interfaz, accesibilidad e i18n

| Id | Hallazgo | Gravedad | Evidencia | Verificación | Issue |
| --- | --- | --- | --- | --- | --- |
| I1 | La confirmación de restaurar promete que se puede deshacer, también con una carrera dañada, que no guarda copia (contra la decisión de #1549) | Media | `es.json:158`, `en.json:158`, `careers/backups-dialog.tsx:59-60`, `backups.ts:215` | Confirmado | #1830 |
| I2 | Con una restauración en curso, los demás «Restaurar» siguen activos y Escape oculta su estado | Baja | `backups-dialog.tsx:54-69`, `:136-141` | Parcial: el host las hace en serie | #1830 |
| I3 | «No se pudo guardar» se abre fuera del `<dialog>` modal de la previa, que deja inerte el resto | Baja | `careers/pre-series.tsx:89`, `core/index.tsx:46-74` | Parcial: sin reproducir en Electron; el error ya sale en línea | #1830 |
| I4 | Las marcas «poca movilidad» y «support melee» de E10 se filtran con las causas a 0 y no se ven | Media | `core/match/attribution/champion-weights.ts:138-165`, `renderer/match/event-feed.tsx:56-58` | Confirmado y corregido en #1831, solo en el renderer | #1831 |
| I5 | La ficha del campeón no dice si es melee | Media | `contracts/draft/ai.ts:442-449`, `renderer/draft/board/champion-card.tsx:18-41` | Confirmado y corregido en #1831; corrige V5 de la auditoría del 16-12 | #1831 |
| I6 | El tooltip abierto no se refresca: una recarga de hechizo queda desfasada | Baja | `ui-kit/components/tooltip.tsx:75-84`, `:115` | Confirmado | #1839 |
| I7 | Atributos, estimados y fórmulas solo se explican con ratón | Baja | `draft/board/player-card.tsx:313-341`, `database/player-stats.tsx:173-194` | Confirmado | #1839 |
| I8 | Con 3 causas o menos, los pesos solo están en un tooltip no enfocable | Baja | `match/cause-tags.tsx:174-180` | Confirmado | #1839 |
| I9 | Los atributos atenuados quedan en 3,21:1 | Baja | `player-card.tsx:311`, `ui-kit/tokens.css:3-6` | Confirmado; la atenuación está decidida (estilo-visual, 23-11), el contraste no | #1839 |
| I10 | Escape con el foco en el panel del jugador no lo cierra | Baja | `draft/board/draft-board.tsx:75-76`, `:187-195` | Parcial: la exclusión de `details` es a propósito para la selección | #1839 |
| I11 | Tras pulsar un filtro de celda del Mercado, Enter abre la ficha | Baja | `ui-kit/components/data-table.tsx:269-274`, `database/player-columns.tsx:41-62` | Confirmado | #1839 |
| I12 | Cambiar a «reducir movimiento» a mitad de turno deja la transición del temporizador | Baja | `draft/turn-controls.tsx:52-61` | Confirmado; muy raro | #1839 |
| I13 | Desde los líderes, la ficha abre la línea con más partidas, no la de la liga elegida | Baja | `database/stat-leaders.tsx:214-222`, `player-stats.tsx:33`, `:55` | Confirmado con Keine (LCP 15, CBLOL 29) | #1840 |
| I14 | Los grupos de causas exponen `favored`, `against` y `contest` al lector | Baja | `match/cause-tags.tsx:94` | Confirmado | #1839 |
| I15 | Un error de las consultas de estadísticas deja la ficha en blanco | Baja | `database/stats-queries.ts:78-130`, `card-stats.tsx:63` | Confirmado | #1840 |
| I16 | La tabla del resultado no da el rol al lector | Baja | `draft/result-table.tsx:160-164` | Confirmado | #1839 |
| I17 | Plurales fijos («1 victorias», «0 of 1 days») y empate de oro atribuido al azul | Baja | `es.json:1153`, `en.json:1685`, `match/gold-chart.tsx:62` | Confirmado | #1840 |

## Tests, deuda y CI

| Id | Hallazgo | Gravedad | Evidencia | Verificación | Issue |
| --- | --- | --- | --- | --- | --- |
| T1 | Los `it.fails` de K4 juntan muestra, suelo y techo: una regresión del suelo no se ve | Media | `core/match/calibration/calibration.test.ts:115-120`, `:1255-1272` | Confirmado | Nota de la cadena |
| T2 | Si `gh` falla en `main_red`, la cola sigue | Baja | `scripts/queue.sh:16-23` | Parcial: `ship.sh` también usa `gh` y fallaría después | #1832 |
| T3 | `ship.sh` no comprueba los `git push` y puede fusionar la cabeza remota anterior | Media | `scripts/ship.sh:70`, `:84`, `:95` | Confirmado | #1832 |
| T4 | El modelo de cortes no exige la carrera importada tras volver a arrancar | Baja | `persistence/test/crash.test.ts:63-75`, `:138-160` | Confirmado | #1834 |
| T5 | El trinquete de fallos esperados no puede llegar a 0, que es la salida de la 3.5 | Media | `ui-kit/test/test-debt.test.ts:153-156`, `:192-195` | Confirmado | #1833 |
| T6 | `test.skip(` en varias líneas, `.skip.each` o título en variable no cuentan | Baja | `test-debt.test.ts:41` | Confirmado | #1833 |
| T7 | K25 escribe `pool === "real" ? "misses" : "misses"`: dos sitios para un fallo | Baja | `calibration.test.ts:506` | Confirmado | Nota de la cadena |
| T8 | El informe de calibración acepta bloques solapados | Baja | `scripts/calibration-report.mjs:7-21` | Confirmado | #1833 |
| T9 | La guarda de cobertura del informe solo compara números de K | Baja | `core/test/calibration-report-coverage.test.ts:20-51` | Confirmado | #1833 |
| T10 | Un trozo de mutación sin mutantes válidos puntúa 100 % | Baja | `scripts/mutation-score.mjs:33-36` | Confirmado | #1833 |
| T11 | Stryker muta los `*.fixtures.ts` del núcleo | Baja | `stryker.config.json:8-13` | Confirmado | #1833 |
| T12 | El E2E del broadcast exige p95 ≤ 100 ms en el CI compartido | — | `e2e/draft-broadcast.spec.ts:179` | Parcial: choca con «sin presupuestos de reloj» (08-12) y el umbral S1 (20-11) | Propuesta P13 |
| T13 | La excepción de complejidad de `*-fixtures.ts` cubre `calendar-fixtures.ts`, de producción, con dos funciones de 17 y 32 | Media | `biome.json:62-75`, `competition/calendar-fixtures.ts:70`, `:99` | Confirmado con Biome | #1833 |
| T14 | La descarga de las capturas no se comprueba | Baja | `ship.sh:80-83` | Parcial: el job visual del CI lo detectaría | #1832 |
| T15 | Renombrar `.ts` a `.md` se clasifica como PR de solo documentación | Baja | `.github/workflows/ci.yml:36-39` | Confirmado en un repo de prueba | #1832 |
| T16 | El E2E del broadcast solo mira el renderer de la última muestra | Baja | `draft-broadcast.spec.ts:172-174` | Parcial | #1834 |
| T17 | Los tests de bloqueo de la caché compiten con 200 ms fijos | Baja | `main/assets/cache-locks.test.ts:16-30`, `cache-clear.test.ts:138-157` | Confirmado | #1834 |
| T18 | Borrar durante una copia espera 100 ms fijos | Baja | `persistence/test/restore.test.ts:575` | Confirmado | #1834 |
| T19 | Cinco aserciones negativas del avance esperan 20 ms | Baja | `test/advance-stop.test.tsx:194`, `:212`, `advance-draw.test.tsx:282`, `:306`, `:329` | Confirmado | #1834 |
| T20 | `fights.test.ts` hace 28.000 resoluciones en el grupo rápido | Baja | `core/match/fights.test.ts:133`, `:169` | Parcial: sin medir | Nota de la cadena |
| T21 | En local con Xvfb, el segundo proceso de un E2E usa el entorno Wayland | Baja | `e2e/single-instance.spec.ts:12-22`, `first-frame.spec.ts:202-204` | Confirmado | #1834 |
| T22 | `docs/libraries.md` fija `react-virtual` en 3.14.26; se usa 3.14.32 | Baja | `docs/libraries.md:38`, `ui-kit/package.json:16` | Confirmado | #1833 |

## Notas para la cadena `sim:`

Sin issue nuevo: tocan `core/match` o la calibración.

- **T1:** al cerrar #1672, separar en K4 la aserción de la muestra y la de cada límite, para que solo el límite aprobado sea fallo esperado.
- **T7:** al tocar K25 (#540), escribir `"misses"` una vez; el tope baja en 1 sin arreglar nada, así que conviene hacerlo en un PR que lo diga.
- **T20:** medir `fights.test.ts` con carga; si compite, al grupo lento sin cambiar muestras.
- **#1751:** quitar los snapshots por minuto de las partidas IA debe conservar lo que piden las estadísticas de #1332 y #1374 (marcas a los 10 y 15 minutos), también en partidas de menos de 15 minutos.

## Propuestas de triaje

Las decide el usuario; no se ha editado ni cerrado ningún issue.

| Id | Propuesta | Issues | Por qué |
| --- | --- | --- | --- |
| P1 | Pasar a la Fase 6 lo que necesita, o sacar de ella lo que depende de la Fase 7 | #1056, #1641, #1289, #1642 (Fase 7) frente a #1689, #1690, #1695, #1704, #1707 (Fase 6) | Su troceado pide esas dependencias (`plans/16-regens-y-retiradas.md:347-357`, `plans/50-roles-del-jugador.md:236-244`): #1382 no puede cerrar la Fase 6 tal como está |
| P2 | Añadir #1742 como dependencia de #1624 y #1696 | #1624, #1696, #1742 | Las rondas semanales y de cierre cambian M4 (`plans/17-decisiones-de-jugadores.md:208`), y las bandas se medirían antes |
| P3 | Poner en el orden de la cadena los `sim:` abiertos que no están | #1672, #1811, #1812, #1813, #1750, #1751, #1536, #1571, #1577 | No figuran en la tabla del plan general (`plans/00-plan-general.md:93-120`) |
| P4 | Cerrar tras comprobarlo en el informe de tres bloques: #1473, #1536, #1571. Cerrar el paraguas #1498. Ajustar el título a lo que queda: #1254 (solo barón), #1471 (K47 jungla pasa; K25 pasó a #540), #1104 (la casilla fue a #1506), #1267 (Ghost en #1667) | — | Ninguno de los tres primeros tiene ya sitios en el inventario de fallos esperados; #1526–#1528 están cerrados; lo demás ya está en comentarios, no en el título |
| P5 | Un solo dueño para «conoce al manager» y el motivo de moral al irse | #1764 (plan 52, J1 y J4) frente a #1777 y #1767 (plan 21, G7 y G8) | Reglas distintas (2 temporadas frente a confianza «Buena») para el mismo efecto: se contaría dos veces. También aclarar M2 de #1619 frente a W5 de #1742 |
| P6 | Anotar que un campo nuevo en la copia del contenido de la carrera sube el esquema | #1701, #1721, #1731 | `savedContent` es estricto (`contracts/saved-career.ts:33-39`); sin subir el esquema, una versión anterior vería la carrera como dañada y no como `career-too-new` (precedente v12) |
| P7 | Anotar en #1741 días con signo y un nuevo «ningún día» | #1741, #1353 | `expires` es `z.int().min(0)` y −1 significa «nada jugado» (`contracts/career/facts.ts:50`, `saved-career.ts:17`, `core/career/offer-flow.ts:53-55`) |
| P8 | Decidir qué pasa si un club de la IA no puede llegar al mínimo de plantilla sin pasar el tope | #1742, #1611, #1763 | W5 obliga a completar y L2 prohíbe pasar el tope; los contratos se respetan si el tope baja |
| P9 | Actualizar #1102 a la decisión del 16-12 (despido en cada veredicto, vacantes a mitad de temporada) y añadir #1760 y #1604 a sus dependencias. Añadir a #1102 o #1760: tras el despido, los resultados del club ya no son del manager | #1102, #1105, #1760, #1604, #1722 | `core/career/projections.ts:177-199` mantiene el club tras `career.sacked` y `trajectory.ts:68-73` da los títulos por año y club |
| P10 | Que las series IA guarden lo que su repetición necesita, o se marquen como no reproducibles, cuando cambien alineaciones, parches o lectura del meta | #1705, #999, #998, #1595 | La repetición usa el contenido actual (`season-records.ts:98-117`); D3 del plan 13 pide el mismo timeline |
| P11 | Añadir #1797 y #1798 a las dependencias de #1799 | #1799 | R2 del plan 53 excluye staff y leyendas, que llegan con esos issues |
| P12 | Abrir los planes que faltan | Mercado del usuario (segunda parte del plan 17), contratación de staff (ampliación del plan 29), editor de formatos (#1518 lo da «por escribir»), empaquetado y releases (plan 25, Fase 11) | Ningún issue los cubre; dependen de ellos #1617, #1620, #1622, #1743, #1441, #1692, #1765, #1778, #1518, #976 y #703 |
| P13 | Decidir el umbral de latencia del broadcast en el CI | E2E `draft-broadcast` | La fila del 20-11 lo fija en 100 ms; la del 08-12 prohíbe presupuestos de reloj en máquinas compartidas |
| P14 | Ampliar #1824 a la serie del usuario ya terminada (R12) | #1824 | Sigue en el estado y se guarda en cada lote hasta la serie siguiente |
| P15 | Ampliar #1753 para suscribirse a los hechos una vez por proveedor (R13) | #1753 | Mismo trabajo de predicados compartidos |
| P16 | Fusionar en serie #1816, #1817 y #1818 y recalcular `quality-ratchets.json` | PR #1816, #1817, #1818 | Los tres tocan los topes y dos, `season-human.ts`; #1828 debe ir después |

## Descartados

| Hallazgo de Codex | Motivo |
| --- | --- |
| R: estadísticas de la temporada anterior ordenan a todos para un jugador | 399 filas: coste despreciable |
| R: estadísticas de carrera con consultas de más | 1 a 3 consultas por ficha |
| R: la reproducción recorre los hechos en cada muestra | Unas 30 pasadas cortas cada 250 ms; sin coste medible |
| Triaje: la Fase 3.5 aún no puede cerrar | Es el estado conocido; #1381 ya depende de lo que falta |
| Triaje: #1255 y #1811 se pisan | El test y el inventario ya separan el P10 de bajas (#1811) del de participación (#1255) |
| Triaje: conflicto de #1787 con la edad y el scouting | Es justo lo que resuelve #1787 |
| Triaje: tres issues cambian la versión de las proyecciones | Coordinación normal de la cola |
| Triaje: dividir la calibración (#951) rompe la guarda de cobertura | La guarda falla a la vista, no en silencio |
| Triaje: #1820 podría no contar las simulaciones reales | El PR añade `season-map-replay.test.ts`, que las cuenta |
| Triaje: los PR parciales cerrarían su issue | #1816, #1817 y #1818 usan `Refs`, no `Closes` |
