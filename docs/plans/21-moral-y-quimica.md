# Plan 21: moral, química e idioma

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §7](#7-decisiones-del-usuario-16-12-2026); troceado en [§4](#4-troceado). Issue [#1055](https://github.com/nbfrodri/riftlegends/issues/1055).
- **Fase:** 7.
- **Depende de:** forma ([plan 57](57-forma-de-los-jugadores.md), Fase 7), decisiones de los jugadores ([plan 17](17-decisiones-de-jugadores.md): personalidad, minutos y peticiones), staff ([plan 29](29-staff.md): psicólogo), entrenamiento y scrims ([plan 20](20-entrenamiento-y-scrims.md)), la capa mental de la partida ([plan 08](08-simulacion-de-partida.md#ampliación-29-11-atributos-por-jugador-762)) y la pantalla Plantilla (plan 15).
- **Ya decidido y no se reabre:** nacionalidad e idioma: quien no habla el idioma de trabajo comunica peor y baja la química hasta que lo aprende; compartir nacionalidad suma química (22-11, [índice](../decisions/README.md#producto-y-alcance)); el psicólogo mejora moral y química con Motivación, Manejo de egos, Temple, Disciplina e Idiomas ([plan 29 §4](29-staff.md#4-qué-sistema-lee-cada-atributo)); la presión por ofertas rechazadas ya existe y este plan le da efecto ([plan 17](17-decisiones-de-jugadores.md), P5); las plazas de importados son del plan 17; la forma va aparte, en #1453.

## 1. Objetivo y alcance

La **moral** de cada jugador y la **química** de cada pareja pasan a ser un estado que cambia con lo que pasa en la carrera y se ve en **Plantilla**. Las dos suman o restan en la partida, poco y con su causa en el desglose. El **idioma** de trabajo frena a quien no lo habla hasta que lo aprende.

| Entra | Queda fuera |
| --- | --- |
| Moral por jugador: qué la mueve, cómo se ve y su efecto | Forma ([plan 57](57-forma-de-los-jugadores.md)) |
| Química por pareja que evoluciona, con nacionalidad e idioma | Química por naturalezas (descartada en el [plan 40](40-naturalezas-de-jugador.md)) |
| Idioma de trabajo, aprenderlo y su efecto en la comunicación | Plazas de importados y residencia ([plan 17](17-decisiones-de-jugadores.md)) |
| Conflictos por minutos y peticiones rechazadas | Prensa y declaraciones (Fase 8) |
| Psicólogo como calidad del sistema | |
| Charla del equipo en la preparación de cada serie ([P3](#7-decisiones-del-usuario-16-12-2026)) | |
| La IA con las mismas reglas | |

## Cómo se le explica al jugador

Cada jugador tiene una **moral**, de «Muy baja» a «Excelente». Sube con victorias, buenas actuaciones y minutos, y baja con derrotas, el banquillo o una oferta rechazada que quería; al pasar el ratón ves por qué. Una moral alta ayuda un poco a mantener la calma en la partida; una muy baja hace que pida salir o renueve peor. La **química** de las parejas clave (top y jungla, mid y jungla, ADC y support) crece jugando juntos, en partidas y scrims, más rápido si comparten nacionalidad. Quien no habla el **idioma de trabajo** de tu equipo comunica peor hasta que lo aprende, y lo aprende antes si un compañero habla el suyo. Tu psicólogo hace que la moral se recupere antes y que haya menos conflictos. En la preparación de cada serie puedes dar una **charla** al equipo: animar, calmar o exigir; según cómo vaya el equipo, sube o baja la moral.

| Dónde | Qué ve |
| --- | --- |
| Plantilla | Columnas Moral (palabra e icono) y Forma (#1453); bajo la tabla, las tres parejas con su química y su tendencia |
| Tooltip de la moral | Lo que la movió en las últimas semanas, con flecha y palabra («Derrota en la final», «Dos semanas sin jugar») |
| Ficha del jugador | Moral, idiomas que habla y «Aprendiendo coreano: a medias» |
| Contrato | Al ofrecer o vender, pareja que se rompe y estimación de series para recuperar su nivel en el aviso |
| Inicio | Avisos: un jugador descontento, un conflicto o una petición |
| Preparación de la serie | La charla del equipo con sus tres tonos y lo que espera el staff de cada uno |
| Registro de la partida | Causas «la moral del equipo» y «la química del equipo», como hoy la química |
| Guía | Se amplía [Idioma y química](../guia/idioma-y-quimica.md) con la moral, al implementar |

## 2. Lista de tests

### Moral (`packages/core/morale`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| O1 | Cada cambio de moral es un hecho con su motivo; la moral es el pliegue de esos hechos, entre 0 y 100 | Muchos motivos el mismo día: se suman con tope diario |
| O2 | Una victoria sube; derrota, banquillo y oferta rechazada que quería bajan; una final pesa más que la fase regular | Victoria con nota muy baja: sube igual. La nota solo cuenta en la forma ([plan 57](57-forma-de-los-jugadores.md#8-decisiones-del-usuario-26-12-2026), D2) |
| O3 | **Vuelta al centro:** sin motivos, la moral se acerca a su base cada semana; **mejor psicólogo, vuelta más rápida desde abajo** (fast-check sobre Motivación) | Sin psicólogo: valor base del plan 29 |
| O4 | La personalidad del plan 17 pesa los motivos: al ambicioso le pesan más las derrotas; al mercenario, el contrato | Personalidad estimada |
| O5 | **Efecto en la partida:** a igual resto, más moral nunca baja la probabilidad de ganar una disputa (fast-check); el efecto entra en temple y concentración con tope | Moral 0 y 100 |
| O6 | Moral «Muy baja» durante 4 semanas: el jugador pide salir (petición del plan 17) | Jugador con contrato que acaba ese año |
| O7 | Determinista y sin azar: mismos hechos, misma moral | Reabrir el día de un cambio |

### Química (`packages/core/morale`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| Q1 | Las tres parejas clave del plan 08 suben con cada partida oficial juntos y menos con cada game de scrim; con tope | Pareja que ya está en 80 |
| Q2 | Misma nacionalidad: subida más rápida | Sin dato de nacionalidad: subida normal |
| Q3 | Si uno de los dos no habla el idioma de trabajo y no comparten idioma, la química de la pareja tiene un tope más bajo hasta que lo aprende | Comparten un idioma que no es el de trabajo: sin tope |
| Q4 | Una pareja nueva empieza con la química de lo que jugaron juntos antes (dato real o carrera); si nunca, 40, el mínimo de los datos reales | Vuelve un excompañero |
| Q5 | **A igual resto, más química nunca baja la probabilidad** (fast-check), como hoy | Química media exacta en 50 |
| Q6 | Moral muy baja de los dos: la química de la pareja deja de subir | Uno muy bajo y otro alto |
| Q7 | Al fichar, vender, rescindir o cambiar un titular se comparan las parejas que salen y vuelven | Un suplente no rompe parejas. Cambiar al jungla puede romper dos |
| Q8 | Reabrir y repetir una serie de IA da las mismas partidas, incluso tras un cambio de club o temporada | Las series antiguas no suman mapas al abrir |

### Idioma (`packages/core/morale`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| L1 | El idioma de trabajo es el de la región del equipo (dato de la liga) | Equipo de LCP con varios idiomas: el de la liga |
| L2 | Quien no lo habla cuenta su Comunicación con una rebaja en las disputas, menor según aprende; al aprenderlo, sin rebaja | Comunicación 30 y sin idioma: eslabón débil de #762 con la rebaja |
| L3 | **Aprender:** cada semana en el equipo sube el progreso; más con Comunicación alta, con un compañero que habla su idioma y con Idiomas del psicólogo (fast-check: ninguno lo frena) | Jugador que se va a mitad del aprendizaje: lo conserva |
| L4 | Un idioma aprendido pasa a sus idiomas y cuenta en futuros equipos | Vuelve a su región |

### Conflictos y acciones

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| K1 | Un suplente con moral baja y personalidad ambiciosa pide minutos; si no los recibe en 4 semanas, conflicto: baja su moral y la química de su pareja con el titular | Suplente sin titular en su posición |
| K2 | Mejor Manejo de egos del psicólogo, menos conflictos (fast-check) | Sin psicólogo |
| K3 | La charla del equipo en la preparación cambia la moral según el tono y la situación, con su desglose; una por serie | Charla tras perder una final |

### IA, persistencia e interfaz

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| I1 | Los equipos de la IA siguen las mismas reglas; la IA elige sus charlas, si existen, con una regla fija | Equipo sin psicólogo |
| I2 | Cerrar y reabrir da la misma moral, química e idiomas | Carrera guardada antes del plan: moral en su base y química del contenido |
| I3 | Bandas en 10 temporadas: la moral media de los equipos queda en su banda y la química no sube sin límite | Equipo que gana todo |
| U1 | Plantilla con moral y química cabe a 1280×720; tooltip con los motivos | ES y EN; lector de pantalla |
| U2 | Capturas de Plantilla y del aviso en Inicio; E2E de un fichaje que no habla el idioma y su progreso | |

## 3. Diseño

### Moral

- Estado entero 0–100 por jugador, base 60. Se ve en cinco palabras (cortes a calibrar).
- **Motivos** con su peso: resultado de la serie (más en playoffs, finales e internacionales), minutos (titular o no), contrato y peticiones (plan 17), charla de la preparación (P3). La personalidad multiplica cada peso (O4).
- **Vuelta al centro** semanal hacia la base; la calidad del psicólogo (Motivación, Temple) la acelera desde abajo.
- **En la partida:** la media de la moral del equipo, centrada en 60, ajusta temple y concentración de cada jugador con un tope pequeño ([P1](#7-decisiones-del-usuario-16-12-2026)). Causa nueva `morale`.

### Química

Aprobado el 30-12, con el ritmo y el valor inicial decididos el 31-12, para [#1650](https://github.com/nbfrodri/riftlegends/issues/1650) y [#2259](https://github.com/nbfrodri/riftlegends/issues/2259).

- Top y jungla, mid y jungla, ADC y support conservan su química aunque cambien de club. Parten del contenido; una pareja nueva, de 40. Cada mapa oficial juntos suma menos cuanto menos falta para el tope de 75, y un tercio más si comparten nacionalidad. Un valor mayor que 75 no baja. La misma regla vale para la IA.
- **Ritmo** en [chemistry.ts](../../packages/core/competition/chemistry.ts): lo que suma un mapa va con el cuadrado de lo que falta, y el valor se guarda en centésimas. Un club juega unos 92 mapas al año (mediana). El aviso estima 2,5 mapas por serie.

| Mapas juntos, desde 40 | 12 | 24 | 60 | 92 | 184 | 276 |
| --- | --- | --- | --- | --- | --- | --- |
| Sin nacionalidad común | 53 | 59 | 66 | 69 | 71 | 73 |
| Con ella | 56 | 61 | 68 | 70 | 72 | 73 |

- **Clubes con las tres parejas en 75**, de 58, en una carrera real jugada con esta regla: 1 al empezar y 4, 8 y 3 al acabar las tres primeras temporadas. Con 3 puntos por mapa eran 26 tras dos.
- **Lo que cuesta un titular nuevo**, frente a tener las tres parejas en 70 (1.600 mapas por caso, mismas semillas, error de ±0,2 a ±0,5):

| Victorias de menos por cada 100 mapas | Recién llegado | 12 mapas | 24 mapas | 60 mapas |
| --- | --- | --- | --- | --- |
| Jungla nuevo (dos parejas) | 3,8 | 2,1 | 1,5 | 0,9 |
| Top o mid nuevo (una pareja) | 2,1 | 1,5 | 1,1 | 0,5 |

- La mejora cuenta desde la siguiente serie. Se reconstruye de las series de este año y del valor por pareja al cerrar el anterior. Cada serie de IA guarda los seis valores de salida para repetirla. Las series anteriores al cambio se respetan sin sumar mapas.
- En Plantilla se ve el nivel por pareja. En la partida sigue en «la química del equipo». En Contrato, el aviso sale al fichar, vender o rescindir; al cambiar la alineación llegará con su pantalla ([#1705](https://github.com/nbfrodri/riftlegends/issues/1705)), que ya tiene el cálculo hecho. Quedan para después los scrims, el idioma y la moral.

### Idioma

- Cada jugador gana `languages`, los de su nacionalidad (como el staff del plan 29; hoy solo tiene nacionalidad), y un progreso 0–100 en el idioma de trabajo de su equipo si no lo habla.
- **Rebaja de Comunicación** en las disputas: hasta un tercio sin idioma, 0 al aprenderlo. Valor a calibrar.

### Hechos y estado

| Hecho | Campos |
| --- | --- |
| `morale.changed` | `player`, `delta`, `reason` |
| `language.learned` | `player`, `language` |
| `squad.conflict` | `player`, `with`, `reason` |

- **`SIM_VERSION`:** sube al entrar la moral en la partida y al cambiar la química y el idioma (O5, Q5, L2). Van por la cadena `sim:` tras cerrar la Fase 3.5, con calibración.

## 4. Troceado

Issues del milestone de la Fase 7, en el tablero. **Espera** = espera al cierre de la 3.5; **`sim:`** = va por la cadena y sube `SIM_VERSION`.

| # | Issue | Tests | Espera |
| --- | --- | --- | --- |
| 1 | [#1649](https://github.com/nbfrodri/riftlegends/issues/1649) `morale`: facts, reasons and the weekly pull back to the base | O1–O4, O6, O7 | No |
| 2 | [#1650](https://github.com/nbfrodri/riftlegends/issues/1650) `morale`: career chemistry for the three key pairs | Q1 oficial, Q2, Q4, Q8 | Aprobado el 30-12. Q6 espera a la moral |
| 2b | [#2259](https://github.com/nbfrodri/riftlegends/issues/2259) Aviso de química en Contrato | Q7 | Con #1650. En la alineación, con #1705 |
| 3 | [#1651](https://github.com/nbfrodri/riftlegends/issues/1651) `morale`: working language and learning it | L1, L3, L4 | No |
| 4 | [#1652](https://github.com/nbfrodri/riftlegends/issues/1652) `sim`: morale, chemistry and language in the match | O5, Q3, Q5, L2 | `sim:` |
| 5 | [#1653](https://github.com/nbfrodri/riftlegends/issues/1653) `morale`: squad conflicts and the team talk | K1–K3 | No |
| 6 | [#1654](https://github.com/nbfrodri/riftlegends/issues/1654) `morale`: AI rules, saved career migration and season bands | I1–I3 | No |
| 7 | [#1655](https://github.com/nbfrodri/riftlegends/issues/1655) `ui`: morale and chemistry in Squad, the player card and Home alerts | U1, U2 | No |

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| La moral decide más que el nivel | Tope pequeño (O5) y bandas K sin ensanchar |
| Bucle: perder baja la moral y la moral hace perder | Vuelta al centro semanal y tope del efecto |
| Avisos constantes | Solo cambios de palabra y conflictos van a Inicio |
| Plantilla sin suplentes en muchos equipos | Los conflictos por minutos solo se dan con suplentes |

## 6. Qué cambia en otros planes

- [Plan 17](17-decisiones-de-jugadores.md): la moral entra como factor de sus decisiones y la petición de salir sale de O6.
- [Plan 08](08-simulacion-de-partida.md): causa `morale`, química de la carrera y rebaja de Comunicación por idioma.
- [Plan 20](20-entrenamiento-y-scrims.md): los scrims suben la química (Q1).
- [Ampliación: química con el staff y el manager](21-quimica-con-staff-y-manager.md) (aprobada el 16-12; troceada en #1770–#1780): confianza de cada jugador en su head coach, su coach de posición y su manager, y del staff en el manager.

## 7. Decisiones del usuario (16-12-2026)

Todas las recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| P1 | ¿Cuánto pesa la moral en la partida? | **Poco**, por temple y concentración, con tope |
| P2 | ¿Cómo se ve la moral? | **Cinco palabras** con los motivos en el tooltip, sin número |
| P3 | ¿Qué puede hacer el usuario? | **Una charla del equipo** por serie, en la preparación: animar, calmar o exigir |
| P4 | ¿Qué parejas tienen química? | **Las tres clave de hoy**: top y jungla, mid y jungla, ADC y support |
