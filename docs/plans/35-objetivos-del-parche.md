# Plan 35: objetivos que siguen el parche actual

- **Estado:** propuesta (02-12-2026). Issue [#889](https://github.com/nbfrodri/riftlegends/issues/889). Amplía las reglas del mapa del [plan 08](08-simulacion-de-partida.md) (M3) con los hallazgos de #886 (PR #888).
- **Fase:** 3.5 (simulación).
- **Depende de:** #888 (temporizadores de los fosos), #883 (torres del nexo) y el [plan 34](34-atributos-nuevos.md) (comparten `SIM_VERSION` y goldens).

## 1. Objetivo y alcance

Los objetivos salen cuando dice el parche que usa el juego (contenido con Data Dragon **16.23.1**, el parche 26.23), y cada dragón tiene su tipo y su efecto.

| Cambio | Hoy | Con el plan |
| --- | --- | --- |
| Minuto de adelanto | `minuteOf` pone 300 s en el minuto 5, que empieza a las 4:00: todo sale un minuto antes | Cada objetivo sale en su **segundo** exacto (dragón a las 5:00) |
| Reapariciones | Al minuto: un dragón tomado a las 9:50 vuelve a las 14:00 | Desde el segundo en que se tomó: vuelve a las 14:50 |
| Larvas y heraldo | Se van a las 14:00 y 19:00 | Se van a las 14:45 y 19:45 |
| Dragón anciano | A las 34:00 fijas, solo con alma | **6 min después del dragón del alma** |
| Tipos de dragón | No existen; cada dragón da 20.000 puntos en todas las disputas | Seis tipos con el orden del mapa elemental; cada tipo y su alma pesan en sus disputas |
| Temporizadores (#888) | Foso y minuto | También el tipo del siguiente dragón y el alma |

| Entra | Queda fuera |
| --- | --- |
| Tiempos, tipos, efectos, alma, anciano, contratos, i18n, temporizadores, bandas K35 y K36 | Atakhan: no existe en el parche del juego ([fuentes](#2-reglas-del-parche-con-fuentes)) |
| Medir en las timelines pro los tiempos de los objetivos (K35) | Venganza del dragón (resistencia ante el equipo con más dragones), salvo que lo pida K35 ([pregunta 3](#8-preguntas-para-el-usuario)) |
| | Oro de los objetivos del parche 26.1 ([pregunta 4](#8-preguntas-para-el-usuario)) |

## 2. Reglas del parche, con fuentes

Consultadas el 02-12-2026. Ningún parche posterior a 26.1 cambia estos tiempos según el historial de cada página.

| Objetivo | Regla | Fuente |
| --- | --- | --- |
| Dragón elemental | Primero a las **5:00**, de tipo aleatorio; reaparece **5 min** después de morir el anterior | [Wiki: Elemental drake](https://wiki.leagueoflegends.com/en-us/Elemental_drake) |
| Tipos | Cada nuevo dragón es de un elemento aún no elegido. Tras morir el segundo, el tercer tipo decide el mapa elemental y desde entonces **no cambia**. El cuarto dragón de un equipo le da el **alma** del elemento del mapa. Seis tipos: infernal, montaña, océano, nube, hextech y químtech (este vuelve antes del cambio de mapa desde V25.05) | Misma página |
| Dragón anciano | Tras el cuarto dragón de un equipo, el foso saca el anciano **6 min después**; reaparece a los 6 min. Buff de **150 s** | Misma página; [Wiki: Elder Dragon](https://wiki.leagueoflegends.com/en-us/Elder_Dragon) |
| Larvas del vacío | **Un grupo de 3** a las **8:00**, sin reaparición (V25.09); se van a las **14:45** (14:55 en combate) | [Wiki: Voidgrub](https://wiki.leagueoflegends.com/en-us/Voidgrub) |
| Heraldo | A las **15:00** (V25.09), una sola vez; se va a las **19:45** (19:55 en combate) y el barón sale en su sitio | [Wiki: Rift Herald](https://wiki.leagueoflegends.com/en-us/Rift_Herald) |
| Barón | A las **20:00** (V26.01, antes 25:00); reaparece a los **6 min**; buff de **180 s** | [Wiki: Baron Nashor](https://wiki.leagueoflegends.com/en-us/Baron_Nashor), [notas del parche 26.1](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/) |
| Atakhan | **Eliminado en el parche 26.1** («Atakhan has been removed from the game») | [Wiki: Atakhan](https://wiki.leagueoflegends.com/en-us/Atakhan), [notas del parche 26.1](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/), [avance de la temporada 2026](https://www.leagueoflegends.com/news/dev/dev-2026-season-one-gameplay-preview/) |

**Discrepancia:** la página del heraldo conserva en su historial el cambio de V25.S1.1 (se iba a las 24:45, con el barón a las 25:00), pero su texto dice 19:45 y la del vacío dice que el heraldo ocupa el foso hasta que sale el barón a las 20:00. Se usa 19:45.

Efectos de cada tipo (página [Dragon Slayer](https://wiki.leagueoflegends.com/en-us/Dragon_Slayer), última entrada V25.S1.3):

| Tipo | Por dragón (1 / 2 / 3 / 4) | Alma |
| --- | --- | --- |
| Infernal | 3 / 6 / 9 / 12 % de daño de ataque y poder | Explosión de daño adaptativo al golpear (recarga 3 s) |
| Montaña | 5 / 10 / 15 / 20 % de armadura y resistencia mágica (en 26.1, +15 % de vida del dragón) | Escudo tras 5 s sin recibir daño |
| Océano | Recupera 2 / 4 / 6 / 8 % de la vida perdida cada 5 s | Curación al hacer daño |
| Nube | 5 / 10 / 15 / 20 % de resistencia a ralentizaciones y velocidad fuera de combate | 15 % de velocidad; 60 % durante 6 s tras usar la definitiva |
| Hextech | 5 / 10 / 15 / 20 de aceleración de habilidades y % de velocidad de ataque | Daño verdadero y ralentización encadenada |
| Químtech | 6 / 12 / 18 / 24 % de tenacidad y de poder de curación y escudos | Por debajo del 50 % de vida, 13 % más de daño y de reducción de daño |

## 3. Lista de tests

### Tiempos (`packages/core/match`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| O1 | **Ningún objetivo antes de su segundo** (propiedad sobre semillas): cada hecho `grub`, `dragon`, `herald`, `baron` y `elder` cae en un segundo de partida ≥ el de su aparición; el primer dragón nunca antes de las 5:00 | Aparición justo al empezar un minuto (5:00 = minuto 6, segundo 0) |
| O2 | **Reaparición desde el segundo de la toma:** dragón tomado a las 9:50, el siguiente no antes de las 14:50; barón a las 22:10, el siguiente no antes de las 28:10 | Toma en el segundo 59 de un minuto |
| O3 | **Se van a su segundo:** larvas solo en [8:00, 14:45) y heraldo en [15:00, 19:45); el heraldo no reaparece | Larvas sin tomar a las 14:45: el foso queda vacío hasta las 15:00 |
| O4 | **Ventana de conversión:** un intento antes del segundo de aparición no toma ese objetivo y elige el siguiente de la lista | Intento a las 4:59 con el dragón a las 5:00 |
| O5 | **Anciano tras el alma:** no hay anciano sin alma; sale 6 min después del segundo del dragón del alma y reaparece 6 min después de tomarlo; sin hora fija | Alma a las 18:00 (anciano a las 24:00) y a las 40:00 (46:00); 3 dragones cada uno: dragones toda la partida |
| O6 | **J4, sin desplazar tiradas:** el segundo de cada disputa sigue siendo la primera tirada de su flujo; solo se reescala dentro de la ventana válida del minuto, sin tiradas nuevas. Una disputa sin ventana (líneas, peleas, asedios) da el mismo segundo que hoy | Ventana de un solo segundo |

### Tipos y efectos

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| O7 | **Orden del mapa elemental** (propiedad): los dos primeros dragones son distintos, el tercero distinto de ambos, y del tercero en adelante todos son del tipo del mapa; el alma es de ese tipo | Partida de 2 dragones: no hay mapa. 7 dragones (3 + 3 + alma) |
| O8 | **Reparto uniforme:** en 6.000 semillas, cada tipo es el primer dragón y el del mapa entre el 14 y el 19 % de las veces | — |
| O9 | **Flujo propio:** el orden sale de un ámbito RNG nuevo (`matchDrakes`); misma semilla, mismo orden en Linux y Windows; ningún otro flujo se mueve | — |
| O10 | **Tipos sin efecto, mismos resultados:** con todos los tipos al valor plano de hoy (20.000 en cada disputa, alma 60.000), la partida da los mismos ganadores, minutos y oro que con el reparto plano; solo cambia el campo nuevo `drake` | Golden de la semilla 42 |
| O11 | **Sin efectos duplicados:** en cada disputa, los puntos de la causa `dragons` son la suma, por dragón, del valor de su tipo en esa disputa; los de `soul`, el del tipo del alma. Ningún tipo cuenta fuera de sus disputas | Disputa de línea con 1 dragón de nube (0 puntos) |
| O12 | **Monotonía y simetría** (fast-check): un dragón más nunca baja la probabilidad de su lado en ninguna disputa; invertir lados invierte la probabilidad | Alma frente a 3 dragones |
| O13 | El anciano no depende del tipo: su buff es el de hoy | — |

### Contratos, temporizadores e interfaz

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| O14 | El hecho `dragon` lleva `drake` (tipo); el estado del mapa lleva por lado los tipos tomados y el del alma. Los logs antiguos sin ellos se leen igual | Log de `SIM_VERSION` 28 |
| O15 | El esquema de reglas no tiene `elder.first` ni `herald.respawn`, y tiene `herald.despawn` (y `drakes` desde el issue 4) | Carrera guardada con su copia del contenido (#850): la migración pasa sus reglas a la forma nueva, como en el plan 34 (N22); migrar dos veces no hace nada |
| O16 | El temporizador del foso de dragón (#888) dice el tipo del siguiente dragón y el segundo exacto; con alma, «Anciano» y su hora; las larvas y el heraldo, su hora de salida exacta | Log antiguo: sin tipo, como hoy |
| O17 | El registro y el resultado dicen «Dragón infernal para X» y «Alma infernal para X», en ES y EN; lector de pantalla incluido | Los seis tipos |

### Calibración (Monte Carlo)

K1 a K34 como están, **sin ensanchar ninguna banda**; las `test.fails` siguen igual. Se vigilan K2 (duración), K10 (objetivos tempranos), K11 (3 a 6 dragones), K16 (oro) y K19 a K21 (tomas y conversión).

| Banda | Qué mide | Se espera |
| --- | --- | --- |
| K35 Tiempos frente al pro | Minuto del primer dragón y del primer barón (P10, P50 y P90), % de partidas con alma y con anciano, en el pool real | P50 a ≤ 1 min del pro; P10 y P90 a ≤ 2 min; porcentajes a ≤ 8 pp. Referencia medida de las timelines de 2026 (issue 5) |
| K36 Equilibrio de tipos | 600 partidas por tipo de alma, equipos iguales: tasa de victoria del equipo con alma | Cada tipo a ≤ 6 pp de la media de los seis. Estimada |
| Rendimiento | `match.play` antes y después, en la misma máquina | Como mucho +2 % |

## 4. Diseño

### Tiempos en segundos

- `ObjectiveTimers` guarda el **segundo de partida** en que sale cada objetivo (`readyAt`), no el minuto. `minuteOf` deja de usarse para objetivos.
- `due` de una disputa de objetivo: el objetivo sale antes de que acabe el minuto (`readyAt < inicio del minuto + 60`) y, si se va, no se ha ido al empezarlo.
- **Ventana del minuto:** cada disputa puede declarar `window(state) → [desde, hasta)` en segundos del minuto. El bucle sigue sacando el segundo con la primera tirada de su flujo (`int(rng, 0, 59)`) y lo lleva a la ventana: `desde + ⌊s × (hasta − desde) / 60⌋`. Sin ventana, `[0, 60)` da el mismo segundo que hoy (O6).
- **Reaparición:** `readyAt = segundo de la toma + respawn`. Igual para dragón, barón y anciano.
- **Salidas:** las larvas y el heraldo tienen `despawn` (885 y 1185) y la ventana acaba ahí. Los 10 s extra en combate no se modelan (no hay combate continuo).
- **Ventana de conversión:** `objectiveUp(state, kind, at)` compara con el segundo del intento (O4).
- **Reglas:** `elder.first` y `herald.respawn` salen de `rules.json`; `herald.despawn` entra. Cambia `content_version`. Si las carreras guardan copia del contenido (#850), una migración en `MIGRATIONS` actualiza esas reglas (O15).

### Anciano tras el alma

Al marcar el dragón que da el alma (`markObjective`), `readyAt` del anciano = segundo de esa toma + `elder.respawn` (360). Los dragones dejan de salir, como hoy. Si nadie llega a 4, no hay anciano.

### Tipos de dragón

- **Orden:** al crear la partida se sacan tres tipos de un flujo propio, `deriveSeed(seed, SCOPES.matchDrakes, game)` (ámbito nuevo, el siguiente libre: hoy 11): el primero entre 6, el segundo entre los 5 restantes y el del mapa entre los 4 restantes. El dragón *n* es `orden[min(n, 3) − 1]`, con *n* contado entre los dos equipos. Ninguna disputa tira más (O9).
- **Estado:** `drakes: Drake[]` por lado en lugar del contador `dragons` (que pasa a ser `drakes.length`), y el tipo del alma = tipo del mapa.
- **Efecto sin duplicar:** el valor plano de hoy (`DRAGON_POINTS` 20.000 en las cinco disputas, 100.000 por dragón; `SOUL_POINTS` 60.000, 300.000 en total) se **reparte** por tipo entre las disputas que encajan con su efecto real. Cada dragón vale lo mismo en total y solo cambia dónde pesa. Valores iniciales, en `rules.drakes` (contenido, no código), a calibrar con K36:

| Tipo | Por dragón (línea / jungla / pelea / objetivo / asedio) | Alma (línea / jungla / pelea / objetivo / asedio) | Por qué |
| --- | --- | --- | --- |
| Infernal | 0 / 0 / 40k / 30k / 30k | 0 / 0 / 120k / 90k / 90k | Más daño en todo lo que es combate |
| Montaña | 0 / 0 / 50k / 0 / 50k | 0 / 0 / 150k / 0 / 150k | Aguanta en peleas largas y bajo torre |
| Océano | 40k / 30k / 0 / 0 / 30k | 0 / 0 / 100k / 100k / 100k | Recupera vida entre jugadas; el alma cura en pelea |
| Nube | 0 / 40k / 20k / 40k / 0 | 0 / 0 / 90k / 120k / 90k | Llega antes a ganks y fosos; el alma, a cada pelea |
| Hextech | 0 / 0 / 30k / 30k / 40k | 0 / 0 / 150k / 75k / 75k | Más velocidad de ataque y recargas |
| Químtech | 0 / 0 / 60k / 0 / 40k | 0 / 0 / 200k / 0 / 100k | Tenacidad y curaciones en pelea |

- **Desglose:** las causas siguen siendo `dragons` y `soul` (sin claves nuevas); el texto del evento y el tooltip de la causa dicen el tipo a partir del estado del mapa.
- **Hextech y las definitivas:** su aceleración podría sumarse a `ultHaste` (#339). Se deja como [pregunta 2](#8-preguntas-para-el-usuario) para no tener dos efectos del mismo dragón.

### Interacción con otros sistemas

| Sistema | Qué pasa |
| --- | --- |
| Plan 34, Presión de línea (N9) | La prioridad cuenta en dragón y larvas antes del 14; con el arreglo el dragón sale a las 5:00, aún dentro. El heraldo (15:00) nunca entra en esa ventana: la fila de N9 debe quitar «heraldo» |
| Plan 34, Trabajo en equipo (N13) | Con objetivo `dragon` cuenta en dragón y anciano; no lee el tipo |
| Control de objetivos y robos (#508) | Sin cambios; el anciano sigue sin robo |
| Ventana de conversión (#530) | Solo cambia la comprobación por segundo (O4) |
| Temporizadores (#888) | `pitTimers` lee `readyAt` y `despawn` directamente, sin recorrer minutos, y añade `drake` al foso de dragón |

### `SIM_VERSION`, goldens y RNG

- Cada issue de simulación sube `SIM_VERSION` a la siguiente libre al fusionar (hoy 28; el plan 34 también sube) y regenera goldens, el digest de la temporada y las capturas afectadas con `pnpm goldens:update`. Van en serie con los del plan 34 por la cola de fusión.
- Sin tiradas nuevas en flujos existentes: la ventana reescala la misma tirada (O6) y el orden de tipos usa su propio ámbito (O9).
- Las series guardadas conservan sus hechos; un log antiguo no tiene `drake` y la interfaz no muestra tipo.

## 5. Riesgos

- **Partidas un minuto más lentas:** todos los objetivos salen ~1 min más tarde, así que puede bajar K10 (objetivos tempranos) y subir K2. Se recalibra sin ensanchar.
- **Tipos que deciden demasiado:** concentrar el valor en una o dos disputas puede hacer que un alma gane más que otra; K36 lo vigila.
- **Datos pro de K35 sin medir:** si el sim queda lejos (p. ej., demasiadas almas), la causa más probable es que falte la Venganza del dragón (pregunta 3).
- **Dos planes con `SIM_VERSION`:** goldens y repeticiones cambian varias veces seguidas.

## 6. Troceado en issues (propuesto, sin crear)

| # | Issue | Área | Test que lo cierra | Depende de |
| --- | --- | --- | --- | --- |
| 1 | `fix(match)`: objectives spawn, respawn and leave at their exact second | `area:match` | O1–O4, O6, O15 (parte), O16 (horas), regresión K1–K34; `SIM_VERSION` | #888 |
| 2 | `feat(match)`: elder dragon six minutes after the soul | `area:match` | O5, O15; regresión; `SIM_VERSION` | 1 |
| 3 | `feat(match)`: elemental drake order and soul type, without effect | `area:match` | O7–O10, O14; `SIM_VERSION` (solo el campo nuevo) | 2 |
| 4 | `feat(match)`: each drake and soul weighs in its own contests | `area:match` | O11–O13, K36, regresión; `SIM_VERSION` | 3 |
| 5 | `feat(data-pipeline)`: objective timings from the 2026 timelines (K35) | `area:data-pipeline` | Agregados reproducibles desde la caché; K35 en la calibración | — |
| 6 | `feat(desktop)`: drake type in the pit timer, log and result | `area:ui` | O16, O17; capturas | 3 |

El 5 puede ir en paralelo. Cada issue actualiza el plan 08 y el registro de decisiones que deje inexactos.

## 7. Dónde vive cada cosa

| Pieza | Ubicación |
| --- | --- |
| Tiempos y anciano | `packages/core/match/objective-state.ts`, `contests/objectives.ts`, `content/rules.json` |
| Ventana del minuto | `packages/core/match/loop.ts`, `contests/contest.ts` |
| Orden de tipos | `packages/core/match/state.ts`, `rng/scopes.ts` |
| Efectos | `packages/core/match/contests/edge.ts`, `rules.drakes` |
| Contratos | `packages/contracts/draft/match.ts` |
| Temporizadores | `packages/core/match/pits.ts` (#888), `apps/desktop/src/renderer/match/` |
| Referencia pro | `tools/data-pipeline/timelines.ts`, `content/real/timelines.json` |

## 8. Preguntas para el usuario

| # | Pregunta | Recomendación |
| --- | --- | --- |
| 1 | ¿Efecto de cada tipo como **reparto del valor de hoy** entre sus disputas (la tabla) o con valores propios por tipo? | Reparto: no mueve la calibración y cada tipo se nota donde debe |
| 2 | ¿Hextech también acelera las definitivas (`ultHaste`)? | No por ahora: un solo efecto por dragón |
| 3 | ¿Modelar la **Venganza del dragón** (en 26.1, 15 % menos daño por dragón de diferencia ante el equipo con más)? | Solo si K35 da demasiadas almas |
| 4 | El **oro** de los objetivos del sim (dragón 400, heraldo 500, barón 1.100, anciano 400, larva 150) no es el de 26.1 (dragón 75 al que lo mata, heraldo 100, barón y anciano 850 en total, larva 30). ¿Issue aparte? | Sí, aparte y después de este plan: mueve K7 y K16 |
| 5 | ¿Corregir en el issue 1 la reaparición de los **inhibidores**, que tiene el mismo adelanto (`e.minute + minuteOf(300)`)? | Sí: es el mismo error y la misma subida de `SIM_VERSION` |
