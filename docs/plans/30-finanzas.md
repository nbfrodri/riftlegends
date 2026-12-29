# Plan 30: finanzas sencillas que lleva la directiva

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §7](#7-decisiones-del-usuario-16-12-2026); troceado en [§4](#4-troceado). Hechos #1608–#1613, #1621 y #1622; sigue #1623. El director deportivo cambió con las [decisiones del 29-12](#decisiones-del-usuario-29-12-2026). Issue [#1061](https://github.com/nbfrodri/riftlegends/issues/1061). La [ampliación de §8](#8-ampliación-valor-de-mercado-y-precio-de-traspaso-1670) (valor de mercado y precio de traspaso, #1670), aprobada el 16-12, troceada en [§8.7](#87-troceado): hechos #1674–#1677, sigue #1678. Otra, aprobada el 24-12 y en su fichero: [afición, prestigio y popularidad](30-aficion-y-prestigio.md) (#2008).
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
| Reglas salariales de cada liga como datos | Contratar y despedir staff ([ampliación del plan 29](29-staff-contratacion.md)): aquí solo su sueldo |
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
| Finanzas (pantalla nueva de la carrera) | Cuánto puede gastar en fichajes y pagar en sueldos, el recorrido del dinero del año y los sueldos por jugador y staff, agrupados por el año en que acaban. Solo lectura |
| Mercado, al hacer una oferta | Cuánto queda tras ella en cada número; si se pasa, el botón se desactiva y dice por qué |
| Staff > Director deportivo | Quién ocupa el puesto, su nivel y sus instrucciones |
| Guía | Una página nueva, `docs/guia/finanzas.md`, al implementar |

## 2. Lista de tests

### Contratos y reglas (`packages/contracts`, contenido)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | El esquema de contrato exige sueldo anual entero ≥ 0, temporada de fin y buyout entero ≥ 0 o ausente; `estimated` marca lo estimado | Fin anterior a la temporada actual; sueldo decimal |
| C2 | Cada liga lleva sus reglas como datos: sueldo mínimo, tope salarial de la liga (si existe), tamaño de plantilla y plazas de importados | Liga sin tope; liga ficticia |
| C3 | Los contratos reales se estiman y van marcados: sueldo = valor de mercado (§8) × parte salarial de su liga ([P11](#88-decisiones-del-usuario-16-12-2026)); dos ejecuciones sin red dan los mismos bytes | Jugador sin edad; agente libre sin contrato |
| C4 | **Añadir contratos y dinero no cambia ninguna partida:** mismos hechos. Los contratos se guardan en el estado de la carrera (#1613), no en su copia del contenido, así que no entran en `content_version` | Golden de la semilla 42 y de la temporada real |

### Ingresos y presupuesto (`packages/core/finance`, puro y sin RNG)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| B1 | Los ingresos del año son una función pura de la liga, el tamaño del club y los resultados de la temporada anterior, con desglose por tipo; misma entrada, mismo valor con cualquier semilla (propiedad) | Primera temporada: resultados del contenido |
| B2 | En la pretemporada, `finance.budgetSet` fija presupuesto de fichajes y tope de sueldos con su desglose | Club recién llegado a mitad de temporada: sus números siguen |
| B3 | **Monótono:** más ingresos o más objetivos cumplidos nunca bajan ninguno de los dos números (fast-check) | Todos cumplidos y todos incumplidos |
| B4 | Los objetivos incumplidos recortan el presupuesto de fichajes como mucho lo que diga §3; el tope de sueldos nunca baja de lo que exigen las reglas de la liga. El tope de la liga es otro límite, sin la academia ([plan 53 §4.4](53-segundas-divisiones-y-leyendas.md#44-academias-decidido-du3)) | Liga con sueldo mínimo alto |
| B5 | La mitad del presupuesto de fichajes no gastado pasa a la temporada siguiente, con el tope de §3 ([P1](#7-decisiones-del-usuario-16-12-2026)) | Temporada sin fichajes; saldo ya en el tope |

### Límites (`packages/core/finance`, `market`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| L1 | **Nunca se supera el presupuesto de fichajes:** un traspaso o buyout que lo pasa responde `over-budget` y no cambia nada (fast-check sobre secuencias de operaciones) | Justo el importe que queda |
| L2 | **Nunca se supera el tope de sueldos de la directiva:** un fichaje o renovación cuyo sueldo deja la suma, con la academia, por encima responde `over-wage-cap` | Renovar a la baja con la suma ya por encima |
| L3 | Un contrato por debajo del sueldo mínimo de la liga, o que deja la suma sin la academia por encima de su tope, no se puede ofrecer (`league-rule`) | Liga sin tope |
| L4 | Una venta o un buyout cobrado suma al presupuesto de fichajes de esa temporada; un sueldo que sale (venta, fin de contrato) libera el tope al momento | Venta el último día de la ventana |
| L5 | Los clubes de la IA cumplen L1–L4 con las mismas funciones | Club IA sin presupuesto: no ficha |

### Pedir más (`packages/core/finance`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | «Pedir más» solo se puede una vez por temporada, en la reunión de pretemporada; se resuelve sin RNG según reputación y confianza, con el motivo en una frase, y negarlo no cambia nada más ([P3](#7-decisiones-del-usuario-16-12-2026)) | Reputación mínima; segunda petición: `wrong-action` |
| A2 | Más reputación o más confianza de la directiva nunca empeoran la respuesta (propiedad) | Confianza a cero con despido desactivado |
| A3 | Idempotente por `expectedPosition`; un hecho `finance.requestResolved` con lo pedido y lo concedido | Reintento del mismo comando |

### Director deportivo (`packages/core/finance`, `staff`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | **Nunca cierra un acuerdo fuera de sus instrucciones** ni de L1–L3 (fast-check sobre negociaciones e instrucciones) | Instrucciones imposibles: no cierra y lo dice |
| D2 | **Mejor director, mejores acuerdos:** a igual resto, más nivel en el puesto nunca sube el sueldo o el traspaso acordados (propiedad) | Nivel 0 y 100; agente libre, todos lo mismo |
| D3 | Negocia el usuario; el director, solo la operación que le encargue (cambiado el 29-12) | Director contratado a mitad de una negociación: sigue el usuario |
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
| U2 | Reunión de pretemporada con los dos números, su desglose y «Pedir más»; mientras se pueda pedir, Inicio tiene un botón para volver a ella | Petición ya hecha: el botón dice la respuesta |
| U3 | En el Mercado, una oferta que se pasa desactiva «Ofrecer» con el motivo en el tooltip | ES y EN; lector de pantalla |
| U4 | Instrucciones del director: sueldo máximo, años y traspaso máximo por operación ([P5](#7-decisiones-del-usuario-16-12-2026)) | Límite vacío: usa el tope |
| U5 | Cabe a 1280×720 sin scroll de página; capturas visuales; E2E de una pretemporada con petición y un fichaje que se pasa | |

## 3. Diseño

### Dinero y contratos

- **Moneda:** una sola, dólares enteros, para comparar ligas. Sin decimales.
- **Cómo se ve** (#1970): en dólares o en euros, según [Ajustes > General](32-ajustes.md#general). Toda pantalla usa `useMoney`. En euros, cada parte de un desglose se redondea y el euro que sobre o falte va a la que más cambió al redondear, para que sumen el total. Lo concedido al pedir más no se retoca, porque también sale en la respuesta.
- **Contrato:** `{ salary, untilSeason, buyout? }` para jugadores y staff. Las cifras reales no son públicas: el sueldo se estima desde el [valor de mercado](#82-diseño) y la parte salarial de la liga, y el buyout con T5; todo marcado (C3). Si Leaguepedia tiene la fecha de fin de contrato, se usa.
- **Reglas de la liga** (datos del contenido): sueldo mínimo, tope salarial si la liga lo tiene, tamaño de plantilla y plazas de importados (cuentan a los cinco titulares; las aplica la alineación, [D6](17-mercado.md#7-decisiones-del-usuario-21-12-2026)). Cifras de fuentes públicas cuando las haya; si no, estimadas y marcadas ([cifras](#cifras-de-cada-liga-1609)).

### Ingresos y los dos números

```
ingresos  = reparto de la liga + patrocinio(afición, prestigio) + premios(temporada anterior) + afición
tope      = ingresos × parte de sueldos de su liga        (nunca por debajo del mínimo de la liga × plantilla)
fichajes  = ingresos × parte de fichajes × (1 − recorte por objetivos)
```

- **Afición y prestigio:** el primer año salen del sembrado en la liga. Después, de la parte de la afición que tiene el club, que cambia cada pretemporada (#2014). El patrocinio la sigue; ya no lee los resultados de la última temporada ([ampliación](30-aficion-y-prestigio.md#del-reparto-al-dinero)).
- **Recorte:** sale de los veredictos de la temporada anterior, como la confianza ([plan 14 §6](14-carrera.md#63-diseño)): ninguno incumplido, sin recorte; todos, el máximo. Valor inicial a calibrar: hasta un 50 %.
- **Staff:** sus sueldos cuentan en el tope, como los de los jugadores.
- **Saldo:** pasa la mitad del presupuesto de fichajes no gastado, con un tope (valor inicial a calibrar: un presupuesto anual) ([P1](#7-decisiones-del-usuario-16-12-2026)). Lo comprueba M1.
- **Topes de liga:** duros; no hay impuesto de lujo ([P2](#7-decisiones-del-usuario-16-12-2026)).
- **Si el tope baja:** los contratos firmados se respetan y solo se bloquean fichajes y renovaciones hasta bajar del tope ([P6](#7-decisiones-del-usuario-16-12-2026)).

### Cifras de cada liga (#1609)

Datos en [`league-rules.ts`](../../packages/core/content/league-rules.ts) y [`league-finances.ts`](../../packages/core/content/league-finances.ts). Solo van sin la marca de estimado las cifras publicadas de la tabla de fuentes.

**Contratos del primer día** ([`opening-contracts.ts`](../../packages/core/market/opening-contracts.ts)):

- **Sueldo** = valor de mercado × 35 %, nunca por debajo del mínimo de la liga si es jugador. El staff no tiene mínimo en el juego: los publicados son para jugadores, salvo el del head coach fijo de la LEC, que no se aplica. El 35 % sale del sueldo medio de un titular de la LEC en 2025 (240.000 €) frente al valor medio que les da el juego. No hay cifras para separar por ligas, así que es igual en todas.
- **Buyout** = T5, con el mismo valor.
- **Staff:** se valora por el puesto que ocupa el primer día (`aiPositions`), así que un assistant ascendido cobra como head coach.
- **Jugador y staff a la vez** (18 personas): un solo contrato. Firma como jugador si es titular o cubre un rol vacío (6) y como staff si no (12). La masa salarial es siempre la suma de estos contratos.
- **Fin** = el que da Leaguepedia, que copia la Global Contract Database (`contract-ends.json`, `pnpm data:contracts`). Sin fecha conocida, la temporada en curso, que es la más común, marcada como estimada.
- **El valor usa un pico propio neutro (0):** el pico es oculto y cambia en cada carrera, y un contrato no debe revelarlo.
- **El sueldo no se guarda en el contenido:** es una función del núcleo sobre los datos publicados. Así tiene una sola fuente, sigue al nivel de cada jugador y la migración (H4, H6) usa la misma regla.

**Reglas de liga:**

- Plantilla de 5 a 20; dos plazas de importado; bloqueo 3 días antes ([plan 17](17-decisiones-de-jugadores.md)).
- **Residentes:** al empezar la carrera, cada jugador es residente en su liga y en las de su región (`residentFrom`): una liga top y sus segundas divisiones. Los latinoamericanos (LRN y LRS) lo son en la LCS y en el CBLOL.
- **Tope salarial:** solo la LCK, 8,5 M$, estimado y aprobado por el usuario (22-12): no publica la cifra. Deja un 15 % de margen a la plantilla más cara. La LEC va sin tope duro: su umbral (2 M€ en 2026) solo cuenta a los cinco mejor pagados y se puede superar pagando.
- **Dos límites separados:** el tope de la directiva cuenta plantilla, staff y academia; el de la liga, sin la academia. `clubBudget` da solo el primero.
- Segundas divisiones: un cuarto de su liga top ([plan 53 §4.4](53-segundas-divisiones-y-leyendas.md#44-academias-decidido-du3)).

**Regla de los ingresos**, igual para todas:

1. **Dinero de la liga** por club = 1,37 M$ (lo que repartió la LCK en 2024) × el [factor de la liga](#factor-de-la-liga). El 65 % es reparto fijo y el 35 %, premios por victoria.
2. **Ingresos comerciales**, 60 % patrocinio (depende del prestigio del club) y 40 % afición (no depende):
   - **Ligas top:** lo que necesita el club más justo de cada una para que sus sueldos, con staff y academia, ocupen como mucho el 85 % de su tope, redondeado hacia arriba. El último sembrado tiene la mitad que el primero.
   - **Segundas divisiones:** una base común de 6,5 M$ × el factor de la liga, igual para todos los sembrados porque aún no se juegan. Así un club con una plantilla enorme no hace rica a toda su liga.
3. **Gasto:** 60 % de los ingresos para sueldos, 20 % para fichajes y el resto, para el funcionamiento del club.

| Liga | Sueldo mínimo | Reparto por club | Premio por victoria | Patrocinio (1.º / último, a reputación máxima) | Afición (1.º / último) |
| --- | --- | --- | --- | --- | --- |
| LCK | 42.000 $ | 890.000 $ | 9.590 $ | 11,7 M$ / 5,85 M$ | 7,8 M$ / 3,9 M$ |
| LCK CL | 10.500 $ | 223.000 $ | 3.996 $ | 975.000 $ | 650.000 $ |
| LPL | 33.000 $ | 890.000 $ | 9.990 $ | 8,4 M$ / 4,2 M$ | 5,6 M$ / 2,8 M$ |
| LEC | 67.600 $ | 801.000 $ | 13.486 $ | 4,5 M$ / 2,25 M$ | 3 M$ / 1,5 M$ |
| LFL | 16.900 $ | 200.000 $ | 3.596 $ | 878.000 $ | 584.000 $ |
| LES | 16.900 $ | 200.000 $ | 3.596 $ | 878.000 $ | 584.000 $ |
| PRM | 16.900 $ | 200.000 $ | 3.596 $ | 878.000 $ | 584.000 $ |
| TCL | 16.900 $ | 200.000 $ | 3.596 $ | 878.000 $ | 584.000 $ |
| LCS | 75.000 $ | 801.000 $ | 13.077 $ | 3,9 M$ / 1,95 M$ | 2,6 M$ / 1,3 M$ |
| NACL | 18.750 $ | 200.000 $ | 3.596 $ | 878.000 $ | 584.000 $ |
| LRN | 18.750 $ | 200.000 $ | 3.596 $ | 878.000 $ | 584.000 $ |
| LCP | 20.000 $ | 534.000 $ | 8.220 $ | 3,6 M$ / 1,8 M$ | 2,4 M$ / 1,2 M$ |
| VCS | 5.000 $ | 134.000 $ | 2.398 $ | 585.000 $ | 390.000 $ |
| LJL | 5.000 $ | 134.000 $ | 2.398 $ | 585.000 $ | 390.000 $ |
| PCS | 5.000 $ | 134.000 $ | 2.398 $ | 585.000 $ | 390.000 $ |
| CBLOL | 20.000 $ | 534.000 $ | 8.462 $ | 2,1 M$ / 1,05 M$ | 1,4 M$ / 700.000 $ |
| CD | 5.000 $ | 134.000 $ | 2.398 $ | 585.000 $ | 390.000 $ |
| LRS | 5.000 $ | 134.000 $ | 2.398 $ | 585.000 $ | 390.000 $ |

Con el contenido del 22-12-2026, los sueldos de cada club ocupan como mucho el 85 % de su tope; un test lo comprueba también en la liga ficticia. Si una actualización de datos lo rompe, se sube el ingreso comercial de esa liga, o la base común, con la regla 2.

| Cifra publicada | Valor | Fuente |
| --- | --- | --- |
| Plantilla mínima y no residentes de la LEC | 5; dos | [Reglamento de la LEC 2025](https://cdn.sanity.io/files/dsfx7636/news_live/4e1b1ac22cbf1429fd81b44c689f094de452b7f6.pdf), §3.1 |
| Mínimo de la LEC | 60.000 € (67.600 $) para quien juega 18 partidos; aplicado a todos los jugadores, es una estimación | El mismo reglamento, §4.2.2 |
| Mínimo de la LCK | 60 M₩ (42.000 $) para al menos cinco inscritos; aplicado a todos, es una estimación | [LCK, reglas de 2025](https://lolesports.com/ko-KR/news/2025-lck-ruleset) |
| Importados en LCS y CBLOL | Dos | [Esports Radar](https://esportsradar.gg/?p=5067) |
| Sueldo medio de la LEC en 2025 | 240.000 € (270.000 $) | [Mein-MMO](https://mein-mmo.de/en/report-shows-the-salaries-of-all-50-professionals-in-the-lec-in-lol-huge-differences-between-roles,1218609), que cita a Sheep Esports |
| Reparto de la LCK en 2024 | 18.700 M₩ para diez clubes | [Dealsite](https://dealsite.co.kr/articles/140104) |
| Parte de los resultados en el fondo global de Riot | 35 % | [Riot Games](https://riotgames.com/en/news/lol-esports-strategy-adjustments-2024) |
| Sueldos, muy por encima de la mitad del gasto en muchos clubes de la LCK | Base del 60 % | [Sports Khan](https://sports.khan.co.kr/article/202307191102003) |
| Umbral de la LEC | 2 M€ en 2026 | [Inven Global](https://www.invenglobal.com/articles/26495/lec-cuts-2027-spending-threshold-to-165m) |

Los mínimos de la LCS (75.000 $, de 2019) y de la LPL (20.000 ¥ al mes) salen de extractos de buscador, sin leer la fuente, y por eso van como estimados. LCP y CBLOL no publican el suyo. Cambio medio de 2025, salvo el reparto de la LCK, que va con el de 2024.

### Límites de cada operación

`packages/core/finance/limits.ts` (#1611, staff desde #1940): funciones puras que sirven igual al usuario y a la IA (L5), para jugadores y staff. Las cifras del club y de su liga son entradas obligatorias.

| Función | Qué hace |
| --- | --- |
| `limitsLeft` | Lo que queda para fichajes y sueldos y las plazas de plantilla. Da el margen de sueldos frente a la directiva y frente a la liga; es negativo si el tope bajó (P6) |
| `reserveOffer` | Envía una oferta. Reserva su traspaso, su sueldo y su plaza hasta que se resuelve ([D3](17-mercado.md#7-decisiones-del-usuario-21-12-2026)); otra ronda sustituye a la anterior |
| `cancelOffer` | Acaba una oferta sin acuerdo (rechazada, retirada o caducada) y libera solo su reserva |
| `settleOffer` | Cierra un traspaso, buyout, fichaje o renovación en el club que se queda a la persona |
| `sellContract` | El club que vende o pierde a alguien por su buyout: cobra y libera sueldo y plaza al momento (L4) |
| `releaseContract` | Rescinde o despide y cobra el sueldo de esta temporada (D5); si no cabe, `over-budget`. La ventana y el mínimo de plantilla los comprueba `releaseFrom` ([plan 17](17-mercado.md#hecho-en-1882-y-1883)) |

Un rechazo no cambia nada y dice qué límite rompe y por cuánto (`by`). Si rompe varios, da el primero de esta lista:

| Código | Límite |
| --- | --- |
| `league-rule` | Sueldo mínimo, tope de la liga (suma de sueldos sin la academia, P2) o plantilla máxima; `rule` dice cuál |
| `over-budget` | Presupuesto de fichajes |
| `over-wage-cap` | Tope de la directiva: suma de sueldos con la academia |

- **Staff:** no ocupa plaza ni tiene sueldo mínimo de liga; con contrato, otro club solo se lo lleva pagando su buyout (P10).
- **Jugador y staff con el mismo id:** son la misma persona, con un solo contrato. Mientras esté en vigor, no se le puede ofrecer el otro papel; cambiarlo es #1804.
- **Academia:** sus contratos van en una lista aparte, según el equipo de cada persona y el vínculo de `academies.json`. No ocupan plaza de la plantilla. Estas operaciones son del primer equipo; subir y bajar es #1802.
- **Renovar:** el sueldo nuevo sustituye al actual desde que se firma. Mientras no hay respuesta, se reserva el mayor de los dos.
- **Por encima del tope (P6):** una renovación a la baja solo se acepta si con ella la suma ya cabe.
- **Importados:** no son un límite de la operación. Cuentan a los cinco titulares y los aplica la alineación (D6).

### Director deportivo

- **Sexto puesto** del staff (`sportingDirector`) con atributos que ya existen: su nivel es la media de Comunicación, Reputación y Análisis ([P4](#7-decisiones-del-usuario-16-12-2026)). Un solo director por club; vacío por defecto en los equipos reales (Leaguepedia no lo lista como staff de juego), como el psicólogo.
- **Negocia** con las funciones de decisión del [plan 17](17-decisiones-de-jugadores.md), solo lo que el usuario le encarga. Su nivel decide lo que cede en cada ronda. Nunca acepta fuera de sus instrucciones (D1).
- **Instrucciones:** sueldo máximo, años y traspaso máximo ([P5](#7-decisiones-del-usuario-16-12-2026)). Las generales se ponen en Staff; al encargarle una operación se le pueden dar otras, solo para esa.

#### Decisiones del usuario (29-12-2026)

Cambian el texto aprobado el 16-12:

| Antes | Ahora |
| --- | --- |
| El nivel también mejoraba la oferta con la que abre | **Solo cambia lo que cede** sobre lo que le piden. Todos abren igual |
| El nivel contaba con todos | **Con un agente libre, todos dan un 10 % más** de lo que pide, sin pasar de la instrucción ni de los límites del club. Si no, uno muy bueno perdería al jugador que uno malo sí ficha |
| No decía qué era el límite de años | **`years` es la duración exacta**; vacío, dos temporadas o las mínimas legales |
| Con director, negociaba él salvo que el usuario quisiera | **Negocia el usuario** y el director solo lleva lo que le encargue |
| No decía si unos límites valían para todo | **Cada operación puede tener los suyos.** Los de Staff son los generales: con ellos empieza cada encargo |

#### Hecho en #1621

El núcleo y la pantalla (U4).

| Qué | Cómo |
| --- | --- |
| Contratarlo | Como cualquier puesto del staff. Vacío en las carreras guardadas, sin migración |
| Instrucciones generales (`market.instruct`) | Valen para toda operación sin límites propios, también si se cambian después, y se borran al cambiar de club. Sin límite, cuenta el del club. `years` es la duración exacta; vacío, dos temporadas o las mínimas que permitan las reglas |
| Encargarle una operación (`market.delegate`) | Fichar, pagar una cláusula o renovar, de jugadores y de staff, salvo su propio contrato. Hace las rondas seguidas, con las mismas reglas que una oferta del usuario |
| Límites de una operación (`instructions` en `market.delegate`) | Sustituyen a los generales solo en ella. Si se le vuelve a encargar sin decir otros, conserva los suyos. Van en la oferta (`own` en `director`) y acaban al cerrarse la negociación o la ventana. Un encargo rechazado no los guarda |
| Cómo negocia | Abre con lo mínimo: traspaso 0 y el sueldo mínimo de la liga. Cuando le dicen una cifra, da esa cifra y algo más: un 10 % con nivel 0 y nada con nivel 100, provisional y a calibrar con M1. Con quien no tiene club, siempre un 10 %. Todos abren igual: si el nivel cambiara la apertura, D2 no se cumpliría siempre |
| Si le piden más de lo que puede dar | Se para sin gastar otra ronda y la negociación queda abierta con el motivo (`stopped`): la instrucción o los límites del club. El usuario se la vuelve a encargar con otro límite, o sigue él |
| Si cambian las instrucciones generales | No afectan a las operaciones con límites propios. En las demás, retira las ofertas suyas, aún sin decidir, que ya no entran, con el motivo (`limit` en `market.offerAnswered`). No toca las del usuario. Si queda una ronda, se le puede volver a encargar |
| Si deja el puesto | La oferta ya enviada sigue: era legal y la hizo el club |
| Quién negocia (D3) | Lo que empezó el usuario es suyo. Si hace una ronda en una del director, pasa a ser suya. Con el director en una búsqueda (plan 58), el puesto cuenta como vacío |
| Desglose (D4) | Cada oferta guarda en `director` quién la hizo, su nivel y sus instrucciones. Al firmar, `saved` es lo que sobró de cada límite; sin límite, nada |

**La pantalla (U4)** no va en Finanzas, que es de solo lectura, sino donde se actúa:

| Dónde | Qué |
| --- | --- |
| Ficha > Contrato, junto a la oferta | «Que negocie el director» abre lo que cede y sus tres límites, «Solo para esta operación». Empiezan como los suyos o, si no tiene, como los generales. «Encargárselo» le da la operación. Si no puede, el botón dice por qué: sin director, en una búsqueda, es su contrato o ya la llevas tú |
| La misma ficha, después | Quién la lleva y por qué se ha parado, con «Que siga el director». Al firmar, lo que ha ahorrado |
| Staff > Director deportivo | Los límites generales. Dice cuántas ofertas ha retirado |
| Mercado > Negociaciones | En «Tú», quién ofreció, lo que ahorró o el límite por el que la retiró. Parado: «Nova espera otro límite» si es el tuyo, «Los límites del club frenan a Nova» si es el dinero o las reglas, o «Nova puede seguir» si ya no le para nada |

- **Sin límite** es el final de la barra. La barra llega a lo que el club puede pagar hoy.
- El control es uno solo, `market/director-brief.tsx`.

Los clubes de la IA aún no tienen director: es #1765.

### Pretemporada y «Pedir más» (#1612)

- **Cuándo:** al crear la carrera y al abrir cada temporada, después de `season.created` y antes de los objetivos. Todos los clubes, el del usuario y los de la IA, con la misma función.
- **De dónde sale:** la temporada que se cierra (en el primer año, la última del contenido), la reputación propia del club y lo que quedó de su presupuesto, con lo concedido y lo movido. Los objetivos fallados son los del club, aunque el manager sea nuevo.
- **Pedir más** (`finance.askMore`): una vez por temporada y antes de jugar su primer día. Solo sube el presupuesto de fichajes. El límite es del usuario: cambiar de club no da otra petición, y lo concedido se queda en el club donde se pidió.
- **Respuesta:** la media de la reputación del manager y la confianza de la directiva, las dos de 0 a 10.000. El motivo nombra lo que más falta; si empatan, la reputación.

| Valores aprobados por el usuario (22-12), a calibrar con M1 | |
| --- | --- |
| Lo que se pide | 25 % del presupuesto anual de fichajes, antes del recorte |
| Media de 7.500 o más | Todo |
| Media de 5.500 o más | La mitad |
| Por debajo | Nada |

- **Qué confianza se lee:** la que ve el usuario en Inicio, que perdona su primer año en el club. Con el despido desactivado no hay medidor y toda temporada queda perdonada, así que aquí esas temporadas cuentan con la misma regla: dos años fallados pueden dejarla a cero (A2).
- **La IA no pide más todavía:** lo hará con esta misma función ([plan 52](52-ia-de-los-clubes.md)).
- **Reabrir:** el estado guardado no lleva dinero. Al abrir se pliegan los hechos `finance.*` de la temporada en juego, con la misma función que en vivo.
- **Carreras anteriores:** sin `finance.budgetSet`, los números de su temporada se calculan al abrir, siempre iguales y sin nada que arrastrar. Sin migración ni hechos nuevos; la temporada siguiente ya lleva el suyo.

### Hechos y estado

| Hecho | Campos |
| --- | --- |
| `finance.budgetSet` | `season` y `clubs`: por club, `team`, `income`, `transferBudget` y `wageCap`, cada uno con su valor y sus partes. Uno por temporada con todos los clubes, porque lo que pasa de un año a otro depende de todos los anteriores |
| `finance.moved` | `team`, `kind` (`transfer`, `buyout`, `sale`, y `release` al rescindir, [plan 17](17-mercado.md)), `amount`, `player` o `staff`, y `counterpart` salvo en `release` |
| `finance.requestResolved` | `team`, `asked`, `granted`, `reason`, `reputation`, `trust` |
| `finance.adjusted` | `team`, `season` (la que se juega o la siguiente), `kind` (`transfers` o `wageCap`), `amount` con signo y `dilemma`: lo que da o quita una decisión del club (plan 55, #2086). Lo de la siguiente se aplica una vez, en `adjusted` de su `finance.budgetSet`. Lo emite `dilemma.answer` (#2087) |

- Presupuesto gastado y margen salen de plegar los hechos y los contratos; no se guardan aparte (H1, H2).
- Contratos en el estado de la carrera, firmados al abrir si faltan (H4). Claves con nombre y forma canónica ([plan 04](../archive/plans/04-contratos-ipc.md)). Hecho en #1613:
  - **Una lista** (`contracts`) con jugadores y staff de todos los clubes, del usuario y de la IA, tal como se firmaron. El club de cada uno sale de los hechos, no del contrato.
  - **Contratos que no caben, `career-damaged`:** una lista vacía con temporada en juego, alguien que la carrera no tiene, dos de la misma persona o un importe mayor que `MAX_CONTRACT_MONEY` (1.000 M$). Ese tope sirve también para las ofertas de #1617: el valor nunca pasa de 10 M$ y así la suma de sueldos siempre es exacta.
  - **Ofertas (#1617):** van en `market`, dentro del estado, con su versión del esquema ([plan 17](17-decisiones-de-jugadores.md#4-troceado)). Fichar o renovar sustituye la entrada del jugador, y quedarse sin club la quita. Las peticiones y quién está en venta (#1618), también.
  - **Quien llega a una carrera ya empezada** necesita su propia firma: la del primer día no se repite.
  - **Carrera anterior:** la migración no cambia el fichero. El núcleo firma al abrirla los mismos contratos que tendría una carrera nueva y los guarda con el siguiente comando, como los managers de #1758. Si va por una temporada posterior, se firman en esa: nadie empieza con el contrato acabado.
  - **Contrato acabado:** sigue en la lista y no cuenta en los sueldos. Desde #1618 los de jugadores acaban o se prorrogan al abrir la pretemporada, así que solo queda así el de staff (#1945).
  - **Gasto en sueldos:** `career.finances` lo da en `wages`, con jugadores y staff aparte. Lo muestra la [pantalla Finanzas](#pantalla-finanzas-1622).
- **`SIM_VERSION` y goldens:** sin cambios. El dinero no toca la partida (C4).

### Pantalla Finanzas (#1622)

U1, U2 y U5. U3 (el Mercado) está en [#1886](17-mercado.md#hecho-en-1886). U4 (instrucciones del director) está en [#1621](#hecho-en-1621).

| Qué | Cómo |
| --- | --- |
| Pantalla | `careers/finances-screen.tsx`, en `/carrera/finanzas`: las dos respuestas con su barra, el recorrido del dinero en tres pasos y los contratos por año de fin. Solo lectura |
| Recorrido | `seasonFlow` da las cifras y `layoutFlow` la posición de cada banda, las dos puras. Todas las bandas tienen la misma escala, y una fina guarda el sitio de su etiqueta |
| El porqué | Cada cifra abre el tooltip con su cantidad exacta, su desglose y su regla, también con el teclado; su nombre accesible dice lo mismo. Las tres columnas son listas para el lector de pantalla |
| Margen de sueldos | El núcleo dice cuál de los dos topes cuenta, el que deja menos (`wageLimit`). Negativo, en rojo y con lo que bloquea (P6) |
| Inicio | El panel «Finanzas» dice lo que queda de los dos límites, con las mismas barras, y abre la pantalla |
| `career.finances` | Gana `contracts` (los que están en vigor), `moved` (ventas, traspasos, cláusulas y rescisiones), `reserved` (ofertas sin respuesta), `left` (lo que queda de cada límite), `leagueCap` (tope de la liga, si es estimado y su margen) y `wageLimit` (el tope que cuenta y su margen) |

## 4. Troceado

Issues del milestone de la Fase 6, en el tablero, cada uno con su label `area:*`.

| # | Issue | Tests |
| --- | --- | --- |
| 1 | [#1608](https://github.com/nbfrodri/riftlegends/issues/1608) `feat(contracts)`: contracts, money and league salary rules | C1, C2 |
| 2 | [#1609](https://github.com/nbfrodri/riftlegends/issues/1609) `data`: estimated real contracts and league rules | C3, C4 |
| 3 | [#1610](https://github.com/nbfrodri/riftlegends/issues/1610) `feat(core)`: club income, transfer budget and wage cap | B1–B5 |
| 4 | [#1611](https://github.com/nbfrodri/riftlegends/issues/1611) `feat(core)`: budget and wage cap limits on every operation | L1–L5 |
| 5 | [#1612](https://github.com/nbfrodri/riftlegends/issues/1612) `feat(career)`: preseason budget, ask for more, facts and reopen | A1–A3, H1–H3 |
| 6 | [#1613](https://github.com/nbfrodri/riftlegends/issues/1613) `feat(persistence)`: migrate saved careers to contracts | H4 |
| 7 | [#1621](https://github.com/nbfrodri/riftlegends/issues/1621) `feat(core)`: sporting director position and negotiation within instructions | D1–D4, U4 |
| 8 | [#1622](https://github.com/nbfrodri/riftlegends/issues/1622) `feat(desktop)`: finances screen, preseason meeting and limits in the market | U1–U3, U5 |
| 9 | [#1623](https://github.com/nbfrodri/riftlegends/issues/1623) `test(calibration)`: club balance bands over 10 seasons | M1 |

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

## 7. Decisiones del usuario (16-12-2026)

Todas las recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| P1 | ¿Lo no gastado pasa a la temporada siguiente? | **Pasa la mitad** del presupuesto de fichajes no gastado, con un tope |
| P2 | ¿Cómo se aplican los topes salariales de las ligas? | **Tope duro**: no se puede pasar; sin impuesto de lujo por ahora |
| P3 | ¿Cuándo y cómo se pide más? | **Una vez por temporada**, en la reunión de pretemporada, sin azar, según reputación y confianza; si se niega, no pasa nada |
| P4 | ¿Cómo es el director deportivo? | **Sexto puesto del staff** con atributos que ya existen (Comunicación, Reputación y Análisis) |
| P5 | ¿Qué instrucciones le da el usuario? | **Límites por operación**: sueldo máximo, años y traspaso máximo |
| P6 | ¿Qué pasa si los sueldos firmados superan el tope nuevo? | **Se respetan los contratos** y se bloquean fichajes y renovaciones hasta bajar del tope |

## 8. Ampliación: valor de mercado y precio de traspaso (#1670)

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §8.8](#88-decisiones-del-usuario-16-12-2026); troceado en [§8.7](#87-troceado). Issue [#1670](https://github.com/nbfrodri/riftlegends/issues/1670), pedido por el usuario el 16-12. Va antes de los pasos de este plan y del [plan 17](17-decisiones-de-jugadores.md) que leen el valor (#1608–#1613, #1614–#1620).
- **Depende de:** curvas de edad y pico propio ([plan 16](16-curvas-de-edad.md)), puestos y nivel del staff ([plan 29](29-staff.md)), nota por rol (#348) y palmarés de las proyecciones ([plan 13](13-persistencia.md), #731). Los rangos encajan con el ojeo del [plan 19](19-scouting.md).
- **Ya decidido y no se reabre:** dólares enteros (§3); con contrato se negocia con el club y pagar el buyout fuerza la salida (IDEA §7); lo no medido se estima y se marca (22-11); la evolución por edad no tiene azar y el pico propio está oculto ([plan 16](16-curvas-de-edad.md#10-decisiones-del-usuario-11-12-2026), D2 y D4); lo ajeno se ve como rango ([plan 19](19-scouting.md#7-decisiones-del-usuario-16-12-2026), P1); el nivel del director deportivo es la media de Comunicación, Reputación y Análisis (P4).

El plan 17 compara el sueldo con el «valor de mercado» (factor `money`) y los traspasos llevan `fee`, pero nada decía cómo se calculan. Esta ampliación define tres números. Cambia lo que pedía el issue: los años de contrato no entran en el valor, solo en el precio de traspaso ([P7](#88-decisiones-del-usuario-16-12-2026)).

| Número | Qué es | De qué sale |
| --- | --- | --- |
| **Valor de mercado** | Lo que vale la persona hoy | Función pura de nivel, edad frente a su curva, rol, liga, rendimiento reciente y títulos |
| **Precio de traspaso** | Lo que pide su club por dejarla ir | Valor × años de contrato que quedan, nunca por encima del buyout |
| **Buyout** | La cláusula del contrato: pagarla fuerza la salida | Valor al firmar × un múltiplo según los años firmados |

| Entra | Queda fuera |
| --- | --- |
| Valor de jugadores y staff, con desglose | Cómo decide el club si acepta una oferta (plan 17, N2 y N3): aquí solo su referencia |
| Precio de traspaso y buyout desde el valor y el contrato | Negociar el buyout al firmar (plan 17) |
| Rango del valor que ve el usuario, según quien lo estima | El error de la IA al valorar ([plan 19](19-scouting.md), I1): hasta entonces, la IA usa el valor real |
| Bandas de la escala con cifras publicadas | Primas, cesiones y traspasos con jugadores incluidos |

### 8.1 Lista de tests

#### Valor de mercado (`packages/core/market/value.ts`, puro y sin RNG)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| V1 | **Puro y determinista:** misma persona, mismo estado y misma semilla de carrera dan el mismo valor en dólares enteros; calcularlo no mueve ningún flujo de RNG (propiedad) | Linux y Windows: mismos bytes |
| V2 | **Monótono en el nivel:** a igual resto, más nivel nunca baja el valor (fast-check) | De 99 a 100; nivel 0 |
| V3 | **Monótono en la liga, el rendimiento reciente y los títulos:** una liga que paga más, mejor rendimiento o más títulos nunca bajan el valor (fast-check) | La liga que menos paga; sin series en la temporada; una liga sin factor es un error, nunca 1,0 |
| V4 | **Edad frente a su curva:** a igual nivel, quien según el plan 16 va a subir vale lo mismo o más que quien va a bajar; más ética de trabajo nunca baja el valor (fast-check) | 17 años con ética 100; 32 años con ética 0 |
| V5 | **El pico oculto cuenta:** el mismo jugador vale distinto en dos carreras solo si su pico propio o sus hechos cambian; el pico sale de `agePeak` y no de un flujo nuevo | Pico −2 y +2 con el mismo nivel |
| V6 | **El desglose suma el valor:** base, edad, liga, rol, rendimiento reciente, títulos, premios y el ajuste a los límites suman exactamente el valor | Todo en el mínimo |
| V7 | **Límites:** el valor está entre el mínimo y el máximo de §8.2; con las entradas máximas no hay desbordamiento (enteros seguros) | Nivel 100, la liga que más paga, rendimiento y títulos al tope |
| V8 | Rol: con los factores por rol iguales, dos jugadores iguales salvo el rol valen lo mismo | Factores como datos en `contracts` |
| V9 | **Rendimiento:** valorar todo el contenido (≈ 1.500 jugadores) cuenta una pasada por jugador y dos años proyectados, sin repetir la proyección | Medido por conteo, no por reloj |
| V10 | **Añadir el valor no cambia ninguna partida:** mismos hechos; ni `SIM_VERSION` ni goldens cambian | Golden de la semilla 42 y de la temporada real |

#### Traspaso y buyout (`packages/core/market`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| T1 | Precio de traspaso = valor × factor de los años que quedan (§8.2); a igual valor, más años nunca bajan el precio (fast-check) | Contrato que acaba esta temporada |
| T2 | **Nunca por encima del buyout** (fast-check sobre valores y contratos) | Valor que se dispara tras un título |
| T3 | Agente libre: no hay precio de traspaso ni buyout | Contrato que acaba el día de la ventana |
| T4 | **El buyout se fija al firmar** (valor de ese día × múltiplo) y no cambia durante el contrato ([P8](#88-decisiones-del-usuario-16-12-2026)) | Renovación: buyout nuevo con el valor del día |
| T5 | Contratos reales estimados (C3): su sueldo y su buyout salen del valor del contenido, marcados como estimados; dos ejecuciones sin red dan los mismos bytes | Jugador sin fecha de fin en Leaguepedia ni en la GCD |
| T6 | Staff: valor desde su nivel en el puesto que ocupa (o su rol conocido), el factor del puesto, la liga y los títulos; sin proyección de edad (plan 29, E1) | Persona sin puesto |

#### Rango que ve el usuario (`packages/core/market`, vistas)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | **El rango siempre contiene el valor real** (fast-check) | Valor en el mínimo |
| R2 | **Mejor tasador, rango igual o más estrecho** (fast-check sobre su calidad); con el plan 19, también más conocimiento del jugador | Calidad 0 y 100 |
| R3 | Tasa el mejor entre el analista (Detectar talento) y el director deportivo (su nivel); con los dos puestos vacíos, el ancho base ([P9](#88-decisiones-del-usuario-16-12-2026)) | Analista y director empatados |
| R4 | El rango no está centrado: su desplazamiento sale del ámbito `valuation` con (equipo del usuario, persona, temporada) y es estable en la temporada | Reabrir la carrera: mismo rango |
| R5 | Las vistas de la carrera nunca devuelven el valor exacto de nadie, tampoco de los propios (todos los DTO con valor). Excepción, decisión del usuario (23-12): el buyout de un contrato se ve exacto, también el estimado al empezar, aunque con la fórmula se pueda deducir el valor | Draft rápido y Torneo: sin valor |

#### Hechos, persistencia y bandas

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| H5 | El valor no se guarda: sale del estado y los hechos; el buyout se guarda en el contrato al firmar y el `fee` en `market.transferred` | Abrir, jugar y reabrir da lo mismo |
| H6 | Las carreras guardadas reciben el buyout de sus contratos con la regla de T5 al migrar (H4 de este plan), sin tocar sus hechos | Carrera del esquema v2 |
| M2 | **Bandas de la escala (grupo lento), al empezar una carrera real:** valor que abre el 1 % más alto de LCK y LPL juntas entre 3 y 8 M$; el mejor de cada rol entre LEC y LCS juntas, de 1 a 3 M$; mediana de los titulares de LCK, LPL, LEC y LCS juntas entre 0,3 y 1 M$; medianas de cada liga en el orden LCK y LPL ≥ LEC y LCS ≥ LCP ≥ CBLOL. Se cumple con cada una de 20 semillas de carrera, sin forma y con los títulos y premios reales de 2024 y 2025 ([medidas](#medidas-de-m2-1678)) | Contenido ficticio: tiene una sola liga, así que su orden no comprueba nada |
| M3 | **Bandas de 10 temporadas IA contra IA** con varias semillas: la mediana del valor de cada liga no se aleja más de un 30 % de la inicial, y los traspasos pagados en cada ventana (mediana y P99) quedan en la banda de M2 | Ventana sin traspasos |

#### UI (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U6 | Ficha de jugador y de staff: «Valor: 1,2–1,6 M$», con el tooltip de quién lo estima y el desglose en palabras y barras, sin signos | ES y EN; lector de pantalla: «entre 1,2 y 1,6 millones de dólares» |
| U7 | Mercado: columna de valor (rango); ordenar usa el centro del rango; con contrato, precio pedido y buyout en la ficha desplegable | Agente libre: «Libre» |
| U8 | Cabe a 1280×720 sin saltos de línea; capturas de la ficha y del Mercado | Cifra de 8 M$ y de 10.000 $ |

### 8.2 Diseño

#### Valor de mercado

Todo en punto fijo (escala 10.000) con redondeo mitad hacia par ([plan 05](05-rng-determinismo.md)); el resultado son dólares enteros. Cada factor es un dato en `contracts`, para calibrar sin tocar código.

```
nivel esperado = media(nivel hoy, nivel en 1 año, nivel en 2 años)   (proyección del plan 16)
valor = base(nivel esperado) × liga × rol × (1 + rendimiento + títulos + premios)
```

| Parte | Regla (valores de partida, a calibrar con M2 y M3) |
| --- | --- |
| **Base** | Tabla por nivel con interpolación lineal entera: 50 → 22.000 $; 60 → 88.000; 70 → 330.000; 75 → 605.000; 80 → 990.000; 85 → 1,65 M; 90 → 2,75 M; 95 → 4,4 M; 100 → 6,6 M. Por debajo de 50, 22.000 $. Un 10 % más que la tabla de partida, para cumplir M2 (#1678) |
| **Edad** | El nivel esperado proyecta dos pretemporadas con `developPlayer` del plan 16 (pico propio, ética, techo y rol; sin entrenamiento). Un joven que sube vale más que su nivel de hoy; un veterano que baja, menos. Así la edad entra sin tabla propia y el pico oculto pesa en el valor real, pero no se ve. El nivel de cada año sale de todo el cambio desde hoy, redondeado una vez: redondear año a año, como la carrera, podía hacer valer menos a un jugador mejor (#1674). En el segundo año, el freno cerca de 100 cuenta las centésimas y no solo los puntos visibles: así, ganar un punto antes por más ética nunca baja el valor (#1925) |
| **Liga** | Factor fijo por liga según lo que paga ([tabla](#factor-de-la-liga), [P12](#88-decisiones-del-usuario-16-12-2026)). No cambia si la liga se hace más fuerte o más débil durante la carrera |
| **Rol** | Factor por posición, 1,0 en todas al empezar: no hay datos públicos que separen roles y el nivel ya es relativo al rol. Queda como dato por si M2 lo pide |
| **Rendimiento reciente** (`form` en el código) | De −15 % a +15 %: la nota media por rol (#348) de sus últimas 10 series oficiales frente a la mediana de su rol y liga: cada punto de nota por encima o por debajo, un 1 %. No es la forma del [plan 57](57-forma-de-los-jugadores.md), que compara al jugador consigo mismo |
| **Títulos** | Títulos con su equipo en las 2 últimas temporadas: liga +10 %, internacional +15 %, con tope +25 %. Cuentan los reales hasta el año anterior a la carrera y los ganados en ella |
| **Premios** | De las 2 últimas temporadas: MVP de una liga, +10 %; primer equipo ideal, +5 %. Solo suman lo que los títulos dejan del tope de +25 % ([D6](30-aficion-y-prestigio.md#8-decisiones-del-usuario-24-12-2026), #2020) |
| **Límites** | Mínimo 20.000 $; máximo 10 M$ |

##### Factor de la liga

| Ligas | Factor | De dónde sale |
| --- | --- | --- |
| LCK, LPL | 1,0 | Las que más pagan; estimado, sin cifras públicas |
| LEC, LCS | 0,9 | Sueldos y traspasos publicados de §8.4 |
| LCP, CBLOL | 0,6 | Estimado: el máximo que aprobó el usuario para las dos. Comparten factor porque ninguna cifra pública dice cuál paga más; el nivel de sus jugadores ya separa sus valores |
| Segundas divisiones | Un cuarto del de su liga top: LCK CL 0,25; LFL, LES, PRM, TCL, NACL y LRN 0,225; CD, LRS, VCS, LJL y PCS 0,15 | Estimado: la misma parte que sus topes y mínimos de sueldo ([plan 53 §4.4](53-segundas-divisiones-y-leyendas.md#44-academias-decidido-du3)) |
| Liga del contenido ficticio | 1,0 | Es su única liga |

Una liga sin factor es un error, y un test comprueba que lo tienen todas las del contenido empaquetado. Antes el factor salía del nivel de la liga (`0,3 + 0,7 × nivel`). No servía para M2: la LCS queda por debajo de la LCP en nivel de liga y en nivel de sus titulares, aunque paga más.

**Títulos y premios recientes** (#2020): «las 2 últimas temporadas» son las dos cerradas. Lo ganado en la que está en juego cuenta desde que se guarda, como en la popularidad de hoy. Cada liga cuenta una vez al año (un título, un MVP y un primer equipo), aunque el palmarés real traiga uno por split: así vale lo mismo que en la carrera, que da uno al año. Las dos mitades de la LTA de 2025 son una sola liga. Los internacionales cuentan uno a uno. Salen de la misma entrada del host (`recordRows`) y los lee una sola función, `recentHonours`. Los títulos del staff aún no cuentan: ninguna fuente dice cuáles ganó cada uno.

**Los contratos del primer día no los cuentan** (#2020): su sueldo y su cláusula se estiman sin títulos ni premios, como antes. Con ellos, cuatro clubes pasarían del 85 % de su tope: Gen.G llegaría al 99,6 % del de la LCK, Bilibili Gaming al 97,0 %, G2 Esports al 97,2 % y Movistar KOI al 88,6 % del de su directiva. Los contratos que se firman en la carrera sí los cuentan.

**Contrato fuera del valor** ([P7](#88-decisiones-del-usuario-16-12-2026)): el valor dice lo que vale la persona; los años que quedan solo cambian el precio de traspaso. Así el factor `money` del plan 17 compara sueldos con un número que no depende del club actual.

**Desglose:** cada parte en dólares, como diferencia sobre la anterior (base, edad, liga, rol, rendimiento reciente, títulos y premios), más el ajuste a los límites si lo hay, así que suman el valor (V6). La vista lo dice en palabras: «Nivel alto», «Aún mejorando», «Liga top», «En forma», «Campeón de liga».

#### Precio de traspaso y buyout

| Años de contrato que quedan (contando la actual) | Factor del precio |
| --- | --- |
| 1 (acaba esta temporada) | 0,6 |
| 2 | 1,0 |
| 3 | 1,15 |
| 4 o más | 1,25 |

- **Precio de traspaso** = `min(valor × factor, buyout)`. Es la referencia con la que el club decide en el plan 17 (N2, N3); el director deportivo negocia sobre ella (D2).
- **Buyout** = valor al firmar × `(1,25 + 0,25 × (años firmados − 1))`: 1,25 a un año, 1,5 a dos y 1,75 a tres. Fijo durante el contrato ([P8](#88-decisiones-del-usuario-16-12-2026)): si el jugador mejora mucho, su buyout se queda barato, como en la realidad.
- **Agente libre:** sin precio ni buyout; solo sueldo.

#### Staff

```
valor del staff = base(nivel en su puesto) × factor del puesto × liga × (1 + títulos)
```

- **Nivel:** el del puesto que ocupa ([plan 29 §3](29-staff.md#nivel-en-el-puesto)); sin puesto, el de su rol conocido. El director deportivo usa su nivel de P4.
- **Factor del puesto** (de partida): head coach 0,5; director deportivo 0,4; assistant 0,3; analista, coach de posición y psicólogo 0,2. Sin proyección de edad: el staff no tiene declive físico (plan 29, E1).
- **Traspaso del staff:** solo buyout, sin negociar un precio ([P10](#88-decisiones-del-usuario-16-12-2026)).

#### Rango que ve el usuario

- **Tasador:** cuenta el mejor entre el analista (Detectar talento, como el scouting del plan 19) y el director deportivo (su nivel) ([P9](#88-decisiones-del-usuario-16-12-2026)). Con los dos vacíos, calidad 30.
- **Ancho:** `±(10 % + 25 % × (100 − calidad) / 100)` del centro del rango, no del valor: si saliera del valor, bastaría conocer la calidad del tasador para calcularlo (R5); con el plan 19, más un término por el conocimiento del jugador. Con calidad 100, ±10 %; sin nadie, ±27,5 %.
  Quien compare los rangos de dos analistas de distinta calidad puede deducir el valor con cuentas: se acepta (#1881).
- **Posición:** desplazado con el ámbito nuevo `valuation` (equipo del usuario, persona, temporada) del registro del [plan 05](05-rng-determinismo.md), y recortado sin dejar fuera el valor real (R1, R4). Es el único azar, y no cambia el valor.
- **Redondeo:** a miles por debajo de 40.000 $, a diez mil hasta 1 M$ y a cien mil por encima, siempre hacia fuera, para que el valor siga dentro. Lo hace el núcleo y es lo que se lee en dólares: la pantalla no recibe límites más precisos. En euros se vuelve a redondear, y ordenar, filtrar y comparar usan ese rango.
- **Por qué vale eso** (`market.appraisal`, #1677): quién lo estima y, en pasos de uno a tres, qué sube o baja el valor: nivel, edad (jugadores), liga, puesto (staff) y títulos y premios recientes (jugadores). Cada paso sale de lo que el usuario ya ve de esa persona, no del valor. El ajuste a los límites no se dice, porque daría la cifra exacta. Rol y forma no salen: hoy no cambian el valor de la carrera.
- **Puesto entre sus rivales:** los de su posición principal en su liga, ordenados por el centro del rango. Si otro rango toca el suyo, el puesto va marcado como estimado. La ficha muestra a sus vecinos inmediatos (#2002).
- **IA:** en la Fase 6 usa el valor real; el error por su analista llega con el plan 19 (I1).

#### Hechos y versión

- Sin hechos nuevos: el valor se calcula al pedirlo; el buyout va en el contrato (§3) y el `fee`, en `market.transferred` (plan 17).
- **`SIM_VERSION` y goldens:** sin cambios (V10).

### 8.3 Cómo se le explica al jugador

Cada jugador y cada miembro del staff tiene un **valor de mercado**: lo que vale hoy según su nivel, su edad, su liga, su rendimiento reciente y sus títulos. Un joven que aún mejora vale más que su nivel de hoy, y un veterano que empieza a bajar, menos. No ves la cifra exacta, sino un **rango** que estima tu analista o tu director deportivo: cuanto mejor es, más estrecho. Con contrato, su club pide un **precio de traspaso**, más alto cuantos más años le quedan y nunca por encima de su **buyout**, la cláusula que, si la pagas, obliga al club a dejarlo ir.

| Dónde | Qué ve |
| --- | --- |
| Ficha de jugador y de staff | «Valor: 1,2–1,6 M$»; el tooltip dice quién lo estima y por qué vale eso, en palabras |
| Mercado | Columna de valor; en la vista «Contrato» de la ficha, precio aproximado antes de ofertar y buyout, o «Libre» |
| Oferta y respuesta (plan 17) | El sueldo frente al valor en el factor `money`: «A favor: buen sueldo para lo que vale» |
| Guía | La página `docs/guia/finanzas.md` gana una sección «Valor y traspasos» con un ejemplo |

### 8.4 Calibración y fuentes

Los traspasos de LoL casi nunca se publican. Se usan las pocas cifras publicadas para fijar la escala (M2); el resto de la tabla es estimado y se marca en la guía.

| Dato | Cifra | Fuente | Para qué |
| --- | --- | --- | --- |
| Vulcan, de Dignitas a Cloud9 (18-11-2019) | 1,5 M$ en efectivo, más un jugador de academia comprado por 250.000 $; el buyout de un solo jugador más alto de Occidente hasta entonces | [ESPN](https://www.espn.com/esports/story/_/id/28614276/vulcan-cloud9-trade-defined-2019-lcs-offseason) | El mejor de su rol en una liga occidental (M2) |
| Perkz, de G2 a Cloud9 (2020) | G2 pedía «casi 5 M$»; la cifra final no se publicó | ESPN, recogido por [Yahoo](https://sg.news.yahoo.com/buyout-for-g2-league-of-legends-pro-perkz-close-to-us-5-million-092549762.html) | Techo de una estrella occidental (M2) |
| Huni, contrato con Dignitas (2019) | 2,3 M$ de contrato (sueldo, no traspaso) | [Gfinity](https://www.gfinityesports.com/article/league-of-legends-how-much-is-huni-s-2-3-million-contract-and-vulcan-s-1-5-million-buyout-worth) | Relación entre sueldo y valor |
| Sueldo medio en la LCS (2019) | 300.000 $ al año, según el comisionado de la LCS | [ONE Esports](https://www.oneesports.gg/lol/league-of-legends-lcs-players-have-an-average-salary-of-over-us300000/) | Mediana de los titulares (M2) |
| Sueldo medio en la LCS (2020) | 410.000 $, según la asociación de jugadores | [Dot Esports](https://dotesports.com/league-of-legends/news/the-average-2020-lcs-player-salary-is-reportedly-410000) | Igual |
| Sueldo medio en la LEC (2019) | Unos 250.000 € al año, según el fundador de H2K | [ESPN](https://www.espn.com/gaming/story/_/id/27668371) | Orden de las ligas (M2) |
| Global Contract Database de Riot | Fecha de fin de contrato pública de LCK, LPL, LEC, LCS, CBLOL y LCP | [Sheep Esports](https://sheepesports.com/articles/league-of-legends-the-global-contract-database/en) | Años que quedan (T5), junto a Leaguepedia |

- **Fuera:** cifras de rumores sin confirmar o desmentidas (traspasos de la LPL de 2019, un buyout de 3 M€ en la LCS de 2026). Sin cifras públicas de la LCK, la LPL, la LCP ni el CBLOL: su factor de liga se marca como estimado en los datos.
- **Moneda:** cifras en euros o yuanes se pasan a dólares al cambio del año de la noticia, solo para fijar bandas.

#### Medidas de M2 (#1678)

Al empezar una carrera real (contenido del 22-12-2026), del menor al mayor de 20 semillas. El margen es lo que le falta a la peor semilla para salir de la banda.

| Cifra | Antes | Ahora | Banda | Margen |
| --- | --- | --- | --- | --- |
| 1 % más alto de LCK y LPL | 2,78–2,95 M$ | 3,52–3,74 M$ | 3–8 M$ | 17 % |
| Mejor top de LEC y LCS | 0,92–0,98 M$ | 1,45–1,55 M$ | 1–3 M$ | 45 % |
| Mejor jungla | 1,11–1,19 M$ | 1,75–1,88 M$ | 1–3 M$ | 37 % |
| Mejor mid | 1,28–1,32 M$ | 2,01–2,08 M$ | 1–3 M$ | 31 % |
| Mejor ADC | 0,98–1,11 M$ | 1,55–1,75 M$ | 1–3 M$ | 42 % |
| Mejor support | 0,72–0,79 M$ | 1,13–1,25 M$ | 1–3 M$ | 13 % |
| Mediana de titulares de las cuatro ligas | 599.000–621.000 $ | 862.000–887.000 $ | 0,3–1 M$ | 11 % |

| Mediana de titulares | LCK | LPL | LEC | LCS | LCP | CBLOL |
| --- | --- | --- | --- | --- | --- | --- |
| Miles de $ | 1.298–1.342 | 1.056–1.122 | 695–752 | 470–478 | 341–371 | 179–186 |

En el orden de las ligas, el paso más justo es LCS sobre LCP: un 27 % en la peor semilla.

**Con títulos y premios (#2020).** Medido otra vez con las mismas 20 semillas; las bandas no cambian.

| Cifra | Con títulos y premios | Margen |
| --- | --- | --- |
| 1 % más alto de LCK y LPL | 4,40–4,68 M$ | 42 % |
| Mejor top de LEC y LCS | 1,81–1,94 M$ | 35 % |
| Mejor jungla | 1,92–2,14 M$ | 29 % |
| Mejor mid | 2,52–2,60 M$ | 13 % |
| Mejor ADC | 1,81–1,92 M$ | 36 % |
| Mejor support | 1,41–1,51 M$ | 41 % |
| Mediana de titulares de las cuatro ligas | 875.000–902.000 $ | 10 % |

El paso más justo del orden de las ligas sigue siendo LCS sobre LCP: un 34 % en la peor semilla.

### 8.5 Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Pocas cifras públicas: la escala puede quedar lejos de la realidad | Bandas anchas en M2 con lo publicado; todo lo demás marcado como estimado |
| Inflación o deflación de valores en 10 temporadas | M3 en el grupo lento; los factores son datos y se recalibran |
| El valor revela el pico oculto | Solo se ve como rango (R5) y el desglose habla en palabras |
| Buyout fijo muy barato tras una gran mejora | Es el comportamiento buscado: premia fichar pronto; la renovación lo actualiza |

### 8.6 Qué cambia en otros planes

- [Plan 17](17-decisiones-de-jugadores.md): el factor `money` lee el valor de esta sección; el club decide sobre el precio de traspaso.
- Este plan, C3 ([#1609](https://github.com/nbfrodri/riftlegends/issues/1609)): el sueldo estimado sale del valor ([P11](#88-decisiones-del-usuario-16-12-2026)) y el buyout, de T5; H6 va con la migración ([#1613](https://github.com/nbfrodri/riftlegends/issues/1613)).
- [Plan 19](19-scouting.md): el conocimiento del jugador estrecha también el rango del valor; I1 aplica su error al valor.
- [Plan 29](29-staff.md): el staff tiene valor y buyout.

### 8.7 Troceado

Issues del milestone de la Fase 6, en el tablero.

| # | Issue | Tests | Orden |
| --- | --- | --- | --- |
| 1 | [#1674](https://github.com/nbfrodri/riftlegends/issues/1674) `feat(core)`: player and staff market value with its breakdown | V1–V10, T6 | Primero; antes de [#1609](https://github.com/nbfrodri/riftlegends/issues/1609) y [#1616](https://github.com/nbfrodri/riftlegends/issues/1616) |
| 2 | [#1675](https://github.com/nbfrodri/riftlegends/issues/1675) `feat(core)`: transfer price and buyout from market value and contract | T1–T4 y H5 sin la carrera guardada, que aún no tiene contratos: reabrirla se comprueba en [#1613](https://github.com/nbfrodri/riftlegends/issues/1613) | Tras 1 y [#1608](https://github.com/nbfrodri/riftlegends/issues/1608); antes de [#1611](https://github.com/nbfrodri/riftlegends/issues/1611) y [#1617](https://github.com/nbfrodri/riftlegends/issues/1617) |
| — | [#1609](https://github.com/nbfrodri/riftlegends/issues/1609) (paso 2 de §4): sueldo y buyout estimados desde el valor | T5 | Tras 1 y 2 |
| — | [#1613](https://github.com/nbfrodri/riftlegends/issues/1613) (paso 6 de §4): buyout de los contratos migrados | H6 | Como estaba, tras #1609 |
| 3 | [#1676](https://github.com/nbfrodri/riftlegends/issues/1676) `feat(core)`: market value range from the analyst or sporting director | R1–R5 | Tras 1 y [#1600](https://github.com/nbfrodri/riftlegends/issues/1600); el director entra con [#1621](https://github.com/nbfrodri/riftlegends/issues/1621) |
| 4 | [#1677](https://github.com/nbfrodri/riftlegends/issues/1677) `feat(desktop)`: market value range in player and staff cards and the market | U6–U8 | Tras 2 y 3; junto a [#1620](https://github.com/nbfrodri/riftlegends/issues/1620) y [#1622](https://github.com/nbfrodri/riftlegends/issues/1622) |
| 5 | [#1678](https://github.com/nbfrodri/riftlegends/issues/1678) `test(calibration)`: market value scale bands | M2, M3 | M2, hecha; M3 tras 2 y [#1619](https://github.com/nbfrodri/riftlegends/issues/1619) |

### 8.8 Decisiones del usuario (16-12-2026)

Todas las recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| P7 | ¿Los años de contrato cambian el valor? | **No**: solo cambian el precio de traspaso; el valor es lo que vale la persona (cambia lo que decía el issue) |
| P8 | ¿Cómo se fija el buyout? | **Al firmar**: valor de ese día × un múltiplo según los años, fijo hasta renovar |
| P9 | ¿Quién estima el rango que ve el usuario? | **El mejor entre el analista** (Detectar talento) **y el director deportivo** (su nivel) |
| P10 | ¿El staff tiene precio de traspaso? | **Solo buyout**: para llevarte a alguien con contrato pagas su cláusula |
| P11 | ¿Los sueldos estimados de C3 salen del valor? | **Sí**: sueldo estimado = valor × parte salarial de su liga, una sola fuente |
| P12 | ¿De qué sale el factor de la liga? (22-12-2026, #1678) | **De lo que paga cada liga**, un número fijo: LCK y LPL 1,0, LEC y LCS 0,9, LCP y CBLOL como mucho 0,6; y todos los valores, un 10 % más. Sustituye al factor por nivel de la liga |
