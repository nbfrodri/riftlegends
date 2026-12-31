# Plan 11 — Datos reales: Leaguepedia, campeones reales y atributos de jugadores

- **Estado:** hecho (Fase 3 cerrada el 28-11-2026); aprobado el 22-11-2026 y troceado en #247–#253 y #265–#267.
- **Fase:** 3 · Pipeline de contenido real ([plan general](00-plan-general.md)).

## Objetivo

Jugar el draft rápido con **contenido real**: todos los campeones de LoL con sus retratos y todos los equipos de **LCK, LPL, LEC, LCP, LCS y CBLOL** con sus jugadores, coaches y logos. Con la caché lista se juega sin red. El contenido ficticio se reserva para las pruebas.

Queda fuera: ligas menores (plan 24), regens y evolución (plan 16), meta por parche (plan 18).

## Lista de tests

### Pipeline (`tools/data-pipeline`, solo en desarrollo)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | `pnpm data:snapshot` genera el snapshot JSON de las seis ligas desde Leaguepedia (equipos, plantillas, coaches y partidas de la temporada) | Con las respuestas grabadas (fixtures), dos ejecuciones dan bytes idénticos |
| P2 | Respeta la API: User-Agent propio sin datos personales, una petición a la vez, `maxlag` y reintentos con espera | Un 429 o `maxlag` espera y reintenta; tras N fallos se aborta sin escribir un snapshot a medias |
| P3 | Cada fichero lleva procedencia: fuente, fecha de consulta, licencia (CC BY-SA 3.0, la que declara Leaguepedia) y atribución | Falta la procedencia: la validación lo rechaza |
| P4 | Jugadores con varios equipos en la temporada quedan en el último; suplentes marcados | Jugador sin partidas: atributos por defecto de su rol y liga, marcados como estimados |
| P5 | El workflow semanal (y manual) descubre la temporada, regenera el contenido y resume el cambio de año en el PR | Sin cambios, no abre PR. Excluye exhibiciones, ascensos, descensos y clasificatorios. Espera a que jueguen las seis ligas |
| P5a | Al inicio de temporada, las partidas previas completan la muestra de atributos | A partir de 150 partidas de liga o 30 por jugador termina el refuerzo |
| P5b | Si el snapshot falla, se cancela o agota sus 45 min, el workflow intenta guardar cada caché que ganó respuestas completas (#2181) | Cada intento puede guardar más. Solo se reutilizan respuestas crudas del mismo día UTC y el historial de cualquier día. El guardado no oculta el fallo |

### Campeones reales

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | Cada campeón del juego tiene roles, tier, daño, curva de poder y arquetipos | Campeón nuevo sin partidas profesionales: roles y arquetipos de la tabla curada, tier por su perfil |
| R2 | Roles y tier salen de la presencia en partidas profesionales de la temporada y las dos anteriores (picks y bans por rol), más los roles curados (#321) | Rol con menos del 5 % de sus picks: solo cuenta si está en la tabla curada |
| R3 | Todos los campeones tienen counters a favor y en contra y sinergias: base de reglas con nombre mezclada con los datos pro según la muestra (#321) | Sin partidas: manda la regla; con muchas, el dato real |
| R4 | Los nombres y retratos salen de la caché en tiempo de ejecución, en el idioma de la UI | Sin caché: el modo real no está disponible y la UI lo explica |
| R5 | Nombres (ES y EN), retratos y clase de cada campeón salen de `champion-summary.json` de CommunityDragon | Campeón sin partidas pro ni entrada en la tabla curada: arquetipos por defecto según su clase |

#### Campeones reales: cómo se generan (#249)

`pnpm data:champions` (offline desde `packages/core/content/real/*.json`; solo descarga el `champion-summary.json` de CommunityDragon fijado en el parche 16.23, a la caché cruda) escribe `packages/core/content/real/champions/`: `champions.json`, `matchups.json`, `synergies.json` y `provenance.json`. Misma forma que los ficheros ficticios. `name` repite el id (no se guarda ningún nombre de Riot).

- **Lista:** los campeones jugables del catálogo (sin `None` ni variantes Jade): ids alias, clave numérica y clases.
- **Daño, curva, arquetipos, CC, movilidad y línea frontal:** [curated-champions.ts](../../tools/data-pipeline/curated-champions.ts), solo ids. Las entradas con `true` son dudosas y quedan en `estimated` de la procedencia. Sin entrada: valores por defecto según su clase, tier C y marca `classFallbacks` (R5).
- **Rol (R2):** los de pro (≥ 5 % de los picks ponderados por temporada) más los de la tabla curada. Se ordenan por presencia: el primero es el principal.
- **Tier (R2):** `presencia = 100 × (picks + bans) / partidas × (picks del rol / picks totales)` por temporada. Ver [base de reglas](#base-de-reglas-y-mezcla-con-los-datos-pro-321) para las temporadas y los cortes.
- **Matchups, counters y sinergias (R3):** base de reglas mezclada con los datos pro; ver la sección siguiente.
- **Determinismo:** orden estable por id; dos ejecuciones dan los mismos bytes.

#### Base de reglas y mezcla con los datos pro (#321)

Cada campeón tiene un **perfil** en [curated-champions.ts](../../tools/data-pipeline/curated-champions.ts) y sus **rasgos**: alcance (melee, rango, largo), sustain (0–3), tipos de CC (punto y click, skillshot, área, knock-up), reparto de daño (físico, mágico y verdadero en %) y rasgos de kit (wombo, daño en área, disengage, enchanter, asedio, invasor, farmeo, anti-curación, escudos, daño a tanques, visión, duelista, skillshots lentos, anti-dash, anti-AP, anti-AD y ultimate de knock-up). Los estilos engage, poke, split y pick salen de los arquetipos.

#### Rasgos desde los datos del juego (#340)

Los rasgos **salen de los datos del juego** y solo lo que estos no deciden queda en la tabla curada ([champion-traits.ts](../../tools/data-pipeline/champion-traits.ts)), marcado como `estimated`. La app no consulta estas fuentes: todo llega en el contenido generado.

| Fuente | Qué aporta |
| --- | --- |
| `characters/<id>/<id>.bin.json` (CommunityDragon, parche fijado) | Alcance de ataque, etiquetas de habilidad (`mSpellTags`) y enfriamiento de la ulti por rango |
| `lol.stringtable.json` (tooltips oficiales) | Estados (`<status>`), tipos de daño (`<magicDamage>`, `<physicalDamage>`, `<trueDamage>`), `<healing>`, `<shield>` y «Grievous Wounds» |

`kits.json` guarda solo hechos (etiquetas, estados normalizados, tipos de daño, marcas y números), sin texto de Riot. `traits.json` dice de dónde sale cada rasgo: `source` (dato directo), `rule` (regla con nombre sobre el dato) o `estimated` (tabla curada). La procedencia lista los campeones con algún rasgo estimado (`traitsToReview`), los que no tienen enfriamiento de ulti en el dato (`kits.noUltimateCooldown`) y los kits que faltan (`kits.missing`).

| Rasgo | Origen | Regla |
| --- | --- | --- |
| Alcance | `source` | Alcance de ataque: ≤ 300 melee, ≥ 575 largo, el resto rango |
| Enfriamiento de la ulti | `source` | `cooldownTime` de la ulti en los rangos 1 a 3 (la posición 0 repite el rango 1). Sin etiqueta `Ultimate` o con enfriamiento 0 (scripteado): `null`, no se inventa |
| Sustain | `rule` | Habilidades (con pasiva) que curan (`<healing>`, `ActiveHeal`, `SelfHeal`), máximo 3 |
| CC | `rule` | Habilidad con CC duro (estado duro o `ImmobilizingCC*`) y: `AoE` o `Target_Area` es área; `Target_Directional`, `PlayerSelectedDashDirection` o proyectil es skillshot; ninguna de las dos, punto y click. Knock-up si un estado lo es. «Airborne» solo como condición (Yasuo R) no es CC |
| Daño del perfil (`damage`) | `rule` | Del reparto: ≥ 70 % físico es físico, ≥ 70 % mágico es mágico, si no mixto. Los enchanters son `utility`. Sin tipos en los tooltips: `estimated` |
| CC del perfil (`cc`, 0–10) | `rule` | Por fiabilidad: CC duro que el dato marca como inmovilizante 3, +1 en área, +1 con dos o más tipos, +1 en la ulti, −1 si es un skillshot de un objetivo (se esquiva). CC duro sin esa marca (condicional, solo súbditos) 0. Solo ralentiza o silencia 1. Suma con tope 10 |
| Movilidad (`mobility`, 0–10) | `rule` | 2, +1 si es melee. Cada habilidad con dash, blink o salto (etiqueta o tooltip: dash, blink, leap, jump, vault, warp, teleport) suma 3 la primera y 2 las siguientes, +2 si es una etiqueta de teletransporte o blink y +1 en la ulti. Velocidad de movimiento: +1 por habilidad. La pasiva solo suma 1 |
| `frontline`, `power`, `archetypes` | `estimated` | El dato no los decide: siguen de la tabla curada y la procedencia los marca siempre como estimados (no entran en `traitsToReview`) |
| Reparto de daño | `rule` | Cada habilidad con daño pesa 12 repartido entre sus tipos. Los ataques básicos suman físico: 24 los tiradores, 12 los luchadores y asesinos melee y 12 por cada habilidad que potencia o reinicia el ataque (`AttackReset`, `AttackBuff_Duration`, `EmpowerAttack`, `Strike`). Sin tipos en los tooltips: `estimated` |
| `wombo` | `rule` | La ulti inmoviliza en área |
| `aoe` | `rule` | La definitiva y otra habilidad hacen daño en área: dos básicas de área solo limpian oleadas (#1251) |
| `vision` | `rule` | Una habilidad revela o pone visión según su texto (#1251). Sin esa señal, vale la tabla curada y sale en `estimatedKit` |
| `disengage` | `rule` | Una habilidad empuja (`KnockBack` o estado de empuje) |
| `enchanter` | `rule` | Clase soporte sin clase tanque y al menos dos habilidades que curan o dan escudo |
| `antiheal`, `shield`, `shred` | `rule` | «Grievous Wounds» en un tooltip; escudo (`<shield>`, `Shield`, `PassiveShield`); daño verdadero |
| `skillshots`, `projectiles` | `rule` | Al menos dos habilidades dirigidas o con proyectil que se detiene o atraviesa |
| `projectileBlock` | `rule` | Etiqueta `ProjectileDestruction` |
| `hook` | `rule` | Estado de arrastre en una habilidad dirigida |
| `knockupUlt` | `rule` | La ulti necesita un objetivo en el aire (solo «Airborne», sin CC propio) |
| `siege`, `invade`, `farm`, `duel`, `antiDash`, `antiAp`, `antiAd`, `competitive` | `estimated` | El dato del juego no los decide: siguen de la tabla curada y salen en `estimatedKit` para revisarlos |

`damage`, `cc` y `mobility` ya no se leen de la tabla curada cuando hay dato: la tabla solo rellena huecos (Kayn sin tipos de daño, o un campeón sin kit). El pool `real-champions` de `calibration.test.ts` combina esos campeones con dos plantillas sintéticas para aislar el efecto de los perfiles.

**Prueba de cordura** ([champion-sanity.test.ts](../../tools/data-pipeline/champion-sanity.test.ts)): 25 campeones conocidos (Aatrox, Jax, Renekton, K'Sante, Ornn, Rumble, Azir, Orianna, Ahri, Sylas, Syndra, Kai'Sa, Ezreal, Varus, Jinx, Xayah, Nautilus, Rell, Thresh, Lulu, Lee Sin, Vi, Sejuani, Kindred y Zed) con el tipo de daño y los rangos de `cc` y `mobility` que aceptaría un jugador. Parten de los valores curados antiguos (±2) y solo se ensanchan donde el dato difiere con motivo (p. ej. Ornn con la carga de su ulti). Si un campeón solo pasa con una excepción por nombre, no se retoca: se lista en `traitsToReview`. Las reglas no llevan excepciones por campeón.

Lo que el dato decide no lo sobrescribe la tabla (ni para añadir ni para quitar). Sin kit de un campeón, todos sus rasgos son `estimated`. **Meraki Analytics** (subclases y `attributeRatings`) no se usa: su último dato es de agosto de 2025 y la regla de `enchanter` cubre su único uso.

Cada regla tiene un **id** que viaja en `reasons` para que la ficha explique el porqué. La ficha no dice de dónde sale el dato.

**Counters en línea** (mismo rol; A gana a B, y B pierde lo mismo):

| Regla | Puntos | Cuándo |
| --- | --- | --- |
| `range` | 2 | A tiene más alcance (no en jungla) |
| `pokeVsLowSustain` | 2 | A hace poke y B tiene sustain 0–1. Si depende de skillshots lentos, B necesita movilidad < 7 |
| `sustainVsPoke` | 2 | A tiene sustain ≥ 2, no hace poke, y B sí |
| `earlyVsScaling` | 3 | A es fuerte en early y B escala (late) |
| `mobilityVsSkillshots` | 3 | A tiene movilidad ≥ 7 y B depende de skillshots lentos |
| `lockdownVsDash` | 2 | A tiene CC de punto y click o anti-dash y B es melee con movilidad ≥ 7 |
| `antiHeal` | 2 | A aplica anti-curación y B tiene sustain 3 |
| `shieldVsPoke` | 1 | A da escudos y B hace poke |
| `shieldVsSustain` | 1 | A tiene escudo y B es un duelista con sustain alto |
| `tankShred` | 2 | A hace daño porcentual o verdadero y B tiene primera línea ≥ 8 |
| `resistVsDamage` | 2 | A es anti-AP y B hace ≥ 70 % mágico, o anti-AD y B ≥ 70 % físico |
| `splitDuel` | 2 | A es splitpusher duelista y B no es ni lo uno ni lo otro |
| `tankVsBurst` | 1 | A tiene primera línea ≥ 8 y B es asesino frágil (pick o dive, primera línea ≤ 3) |
| `invadeVsFarm` | 3 | Jungla: A invade en early y B farmea |
| `counterGank` | 1 | Jungla: A escaramucea sin ser late y B gankea (pick o engage) sin escaramucear |
| `visionVsPick` | 1 | A controla la visión y B vive de los picks |
| `engageVsEnchanter` | 2 | Soporte: A hace engage y B es enchanter |
| `enchanterVsPoke` | 1 | Soporte: A es enchanter y B hace poke |
| `pokeVsEngage` | 1 | Soporte: A hace poke sin engage y B hace engage |
| `projectileBlock` | 3 | A intercepta proyectiles y una parte importante del kit de B depende de ellos |

**Counters de equipo** (cualquier rol; mismo sentido):

| Regla | Puntos | Cuándo |
| --- | --- | --- |
| `assassinVsCarry` | 3 | A es asesino (pick o dive, movilidad ≥ 7, primera línea ≤ 4) y B es carry a distancia con movilidad ≤ 3 |
| `disengageVsEngage` | 2 | A tiene disengage y B entra en melee con engage |
| `peelVsDive` | 2 | A hace peel y B es asesino o diver melee |
| `aoeVsGrouped` | 1 | A hace daño en área y B es melee frágil que pelea encima (dive o escaramuza, primera línea ≤ 5). Varios rivales de ese perfil favorecen la misma respuesta |
| `engageVsPoke` | 2 | A hace engage con CC ≥ 7 y B hace poke con movilidad ≤ 3 |
| `lockdownVsCarry` | 1 | A tiene CC ≥ 8 de punto y click y B es hypercarry con movilidad ≤ 3 |
| `hookVsImmobile` | 3 | A tiene gancho y B juega a distancia, tiene movilidad ≤ 3 y primera línea ≤ 4 |
| `projectileBlock` | 2 | Como en línea |
| `tankShred`, `antiHeal`, `lockdownVsDash`, `visionVsPick` | 1, 1, 1, 1 | Como en línea |

**Sinergias** (aliados en roles distintos):

| Regla | Puntos | Cuándo |
| --- | --- | --- |
| `wombo` | 3 | Kit con iniciación en área, o engage con CC ≥ 7 en área o knock-up, más daño en área aliado |
| `hypercarryPeel` | 3 | Hypercarry + peel o enchanter |
| `pokeSiege` | 2 | Poke + disengage o asedio |
| `chainCc` | 1 | Los dos con CC ≥ 7 |
| `knockupUlt` | 4 | Knock-up aliado + ultimate de Yasuo |
| `earlyDuo` | 2 | ADC y soporte fuertes en early |
| `scalingDuo` | 2 | ADC de late y soporte de late con peel o de tipo enchanter |
| `pickVision` | 2 | Pick + visión o CC de largo alcance |
| `splitPressure` | 2 | Splitpusher + asedio o disengage (1-3-1) |
| `damageMix` | 1 | Dos fuentes de daño, una ≥ 70 % física y la otra ≥ 70 % mágica |
| `diveTogether` | 1 | Los dos son divers |
| `enchanterDiver` | 2 | Enchanter + melee de dive o escaramuza |
| `frontToBack` | 1 | Tanque (primera línea ≥ 8) + carry a distancia |

**Mezcla.** `valor = round(p × pro + (1 − p) × regla)`, con `p = partidas / (partidas + 20)` y redondeo por magnitud. `pro` es el valor sin redondear de las partidas: `20 × victorias / partidas − 10` en matchups y `12 × victorias / partidas − 6` en counters de equipo y sinergias. Cada partida con ganador de la temporada actual aporta muestra. Los matchups requieren rivales del mismo rol y las sinergias usan parejas aliadas. Los counters de equipo mezclan solo rivales en roles distintos y con al menos una señal del kit. Topes de la base: ±6 para counters y 0–6 para sinergias. Se guardan valores distintos de cero. `reasons` lista las reglas que favorecen al campeón con ventaja, de más a menos puntos.

**Tier.** Media de presencia ponderada: temporada actual × 1, anterior × 0,5 y la de antes × 0,25, desde la primera temporada disponible con picks del campeón. Para las temporadas previas, Cargo devuelve los picks agrupados por campeón y rol y el total de partidas. Se estiman los bans previos con la proporción global bans/picks de la temporada actual. La media se mezcla con el perfil con peso `picks del rol / (picks del rol + 3)`, usando los pesos de temporada también para contar picks. El perfil aporta 0,5 de presencia a campeones con engage, peel, utilidad, tanque, pick, poke, dos roles curados o un nicho competitivo indicado en el kit. Aporta 0,1 al resto y 0,5 a perfiles sin revisar. Esa puntuación ya no se compara con cortes fijos (#401): cada rol ordena a sus campeones por ella (empates por id) y reparte los tiers por cupos acumulados: S+ 3 %, S 8 %, A 17 %, B 27 %, C 30 %, D 15 %, con redondeo mitad hacia arriba y un único corte por tier. Un campeón con menos de 8 picks ponderados en el rol no pasa de B. En modo offline se omiten temporadas históricas sin caché y se registran sus años en la procedencia.

**Mínimos** (test sobre el contenido generado): cada campeón tiene ≥ 1 rol, un tier, ≥ 3 counters a favor y ≥ 3 en contra frente a campeones distintos (línea y equipo), y ≥ 3 sinergias. No se añaden parejas sin señal para rellenar el mínimo.

### Jugadores y equipos

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| J1 | Los 25 atributos salen de estadísticas por rol y liga (percentiles) y de la trayectoria previa (#287), con una fórmula documentada por atributo | Muestra pequeña: el atributo se acerca a la media de su rol y liga |
| J2 | Ajuste por fuerza de liga: un percentil en LCK vale más que en LCS (coeficiente por liga, configurable) | Coeficientes en un solo fichero con su justificación |
| J3 | Pools de campeones (mains, secundarios y débiles) y maestría salen de lo jugado | Jugador con menos de 3 campeones: el resto del pool viene de su rol |
| J4 | Cada equipo tiene nombre, sembrado (por resultados de la temporada), coach y logo | Equipo sin coach en Leaguepedia: coach «sin nombre» con personalidad equilibrada |
| J4a | Los equipos de una liga son los que jugaron su último split regular o más de la mitad de los de la temporada (#368), con excepciones editables | Invitado de un solo split: fuera, y sus jugadores no forman plantilla; franquicia que jugó 2 de 3 splits: se conserva; equipo renombrado: se conserva |
| J5 | La personalidad del coach sale del estilo de draft del equipo (primeros picks, arquetipos y curva) | Pocas partidas: `balanced` |

### App

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | Al arrancar, la pantalla de carga muestra el progreso y abre el juego con todos los campeones reales listos | Sin caché utilizable, explica que hace falta conexión la primera vez y permite reintentar |
| A2 | La configuración agrupa los equipos por liga | 60 equipos: el selector sigue siendo usable (búsqueda o grupos) |
| A3 | Retratos en draft, roles y resultados; logos de equipo con caída al escudo propio | Imagen que no carga: placeholder sin saltos |
| A4 · Hecho | Calibración con equipos, jugadores y campeones reales. K8 y las torres de K11 pasan a la Fase 3.5 | Semillas fijas, con los dos lados de cada emparejamiento. Bandas intactas |
| A5 · Hecho | E2E de una Bo5 con fearless hard en modo real (`quick-draft-real-bo5.spec.ts`) | Sin red, con caché local de imágenes de prueba |
| A6 · Hecho (#412) | Créditos visibles en Ajustes: Leaguepedia (CC BY-SA), CommunityDragon, lolesports.com, aviso de Riot (de `NOTICE.md`) y librerías, con un test que las compara con los `package.json` | — |

El pool `real` pasa las comprobaciones de K1–K7 y K16 del [plan 08](08-simulacion-de-partida.md#invariantes-y-calibración) con 1.000 partidas (600 para K1). Los dragones de K11 también pasan. Se mantienen dos fallos esperados hasta la Fase 3.5.

- **K8 (#348).** Nota media de 75,72 en top, 89,16 en jungla, 81,38 en medio, 83,13 en bot y 85,26 en apoyo. La banda es 56–64 y la separación máxima es de 5 puntos frente a los 13,44 observados.
- **K11 (#357).** Mediana de 17 torres frente a la banda 8–15.

Las pruebas reales de K9 y K15 quedan como `todo` hasta #320, y K12 y K13 hasta #339. K14 conserva la comprobación de K4. Quedan sus contrastes al minuto 5 y 35 y con la build completa.

## Diseño

- [Consultas, cobertura y licencia de Leaguepedia para 2026](../research/leaguepedia-2026-11.md).
- [Evaluación de Riot Games Open Access powered by GRID para la CI](../research/grid-open-access-2026-11.md).
- **Fuente única de esports: Leaguepedia** (API Cargo de `lol.fandom.com`). Tablas previstas: equipos, plantillas de torneo (jugadores y coaches), partidas y estadísticas por jugador y partida. No se usa Oracle's Elixir ni gol.gg mientras su licencia no esté clara.
- **Pipeline** en `tools/data-pipeline/` (Node + TypeScript, fuera del binario): descarga, guarda las respuestas crudas en una caché local fuera del repo, normaliza y escribe `packages/core/content/real/*.json` con procedencia. Los JSON van al repo (datos CC BY-SA; código MIT/Apache) con un `LICENSE` propio en esa carpeta.
- **Cambio de temporada (#288):** Cargo descubre los torneos por liga y año. El snapshot cambia de año al empezar las seis ligas y la ventana de trayectoria avanza con él. La temporada previa solo complementa los atributos de las ligas con poca muestra. [Filtros, umbrales y caché](../../tools/data-pipeline/README.md#cambio-de-temporada).
- **Sin texto ni arte de Riot en el repo:** el snapshot guarda ids de campeón; los nombres (ES y EN), retratos y clases salen de la caché del plan 10 (`champion-summary.json` de CommunityDragon). La tabla curada de arquetipos usa solo ids.
- **Logos de equipos:** nombre de archivo, URL resuelta y SHA-1 de Leaguepedia en el snapshot; se descargan en tiempo de ejecución al origen `leaguepedia` de la caché del plan 10.
- **Plantillas:** el historial conserva los equipos por torneo. La plantilla de temporada asigna cada jugador a su último equipo por partida y marca la suplencia por mayoría de partidas en su rol. Si el identificador de Leaguepedia incluye un desambiguador entre paréntesis, se sustituye por una huella para no publicar nombres reales.
- **Atributos:** cada uno con su fórmula en `tools/data-pipeline/attributes.ts` (por ejemplo, farming ← CS por minuto; visión ← puntuación de visión por minuto; agresividad ← participación en bajas temprana). Los de equipo y mentales (comunicación, shotcalling, temple) parten de la media del rol, ajustada por experiencia y resultados; se marcan como **estimados** en el perfil.
- **Fórmulas creíbles (#280):** cada atributo medido es la media ponderada de los percentiles (rol y liga, suavizados con 12 partidas) de varias métricas (`recipes` en `attributes.ts`; p. ej. peleas = KP, cuota de daño, muertes y asistencias). El percentil se lleva a una banda de **55–88** (centro 71,5), más los **puntos de liga** (LCK +4 · LPL +3 · LEC 0 · LCP −2 · LCS −3 · CBLOL −6) y los **resultados del equipo** (±3 a ±6 puntos según el atributo; los playoffs cuentan doble). Experiencia: partidas de la muestra frente a la media del rol. **Nivel:** media ponderada de los 25 atributos (peso 3 en los siete del foco del rol, seis en bot; 1 en el resto), estirada ×1,3 sobre el centro ([plan 34](34-atributos-nuevos.md#registro-contratos-contenido-y-ficha-900)). **Sembrado:** rating tipo Elo = prior de liga (LCK +150 · LPL +120 · LEC 0 · LCP −80 · LCS −110 · CBLOL −190) + 400·log10(w/(1−w)) con el % de victorias suavizado (12 partidas al 50 %, playoffs ×2); orden global por rating.
- **Jugadores y equipos (#250):** `pnpm data:content` genera `players.json`, `teams.json` y `provenance.json` desde el snapshot, sin red ([README del pipeline](../../tools/data-pipeline/README.md#jugadores-y-equipos)). Los atributos no medibles o basados en proxies van en `estimated`.
- **Contenido en el núcleo:** el mismo esquema del plan 10. `content_version` distinto por snapshot; los goldens siguen con el contenido ficticio.
- **Datos sin licencia clara, nunca:** si una tabla o campo no está bajo CC BY-SA, no entra.

## Decisiones del usuario (22-11-2026)

1. **Temporada:** la foto inicial cubre 2026 completa. A partir de #288, el pipeline descubre el siguiente año automáticamente.
2. **Nombres de campeón:** salen de la **caché** en ES y EN. El modo real exige haber descargado la caché una vez.
3. **Atributos no medibles** (comunicación, shotcalling, temple, resistencia mental): **estimados** desde la media del rol, ajustados por experiencia y resultados, y **marcados como estimados** en la UI.
4. **Coaches:** la personalidad sale del **estilo de draft** del equipo.
5. **Fuerza de liga:** coeficientes fijos y editables, LCK y LPL los más altos y CBLOL el más bajo.
6. **Actualización:** la app no consulta Leaguepedia; un workflow semanal regenera el snapshot y abre un PR, y los datos nuevos llegan con cada versión. Sin cuenta de Leaguepedia.
7. **Campeones:** CommunityDragon en lugar de Data Dragon para nombres, retratos y clases (se actualiza el mismo día del parche y trae la clase).
8. **Riot Open Access (GRID):** se estudian sus condiciones antes de usarlo; solo en el CI, nunca con una clave dentro de la app.

## Troceado en issues (Tarea de plan · milestone «Fase 3 — Pipeline de contenido real»)

| Orden | Issue | Test que lo cierra |
| --- | --- | --- |
| 1 | #247 · Verificar fuentes y licencias (Cargo: tablas, campos y límites) y grabar fixtures | Informe en `docs/research/` |
| 2 | #248 · Pipeline: cliente Cargo educado, caché cruda y snapshot reproducible con procedencia | P1–P4 |
| 3 | #249 · Campeones reales: roles, tier, arquetipos, matchups y sinergias | R1–R3 |
| 4 | #250 · Jugadores: atributos, pools y maestría; equipos, sembrado y coaches | J1–J5 |
| 5 | #251 · Modo real en la app: selector de contenido, nombres y retratos desde la caché, ligas | R4, A1–A3 |
| 6 | #252 · Logos de equipos en la caché (origen `leaguepedia`) | A3 |
| 7 | #253 · Calibración con contenido real, E2E Bo5 en modo real y créditos | A4–A6 |
| 8 | #265 · Campeones desde CommunityDragon: nombres, retratos y clases | R5 |
| 9 | #266 · Workflow semanal que regenera el snapshot con un PR | P5 |
| 10 | #267 · Condiciones de Riot Open Access (GRID) como segunda fuente | Informe en `docs/research/` |
| 11 | #288 · Cambio automático de temporada | P5, P5a |

## Riesgos

- **Límite de la API:** Cargo admite 6 consultas por minuto sin cuenta ([informe](../research/leaguepedia-2026-11.md#límites-y-política)); regenerar la temporada lleva varios minutos, nunca se hace en tiempo de ejecución.
- **Logos sin licencia abierta:** son marcas de sus dueños; solo se descargan en tiempo de ejecución, como el resto de assets de Riot, y nunca entran en el repo.
- **Disponibilidad de Leaguepedia** (cambios de esquema o límites): el snapshot va al repo, así que el juego no depende de la API; solo regenerarlo.
- **Atributos poco creíbles** para jugadores concretos: fórmulas documentadas, revisión de una muestra a mano y ajuste de coeficientes.
- **Legal:** Riot prohíbe usar su PI en juegos (riesgo ya asumido, [ADR 0001](../decisions/0001-stack-tecnologico.md)); los datos de la comunidad se atribuyen según su licencia.

## Catálogo de campeones en la app

- #265 usa `champion-summary.json` de CommunityDragon en `es_es` y `en_gb`. Selecciona los dos primeros parches distintos del listado de Data Dragon (por ejemplo, `16.23.1` → `16.23`). Si alguno de los dos catálogos del primer parche devuelve 404, prueba el anterior.
- Guarda `catalog/es.json` y `catalog/en.json` normalizados y sirve los retratos por alias en `rift-asset://cdragon/champions/<alias>.png`. El manifiesto comprueba tamaños y SHA-256 antes de activar el parche. Los iconos de rol y objetivos se descargan de `latest`, igual que los de estadísticas (KDA, oro, súbditos, daño y visión): el set SVG del marcador de fin de partida del cliente, que se sirve como `image/svg+xml` con `default-src 'none'` (#293).
- **Arte grande (#367):** el resumen no trae la tile, y su ruta no se deduce del alias (`XinZhaoRework`, `Skin0`). Por eso se descarga el JSON de cada campeón (`v1/champions/<key>.json`, máx. 1 MB) y se valida `skins[0]`: aspecto base con id `key × 1000` y `tilePath` con forma fija (`characters/<alias>/skins/base|skin0/images/<nombre>_splash_tile_0.jpg`, en minúsculas; la carpeta debe ser la del campeón). La tile (380×380) se guarda en `tiles/<alias>.jpg` si es un JPEG (bytes mágicos) de 1 MB como máximo, y se sirve como `image/jpeg`. Es opcional por campeón: si falta o la ruta no encaja, queda el icono. Cada JSON se descarga una vez por parche y se reanuda como el resto; no se guarda tras activar el parche. Una caché anterior sin tiles se vuelve a descargar en su mismo parche y, sin red, sigue sirviendo.
- **Nombre de la definitiva (#1288):** sale del hechizo `r` del mismo JSON de cada campeón: en inglés, del `default` que ya se descarga para el arte; en español, de `es_es/v1/champions/<key>.json` (unos 40 KB por campeón). Se valida que el id sea el del campeón y que el nombre sea texto de 1 a 128 caracteres, sin caracteres de control ni de dirección (bidi); si falta (404) o no es válido en algún idioma, el campeón queda sin nombre y el tooltip dice «Definitiva». Se guarda en `catalog/ultimates.json` (id → `{ en, es }`), aparte de `catalog/<idioma>.json`, y el catálogo lo sirve como `ultimates`. Nunca va al repo. Una caché anterior lo añade sin bajar imágenes: **vuelve a descargar el JSON de cada campeón** (en `default` y `es_es`), en la misma pasada que los iconos de la definitiva si también faltan. El orden es seguro ante un corte: primero el fichero nuevo, que el manifiesto aún no lista, y después el manifiesto con su huella. Un corte, un error del servidor (5xx, 429) o una descarga que no se verifica dejan la caché como estaba; el siguiente arranque reintenta y reutiliza los JSON ya completos. Un `ultimates.json` dañado no invalida el catálogo: se abre sin nombres y la siguiente sincronización los repone. «Vaciar caché» lo conserva con el catálogo.
- La UI elige la imagen según el tamaño: tile en las casillas grandes (pool y roles) con `object-position` al 30 % para no cortar la cara, e icono en las pequeñas (vetos, listas y ficha). Si falla, cae al icono y después a las iniciales.
- El renderer obtiene el catálogo bilingüe verificado con `window.riftlegends.assets.champions()`. Devuelve `null` mientras no haya un catálogo disponible.
- Los tests de R5 comprueban que se omiten las entradas no jugables y se rechazan los ids inválidos, los duplicados y los catálogos que no coinciden.

## Imágenes al arrancar (#2151)

Con una descarga pendiente, se muestran los escudos, logos de liga y fotos ya verificados en disco. Se excluyen las fotos de jugadores ausentes o repetidos en los datos actuales. Al terminar cada lote se relee el mapa y solo se actualiza la pantalla si cambió. La URL lleva `?v=<sha256>` para renovar la imagen aunque conserve el nombre. El protocolo comprueba la versión y los bytes contra el manifiesto.

## Logos de equipos en la caché (#252, #284)

- **Origen de las URL:** la API web pública de lolesports.com (`getTeams`), consultada **solo por el pipeline** (`pnpm data:logos`, en desarrollo y CI; la app nunca la llama). Autorizado por el usuario el 22-11-2026. Los logos de Leaguepedia/Fandom devuelven 403 a clientes sin cabeceras de navegador y no se simulan.
- **Pipeline** ([logos.ts](../../tools/data-pipeline/logos.ts)): una petición a la vez, pausa de 1 s, `User-Agent: RiftLegendsDataPipeline/0.1`, sin redirects y respuestas crudas en la caché fuera del repo. Cada equipo del snapshot se empareja con su equipo de lolesports por liga y código (o nombre), prefiriendo los activos; si queda más de uno no se adivina. La tabla de alias cubre lo que no casa (Team Liquid). Descarga cada logo una vez para calcular SHA-256, tamaño y tipo (PNG, JPEG o WebP por magic bytes; máximo 512 KB) y escribe `packages/core/content/real/logos.json` (`provenance` y `logos: [{ team, url, sha256, size, mime }]`, ordenado). Los equipos sin logo se listan al ejecutarlo y la app usa el escudo propio. Nunca se commitean los bytes. Capturas en [fixtures/lolesports](../../tools/data-pipeline/fixtures/lolesports/README.md).
- **Resultado del 22-11-2026:** 60 de 60 equipos (CBLOL 8/8, LCK 10/10, LCP 8/8, LCS 8/8, LEC 12/12, LPL 14/14), todos en `static.lolesports.com`.
- **App:** origen `logos` en `userData/assets/logos/`, con su propio `manifest.json` (tamaño y SHA-256 por logo). La API de main es `syncTeamLogos(fuentes)` y `getTeamLogos()`; el renderer solo lee `window.riftlegends.assets.teamLogos()` (id de equipo → URL). Quien cargue el modo real (#251) llama a `syncTeamLogos` con las entradas de `logos.json` (`id` = `team`).
- Los datos de `logos.json` **no son de confianza**. Se rechaza todo logo que no cumpla ([real-logos.ts](../../packages/contracts/draft/real-logos.ts)): `https` y host exacto `static.lolesports.com` (ruta `/teams/<archivo>`) o `lolstatic-a.akamaihd.net` (ruta `/esports-assets/production/team/<archivo>`), sin credenciales, puerto, query ni fragmento; mime `image/png`, `image/jpeg` o `image/webp` (nunca SVG) con los magic bytes de ese formato; SHA-256 y tamaño iguales a los de `logos.json`; máximo 512 KB. Los redirects no se siguen y el transporte solo admite esos hosts de Riot. Un logo inválido se descarta y los demás continúan.
- La ruta local sale de un slug `[a-z0-9-]{1,64}` del id del equipo (nunca del nombre remoto). Los ids que chocan, vacíos o reservados en Windows llevan un hash del id. Se sirve en `rift-asset://logos/teams/<slug>.<png|jpg|webp>` solo si el manifiesto lo lista y el archivo aún coincide con su SHA-256.
- `TeamCrest` muestra el logo en la misma caja fija que el escudo propio y vuelve a él si falta o falla la carga.
- El campo `logo` de Leaguepedia del snapshot ya no lo lee nadie en la app.
- **Clubes de otros años (#2109):** `past-logos.json` da su logo por el nombre de entonces, con la misma forma, origen de caché y comprobaciones; se descargan después de los actuales. De los 130 nombres de campeones y finalistas desde 2011, 128 tienen logo (77 propio o el más cercano del mismo club, 15 el de su marca actual y 36 son clubes de hoy). Cube Adonis y Qiao Gu Reapers no lo tienen. Una pantalla lo pide con `PastCrest`, que sin logo dibuja las iniciales. No entra en `content_version` ni en las carreras guardadas.

## Fotos de jugadores en la caché (#360)

| Prueba | Resultado esperado |
| --- | --- |
| Pipeline con una respuesta de `getTeams` de prueba | Empareja por equipo y alias de jugador sin distinguir mayúsculas. Omite coincidencias ambiguas, imágenes genéricas conocidas y entradas sin imagen. |
| Caché y protocolo | Rechazan hosts o rutas ajenas, tamaños y formatos inválidos, bytes o SHA-256 incorrectos y redirecciones. Solo sirven archivos verificados y presentes en el manifiesto. |
| Ficha de jugador | Encuadra la foto por la cabeza en un marco Caja con nombre accesible. Muestra una silueta si la foto falta o falla, también para regens y jugadores ficticios. |

- El pipeline lee `teams.json` y `players.json`, reutiliza el emparejamiento de equipos y la caché de `getTeams` de los logos, y escribe `photos.json` con procedencia, id del jugador, URL, SHA-256, tamaño, tipo y dónde está la cabeza. [Comando y opciones](../../tools/data-pipeline/README.md#fotos-de-jugadores).
- Se aplican los mismos límites que a los logos, salvo el tamaño: las fotos admiten hasta 2 MB (`maxPlayerPhotoBytes`) y los logos 512 KB. Las rutas remotas permitidas son `static.lolesports.com/players/<archivo>` y `lolstatic-a.akamaihd.net/esports-assets/production/player/<archivo>`; las de Commons, `upload.wikimedia.org/wikipedia/commons/thumb/…` y siempre con su crédito. Las de Commons van al final, de una en una y con 3 s entre ellas, porque Wikimedia rechaza (429) las seguidas; se respeta su `Retry-After` y lo que falte se pide en el siguiente arranque. [Contrato](../../packages/contracts/draft/real-photos.ts).
- Al entrar en el modo real, main sincroniza `userData/assets/photos/` en segundo plano. El renderer recibe un mapa de id de jugador a URL local mediante `window.riftlegends.assets.playerPhotos()`. El protocolo sirve las imágenes verificadas en `rift-asset://photos/players/<slug>.<png|jpg|webp>`.
- **Encuadre (#2066):** `FramedPhoto` es el único sitio que decide qué se ve de la foto de una persona; las pantallas solo le dan un hueco. La cabeza entera, con aire, va centrada y a un tamaño parecido en todos, y la foto llega hasta abajo. En un hueco estrecho la foto se hace más pequeña. La caja de la cabeza se mide al actualizar los datos y va en `photos.json` con el SHA-256 de su foto: así no hay cálculo ni saltos en pantalla. Main la añade a la URL (`#xywh=…&size=…&end=…`) si el archivo verificado es ese mismo. Una foto sin medida se ve entera, sin recortar; también la de una versión anterior de los datos, hasta que la sincronización la sustituye. Los bordes rectos de la foto (arriba si corta el pelo, y los lados) se funden con el fondo. Un test comprueba todas las fotos en todos los huecos y otro busca en el código los recortes propios más corrientes (ajuste, escala, márgenes y posiciones negativas, y tamaños mayores que el hueco en las clases de la foto); no los ve todos.

## Titulares oficiales de lolesports (#568)

- `getTeams` sirve de **desempate y respaldo** al elegir el titular de cada posición; atributos, estadísticas, nacionalidad y nacimiento siguen saliendo solo de Leaguepedia. La API no marca titulares, así que solo cuenta cuando decide sin adivinar. Detalle en el [README del pipeline](../../tools/data-pipeline/README.md#jugadores-y-equipos).

| Prueba | Resultado esperado |
| --- | --- |
| Hueco que Leaguepedia no cubre | Lo cubre el jugador que lolesports lista en esa posición, emparejado por handle con su página de Leaguepedia; nunca uno ya fichado por otro equipo |
| Varios candidatos | Gana el único que sigue en la lista de lolesports de esa posición; con varios listados o ninguno, el marcado o quien más jugó en el último torneo del club (#2143) |
| Sin lolesports ni Leaguepedia | Lo cubre el agente libre que ocupaba el hueco en el snapshot publicado; si no, esa liga conserva su fichero y el workflow avisa con equipo y rol (#785) |

## Logos de ligas y torneos internacionales (#387)

- `pnpm data:leagues` toma de `getLeagues` los logos de LCK, LPL, LEC, LCP, LCS, CBLOL, First Stand, MSI y Worlds. Guarda la procedencia, URL, SHA-256, tamaño y tipo por id en `content/real/leagues.json`. La app descarga las imágenes en tiempo de ejecución.
- El origen `leagues` usa los mismos límites y verificaciones que los logos de equipo. Admite `static.lolesports.com/leagues/` y `lolstatic-a.akamaihd.net/esports-assets/production/league/`. Sirve archivos listados en su propio manifiesto por `rift-asset://leagues/leagues/<slug>.<png|jpg|webp>`.
- El renderer vuelve a leer el mapa de logos al recibir `assets:teamLogosChanged`. Las etiquetas de liga del selector de equipos y la ficha de cada equipo muestran un icono propio si falta el logo o falla la carga.

## Detalle movido del registro de decisiones

Detalle de implementación y cifras que estaban en el [registro de decisiones](../decisions/README.md) hasta el 28-11-2026 (#658). La decisión vigente sigue en el registro; aquí queda el detalle.

### Registro: Solo contenido real (#386)

2026-11-23. La app usa solo contenido real. (la espera pasa a cubrir toda la caché, fila siguiente). Sin caché ni red explica la primera descarga y permite reintentar. Los tests y las capturas pueden activar el contenido ficticio.

Fuente: [plan 11](11-datos-reales.md), [#386](https://github.com/nbfrodri/riftlegends/issues/386).

### Registro: La pantalla de carga espera a la caché completa (#555)

2026-11-25. **La pantalla de carga espera a la caché completa** (#555): datos de campeones, iconos, tiles, splashes y sonidos oficiales. Si falta algo (primera vez o una versión que añade recursos) muestra el progreso de lo que falta; con la caché completa entra al momento y busca parches en segundo plano. Una caché incompleta se completa aunque su parche ya no se ofrezca, o pasa a un parche nuevo completo. **Sin red** avisa («Faltan imágenes y sonidos oficiales…») y deja «Continuar» con las imágenes y sonidos de reserva; nunca bloquea. **Logos de equipos y ligas y fotos quedan fuera**: son best-effort por pantalla (dependen del snapshot y de lolesports.com, fallan por elemento y cada pantalla tiene su escudo o silueta)

Fuente: [#555](https://github.com/nbfrodri/riftlegends/issues/555), [plan 11](11-datos-reales.md).

### Registro: Ficha de jugador

2026-11-23. **Ficha de jugador**: atributos con color por nivel (verde alto, rojo bajo) y el nivel también como texto; sin iconos por atributo; valores estimados en cursiva atenuada (la leyenda se sustituye por un tooltip, fila del 24-11); atributos poco relevantes para el rol atenuados con explicación (`LOW_RELEVANCE`, solo visual, no afecta a la simulación); pool de campeones (principales, secundarios y débiles) con maestría

Fuente: [plan 11](11-datos-reales.md#fotos-de-jugadores-en-la-caché-360).

### Registro: Campeones (#319, #400)

2026-11-23. **Campeones** muestra solo el contenido real; (sustituido por la pantalla de carga, #386). El contenido ficticio no se ofrece en la UI (solo en tests, con `RIFT_E2E_CONTENT`). Tier list por rol de S+ a D, retratos sin nombre (nombre en la etiqueta accesible y el tooltip), sin la procedencia de los datos y **sin temporada** (el contenido vale para cualquier temporada; cada carrera tiene su meta, #400). Un clic o Intro abre el detalle: ficha, todas las sinergias, enfrentamientos por línea, counters de equipo y las composiciones a las que aporta (identidades del contenido según sus arquetipos). El detalle se cierra con Escape o con un clic fuera y devuelve el foco al campeón; sin borde superior de color de acción (#400)

Fuente: [#319](https://github.com/nbfrodri/riftlegends/issues/319), [#400](https://github.com/nbfrodri/riftlegends/issues/400).

### Registro: Créditos en Ajustes (#253)

2026-11-24. **Créditos en Ajustes** (pestaña «Créditos» desde #691; `/ajustes/creditos` lleva a ella): una tarjeta por fuente de datos (uso, licencia o tipo de acceso y botón al sitio), librerías agrupadas por área en chips con el nombre y la licencia atenuada (sin «·», #586) (lista comprobada con un test contra los `package.json`) y el aviso de Riot de `NOTICE.md` (única fuente) en una banda al pie. Los enlaces se abren en el navegador del sistema solo si su host está en la lista de `external-links.ts`

Fuente: [plan 11](11-datos-reales.md), [#253](https://github.com/nbfrodri/riftlegends/issues/253).

### Registro: Ficha de jugador sin leyenda fija (#398)

2026-11-24. Ficha de jugador: **sin leyenda fija** de estimados; siguen en cursiva atenuada y su número lleva un tooltip «Estimado · No se puede medir con estadísticas». El lector de pantalla sigue anunciando «Estimado»

Fuente: [#398](https://github.com/nbfrodri/riftlegends/issues/398).

### Registro: Base de datos (#443)

2026-11-24. Sección **«Base de datos»** en la barra lateral, tras Campeones, con tres vistas en un control segmentado: **Jugadores** (todos los del contenido, suplentes incluidos, en la `DataTable` con foto, nacionalidad con bandera, posición, equipo con logo, liga y nivel; panel de filtros del mercado con atajos Top nivel y Titulares, posición, nivel, estado, liga, equipo y nacionalidad), **Equipos** (tarjetas con logo, liga y sembrado, entrenador y plantilla) y **Entrenadores** (equipo, liga, estilo de draft y nivel). Una fila o un jugador abre su ficha en un diálogo; Escape o un clic fuera la cierran. Solo datos del contenido: sin edad ni nacionalidad del entrenador, que el contenido no trae. El núcleo responde con la consulta `content.database`

Fuente: [#443](https://github.com/nbfrodri/riftlegends/issues/443).

### Registro: Ficha de jugador grande en la Base de datos (#544)

2026-11-25. **Ficha de jugador grande en la Base de datos**: el diálogo ocupa la mayor parte de la ventana (90 % del ancho y 84 % del alto, hasta 1360×820) y su tipografía, foto, nivel, atributos y retratos del pool crecen con ella. Mismos datos y estilo Caja; la bandera sigue sobre la línea base del nombre. Scroll interno solo si no cabe. El panel de la ficha en el draft no cambia (`size="dialog"` solo en la Base de datos)

Fuente: [#544](https://github.com/nbfrodri/riftlegends/issues/544).

### Registro: Ficha de jugador con barras (#558)

Sigue así en el panel del draft; la ficha grande cambió en [#2002](42-estadisticas-pro.md#la-ficha-desde-2002).

2026-11-25. **Ficha de jugador con barras** (opción A de tres): cada área de atributos es una tarjeta sutil y cada atributo lleva, bajo su nombre y su número, una barra fina tan ancha como el valor sobre 100 y del color de su nivel (`levelFill`; gris atenuado si es estimado). El pool muestra cada grupo (principales, secundarios, débiles) con su título y, bajo cada retrato, una barra de maestría del color de su nivel y su número; nombre del campeón en el tooltip y débiles atenuados. Igual en la Base de datos y en el panel del draft; cabe sin scroll a 1280×720

Fuente: [#558](https://github.com/nbfrodri/riftlegends/issues/558).
