# Plan 30: finanzas sencillas que lleva la directiva

- **Estado:** propuesto (16-12-2026), pendiente de aprobación. Issue [#1061](https://github.com/nbfrodri/riftlegends/issues/1061). Las preguntas abiertas están en [§7](#7-preguntas-para-el-usuario).
- **Fase:** 6.
- **Depende de:** carrera y directiva ([plan 14](14-carrera.md): reuniones, veredictos, confianza y reputación), staff ([plan 29](29-staff.md): puestos), decisiones de los jugadores ([plan 17](17-decisiones-de-jugadores.md): aceptar o no una oferta), datos reales ([plan 11](11-datos-reales.md)), persistencia ([plan 13](13-persistencia.md)) y la segunda temporada ([#1429](https://github.com/nbfrodri/riftlegends/issues/1429)).
- **Ya decidido y no se reabre:** finanzas con sueldos, traspasos y reglas salariales por liga (22-11); la directiva fija el presupuesto de cada temporada ([IDEA §7](../../IDEA.md#finanzas)); dinero en enteros y como hechos append-only (IDEA §7); con contrato en vigor se negocia con el club, y pagar el buyout fuerza la salida (IDEA §7); el despido sale de la confianza, y el presupuesto es otra consecuencia aparte ([plan 14 §6](14-carrera.md#6-ampliación-despido-y-cambios-de-club-1059)); lo no medido se estima y se marca (22-11). Petición del usuario del 04-12: que sea simple.

## 1. Objetivo y alcance

La directiva lleva el dinero y el usuario solo gestiona **dos números**: el **presupuesto de fichajes** y el **tope de sueldos** de la temporada. La directiva los fija en la pretemporada a partir de los ingresos del club, que el juego calcula solo. El usuario puede pedir más en la reunión, y un **director deportivo** opcional negocia por él dentro de sus instrucciones.

| Entra | Queda fuera |
| --- | --- |
| Ingresos del club calculados, con su desglose (reparto de la liga, patrocinio, premios y afición) | Gestionar patrocinios, entradas, precios, instalaciones o bootcamps |
| Presupuesto de fichajes y tope de sueldos por temporada, deterministas | Primas por títulos: no entran, para que sea simple; se pueden añadir después |
| Contratos de jugadores y staff como datos: sueldo, fin y buyout | Qué decide el jugador ante una oferta y el mercado de la IA ([plan 17](17-decisiones-de-jugadores.md)) |
| Reglas salariales de cada liga como datos | Contratar y despedir staff (ampliación del [plan 29](29-staff.md)): aquí solo su sueldo |
| Pedir más a la directiva y recorte por objetivos incumplidos | Modo club propio, con más detalle (Fase 10, [#1058](https://github.com/nbfrodri/riftlegends/issues/1058)) |
| Director deportivo: puesto opcional que negocia según instrucciones | Ojeadores y su coste (plan 19) |
| Pantalla de finanzas, solo de lectura | |
| Clubes de la IA con las mismas reglas y bandas de saldo de 10 temporadas | |

## Cómo se le explica al jugador

El dinero lo lleva la directiva. En cada pretemporada te da dos números: lo que puedes gastar en fichajes y el máximo que puedes pagar en sueldos al año. Salen de los ingresos del club, que dependen de su liga, su tamaño y sus resultados, y la directiva recorta si incumpliste los objetivos. Si te quedas corto, en la reunión de pretemporada puedes pedir más: la directiva lo concede según tus resultados y tu reputación. Puedes contratar un director deportivo que negocie fichajes y renovaciones por ti sin pasarse de lo que le digas; sin él, negocias tú.

| Dónde | Qué ve |
| --- | --- |
| Reunión de pretemporada | Los dos números con su desglose (ingresos, recorte por objetivos) y «Pedir más» |
| Inicio | Lo que queda del presupuesto de fichajes y el margen frente al tope de sueldos |
| Finanzas (pantalla nueva de la carrera) | Ingresos y gastos del año por tipo, sueldos por jugador y staff con su fin de contrato, y el margen frente al tope. Solo lectura |
| Mercado, al hacer una oferta | Cuánto queda tras ella en cada número; si se pasa, el botón se desactiva y dice por qué |
| Staff > Director deportivo | Quién ocupa el puesto, su nivel y sus instrucciones |
| Guía | Una página nueva, `docs/guia/finanzas.md`, al implementar |

## 2. Lista de tests

### Contratos y reglas (`packages/contracts`, contenido)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | El esquema de contrato exige sueldo anual entero ≥ 0, temporada de fin y buyout entero ≥ 0 o ausente; `estimated` marca lo estimado | Fin anterior a la temporada actual; sueldo decimal |
| C2 | Cada liga lleva sus reglas como datos: sueldo mínimo, tope salarial de la liga (si existe), tamaño de plantilla y plazas de importados | Liga sin tope; liga ficticia |
| C3 | Los contratos reales se estiman desde nivel, edad, liga y años en el club, y van marcados; dos ejecuciones sin red dan los mismos bytes | Jugador sin edad; agente libre sin contrato |
| C4 | **Añadir contratos y dinero no cambia ninguna partida:** mismos hechos; solo cambia `content_version` | Golden de la semilla 42 y de la temporada real |

### Ingresos y presupuesto (`packages/core/finance`, puro y sin RNG)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| B1 | Los ingresos del año son una función pura de la liga, el tamaño del club y los resultados de la temporada anterior, con desglose por tipo; misma entrada, mismo valor con cualquier semilla (propiedad) | Primera temporada: resultados del contenido |
| B2 | En la pretemporada, `finance.budgetSet` fija presupuesto de fichajes y tope de sueldos con su desglose | Club recién llegado a mitad de temporada: sus números siguen |
| B3 | **Monótono:** más ingresos o más objetivos cumplidos nunca bajan ninguno de los dos números (fast-check) | Todos cumplidos y todos incumplidos |
| B4 | Los objetivos incumplidos recortan el presupuesto de fichajes como mucho lo que diga §3; el tope de sueldos nunca baja de lo que exigen las reglas de la liga | Liga con sueldo mínimo alto |
| B5 | Lo no gastado se trata según la respuesta a [P1](#7-preguntas-para-el-usuario) | Temporada sin fichajes |

### Límites (`packages/core/finance`, `market`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| L1 | **Nunca se supera el presupuesto de fichajes:** un traspaso o buyout que lo pasa responde `over-budget` y no cambia nada (fast-check sobre secuencias de operaciones) | Justo el importe que queda |
| L2 | **Nunca se supera el tope de sueldos:** un fichaje o renovación cuyo sueldo deja la suma por encima responde `over-wage-cap` | Renovar a la baja con la suma ya por encima |
| L3 | Un contrato por debajo del sueldo mínimo de la liga o por encima de su tope no se puede ofrecer (`league-rule`) | Liga sin tope |
| L4 | Una venta o un buyout cobrado suma al presupuesto de fichajes de esa temporada; un sueldo que sale (venta, fin de contrato) libera el tope al momento | Venta el último día de la ventana |
| L5 | Los clubes de la IA cumplen L1–L4 con las mismas funciones | Club IA sin presupuesto: no ficha |

### Pedir más (`packages/core/finance`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | «Pedir más» se resuelve como diga [P3](#7-preguntas-para-el-usuario), sin RNG, con el motivo en una frase | Reputación mínima |
| A2 | Más reputación o más confianza de la directiva nunca empeoran la respuesta (propiedad) | Confianza a cero con despido desactivado |
| A3 | Idempotente por `expectedPosition`; un hecho `finance.requestResolved` con lo pedido y lo concedido | Reintento del mismo comando |

### Director deportivo (`packages/core/finance`, `staff`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | **Nunca cierra un acuerdo fuera de sus instrucciones** ni de L1–L3 (fast-check sobre negociaciones e instrucciones) | Instrucciones imposibles: no cierra y lo dice |
| D2 | **Mejor director, mejores acuerdos:** a igual resto, más nivel en el puesto nunca sube el sueldo o el traspaso acordados (propiedad) | Nivel 0 y 100 |
| D3 | Sin director (puesto vacío), negocia el usuario; con director, el usuario puede negociar él una operación concreta | Director contratado a mitad de una negociación: sigue el usuario |
| D4 | El desglose de cada acuerdo nombra al director y cuánto ahorró | ES y EN |

### Hechos, persistencia e IA

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| H1 | Cada movimiento de dinero (traspaso, buyout, presupuesto, petición) es un hecho `finance.*` con importe entero; lo gastado sale de plegar los hechos | Dos movimientos el mismo día |
| H2 | Los sueldos no generan un hecho por mes: el gasto se deriva de los contratos en vigor | Contrato que acaba a mitad de año |
| H3 | Abrir, jugar y reabrir da lo mismo que seguir sin cerrar | Cerrar justo tras `finance.budgetSet` |
| H4 | Una carrera guardada sin contratos se migra al abrir con la regla de C3 desde su copia del contenido, sin tocar sus hechos | Carrera del esquema v2 |
| M1 | **Bandas (grupo lento):** 10 temporadas IA contra IA con varias semillas; ningún club acaba con saldo negativo ni acumula más de lo que diga §3; la masa salarial de cada liga queda en su banda | Liga ficticia; LCK con su tope |

### UI (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | Finanzas: ingresos y gastos por tipo, sueldos por persona con fin de contrato, margen frente al tope; nada se edita | Contrato estimado: marca y tooltip |
| U2 | Reunión de pretemporada con los dos números, su desglose y «Pedir más» | Petición ya hecha: el botón dice la respuesta |
| U3 | En el Mercado, una oferta que se pasa desactiva «Ofrecer» con el motivo en el tooltip | ES y EN; lector de pantalla |
| U4 | Instrucciones del director: un diálogo con los límites de [P5](#7-preguntas-para-el-usuario) | Límite vacío: usa el tope |
| U5 | Cabe a 1280×720 sin scroll de página; capturas visuales; E2E de una pretemporada con petición y un fichaje que se pasa | |

## 3. Diseño

### Dinero y contratos

- **Moneda:** una sola, dólares enteros, para comparar ligas. Sin decimales.
- **Contrato:** `{ salary, untilSeason, buyout? }` para jugadores y staff. Las cifras reales no son públicas: se estiman desde nivel, edad, liga y años en el club, y se marcan (C3). Si Leaguepedia tiene la fecha de fin de contrato, se usa.
- **Reglas de la liga** (datos del contenido): sueldo mínimo, tope salarial si la liga lo tiene, tamaño de plantilla y plazas de importados (estas las aplica el [plan 17](17-decisiones-de-jugadores.md)). Cifras de fuentes públicas cuando las haya; si no, estimadas y marcadas.

### Ingresos y los dos números

```
ingresos  = reparto de la liga + patrocinio(tamaño, reputación del club) + premios(temporada anterior) + afición(tamaño)
tope      = ingresos × parte de sueldos de su liga        (nunca por debajo del mínimo de la liga × plantilla)
fichajes  = ingresos × parte de fichajes × (1 − recorte por objetivos)
```

- **Tamaño del club:** su sembrado en la liga, como ya usan los objetivos y la reputación ([plan 14](14-carrera.md#directiva)).
- **Recorte:** sale de los veredictos de la temporada anterior, como la confianza ([plan 14 §6](14-carrera.md#63-diseño)): ninguno incumplido, sin recorte; todos, el máximo. Valor inicial a calibrar: hasta un 50 %.
- **Staff:** sus sueldos cuentan en el tope, como los de los jugadores.
- **Saldo:** el que acumula cada club sale de [P1](#7-preguntas-para-el-usuario). El tope de lo que puede acumular, en M1.

### Director deportivo

- **Puesto nuevo** del staff, con la forma que decida [P4](#7-preguntas-para-el-usuario). Un solo director por club; vacío por defecto en los equipos reales (Leaguepedia no lo lista como staff de juego), como el psicólogo.
- **Negocia** con las funciones de decisión del [plan 17](17-decisiones-de-jugadores.md): su nivel mejora la oferta de partida y lo que cede en cada ronda. Nunca acepta fuera de sus instrucciones (D1).
- **Instrucciones:** las de [P5](#7-preguntas-para-el-usuario); el usuario las cambia en Staff.

### Hechos y estado

| Hecho | Campos |
| --- | --- |
| `finance.budgetSet` | `team`, `season`, `income` (desglose), `transferBudget`, `wageCap`, `cut` |
| `finance.moved` | `team`, `kind` (`transfer`, `buyout`, `sale`), `amount`, `player`, `counterpart` |
| `finance.requestResolved` | `team`, `asked`, `granted`, `reason` |

- Presupuesto gastado y margen salen de plegar los hechos y los contratos; no se guardan aparte (H1, H2).
- Contratos en el estado de la carrera, migrados al abrir (H4). Claves con nombre y forma canónica ([plan 04](../archive/plans/04-contratos-ipc.md)).
- **`SIM_VERSION` y goldens:** sin cambios. El dinero no toca la partida (C4).

## 4. Troceado propuesto

Se crean al aprobar el plan, con `area:market` y el milestone de la Fase 6.

| # | Issue | Tests |
| --- | --- | --- |
| 1 | `feat(contracts)`: contracts, money and league salary rules | C1, C2 |
| 2 | `data`: estimated real contracts and league rules | C3, C4 |
| 3 | `feat(core)`: club income, transfer budget and wage cap | B1–B5 |
| 4 | `feat(core)`: budget and wage cap limits on every operation | L1–L5 |
| 5 | `feat(career)`: budget at preseason, ask for more, facts and reopen | A1–A3, H1–H3 |
| 6 | `feat(persistence)`: migrate saved careers to contracts | H4 |
| 7 | `feat(core)`: sporting director position and negotiation within instructions | D1–D4 (tras el plan 17) |
| 8 | `feat(desktop)`: finances screen, preseason meeting and limits in the market | U1–U5 |
| 9 | `test(calibration)`: club balance bands over 10 seasons | M1 |

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Sueldos reales no públicos: cifras poco creíbles | Estimados, marcados y calibrados con las bandas de M1 y fuentes públicas |
| Los clubes de la IA se arruinan o acumulan sin límite | Mismos límites que el usuario (L5) y M1 en el grupo lento |
| Pocos números y poca decisión | Las decisiones están en a quién fichar y renovar (plan 17); aquí solo los límites |

## 6. Qué cambia en otros planes

- [Plan 14](14-carrera.md): la reunión de pretemporada gana los dos números y «Pedir más».
- [Plan 29](29-staff.md): un puesto nuevo (P4) y los sueldos del staff.
- [Plan 17](17-decisiones-de-jugadores.md): sus ofertas respetan L1–L3.

## 7. Preguntas para el usuario

| # | Pregunta | Opciones | Recomendación |
| --- | --- | --- | --- |
| P1 | ¿Lo no gastado pasa a la temporada siguiente? | **A.** No: cada temporada empieza de cero. **B.** Pasa la mitad del presupuesto de fichajes no gastado, con un tope. **C.** Todo, como una caja del club | **B**: premia ahorrar sin que un club acumule sin límite |
| P2 | ¿Cómo se aplican los topes salariales de las ligas que lo tienen (p. ej. impuesto de lujo en la LCK)? | **A.** Como tope duro: no se puede pasar. **B.** Se puede pasar pagando un impuesto que sale del presupuesto de fichajes | **A**: es lo más simple y cumple la petición del 04-12; el impuesto se puede añadir después |
| P3 | ¿Cuándo y cómo se pide más? | **A.** Una vez por temporada, en la reunión de pretemporada; sin azar, según reputación y confianza; si se niega, no pasa nada. **B.** En cada reunión de la directiva; si se niega, baja algo la confianza. **C.** No se puede pedir | **A**: una decisión clara al año, sin castigo oculto |
| P4 | ¿Cómo es el director deportivo? | **A.** Un sexto puesto del staff que usa atributos que ya existen (Comunicación, Reputación y Análisis). **B.** Un sexto puesto con un atributo nuevo, Negociación (rompe las cinco áreas de cinco). **C.** No es una persona: una opción «Delegar negociaciones» con calidad fija | **A**: encaja con los puestos del plan 29 sin tocar el catálogo de 25 atributos |
| P5 | ¿Qué instrucciones le da el usuario? | **A.** Límites por operación: sueldo máximo, años y traspaso máximo. **B.** Una política general (ahorrar, equilibrado, ganar ya). **C.** Las dos: política por defecto y límites por operación | **A**: lo que el director nunca puede pasar es justo lo que hay que probar (D1) |
| P6 | ¿Qué pasa si los sueldos ya firmados superan el tope nuevo? | **A.** Se respetan los contratos; solo se bloquean fichajes y renovaciones hasta bajar del tope. **B.** La directiva obliga a vender antes de que cierre la ventana | **A**: nunca deja al usuario sin plantilla y es fácil de explicar |
