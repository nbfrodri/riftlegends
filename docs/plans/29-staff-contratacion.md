# Plan 29, ampliación: contratar, despedir y pagar al staff

- **Estado:** propuesto (22-12-2026). Faltan las [decisiones de §7](#7-decisiones-para-el-usuario). Issue [#1936](https://github.com/nbfrodri/riftlegends/issues/1936).
- **Fase:** 6. Es la ampliación de contratación que dejó pendiente el [plan 29](29-staff.md).
- **Depende de:** puestos y nivel ([plan 29](29-staff.md)), ofertas y ventanas ([plan 17](17-decisiones-de-jugadores.md)), pantalla del Mercado ([ampliación del plan 17](17-mercado.md)), dinero, valor y buyout ([plan 30](30-finanzas.md)), staff nuevo y retiradas ([plan 16](16-regens-y-retiradas.md#6-staff-retiradas-exjugadores-y-staff-nuevo)) y clubes de la IA ([plan 52](52-ia-de-los-clubes.md)).
- **Bloquea:** la contratación de la IA ([#1765](https://github.com/nbfrodri/riftlegends/issues/1765)) y la confianza del staff ([#1778](https://github.com/nbfrodri/riftlegends/issues/1778)).
- **Ya decidido y no se reabre:** pestaña «Staff» dentro del Mercado (22-12); el staff solo tiene buyout, sin precio de traspaso (plan 30, P10); sueldo estimado desde el valor (P11); sus sueldos cuentan en el tope, y los contratos firmados se respetan si el tope baja (P6); un puesto por persona y cupos (plan 29); los puestos sin datos empiezan vacíos; el staff decide con la misma función que los jugadores ([plan 21](21-quimica-con-staff-y-manager.md), S2); la IA usa las mismas reglas y límites; todo efecto se ve.

## 1. Lista de tests

### Quién está en cada club (`packages/core/career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| Q1 | **El staff sigue a los hechos:** tras `staff.signed`, la Base de datos, el perfil de equipo y los puestos ven a la persona en su club nuevo | Sin movimientos: mismos bytes que hoy |
| Q2 | Quien queda libre sale sin equipo y sin puesto, y no aporta a nadie | Lo contrata otro club el mismo día |
| Q3 | Nadie ocupa un puesto de un club en el que no está, ni dos puestos (fast-check sobre secuencias de fichar, despedir, asignar y acabar contrato) | Se va el primero de tres analistas: los otros corren su plaza |

### Respuesta (`packages/core/market`, pura)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | **A igual resto, más sueldo o un puesto mejor nunca bajan la probabilidad de aceptar** (fast-check) | Mismo puesto en los dos clubes: sin puntos por el puesto |
| R2 | El sueldo justo sale del puesto ofrecido: un assistant pide más para ser head coach que para seguir de assistant | Director deportivo: su nivel es el del plan 30, P4 |
| R3 | Misma semilla, estado y oferta, misma respuesta. No hay más azar que el listón oculto del plan 17 | Fuera de ventana: el listón de la última que abrió |
| R4 | Las decisiones de los jugadores no cambian al compartir la función | Golden de respuestas de jugadores, idéntico |

### Límites (`packages/core/finance`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| L1 | Fichar o renovar no pasa del presupuesto (`over-budget`), del tope de la directiva (`over-wage-cap`) ni del de la liga (`league-rule`) (fast-check) | Justo el importe que queda |
| L2 | El staff no ocupa plaza de plantilla ni tiene sueldo mínimo de liga | Plantilla de 20 jugadores: se puede fichar staff |
| L3 | **Tope que baja:** nadie se va, no se puede fichar y solo se renueva si con el sueldo nuevo la suma ya cabe | Despedir libera su sueldo al momento |
| L4 | Una oferta sin responder reserva su buyout y su sueldo; al acabar, los libera | Oferta a un jugador y a un coach a la vez |

### Fichar y renovar (`packages/core/career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| F1 | Fichar a alguien libre funciona con la ventana abierta y cerrada ([D1](#7-decisiones-para-el-usuario)) | Tu equipo en un internacional: también |
| F2 | Pagar un buyout solo se puede en ventana; fuera, `window-closed`. El club no puede negarse; la persona sí | Contrato sin buyout: no se puede |
| F3 | Toda oferta lleva un puesto. **Cupo lleno:** quien lo ocupaba queda sin puesto, sigue en el club y sigue cobrando | Tres analistas: hay que elegir a cuál sustituye |
| F4 | Contratos de uno a tres años; el buyout se fija al firmar con el valor en el puesto ofrecido | Renovación: buyout nuevo |
| F5 | Renovar se puede siempre; ofrece el puesto que ya ocupa | Sin puesto: su rol conocido |
| F6 | El fichaje cuenta desde la siguiente serie | Fichado el día de tu serie, antes de jugarla |
| F7 | Al cerrar la ventana caducan los buyouts sin acuerdo | La persona dejó su club durante la negociación: la oferta acaba |

### Despedir y fin de contrato (`packages/core/career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | **Despedir al head coach a mitad de temporada:** cobra lo que diga [D2](#7-decisiones-para-el-usuario), libera su sueldo, lo deja libre y su puesto queda vacío | Sin presupuesto: `over-budget`; se le puede quitar del puesto |
| E2 | Un puesto vacío usa el valor base del [plan 29 §4](29-staff.md#4-qué-sistema-lee-cada-atributo). En el club del usuario nadie asciende solo | Club de la IA: asciende como en P8 |
| E3 | **Fin de contrato:** sin renovar, queda libre al abrir la offseason, como los jugadores | Se retira en ese cierre: no sale en el Mercado |
| E4 | **Oferta como jugador** (plan 53, S1–S6): si acepta, acaba su contrato de staff, su puesto queda vacío y se anulan sus ofertas de staff | Es de tu club: sin buyout |
| E5 | Si cambias de club, el staff y sus contratos se quedan, y tus ofertas abiertas siguen con el manager nuevo (plan 52, H3) | Despedido: la pestaña es solo de lectura |
| E6 | Comandos idempotentes por `expectedPosition`; cerrar y reabrir da lo mismo | Cerrar entre la oferta y la respuesta |

### IA y staff libre

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | La IA y la pantalla usan la misma función: con el perfil Estable elige lo que tu lista pone primero (plan 52, F1) | Empate: por id |
| A2 | Tras la offseason, ningún club de la IA tiene un puesto vacío que pueda pagar (plan 52, K5) | Nadie asequible: queda vacío |
| A3 | La IA renueva a quien ocupa un puesto y acaba contrato, si no tiene a alguien claramente mejor | No acepta: busca sustituto |
| A4 | La IA solo despide en la offseason, para meter a alguien claramente mejor dentro del tope (plan 52) | Sin presupuesto: no despide |
| A5 | La IA paga buyouts de staff solo como diga [D4](#7-decisiones-para-el-usuario), y la persona puede negarse | Tu head coach: aviso en Inicio si se va |
| B1 | La bolsa inicial sale de la semilla, con la regla de «Staff nuevo» del plan 16, y no toca ninguna partida ([D3](#7-decisiones-para-el-usuario)) | Contenido ficticio sin staff: sin bolsa |
| B2 | **Bandas de 10 temporadas** (grupo lento): menos de un 5 % de puestos vacíos tras cada offseason, sueldos del staff por debajo del 20 % de los de cada liga y saldos dentro de M1 del plan 30 | Se calibran al implementar |

### Carreras guardadas (`packages/persistence`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M1 | Una carrera antigua abre con los contratos de staff de #1613 y la bolsa generada desde su semilla, sin tocar sus hechos | Esquema v2; carrera en su tercera temporada |
| M2 | Los puestos que fijó el usuario se conservan | Puestos fijados antes de tener contratos |

### Pantalla (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | La pestaña «Staff» lista al staff con su nivel en el puesto elegido; cambiar de puesto cambia nivel y orden | Sin resultados: lo dice y ofrece «Limpiar filtros» |
| U2 | La ficha tiene la vista «Contrato» y las acciones según quién es | Acción no disponible: visible, desactivada y con su motivo |
| U3 | Al cambiar una cifra se ve cómo quedan fichajes y sueldos, y a quién sustituye | Dos motivos: el primero que da el núcleo |
| U4 | «Despedir» pide confirmación con el coste y el puesto que deja vacío | Persona sin puesto |
| U5 | Un puesto vacío de la pantalla Staff lleva a la pestaña filtrada por ese puesto | Sin club: no sale |
| U6 | Cabe a 1280×720, con teclado y lector, en ES y EN. E2E: despedir al head coach, fichar a otro y verlo en la siguiente serie | — |

## 2. Objetivo y alcance

Hoy el staff es fijo: puedes cambiarlo de puesto, pero no contratar ni despedir. Este plan le da contratos y un mercado con las piezas del de jugadores. No crea otra negociación, otro presupuesto ni otras ventanas.

| Entra | Queda fuera |
| --- | --- |
| Fichar, pagar el buyout, renovar y despedir | Personalidades propias del staff ([D5](#7-decisiones-para-el-usuario)) |
| Fin de contrato y staff libre | Peticiones del staff y poner en venta: solo tiene buyout |
| Pestaña «Staff» y vista «Contrato» en su ficha | Asignar puestos (#1441) |
| Regla única para el usuario y la IA | Instrucciones del director deportivo (#1621) |
| Bolsa de staff libre el primer año | Crear staff nuevo y retirarlo cada año (#1692, #1693) |

## Cómo se le explica al jugador

En Mercado > Staff buscas a quien te falta: eliges un puesto y ves quién lo haría mejor, cuánto vale y si está libre. Le ofreces un sueldo, unos años y un puesto, y te responde como un jugador, con lo que pesa a favor y en contra. Si trabaja en otro club, antes pagas su buyout. Su sueldo cuenta en el mismo tope que el de tus jugadores. Si despides a alguien, pagas una parte de su contrato y su puesto queda vacío hasta que pongas a otro.

| Dónde | Qué ve |
| --- | --- |
| Mercado > Staff | Lista con nivel en el puesto elegido, valor, contrato y estado |
| Ficha del staff > Contrato | Sueldo, fin, valor, buyout, tu oferta y su respuesta |
| Mercado > Negociaciones y Movimientos | Las mismas vistas, con jugadores y staff |
| Staff (#1441) | Quién ocupa cada puesto, fin de su contrato y «Ver candidatos» en los vacíos |
| Inicio | Aviso del staff que acaba contrato esta temporada y de quien se va |
| Guía | `docs/guia/staff.md` y `docs/guia/mercado.md` |

## 3. Diseño

### Cuándo se puede

| Acción | Con ventana | Sin ventana |
| --- | --- | --- |
| Fichar a alguien libre | Sí | Sí ([D1](#7-decisiones-para-el-usuario)) |
| Pagar un buyout | Sí | No |
| Renovar | Sí | Sí |
| Despedir | Sí | Sí ([D2](#7-decisiones-para-el-usuario)) |
| Cambiar de puesto | Siempre (plan 29) | Siempre |

El bloqueo de plantilla por un internacional sigue valiendo para los buyouts, como en los jugadores. No afecta al staff libre.

### Quién decide y cómo responde

El usuario decide, o su director deportivo dentro de sus instrucciones. El club de origen no decide nada, porque solo hay buyout. La persona usa la función del plan 17 (`decidePlayerOffer`), con hasta tres rondas y el mismo listón:

| Factor | En el staff |
| --- | --- |
| `money` | Sueldo frente al actual y al justo: valor en el puesto ofrecido × 35 % (la parte que fija #1609) |
| `ambition` | Nivel del equipo y opciones de título, igual |
| `minutes` | **El puesto.** Mejor que el suyo suma, igual no cuenta y peor resta. El orden es el del factor del puesto del [plan 30](30-finanzas.md#staff). Sin puesto, se compara con su rol conocido |
| `home` | Región e idioma. Sin plazas de importado |
| `loyalty` | Años en su club. Con #1778, también su confianza en el manager |
| `stability` | Años de contrato según su edad, igual |

- **Con contrato y al renovar:** responde al momento.
- **Libre, en ventana:** elige el siguiente día de mercado entre todas sus ofertas, como un jugador (D2 del Mercado).
- **Libre, sin ventana:** responde al momento, porque la IA solo ficha en ventana.
- **Años:** de uno a tres, como los jugadores.

### Dinero

- **Sueldos:** cuentan en el tope de la directiva y en el de la liga, si lo tiene. Un cambio de puesto no cambia el sueldo; el nuevo valor entra al renovar.
- **Buyout:** sale del presupuesto de fichajes de quien ficha y entra en el del club que lo pierde.
- **Despido:** sale del presupuesto de fichajes, como rescindir a un jugador.
- **Orden de magnitud** en la LEC: un head coach de nivel 78 vale unos 376.000 $, cobra unos 132.000 $ al año y, con dos años firmados, su buyout es de unos 564.000 $.

Con el contenido de hoy y ese 35 %, el staff de un club de liga top cuesta de unos 14.000 $ a 1,5 M$ al año (cálculo aproximado, por rol conocido). Llenar los seis puestos que empiezan vacíos con gente de nivel 66 cuesta unos 100.000 $ más en la LCK.

### Puestos vacíos

- **Tu club:** el puesto queda vacío, el sistema usa su valor base y lo dice en su desglose. El diálogo de despido ofrece «Elegir sustituto», que abre Staff.
- **Club de la IA:** si pierde a su head coach, asciende a alguien en el acto (P8). El resto lo cubre en la siguiente ventana.
- **IA entre splits:** solo cubre huecos. Despedir para mejorar, solo en la offseason.

### De dónde sale el staff

1. **Fin de contrato.** De los 193 contratos de staff con fecha conocida, segundas incluidas, 140 acaban en 2026 (datos de la rama de #1609, aún sin fusionar). El primer noviembre ya habrá mucha gente libre.
2. **Despidos** de cualquier club.
3. **Exjugadores y gente nueva** en cada cierre (#1692, #1693).
4. **Bolsa inicial** al crear la carrera, con la función de #1692 ([D3](#7-decisiones-para-el-usuario)). Hoy las 149 personas del contenido tienen club, así que sin bolsa no habría nadie libre, ni un solo psicólogo, hasta el primer cierre.

Los clubes de segunda entran con #1803, con las mismas funciones.

### Pantalla

```
MERCADO                          [ Jugadores | Staff | Negociaciones 2 | Movimientos ]

Ventana                  Fichajes        Sueldos            Puestos
Cerrada hasta el 5 mar   Quedan 1,4 M$   Margen 320.000 $   4 de 12

┌ Filtros ──────────┐  [Libre x]                                 Buscar [________]
│ Puesto            │  Persona        Rol conocido  Edad  Equipo  Nivel  Valor         Contrato
│ [ Head coach  v ] │  [foto] KR Boro Head coach     41   Libre    78    310–470 mil   -
│ Estado   Liga     │  [foto] ES Lume Assistant      33   Forge    74    210–320 mil   2027
│ Edad     Valor    │
└───────────────────┘
```

- **Nivel** es el del puesto elegido, no el del rol conocido. El tooltip dice qué atributos cuentan (plan 29) y lo compara con quien lo ocupa: «Tu head coach: 71».
- **Orden por defecto:** el del desglose que también usa la IA (hueco, nivel, coste y años).
- **Puestos:** 12 con el director deportivo; 11 hasta #1621.
- Reutiliza la tabla y la ficha de staff (#1440), los filtros y la cabecera del Mercado (#1884) y el formulario de oferta (#1886), que cambia «Traspaso» por «Puesto» y muestra el buyout fijo.

| La persona es | Acciones |
| --- | --- |
| De otro club | «Pagar el buyout y ofrecer» |
| Libre | «Ofrecer»; después, «Retirar la oferta» |
| Tuya | «Renovar» y «Despedir» |
| Exjugador que puede volver | Además, «Ofrecer contrato de jugador» (#1804, #1805) |

**Paradas (#1743):** «Mercado» añade tus puestos vacíos y tus contratos de staff que acaban. Una respuesta de staff cuenta como «Algo te toca». Un puesto vacío nunca bloquea «Continuar».

### Dónde se ve cada efecto

| Efecto | Valor | Línea |
| --- | --- | --- |
| Quién ocupa un puesto | Nivel en el puesto | La del sistema que mejora ([plan 29 §4](29-staff.md#4-qué-sistema-lee-cada-atributo)) |
| Puesto vacío | «Sin contratar» | «Sin head coach» en ese mismo desglose |
| Respuesta | Acepta, pide más o rechaza | «A favor: sería head coach» |
| Sueldo, buyout y despido | Dólares, antes de confirmar | Finanzas, con el nombre |
| Movimiento de la IA | Persona, clubes y puesto | «Tenía vacío el puesto de psicólogo» |

### Hechos y estado

| Hecho | Uso |
| --- | --- |
| `market.offerMade`, `market.offerAnswered` | Los del plan 17, con `staff` y `post` en lugar de `player` |
| `staff.signed` (nuevo) | `person`, `from` (o nadie), `to`, `post`, `fee` y contrato. No se usa `market.transferred`, que es de jugadores |
| `contract.renewed`, `contract.expired`, `contract.released` | Los del plan 17, con `staff` en lugar de `player` |
| `staff.assigned`, `staff.promoted` | Los de hoy, en el mismo bloque: siguen siendo la única fuente de los puestos |
| `finance.moved` | `buyout`, `sale` y `release`, con `staff` |

- **Estado:** contratos en #1613, ofertas en #1617 y personas nuevas en #1693. Quién está en cada club sale de los hechos, como los jugadores (#1880). `staffPositions` ya va por equipo; pasa a guardar también los clubes de la IA que contraten para un puesto distinto del rol conocido.
- **Al dejar un club,** sus puestos vuelven a repartirse con la regla de la IA, como hoy.
- **IA:** entre clubes de la IA solo deja hecho el cierre, no cada ronda. Son unas 320 firmas al año si los contratos duran dos; objetivo, 100 KB al año como máximo en `season-size.bench`.
- **`SIM_VERSION`:** el lado del usuario no la cambia, como los traspasos. La contratación de la IA cambia head coaches y va por la cadena `sim:` (#1765).

### Migración

Sin migración propia si #1613, #1617 y #1693 admiten staff desde el principio. Si alguno llega antes sin él, hará falta una, con el primer número libre: v21 y v22 están reservados para la cadena `sim:`. La bolsa de una carrera antigua se genera al abrirla y se guarda con el siguiente comando, como los managers de #1758.

### Orden de entrega

**El fin de contrato del staff no se activa hasta que la IA renueve y contrate (#1765).** Si no, los clubes de la IA se quedarían sin staff el primer noviembre. Fichar libres, pagar buyouts, renovar y despedir pueden salir antes para el usuario.

## 4. Encaje con otros issues

| Issue | Cómo encaja |
| --- | --- |
| [#1441](https://github.com/nbfrodri/riftlegends/issues/1441) Pantalla Staff | No cambia y puede salir ya. Allí se reparten los puestos; aquí se contrata. El paso 7 añade fin de contrato y «Ver candidatos» |
| [#1621](https://github.com/nbfrodri/riftlegends/issues/1621) Director deportivo | Se ficha aquí como cualquier puesto; nadie lo trae de rol conocido, así que manda su nivel. Negocia también staff, salvo su propio contrato |
| [#1765](https://github.com/nbfrodri/riftlegends/issues/1765) IA | Usa las funciones de los pasos 2 y 3. Se le suman renovar (A3) y [D4](#7-decisiones-para-el-usuario) |
| [#1778](https://github.com/nbfrodri/riftlegends/issues/1778) Confianza | Entra en `loyalty`, sin otra función. Hasta entonces solo cuentan los años en el club |
| [#1692](https://github.com/nbfrodri/riftlegends/issues/1692) y [#1693](https://github.com/nbfrodri/riftlegends/issues/1693) Staff nuevo | #1692 debe poder llamarse al crear la carrera |
| [#1804](https://github.com/nbfrodri/riftlegends/issues/1804) Vuelve a jugar | Reutiliza la salida del club del paso 4 (E4) |
| [#1617](https://github.com/nbfrodri/riftlegends/issues/1617) Ofertas | Sus ofertas deben admitir `player` o `staff` desde el principio |

## 5. Troceado

Propuesta; los issues se crean al aprobar el plan. Todos con milestone de la Fase 6.

| # | Issue | Área | Tests que lo cierran | Depende de |
| --- | --- | --- | --- | --- |
| 1 | `feat(career)`: staff follow their moves and free staff in every career view | `area:career` | Q1–Q3 | — |
| 2 | `feat(core)`: a staff member's answer to an offer for a post | `area:market` | R1–R4 | #1609 |
| 3 | `feat(core)`: staff contracts in the limits of each operation | `area:market` | L1–L4 | #1609 |
| 4 | `feat(career)`: hire, renew and sack staff | `area:career` | F1–F7, E1, E2, E5, E6, M1 (contratos), M2 | 1–3, #1612, #1613, #1617 |
| 5 | `feat(core)`: free staff when a career starts | `area:career` | B1, M1 (bolsa) | 1, #1692 |
| 6 | `feat(desktop)`: Staff tab in the market | `area:ui` | U1, U6 (tabla) | 4, #1881, #1884 |
| 7 | `feat(desktop)`: Contract view in the staff card | `area:ui` | U2–U6 | 6, #1441, #1885, #1886 |
| 8 | `feat(career)`: staff contracts end | `area:career` | E3 | 4, junto a #1765 |

E4 lo cierra #1804; A1–A5, #1765; B2, #1623 y #1766. Las consultas de staff se añaden a #1881.

## 6. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Mucha gestión: hasta 12 contratos | Contratos de hasta tres años, un solo aviso en Inicio y el director deportivo |
| Todos los clubes quieren a los mismos | Buyout, tope de sueldos y elección de la persona; B2 lo mide |
| El fichero crece: un año ya ocupa 58 de 64 MB | Solo cierres en la IA, #1750 y el bench semanal |
| La función compartida cambia las respuestas de los jugadores | R4 |
| Sueldos y atributos estimados | Marcados como estimados, como hoy |

## 7. Decisiones para el usuario

| # | Pregunta | Opciones | Recomendada y motivo |
| --- | --- | --- | --- |
| D1 | ¿Cuándo se puede fichar staff? | **a)** Libre, siempre; con contrato, solo en ventana. **b)** Solo en ventana, como los jugadores. **c)** Siempre, también pagando buyouts | **a.** Si despides a tu head coach en mitad de un split puedes sustituirlo, y nadie desmonta a un rival fuera de ventana |
| D2 | ¿Cuándo se despide y qué cuesta? | **a)** Siempre, por el sueldo de esta temporada. **b)** Siempre, por todos los años que le quedan. **c)** Solo en ventana, por el sueldo de esta temporada | **a.** Es el coste de rescindir a un jugador y permite cambiar de head coach cuando va mal |
| D3 | ¿Hay staff libre el primer año? | **a)** Sí, una bolsa inicial generada por región. **b)** No, hasta el primer cierre de temporada | **a.** Sin ella la pestaña empieza sin nadie libre y no podrías tener psicólogo ni coaches de posición en todo el primer año. Es gente inventada, como la que llega cada año |
| D4 | ¿Puede la IA pagar el buyout de tu staff? | **a)** Sí, en la offseason y como mucho uno por club. **b)** No: la IA solo contrata a gente libre, como dice hoy el plan 52. **c)** Sí, en cualquier ventana y sin límite | **a.** Son tus mismas reglas y renovar a tiempo gana sentido. El límite evita que cada offseason se mueva todo el staff |
| D5 | ¿El staff tiene personalidad al negociar? | **a)** No: todos pesan igual los factores. **b)** Sí, por semilla y visible en la ficha. **c)** Sí, estimada desde su historial | **a.** Las respuestas ya cambian por puesto, sueldo, región y años. Se puede añadir después sin rehacer nada |
