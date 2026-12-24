# Plan 22: noticias y rumores de fichajes

- **Estado:** propuesto (24-12-2026); espera el visto bueno del usuario. Issue [#2011](https://github.com/nbfrodri/riftlegends/issues/2011).
- **Fase:** 8, según el [plan general](00-plan-general.md#fase-8--narrativa-e-historial); los rumores pueden adelantarse ([D1](#5-decisiones-que-faltan)).
- **Espera a:** #1619 (mercado de la IA, PR [#2030](https://github.com/nbfrodri/riftlegends/pull/2030)) y #1763 (la IA usa el perfil de su manager). Las noticias de rivalidad, al [plan 54](54-rivalidades-y-animo-de-la-aficion.md).
- **Ya decidido:** las historias salen solo de hechos de la carrera; los rumores, solo del interés real de un club de la IA; como mucho un aviso por semana; de personas reales, solo hechos deportivos, sin citas ni motivos personales. Los fichajes ya tienen su lista en Mercado > Movimientos (#1888): aquí se cuentan, no se duplica la tabla.

**Conclusión.** La sección «Noticias», hoy «Próximamente», se llena cada lunes. Las **noticias** cuentan lo que pasó. Los **rumores** cuentan a quién mira un club de la IA antes de ofertar. Ningún rumor se inventa: si falla, es porque el club cambió de plan.

## Cómo se le explica al jugador

Cada lunes lees lo que ha pasado en tu liga y en el mundo: fichajes, títulos, premios, despidos y sorpresas. Antes y durante el mercado aparecen rumores: qué club busca jugador y a quién mira. Cada uno dice si es dudoso, probable o firme. Si el rumor es sobre tu jugador, puedes adelantarte y renovarlo; si es sobre alguien que quieres, puedes ofertar antes. Un rumor puede no cumplirse, porque los clubes cambian de idea.

| Dónde | Qué ve |
| --- | --- |
| Noticias | La semana elegida: una destacada, el resto en lista y los rumores aparte. Filtros: mi club, mi liga, todo |
| Rumor | Club, jugador, posición que busca y fiabilidad en palabras, con un enlace a la ficha para renovar u ofertar |
| Tooltip de la fiabilidad | Por qué: «Es su primera opción desde hace dos semanas y puede pagarlo» |
| Rumor pasado | Cómo acabó: «Fichó», «Ofertó sin acuerdo», «Fichó a otro» o «No se movió» |
| Ficha del jugador, vista «Contrato» | El rumor vigente sobre él |
| Inicio | Un aviso por semana como mucho, y solo si te toca ([D3](#5-decisiones-que-faltan)) |

## 1. Lista de tests

### Rumores (`packages/core/career/rumours.ts`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | Todo rumor corresponde a un jugador que ese club tiene ese día entre sus tres primeras opciones (se comprueba contra la lista de la IA) | Club sin huecos: sin rumores |
| R2 | La fiabilidad sigue su regla ([§2](#2-diseño)) y a más fiabilidad, más rumores acaban en oferta (bandas, 10 temporadas) | Club que se queda sin dinero |
| R3 | Calcularlos no cambia nada: con y sin rumores, los mismos fichajes y los mismos bytes en los demás hechos | Año entero de la IA |
| R4 | Solo desde cuatro semanas antes de cada ventana hasta su cierre, una vez por semana | Ligas con cierres distintos |
| R5 | Como mucho seis por semana, primero los de tus jugadores; uno por jugador, el más fiable | Dos clubes detrás del mismo |
| R6 | El motivo es siempre deportivo: la posición que busca el club | No sale el desglose de la IA ni su dinero |
| R7 | Se cierra con su desenlace al acabar la ventana, o antes si el jugador ficha, renueva o se retira | Despido del manager a mitad de rumor |

### Noticias (consulta sobre la caché de hechos)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| N1 | Cada noticia apunta a un hecho guardado; sin hecho, no hay noticia (fast-check) | Semana vacía: lo dice |
| N2 | Orden fijo por importancia y cercanía a ti; como mucho ocho por semana | La semana de la final de Worlds |
| N3 | Un mismo suceso da una sola noticia | Título y MVP de la misma final |
| N4 | Golden de un mes con semilla fija, en ES y EN | Nombres largos |
| N5 | Los textos solo admiten club, persona, competición, cifra y fecha: sin citas, salud, vida privada ni opiniones | Repaso de todas las claves |

### Carrera y pantallas

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | Cerrar y reabrir da las mismas noticias y rumores | En lunes y a mitad de semana |
| C2 | Una carrera anterior muestra las noticias de sus hechos y ningún rumor viejo | Varias temporadas |
| U1 | Un solo aviso por semana en Inicio, aunque haya varias cosas; desaparece al abrir Noticias | Rumor y noticia tuyos la misma semana |
| U2 | Cabe a 1280×720; E2E: un rumor sobre tu jugador, lo abres y llegas a renovarlo | Lector de pantalla; EN |

## 2. Diseño

### De dónde sale un rumor

El mercado de la IA resuelve en el mismo día la oferta, la respuesta y el fichaje de un jugador con contrato, y borra las negociaciones que no acaban en firma. Así que el rumor no puede salir de las ofertas: llegaría tarde. Sale un paso antes, de la **lista de candidatos** (`shortlist` en `market-shortlist.ts`, #1619) con la que cada club elige.

Cada lunes se calcula esa lista **como si la ventana se abriera ese día**. Hoy la función solo acepta días de mercado; el primer issue le permite mirar la próxima ventana. No tira dados ni escribe nada en el mercado.

| Fiabilidad | Cuándo |
| --- | --- |
| Dudoso | Está entre sus tres primeras opciones, pero no es la primera o hoy no puede pagarlo |
| Probable | Es su primera opción y puede pagarlo |
| Firme | Lo mismo, dos lunes seguidos |

### Qué es noticia

| Noticia | Sale de |
| --- | --- |
| Fichaje, venta o fin de contrato | `projections_moves` |
| Título, MVP y equipo ideal | Historial y premios ([plan 27](27-historial.md)) |
| Despido y llegada de un manager | `projections_managers` |
| Retirada o debut de un regen | Hechos del [plan 16](16-regens-y-retiradas.md) |
| Sorpresa: gana quien tenía menos del 25 % | El resultado que esperaba el [ranking](51-ranking-mundial.md) |
| Nuevo número 1 del mundo | Ranking |
| Nace una «Gran rivalidad» | [Plan 54](54-rivalidades-y-animo-de-la-aficion.md) |

Cada noticia es una plantilla en los catálogos ES y EN, con dos o tres variantes elegidas por el id del hecho, no al azar. Un fichaje de un club de la IA añade el motivo en una línea que ya guarda #1763.

### Personas reales

La pantalla dice «Noticias de esta carrera», para que nadie las tome por reales. Un rumor habla de lo que busca el club, nunca de lo que quiere el jugador.

### Guardado y coste

- **Noticias:** no se guardan; se leen de la caché de hechos.
- **Rumores:** un hecho nuevo al nacer y otro al cerrarse, porque no se pueden rehacer después. Hasta unos 70 al año (seis por semana, doce semanas), unos 20 KB estimados. Los abiertos van en un campo opcional del mercado. **Sin migración.** Una versión anterior de la app no abre la carrera.
- **CPU:** una pasada por los clubes de la IA, unas doce semanas al año. Se mide con `season-year.bench`; si pasa del 2 %, se miran solo los clubes de tu liga y los que siguen a tus jugadores.
- **Sin efecto propio:** un rumor no mueve la moral, el precio ni a otros clubes.

## 3. Troceado

| # | Issue | Tests | Depende de |
| --- | --- | --- | --- |
| 1 | `feat(core): weekly transfer rumours from the AI's shortlists` | R1, R3–R7, C1, C2 | #1619, #1763 |
| 2 | `test(calibration): how often each rumour comes true` | R2 | 1 |
| 3 | `feat(career): weekly news from the career's facts` | N1–N5, C1, C2 | #1763 |
| 4 | `feat(desktop): news screen and the weekly notice` | U1, U2 | 1, 3 |

El paso 4 crea la página `docs/guia/noticias.md`. El diseño de la pantalla se elige con capturas.

## 4. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Noticias que se repiten o aburren | Tope semanal, orden por importancia y una sola por suceso |
| El rumor da demasiada ventaja | Da nombre y posición, no la cifra; el rival también puede ofertar antes |
| Rumores que casi nunca se cumplen | R2 mide cada palabra; si «Firme» no pasa de la mitad, se cambia la regla, no el texto |

## 5. Decisiones que faltan

| # | Pregunta | Opciones | Por qué |
| --- | --- | --- | --- |
| D1 | ¿Cuándo se hace? | **A (recomendada):** todo en la Fase 8. **B:** rumores y su aviso al final de la Fase 6; noticias en la 8 | La Fase 6 ya es la más cargada; B solo compensa si quieres rumores en cuanto la IA fiche |
| D2 | ¿Qué enseña un rumor dudoso? | **A (recomendada):** el jugador, pero no el club («un club de la LCK»). **B:** siempre los dos. **C:** nada, solo probables y firmes | Da emoción y deja algo por saber hasta que el interés sea serio |
| D3 | ¿Qué avisa en Inicio? | **A (recomendada):** solo lo tuyo: tu club, tus jugadores o alguien por quien negocias. **B:** cada lunes, la noticia de la semana. **C:** nunca | Un aviso semanal fijo acaba siendo ruido |
