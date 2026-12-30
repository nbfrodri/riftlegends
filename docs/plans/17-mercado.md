# Plan 17, ampliación: pantalla del Mercado y sus acciones

- **Estado:** hecho (#1880–#1888); aprobado por el usuario (21-12-2026), con las [decisiones de §7](#7-decisiones-del-usuario-21-12-2026); troceado en [§4](#4-troceado).
- **Fase:** 6. Es la segunda parte del [plan 17](17-decisiones-de-jugadores.md), la que su cabecera deja «en otra sección»; va en fichero propio, como las ampliaciones de los planes 16, 21 y 29.
- **Depende de:** decisiones de los jugadores y ventanas ([plan 17](17-decisiones-de-jugadores.md)), dinero, valor y precio ([plan 30](30-finanzas.md)), paradas ([plan 14](14-carrera.md#avance-continuar-y-sus-paradas)) y Plantilla ([plan 15](15-plantilla.md)).
- **Bloquea:** [#1620](https://github.com/nbfrodri/riftlegends/issues/1620), [#1622](https://github.com/nbfrodri/riftlegends/issues/1622) y [#1743](https://github.com/nbfrodri/riftlegends/issues/1743).
- **Ya decidido y no se reabre:** filtros en panel lateral, chips y atajos (24-11); mercado con los jugadores reales y ficha grande al pulsar (29-11); tres rondas, listón fijo por ventana, ventanas y paradas (plan 17, P1–P9); presupuesto y topes duros, valor como rango, buyout calculado al firmar (plan 30, P1–P11); personalidad visible; movimientos de la IA con su motivo (plan 52, V2); peticiones en Inicio (plan 17, U3).

## 1. Lista de tests

### Consultas y plantillas (`packages/contracts`, `packages/core`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| Q1 | **La plantilla sigue a los hechos:** tras `market.transferred`, todas las vistas de la carrera (`content.database`, `team.profile`, draft y partidas) ven al jugador en su club nuevo | Sin movimientos: mismos bytes que hoy (goldens intactos) |
| Q2 | Un agente libre sale en `content.database` sin equipo ni liga, y no juega con nadie | Fichado después: vuelve a tener club |
| Q3 | `market.overview` da la ventana de tu liga (abierta o cerrada, y el día en que cierra o abre), lo que queda en cada número, el tamaño de plantilla y los importados con sus límites | Sin club (despedido): `null`; plantilla fija por un internacional: dice cuál |
| Q4 | `market.players` da por jugador estado, contrato, rango del valor y si está en venta, y nunca el valor exacto (R5 del plan 30) | Agente libre: sin contrato |
| Q5 | `market.players` valora a cada jugador una vez por estado de la carrera (por conteo, no por reloj) | Dos lecturas seguidas: ninguna valoración nueva |
| Q6 | **`market.quote` y el comando dicen lo mismo:** si la previsión no trae motivo, la oferta no se rechaza por límites; si lo trae, se rechaza con ese código (fast-check) | Justo el importe que queda |
| Q7 | `market.quote` no cambia el estado, no mueve ningún RNG y no revela el listón del jugador | Pedirla 100 veces |

### Poner en venta y rescindir (`packages/core/market`, `career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| K1 | `market.setListed` pone o quita a un jugador tuyo de la venta y deja `market.listed`; se puede hacer siempre | Jugador de otro club: `wrong-action`; sin cambio: `no-change` |
| K2 | **En venta nunca reduce las ofertas:** a igual resto, los clubes de la IA lo consideran igual o más (fast-check) | Nadie lo necesita: sin ofertas |
| K3 | Si sale del club, deja de estar en venta. Atender una petición de salir lo pone en venta (#1618) | Renueva: también se quita |
| K4 | `contract.release` solo dentro de una ventana (`window-closed`), cobra el sueldo de esta temporada ([D5](#7-decisiones-del-usuario-21-12-2026)), libera su sueldo y lo deja libre | Sin presupuesto: `over-budget`; bajo el mínimo: `roster-minimum`; plantilla fija por un internacional |
| K5 | La IA pone en venta y rescinde con las mismas funciones | K1–K3 del plan 52 siguen en verde |
| K6 | Cerrar y reabrir conserva quién está en venta | Carrera anterior: nadie en venta |

### Pantalla (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | La cabecera muestra ventana, fichajes, sueldos, plantilla e importados, y cambia al cerrar un acuerdo | Ventana cerrada: «Cerrada. Abre el 5 de marzo» |
| E2 | Sueldos por encima del tope: lo dice con palabras y con cuánto, no solo con color | Tope que bajó en pretemporada (P6 del plan 30) |
| J1 | La tabla de la carrera suma Valor y Contrato y lleva la bandera junto al nombre; ordenar por Valor usa el centro del rango | Agente libre: «Libre» en Equipo y sin fin de contrato |
| J2 | Filtros nuevos: fin de contrato y valor; atajos «Libres», «Fin de contrato» y «En venta». Sin fila «Estado» (24-12): repetía los atajos | Combinados sin resultado: lo dice y ofrece «Limpiar filtros» |
| J3 | Filtros, orden, búsqueda y fila se conservan al cerrar la ficha y al cambiar de vista | Se ficha al jugador de la fila: la fila cambia sin saltar arriba |
| J4 | En el Sandbox no hay cabecera, columnas nuevas, «Contrato» ni acciones | — |
| F1 | Ficha > Contrato: contrato con lo estimado marcado, precio, cláusula, personalidad y las seis cosas que le importan, a favor o en contra. El valor sigue en Perfil | Agente libre; jugador tuyo; contrato sin cláusula |
| F2 | Las acciones dependen de quién es: ajeno, libre, tuyo o con una oferta recibida ([tabla](#ficha--contrato)) | Despedido: solo lectura |
| F3 | Una acción no disponible sigue visible con su motivo: en #1885, como texto; con sus botones (#1886), desactivada y con el motivo para el lector | Dos motivos: el primero que da el núcleo |
| O1 | Al cambiar una cifra se ve cómo quedan los límites y la cláusula; si no se puede, «Ofrecer» se desactiva con el motivo | Respuesta de una cifra vieja que llega tarde: se descarta |
| O2 | «Ofrecer» se envía una vez aunque se pulse dos; mientras responde, el formulario queda bloqueado | Rechazo del núcleo: el error, y las cifras siguen puestas |
| O3 | Si piden más, la respuesta da la cifra y «Aceptar lo que pide» la ofrece; se ve la ronda («Ronda 2 de 3») | Tercera ronda: solo acepta o rechaza |
| O4 | «Pagar la cláusula» rellena el traspaso con la cláusula y avisa de que el jugador aún puede negarse (N2) | Agente libre: no sale. Único de su posición sin sustituto a tiempo: `roster-minimum` |
| O5 | Renovar usa el mismo formulario sin traspaso y funciona con la ventana cerrada | Sueldos por encima del tope: desactivado |
| O6 | A un agente libre: «Le interesa» o lo que pide, y el día en que decide; se puede retirar la oferta hasta entonces | Elige a otro: club y motivo |
| G1 | Negociaciones agrupa «Te toca responder», «Esperando respuesta» y «Cerradas en esta ventana»; la pestaña lleva el número de lo que te toca | Nada: explica cómo empezar una |
| G2 | Abrir una fila lleva a la ficha en «Contrato»; al cerrarla, el foco vuelve a la fila | La oferta caducó: la fila pasa a «Cerradas» |
| V1 | Movimientos: cada club de una liga con quien llega arriba, quien se va debajo y lo que gasta; al elegir a un jugador, su fecha, de, a, precio y motivo (diseño elegido el 26-12; antes, una línea por fichaje) | Ventana sin movimientos; fichaje sin coste; club con muchos movimientos |
| A1 | Todo se hace con teclado: tabla, vistas, ficha, formulario y respuesta; la respuesta se anuncia y Esc devuelve el foco | Lector: «entre 1,2 y 1,6 millones de dólares» |
| A2 | ES y EN sin claves sueltas; dinero con el formato de cada idioma | Cifras de 20.000 $ y de 10 M$ |
| A3 | A 1280×720, con la barra lateral desplegada, no hay scroll de página ni horizontal, y la ficha cabe entera; capturas de las tres vistas y de la ficha | Nombre de equipo largo en EN |
| A4 | E2E: filtrar libres, ofrecer, que pida más, subir la oferta, «Continuar» y ver al jugador en Plantilla; cerrar la app a mitad y seguir igual | — |

## 2. Objetivo y alcance

El Mercado pasa de lista de consulta a sitio donde se ficha, se renueva y se vende. Reutiliza la pantalla de hoy (tabla, filtros y ficha) y añade tres cosas: una **cabecera** con la ventana y tus límites, la vista **«Contrato»** en la ficha, donde se negocia, y dos vistas más, **Negociaciones** y **Movimientos**.

| Entra | Queda fuera |
| --- | --- |
| Cabecera, columnas, filtros de contrato y valor, y atajos | Reglas de decisión, dinero y ventanas (planes 17 y 30) |
| Ofrecer, renovar, pagar la cláusula, responder ofertas, poner en venta y rescindir | «Seguir» y pedir informes: llegan con el [plan 19](19-scouting.md) (#1637, #1638, #1641) |
| Consultas del núcleo que faltan y que la plantilla siga a los traspasos | Fichar staff (ampliación del plan 29) |
| Paradas del mercado: qué muestran (#1743) | Pantalla Finanzas y «Pedir más» (#1622) |
| | Cesiones, primas y traspasos con jugadores incluidos (planes 17 y 30) |

El Mercado del Sandbox (`/sandbox/mercado`) sigue como hoy, solo de consulta.

## Cómo se le explica al jugador

En el Mercado buscas jugadores, fichas agentes libres y negocias traspasos. Arriba ves si la ventana está abierta y hasta cuándo, lo que te queda para fichajes y para sueldos, y el tamaño de tu plantilla. Al abrir a un jugador, la vista «Contrato» dice cuánto vale, cuánto cobra y qué le importa, y desde ahí le haces una oferta: antes de enviarla ves cómo quedarían tus números. Tienes hasta tres rondas, y cada respuesta dice qué pesa a favor y en contra. Las ofertas que te llegan, las que esperan respuesta y los fichajes de los demás clubes tienen su propia vista.

| Dónde | Qué ve |
| --- | --- |
| Mercado, cabecera | Ventana, presupuesto de fichajes, margen de sueldos, plantilla e importados |
| Mercado > Jugadores | La lista de hoy con valor, fin de contrato y estado |
| Mercado > Negociaciones | Lo que te toca responder, lo que espera respuesta y lo cerrado |
| Mercado > Movimientos | Quién ficha a quién, por cuánto y por qué |
| Ficha > Contrato | Contrato, valor, personalidad, oferta y respuesta. Es la misma en Mercado, Plantilla, Base de datos y equipos |
| Guía | `docs/guia/mercado.md` |

## 3. Diseño

### Cabecera y Jugadores

```
MERCADO                                    [ Jugadores | Negociaciones 2 | Movimientos ]

Ventana                 Fichajes        Sueldos            Plantilla       Importados
Abierta hasta el 5 ene  Quedan 1,4 M$   Margen 320.000 $   7 (de 5 a 20)   1 de 2

┌ Filtros ─────────┐  [Libre x] [Mid x]                               Buscar [________]
│ Libres  En venta │  Jugador        Edad  Pos.  Equipo    Liga  Nivel  Valor       Contrato
│ Fin de contrato  │  [foto] KR Aro   22   Mid   Libre      -     81    0,9–1,2 M$   -
│ Jóvenes   Top    │  [foto] KR Nuri  24   Mid   Forge     LCK    84    1,6–2,1 M$   2027
│                  │  [foto] BR Teo   20   Mid   En venta  CBLOL  72    0,2–0,3 M$   2026
│ Posición  Edad   │  ...
│ Nivel   Valor    │
│ Contrato   Liga  │                                                    3 de 385 jugadores
└──────────────────┘
```

- Reutiliza `MarketScreen`, `DataTable`, `FilterPanel`, los chips y los iconos de estado de #1791. Las vistas van en `SegmentedControl`.
- **Ancho:** la tabla tiene unos 760 px y las columnas de hoy suman 740. La bandera pasa a la celda del jugador (como en la página de equipo), y Liga queda en su logo con el nombre en el tooltip. Así caben Valor y Contrato, sobre el papel; lo mide A3.
- El sueldo no es columna: va en la ficha.
- Tras el plan 19 (#1641), Nivel pasa a rango; no cambia nada más.

### Ficha > Contrato

Una vista más en la ficha grande de hoy, junto a Atributos y Estadísticas ([D1](#7-decisiones-del-usuario-21-12-2026)). No abre otro diálogo: la negociación ocurre dentro.

```
[ Perfil | Atributos | Estadísticas | Contrato ]
Chovy y T1            A favor   En contra
┌ rueda de seis cosas ──────────────────┐   Cobra al año
│ Dinero, Ganar, Jugar, Su región,      │   1,31 M$*
│ Su club y Años                        │   [2026][2027][2028][2029]
│ más ancha: le importa el doble        │   ─────────────────────────
│ hacia fuera, en verde: a favor        │   Su club pide    Cláusula
│ hacia dentro, en rojo: en contra      │   3,2–4,5 M$       5,61 M$*
│ en el centro: Leal                    │   [barra con lo que tienes]
└───────────────────────────────────────┘   Tienes 3,10 M$ para fichar
─────────────────────────────────────────────────────────────────────
                    Cláusula               Fichar
                    Te faltan 2,51 M$      Mercado abierto
```

Es la dirección «Lo que le importa», elegida por el usuario el 24-12 ([registro](../decisions/estilo-visual.md)). Al señalar una cuña, con el ratón o las flechas, el centro dice «En contra» y «bastante», y la columna derecha cambia al porqué. El formulario de la oferta (#1886) ocupa esa misma columna y los botones, la fila de abajo.

Tras responder, la columna derecha muestra la respuesta (desglose de #1620):

```
┌ Forge acepta. Nuri pide más                                 Ronda 2 de 3 ┐
│ Pide 520.000 $ al año                                                    │
│ A favor     Equipo candidato a Worlds        [=======   ]                │
│             Su misma región                  [====      ]                │
│ En contra   Sueldo bajo para lo que vale     [=====     ]                │
│ [ Aceptar lo que pide ]   [ Cambiar la oferta ]   [ Dejarlo ]            │
└──────────────────────────────────────────────────────────────────────────┘
```

| El jugador es | Acciones |
| --- | --- |
| De otro club | «Ofrecer» y «Pagar la cláusula» |
| Agente libre | «Ofrecer», sin traspaso; después, «Retirar la oferta» |
| Tuyo | «Renovar», «Poner en venta» o «Quitar de la venta», y «Rescindir» (con confirmación que dice el coste) |
| Tuyo, con una oferta recibida | «Rechazar», «Negociar» y «Vender», con lo que opina el jugador (plan 17, U2) |

- **Precio y cláusula:** antes de ofertar, el precio es aproximado, porque sale del valor real y una cifra exacta lo revelaría (R5 del plan 30). La cifra exacta la da el club al responder. La cláusula (`buyout` en el código y «Buyout» en inglés) se ve exacta; la de un contrato nuevo, aproximada hasta firmar.
- **Valores iniciales:** sueldo, el actual (libre: el mínimo de la liga); traspaso, el centro del precio; dos años. Se ofrecen de 1 a 3 años, los que tienen múltiplo en el plan 30 §8.2.
- **Cierre:** tras tres rondas sin acuerdo, la negociación acaba hasta que abra la siguiente ventana: el listón no cambia dentro de una (P4).
- **Con director deportivo** (#1621), «Que negocie el director» va junto a «Volver» y el envío de la oferta, con sus instrucciones ([plan 30](30-finanzas.md#hecho-en-1621)).

### Negociaciones y Movimientos

```
Te toca responder
  Jugador            Su club             Tú               El jugador
  Aro Mid            Shoal: 1,1 M$       ¿Lo vendes?      Se iría por 300.000 $     Hasta el 24 nov
Esperan respuesta
  Kane Top           Está libre          Ofreces 230.000  Le interesa               Elige el 24 nov
Cerradas en esta ventana
  Lys ADC            Forge               Ofreciste        Eligió a Forge            18 nov

Movimientos: LCK
  Gen.G    + 2 llegan    - 1 se va    Gasta 1,3 M$     (caras; el nombre, en el tooltip)
  Pie: Lys, ADC. De: libre. A: Forge. 18 nov. Sin coste. Necesitaban un ADC
```

### Cuándo responden

Según [D2](#7-decisiones-del-usuario-21-12-2026). El orden del día de apertura tiene que quedar así, o el usuario perdería a los libres antes de poder ofertar:

1. Acaban los contratos (R5).
2. Parada «Mercado»: el usuario puede ofrecer.
3. Con «Continuar», ofertan los clubes de la IA.
4. Los agentes libres eligen entre todas sus ofertas.

Los pasos 3 y 4 se repiten cada 7 días y el día del cierre (W4).

### Paradas (#1743)

Qué para y cuándo sale de `season.overview.stops` (#1741). La pantalla de cada una, en [«Hecho en #1743»](#hecho-en-1743):

| Parada | Qué muestra | Botones |
| --- | --- | --- |
| Mercado (al abrir) | Los mejores libres de tu región, tus contratos que acaban, tus dos números y tus puestos de staff vacíos | «Ir al Mercado», «Ver contratos», «Cerrar» |
| Algo te toca | Una línea por oferta, respuesta o elección; pulsarla abre la ficha en «Contrato» | «Ir al Mercado», «Cerrar» |
| Último día | Negociaciones abiertas y tus cinco titulares si falta alguno | «Ir al Mercado» o «Buscar en el mercado» si falta alguien, «Cerrar» |

Varias cosas del mismo día van en un solo diálogo, como los veredictos de la directiva. Con una posición sin nadie, «Continuar» se desactiva el último día y dice cuál (P9): el mínimo de todas las ligas son los cinco titulares.

### Estados

| Estado | Qué se ve |
| --- | --- |
| Cargando | Título, vistas y filtros en su sitio; «Cargando» en la tabla |
| Error de una consulta | El mensaje del núcleo en su zona, sin reintentos (#1747); el resto sigue |
| Ventana cerrada | La lista se consulta igual; ofrecer, pagar la cláusula y rescindir desactivados con la fecha de apertura; renovar y poner en venta, activos |
| Plantilla fija por un internacional | Igual que cerrada, con el motivo: «Tu plantilla está fija hasta que acabes el MSI» |
| Sin club | Solo lectura |
| Serie en juego | Las secciones ya están bloqueadas (#816) |
| El estado cambió | El jugador ya fichó por otro: lo dice y vuelve a pedir los datos |
| App cerrada a mitad | Lo enviado se conserva; las cifras sin enviar, no |

### Datos

| Vista | Consulta o comando | Quién lo entrega |
| --- | --- | --- |
| Lista base y ficha | `content.database`, consultas de estadísticas | Existe. Plantilla al día y agentes libres: paso 1 |
| Cabecera | `market.overview` | Paso 2, sobre #1610, #1611 y #1740 |
| Valor, contrato y estado | `market.players` y `market.staff` | Paso 2, sobre #1608, #1609, #1675 y #1676 |
| Previsión de la oferta | `market.quote` | Paso 2, sobre #1611 |
| Ofertar y responder | `market.offer`, `market.withdraw` y `market.answer` | Existe (#1617) |
| Negociaciones | `market.negotiations`; las que acabaron, `market.closed` | Existe (#1617, #1887) |
| Peticiones | `career.overview` | Existe (#1618). Salen en Inicio (#1620) |
| Venta y rescisión | `market.setListed`, `contract.release` | Pasos 3 y 4 |
| Lo que le importa y qué se puede hacer | `market.outlook` | Existe (#1885) |
| Lo que opina de las ofertas en curso y de lo que pide | `market.opinions` | Existe (#1620) |
| Movimientos | `market.moves`, desde los hechos de la ventana | Existe (#1888) |

El renderer no repite ninguna regla: los límites y sus motivos vienen del núcleo.

**Datos guardados.** Las pantallas no guardan nada. En el estado entran la plantilla de cada club (paso 1) y quién está en venta (paso 3), además de los contratos y ofertas que ya prevén #1613 y #1617. Hechos nuevos: `market.listed { player, listed }` y `contract.released { player o staff, team }` (existe desde #1941; el coste va en `finance.moved`, tipo `release`). Sin cambio de `SIM_VERSION`.

#### Hecho en #1881

- **Consultas:** `market.overview`, `market.players`, `market.quote` y `market.negotiations`, más `market.staff` para la pestaña de staff ([plan 29](29-staff-contratacion.md)). `market.quote` admite lo mismo que `market.offer` o `staff.offer`.
- **Una sola regla:** la previsión y el comando preparan la oferta con la misma función (`draftOffer` y `draftStaffOffer`). Lo que «te quedaría» y el motivo del rechazo salen de la misma cuenta (`limitsAfter`).
- **Como rango:** el valor, el precio y el buyout de un contrato nuevo. El precio y ese buyout se calculan desde el rango, así que no dicen más que él. El buyout de un contrato firmado o estimado es exacto (decisión del usuario del 23-12). El valor es el que usa el mercado, con el pico propio neutro.
- **Una valoración por persona** y estado de la carrera. Las medianas de edad por posición se calculan una vez por carrera y año.
- **Límites:** cuentan lo que reservan las ofertas sin responder, también en el tamaño de la plantilla.
- **Una oferta es «acordada»** si la negociación guardada lleva `signed`, que se escribe al cerrar el trato. No hay migración: un trato cerrado antes de #1881 sale como «cerrado» hasta la ventana siguiente.
- **Una oferta es «cerrada»** si la rechazaron sin pedir más, aunque queden rondas. La que pide más te toca mientras se pueda seguir.
- El día, el motivo y las ofertas caducadas de «Cerradas» salen de los hechos ([#1887](#hecho-en-1887-y-1888)).

#### Hecho en #1882 y #1883

- **Comandos:** `market.setListed` y `contract.release`. Los botones van en Plantilla y en la ficha (#1885).
- **Para cualquier club:** `setListedFrom` y `releaseFrom` reciben el club, así que la IA usa las mismas (K5). La IA valora más a quien está en venta (K2) desde #1619.
- **En venta:** se puede con la ventana cerrada. Se quita al vender, rescindir, acabar el contrato o renovar, sea del club que sea. La prórroga automática de un año no la quita. Si el usuario deja el club, sus jugadores siguen en venta. Poner en venta a quien pide salir atiende su petición.
- **Promesa rota:** quitarlo de la venta en la misma ventana en que se atendió su petición cuenta como rechazarla: pierde lo ganado, se lo toma igual de mal y no vuelve a pedirlo en esa ventana. Da igual si se le puso en venta con el botón o respondiendo. No la rompen venderlo, rescindir, renovar ni quitarlo en una ventana posterior. Sin campo nuevo: la petición de salir atendida guarda la ventana en que se atendió.
- **Rescindir:** mira, en este orden, que sea tuyo y nadie haya pagado su cláusula (N2), la ventana, la plantilla y el dinero. `roster-minimum` salta bajo el mínimo de la liga (`by`) o si nadie más juega en su posición (`role`), porque sin ella no se puede jugar el día. Quien se va por una cláusula ya pagada no cuenta como plantilla. Vender o perder por cláusula al único de una posición sigue la regla de N2 (24-12): solo con tiempo y a quién fichar. Si quien le sustituye como titular es un importado que pasa de las plazas, `league-rule` con `importSlots` (D6). Con el contrato ya acabado no cuesta nada.
- **Al quedar libre:** caducan las ofertas de otros clubes por él. Su club puede volver a ficharlo, con las rondas que le quedaran en esa ventana.

#### Hecho en #1884 y #1677

- **Diseño:** el elegido por el usuario el 24-12 ([registro](../decisions/estilo-visual.md)). Cuatro cajas sobre la tabla: ventana, para fichar, para sueldos y plantilla con importados.
- **Fecha de cierre:** la barra lateral enseña el siguiente día que se juega. Si la ventana cierra antes, la cabecera dice «cierra al continuar» y no una fecha que ya parece pasada. Igual al abrir: «Abre al continuar».
- **Sin fila «Estado»** en los filtros: el usuario aprobó las capturas quitándola, porque repetía «Libres» y «En venta». Esos dos atajos se sustituyen entre sí.
- **Plantilla fija** por un internacional sustituye a «Abierto»: no se puede fichar aunque la ventana lo esté.
- **Contrato** es el año en que acaba, en amarillo si es este. **Liga** queda en su logo y la bandera va junto al nombre. La tabla cabe en una ventana de 1280 px sin scroll horizontal.
- **Valor en la ficha:** sale en todas las fichas de jugador y de staff de la carrera, no solo en el Mercado. Quién lo estima y por qué, con `market.appraisal` ([plan 30 §8.2](30-finanzas.md#rango-que-ve-el-usuario)).
- El precio y la cláusula van en la vista «Contrato» ([#1885](#hecho-en-1885)). **Falta:** «Cambiar de vista» de J3 se comprueba en #1887, que trae la segunda vista.

#### Hecho en #1885

- **Consulta `market.outlook`** `{ player }`: cómo ve al club del usuario y qué se puede hacer con él. Sin hechos, sin migración y sin tocar `SIM_VERSION`. `null` sin club.
- **Una sola fórmula:** las seis razones salen de `playerComponents`, la misma que decide una oferta. La rescisión comparte `draftRelease` con su comando, y los motivos salen de `draftOffer`.
- **Condiciones de referencia:** su sueldo de ahora y los años que le quedan, dos como mínimo. El año de más no cuenta en «Dinero», que solo mira el sueldo. De un agente libre, el dinero y los años dicen «Depende».
- **Reglas del mercado con la IA (#1619, #1742):** los motivos incluyen dejar a un club sin nadie en una posición y las plazas de importado. «Vender» dice si algún club podría comprarle hoy.
- **Plaza de importado:** solo se avisa si sería titular, como en la oferta y en la cabecera. Si jugaría en lugar de otro importado, no gasta otra plaza y se dice así. En ámbar, solo si la oferta se rechaza por eso.
- **«Jugar» compara el nivel**, no quién sería titular: eso lo decide hoy el orden del contenido. [#1705](https://github.com/nbfrodri/riftlegends/issues/1705) une las dos cosas cuando el club elija a sus titulares.
- **Lo que no dice:** el listón, el margen, los puntos ni el total. Cada razón es un paso de tres («un poco», «bastante», «mucho»).
- **Lo oculto, estimado (\*):** el dinero se calcula desde el rango de su valor que ya se ve. De un jugador ajeno no se cuenta cómo le trata su club. Si su personalidad es estimada, también lo es lo que le importa el doble.
- **Años en su club:** «Su club» cuenta también los reales, con un tope ([#2052](17-decisiones-de-jugadores.md#4-troceado)). La frase dice todos y, si pasan del tope, cuántos cuentan: «Lleva 13 temporadas en T1. Para su apego cuentan 5.».
- **La rueda** comparte marco, geometría y teclado con la de la ficha (#2002).
- **Los botones** llegan en [#1886](#hecho-en-1886) y la oferta recibida, en [#1620](#hecho-en-1620).

#### Hecho en #1620

- **Consulta `market.opinions`** `{ player }`: qué contesta a cada oferta recibida y a la última tuya, con sus seis razones en pasos, y por qué pide algo. Dice también si un no le enfadaría y si se le puede vender. Usa las mismas funciones que responden a los comandos. Sin hechos, sin migración y sin tocar `SIM_VERSION`.
- **No enseña** los puntos, el listón ni lo máximo que pagaría el comprador.
- **«Contrato»** pasa a ser de lo que espera respuesta: oferta recibida, respuesta a la tuya o petición. Los sueldos van con todas las cifras; los traspasos, en M$.
- **«Pedir más»** avisa antes de enviar de lo que pasa si pueden pagarlo: se vende hoy, se va si también le pagan lo que pide, ya no podría pedir más o dirá que no. Lo decide la consulta (`raise`), con su respuesta en la ronda siguiente. Con la cláusula pagada, «Rechazar» y «Pedir más» quedan desactivados con el motivo.
- **La cifra que piden es la de hoy.** Se calcula otra vez en cada consulta, también en `market.negotiations`: su club ficha mientras el usuario lo piensa y la del día de la respuesta puede no bastar. Si ya no vendría, no hay cifra ni aviso. La del staff sigue siendo la guardada. `met` dice si con ella firma, elige más tarde (agente libre) o falta preguntarle.
- **Inicio:** ofertas, respuestas y peticiones van en la lista de avisos, por fecha límite. Varios clubes por el mismo jugador son un aviso, con la oferta más alta; las peticiones iguales del mismo día, también, y ese abre Plantilla ([plan 56](56-correo-del-manager.md#hecho-en-2121)). El aviso entero es el botón, abre la ficha en «Contrato» y recupera el foco al cerrarla; si ya no está, lo recibe el título.
- **Afición:** solo la popularidad del jugador. Ninguna consulta estima lo que perdería el club.
- **Límite:** en la tercera ronda, el no de su club se deduce de su precio de hoy, porque el estado no guarda la respuesta. Si ya no está en ese club, no se dice nada de él.

#### Hecho en #1886

- **Diseño elegido** por el usuario (26-12): la rueda aprobada se queda y cambia con la oferta, y cada barra va rayada en rojo desde donde no se puede pagar ([registro](../decisions/estilo-visual.md)).
- **Un solo formulario** para la primera oferta, otra ronda, renovar y la cláusula. Lo abren los botones de «Contrato», «Cambiar la oferta» y la petición de renovar.
- **Consulta `market.opening`** `{ player }`: con qué cifras se abre, en qué ronda, cuántos años como mínimo y su sueldo normal. Desde la segunda ronda, lo que pidieron.
- **`market.quote`** da también cómo vería él la oferta, solo con lo que el usuario puede saber, y lo reservado aparte de lo firmado. Nunca dice si aceptaría.
- **Una pregunta a la vez:** mientras se mueve una cifra, el núcleo contesta de una en una y la última gana. Lo que queda de cada límite se calcula en pantalla y va con el dedo; el núcleo vuelve a comprobarlo todo al enviar.
- **Cifras escritas:** enteras o en millones, en la moneda elegida. Enter toma la cifra y otro Enter envía. Lo que no es una cifra deja la anterior.
- **Cifras exactas:** escrita en millones o movida en la barra, la cifra que se lee como lo pedido, la cláusula o tu límite es esa y no la redondeada. Escrita entera, vale tal cual. «Pide …» vuelve a poner lo pedido.
- **Quitar de la venta:** `market.outlook` dice en `sell.breaks` si rompe la promesa hecha en esa ventana, y el botón lo avisa.
- **Inicio:** quien sigue un año más y además pide algo sale en un solo aviso.
- **Rescindir** se confirma en el mismo sitio, con su coste.
- **Prórroga del único de su posición:** un año con el mismo sueldo, también en los clubes de la IA. `market.extended` guarda a quién le pasó, sin migración: falta en los ficheros anteriores.
- **Sin interruptor:** desaparece `userAnswersPlayers`. Los jugadores piden, los contratos acaban y la IA ficha en todas las carreras, también en las ya empezadas.

#### Hecho en #1743

- **Un diálogo para todo lo del día**, sobre Inicio, después del sorteo, la directiva y la plaza de Worlds y antes de tu serie. Arriba, los días que quedan y la fecha de cierre, o «Cierra hoy».
- **Qué pasa si no haces nada** va junto a cada grupo: una oferta se pierde, una petición cuenta como un no, y lo que no se cierre el último día se pierde. Las filas son las de «Negociaciones» y abren la ficha encima del diálogo; al cerrarla, la fila ya dice cómo quedó.
- **«Los mejores libres de tu región»** son quienes no ocuparían plaza de importado.
- **Falta alguien el último día:** los cinco titulares con el hueco en rojo. `lastDay` lleva `blocked` si no esperas respuesta de nadie que lo cubra; entonces «Continuar» y «Un día» se desactivan con el motivo. Si alguien puede llegar esa noche, no se desactivan, y el núcleo rechaza el día si al final no llega.
- **Sale solo:** con «Continuar» desactivado, el diálogo se abre al llegar a Inicio. Así lo ve quien acepta un club sin alguien en una posición el día en que cierra su mercado, o reabre ahí la carrera.
- **Mercado:** la cabecera dice los días que quedan, «cierra hoy» y qué posición falta. «Buscar en el mercado» lo abre filtrado por ella.
- **No se guarda nada:** lo ya contado vive en la sesión, así que al reabrir la carrera una parada de ese día sale otra vez.

#### Hecho en #1887 y #1888

- **Diseños elegidos** por el usuario (26-12): «los tres síes» en Negociaciones y «quién se refuerza» en Movimientos ([registro](../decisions/estilo-visual.md)). Ninguna de las dos negocia: una fila abre la ficha en «Contrato».
- **No repite** las peticiones de renovar o de irse, que siguen en los avisos de Inicio.
- **Consultas nuevas:** `market.closed`, con el día y el motivo de cada negociación tuya que acabó, también las caducadas, y `market.moves`, con lo que cambió de club en la última ventana de cada liga. Lo que dice cada jugador de las ofertas abiertas sale de `market.opinions`.
- **Se leen los hechos, no el estado,** y solo desde que abrió la ventana: el coste no crece con la carrera. Sin migración y sin tocar `SIM_VERSION`.
- **Día en los hechos:** `market.offerMade` y `market.offerAnswered` llevan `day`, opcional. Los anteriores no lo tienen y la fila sale sin fecha.
- **Motivo de un fichaje:** el que más pesó en la decisión de la IA, en una línea. No da los puntos.
- **Tu turno también caduca:** cuando te piden más, la consulta dice hasta qué día puedes contestar (el cierre de la primera de las dos ventanas). Inicio lo enseña y lo ordena por ese día. Al renovar no hay prisa.
- **La cláusula que otro club paga** por un jugador tuyo va en «Esperan respuesta»: decide él.
- **Si cambias de club con la ventana abierta,** Negociaciones empieza de cero en el nuevo. En Movimientos, «Tu oferta» sigue siendo solo lo que ofreciste tú, en el club en que estabas.
- **Cada uno con su cifra:** la fila cerrada guarda lo último que pidió el club y lo último que pidió el jugador. «Lo vendiste» sale solo si se fue; si aceptaste y se quedó, «Aceptaste». Si lo renovaste o rescindiste con una oferta sin responder, lo dice.
- **Ningún plazo sale en pasado:** la barra lateral enseña el próximo día que se juega y el mercado puede ir por detrás. Un plazo anterior dice «Antes de continuar» o «Elige al continuar», también en Inicio y en la ficha.

### Paridad con la IA

| Acción | IA |
| --- | --- |
| Ofertar, responder, renovar | Mismas funciones (#1619, #1763) |
| Poner en venta y rescindir | Mismas funciones (K5); la IA rescinde solo para cumplir límites (plan 52) |
| Elección del agente libre | Compara todas las ofertas sin saber cuál es del usuario |
| Previsión de límites | La IA pasa por los mismos límites (L5) |

### Dónde se ve cada efecto

| Efecto | Valor | Línea |
| --- | --- | --- |
| Respuesta del jugador | «Acepta», «Pide 520.000 $» o «Rechaza» | «A favor» y «En contra» con barra |
| Respuesta del club | Precio que pide | «Le quedan dos años de contrato» |
| Límites | Lo que queda en cada número | Motivo del botón desactivado |
| En venta | Etiqueta en la tabla y en la ficha | «Está en venta» en el motivo de la oferta que llega |
| Rescindir | Coste antes de confirmar | Gasto «Rescisión» en Finanzas |

### Teclado, lector e idiomas

- La tabla ya se mueve con flechas y abre con Enter. En el formulario, Enter ofrece si se puede. El foco pasa al título de la respuesta, que se anuncia.
- Los botones desactivados conservan el foco y su motivo (`aria-disabled`), como en la barra lateral.
- Campos de dinero: texto numérico, como la semilla del Torneo, con el formato del idioma. Formato con `Intl`: «1,2 M$» y «$1.2M».
- Todos los textos van en los catálogos ES y EN. Sin signos, sin punto medio y sin flechas en botones.

## 4. Troceado

Todos con `type:task` y milestone «Fase 6 — Jugadores, mercado y temporadas».

| # | Issue | Área | Tests que lo cierran | Depende de | ¿Ya? |
| --- | --- | --- | --- | --- | --- |
| 1 | [#1880](https://github.com/nbfrodri/riftlegends/issues/1880) `feat(career)`: rosters follow transfers and free agents in every career view | `area:career` | Q1, Q2 | — | **Sí**, con hechos sintéticos, como #1716. Coordinar con #1800 |
| 2 | [#1881](https://github.com/nbfrodri/riftlegends/issues/1881) `feat(core)`: market overview, players, quote and negotiations queries | `area:market` | Q3–Q7 | 1, #1609, #1611, #1617, #1618, #1676, #1740 | No |
| 3 | [#1882](https://github.com/nbfrodri/riftlegends/issues/1882) `feat(career)`: list a player for sale | `area:market` | K1–K3, K6 y venta en K5 | #1617, #1619 | No |
| 4 | [#1883](https://github.com/nbfrodri/riftlegends/issues/1883) `feat(career)`: release a contract inside a window | `area:market` | K4 y rescisión en K5 | #1611, #1617, #1740 | No |
| 5 | [#1884](https://github.com/nbfrodri/riftlegends/issues/1884) `feat(desktop)`: market header, contract and value columns, status filters | `area:ui` | E1, E2, J1–J4 | 2, #1677 | No |
| 6 | [#1885](https://github.com/nbfrodri/riftlegends/issues/1885) `feat(desktop)`: Contract view in the player card | `area:ui` | F1–F3 | 2 | No |
| 7 | [#1886](https://github.com/nbfrodri/riftlegends/issues/1886) `feat(desktop)`: offer, renew and buyout form with its limits | `area:ui` | O1–O6, A1, A2, A4; U3 del [plan 30](30-finanzas.md) | 6, #1616, #1617, #1620 | No |
| 8 | [#1887](https://github.com/nbfrodri/riftlegends/issues/1887) `feat(desktop)`: negotiations view in the market | `area:ui` | G1, G2 | 5, 7, #1620 | No |
| 9 | [#1888](https://github.com/nbfrodri/riftlegends/issues/1888) `feat(desktop)`: moves view in the market | `area:ui` | V1 | 5, #1716, #1763 | No |

«N jugadores» de la cabecera cuenta a los fichados y, aparte, a los reservados por ofertas sin respuesta.

A3 (ancho y capturas) entra en cada paso de interfaz. Los botones de venta y rescisión van en Plantilla ([plan 15](15-plantilla.md#4-troceado), paso 2).

**Issues que ya existen y se ajustan:**

| Issue | Cambio |
| --- | --- |
| #1620 | Desglose de la respuesta, oferta recibida (dentro de «Contrato») y peticiones en Inicio. Tras el paso 6 |
| #1622 | «Ofrecer» desactivado con motivo (U3 del plan 30) pasa al paso 7. Le quedan Finanzas, reunión e instrucciones |
| #1677 | Rango en fichas; su columna, precio y buyout del Mercado se hacen con los pasos 5 y 6 |
| #1742 y #1743 | El orden del día de apertura de §3. #1743, tras el paso 7 |
| #1609, #1611 y #1705 | La cuenta de importados según D6 |

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| La tabla no cabe con dos columnas más | A3 lo mide; si falta sitio, Edad y Posición se estrechan antes de quitar nada |
| Lista lenta con segundas divisiones y agentes libres reales (más de 1.700 jugadores) | Tabla ya virtualizada, Q5 y el bench semanal de filtros |
| La previsión y el comando se separan | Q6 los compara con fast-check |
| Muchas paradas en una ventana | Un diálogo por día; solo lo que te toca (P8) |

## 6. Qué cambia en otros planes

- [Plan 17](17-decisiones-de-jugadores.md): orden del día de apertura; fuera de ventana, una renovación usa el listón de la última que abrió; su cabecera enlaza esta ampliación; P3 según D6.
- [Plan 30](30-finanzas.md): tipo `release`; precio aproximado antes de ofertar.
- [Plan 50](50-roles-del-jugador.md): la alineación respeta los importados (D6).
- [Plan general](00-plan-general.md): fila 17 del índice. Al aprobarse, las decisiones van al [registro](../decisions/README.md).

## 7. Decisiones del usuario (21-12-2026)

Todas las recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| D1 | ¿Dónde se ve al jugador y se negocia? | **En la ficha grande**, con una vista «Contrato»: es la misma pieza en Mercado, Plantilla y Base de datos. Descarta la fila desplegable propuesta el 21-11 y el panel lateral, que no caben a 1280×720 |
| D2 | ¿Cuándo responden a tu oferta? | **Club, jugador con contrato y renovación, al momento.** El agente libre dice si le interesa y elige el siguiente día de mercado, comparando ofertas |
| D3 | ¿Una oferta sin responder reserva dinero? | **Sí**: cuenta en tus límites hasta que se resuelve o la retiras |
| D4 | ¿Cómo vendes a un jugador? | **Lo pones en venta** y los clubes interesados ofertan |
| D5 | ¿Qué cuesta rescindir un contrato? | **El sueldo de esta temporada**, del presupuesto de fichajes |
| D6 | ¿Cómo cuentan las plazas de importado? | **En los cinco titulares.** Quien ya está en su liga al empezar la carrera cuenta como residente (estimado) |

D6 se parece a la regla de Riot, que limita [los titulares no residentes a dos](https://www.oneesports.gg/league-of-legends/players-emea-compete-lec/) (artículo de 2022; la regla vigente no está comprobada).
