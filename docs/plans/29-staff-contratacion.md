# Plan 29, ampliación: contratar, despedir y pagar al staff

- **Estado:** aprobado por el usuario (22-12-2026), con las [decisiones de §7](#7-decisiones-del-usuario-22-12-2026); troceado en [§5](#5-troceado). Hechos #1938–#1941, #1943 y #1944; siguen #1942 y #1945. Issue [#1936](https://github.com/nbfrodri/riftlegends/issues/1936).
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
| R1 | **Más sueldo, o un puesto mejor a igual puntuación de dinero, nunca bajan la probabilidad de aceptar** (fast-check). «Igual puntuación de dinero» es estar igual de bien pagado para ese puesto, no cobrar los mismos dólares | Mismo puesto en los dos clubes: sin puntos por el puesto |
| R2 | El sueldo justo es el mayor de sus puestos: el ofrecido, los que ha ocupado con este contrato y su rol conocido. Un assistant pide más para ser head coach que para seguir de assistant, y un head coach no sale más barato de analista | Director deportivo: su nivel es el del plan 30, P4 |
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
| F1 | Fichar a alguien libre funciona con la ventana abierta y cerrada | Tu equipo en un internacional: también |
| F2 | Pagar un buyout solo se puede en ventana; fuera, `window-closed`. El club no puede negarse; la persona sí | Contrato sin buyout: no se puede |
| F3 | Toda oferta lleva un puesto. **Cupo lleno:** quien lo ocupaba queda sin puesto, sigue en el club y sigue cobrando | Tres analistas: hay que elegir a cuál sustituye |
| F4 | Contratos de uno a tres años; el buyout se fija al firmar con el valor en el puesto ofrecido | Renovación: buyout nuevo |
| F5 | Renovar se puede siempre; ofrece el puesto que ya ocupa | Sin puesto: su rol conocido. Un contrato que acaba esta temporada se renueva al menos por una más (#1618) |
| F6 | El fichaje cuenta desde la siguiente serie | Fichado el día de tu serie, antes de jugarla |
| F7 | Al cerrar la ventana caducan los buyouts sin acuerdo | La persona dejó su club durante la negociación: la oferta acaba |

### Despedir y fin de contrato (`packages/core/career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | **Despedir al head coach a mitad de temporada:** cuesta su sueldo de esta temporada, del presupuesto de fichajes; libera su sueldo, lo deja libre y su puesto queda vacío | Sin presupuesto: `over-budget`; se le puede quitar del puesto |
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
| A5 | La IA paga buyouts de staff solo en la offseason, y cada club pierde así como mucho a una persona por offseason (fast-check). La persona puede negarse | Dos clubes quieren a dos de los tuyos: solo se va una, con aviso en Inicio |
| B1 | La bolsa inicial sale de la semilla, con la regla de «Staff nuevo» del plan 16, y no toca ninguna partida | Contenido ficticio sin staff: sin bolsa |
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
| Fichar, pagar el buyout, renovar y despedir | Personalidades propias del staff, [por ahora](#7-decisiones-del-usuario-22-12-2026) |
| Fin de contrato y staff libre | Peticiones del staff y poner en venta: solo tiene buyout |
| Pestaña «Staff» y vista «Contrato» en su ficha | Asignar puestos (#1441) |
| Regla única para el usuario y la IA | Instrucciones del director deportivo (#1621) |
| Bolsa de staff libre el primer año | Crear staff nuevo y retirarlo cada año (#1692, #1693) |

## Cómo se le explica al jugador

En Mercado > Staff buscas a quien te falta: eliges un puesto y ves quién lo haría mejor, cuánto vale y si está libre. Le ofreces un sueldo, unos años y un puesto, y te responde como un jugador, con lo que pesa a favor y en contra. Si trabaja en otro club, antes pagas su buyout. Su sueldo cuenta en el mismo tope que el de tus jugadores. Si despides a alguien, pagas su sueldo de esta temporada y su puesto queda vacío hasta que pongas a otro.

| Dónde | Qué ve |
| --- | --- |
| Mercado > Staff | Lista con nivel en el puesto elegido, valor, contrato y estado |
| Ficha del staff > Contrato | Sueldo, fin, valor, buyout, tu oferta y su respuesta |
| Mercado > Negociaciones y Movimientos | Las mismas vistas, con jugadores y staff |
| Staff (#1441) | Quién ocupa cada puesto, fin de su contrato y «Ver candidatos» en los vacíos; al lado, «Encargar búsqueda» ([plan 58](58-busqueda-de-candidatos.md), #2119) |
| Inicio | Aviso del staff que acaba contrato esta temporada y de quien se va |
| Guía | `docs/guia/staff.md` y `docs/guia/mercado.md` |

## 3. Diseño

### Cuándo se puede

| Acción | Con ventana | Sin ventana |
| --- | --- | --- |
| Fichar a alguien libre | Sí | Sí |
| Pagar un buyout | Sí | No |
| Renovar | Sí | Sí |
| Despedir | Sí | Sí |
| Cambiar de puesto, sin cambiar el sueldo hasta renovar | Siempre (plan 29) | Siempre |

El bloqueo de plantilla por un internacional sigue valiendo para los buyouts, como en los jugadores. No afecta al staff libre.

### Quién decide y cómo responde

El usuario decide, o su director deportivo dentro de sus instrucciones. El club de origen no decide nada, porque solo hay buyout. La persona responde con `decideStaffOffer`, que comparte `answerOffer` con los jugadores (`decidePlayerOffer`, plan 17), con hasta tres rondas y el mismo listón. Su valor usa la liga de su club; si está libre, la del club que hace la oferta. Fuera de ventana, quien llama pasa la última que abrió:

| Factor | En el staff |
| --- | --- |
| `money` | Sueldo frente al actual y al justo: el mayor valor entre el puesto ofrecido, los que ha ocupado con este contrato y su rol conocido, × 35 % (la parte que fija #1609). Ejemplo: un head coach libre de nivel 78 en la LEC que pide 131.670 $ pide 158.004 $ de analista, no 63.202 $ |
| `ambition` | Nivel del equipo y opciones de título, igual |
| `minutes` | **El puesto.** Mejor que el suyo suma 4, igual no cuenta y peor resta 4 (provisional). Es poco a propósito: como el sueldo justo sube con el puesto, un ascenso atrae, pero cuesta más (R2). El orden es el del factor del puesto del [plan 30](30-finanzas.md#staff). Sin puesto, se compara con su rol conocido |
| `home` | Región e idioma. Sin plazas de importado |
| `loyalty` | Años en su club. Con #1778, también su confianza en el manager |
| `stability` | Años de contrato según su edad, igual |

- **Con contrato y al renovar:** responde al momento.
- **Libre, en ventana:** elige el siguiente día de mercado entre todas sus ofertas, como un jugador (D2 del Mercado).
- **Libre, sin ventana:** responde al momento, porque la IA solo ficha en ventana.
- **Años:** de uno a tres, como los jugadores.

### Dinero

- **Sueldos:** cuentan en el tope de la directiva y en el de la liga, si lo tiene. Un cambio de puesto no cambia el sueldo; el nuevo valor entra al renovar. Ascender a tu assistant es gratis hasta entonces, a propósito. Al renovar cuentan todos los puestos del contrato, así que bajarlo antes no lo abarata. Fichar a un head coach como analista para ascenderlo después tampoco ahorra: pide el sueldo de head coach.
- **Buyout:** sale del presupuesto de fichajes de quien ficha y entra en el del club que lo pierde.
- **Despido:** cuesta el sueldo de esta temporada, del presupuesto de fichajes, como rescindir a un jugador.
- **Límites:** las mismas funciones que los jugadores ([plan 30](30-finanzas.md#límites-de-cada-operación)).
- **Orden de magnitud** en la LEC: un head coach de nivel 78 vale unos 376.000 $, cobra unos 132.000 $ al año y, con dos años firmados, su buyout es de unos 564.000 $.

Con el contenido de hoy y ese 35 %, el staff de un club de liga top cuesta de unos 14.000 $ a 1,5 M$ al año (cálculo aproximado, por rol conocido). Llenar los siete puestos que empiezan vacíos con gente de nivel 66 cuesta unos 130.000 $ más en la LCK (unos 33.000 $ son del director deportivo).

### Puestos vacíos

- **Tu club:** el puesto queda vacío, el sistema usa su valor base y lo dice en su desglose. El diálogo de despido ofrece «Elegir sustituto», que abre Staff.
- **Club de la IA:** si pierde a su head coach, asciende a alguien en el acto (P8). El resto lo cubre en la siguiente ventana.
- **IA entre splits:** solo cubre huecos con gente libre. Pagar buyouts y despedir para mejorar, solo en la offseason.
- **Límite a la IA:** cada club pierde como mucho a una persona por offseason por un buyout de la IA. Vale para el tuyo y para los demás.

### De dónde sale el staff

1. **Fin de contrato.** De los 193 contratos de staff con fecha conocida, segundas incluidas, 140 acaban en 2026 (datos de la rama de #1609, aún sin fusionar). El primer noviembre ya habrá mucha gente libre.
2. **Despidos** de cualquier club.
3. **Exjugadores y gente nueva** en cada cierre (#1692, #1693).
4. **Bolsa inicial** al crear la carrera, con la función de #1692. Es gente inventada, como la que llega cada año. Hoy las 149 personas del contenido tienen club, así que sin bolsa no habría nadie libre, ni un solo psicólogo, hasta el primer cierre.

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
- **Puestos:** 12, con el director deportivo (#1621).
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
- **`SIM_VERSION`:** no sube, ni con el usuario ni con la IA (#1765), como los traspasos ([cuándo sube](05-rng-determinismo.md#cuándo-sube-sim_version); corregido el 26-12). Desde que el draft lea al head coach (#1442), volver a ver una serie usa el que el club tenía ese día.

### Migración

Los contratos no necesitan otra migración: #1613 ya guarda los del staff en la misma lista que los de los jugadores. Las ofertas de #1617 sí llevan su versión del esquema; la contratación no necesita una propia si #1617 y #1693 admiten staff desde el principio. Si alguno llega antes sin él, hará falta una, con el primer número libre. La bolsa de una carrera antigua se genera al abrirla y se guarda con el siguiente comando, como los managers de #1758.

### Hecho en #1941

Los comandos y hechos del usuario. Las mismas funciones (`offerStaffFrom`, en `staff-market.ts`, y `sackFrom`, en `staff-release.ts`) sirven para cualquier club; que la IA las use es #1765.

- **`staff.offer { staff, post, salary, years }`:** ficha, paga el buyout o renueva, según dónde esté la persona. No lleva importe: siempre se paga la cláusula justa. Para fichar hay que decir el puesto; al renovar no se dice, porque es el que ocupa. Sin cláusula en vigor, `wrong-action`.
- **`staff.release { staff }`:** despide. Con el contrato ya acabado no cuesta nada.
- **`market.withdraw`** también retira una oferta a alguien libre.
- **Alguien libre responde al momento** si la ventana del club que ofrece está cerrada y no tiene otra oferta esperando. Si no, compara todas el siguiente día de mercado.
- **Un acuerdo por ventana,** como los jugadores, y renovar no acorta el contrato: no se puede bajar un sueldo por pasos.
- **Tres rondas como mucho,** también si alguien libre ya está interesado: la cuarta oferta es `negotiation-over`. La regla está en `nextRound`, común a jugadores y staff.
- **Sueldo mínimo que acepta (provisional, se calibra en #1624):** el listón sube con lo bueno que es el club, así que rebaja como mucho unos 5 puntos de dinero (un 25 % de su sueldo de referencia), más o menos el margen oculto y los años ofrecidos. Nadie trabaja gratis. Por esa rebaja, renovar justo antes de despedir abarata el despido hasta un 25 %: se mira también en #1624.
- **Puestos:** antes de que alguien entre o salga, el club del usuario guarda los que tiene, para que nadie ascienda solo. El club que contrata, también si es de la IA, guarda los suyos con el puesto ofrecido.
- **Plaza de analista:** las plazas se mueven mientras una oferta espera. Al firmar ocupa la de la persona a la que iba a sustituir (`replaces`, en la oferta guardada) o, si ya no es analista, la primera libre. Si no queda ninguna, entra sin puesto: nadie más pierde el suyo.
- **Head coach de los títulos:** un club de la IA que pierde al suyo dice en un hecho quién lo sustituye, y al cambiar de club, o si te despiden, los puestos vuelven a la IA y se dice quién queda y qué puestos tenía cada uno. El palmarés y la Base de datos coinciden.
- **Puestos ocupados y años en el club:** no se guardan. Salen de los hechos del staff al abrir la carrera, así que no hace falta otro esquema.
- **Día:** `staff.signed`, `staff.assigned`, `staff.promoted`, `contract.renewed` y `contract.released` llevan su `day`, como `market.transferred`, porque el mercado también se mueve entre dos días con series.
- **Quien juega y es staff a la vez:** con contrato de jugador en vigor no se le ofrece, renueva ni despide como staff (`invalid-command`, `staff`). Si se va como staff, sale también de la plantilla.

Falta: la bolsa inicial (#1942) y el fin de contrato (#1945).

### Hecho en #1943

- **El puesto se elige encima de la tabla,** no en los filtros: cinco opciones con las caras de quien lo ocupa en tu club y un hueco por cada plaza vacía. Por eso la cabecera del Mercado no cambia ni cuenta los puestos.
- **Nivel** es el del puesto elegido, con la diferencia frente a quien lo perdería: el más flojo, o nadie si queda una plaza libre.
- **Orden al abrir:** nivel y, a igual nivel, el más barato. El del desglose de la IA llega con #1765.
- **Cláusula** tiene su columna: gris con el mercado cerrado y roja si no te llega, con lo que falta en el tooltip.
- **Equipo y liga** son sus logos, y el rol conocido, su icono, con el nombre en el tooltip.
- **Filtros:** los de los jugadores sin posición, «En venta», «Jóvenes» ni «Top nivel». Tu staff también sale en la lista.

### Hecho en #1944

- **Una sola vista «Contrato»** para jugadores y staff: la misma rueda, el mismo formulario y las mismas respuestas. Las consultas `market.outlook`, `market.opening`, `market.opinions` y `market.quote` admiten staff y usan las funciones que responden a la oferta. Siguen sin dar valores exactos ni el margen oculto.
- **«Puesto» ocupa el sitio de «Jugar» en la rueda** y el de «Para su club» en el formulario, con la cláusula fija debajo. Debajo del puesto sale a quién sustituye y la diferencia de nivel.
- **Puesto con el que se abre:** el elegido en la pestaña «Staff» o, si no, uno como el suyo. La siguiente ronda sigue con el de la última.
- **Alguien libre:** el botón dice si responde hoy o el siguiente día de mercado.
- **«Elegir sustituto»** está en la confirmación del despido y lleva a Staff sin despedir.
- **Pantalla Staff:** el año en que acaba cada contrato, bajo el nivel, y «Ver candidatos» en los puestos vacíos.
- **La serie no enseña al head coach:** el E2E comprueba en Staff que el nuevo ocupa el puesto al llegar a la siguiente serie.

### Orden de entrega

**El fin de contrato del staff no se activa hasta que la IA renueve y contrate (#1765).** Si no, los clubes de la IA se quedarían sin staff el primer noviembre. Fichar libres, pagar buyouts, renovar y despedir pueden salir antes para el usuario.

## 4. Encaje con otros issues

| Issue | Cómo encaja |
| --- | --- |
| [#1441](https://github.com/nbfrodri/riftlegends/issues/1441) Pantalla Staff | No cambia y puede salir ya. Allí se reparten los puestos; aquí se contrata. El paso 7 añade fin de contrato y «Ver candidatos» |
| [#1621](https://github.com/nbfrodri/riftlegends/issues/1621) Director deportivo | Se ficha aquí como cualquier puesto; nadie lo trae de rol conocido, así que manda su nivel. Negocia también staff, salvo su propio contrato |
| [#1765](https://github.com/nbfrodri/riftlegends/issues/1765) IA | Usa las funciones de los pasos 2 y 3. Se le suman renovar (A3) y los buyouts con su límite (A5) |
| [#1778](https://github.com/nbfrodri/riftlegends/issues/1778) Confianza | Entra en `loyalty`, sin otra función. Hasta entonces solo cuentan los años en el club |
| [#1692](https://github.com/nbfrodri/riftlegends/issues/1692) y [#1693](https://github.com/nbfrodri/riftlegends/issues/1693) Staff nuevo | #1692 debe poder llamarse al crear la carrera |
| [#1804](https://github.com/nbfrodri/riftlegends/issues/1804) Vuelve a jugar | Reutiliza la salida del club del paso 4 (E4) |
| [#1617](https://github.com/nbfrodri/riftlegends/issues/1617) Ofertas | Sus ofertas deben admitir `player` o `staff` desde el principio |

## 5. Troceado

Todos con milestone de la Fase 6.

| # | Issue | Área | Tests que lo cierran | Depende de |
| --- | --- | --- | --- | --- |
| 1 | [#1938](https://github.com/nbfrodri/riftlegends/issues/1938) `feat(career)`: staff follow their moves and free staff in every career view | `area:career` | Q1–Q3 | — |
| 2 | [#1939](https://github.com/nbfrodri/riftlegends/issues/1939) `feat(core)`: a staff member's answer to an offer for a post | `area:market` | R1–R4 | #1609 |
| 3 | [#1940](https://github.com/nbfrodri/riftlegends/issues/1940) `feat(core)`: staff contracts in the limits of each operation | `area:market` | L1–L4 | #1609 |
| 4 | [#1941](https://github.com/nbfrodri/riftlegends/issues/1941) `feat(career)`: hire, renew and sack staff | `area:career` | F1–F7, E1, E2, E5, E6, M1 (contratos), M2 | 1–3, #1612, #1613, #1617 |
| 5 | [#1942](https://github.com/nbfrodri/riftlegends/issues/1942) `feat(core)`: free staff when a career starts | `area:career` | B1, M1 (bolsa) | 1, #1692 |
| 6 | [#1943](https://github.com/nbfrodri/riftlegends/issues/1943) `feat(desktop)`: Staff tab in the market | `area:ui` | U1, U6 (tabla) | 4, #1881, #1884 |
| 7 | [#1944](https://github.com/nbfrodri/riftlegends/issues/1944) `feat(desktop)`: Contract view in the staff card | `area:ui` | U2–U6 | 6, #1441, #1885, #1886 |
| 8 | [#1945](https://github.com/nbfrodri/riftlegends/issues/1945) `feat(career)`: staff contracts end | `area:career` | E3 | 4, junto a #1765 |

E4 lo cierra #1804; A1–A5, #1765; B2, #1623 y #1766. Las consultas de staff están en #1881: `market.staff` da estado, contrato y valor, y `market.quote` y `market.negotiations` admiten staff. El nivel en cada puesto ya lo da `content.database`; el orden de la IA llega con #1765.

## 6. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Mucha gestión: hasta 12 contratos | Contratos de hasta tres años, un solo aviso en Inicio y el director deportivo |
| Todos los clubes quieren a los mismos | Buyout, tope de sueldos y elección de la persona; B2 lo mide |
| El fichero crece: un año ocupa 31 de 64 MB desde #1750 | Solo cierres en la IA y el bench semanal |
| La función compartida cambia las respuestas de los jugadores | R4 |
| Sueldos y atributos estimados | Marcados como estimados, como hoy |

## 7. Decisiones del usuario (22-12-2026)

| # | Pregunta | Decisión |
| --- | --- | --- |
| D1 | ¿Cuándo se puede fichar staff? | **Libres, siempre; con contrato, solo en ventana.** Así puedes sustituir a un head coach en mitad de un split, y nadie desmonta a un rival fuera de ventana |
| D2 | ¿Cuándo se despide y qué cuesta? | **Siempre, por el sueldo de esta temporada**, como rescindir a un jugador |
| D3 | ¿Hay staff libre el primer año? | **Sí, una bolsa inicial** generada por región |
| D4 | ¿Puede la IA pagar el buyout de tu staff? | **Sí, en la offseason y como mucho una persona por club que la pierde.** Cambia el plan 52, donde la IA solo contrataba a gente libre |

**Sin decidir por el usuario:** el staff no tiene personalidad al negociar, por ahora. Es el valor por defecto y se puede cambiar después sin rehacer nada.
