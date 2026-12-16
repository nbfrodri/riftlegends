# Plan 52: clubes de la IA que gestionan como el usuario

- **Estado:** propuesto (16-12-2026), con las [preguntas de §8](#8-preguntas-para-el-usuario) abiertas. Principio pedido por el usuario el 16-12. Sin troceado en issues todavía.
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

Cada club tiene su manager, como tú. Unos gastan mucho, otros apuestan por jóvenes y otros ahorran: lo ves en su ficha como un **perfil** con una frase. Los managers de la IA fichan, renuevan, contratan staff y piden dinero a su directiva con las mismas reglas que tú, y su directiva también los despide si fallan. Cuando un rival ficha a alguien, ves por qué («Necesitaba un ADC; su manager es Comprador»). Si dejas un club, otro manager ocupa tu sitio y lo ves en la ficha del club y en Inicio.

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
| G2 | El perfil de un club real sale de sus datos con la tabla de §4.2; sin señal, de la semilla; siempre marcado | Dos señales a la vez: la de más peso |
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

### Despido y relevo

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | Misma semilla y mismos hechos dan los mismos despidos, relevos y perfiles, con o sin cerrar la app | Cierre entre `vacancyOpened` y `managerHired` |
| D2 | Un manager de la IA solo es despedido con la calibración T2; nunca en su primera temporada en el club | Fallo aislado: sigue |
| D3 | Sin la opción «Despido y cambios de club», ningún manager es despedido (como D2 del plan 14) | Cinco temporadas fallando |
| H1 | El usuario deja un club: ese club contrata un manager de la bolsa (o generado) cuando ya no hay oferta abierta para el usuario | Oferta de esa vacante al usuario, rechazada |
| H2 | El usuario llega a un club: su manager de la IA pasa a la bolsa | Llegada a mitad de temporada |
| H3 | Al relevar, objetivos, presupuesto, staff y contratos del club no cambian | Negociación abierta: sigue con el manager nuevo |
| H4 | Un manager tres pretemporadas sin club se retira | Contratado en la tercera: no se retira |

### Interfaz

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| V1 | La ficha del club muestra manager, perfil con su frase, reputación y desde cuándo; ES y EN | Club del usuario: el usuario |
| V2 | El Mercado lista los movimientos de la IA con su motivo en una línea | Ventana sin movimientos |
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
| 19 | Objetivos de la directiva | 14 | **No especificado** para la IA | Hacen falta para el recorte (plan 30) y el despido |
| 20 | Esconder pockets en un scrim | 20 | **No especificado** | — |
| 21 | Director deportivo e instrucciones | 30 | **No** (vacío en los clubes reales y nadie lo contrata) | — |
| 22 | Contratar y despedir staff | 29 (ampliación sin escribir) | **No** (#1685 crea staff nuevo, pero nadie lo contrata) | — |
| 23 | Despido del manager por la directiva | 14, #1604 | **No**: los clubes de la IA no tienen manager; `vacancyOffers` recibe vacantes que nadie produce | — |
| 24 | Aceptar el banquillo de otro club | 14 | **No**: no hay managers de la IA que se muevan | — |

**Recuento:** 10 sí (dos sin perfil y uno mínimo), 4 solo efectos, 6 sin especificar y 4 no. Los mayores huecos: **no existen managers de la IA** (23, 24), **nadie contrata staff** (21, 22), **la IA no renueva ni responde a sus jugadores** (15–17) y **sus directivas no fijan objetivos** (19), que el recorte del plan 30 y el despido necesitan.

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

- **Identidad:** nick y nacionalidad generados con las reglas de los regens (#1685, N1–N6: nunca un nick real) y la nacionalidad de la región del club. Leaguepedia no lista managers de forma fiable (en `staff-roles.json` no hay ningún rol «Manager»), así que nadie real ([pregunta 1](#8-preguntas-para-el-usuario)).
- **Reputación:** la misma función que la del usuario (`career/reputation.ts`) sobre la trayectoria de ese manager. Al crear la carrera, la del nivel de su club, marcada como estimada.
- **Perfil:** un catálogo de cinco, como datos con pesos enteros (como las personalidades de draft y de los jugadores):

| Perfil | Qué pesa más | Se le asigna a un club real si… |
| --- | --- | --- |
| Comprador | Fichar aunque no haya hueco, pagar buyouts, gastar todo el presupuesto | Muchas llegadas en su último año (Leaguepedia) |
| Cantera | Jóvenes con margen y regens; renovar jóvenes pronto | Plantilla más joven que la media de su liga |
| Ganar ya | Nivel actual y veteranos; contratos cortos | Sembrado entre los primeros de su liga |
| Ahorrador | Renovar barato, dejar ir a los caros, guardar saldo; «Pedir más» | Menos ingresos que la media de su liga (plan 30) |
| Estable | Pesos neutros: lo que el desglose pone primero | Sin señal clara |

  Sin señal o con empate, el perfil sale de la semilla entre Estable y el más cercano. Siempre marcado como estimado. Visible en la ficha del club, como la personalidad del jugador.
- **Qué toca el perfil:** mercado (8, 9), renovaciones (15), rescisiones (16), peticiones (17), «Pedir más» (18), contratación de staff (21, 22), ojeadores (13) y cuántos scrims pide (11). **No toca** el draft, la partida, la alineación, el foco ni la charla.

### 4.3 Cómo se cierra cada hueco

| # | Hueco | Cierre: la misma función que el usuario | Fase | ¿Toca la partida? |
| --- | --- | --- | --- | --- |
| 8, 9 | Mercado sin perfil | Los pesos del perfil entran en el orden de necesidades y en la oferta de M1 del plan 17 | 6 | No |
| 15 | Renovar | En la última temporada de contrato, el club ofrece la renovación que daría el usuario (R1–R5) a quien está en su alineación o, según el perfil, a jóvenes; el jugador decide con sus funciones | 6 | No |
| 16 | Rescindir | Solo dentro de una ventana y para bajar del máximo de plantilla o del tope (P6 del plan 30): primero el más barato fuera de la alineación | 6 | No |
| 17 | Peticiones | Renovar: como 15. Salir: lo pone a la venta si no está en su alineación (Comprador, siempre). Jugar más: se responde con la alineación de C3; la moral hace el resto | 6 y 7 | No |
| 18 | «Pedir más» | Una vez por pretemporada, con la función A1 del plan 30, si tiene una necesidad sin dinero (Ahorrador, nunca) | 6 | No |
| 19 | Objetivos | `boardObjectives` para cada club al crear la temporada y `resolveObjectives` en cada veredicto, sin hechos nuevos: salen de la temporada | 6 | No |
| 21, 22 | Staff | En la ventana de la offseason cubre sus puestos vacíos, director incluido, con los agentes libres del staff (#1685, S4) y la función de contratación de la ampliación del plan 29; despide solo para meter a alguien claramente mejor dentro del tope | 6 | No (el efecto del staff en la partida ya existe) |
| 10 | Puestos | Al contratar, reparte con `assignPost` y la misma regla que la pantalla del usuario | 6 | Sí, si cambia al head coach: con la cadena `sim:` |
| 23 | Despido de managers | [§4.4](#44-despido-de-managers-de-la-ia-1604) | 6 | No |
| 24 | Managers que cambian de club | [§4.5](#45-relevo-cuando-el-usuario-cambia-de-club) | 6 | No |
| 13, 14 | Ojeadores | Un encargo por región según el perfil (Cantera, más), pagado de su presupuesto de fichajes; estrecha su error de valoración (I1 del plan 19) y adelanta el descubrimiento de regens en esa región. Sin conocimiento guardado | 7 | No |
| 20 | Esconder pockets | Los esconde en un scrim contra un rival que tiene una serie oficial con él en los próximos días (la misma ventana que C2 del plan 20) | 7 | Sí (maestría): con la cadena `sim:` |
| 11, 12 | Scrims y preparación | Se mantienen como solo efectos ([§4.6](#46-coste-y-presupuesto-de-cpu)) | — | — |

### 4.4 Despido de managers de la IA (#1604)

- Cada club de la IA tiene la **confianza de su directiva** con `boardTrust`, la misma función y calibración que la del usuario (T1, T2): ningún fallo aislado despide.
- Sin despido en la primera temporada de un manager en su club (como D10).
- El despido emite `career.managerLeft { team, manager, reason: "sacked" }` y `career.vacancyOpened { team }`, que ya lee `vacancyOffers` (O12).
- **Cuándo:** el del usuario se evalúa al resolver el último objetivo de la temporada (D7), pero #1604 pide vacantes a mitad de temporada. Con la paridad, la regla tiene que ser la misma para los dos ([pregunta 2](#8-preguntas-para-el-usuario)).

### 4.5 Relevo cuando el usuario cambia de club

Hoy C3 del plan 14 (#1101) solo devuelve el club anterior a la IA. Con managers de la IA:

1. **El club que el usuario deja** (porque acepta otra oferta o lo despiden) abre su vacante. Si de ahí sale una oferta para el usuario (O12), espera a que caduque o se rechace; mientras tanto decide su head coach con el perfil Estable.
2. **Contrata a un manager** de la bolsa de managers sin club: los despedidos (§4.4), los que el usuario desplazó (punto 4) y los que se quedaron sin club. Elige al de más reputación cuya reputación llega al nivel del club, con la misma regla `maxOfferLevel` que decide qué clubes ofrecen banquillo al usuario; empate por id. Si nadie llega, se genera uno ([§4.2](#42-manager-de-la-ia-y-su-perfil)) con la reputación de ese nivel. Hecho: `career.managerHired { team, manager }`.
3. **Sigue lo del club:** objetivos de la directiva, presupuesto de la temporada, staff, contratos y negociaciones abiertas no cambian. El manager nuevo empieza con la confianza llena y aplica su perfil desde la siguiente decisión.
4. **El club al que llega el usuario** pierde a su manager de la IA, que pasa a la bolsa (`career.managerLeft { reason: "replaced" }`).
5. **El club cuyo manager de la IA es despedido** sigue los mismos pasos 1 a 3.
6. **Lo ve el usuario:** aviso en Inicio si es su antiguo club o un club de su liga; la ficha del club muestra al manager nuevo; su trayectoria guarda el paso.
7. **Los jugadores que dejó atrás** lo recuerdan ([pregunta 3](#8-preguntas-para-el-usuario)). Ojo: el plan 49 (#1697, efectos por personalidad) dice hoy que el Leal es leal al club y no al manager, sin regla nueva para el despido.

La bolsa no crece sin límite: un manager sin club tres pretemporadas seguidas se retira, en el paso de retiradas de #1685 (H1).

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
| `career.managerLeft` | `team`, `manager`, `reason` (`sacked`, `replaced`, `retired`) |
| `career.vacancyOpened` | `team` (ya existe) |

- Estado: catálogo `managers` de la carrera (id, nick, nacionalidad, perfil, reputación base) y el club de cada uno, plegado de los hechos. Unos 60 managers más la bolsa: pocos KB.
- Migración: una carrera guardada genera sus managers al abrir con el flujo `managers` desde su semilla, sin tocar sus hechos.

## 5. Fases y orden

| Parte | Fase | Espera al cierre de la 3.5 |
| --- | --- | --- |
| Manager, perfil, reputación y ficha del club (G1–G4, V1) | 6 | No |
| Objetivos, confianza y despido de la IA (K6, D1–D3), que es #1604 | 6 | No |
| Relevo al cambiar de club (H1–H4, V3), tras #1101 | 6 | No |
| Mercado con perfil, renovaciones, rescisiones y peticiones (K1–K3), con el plan 17 | 6 | No |
| «Pedir más» y contratación de staff y director (K4, K5), con el plan 30 y la ampliación de contratación del plan 29 | 6 | Solo si cambia el head coach de un club: con la cadena `sim:` |
| Ojeadores y esconder pockets | 7 | Esconder pockets, sí |
| Recuerdo de los jugadores (pregunta 3) | 7, con la moral | Si toca la moral en partida, sí |

## 6. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Mercado demasiado loco con perfiles agresivos | Bandas M4 del plan 17 y B2; los pesos son datos y se calibran |
| El año simulado se alarga | R1 en el bench semanal; ninguna decisión simula partidas |
| Ligas sin staff libre suficiente | K5 deja el puesto vacío; #1685 crea staff nuevo por región |
| Demasiada información para el usuario | Solo avisos de su liga y su antiguo club; el resto, en el Mercado y la ficha |

## 7. Qué cambia en otros planes

- [Plan 14](14-carrera.md): C3 pasa a «el club anterior contrata un manager de la IA» (§4.5); #1604 sigue §4.4.
- [Plan 17](17-decisiones-de-jugadores.md): M1 lee el perfil; la IA renueva, rescinde y responde peticiones (K1–K3).
- [Plan 19](19-scouting.md): I1 suma el ojeador de la IA en su región.
- [Plan 20](20-entrenamiento-y-scrims.md): la IA esconde pockets (§4.3).
- [Plan 29](29-staff.md): la ampliación de contratación usa la misma función para el usuario y la IA.
- [Plan 30](30-finanzas.md): la IA pide más (A1) y contrata director.
- Plan 49 (#1697): «Despido del manager», en los efectos por personalidad, depende de la pregunta 3.

## 8. Preguntas para el usuario

| # | Pregunta | Opciones | Recomendación |
| --- | --- | --- | --- |
| 1 | ¿Quiénes son los managers de la IA? | **A.** Personas generadas (nick y nacionalidad, como los regens). **B.** El head coach hace también de manager, como hoy. **C.** Managers reales de Leaguepedia donde consten y generados en el resto | **A:** el contenido no trae managers fiables (C quedaría casi vacío) y B mezcla dos puestos que el usuario sí separa |
| 2 | ¿Cuándo despide la directiva, a la IA y al usuario? | **A.** Igual para todos: en cada veredicto (fin de split), con la calibración T2; cambia D7 del plan 14 para el usuario. **B.** Igual para todos: solo al cerrar la temporada; no habría vacantes a mitad de temporada (O12 quedaría vacío). **C.** La IA a mitad de temporada y el usuario al final, como pide #1604 | **A:** cumple la paridad y da vacantes a mitad de temporada; T2 y D10 siguen evitando despidos por un fallo aislado |
| 3 | ¿Qué recuerdan los jugadores del manager que se va? | **A.** Nada, como dice hoy el plan 49 (leales al club). **B.** Un factor «conoce al manager» en el plan 17: con 2 o más temporadas juntos, la oferta de su nuevo club les atrae más, y su marcha es un motivo de moral de una vez; la personalidad lo pesa (Leal sigue atado al club). **C.** Los Leal siguen al manager o piden salir | **B:** se nota sin romper lo decidido del Leal; C choca con el plan 49 |
