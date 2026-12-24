# Plan 54: rivalidades entre clubes y ánimo de la afición

- **Estado:** aprobado por el usuario (24-12-2026), con las [decisiones de §5](#5-decisiones-del-usuario-24-12-2026); troceado en [§4](#4-troceado). Issue [#2010](https://github.com/nbfrodri/riftlegends/issues/2010).
- **Fase:** 7, con el [plan 21](21-moral-y-quimica.md).
- **Espera a:** #1649 (motor de la moral), solo para el efecto; #2017 y #2018 (popularidad de la plantilla y afición en pantalla). No necesita #1728: la rivalidad guarda sus propios motivos y el historial de cruces de la Fase 8 solo lo enlazará.
- **Ya decidido:** rivalidad solo entre clubes; la afición se queja del club, nunca de una persona; efecto pequeño y con tope sobre la moral; aviso solo cuando cambia la palabra. El **tamaño** de la afición es del [plan 30](30-aficion-y-prestigio.md), cambia una vez al año y este plan no lo toca.

**Conclusión.** Dos valores que se mueven solos: cuánto rivalizan dos clubes y cómo está la afición esta semana. Van en cadena: la rivalidad solo pesa en el ánimo, y el ánimo solo pesa, poco, en la moral. Sin azar, y con la misma regla para los clubes de la IA.

## Cómo se le explica al jugador

Las finales, las eliminatorias y los fichajes directos entre dos clubes crean una rivalidad, que se enfría si dejan de cruzarse. Tu afición tiene un ánimo que cambia cada semana: ganar a un rival la alegra el doble y perder contra él le duele el doble. También nota los títulos y la venta de un jugador querido. Una afición contenta sube un poco la moral de tu equipo; una enfadada la baja un poco.

| Dónde | Qué ve |
| --- | --- |
| Previa de la serie | «Gran rivalidad» y su motivo: «Dos finales y un fichaje directo desde 2027» |
| Ficha del club | «Rivales»: hasta tres, con palabra y motivos |
| Inicio, junto a la directiva | «Afición: Contenta» y qué la movió: «Ganasteis a T1, vuestro rival» |
| Tooltip del ánimo | Los motivos de las últimas cuatro semanas, con flecha y palabra |
| Moral del jugador (plan 21) | La línea «La afición», cuando suma o resta |
| Avisos de Inicio | Solo si cambia la palabra de tu afición o de una de tus rivalidades |

## 1. Lista de tests

### Rivalidad (`packages/core/career/rivalries.ts`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | Una final, una serie de eliminatorias o un fichaje directo suman; la fase regular, no | Fichaje de un agente libre: no es directo |
| R2 | Es la misma para los dos clubes, entre 0 y 100, y una temporada suma como mucho 35 (fast-check) | Cuatro finales el mismo año |
| R3 | Cada pretemporada baja un 30 %; sin cruces, desaparece | De 100 a nada: cinco años |
| R4 | La palabra y los motivos guardados explican de dónde viene | Rivalidad que baja de 20: sale de la lista |
| R5 | Una carrera nueva empieza con las finales reales ([D1](#5-decisiones-del-usuario-24-12-2026)) | Club sin finales: sin rivales |

### Ánimo (`packages/core/career/fans-mood.ts`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | Ganar nunca baja el ánimo y perder nunca lo sube (fast-check); contra un rival, el doble | Rival con «Pique»: cuenta igual que otro club |
| A2 | Perder contra un club de menos prestigio duele más que contra uno mayor | Mismo prestigio en ligas distintas |
| A3 | Vender a un titular «Popular» o «Estrella» lo baja; si se retira o acaba contrato, no | Vendido a un rival: el doble |
| A4 | Cada semana vuelve un 10 % hacia «Tranquila»; siempre entre 0 y 100 | Pretemporada sin series |
| A5 | El ánimo es del club: si cambias de club, encuentras el suyo | Despedido y sin club |
| A6 | **Efecto:** solo, no mueve la moral de un jugador más de una palabra | «Enfadada» toda la temporada |
| A7 | Los motivos de la afición solo admiten club, rival, competición y hecho; un jugador solo aparece como «venta de…» | Todas las claves de los catálogos ES y EN |

### Carrera y pantallas

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | Cerrar y reabrir da los mismos valores, motivos y avisos | A mitad de semana |
| C2 | Una carrera anterior abre igual: sin rivalidades y con la afición tranquila | Quinta temporada |
| C3 | **Bandas**, 10 temporadas: cada club con 0 a 4 rivales y entre el 40 y el 70 % de las semanas con la afición tranquila | Club que lo gana todo |
| U1 | Cada sitio de la tabla cabe a 1280×720; captura de la previa, la ficha e Inicio | Sin rivales; lector de pantalla |

## 2. La regla

Valores de partida; los fija la calibración (C3).

| Rivalidad | Puntos | | Palabra | Desde |
| --- | --- | --- | --- | --- |
| Final entre los dos | +25 | | Sin rivalidad | 0 |
| Serie de eliminatorias | +10 | | Pique | 20 |
| Fichaje directo de un titular | +10 | | Rivales | 40 |
| Pretemporada | −30 % | | Gran rivalidad | 70 |

| Ánimo (empieza en 50) | Cambio | | Palabra | Desde |
| --- | --- | --- | --- | --- |
| Ganar a un club de menos o de más prestigio | +1 o +2 | | Enfadada | 0 |
| Perder contra uno de más o de menos prestigio | −1 o −2 | | Inquieta | 20 |
| La serie es contra «Rivales» o más | ×2 | | Tranquila | 40 |
| Título | +20 | | Contenta | 60 |
| Vender a un titular «Popular» o «Estrella» | −8 o −15 | | Eufórica | 80 |
| Fichar a uno así | +4 o +8 | | | |

**Rachas:** no llevan regla propia. Con dos series por semana, ganarlas siempre a clubes menores deja la afición en unos 70 puntos y perderlas siempre contra mayores, en unos 30.

**Efecto en la moral:** una línea semanal para toda la plantilla, +1 con «Contenta», +2 con «Eufórica», −1 con «Inquieta» y −2 con «Enfadada». Llega a la partida solo a través de la moral (#1652), dentro de su tope.

**Con las finales reales hasta 2025,** medido con esta regla sobre el palmarés del juego (`player-honours.json`): Gen.G y T1 empiezan como «Rivales» (55), igual que G2 Esports y Movistar KOI (46). Bilibili Gaming y Top Esports, con «Pique» (30). Nadie empieza en «Gran rivalidad».

## 3. Dónde vive

- **Estado de la carrera,** no cálculo al vuelo: el núcleo no lee el historial, que está en SQLite. Una lista de parejas con sus puntos y sus tres últimos motivos, y un ánimo por club con los suyos.
- **Sin migración:** campos opcionales, como los del mercado. Si #1654 abre una para la moral, van en ella. Una versión anterior de la app no abre la carrera.
- **Sin hechos nuevos:** todo sale de `competition.seriesRecorded`, `competition.stageFinished` y `market.transferred`.
- **Cuándo:** la rivalidad, al jugarse la serie o cerrarse el fichaje; el ánimo, al cerrar la semana, como el [ranking](51-ranking-mundial.md).
- **No se cuenta dos veces:** el ánimo no cambia el tamaño de la afición, los ingresos, los objetivos ni la confianza de la directiva, que ya leen los resultados. La moral sí los lee; por eso la línea de la afición es pequeña y la vigila A6.

## 4. Troceado

| # | Issue | Tests | Depende de |
| --- | --- | --- | --- |
| 1 | [#2036](https://github.com/nbfrodri/riftlegends/issues/2036) `feat(core): club rivalries from finals, playoffs and direct transfers` | R1–R5, C1 y C2 en su parte | — |
| 2 | [#2037](https://github.com/nbfrodri/riftlegends/issues/2037) `feat(core): weekly mood of the fans with its reasons` | A1–A5, A7, C1, C2 | #2036, #2017 |
| 3 | [#2038](https://github.com/nbfrodri/riftlegends/issues/2038) `morale: the fans' mood as a weekly reason` | A6 | #2037, #1649 |
| 4 | [#2039](https://github.com/nbfrodri/riftlegends/issues/2039) `feat(desktop): rivals in the preview and club card, fans' mood in Home` | U1 | #2037, #2018 |
| 5 | [#2040](https://github.com/nbfrodri/riftlegends/issues/2040) `test(calibration): rivalries and mood over ten seasons` | C3 | #2038, #1619 |

#2038 y #2039 actualizan la guía ([idioma y química](../guia/idioma-y-quimica.md) y [carrera](../guia/carrera.md)).

## 5. Decisiones del usuario (24-12-2026)

Todas las recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| D1 | ¿Con qué rivalidades empieza una carrera nueva? | **Con las de las finales reales** hasta el año anterior |
| D2 | ¿Cuánto tarda en enfriarse la mayor rivalidad sin cruces? | **Unos cinco años** |
| D3 | ¿Cuánto pesa la afición en la moral? | **Un poco,** hacia arriba y hacia abajo |
