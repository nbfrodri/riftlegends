# Plan 49: la personalidad del jugador en todos los sistemas

- **Estado:** propuesto (16-12-2026), pendiente de las [preguntas de §8](#8-preguntas-para-el-usuario). Petición del usuario del 16-12: que la personalidad influya en muchos aspectos del jugador, no solo en las ofertas.
- **Fase:** 6 (catálogo, peticiones) y 7 (moral, charla, química y entrenamiento), con cada sistema.
- **Depende de:** decisiones de los jugadores ([plan 17](17-decisiones-de-jugadores.md): catálogo y estimación), moral y química ([plan 21](21-moral-y-quimica.md)), entrenamiento ([plan 20](20-entrenamiento-y-scrims.md)), curvas de edad ([plan 16](16-curvas-de-edad.md)), regens y retiradas (ampliación del plan 16, [#1685](https://github.com/nbfrodri/riftlegends/pull/1685), en revisión), scouting ([plan 19](19-scouting.md)), valor de mercado (ampliación del [plan 30](30-finanzas.md), [#1671](https://github.com/nbfrodri/riftlegends/pull/1671), en revisión) y despido del manager ([plan 14 §6](14-carrera.md#6-ampliación-despido-y-cambios-de-club-1059)).
- **Ya decidido y no se reabre:** las seis personalidades y sus pesos en las ofertas; la de los jugadores reales sale de su historial en Leaguepedia y va marcada (plan 17, C3 y P2); se ve siempre en la ficha (plan 17, P1), salvo en jugadores poco conocidos por el scouting (plan 19, S7); la personalidad pesa los motivos de la moral (plan 21, O4) y el suplente ambicioso pide minutos (plan 21, K1); la Ética de trabajo es un atributo estable, aparte de la personalidad ([plan 34](34-atributos-nuevos.md)).

## 1. Objetivo y alcance

Hoy la personalidad del jugador pesa sus decisiones de mercado y se cita suelta en otros planes, cada uno con su regla. Este plan la convierte en **un solo modelo**: un catálogo de datos con una fila de efectos por sistema, pequeños, deterministas y siempre con su línea en el desglose.

| Entra | Queda fuera |
| --- | --- |
| Inventario de dónde actúa ya la personalidad (§3) | Las personalidades de draft de coaches y equipos ([plan 07](../archive/plans/07-ia-de-draft.md)): son otra cosa |
| Catálogo único con los efectos por sistema | Los números de la retirada: viven en el plan de regens (#1685) |
| Efectos en peticiones, moral, charla, vestuario, química y entrenamiento | Prensa y declaraciones (plan 22, Fase 8): aquí solo el tono propuesto |
| Qué efectos llegan a la partida y cuándo | Naturalezas ([plan 40](40-naturalezas-de-jugador.md)): dicen cómo juega, no cómo es |

## Cómo se le explica al jugador

Cada jugador tiene una personalidad que dice qué le importa: ganar, su club, el dinero, su tierra o jugar. Esa personalidad no solo decide si acepta una oferta: también cuándo te pide cosas, cuánto le afecta una derrota o el banquillo, cómo recibe tu charla y cuánto se esfuerza en algunos momentos. Un ambicioso sufre más las derrotas y responde a la exigencia; un leal aguanta los malos momentos y calma al vestuario; a un mercenario le mueve el contrato. Siempre que la personalidad cambia algo, el motivo lo dice («Ambicioso: le duelen más las derrotas»). No cambia durante la carrera y no juega por él: en la partida solo se nota a través de su moral, su química y lo que entrena.

| Dónde | Qué ve |
| --- | --- |
| Ficha de jugador | Personalidad con icono; el tooltip dice qué le importa y sus dos o tres rasgos más marcados en palabras |
| Tooltip de la moral | Línea «Personalidad» junto al motivo que multiplica |
| Charla del equipo | Lo que espera el staff de cada tono, con quién reaccionará mejor o peor |
| Peticiones en Inicio | El motivo cita la personalidad («Competidor: no aguanta el banquillo») |
| Entrenamiento | «+10 % por su personalidad» en la mejora de la semana, cuando aplica |
| Guía | Una página nueva, `docs/guia/personalidad.md`, al implementar |

## 2. Lista de tests

### Catálogo y modelo (`packages/contracts`, contenido)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| X1 | `PLAYER_PERSONALITIES` tiene las seis del plan 17; cada una, sus pesos de decisión y una fila de efectos por sistema en punto fijo, cada multiplicador entre 5.000 y 15.000 | Equilibrado: todo 10.000 |
| X2 | Cada sistema lee solo su fila: cambiar en el catálogo el efecto de un sistema no cambia el resultado de otro (fast-check) | Personalidad sin la fila de un sistema: el esquema la rechaza |
| X3 | Dos jugadores iguales con distinta personalidad solo difieren en las líneas «Personalidad» de cada desglose (amplía P6 del plan 17) | Equilibrado frente a Equilibrado: idénticos |
| X4 | Toda línea «Personalidad» dice la personalidad y el efecto en palabras, y el desglose sigue sumando el resultado (como P5 del plan 17) | Efecto ×1: no sale línea |
| X5 | **Fija:** ningún hecho de la carrera cambia la personalidad; cerrar y reabrir da la misma ([P1](#8-preguntas-para-el-usuario)) | Regen: la recibe al nacer (#1685, G7) |
| X6 | Añadir los efectos no cambia ninguna partida: goldens de la semilla 42 y de la temporada real iguales; solo cambia `content_version` | Antes de que la moral entre en la partida (#1652) |

### Peticiones (`packages/core/market`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| D1 | El Competidor pide minutos tras un tercio del split en el banquillo; el resto, tras la mitad (R2 del plan 17) | Competidor recién fichado |
| D2 | El Leal no pide salir por resultados ni por la primera oferta rechazada; sí por moral «Muy baja» 4 semanas (O6 del plan 21) | Leal en su último año de contrato |
| D3 | El Ambicioso pide salir tras una temporada sin playoffs ni internacional si su utilidad cae bajo su listón (R3 del plan 17) | Primera temporada en el club: no pide salir (R3) |
| D4 | El Casero importado que no habla el idioma de trabajo pide volver a su región al acabar su primera temporada | Aprende el idioma antes: no la pide |
| D5 | El Mercenario pide renovar con dos años de contrato si su valor de mercado (#1671) pasa su sueldo en un 25 % | Sin valor de mercado todavía: no la pide |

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

### Bandas e interfaz

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| B1 | **Bandas** (grupo lento), 10 temporadas con varias semillas: la parte de Leal que cambia de club al año es menor que la de Mercenario; la moral media por personalidad y las peticiones por jugador y año quedan en su banda | Contenido ficticio |
| U1 | Tooltip de la ficha con lo que le importa y sus rasgos más marcados, en palabras y sin cifras | Personalidad «Desconocida» por el scouting (S7): sin rasgos |
| U2 | Cada desglose con línea «Personalidad» (oferta, moral, charla, petición, entrenamiento) la nombra con su icono | ES y EN; lector de pantalla |

## 3. Inventario: dónde actúa hoy

Solo la personalidad del **jugador** (plan 17). Las de draft (coaches y equipos, planes 07, 11, 18, 29, 36 y 37) son otro catálogo y no entran.

| Plan | Mecanismo | Tamaño | Estado |
| --- | --- | --- | --- |
| [17](17-decisiones-de-jugadores.md) | Pesa seis factores al decidir ofertas, renovaciones y agencia libre; el Leal no presiona tras una oferta rechazada (N4) | Grande: decide quién ficha | Aprobado, sin código (#1614–#1616) |
| [17](17-decisiones-de-jugadores.md), C3 | Estimada desde Leaguepedia: años en el club, cambios, regiones, clubes mejores | — | Aprobado (#1615) |
| [19](19-scouting.md), S7 | Oculta («Desconocida») sin conocimiento alto | — | Aprobado |
| [21](21-moral-y-quimica.md), O4 | Multiplica los motivos de moral (ambicioso: derrotas; mercenario: contrato), sin cifras | Sin fijar | Aprobado (#1649) |
| [21](21-moral-y-quimica.md), K1 | Suplente con moral baja y personalidad ambiciosa pide minutos; si no, conflicto | Pequeño | Aprobado (#1653) |
| Regens (#1685) | Multiplica la probabilidad de retirarse (Competidor ×0,75 a Ambicioso ×1,15); reparto de los regens | Mediano | En revisión |
| [16](16-curvas-de-edad.md) | Cita la Ética de trabajo como «personalidad» en la tabla de grupos; no lee el catálogo | — | Aprobado |

**Huecos:** las peticiones solo distinguen el factor `minutes`; la charla, el vestuario, la química, el entrenamiento y los malos momentos no la leen; O4 no tiene números; nada dice si cambia ni qué llega a la partida; prensa y streaming no la miran.

## 4. Diseño

### Un solo catálogo

`PLAYER_PERSONALITIES` (plan 17, C2) pasa de «pesos de decisión» a **pesos más una fila por sistema**. Cada sistema lee su fila y nunca pregunta por el nombre de la personalidad. Una fila entra en el catálogo en el mismo PR que el sistema que la usa: nada de campos previstos para más adelante.

```
personalidad = { pesos: por factor (plan 17), efectos: { moral, charla, peticiones, química, entrenamiento, retirada } }
```

- **Origen:** sin cambios. Reales, por la regla C3 del plan 17; regens, por el reparto real (#1685, G7); ficticios, por semilla.
- **Fija** durante la carrera ([P1](#8-preguntas-para-el-usuario)). Lo que cambia es el estado que ella pesa: moral, años en el club, contrato.
- **Visible:** siempre en tus jugadores; en el resto, según el scouting (S7). El tooltip muestra solo los rasgos que se apartan de ×1 ([P3](#8-preguntas-para-el-usuario)).
- **Tamaño:** multiplicadores de ×0,5 a ×1,5 sobre motivos que ya existen, o un umbral desplazado. Sin azar nuevo y en punto fijo.

### Efectos por personalidad

Equilibrado: todo ×1, la base de cada plan. «—» es ×1.

| Sistema | Ambicioso | Leal | Mercenario | Casero | Competidor |
| --- | --- | --- | --- | --- | --- |
| Ofertas y renovaciones (17) | Pesa `ambition` | Pesa `loyalty` | Pesa `money` | Pesa `home` | Pesa `minutes` |
| Peticiones (17) | Salir tras una temporada sin playoffs (D3) | No pide salir por resultados (D2) | Renovar antes si vale más (D5) | Volver a su región si no habla el idioma (D4) | Minutos antes (D1) |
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
| Prensa (22, Fase 8) | Exige refuerzos | Defiende al club | Habla de su contrato | — | Pide jugar |

- **Despido del manager** (plan 14 §6): ninguna regla nueva. El Leal es leal al club, no al manager, y su factor `loyalty` ya lo recoge.
- **Streaming y popularidad:** la popularidad sale de títulos y nivel (#1685) y la personalidad no la toca. Si se aprueba el streaming del plan de regens, se puede bajar el umbral del Mercenario allí.
- **Ética de trabajo:** atributo aparte (T2). La personalidad solo añade los dos ×1,1 de T1, después de la ética.

### Qué llega a la partida

| Efecto | Cómo llega | Cuándo |
| --- | --- | --- |
| Moral, charla, vestuario, malos momentos | Por la moral, que entra en la partida con #1652 | La lógica, con #1649 y #1653 (no esperan); el efecto en la partida, con la cadena `sim:` tras el cierre de la 3.5 |
| Química | Por la química de la carrera | Con #1650: aplicarla en la carrera espera, como allí |
| Entrenamiento | Por los atributos | Con el plan 20, que es estado de la carrera, sin subir `SIM_VERSION` |
| Liderazgo en partida | **Ninguno directo** ([P2](#8-preguntas-para-el-usuario)): lo miden Shotcalling y Liderazgo en partida | — |
| Peticiones, ofertas, retirada, prensa | No | — |

### Hechos y versiones

- **Sin hechos nuevos:** el multiplicador va en el `reason` o los `components` del hecho que ya existe (`morale.changed`, `player.requested`, `market.offerAnswered`).
- **`SIM_VERSION`:** no sube por este plan. **`content_version`:** sube al añadir cada fila.
- **Carreras guardadas:** la personalidad sale del contenido (#1615); nada que migrar.

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Demasiados efectos para explicarlos | Solo se ven los que se apartan de ×1, siempre con su línea y en palabras |
| Una personalidad mejor que otra | Cada una tiene a favor y en contra; bandas B1 |
| Doble cuenta con los pesos del plan 17 (el Leal ya se queda) | Las peticiones solo desplazan umbrales; la decisión sigue en la utilidad |
| Estimaciones reales con poca señal amplifican errores | Efectos pequeños y marcados como estimados, como en el plan 17 |

## 6. Qué cambia en otros planes

- [Plan 17](17-decisiones-de-jugadores.md): el catálogo gana la fila de peticiones (D1–D5).
- [Plan 21](21-moral-y-quimica.md): O4 con los números de §4, motivos nuevos (O3, O4), charla (K1), referente (K2) y química (Q1).
- [Plan 20](20-entrenamiento-y-scrims.md): T1 se suma a T2.
- Regens (#1685): sus multiplicadores de retirada pasan a la fila `retirada` del catálogo, sin cambiar sus valores.
- Plan 22 (Fase 8): el tono de las declaraciones por personalidad.

## 7. Orden

Cada fila entra con el issue de su sistema, sin issues propios de este plan: peticiones con #1618, moral con #1649, charla y vestuario con #1653, química con #1650 y entrenamiento con el plan 20. B1 y la guía, con el último.

## 8. Preguntas para el usuario

| # | Pregunta | Opciones | Recomendación |
| --- | --- | --- | --- |
| P1 | ¿Cambia la personalidad durante la carrera? | **A.** Fija, como la naturaleza. **B.** Puede cambiar una vez por hechos claros (5 años en un club, a Leal; 3 cambios en 3 años, a Mercenario), con noticia. **C.** Cambia con la edad (los veteranos tienden a Leal) | **A**: lo que cambia (moral, años en el club, contrato) ya está en el estado; una personalidad fija se aprende y se planifica |
| P2 | ¿Entra directamente en la partida? | **A.** No: solo por moral, química y entrenamiento. **B.** Un efecto pequeño en finales (Competidor y Ambicioso +temple; Mercenario −), por la cadena `sim:`. **C.** Decide quién es el líder en partida | **A**: el liderazgo ya lo miden Shotcalling y Liderazgo en partida; B y C suben `SIM_VERSION` y esperan a la 3.5 |
| P3 | ¿Cuánto se ve de sus efectos? | **A.** Tooltip con lo que le importa y sus dos o tres rasgos, más la línea en cada desglose. **B.** Una sección de la ficha con todos los efectos y sus números. **C.** Solo el nombre y la línea en los desgloses | **A**: se entiende sin leer tablas; los números quedan en la guía |
