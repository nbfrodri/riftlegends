# Plan 49: la personalidad del jugador en todos los sistemas

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §8](#8-decisiones-del-usuario-16-12-2026); troceado en [§7](#7-troceado). Hecho #1709. #1711 cubre D1, D2 (resultados), D3 y D5. Petición del usuario del 16-12: que la personalidad influya en muchos aspectos del jugador, no solo en las ofertas.
- **Fase:** 6 (catálogo, cambios, peticiones e interfaz) y 7 (moral, charla, química, entrenamiento y la partida). Lo que cambia la partida espera al cierre de la 3.5 y va por la cadena `sim:`.
- **Depende de:** decisiones de los jugadores ([plan 17](17-decisiones-de-jugadores.md): catálogo y estimación), moral y química ([plan 21](21-moral-y-quimica.md)), entrenamiento ([plan 20](20-entrenamiento-y-scrims.md)), curvas de edad ([plan 16](16-curvas-de-edad.md)), regens y retiradas (ampliación del plan 16, [#1685](https://github.com/nbfrodri/riftlegends/pull/1685), en revisión), scouting ([plan 19](19-scouting.md)), valor de mercado (ampliación del [plan 30](30-finanzas.md), [#1671](https://github.com/nbfrodri/riftlegends/pull/1671), en revisión) y despido del manager ([plan 14 §6](14-carrera.md#6-ampliación-despido-y-cambios-de-club-1059)).
- **Ya decidido y no se reabre:** las seis personalidades y sus pesos en las ofertas; la de los jugadores reales sale de su historial en Leaguepedia y va marcada (plan 17, C3 y P2); se ve siempre en la ficha (plan 17, P1), salvo en jugadores poco conocidos por el scouting (plan 19, S7); la personalidad pesa los motivos de la moral (plan 21, O4) y el suplente ambicioso pide minutos (plan 21, K1); la Ética de trabajo es un atributo estable, aparte de la personalidad ([plan 34](34-atributos-nuevos.md)).

## 1. Objetivo y alcance

Hoy la personalidad del jugador pesa sus decisiones de mercado y se cita suelta en otros planes, cada uno con su regla. Este plan la convierte en **un solo modelo**: un catálogo de datos con una fila de efectos por sistema, pequeños, deterministas y siempre con su línea en el desglose.

| Entra | Queda fuera |
| --- | --- |
| Inventario de dónde actúa ya la personalidad (§3) | Las personalidades de draft de coaches y equipos ([plan 07](../archive/plans/07-ia-de-draft.md)): son otra cosa |
| Catálogo único con los efectos por sistema | Los números de la retirada: viven en el plan de regens (#1685) |
| Efectos en peticiones, moral, charla, vestuario, química y entrenamiento | Prensa y declaraciones (plan 22, Fase 8): aquí solo el tono propuesto |
| Cambios de personalidad por hechos y por edad | Streaming y popularidad: los decide el plan de regens (#1685) |
| Momentos clave y líder en partida (cadena `sim:`) | Naturalezas ([plan 40](40-naturalezas-de-jugador.md)): dicen cómo juega, no cómo es |

## Cómo se le explica al jugador

Cada jugador tiene una personalidad que dice qué le importa: ganar, su club, el dinero, su tierra o jugar. Esa personalidad no solo decide si acepta una oferta: también cuándo te pide cosas, cuánto le afecta una derrota o el banquillo, cómo recibe tu charla y cuánto se esfuerza en algunos momentos. Un ambicioso sufre más las derrotas y responde a la exigencia; un leal aguanta los malos momentos y calma al vestuario; a un mercenario le mueve el contrato. Siempre que la personalidad cambia algo, el motivo lo dice («Ambicioso: le duelen más las derrotas»). En la partida se nota sobre todo en las finales y los games decisivos, y en quién hace las llamadas del equipo. Rara vez, la personalidad cambia: un ambicioso que gana Worlds con su club puede volverse leal, y uno al que su club deja tirado, mercenario; con los años, los veteranos tienden a equilibrados o leales. Te avisa Inicio, con el motivo.

| Dónde | Qué ve |
| --- | --- |
| Ficha de jugador | Personalidad con icono; el tooltip dice qué le importa y sus dos o tres rasgos más marcados en palabras. En un jugador ajeno, la estimación del plan 19 (S7): «Probablemente Ambicioso (confianza media)», nunca «Desconocida» |
| Tooltip de la moral | Línea «Personalidad» junto al motivo que multiplica |
| Charla del equipo | Lo que espera el staff de cada tono, con quién reaccionará mejor o peor |
| Peticiones en Inicio | El motivo cita la personalidad («Competidor: no aguanta el banquillo») |
| Entrenamiento | «+10 % por su personalidad» en la mejora de la semana, cuando aplica |
| Inicio y ficha | Aviso «Faker ahora es Leal: ganó Worlds con su club» y la personalidad anterior en el historial de la ficha |
| Plantilla y previa de la serie | El líder en partida, con su personalidad y lo que eso cambia en las llamadas |
| Registro de la partida | Causas «Personalidad en un momento clave» y «Llamadas de su líder (Ambicioso)» |
| Guía | Una página nueva, `docs/guia/personalidad.md`, al implementar |

## 2. Lista de tests

### Catálogo y modelo (`packages/contracts`, contenido)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| X1 | `PLAYER_PERSONALITIES` tiene las seis del plan 17; cada una, sus pesos de decisión y una fila de efectos por sistema en punto fijo, cada multiplicador entre 5.000 y 15.000 | Equilibrado: todo 10.000 |
| X2 | Cada sistema lee solo su fila: cambiar en el catálogo el efecto de un sistema no cambia el resultado de otro (fast-check) | Personalidad sin la fila de un sistema: el esquema la rechaza |
| X3 | Dos jugadores iguales con distinta personalidad solo difieren en las líneas «Personalidad» de cada desglose (amplía P6 del plan 17) | Equilibrado frente a Equilibrado: idénticos |
| X4 | Toda línea «Personalidad» dice la personalidad y el efecto en palabras, y el desglose sigue sumando el resultado (como P5 del plan 17) | Efecto ×1: no sale línea |
| X5 | Añadir las filas fuera de la partida no cambia ninguna partida: goldens de la semilla 42 y de la temporada real iguales; las peticiones tampoco cambian `content_version` | Antes de que la moral entre en la partida (#1652) |

### Cambios de personalidad (`packages/core/players`, `career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| V1 | **Por hechos** (tabla de §4), al cerrar la temporada: el Ambicioso que gana Worlds con su club pasa a Leal | Fichado a mitad de temporada: cuenta, era su club al ganar |
| V2 | Quien es vendido sin querer irse (N3 del plan 17) o se queda libre tras pedir renovar (R1 rechazada) pasa a Mercenario | Ya era Mercenario: sin cambio |
| V3 | **Por edad**, sin hecho que cambie: desde los 29 años, un 10 % por temporada con un flujo propio; a Leal con 4 o más temporadas en su club, si no a Equilibrado | Leal: no cambia por edad; Equilibrado con menos de 4 temporadas: tampoco |
| V4 | **Como mucho un cambio por jugador y temporada**; si se cumplen varias reglas, la primera de la tabla de §4; determinista: misma semilla y mismos hechos, mismos cambios; cerrar y reabrir da lo mismo | Dos hechos la misma temporada |
| V5 | Cada cambio es un hecho `player.personalityChanged` con su motivo; todos los sistemas leen la personalidad actual desde ese día; la retirada del mismo cierre usa la anterior | Jugador que se retira ese cierre |
| V6 | Un cambio se avisa en Inicio para tus jugadores y para los que conoces (S7); en los demás no se ve | Personalidad estimada que cambia: la estimación no la revela |

### Peticiones (`packages/core/career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | Al abrir la ventana, el suplente Competidor pide minutos si se perdió más de un tercio de las series del último split terminado. Los demás, más de la mitad (R2 del plan 17) | Competidor recién fichado |
| D2 | El Leal no pide salir por resultados ni por la primera oferta rechazada; sí por moral «Muy baja» 4 semanas (O6 del plan 21) | Leal en su último año de contrato |
| D3 | El Ambicioso pide salir tras una temporada sin playoffs ni internacional si su utilidad cae bajo su listón (R3 del plan 17) | Primera temporada en el club: no pide salir (R3) |
| D4 | El Casero importado que no habla el idioma de trabajo pide volver a su región al acabar su primera temporada | Aprende el idioma antes: no la pide |
| D5 | El Mercenario pide renovar si le quedan esta temporada y la siguiente y el sueldo anual correspondiente a su valor (#1671) supera el 125 % del suyo | Sin valor de mercado todavía: no la pide |

**Alcance de #1711.** `PLAYER_REQUEST_RULES` define los umbrales por personalidad junto a `PLAYER_PERSONALITIES`, fuera del cálculo de `content_version`. Salir sigue teniendo prioridad y se conserva la protección de la primera temporada.

- D2 explica en el detalle de «Ganar» cuándo el Leal descarta puntos negativos. Conserva los puntos favorables de `ambition` (nivel y objetivos del club). N4 sigue exento para el Leal porque las negociaciones no guardan cuántas ofertas quería aceptar y le negaron en el club. La moral de D2 y los idiomas de D4 (#1651) quedan para la Fase 7.
- D3 suma 10 puntos al listón en noviembre, lo que pierde el Ambicioso cuando su club deja de aspirar al título (5 puntos de `ambition` con peso 2). Con contenido real y semilla 7, tras el primer año los dos candidatos superaban el listón en 36 y 63 puntos. Ninguno pidió salir por el ajuste, que solo decide si el jugador ya está cerca del listón. Se comprueba la última fase de cada split, como en los objetivos, y cualquier participación internacional. Solo si los 10 puntos deciden la salida, la petición y el hecho `player.requested` guardan `missedSeason: true`. La ficha explica el motivo. Las partidas anteriores siguen siendo válidas.
- D5 usa `fairSalary`, no el precio de traspaso. Solo una firma cumple la petición. Si la temporada acaba antes de agotar los 28 días, se retira sin penalización.

### Moral, charla y vestuario (`packages/core/morale`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| O1 | Cada motivo de moral se multiplica por la fila de su personalidad (§4), con el tope diario del plan 21 | Equilibrado: igual que el plan 21 |
| O2 | **El signo no cambia:** a igual resto, ningún multiplicador hace que una derrota suba la moral ni que una victoria la baje (fast-check) | Multiplicador mínimo, ×0,5 |
| O3 | Motivos nuevos «Temporada sin playoffs» y «Descenso» (con ascensos), pesados por personalidad | Liga sin playoffs: el motivo no existe |
| O4 | Casero fuera de su región: base de moral 55 hasta aprender el idioma de trabajo; después, 60 | Comparte idioma con la liga |
| K1 | El efecto de cada tono de la charla (K3 del plan 21) se multiplica por la personalidad y el desglose lo dice | Mercenario: la mitad en todos los tonos |
| K2 | **Referente:** el Leal con más años en el club (3 o más) frena un 25 % la bajada de moral del resto tras una derrota; uno por equipo | Dos Leal con los mismos años: el de más partidas oficiales |

### Química y entrenamiento

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| Q1 | El Leal gana química ×1,25 con compañeros que llevan más de un año con él; al Casero, el extra por nacionalidad compartida (Q2 del plan 21) le cuenta ×1,5; el tope de química no cambia | Pareja Leal y Casero de la misma nacionalidad: se multiplican, con tope |
| T1 | Mejora de entrenamiento ×1,1 para el Competidor mientras es suplente y para el Mercenario en su último año de contrato; T2 y T3 del plan 20 siguen (monótona y con techo) | Mercenario que renueva a mitad de año: deja de contar ese día |
| T2 | Ética de trabajo y personalidad son independientes: la personalidad no cambia la ética ni su efecto en la curva de edad | Ética 100 y Competidor suplente: los dos efectos, uno tras otro |

### Partida (`packages/core/match`, cadena `sim:`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M1 | **Momento clave:** una final o el game decisivo de la serie (el `decisive` de la capa mental). Fuera de ellos, la personalidad no cambia ninguna disputa: hechos idénticos byte a byte | Bo1 de una final: es momento clave |
| M2 | En un momento clave, Temple y Concentración: Competidor +3, Ambicioso +2, Mercenario −2 y el resto 0, con tope propio de ±3, aparte del de la moral; a igual resto, monótono (fast-check) | Atributo en 99: nunca pasa de 100 |
| M3 | **Líder en partida:** antes de cada serie, el titular con más Liderazgo en partida más el bono de su personalidad (Competidor y Ambicioso +5; Leal con 2 o más temporadas en el club +5); empate, el de más partidas oficiales en el club | Equipo con un solo titular con bono |
| M4 | **Llamadas del líder:** su personalidad inclina el riesgo del equipo en objetivos y peleas: Ambicioso y Competidor, más; Leal y Casero, menos; Equilibrado y Mercenario, nada. Con tope y causa en el registro | Líder muerto: sus llamadas siguen, como el shotcalling (P8 del plan 08) |
| M5 | Sube `SIM_VERSION`; las bandas K de la simulación siguen en verde sin ensanchar | — |

### Bandas e interfaz

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| B1 | **Bandas** (grupo lento), 10 temporadas con varias semillas: la parte de Leal que cambia de club al año es menor que la de Mercenario; la moral media por personalidad, las peticiones por jugador y año y los cambios de personalidad por temporada (entre el 1 y el 5 % de los jugadores) quedan en su banda | Contenido ficticio |
| U1 | Tooltip de la ficha con lo que le importa y sus rasgos más marcados, en palabras y sin cifras | Personalidad estimada por el scouting (S7): sin rasgos hasta tener conocimiento alto |
| U4 | **La personalidad ajena hereda la estimación de S7:** con conocimiento bajo se ve «Probablemente X» con su confianza, nunca «Desconocida»; los desgloses de otros equipos no citan la personalidad real | **Conocimiento bajo: se ve una estimación, nunca «Desconocida»** |
| U2 | Cada desglose con línea «Personalidad» (oferta, moral, charla, petición, entrenamiento, partida) la nombra con su icono | ES y EN; lector de pantalla |
| U3 | Aviso de cambio en Inicio con el motivo; la ficha guarda la personalidad anterior; el líder se ve en Plantilla y en la previa; cabe a 1280×720 | Dos cambios en el mismo cierre: dos avisos |

## 3. Inventario: dónde actúa hoy

Solo la personalidad del **jugador** (plan 17). Las de draft (coaches y equipos, planes 07, 11, 18, 29, 36 y 37) son otro catálogo y no entran.

| Plan | Mecanismo | Tamaño | Estado |
| --- | --- | --- | --- |
| [17](17-decisiones-de-jugadores.md) | Pesa seis factores al decidir ofertas, renovaciones y agencia libre; el Leal no presiona tras una oferta rechazada (N4) | Grande: decide quién ficha | Aprobado, sin código (#1614–#1616) |
| [17](17-decisiones-de-jugadores.md), C3 | Estimada desde Leaguepedia: años en el club, cambios, regiones, clubes mejores | — | Hecho (#1615) |
| [19](19-scouting.md), S7 | Estimación («Probablemente X») sin conocimiento alto | — | Aprobado |
| [21](21-moral-y-quimica.md), O4 | Multiplica los motivos de moral (ambicioso: derrotas; mercenario: contrato), sin cifras | Sin fijar | Aprobado (#1649) |
| [21](21-moral-y-quimica.md), K1 | Suplente con moral baja y personalidad ambiciosa pide minutos; si no, conflicto | Pequeño | Aprobado (#1653) |
| Regens (#1685) | Multiplica la probabilidad de retirarse (Competidor ×0,75 a Ambicioso ×1,15); reparto de los regens | Mediano | En revisión |
| [16](16-curvas-de-edad.md) | Cita la Ética de trabajo como «personalidad» en la tabla de grupos; no lee el catálogo | — | Aprobado |

**Huecos:** la charla, el vestuario, la química, el entrenamiento y los malos momentos no la leen; O4 no tiene números; nada dice si cambia ni qué llega a la partida; el líder en partida es un dato fijo del contenido; prensa y streaming no la miran.

## 4. Diseño

### Un solo catálogo

`PLAYER_PERSONALITIES` (plan 17, C2) pasa de «pesos de decisión» a **pesos más una fila por sistema**. Cada sistema lee su fila y nunca pregunta por el nombre de la personalidad. Una fila entra en el catálogo en el mismo PR que el sistema que la usa: nada de campos previstos para más adelante.

```
personalidad = { pesos: por factor (plan 17), efectos: { moral, charla, química, entrenamiento, retirada, momentoClave, liderazgo } }
```

- **Origen:** sin cambios. Reales, por la regla C3 del plan 17; regens, por el reparto real (#1685, G7); ficticios, por semilla.
- **Cambia rara vez** ([P1](#8-decisiones-del-usuario-16-12-2026)): por hechos claros o con la edad, como mucho una vez por temporada (ver «Cambios de personalidad»). La de partida sale del contenido; la actual, de los hechos `player.personalityChanged`.
- **Visible:** siempre en tus jugadores; en el resto, como estimación según el scouting (S7). El tooltip muestra solo los dos o tres rasgos que más se apartan de ×1, en palabras, y cada desglose lleva su línea ([P3](#8-decisiones-del-usuario-16-12-2026)).
- **Tamaño:** multiplicadores de ×0,5 a ×1,5 sobre motivos que ya existen, un umbral desplazado o unos pocos puntos con tope. En punto fijo; el único azar nuevo es el del cambio por edad, con su flujo.

### Cambios de personalidad

Se miran una vez, al cerrar la temporada, antes de la pretemporada. Gana la primera regla que se cumpla; si ninguna, la edad.

| Regla | De | A | Motivo en el aviso |
| --- | --- | --- | --- |
| Gana Worlds con su club | Ambicioso | Leal | «Ganó Worlds con su club» |
| Vendido sin querer irse, o libre tras pedir renovar | Cualquiera salvo Mercenario | Mercenario | «Su club lo dejó ir» |
| Edad: desde los 29, un 10 % por temporada | Ambicioso, Mercenario, Casero o Competidor; Equilibrado solo hacia Leal | Leal con 4 o más temporadas en su club; si no, Equilibrado | «Veterano: ya no le mueve lo mismo» |

- El 10 % sale del flujo `personality`, derivado de semilla, temporada y jugador (plan 05), en punto fijo.
- Hecho `player.personalityChanged`: `player`, `season`, `from`, `to`, `reason` (`worlds`, `released` o `age`). El estado de la carrera guarda la personalidad actual de quien cambió.
- La IA y la retirada leen la actual. El scouting no revela un cambio de una personalidad desconocida.

### Efectos por personalidad

Equilibrado: todo ×1, la base de cada plan. «—» es ×1.

| Sistema | Ambicioso | Leal | Mercenario | Casero | Competidor |
| --- | --- | --- | --- | --- | --- |
| Ofertas y renovaciones (17) | Pesa `ambition` | Pesa `loyalty` | Pesa `money` | Pesa `home` | Pesa `minutes` |
| Peticiones (17) | Listón más alto sin playoffs ni internacional (D3) | Ignora puntos negativos de `ambition` (D2) | Renovar antes si cobra poco (D5) | Pendiente de idiomas (D4) | Minutos antes (D1) |
| Moral: resultados (21) | Derrotas y títulos ×1,5 | — | ×0,75 | — | — |
| Moral: contrato y ofertas (21) | — | Oferta rechazada ×0,5 | ×1,5 | — | — |
| Moral: banquillo (21) | — | — | — | — | ×1,5 |
| Malos momentos: sin playoffs, descenso (21) | ×1,5 | ×0,5 | ×0,75 | — | — |
| Base de moral (21) | — | — | — | 55 fuera de su región hasta aprender el idioma | — |
| Charla (21) | Exigir ×1,5; calmar ×0,75 | Animar ×1,5 | Todas ×0,5 | Calmar ×1,5 | Exigir ×1,25 |
| Vestuario (21) | — | Referente: frena la bajada del resto (K2) | — | — | — |
| Química (21) | — | ×1,25 con compañeros de más de un año | — | Nacionalidad compartida ×1,5 | — |
| Entrenamiento (20) | — | — | ×1,1 en su último año | — | ×1,1 de suplente |
| Retirada (#1685) | ×1,15 | ×1,1 | ×0,85 | ×1 | ×0,75 |
| Momento clave: Temple y Concentración (partida) | +2 | — | −2 | — | +3 |
| Bono para ser líder (partida) | +5 | +5 con 2 o más temporadas en el club | — | — | +5 |
| Llamadas como líder (partida) | Más riesgo | Menos riesgo | — | Menos riesgo | Más riesgo |
| Prensa (22, Fase 8) | Exige refuerzos | Defiende al club | Habla de su contrato | — | Pide jugar |

- **Despido del manager** (plan 14 §6): ninguna regla nueva. El Leal es leal al club, no al manager, y su factor `loyalty` ya lo recoge. «Conoce al manager» es una línea de ese mismo factor y va por confianza ([ampliación del plan 21](21-quimica-con-staff-y-manager.md), G7).
- **Streaming y popularidad:** la popularidad sale de títulos y nivel (#1685) y la personalidad no la toca. Si se aprueba el streaming del plan de regens, se puede bajar el umbral del Mercenario allí.
- **Ética de trabajo:** atributo aparte (T2). La personalidad solo añade los dos ×1,1 de T1, después de la ética.

### Qué llega a la partida

| Efecto | Cómo llega | Cuándo |
| --- | --- | --- |
| Moral, charla, vestuario, malos momentos | Indirecto, por la moral, que entra en la partida con #1652 | La lógica, con #1649 y #1653 (no esperan); el efecto en la partida, con la cadena `sim:` tras el cierre de la 3.5 |
| Química | Indirecto, por la química de la carrera | Con #1650: aplicarla en la carrera espera, como allí |
| Entrenamiento | Indirecto, por los atributos | Con el plan 20, que es estado de la carrera, sin subir `SIM_VERSION` |
| Momento clave (M1, M2) | **Directo**: Temple y Concentración en finales y games decisivos, causa `personality` en la capa mental | Cadena `sim:`, tras el cierre de la 3.5 ([P2](#8-decisiones-del-usuario-16-12-2026)) |
| Líder y llamadas (M3, M4) | **Directo**: el líder sale de Liderazgo en partida y la personalidad (sustituye al dato fijo del contenido) e inclina el riesgo de objetivos y peleas, con tope; causa `leaderCalls` | Cadena `sim:`, tras el cierre de la 3.5; si la táctica del [plan 47](47-tactica.md) ya está, usa su palanca de riesgo |
| Peticiones, ofertas, cambios, retirada, prensa | No | — |

- Los topes y la inclinación del riesgo se calibran para que las bandas K no se muevan (M5); los valores de la tabla son de partida.
- Lo directo vale en toda partida con jugadores: carrera, Torneo y draft rápido, como el resto de la capa mental.

### Hechos y versiones

- **Un hecho nuevo**, `player.personalityChanged`. El resto de efectos va en el `reason` o los `components` del hecho que ya existe (`morale.changed`, `player.requested`, `market.offerAnswered`).
- **`SIM_VERSION`:** sube solo con M1–M4, por la cadena `sim:`. **`content_version`:** cambia al modificar `PLAYER_PERSONALITIES`. Los umbrales de peticiones quedan fuera.
- **Carreras guardadas:** la personalidad sale del contenido (#1615); sin cambios previos, nada que migrar.

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Demasiados efectos para explicarlos | Solo se ven los que se apartan de ×1, siempre con su línea y en palabras |
| Una personalidad mejor que otra | Cada una tiene a favor y en contra; bandas B1 |
| Doble cuenta con los pesos del plan 17 (el Leal ya se queda) | Las peticiones solo desplazan umbrales; la decisión sigue en la utilidad |
| Estimaciones reales con poca señal amplifican errores | Efectos pequeños y marcados como estimados, como en el plan 17 |
| Cambios que parecen azar | Solo tres reglas, una por temporada como mucho, siempre con aviso y motivo; bandas B1 |
| El líder por personalidad mueve las bandas de la partida | Bono pequeño frente a Liderazgo en partida, topes y M5 en la cadena `sim:` |

## 6. Qué cambia en otros planes

- [Plan 17](17-decisiones-de-jugadores.md): umbrales de peticiones por personalidad (D1–D5).
- [Plan 21](21-moral-y-quimica.md): O4 con los números de §4, motivos nuevos (O3, O4), charla (K1), referente (K2) y química (Q1).
- [Plan 20](20-entrenamiento-y-scrims.md): T1 se suma a T2.
- Regens (#1685): sus multiplicadores de retirada pasan a la fila `retirada` del catálogo, sin cambiar sus valores.
- [Plan 08](08-simulacion-de-partida.md): el líder en partida deja de ser un dato fijo; causas `personality` y `leaderCalls`.
- Plan 22 (Fase 8): el tono de las declaraciones por personalidad.

## 7. Troceado

Issues con la plantilla «Tarea de plan», en el tablero. **`sim:`** = espera al cierre de la 3.5 y va por la cadena.

| # | Issue | Tests | Fase | Depende de |
| --- | --- | --- | --- | --- |
| 1 | [#1709](https://github.com/nbfrodri/riftlegends/issues/1709) `personality`: one catalog with effects by system | X1–X5 | 6 | #1614 |
| 2 | [#1710](https://github.com/nbfrodri/riftlegends/issues/1710) `personality`: changes by events and by age | V1–V5 | 6 | 1, #1617, #1618 |
| 3 | [#1711](https://github.com/nbfrodri/riftlegends/issues/1711) `market`: requests shaped by personality | D1–D5 | 6 | 1, #1618; D5 tras #1671 |
| 4 | [#1712](https://github.com/nbfrodri/riftlegends/issues/1712) `ui`: personality traits, breakdown lines and change notices | U1–U3, V6 | 6 | 1–3 |
| 5 | [#1713](https://github.com/nbfrodri/riftlegends/issues/1713) `morale`: personality rows for reasons, bad moments and home base | O1–O4 | 7 | 1, #1649 |
| 6 | [#1715](https://github.com/nbfrodri/riftlegends/issues/1715) `morale`: team talk and the dressing-room referent | K1, K2 | 7 | 5, #1653 |
| 7 | [#1717](https://github.com/nbfrodri/riftlegends/issues/1717) `morale`: personality in chemistry and training | Q1, T1, T2 | 7 | 1, #1650, #1642 |
| 8 | [#1718](https://github.com/nbfrodri/riftlegends/issues/1718) `sim`: key moments and the in-game leader by personality | M1–M5 | 7, `sim:` | 1 |
| 9 | [#1719](https://github.com/nbfrodri/riftlegends/issues/1719) `test(calibration)`: personality bands over 10 seasons | B1 | 7 | 2–7 |

Cada issue amplía la guía `docs/guia/personalidad.md`, que crea el 4.

## 8. Decisiones del usuario (16-12-2026)

| # | Pregunta | Decisión |
| --- | --- | --- |
| P1 | ¿Cambia la personalidad durante la carrera? | **Sí, en los dos sentidos:** por hechos claros (Ambicioso que gana Worlds con su club, a Leal; dejado ir por su club, a Mercenario) y con la edad (los veteranos, a Equilibrado o Leal). Determinista, raro, con aviso y motivo, y como mucho un cambio por temporada |
| P2 | ¿Entra directamente en la partida? | **Las tres cosas:** de forma indirecta por moral, química y entrenamiento; un efecto pequeño y con tope en momentos clave (finales y games decisivos); y decide el líder en partida, cuyas llamadas reflejan su personalidad. Lo directo, por la cadena `sim:` tras la 3.5 |
| P3 | ¿Cuánto se ve de sus efectos? | **Tooltip con dos o tres rasgos** y su línea en cada desglose |
