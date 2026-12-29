# Plan 18: meta, estilos regionales y la lectura de cada equipo

- **Estado:** aprobado por el usuario (03-12-2026; [decisiones](#9-decisiones-del-usuario-03-12-2026)). Issues #992 a #1002: hechos los datos (#992, #996), el parche 0 (#993), la lectura de cada equipo (#997) y los parches (#994), estos dos aún sin conectar; siguen #995 y #998 a #1002.
- **Fase:** 7 (profundidad de gestión).
- **Parte de:** la decisión «Meta propio de cada carrera» del [registro](../decisions/README.md#producto-y-alcance) (22-11) y la petición del usuario del 22-11 en la [Fase 7 del plan general](00-plan-general.md#fase-7--profundidad-de-gestión).
- **Depende de:** IA de draft ([plan 07](../archive/plans/07-ia-de-draft.md)), datos reales ([plan 11](11-datos-reales.md)), persistencia ([plan 13](13-persistencia.md)) y carrera ([plan 14](14-carrera.md)). Se conecta con el staff ([plan 29](29-staff.md)), los scrims ([plan 20](20-entrenamiento-y-scrims.md)) y el scouting ([plan 19](19-scouting.md)): este define la interfaz que usan.

## 1. Objetivo y alcance

En una carrera, cada parche cambia la fuerza real de los campeones, pero **nadie la ve**. Cada equipo draftea con **su lectura** del meta, que depende de su región y de su staff. Leer mejor el parche que el rival es una ventaja que se puede explotar.

| Capa | Qué es | Quién la ve |
| --- | --- | --- |
| 1. **Parche global** | La fuerza real de cada campeón en cada rol. Cambia con cada parche simulado, igual para todos. La partida usa siempre esta | Nadie durante el parche ([decisión 6](#9-decisiones-del-usuario-03-12-2026)) |
| 2. **Estilo regional** | Preferencias estables de cada región: sobrevalora o infravalora campeones e identidades de composición. Sale de los picks y vetos reales por liga y deriva despacio entre temporadas | Se deduce de lo que se juega en cada liga |
| 3. **Lectura de cada equipo** | Su tier list: fuerza real + sesgo de su región + error que depende de su staff y su práctica. Un buen staff lee antes el parche nuevo; uno malo se queda en el meta anterior | Cada equipo la suya; el usuario, la de su staff |

| Entra | Queda fuera |
| --- | --- |
| Fuerza real por campeón y rol, parches con su semilla, notas del parche, estilos regionales desde datos reales, deriva entre temporadas, lectura por equipo, IA de draft con la lectura, pantalla Meta, tier del pool con la lectura, estilo de cada liga | **Maestría** (0–100): plan 20; este plan le da el hecho `meta.patched` para que un parche la baje |
| Interfaz para el staff (plan 29) y los scrims (plan 20), con valores provisionales hasta que existan | Campeones nuevos y reworks: la carrera usa siempre su copia del contenido |
| Migración de las carreras guardadas | Draft rápido y Torneo fuera de la carrera: siguen con la tier list del contenido (decisión del 22-11; [decisión 7](#9-decisiones-del-usuario-03-12-2026)) |
| | Counters y sinergias que cambian con el parche: [decisión 8](#9-decisiones-del-usuario-03-12-2026) |

## Cómo se le explica al jugador

En tu carrera, cada campeón tiene una fuerza real que cambia con cada **parche**, unas cinco veces al año, y nadie la ve. Lo que ves es la **tier list de tu staff**: la fuerza real más el gusto de tu región y el error de tu staff, que es menor cuanto mejores son tus analistas y que se corrige jugando partidas y scrims en el parche. Cada equipo draftea con su propia lectura, así que si lees el parche antes que tu rival, sacas ventaja. Al cerrar cada parche, las notas del siguiente te dicen los cinco campeones que tu staff leyó peor. En el draft rápido y el Torneo todo sigue igual: la tier list del contenido.

| Dónde | Qué ve |
| --- | --- |
| Meta (sección nueva de la carrera) | La tier list del staff por rol, su confianza en palabras, flechas verde o roja en los que cambiaron en el último parche y las notas del parche |
| Inicio y «Continuar» | Aviso y parada el día del parche |
| Draft de la carrera y ficha de campeón | El tier del pool según tu staff |
| Competición, página de liga | Pestaña **Estilo**: lo que esa liga juega más y menos que la media |
| Guía | [Meta y parches](../guia/meta.md), que ya lo cuenta como «en camino» |

## 2. Datos reales por liga

El snapshot ya tiene, por liga, cada partida de 2026 con picks, vetos, roles, ganador, duración y parche (`packages/core/content/real/<liga>.json`).

| Liga | Partidas | Duración media | Kills por minuto | Más presentes que la media (pp) | Menos presentes (pp) |
| --- | ---: | ---: | ---: | --- | --- |
| LCK | 502 | 32,2 | 0,91 | Bard +14, Karma +9, Lucian +7 | Akali −13, Kai'Sa −6, Naafiri −6 |
| LPL | 675 | 32,4 | 0,90 | Poppy +9, Naafiri +8, Orianna +7 | Anivia −8, Bard −7, Pantheon −7 |
| LEC | 383 | 33,6 | 0,83 | Nautilus +18, Azir +16, Anivia +10 | Lee Sin −13, Naafiri −12, Lucian −11 |
| LCS | 260 | 32,7 | 0,79 | Ziggs +13, Cassiopeia +13, Nocturne +11 | Sivir −11, Ashe −10, Orianna −8 |
| LCP | 283 | 32,5 | 0,91 | Lee Sin +15, Nocturne +10, Malphite +9 | Karma −13, Vi −12, Orianna −9 |
| CBLOL | 275 | 32,8 | 0,83 | Aatrox +17, Syndra +10, Zoe +10 | Poppy −18, Azir −17, Rumble −9 |

Presencia = picks + vetos por partida; diferencia con la media de las seis ligas. Medido el 03-12-2026.

**Conclusión:** las ligas se diferencian mucho en **qué campeones** juegan (±10 a 18 pp) y poco en el **ritmo** (0,79 a 0,91 kills por minuto; 32 a 34 min). Los tópicos («la LPL pelea pronto») no se ven en el ritmo de 2026. El estilo se mide en campeones e identidades; el ritmo solo entra si el dato lo respalda (M14).

## 3. Lista de tests

### Parche global (`packages/core/meta`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M1 | **Fuerza inicial = contenido:** al crear la carrera, ordenar la fuerza por rol con los cupos de #401 da exactamente el tier del contenido | Empates de fuerza: por id, como en el pipeline |
| M2 | **Sin parches, nada cambia:** una carrera en el parche 0 juega sus partidas con los mismos tiers que hoy; la partida da los mismos hechos | Golden de la temporada (#656) con la lectura apagada |
| M3 | **Cupos estables** (propiedad): tras cualquier número de parches, cada rol mantiene el reparto S+ 3 %, S 8 %, A 17 %, B 27 %, C 30 %, D 15 % | Rol con menos de 20 campeones; contenido ficticio, que mantiene el suyo |
| M4 | **Determinismo:** misma semilla y mismas partidas, mismo parche en Linux y Windows; semilla distinta, parche distinto | Dos carreras con el mismo equipo y semillas distintas acaban con metas distintas |
| M5 | **Nerf a lo que domina:** un campeón con presencia o tasa de victoria por encima del umbral en el parche nunca sube en el siguiente | Muestra pequeña (< `SMALL_SAMPLE` partidas en las que se elige o veta en ese rol; para las victorias, solo elegido): no cuenta como dominante |
| M6 | **Mejora a lo olvidado:** un campeón sin picks en todo el parche no baja | Campeón que solo juega una región: cuenta sobre las partidas de todas. Siempre vetado y nunca elegido: ni sube ni baja |
| M7 | **Tamaño acotado:** cada parche cambia entre `min` y `max` campeones, cada cambio como mucho `maxStep` de fuerza; la fuerza queda dentro de sus límites | Campeón ya en el límite que debería bajar más |
| M8 | **Flujo propio:** el parche sale de su ámbito RNG (`metaPatch`); ningún otro flujo se mueve | Partidas del mismo día que el parche |
| M9 | **La partida usa la fuerza real:** la causa `meta` del sim lee el tier real del parche, nunca la lectura de un equipo | Dos equipos que leen distinto el mismo campeón: misma causa `meta` |
| M10 | **Notas del parche:** cada cambio sale en las notas con su dirección (mejora o nerf), su rol y su motivo (dominaba, olvidado, ajuste); nunca con la cifra de fuerza | Parche sin cambios en un rol |

### Estilo regional (`tools/data-pipeline` y `packages/core/meta`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M11 | **Sesgo desde datos:** el sesgo de cada liga por campeón y rol sale de su presencia frente a la media, encogido por la muestra; reproducible desde el snapshot | Campeón con 2 partidas en la liga: sesgo casi 0 |
| M12 | **Tope:** ningún sesgo pasa de `regionCap` ([decisión 1](#9-decisiones-del-usuario-03-12-2026)) | Nautilus en la LEC (+18 pp) |
| M13 | **Identidades:** cada liga tiene un sesgo por identidad de composición del plan 08, medido con la misma detección de identidades sobre sus partidas | Liga sin ninguna partida de una identidad |
| M14 | **Ritmo solo con dato:** el sesgo por curva de poder (early, mid, late) solo es distinto de 0 si la diferencia de ritmo de la liga supera el umbral | Las seis ligas de 2026 (diferencias pequeñas) |
| M15 | **Herencia:** una segunda división usa el estilo de su región; el contenido ficticio, estilo neutro (y la IA juega igual que hoy) | Equipo sin liga |
| M16 | **Calibración:** con el sesgo regional, `pnpm calibrate` mejora el top 3 de validación **por liga** sin empeorar el global (#468) | Liga con menos partidas (LCS) |
| M17 | **Deriva entre temporadas:** al cerrar la temporada, cada estilo se mueve como mucho `driftStep`, con su semilla (`metaStyle`); durante la temporada no cambia | Región que gana el mundial: su estilo atrae a los demás ([decisión 3](#9-decisiones-del-usuario-03-12-2026)) |

### Lectura de cada equipo

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M18 | **Lectura = real + sesgo + error:** la fuerza leída es la real (mezcla de la anterior y la nueva según el avance), más el sesgo de su región, más su error, todo en [pasos de tier](#pasos-de-tier); el desglose dice cuánto pone cada parte (las cifras exactas, solo en tests y depuración) | Avance 0: un campeón que el parche no cambia se lee igual que antes; uno que cambia parte de su fuerza anterior, con su error nuevo. Primer parche de la carrera: avance completo |
| M19 | **Mejor staff, menos error** (propiedad): con más calidad de análisis, el error medio nunca sube | Análisis 0 y 100 |
| M20 | **Avance con la práctica** (propiedad): cada partida oficial y cada scrim en el parche suben el avance, más con mejor análisis; nunca pasa de 1 | Equipo sin partidas en todo el parche |
| M21 | **El error dura hasta que un parche cambia al campeón** (decisión del usuario, 22-12): sale de `metaReading` con (rol, último parche que cambió su fuerza en ese rol, equipo, campeón). Misma lectura cada vez que se pide, y en los parches que no lo tocan | Misma fuerza en los parches 0 y 1: misma lectura de todos. Recargar la carrera a mitad del parche |
| M22 | **Entradas:** la calidad de análisis sale del staff real (plan 29): la media de Lectura del meta y Análisis de su mejor analista o head coach. Sin plan 20, la práctica son solo las partidas oficiales | Sin head coach ni analistas: análisis 50 |
| M23 | **Lectura del usuario = la de su staff:** las vistas de la carrera nunca devuelven la fuerza real ni la lectura de otro equipo | #997 da a las vistas solo tiers (`readTiers`). La comprobación sobre los DTO llega con ellos: draft (#998) y Meta (#1000) |

### IA de draft y carrera

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M24 | **La IA draftea con su lectura:** el componente `meta` y `firstPick` leen el tier de la lectura del equipo; `ai.decided` lo explica como «lectura de su staff» | Personalidad `meta`: pesa más la lectura, así que se equivoca más cuando lee mal |
| M25 | **Lectura explotable:** si un equipo sobrevalora un campeón débil y el rival no, el primero lo elige más y pierde más con él (Monte Carlo, 600 series, mismos jugadores) | Los dos leen igual: sin ventaja |
| M26 | **Internacionales:** dos equipos de regiones distintas, con el mismo staff, valoran distinto el campeón que separa sus estilos y lo eligen con frecuencias distintas | Mismo equipo en su liga y en el MSI: misma lectura |
| M27 | **Sesgo en identidades:** el componente `identity` suma el sesgo de la región del equipo | Región neutra: igual que hoy |
| M28 | **Calendario:** el parche llega en sus días ([decisión 5](#9-decisiones-del-usuario-03-12-2026)), una sola vez; una serie a medias termina en el parche en que empezó | Parche el mismo día que una serie del usuario |
| M28b | **Revelación:** al cerrar un parche, las notas del siguiente dicen los 5 campeones que el staff del usuario más sobrevaloró o infravaloró en el parche cerrado; nunca antes | Staff sin errores mayores de medio tier: lo dice sin lista |
| M29 | **Persistencia:** cerrar y reabrir la carrera a mitad de parche da la misma lectura y el mismo siguiente parche que seguir sin cerrar | Carrera guardada antes del plan: migra al parche 0 con `career.upgraded` (#730) |
| M30 | **Coste:** simular un año competitivo IA contra IA tarda como mucho un 3 % más que sin el plan | Misma máquina |

### Interfaz (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M31 | La pantalla **Meta** de la carrera muestra la tier list del staff por rol, con su confianza en palabras (baja, media, alta) y lo que cambió desde el parche anterior. Cada campeón que cambió de tier en el último parche lleva una flecha verde hacia arriba si su lectura subió y roja hacia abajo si bajó, con el cambio en el tooltip (por ejemplo «Subió de B a A en el parche 3»); es la lectura del staff, no la fuerza real, y se compara con el parche anterior (decisión del usuario, 15-12; se implementa con #1000). Como el error dura (M21), un parche solo mueve a los campeones que cambia, a los que ganan o ceden plaza por ellos y a los que se siguen leyendo mejor con la práctica | Primer día de un parche: confianza baja |
| M32 | El día del parche, las notas se ven en Inicio y en Meta; es una parada de «Continuar» | Parche sin cambios para los campeones de la plantilla |
| M33 | En el draft de la carrera, el tier del pool es el de la lectura del staff; en el draft rápido, el del contenido | Cambiar de modo sin reiniciar |
| M34 | En la página de cada liga (Competición), una pestaña **Estilo** muestra lo que esa liga juega más y menos que la media y sus identidades, con las partidas de la carrera | Liga sin partidas todavía: el dato real del inicio |
| M35 | Textos en ES y EN, sin cifras de fuerza, sin punto medio, con lector de pantalla | — |

## 4. Diseño

### Modelo de datos

| Pieza | Forma | Dónde vive |
| --- | --- | --- |
| `power` | Entero en punto fijo (escala 10.000) por campeón y rol | Estado de la carrera; el inicial, en el contenido |
| Tier | Se deriva: cupos de #401 sobre `power`, por rol | Funciones puras `tiersOf(power)`, para un rol, y `metaTiers(meta, campeones)`, para un parche |
| `Patch` | Número, día y cambios `{ champion, role, step, reason, presence, picks, wins }`: cuánto (en pasos de tier), por qué y con qué partidas | Hecho `meta.patched`; el estado guarda `patch`, `power` y `lastChange` |
| `RegionStyle` | Por región: sesgo por campeón y rol (disperso), por identidad y por curva de poder | Contenido (`region-styles.json`) y estado (tras la deriva) |
| `TeamProgress` | Por equipo: parche y avance (0 a 10.000) | Estado de la carrera |
| Lectura | No se guarda: se calcula de lo anterior y se cachea por (equipo, parche, avance) | `packages/core/meta/reading.ts` |

- **Fuerza inicial:** el pipeline publica, con el tier, la puntuación de presencia que ya usa para ordenar (#401), normalizada. Así el orden dentro de cada tier se conserva (M1). En el contenido ficticio, el centro de su tier con desempate por id.
- **Parche 0 (#993):** `Career.meta` es `{ patch, power }`, con la fuerza por rol y campeón. En el parche 0 sale de la copia del contenido con `patchZero`, así que **no se guarda** y no hace falta migración: cualquier carrera guardada se abre en el parche 0. El primer issue que aplique un parche en la carrera (#999) guarda `meta` y sube el esquema.
- **Carreras anteriores a #992:** su copia no tiene `power`. Cada campeón toma el centro del cupo de su tier, como en el ficticio.
- **Plazas por tier:** las del contenido de la carrera. En el real son los cupos de #401. El ficticio está escrito a mano y no los sigue (en jungla y ADC los cupos no darían ningún S+), así que mantiene su propio reparto. Sin esto, M1 y M2 no se cumplirían con él.
- **Nombre del parche:** sigue al del contenido (16.23.1 es el 26.23): el primero de la carrera es el 26.24. Es solo un nombre.

### Parches

1. **Estadísticas del parche:** presencia y tasa de victoria por campeón y rol en todas las partidas de la carrera desde el parche anterior, de todas las ligas (salen de los hechos de las series).
2. **Candidatos:** dominantes (presencia o victorias sobre el umbral, con muestra suficiente) para nerf; olvidados (presencia baja) para mejora; más una parte al azar para ajustes ([decisión 5](#9-decisiones-del-usuario-03-12-2026)).
3. **Elección y tamaño:** del flujo `deriveSeed(seed, SCOPES.metaPatch, parche)`; cada cambio mueve al campeón entre `minStep` y `maxStep` en el orden de su rol.
4. **Tiers nuevos** por cupos (M3), hecho `meta.patched` y notas generadas de los cambios (plantillas i18n).

#### Cómo funciona (#994)

`applyPatch` es una función pura: recibe la semilla de la carrera, el día, el meta y las partidas desde el parche anterior, y devuelve el meta nuevo y el hecho. Aún no la llama nadie.

| Paso | Regla |
| --- | --- |
| Partidas | `countGames` suma de los hechos, por partes, las partidas acabadas con sus vetos; los de un draft a medias esperan a que acabe. La presencia por rol reparte los vetos como los picks, igual que el pipeline |
| Dominante | Presencia en el rol ≥ 40 %, o victorias ≥ 56 % tras sumar 40 partidas igualadas (así una racha corta no cuenta). En los datos de 2026, por quinto de año, dan de 12 a 16 y de 4 a 10 |
| Olvidado | Presencia total < 1 % (de 68 a 81 campeones de 173 en esos datos) |
| Reparto | De 8 a 14 cambios, un rol por campeón. Siete de cada diez, a medias entre nerfs y mejoras; el resto, ajustes. Si falta de un grupo, se completa con los otros |
| Quién | Al azar. Entre los dominantes pesa cuánto pasan del umbral; en el resto, todos igual |
| Ajuste | Sube o baja al azar. Sin picks en ese rol, solo sube. Nunca toca a quien domina, tampoco en otro rol |
| Tamaño | Se sortean de 0,5 a 1,5 pasos de tier. `reorder` pasa al campeón por delante (o por detrás) de los que tiene a esa distancia, y de los que haga falta para que acabe más arriba (o más abajo) de donde estaba, aunque otros cambios del rol vayan en su misma dirección. Un S+ solo en su tier baja un tier entero aunque le toque medio. Si no le queda nadie a quien pasar, el parche se sortea de nuevo sin él: no sale en el hecho ni en las notas |
| Paso del hecho | Lo que se movió de verdad, con todos los cambios del rol ya hechos, y como mucho 1,5 tiers: si pasó de ahí (12 de 1.786 cambios en la prueba), dice 1,5 |
| Escala | Cada puesto del rol conserva la fuerza que tenía en el parche 0, la ocupe quien la ocupe. Si no, los nerfs juntarían las fuerzas (de 4.800 a 724 en 200 parches) y el id acabaría decidiendo el S+. Quien no cambia mantiene su orden y sus empates con los demás; su cifra solo se ajusta a su puesto |
| Quién cambió | `lastChange` (en `MetaState`) lleva el parche del último cambio; la lectura solo sortea de nuevo esos errores (M21) |
| Notas | `patchNotes` da por rol la dirección, el motivo y las partidas, sin el tamaño. Los textos i18n llegan con la pantalla (#1000) |

- **Flujo:** uno por parche, con la semilla de la carrera y el número del parche (`deriveSeed`).
- **Vetos:** los registros de las series no los guardan. #999 debe sumar los hechos de cada comando con `countGames` y guardar esa cuenta, con el parche anterior, en su migración. Los vetos de un draft a medias (`drafting`) son una sola lista: hay que conservarla si el parche llega a mitad del draft, y separarla si otra partida puede acabar mientras tanto.
- **Paso oculto:** los hechos de un comando llegan enteros a la pantalla. #999 debe quitar `step` de `meta.patched` antes, porque nadie ve la fuerza (decisión 6).

Como la presencia sale de lo que **creen** los equipos y la tasa de victoria de lo que **es**, el bucle se corrige solo: un campeón sobrevalorado tiene mucha presencia y pocas victorias.

### Estilo regional

- **Pipeline** (`tools/data-pipeline/region-styles.ts`): por liga, el ranking por cupos de su presencia se compara con el global; la diferencia en pasos de tier se encoge con `n / (n + k)` y se recorta a `regionCap`. Las identidades se miden con la detección del plan 08 sobre los picks de cada partida. Salida: `content/real/region-styles.json`, con procedencia CC BY-SA como el resto del snapshot.
- **Deriva** (al cerrar la temporada, flujo `metaStyle`): cada sesgo se mueve hacia el estilo de la región campeona del mundial una fracción, más un paso pequeño al azar, recortado a `driftStep` y a `regionCap` ([decisión 3](#9-decisiones-del-usuario-03-12-2026)).

### Lectura de cada equipo

```
real visto  = pasos_anterior + (pasos_nuevo − pasos_anterior) × avance
lectura     = real visto + sesgo de su región + error        (todo en pasos de tier)
error       = tirada en [−A, A] de metaReading(rol, último cambio, equipo, campeón), con A = amplitud(análisis)
avance      = min(1, notas + práctica × ritmo(análisis))
```

#### Pasos de tier

`power` es presencia: en mid, S va de 2.285 a 3.408 y C de 33 a 50, así que el mismo sesgo en presencia movería mucho más a un C que a un S. Por eso la fuerza **primero se pasa a pasos de tier** (`tierSteps`) y ahí se suman sesgo y error, en punto fijo (10.000 = 1 tier).

```
paso = (tiers desde D, con D = 1 … S+ = 6) × 10.000 − puesto dentro del tier × 10.000 / campeones del tier
```

- **Ejemplo:** en un tier A de tres campeones, 40.000, 36.667 y 33.333. Los que empatan a fuerza comparten la media de sus puestos, para que el id no dé ventaja. El mejor S+ está en 60.000 y todo D, entre 0 y 10.000.
- **Es la misma medida del pipeline** al calcular los sesgos regionales: puesto dentro del tier, no distancia de presencia. Solo cuenta el orden, así que sin sesgo ni error la lectura da exactamente los tiers reales.
- **Cada parche se convierte por separado** y se mezclan los pasos, no la presencia.
- **Tope:** el sesgo se recorta a ±1 paso al leerlo. El límite es sobre la lectura: el tier final sale de los cupos y depende también de cómo se lean los demás.

- **Notas:** todos parten del mismo avance inicial, porque las notas dicen la dirección de cada cambio.
- **Entradas externas** (interfaz para otros planes):

| Entrada | Rango | Hoy (provisional) | Con su plan |
| --- | --- | --- | --- |
| `analysis` | 0–100 | Mejor analista o head coach (`metaAnalysis`, plan 29 §4), con quién lo pone | Igual |
| `practice` | Partidas en el parche, en punto fijo (10.000 = 1 oficial) | Partidas oficiales | Más scrims ponderados (plan 20) |

- **Tier leído:** cupos sobre la lectura, igual que el real. La IA sigue viendo tiers, así que la calibración de #468 vale.
- **Desglose:** `ai.decided` dice que el tier es «según su staff». Las cifras exactas de las partes (real, sesgo y error) solo salen en tests y en la herramienta de depuración, nunca en una vista (M23). #998 y #1000 lo comprueban sobre los DTO que creen.
- **No se guarda:** se calcula con la semilla de la carrera, así que recargar da la misma. Es `career.seed`, la de su primera temporada: cada temporada tiene la suya, que no vale para lo que dura más de un año. Al abrir la carrera sale de sus hechos, no del guardado. Cambiar de analista a mitad de parche encoge o agranda los mismos errores, no los sortea de nuevo.
- **Qué es un cambio:** que el parche elija al campeón en ese rol y lo mueva de puesto. No lo es bajar o subir un puesto, o un tier, porque pasó otro: su fuerza se ajusta al puesto, pero su error no se sortea de nuevo. Cambiar en un rol no toca los demás.
- **Quién lo guarda:** la lectura recibe `lastChange`, el parche del último cambio por rol y campeón; quien no está no ha cambiado desde el parche 0. Va en `MetaState`: lo pone cada parche (#994) y lo guardará #999. #998 no lo necesita, porque la carrera sigue en el parche 0.
- **El error ya no se va solo:** por eso pesa más la revelación de los cinco peor leídos (M28b). #999 debe decidir qué pasa con el error de un campeón revelado (por ejemplo, si el staff lo corrige o lo mantiene hasta su próximo cambio).

#### Dónde se ve la lectura

Lo construye #1000 en **Meta** (y el tier, también en el pool y la ficha de campeón del draft). El valor es el **tier leído**; su desglose, al abrir un campeón:

| Línea | Qué muestra | De dónde sale |
| --- | --- | --- |
| Gusto de tu región | Dirección y tamaño en palabras («La LEC lo valora algo más») | `bias` |
| Error de tu staff | Tamaño en palabras («hasta medio tier arriba o abajo») y quién lee el meta | `amplitude` y `metaAnalysis.reader` |
| Seguimiento del parche | En palabras: solo las notas, a medias o completo | `progress` |

**La fuerza real no sale, ni como rango:** «lectura − sesgo ± amplitud» la contiene siempre, y con un staff de análisis 100 es un solo tier más de la mitad de las veces. Nadie la ve hasta que cierra el parche ([decisión 6](#9-decisiones-del-usuario-03-12-2026)). Por lo mismo, el gusto y el error van en palabras, sin la cifra exacta.

### Cómo la usa cada sistema

| Sistema | Qué lee | Cambio |
| --- | --- | --- |
| Partida (`match/profile/factors.ts`) | Tier real del parche | Recibe el contenido con los tiers del parche en vez de los del contenido |
| IA de draft (`ai/lanes.ts`, `components/meta.ts`, `components/pick.ts`) | Tier leído del equipo | `AiSettings` lleva una lectura opcional; sin ella, el tier del contenido (draft rápido y Torneo). La caché de `lanes` se indexa también por lectura |
| IA de draft (`components/identity.ts`) | Sesgo por identidad de su región | Suma al componente `identity` |
| Elección de lado (`side-choice.ts`) | Tier leído | Igual que la IA |
| Carrera (`career/`) | Calendario de parches y avance | Parche en sus días y avance tras cada serie |
| Maestría (plan 20) | `meta.patched` | Fuera de este plan |

### Interfaz (alto nivel)

| Superficie | Qué muestra |
| --- | --- |
| **Meta** (nueva sección de la carrera) | Tier list del staff por rol, confianza en palabras, cambios desde el parche anterior y notas del parche |
| Inicio y «Continuar» | Aviso y parada el día del parche |
| Draft de la carrera | Tier del pool y de la ficha de campeón con la lectura del staff |
| Competición, página de liga | Pestaña **Estilo**: más y menos jugados que la media e identidades preferidas, con las partidas de la carrera |
| Ficha de campeón | Tier leído por rol y su evolución por parche |

### `SIM_VERSION`, goldens y RNG

- Ámbitos nuevos: `metaReading` es el 23 (#997; el 22 es del SoloQ). `metaPatch`, el 24 (#994). `metaStyle`, el siguiente libre de `SCOPES` al implementarse.
- Sin parches ni lectura, la partida no cambia (M2). La lectura de la IA sí cambia los drafts de la carrera desde el primer día (sesgo regional): sube `SIM_VERSION` y se regenera el golden de la temporada. Draft rápido y Torneo no cambian.
- Las carreras guardadas se abren en el parche 0 con la fuerza de su contenido y avance completo, sin cambiar su fichero (#993). `career.upgraded` (#730) solo se emite si además cambia `SIM_VERSION`; #993 no la sube.

### Dónde vive cada cosa

| Pieza | Ubicación |
| --- | --- |
| Fuerza, tiers y parches | `packages/core/meta/power.ts`, `tiers.ts` (también lo usa el pipeline), `patch-stats.ts`, `patch-candidates.ts`, `power-order.ts`, `patch.ts`, `notes.ts` |
| Estilos y deriva | `packages/core/meta/region-style.ts`, `tools/data-pipeline/region-styles.ts` |
| Lectura | `packages/core/meta/reading.ts`, `tier-steps.ts` (pasos de tier) y `analysis.ts` (calidad de análisis) |
| Contratos | `packages/contracts/meta/` (hechos y vistas) |
| IA | `packages/core/ai/lanes.ts`, `components/meta.ts`, `components/identity.ts`, `choose.ts` |
| Carrera y persistencia | `packages/core/career/`, `packages/persistence` (migración) |
| Interfaz | `apps/desktop/src/renderer/career/meta/`, página de liga de Competición |

## 5. Qué reutiliza

| Pieza existente | Uso |
| --- | --- |
| Cupos de tier por rol (#401, `rankTiers`) | Tiers reales y leídos |
| Snapshot por liga con picks, vetos y roles | Estilos regionales |
| Detección de identidades (plan 08) | Sesgo por identidad |
| `pnpm calibrate` (#468) | Medir que el sesgo mejora el top 3 por liga (M16) |
| Atributos y puestos del staff (plan 29) | Calidad de análisis |
| Hechos de las series (plan 13) | Estadísticas de cada parche |
| Migraciones y `career.upgraded` (#730) | Carreras guardadas |
| Ficha de campeón y pool del draft | Mostrar el tier leído |

## 6. Riesgos

- **Meta que se dispara:** nerfs y mejoras en bucle. Los cupos fijan la distribución (M3) y `maxStep` limita cada parche.
- **Sesgo regional que domina al nivel:** una región que lee mal pierde los internacionales. `regionCap` y M16 lo acotan.
- **Fuga de la fuerza real:** la causa `meta` de la partida es la suma de los cinco tiers reales. Con muchas partidas se puede intuir. Es aceptable: así aprenden también los equipos reales ([decisión 6](#9-decisiones-del-usuario-03-12-2026)).
- **Dos escalas:** `power` es presencia, y sesgo y error van en pasos de tier. La lectura lo resuelve pasando antes la fuerza a [pasos de tier](#pasos-de-tier) (#997). El tamaño de los parches también va en pasos (#994).
- **Coste:** una lectura por equipo y día. #998 la cachea por (equipo, parche, avance); M30 lo vigila.
- **Interfaz con otros planes:** `analysis` la da el plan 29 (#1455) y `practice` el plan 20 (propuesto); si cambian, se actualiza aquí.

## 7. Troceado en issues

Milestone «Fase 7 — Profundidad de gestión», salvo #993 y #997 (decisión del 22-12) y #998 (26-12, [plan 59](59-draft-con-el-coach.md#6-decisiones-26-12-2026)), que van en la Fase 6. **SIM** = sube `SIM_VERSION`: esos issues van en serie por la cola de fusión (#998 → #999 → #1002), cada uno con la siguiente libre y sus goldens.

| # | Issue | Área | Test que lo cierra | Depende de | SIM |
| --- | --- | --- | --- | --- | --- |
| 1 | [#992](https://github.com/nbfrodri/riftlegends/issues/992) `feat(data-pipeline)`: publish champion power with its tier | `area:data-pipeline` | M1 | — | No |
| 2 | [#993](https://github.com/nbfrodri/riftlegends/issues/993) `feat(core)`: champion power, quota tiers and the patch-zero career state | `area:meta` | M1–M3, M29 (migración) | #992 | No |
| 3 | [#994](https://github.com/nbfrodri/riftlegends/issues/994) `feat(core)`: seeded patches that nerf what dominates and buff the forgotten | `area:meta` | M4–M8, M10; `lastChange` (M21) | #993 | No |
| 4 | [#995](https://github.com/nbfrodri/riftlegends/issues/995) `feat(match)`: matches read the true patch tier | `area:match` | M9, M2 | #993 | No (si un golden se mueve, sí) |
| 5 | [#996](https://github.com/nbfrodri/riftlegends/issues/996) `feat(data-pipeline)`: regional styles from real per-league picks and bans | `area:data-pipeline` | M11–M15 | — | No |
| 6 | [#997](https://github.com/nbfrodri/riftlegends/issues/997) `feat(core)`: each team's meta reading with region bias and staff error | `area:meta` | M18–M23 | #993, #996 | No |
| 7 | [#998](https://github.com/nbfrodri/riftlegends/issues/998) `feat(draft)`: the draft AI drafts with its team's reading | `area:draft` | M24–M27, M16, M30 | #997 | **Sí** |
| 8 | [#999](https://github.com/nbfrodri/riftlegends/issues/999) `feat(core)`: patches on the career calendar | `area:career` | M28, M28b (y el error de los revelados), M29 | #994, #998 | **Sí** |
| 9 | [#1000](https://github.com/nbfrodri/riftlegends/issues/1000) `feat(desktop)`: Meta section, patch notes and the staff's tier in the draft | `area:ui` | M31–M33, M35; capturas | #999 | No |
| 10 | [#1001](https://github.com/nbfrodri/riftlegends/issues/1001) `feat(desktop)`: league style tab in Competition | `area:ui` | M34, M35 | #996 | No |
| 11 | [#1002](https://github.com/nbfrodri/riftlegends/issues/1002) `feat(core)`: regional styles drift between seasons | `area:meta` | M17 | #997 y la segunda temporada (Fase 6) | **Sí** |

#992 y #996 pueden ir en paralelo. El plan 20 suma después los scrims a la práctica (M22).

**Lo que #997 deja a otros:** cargar los estilos regionales en la carrera, contar las partidas oficiales de cada equipo en el parche, cachear la lectura y dársela a la IA (#998); guardar el parche anterior (#999); la pantalla (#1000). De [#1455](https://github.com/nbfrodri/riftlegends/issues/1455) queda que la vista nombre a quien lee el meta (S6), porque `analysis` ya sale del staff. Cada issue actualiza este plan y el registro de decisiones que deje inexactos.

## 8. Valores iniciales (a calibrar)

| Constante | Valor inicial | Se calibra con |
| --- | --- | --- |
| `regionCap` | 1 paso de tier | M16 |
| Amplitud del error | ±1 paso con análisis 0; ±0,25 con 100 | M25 |
| Avance | 0,3 por las notas; el staff medio llega a 0,8 tras 5 partidas oficiales | M25 |
| Cambios por parche | 8 a 14 campeones; paso de 0,5 a 1,5 tiers | Monte Carlo de 10 temporadas: ningún campeón en S+ más de 4 parches seguidos. **Pendiente:** ver abajo |
| `driftStep` | 0,25 pasos por temporada; 20 % hacia la región campeona | M17 |

Con análisis 50, cada partida oficial da 0,1 de avance; con 0, 0,05; con 100, 0,15.

**S+ sin calibrar:** con partidas sorteadas a partir de los tiers (no con la IA), en tres carreras de 50 parches, 92 de 335 rachas en S+ pasan de 4 parches y la más larga llega a 40. Los nerfs de más de un tier sacan del S+ siempre (101 de 101); los de un tier o menos al mejor del rol, algo más de la mitad de las veces (99 de 182). Lo que más pesa es que hay unos 15 dominantes para unos 4 nerfs por parche. Se mide y ajusta con los drafts reales de la carrera, en #999.

Los de la lectura son constantes de `reading.ts` (#997): `rules.meta` no existe aún en el contenido, y añadirlo cambia su versión. Si M16 o M25 los mueven, #998 decide si pasan al contenido.

## 9. Decisiones del usuario (03-12-2026)

Plan aprobado con las recomendaciones.

| # | Pregunta | Decisión |
| --- | --- | --- |
| 1 | Peso del sesgo regional | **Medio: hasta 1 tier** (`regionCap`) |
| 2 | Error del staff | **±1 tier el peor y ±0,25 el mejor.** El staff no corrige el sesgo regional (es el estilo del equipo); acorta el retraso tras cada parche |
| 3 | Deriva del estilo regional | **Una vez por temporada**, al cerrarla: hacia la región campeona del mundial más un poco de azar |
| 4 | Lectura de otras regiones | **No se ve**: solo lo que juegan (pestaña Estilo). Una estimación con error llegará con el plan 19 |
| 5 | Cadencia de parches | **Entre splits y antes de cada internacional** (unos 5 al año). Cambios: 70 % por dominancia u olvido, 30 % ajustes al azar |
| 6 | Revelar la fuerza real | **Al cerrar cada parche**: las notas del siguiente dicen los 5 campeones que el staff del usuario más sobrevaloró o infravaloró |
| 7 | Estilos en draft rápido y Torneo | **No**: tier list del contenido para todos |
| 8 | Counters y sinergias por parche | **No en esta versión**: solo la fuerza; counters y sinergias en un issue posterior |
