# Plan 52: clubes de la IA que gestionan como el usuario

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §8](#8-decisiones-del-usuario-16-12-2026); troceado en [§5](#5-troceado). Hechos #1604, #1758 y #1760–#1764; siguen #1765–#1769. Principio pedido por el usuario el 16-12.
- **Fase:** 6 (manager de la IA, despidos, relevos, mercado, renovaciones, staff y presupuesto) y 7 (ojeadores, esconder pockets en los scrims y lo que recuerdan los jugadores). Lo que cambia la partida espera al cierre de la 3.5 y va por la cadena `sim:`.
- **Depende de:** carrera, despido y ofertas ([plan 14 §6](14-carrera.md#6-ampliación-despido-y-cambios-de-club-1059), [#1101](https://github.com/nbfrodri/riftlegends/issues/1101), [#1604](https://github.com/nbfrodri/riftlegends/issues/1604)), decisiones de los jugadores y ventanas ([plan 17](17-decisiones-de-jugadores.md)), finanzas ([plan 30](30-finanzas.md)), staff ([plan 29](29-staff.md)), regens y staff nuevo ([#1685](https://github.com/nbfrodri/riftlegends/pull/1685)), personalidad ([#1697](https://github.com/nbfrodri/riftlegends/pull/1697)), roles ([#1699](https://github.com/nbfrodri/riftlegends/pull/1699)), scouting ([plan 19](19-scouting.md)), entrenamiento y scrims ([plan 20](20-entrenamiento-y-scrims.md)) y moral ([plan 21](21-moral-y-quimica.md)).
- **Ya decidido y no se reabre:** la IA de draft de cada equipo sale de su head coach, sin dificultad que elegir (21-11, plan 29); mercado vivo en el que la IA ficha, vende, paga buyouts y renueva (23-11, plan 17); la IA cumple los mismos límites de dinero (plan 30, L5); los scrims entre clubes de la IA solo aplican sus efectos (plan 20, P3); las decisiones de la IA traen desglose (pilar 2, [AGENTS.md](../../AGENTS.md#reglas-del-núcleo-packagescore)).

## 1. Objetivo y alcance

**Principio (usuario, 16-12):** toda decisión que el usuario toma como manager de su club la toma también cada club de la IA, con las mismas reglas, los mismos límites y la misma función de decisión. Así el mundo se mueve solo: los rivales fichan, renuevan, cambian de staff, despiden a su manager y se preparan.

Para eso cada club de la IA tiene un **manager de la IA** con un **perfil** propio. El head coach sigue decidiendo el draft y la partida; el manager decide lo que el usuario decide fuera de la partida.

| Entra | Queda fuera |
| --- | --- |
| Manager de la IA por club: identidad, perfil y reputación | Noticias y prensa redactadas (plan 22, Fase 8): aquí solo los hechos que leerán |
| Despido de managers de la IA y vacantes (#1604) | Atributos del manager (el del usuario no tiene, 05-12) |
| Relevo cuando el usuario cambia de club o lo despiden | Que la IA use la probabilidad de victoria (plan 37 la deja fuera) |
| Cerrar cada hueco del [inventario](#3-inventario-qué-decide-el-usuario-y-qué-hace-la-ia) con la función que ya usa el usuario | Simular los games de los scrims entre clubes de la IA (se mantiene P3 del plan 20) |
| Presupuesto de CPU y bandas de 10 temporadas | Academias y segundas divisiones (plan 16 y Fase 10) |

## Cómo se le explica al jugador

Cada club tiene su manager, como tú. Unos gastan mucho, otros apuestan por jóvenes y otros ahorran: lo ves en su ficha como un **perfil**, con una frase que lo explica. Los managers de la IA fichan, renuevan, contratan staff y piden dinero a su directiva con las mismas reglas que tú, y su directiva también los despide si fallan. Cuando un rival ficha a alguien, ves por qué («Necesitaba un ADC; su manager es Comprador»). Si dejas un club, otro manager ocupa tu sitio y lo ves en la ficha del club y en Inicio.

| Dónde | Qué ve |
| --- | --- |
| Ficha de un club | «Manager»: nick, bandera, perfil con su frase, reputación y desde cuándo; enlace a su trayectoria |
| Mercado | Movimientos de la IA con el club, el manager y el motivo en una línea (sale del desglose) |
| Inicio | Avisos: despido o relevo en tu liga o en tu antiguo club; un rival que te gana un agente libre |
| Parada del mercado (plan 17, P8) | Si un agente libre al que ofreciste elige otro club, qué club y por qué |
| Trayectoria de un manager | La misma página que la tuya ([plan 14](14-carrera.md), S8): clubes, resultados, despidos |
| Guía | Se amplía [Carrera y directiva](../guia/carrera.md) al implementar |

## 2. Lista de tests

### Paridad de funciones (`packages/core/club-ai`, pura)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| F1 | Con el perfil Estable, la IA elige en cada tipo de decisión la opción que el desglose del usuario pone primero (fast-check sobre estados y opciones) | Empate de puntos: por id |
| F2 | Las funciones de decisión no reciben qué club es humano: con el mismo estado, el club del usuario y uno de la IA obtienen los mismos desgloses | Usuario recién llegado al club |
| F3 | La IA nunca supera presupuesto, tope, plazas ni plantilla, ni opera fuera de ventana (L1–L5, W2) (fast-check) | Club sin presupuesto: no ficha ni pide director |
| F4 | Cada decisión de la IA trae su desglose, con el perfil como una línea más | Perfil Estable: sin línea de perfil |

### Manager y perfil

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| G1 | Cada club de la IA tiene un manager al crear la carrera; el del usuario, ninguno | Carrera ficticia |
| G2 | Nombre, nacionalidad y perfil salen de la semilla con el flujo `managers`; misma semilla, mismos managers; otra semilla, otros | Manager generado a mitad de temporada para un relevo |
| G3 | Ningún nick de manager coincide con uno real (N2 de #1685) | Contenido real entero |
| G4 | La reputación de un manager de la IA es `reputation` sobre su trayectoria, como la del usuario | Manager generado sin trayectoria |

### Huecos cerrados

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| K1 | En la última temporada de contrato, el club renueva a quien está en su alineación si el jugador acepta (R1–R5) | Jugador que quiere irse: no renueva |
| K2 | Solo rescinde dentro de ventana y para cumplir plantilla o tope; nunca a un titular | Por encima del tope sin suplentes: no rescinde y no ficha |
| K3 | Responde cada petición de sus jugadores en la misma ventana | Petición de salir de un titular con perfil Estable: no lo vende |
| K4 | «Pedir más» como mucho una vez por pretemporada, con la función A1 | Ahorrador: nunca pide |
| K5 | Tras la ventana de la offseason, ningún club de la IA tiene puestos vacíos si hay staff libre que quepa en su tope | Ningún candidato asequible: queda vacío |
| K6 | Objetivos y veredictos de cada club de la IA salen de `boardObjectives` y `resolveObjectives`, sin hechos propios | Club que cambia de manager a mitad de temporada: sus objetivos siguen |
| K7 | Cada club de la IA tiene como mucho un encargo de ojeador por región, según su perfil y pagado de su presupuesto de fichajes (L1); con encargo, su error de valoración en esa región baja y descubre antes a los regens | Club sin presupuesto: sin encargo |
| K8 | La IA esconde sus pockets en un scrim contra un rival con el que tiene una serie oficial en los próximos días (la ventana de C2 del plan 20) | Scrim el día antes de la serie |

### Despido y relevo

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | Misma semilla y mismos hechos dan los mismos despidos, relevos y perfiles, con o sin cerrar la app | Cierre entre `vacancyOpened` y `managerHired` |
| D2 | Un manager de la IA solo es despedido con la calibración T2; nunca en su primera temporada en el club | Fallo aislado: sigue |
| D4 | **La directiva mira la confianza en cada veredicto de split**, del usuario y de la IA, con la misma función: si la temporada anterior no estaba protegida y se incumplió más de la mitad, un primer split incumplido de la siguiente despide a mitad de temporada | Un solo split incumplido sin temporada anterior mala: no despide (fast-check sobre secuencias de veredictos) |
| D5 | En la primera temporada de la carrera y en la primera con un club nuevo, nunca hay despido (D10 del plan 14) | Confianza a cero en el primer split |
| D6 | Un despido a mitad de temporada abre la vacante ese mismo día y su oferta llega al usuario (O12) | Vacante en la liga del usuario el día de su serie |
| D3 | Sin la opción «Despido y cambios de club», ningún manager es despedido (como D2 del plan 14) | Cinco temporadas fallando |
| H1 | El usuario deja un club: ese club contrata un manager de la bolsa (o generado) cuando ya no hay oferta abierta para el usuario | Oferta de esa vacante al usuario, rechazada |
| H2 | El usuario llega a un club: su manager de la IA pasa a la bolsa | Llegada a mitad de temporada |
| H3 | Al relevar, objetivos, presupuesto, staff y contratos del club no cambian | Negociación abierta: sigue con el manager nuevo |
| H4 | Un manager tres pretemporadas sin club se retira | Contratado en la tercera: no se retira |

### Lo que recuerdan los jugadores

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| J1 | **«Conoce al manager»**, por confianza (decisión del 22-12; antes, por temporadas juntos): es G7 de la [ampliación del plan 21](21-quimica-con-staff-y-manager.md) y lo cierra #1777 | Los de G7 |
| J2 | Sale como una línea dentro de `loyalty` y lo pesa la personalidad con ese factor; nunca cambia por sí solo la decisión de un Leal de quedarse en su club sin oferta | Leal con contrato y su antiguo manager sin ofrecerle nada |
| J3 | Nadie sigue al manager solo: sin oferta de su nuevo club, ningún jugador cambia de club ni pide salir por su marcha | Manager despedido a mitad de temporada |
| J4 | Cuando el manager se va, sus jugadores reciben un motivo de moral de una vez, más fuerte con más temporadas juntos | Jugador fichado esa misma temporada: motivo mínimo |

### Interfaz

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| V1 | La ficha del club muestra manager, perfil con su frase, reputación y desde cuándo; ES y EN | Club del usuario: el usuario |
| V2 | El Mercado enseña los movimientos de la IA por club, con el motivo del elegido en una línea ([#1888](17-mercado.md#hecho-en-1887-y-1888)) | Ventana sin movimientos |
| V3 | Inicio avisa del despido o relevo en tu liga o en tu antiguo club | Dos relevos el mismo día: un aviso |
| V4 | Cabe a 1280×720; capturas visuales; E2E: cambiar de club y ver al manager nuevo en el antiguo | |

### Rendimiento y bandas (grupo lento y bench)

| # | Comportamiento |
| --- | --- |
| R1 | `season-year.bench` con una offseason y sus ventanas: el plan suma como mucho un 3 % de CPU al año IA contra IA |
| R2 | `season-size.bench`: los hechos nuevos suman como mucho 50 KB al año |
| B1 | 10 temporadas IA contra IA, 20 semillas: despidos de managers por año dentro de una banda tomada de los cambios reales de head coach en las seis ligas (Leaguepedia) |
| B2 | Los perfiles se notan: edad media de plantilla menor en Cantera que en Ganar ya; gasto medio mayor en Comprador que en Ahorrador |
| B3 | Ningún club de la IA queda con puestos del staff vacíos más de una temporada si puede pagarlos; las bandas M1 del plan 30 siguen en verde |

## 3. Inventario: qué decide el usuario y qué hace la IA

Revisados los planes 14, 16 (curvas y la ampliación de regens, #1685), 17 (con las ventanas, #1739), 18, 19, 20, 21, 27 (#1698), 29 y su ampliación de sugerencias, 30 (con el valor de mercado), 37, 47, 48, 49 (#1697), 50 (#1699) y 51 (#1730), y el código de `packages/core/ai`, `career` y `staff`. Los planes 16 (curvas), 27, 37, 48 y 51 no añaden decisiones del usuario: lo que dan es información o lo decide el staff en los dos lados.

| # | Decisión del usuario | Plan | ¿La hace la IA? | Hueco |
| --- | --- | --- | --- | --- |
| 1 | Picks y vetos del draft | 07, 18, 29 | **Sí** (head coach, con la lectura del meta de su staff) | — |
| 2 | Jugar el draft o delegarlo | 14 | **Sí** (siempre el head coach) | — |
| 3 | Plan de partida y pausas | 47 | **Sí** (head coach, P6) | — |
| 4 | Alineación y posiciones | 50 | **Sí** (C3, C4) | — |
| 5 | Foco de entrenamiento | 20 | **Sí** (la regla de «Lo decide el coach») | — |
| 6 | Charla del equipo | 21 | **Sí** (regla fija, I1) | — |
| 7 | Lectura del meta tras cada parche | 18 | **Sí** | — |
| 8 | Fichar agentes libres, traspasos y buyouts | 17, 30 | **Sí** (M1, W4, W5, L5) | Sin perfil: todos los clubes fichan igual |
| 9 | Responder ofertas por sus jugadores | 17 | **Sí** (club dueño, N2, N3) | Sin perfil |
| 10 | Puestos del staff | 29 | **Sí, mínimo** (rol conocido y ascenso a head coach, P8) | No reordena aunque tenga a alguien mejor |
| 11 | Pedir y aceptar scrims | 20 | **Solo efectos** entre clubes de la IA (C9) | Se mantiene ([§4.6](#46-coste-y-presupuesto-de-cpu)) |
| 12 | Preparar al rival (informe, bans dirigidos) | 19, 29 | **Solo efectos** (Preparación del head coach en la IA de draft) | Se mantiene: la IA no necesita la pantalla |
| 13 | Ojeadores por región | 19 | **Solo efectos** (error por su analista, I1; gratis) | La IA no paga ni elige región |
| 14 | Descubrir y fichar regens | 16 (#1685) | **Solo efectos** (los descubre al llegar a Challenger o por su analista) | Igual que 13 |
| 15 | Renovar contratos | 17 | **No especificado**: decidido el 23-11, sin regla ni test | Cuándo y a quién renueva |
| 16 | Rescindir contratos | 17 | **No especificado** | — |
| 17 | Responder peticiones (renovar, salir, jugar más) | 17, 21, 49 | **No especificado** | Sus jugadores piden, nadie responde |
| 18 | «Pedir más» a la directiva | 30 | **No especificado** (L5 cubre solo los límites) | — |
| 19 | Objetivos de la directiva | 14 | **Sí** (#1760) | — |
| 20 | Esconder pockets en un scrim | 20 | **No especificado** | — |
| 21 | Director deportivo e instrucciones | 30 | **No** (vacío en los clubes reales y nadie lo contrata) | — |
| 22 | Contratar y despedir staff | 29 ([ampliación](29-staff-contratacion.md)) | **No** (#1685 crea staff nuevo, pero nadie lo contrata) | — |
| 23 | Despido del manager por la directiva | 14, #1604 | **Sí** ([§4.4](#44-despido-de-managers-de-la-ia-1604)) | — |
| 24 | Aceptar el banquillo de otro club | 14 | **Sí** ([§4.5](#45-relevo-cuando-el-usuario-cambia-de-club)) | — |
| 25 | Buscar candidatos | 58 | **Sí** (`market-shortlist.ts`, al momento) | El staff, con #1765 |

La IA toma 14 decisiones (dos sin perfil y una mínima). Otras 4 solo tienen efectos, 5 están sin especificar y 2 pendientes.

## 4. Diseño

### 4.1 Una función de decisión, dos usuarios

Cada decisión de gestión es una función pura del núcleo que recibe el estado del club y sus opciones y devuelve cada opción con su **desglose**. La pantalla del usuario muestra ese desglose; la IA elige con él.

```
decide(club, opciones, perfil) = la opción con más puntos,
  puntos = desglose(club, opción)  ·  pesos del perfil
  empate: por id
```

- Con el perfil **Estable** (pesos neutros), la IA elige lo que el desglose del usuario pone primero (F1).
- Ninguna función de decisión sabe qué club es humano: no recibe ese dato (F2). Los límites (presupuesto, tope, ventanas, plazas, plantilla mínima) son los mismos (F3).
- Donde un plan ya fija una regla para la IA (alineación, foco «Lo decide el coach», charla), se mantiene: el perfil no la toca.

### 4.2 Manager de la IA y su perfil

- **Identidad generada** ([P1](#8-decisiones-del-usuario-16-12-2026)): nombre (nick) y nacionalidad con las reglas de los regens y del staff nuevo ([plan 16, regens](16-regens-y-retiradas.md), N1–N6: nunca uno real), con la nacionalidad de la región del club. Leaguepedia no lista managers de forma fiable (en `staff-roles.json` no hay ningún rol «Manager»).
- **Reputación:** la misma función que la del usuario (`career/reputation.ts`) sobre la trayectoria de ese manager. Al crear la carrera, la del nivel de su club, marcada como estimada.
- **Perfil:** un catálogo de cinco, como datos con pesos enteros (como las personalidades de draft y de los jugadores). Sale de la semilla con el flujo `managers` (P1), uno por manager, y no cambia. Se ve en la ficha del club, con su frase.

| Perfil | Qué pesa más |
| --- | --- |
| Comprador | Fichar aunque no haya hueco, pagar buyouts, mirar menos el precio |
| Cantera | Jóvenes con margen y regens; renovar jóvenes pronto |
| Ganar ya | Nivel actual y veteranos; contratos cortos |
| Ahorrador | Renovar barato, dejar ir a los caros, guardar saldo; «Pedir más» |
| Estable | Pesos neutros: lo que el desglose pone primero |
- **Qué toca el perfil:** mercado (8, 9), renovaciones (15), rescisiones (16), peticiones (17), «Pedir más» (18), contratación de staff (21, 22), ojeadores (13) y cuántos scrims pide (11). **No toca** el draft, la partida, la alineación, el foco ni la charla.

### 4.3 Cómo se cierra cada hueco

| # | Hueco | Cierre: la misma función que el usuario | Fase | ¿Toca la partida? |
| --- | --- | --- | --- | --- |
| 8, 9 | Mercado sin perfil | Los pesos del perfil entran en el orden de necesidades y en la oferta de M1 del plan 17 | 6 | No |
| 15 | Renovar | En la última temporada de contrato, el club ofrece la renovación que daría el usuario (R1–R5) a quien está en su alineación o, según el perfil, a jóvenes; el jugador decide con sus funciones | 6 | No |
| 16 | Rescindir | Solo dentro de una ventana y para bajar del máximo de plantilla o del tope (P6 del plan 30): primero, de los suplentes, el que menos echa en falta según el desglose y el perfil | 6 | No |
| 17 | Peticiones | Renovar: como 15. Salir: lo pone a la venta si no está en su alineación (Comprador, siempre). Jugar más: se responde con la alineación de C3; la moral hace el resto | 6 y 7 | No |
| 18 | «Pedir más» | Una vez por pretemporada, con la función A1 del plan 30, si tiene una necesidad sin dinero (Ahorrador, nunca) | 6 | No |
| 19 | Objetivos | `boardObjectives` para cada club al crear la temporada y `resolveObjectives` en cada veredicto, sin hechos nuevos: salen de la temporada | 6 | No |
| 21, 22 | Staff | En la ventana de la offseason cubre sus puestos vacíos, director incluido, con staff libre (#1685, S4) o pagando buyouts, con la función de la [ampliación del plan 29](29-staff-contratacion.md). Cada club pierde así como mucho a una persona por offseason (decisión del 22-12; antes, solo staff libre). Entre splits solo cubre huecos con gente libre. Renueva a quien ocupa un puesto y despide solo para meter a alguien claramente mejor dentro del tope | 6 | No (el efecto del staff en la partida ya existe) |
| 10 | Puestos | Al contratar, reparte con `assignPost` y la misma regla que la pantalla del usuario | 6 | No ([cuándo sube la versión](05-rng-determinismo.md#cuándo-sube-sim_version)) |
| 23 | Despido de managers | [§4.4](#44-despido-de-managers-de-la-ia-1604) | 6 | No |
| 24 | Managers que cambian de club | [§4.5](#45-relevo-cuando-el-usuario-cambia-de-club) | 6 | No |
| 13, 14 | Ojeadores | Un encargo por región según el perfil (Cantera, más), pagado de su presupuesto de fichajes; estrecha su error de valoración (I1 del plan 19) y adelanta el descubrimiento de regens en esa región. Sin conocimiento guardado | 7 | No |
| 20 | Esconder pockets | Los esconde en un scrim contra un rival que tiene una serie oficial con él en los próximos días (la misma ventana que C2 del plan 20) | 7 | Sí (maestría): con la cadena `sim:` |
| 11, 12 | Scrims y preparación | Se mantienen como solo efectos ([§4.6](#46-coste-y-presupuesto-de-cpu)) | — | — |

### 4.4 Despido de managers de la IA (#1604)

- Cada club de la IA tiene la **confianza de su directiva** con `boardTrust`, la misma función y calibración que la del usuario (T1, T2).
- **En cada veredicto de split, para todos** ([P2](#8-decisiones-del-usuario-16-12-2026)): la directiva mira la confianza cada vez que se resuelve un objetivo, del usuario y de la IA. Cambia D7 del plan 14 (antes, solo al resolver el último objetivo de la temporada).
- **Nunca por un fallo aislado:** la confianza se calcula con la temporada anterior y los veredictos de la actual resueltos hasta ese día. La temporada en curso solo cuenta como fallo grave con dos o más objetivos resueltos, todos incumplidos y ninguno por poco (#2236); con uno solo, cuenta como mucho como «más de la mitad», que solo despide si la temporada anterior también lo fue (T2).
- Sin despido en la primera temporada de la carrera ni en la primera de un manager en su club (D10, igual para la IA).
- **Hecho en #1760.** `career/ai-boards.ts` calcula los objetivos y veredictos por club con `boardObjectives` y `resolveObjectives`, aunque el usuario no reciba un veredicto ese día. Como en el [plan 14](14-carrera.md#63-diseño), no cuentan la primera temporada en el club ni las cerradas sin despido. Al reabrir, `career.offerAccepted` marca cuándo volvió el club a la IA y `career.sackingEnabled` separa los resultados ya conocidos de los que pueden provocar un despido. La decisión se reconstruye con los puestos y las clasificaciones, sin hechos nuevos ni migración.
- **Hecho en #1604.** Cada despido emite `career.managerLeft` con motivo `sacked` y `career.vacancyOpened` en el bloque del veredicto. Ese día, tras caducar las ofertas vencidas, `vacancyOffers` genera las de los clubes que encajan con la reputación del usuario y aún no tienen una oferta abierta (O12). Reabrir la carrera no repite el despido.

### 4.5 Relevo cuando el usuario cambia de club

Cada club sin manager contrata a otro. Así funciona:

1. **El club que el usuario deja** (porque acepta otra oferta o lo despiden) abre su vacante. Si de ahí sale una oferta para el usuario (O12), espera a que caduque o se rechace; mientras tanto decide su head coach con el perfil Estable.
2. **Contrata a un manager** de la bolsa de managers sin club: los despedidos (§4.4), los que el usuario desplazó (punto 4) y los que se quedaron sin club. Elige al de más reputación cuya reputación llega al nivel del club, con la misma regla `maxOfferLevel` que decide qué clubes ofrecen banquillo al usuario; empate por id. Si nadie llega, se genera uno ([§4.2](#42-manager-de-la-ia-y-su-perfil)) con la reputación de ese nivel. Hecho: `career.managerHired { team, manager }`.
3. **Sigue lo del club:** objetivos de la directiva, presupuesto de la temporada, staff, contratos y negociaciones abiertas no cambian. El manager nuevo empieza con la confianza llena y aplica su perfil desde la siguiente decisión.
4. **El club al que llega el usuario** pierde a su manager de la IA, que pasa a la bolsa (`career.managerLeft { reason: "replaced" }`).
5. **El club cuyo manager de la IA es despedido** sigue los mismos pasos 1 a 3.
6. **Lo ve el usuario:** aviso en Inicio si es su antiguo club o un club de su liga; la ficha del club muestra al manager nuevo; su trayectoria guarda el paso.
7. **Los jugadores que dejó atrás** lo recuerdan ([P3](#8-decisiones-del-usuario-16-12-2026)), sin que nadie le siga solo:
   - **«Conoce al manager»** en las decisiones del [plan 17](17-decisiones-de-jugadores.md): si la confianza que recuerda en ese manager es «Buena» o mejor, su oferta suma una línea dentro de `loyalty` ([ampliación del plan 21](21-quimica-con-staff-y-manager.md), G7). Vale para cualquier manager, del usuario o de la IA. Decisión del 22-12: sustituye al factor propio por temporadas juntos; es un solo efecto, nunca los dos.
   - **Motivo de moral de una vez** cuando el manager se va ([plan 21](21-moral-y-quimica.md)), más fuerte cuantas más temporadas juntos; decae como los demás motivos.
   - El Leal sigue leal al club, como dice el plan 49: el factor no le hace pedir salir.

La bolsa no crece sin límite: un manager sin club tres pretemporadas seguidas se retira (H4).

**Hecho en #1761** (`career/succession.ts`), sin migración. Falta el punto 7 (#1764, #1767).

- **Qué club contrata:** el que no tiene manager, no es del usuario y no tiene una oferta abierta para él. Sale del estado en cada comando, así que una oferta caducada, rechazada o descartada, o el cierre de la temporada, libera la vacante en ese mismo bloque. Con varias vacantes elige antes el club más fuerte.
- **Quién no vuelve:** un club no contrata al manager que acaba de despedir. No se guarda: al reabrir se lee del hecho `career.managerLeft`.
- **Confianza:** el manager nuevo solo responde de los veredictos posteriores a su llegada. Los anteriores siguen en el club. Al reabrir se separan con el hecho `career.managerHired` o, en las carreras anteriores a #1761, con `career.offerAccepted`.
- **Ofertas de pretemporada:** se sortean con los clubes ordenados por id, para que el orden de los equipos no cambie quién contrata.
- **Retirada:** al abrir la pretemporada, después de contratar. Cuenta las pretemporadas desde la temporada en que perdió su último club, sin campo propio. Sale del catálogo.
- **Ids:** los managers nuevos llevan el año (`manager-202701`), para que el id de un retirado no se repita.
- **Carreras anteriores:** al abrirlas, el manager que seguía en el club del usuario pasa a la bolsa. Los clubes sin manager contratan con el siguiente comando de la temporada, o al responder a una oferta o abrir la pretemporada. Asignar staff no los cubre.

**Hecho en #1762** (punto 6), sin migración.

- **Ficha del club:** una franja con el manager (`career.manager`), en Plantilla y Staff y solo en una carrera. En tu club sales tú. Un club sin manager dice si busca uno o espera tu respuesta.
- **Perfil, solo el nombre** (decisión del usuario, 22-12), porque el mercado de la IA estaba apagado; lo encendió #1886. La frase que lo explica volvió con #1763.
- **Trayectoria:** la misma página que la tuya, sin objetivos, porque los veredictos de la IA no dejan hechos. Sale de `career.managerHired` y `career.managerLeft`, guardados en la caché `projections_managers` (`PROJECTIONS_VERSION` 7), con los puestos y títulos de sus clubes mientras los dirigía. En una carrera anterior a #1758 empieza en la temporada en que se generaron los managers.
- **Avisos de Inicio** (`career.managerNews`): uno por club de tu liga o que hayas dirigido, en la lista de avisos ([plan 14](14-carrera.md#inicio)). Dura hasta tu siguiente serie o hasta el cambio de temporada, lo que llegue antes. Si te despidieron, desde ese día hasta el cambio de temporada. No avisa del manager al que tú sustituyes.

### 4.6 Coste y presupuesto de CPU

Medido el 14-12 en `bench.yml`: **un año IA contra IA gasta 36 s de CPU** (límite: 60 s). Ya están reservados +5 % para los scrims (C9 del plan 20) y +2 % para el SoloQ (Q6 del plan 19). Hay 60 clubes en el contenido real.

| Decisión | Cuándo | Coste estimado al año | Se queda |
| --- | --- | --- | --- |
| Perfil de los clubes reales | Al crear la carrera | Despreciable | Sí |
| Objetivos y confianza | En cada veredicto | 60 clubes × pocos objetivos, sin RNG: < 10 ms | Sí |
| Mercado con perfil | Rondas de las ventanas (plan 17, W4) | ~10 rondas × 3 ventanas × 60 clubes × ~30 candidatos filtrados ≈ 50.000 desgloses de enteros: < 0,5 s | Sí |
| Renovaciones y peticiones | Por ventana | ~300 contratos: < 50 ms | Sí |
| Staff y «Pedir más» | Pretemporada | 60 clubes × pocos puestos: < 50 ms | Sí |
| Ojeadores | Semanal | 60 encargos, sin estado: < 50 ms | Sí |
| Relevo de managers | Pocos al año | Despreciable | Sí |
| Simular los scrims entre clubes de la IA | Semanal | ~60 clubes × 2 bloques × 3 games × ~40 semanas ≈ 7.000 games: **casi tres veces** las ~2.600 partidas del año | **No**: se mantiene P3 del plan 20 |
| Probabilidad de victoria para decidir | Antes de cada serie | Monte Carlo por serie: varias veces el año entero | **No** (fuera del plan 37) |

**Regla:** ninguna decisión de gestión de la IA simula partidas ni games; cada una cuesta lo que sus candidatos filtrados. Objetivo del plan entero: **como mucho +3 % de CPU** en el año (R1). Si una decisión no cabe, se queda con su regla fija.

### 4.7 Determinismo

- Casi todo sin azar: puntos, umbrales y empate por id.
- Flujos propios, por hash (plan 05): `managers` (semilla, temporada, club) para generar managers y el perfil sin señal; el margen de las ofertas sigue en el flujo `market` del plan 17. Ningún flujo existente cambia, así que los goldens no se mueven por la parte de la Fase 6.
- Cerrar y reabrir a mitad de ventana o de temporada da lo mismo (D1).

### 4.8 Hechos y estado

| Hecho | Campos |
| --- | --- |
| `career.managerHired` | `team`, `manager` |
| `career.managerLeft` | `team` (no en `retired`: ya no tenía club), `manager`, `reason` (`sacked`, `replaced`, `retired`) |
| `career.vacancyOpened` | `team` (ya existe) |

- Estado: catálogo `managers` de la carrera (id, nick, nacionalidad, perfil, reputación base) y el club de cada uno, plegado de los hechos. Unos 60 managers más la bolsa: pocos KB.
- Migración: una carrera guardada genera sus managers al abrir con el flujo `managers` desde su semilla, sin tocar sus hechos.

**Hecho en #1758.** Esquema v16 (carrera congelada `schema-v15.sql`):

- **Estado:** `managers`, con el contrato `aiManager`: id `manager-<n>`, nick, nacionalidad, perfil, club, temporada en que lo cogió, club de partida (su reputación sin temporadas, R2) y sus 3 últimas temporadas cerradas, que `career.nextSeason` suma. `managerReputation` es `reputation` sobre ellas (G4).
- **Generación:** flujo `managers` (ámbito 16) por semilla y año de la temporada, índice y club; perfil sin señal, nacionalidad de los jugadores de la liga del club y nick de `core/identity` (N1, N2), que reutilizarán los regens ([#1690](https://github.com/nbfrodri/riftlegends/issues/1690)). Hasta que #1690 fije el reparto local, la nacionalidad incluye a los importados de la liga.
- **Migración:** el fichero solo sube de esquema; el núcleo genera los managers al abrir una carrera sin ellos, con la semilla de su temporada en curso, y los guarda con el siguiente comando. Los hechos no cambian.
- **`club-ai/decide`:** factores del desglose, límites (F3) y pesos de cada perfil como datos; con Estable elige lo que el desglose pone primero (F1, F4). Lo usan los fichajes y las renovaciones de #1619, con su propio desglose (`club-ai/signing`); desde #1763, también las rescisiones y las peticiones; el staff llega con #1765.

**Hecho en #1763**, sin migración: `decision` es un campo opcional y los hechos antiguos se leen igual, con el motivo de antes.

- **Fichar:** cada perfil ve floja una posición a una distancia distinta de la media de su plantilla (`weakPointsOf`): Comprador 3 puntos, Ahorrador 7 y el resto 5.
- **Motivo del fichaje (V2, #2180).** Si un club cuyo manager no es Estable hace alguna oferta, se repite su turno con Estable desde el mismo estado, tras los clubes anteriores. Si ficha al mismo jugador o deja su oferta pendiente de respuesta, se quita solo el perfil de la oferta real. Movimientos nombra el perfil decisivo aunque reste puntos o no sume nada al elegido (pudo descartar a otro), también si se paga la cláusula. Hay una excepción: «apuestan por los jóvenes» no sale con un veterano. Una subida automática al negociar con el usuario conserva el perfil de la oferta inicial en Movimientos. Se mantienen los puntos, los acuerdos y los hechos antiguos.
- **Medición de #2180** (contenido real, semilla 7, 2027). Con el desarrollo de los jugadores (#1432), se repitieron 41 de 1.073 turnos de club. Los 30 traspasos fueron idénticos byte a byte con y sin comparación. Antes se nombraba el perfil en 14 fichajes. Ahora en 11, uno con puntos negativos y otro con 0.
- **Renovar (K1):** al acabar el contrato, el club también habla con los suplentes que su manager quiere. Antes guarda el sueldo mínimo y una plaza por cada posición sin nadie con contrato. Si dejó ir al titular, valora al suplente como a quien jugaría. A quien no renueva, `contract.expired` le guarda el porqué.
- **Rescindir (K2):** el desglose (nivel, margen, experiencia y lo que se le debe) y el perfil deciden qué suplente se va, y va en `contract.released`. Un club por encima de su plantilla o de su tope rescinde a los menos suplentes que hagan falta y que pueda pagar; si no basta, a ninguno. El perfil solo se nombra si un manager Estable no habría dejado ir a ese jugador, tampoco al no renovar. Para cubrir un hueco el último día también se va el menor número posible. Solo prueba grupos que dejan sueldo y traspaso para alguien que ficharía. Tras 30 grupos sin éxito, los suelta por orden y se queda con los que no hagan falta. Poner en venta a los suplentes para cubrir un hueco también guarda su motivo.
- **Peticiones (K3, `club-requests.ts`):** los jugadores de la IA piden con las reglas de los del usuario, también las de su personalidad (#1711), una vez al abrirse cada ventana de su liga, y su club contesta ese mismo día. Si su club rechaza en la última ronda una oferta que el jugador quería, queda a disgusto y pide salir en el acto (N4), como con el usuario (`market-club-answer.ts`). En pretemporada se mira la plantilla que queda tras las salidas, y quien solo fue prorrogado también pide renovar. Renovar: una oferta de las de siempre. Salir: a un suplente lo pone en venta; a un titular, solo Comprador. Jugar más: no, hasta que la IA elija alineación (#1705). Cómo le contestó pesa en lo que decide después, y se olvida si cambia de club.
- **Sin hechos de las peticiones de la IA:** solo quedan la renovación o la puesta en venta, con su motivo.
- **Medido** (contenido real, semillas 7, 11, 23 y 42, medias por año de 2027 a 2029, antes → después): con el desarrollo de los jugadores (#1432) en los dos lados, fichajes 22 → 21, renovaciones 149 → 166, contratos que acaban 38 → 33, titulares que cambian de club o se quedan sin él 15 → 15. En 2026 aparecen 47 renovaciones pedidas entre splits. Ninguna rescisión ni posición sin cubrir. En una medición más larga (semillas 7 y 42, hasta 2031), un club se pasó de su tope de sueldos en 7.692 $ al abrir 2031: su tope bajó 62.900 $ y no tenía suplentes que rescindir, así que se respetaron sus contratos. No fue por renovar. La plantilla más larga ocupó 12 de 20 plazas. Los 12 mejores clubes pierden entre 0 y 8 titulares al año entre todos.
- **Por perfil** (por club y año): Comprador gasta el 17 % de su presupuesto; Ganar ya, el 14 %; Cantera, el 11 %; Estable, el 5 %, y Ahorrador, el 2 %. Cantera ficha a los 22,1 años de media y Ganar ya a los 25,8, con contratos de 1,4 años frente a 1,6–1,7. Las bandas son de #1624.
- **Hechos del mercado:** de 61 a 68 KB al año de media (2027 a 2029), por encima del objetivo de 50 KB, que ya se pasaba antes.

**Hecho en #1604.** El manager despedido queda en el catálogo con `team: null`. El esquema v16 ya admite managers sin club y ofertas de vacantes. No hace falta migración.

## 5. Troceado

Issues en el tablero, con la plantilla «Tarea de plan». #1604 se actualizó para seguir este plan.

| # | Issue | Tests | Fase | Espera a la 3.5 | Depende de |
| --- | --- | --- | --- | --- | --- |
| 1 | [#1758](https://github.com/nbfrodri/riftlegends/issues/1758) `feat(core)`: AI managers with generated identity, seed profile and reputation | F1–F4, G1–G4 | 6 | No | #1101 (esquema) |
| 2 | [#1760](https://github.com/nbfrodri/riftlegends/issues/1760) `feat(career)`: board checks trust at each split verdict, for the user and the AI | D2–D5, K6 | 6 | No | 1 |
| 3 | [#1604](https://github.com/nbfrodri/riftlegends/issues/1604) `feat(career)`: AI managers can be sacked mid-season and open vacancies | D3, D6 | 6 | No | 1, 2, #1101 |
| 4 | [#1761](https://github.com/nbfrodri/riftlegends/issues/1761) `feat(career)`: a new AI manager takes over the club the user leaves | H1–H4, D1 | 6 | No | 1, 3, #1101 |
| 5 | [#1762](https://github.com/nbfrodri/riftlegends/issues/1762) `feat(desktop)`: AI manager on the club page and takeover notices in Inicio | V1, V3, V4 | 6 | No | 1, 4, #1104 |
| 6 | [#1763](https://github.com/nbfrodri/riftlegends/issues/1763) `feat(core)`: AI clubs renew, release and answer requests with their manager's profile | K1–K3, V2 (el dato; la vista, en #1888) | 6 | No | 1, #1616–#1619, #1882, #1883 |
| 7 | [#1764](https://github.com/nbfrodri/riftlegends/issues/1764) `feat(core)`: knows-the-manager factor in player decisions | Ninguno propio: J1–J3 los cierra #1777 (22-12) | 6 | No | — |
| 8 | [#1765](https://github.com/nbfrodri/riftlegends/issues/1765) `feat(core)`: AI clubs ask the board for more and hire staff and a sporting director | K4, K5, B3 | 6 | No | 1, #1612, #1621 |
| 9 | [#1766](https://github.com/nbfrodri/riftlegends/issues/1766) `test(calibration)`: AI manager sackings, profiles and CPU over 10 seasons | B1, B2, R1, R2 | 6 | No | 2, 3, 4, 6, 8, #1742; se repite tras #1693 |
| 10 | [#1767](https://github.com/nbfrodri/riftlegends/issues/1767) `morale`: one-off reason when the manager leaves | J4 | 7 | No | 1, 4, #1649 |
| 11 | [#1768](https://github.com/nbfrodri/riftlegends/issues/1768) `scouting`: AI scouting assignments by manager profile | K7 | 7 | No | 1, #1640 |
| 12 | [#1769](https://github.com/nbfrodri/riftlegends/issues/1769) `sim`: AI clubs hide pockets in scrims before an official series | K8 | 7 | **Sí** (cadena `sim:`) | #1646 |

## 6. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Mercado demasiado loco con perfiles agresivos | Bandas M4 del plan 17 y B2; los pesos son datos y se calibran |
| El año simulado se alarga | R1 en el bench semanal; ninguna decisión simula partidas |
| Ligas sin staff libre suficiente | K5 deja el puesto vacío; #1685 crea staff nuevo por región |
| Demasiada información para el usuario | Solo avisos de su liga y su antiguo club; el resto, en el Mercado y la ficha |

## 7. Qué cambia en otros planes

- [Plan 14](14-carrera.md): D7 cambia (la confianza se mira en cada veredicto de split, [P2](#8-decisiones-del-usuario-16-12-2026)), ya escrito en su §6; C3 pasa a «el club anterior contrata un manager de la IA» (§4.5); #1604 sigue §4.4.
- [Plan 17](17-decisiones-de-jugadores.md): M1 lee el perfil; la IA renueva, rescinde y responde peticiones (K1–K3); «Conoce al manager» es una línea de `loyalty` (J1–J3).
- [Plan 21](21-moral-y-quimica.md): motivo de moral de una vez cuando se va el manager (J4).
- [Plan 19](19-scouting.md): I1 suma el ojeador de la IA en su región.
- [Plan 20](20-entrenamiento-y-scrims.md): la IA esconde pockets (§4.3).
- [Plan 29](29-staff.md): la [ampliación de contratación](29-staff-contratacion.md) usa la misma función para el usuario y la IA; sus tests A1–A5 los cierra #1765.
- [Plan 30](30-finanzas.md): la IA pide más (A1) y contrata director.
- Plan 49 (#1697): «Despido del manager», en los efectos por personalidad, sigue valiendo (el Leal es leal al club); «Conoce al manager» va dentro de `loyalty`, por confianza (P3).

## 8. Decisiones del usuario (16-12-2026)

| # | Pregunta | Decisión |
| --- | --- | --- |
| P1 | ¿Quiénes son los managers de la IA? | **Generados:** nombre, nacionalidad y perfil por semilla; se ven en la ficha del club |
| P2 | ¿Cuándo mira la directiva la confianza? | **En cada veredicto de split, para todos**, usuario e IA. Cambia D7 del 05-12 (antes, al final de la temporada). Se mantiene: nunca en el primer año del usuario ni por un fallo aislado. Permite vacantes y ofertas a mitad de temporada (#1604) |
| P3 | ¿Qué recuerdan los jugadores del manager que se va? | **Factor «conoce al manager»** en sus decisiones (plan 17) y un **motivo de moral de una vez** cuando se va; nadie le sigue solo. Desde el 22-12, «conoce al manager» no es un factor propio: va por confianza dentro de `loyalty` |
