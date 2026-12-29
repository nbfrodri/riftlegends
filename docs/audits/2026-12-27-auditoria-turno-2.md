# Auditoría rotativa, turno 2: rendimiento y arquitectura (27-12-2026)

Estado: 12 hallazgos con issue (#2157 a #2161). Cuando se cierren, archivar en `docs/archive/audits/`.

- **Alcance:** `main` en `6c348ae6e`. Informe de Codex local, en solo lectura, para el cierre de la Fase 3.5 (#1381).
- **Método:** lectura del código. Las cifras son cálculos sobre una carrera de 10 temporadas, **no medidas**: cada issue pide medir antes de cambiar nada.

## Resumen

**No hay nada grave.** Cuatro hallazgos son de gravedad media, y los cuatro son lecturas que crecen con las temporadas en Inicio y en Mercado. El resto es de gravedad baja.

La columna «Comprobado» dice si, además de Codex, se leyó el código citado. «Sin repasar» es solo lo que dice el informe.

| Id | Hallazgo | Gravedad | Dónde | Comprobado | Issue |
| --- | --- | --- | --- | --- | --- |
| R01 | Inicio calcula el mejor puesto histórico de los 58 clubes para enseñar seis, y lee todas las semanas del rival para usar la última | Media | `home/home-data.ts`, `core-host/career-ranking.ts`, `persistence/ranking.ts` | Inicio consulta los puestos y movimientos visibles y el último puesto del rival juntos, sin calcular récords ni leer series. | #2157 |
| R02 | El registro del Mercado lee desde enero también en la ventana de verano, porque el mínimo de los días parte de 0 | Media | `career/market-log.ts` | El registro parte de la primera apertura vigente, incluso si es anterior a enero. Solo usa el día cero si no hay ventanas. | #2158 |
| R03 | El aviso de la afición se pide todo el año y solo sale en pretemporada; cada fase que se cierra rehace lecturas de todas las temporadas | Media | `home/alert-sources.tsx`, `career/closed-year.ts`, `persistence/store.ts` | Inicio solo pide el aviso en pretemporada, cuando puede mostrarlo. | #2157 |
| R04 | El valor de mercado usa las últimas temporadas, pero lee todas y descarta el resto | Media | `career/recent-honours.ts` | Sí | #2158 |
| R05 | Cualquier hecho vuelve a calcular la lista de jugadores del Mercado | Baja | `core/index.tsx`, `career/market-lists.ts` | Sin repasar | #2158 |
| R06 | Inicio pide la edición semanal entera para enseñar una noticia | Baja | `home/home-data.ts`, `career/news/index.ts` | En parte: pide la misma consulta que Noticias | #2157 |
| R07 | Al abrir un año de Noticias, cada semana vuelve a leer trayectoria y palmarés | Baja | `career/news/index.ts`, `news/read.ts` | Noticias comparte una lectura de trayectoria y palmarés entre las semanas de cada petición. | #2159 |
| R08 | El cambio de temporada calcula dos veces los mismos premios históricos | Baja | `career/next-season.ts`, `squad-popularity.ts`, `acclaimed.ts` | En parte: las dos llamadas existen | #2159 |
| R09 | Los roles del draft leen filas enteras de estadísticas para sumar partidas y victorias | Baja | `persistence/projection-reads.ts` | SQLite suma partidas y victorias por jugador y campeón para que Roles reciba una fila por pareja. | #2159 |
| R10 | La cuadrícula del draft monta todos los retratos y prefiere la imagen de 380 px | Baja | `draft/champion-portrait.tsx` | En parte: usa la imagen grande y no la difiere | #2160 |
| A01 | `career.ts`, `market-deals.ts` y `rosters.ts` se importan en círculo | Baja | `career/` | Sí | #2161 |
| A02 | El tope anual del 8 % de la afición está escrito en dos sitios | Baja | `finance/fans.ts`, `career/club-fans-view.ts` | Sí | #2161 |

## Correcto

Según Codex, el núcleo no tiene dependencias prohibidas, la interfaz no importa la persistencia, las proyecciones se escriben de forma incremental y las tablas compartidas se virtualizan.

## Sin comprobar

Tiempos reales, planes de SQLite con `EXPLAIN`, memoria, fotogramas y exportaciones sin uso. No se ejecutaron tests ni simulaciones.
