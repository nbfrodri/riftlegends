# Plan 46: objetos reales en pantalla

- **Estado:** aprobado por el usuario (13-12-2026; [decisiones](#8-decisiones-del-usuario-13-12-2026)). Issue paraguas [#1498](https://github.com/nbfrodri/riftlegends/issues/1498); troceado en #1526–#1528.
- **Fase:** Mantenimiento (milestone de sus issues).
- **Depende de:** [plan 08](08-simulacion-de-partida.md#ampliación-08-12-nivel-y-objetos-por-jugador-338) (objetos genéricos, #338), [plan 11](11-datos-reales.md) (Leaguepedia y caché de CommunityDragon) y el cara a cara y el resultado de #1202.

## 1. Objetivo y alcance

Cada hueco de objeto del cara a cara y del resultado muestra un **objeto real** (icono y nombre) coherente con el campeón y su rol. **La simulación no cambia:** sigue decidiendo por las 9 categorías genéricas de [`items.ts`](../../packages/core/match/items.ts); el objeto real es solo lo que se dibuja (decisiones del usuario del 12-12, en el issue).

| Entra | Queda fuera |
| --- | --- |
| Builds del pro por campeón y rol (Leaguepedia), con respaldo por tipo de campeón y por rol | Cambiar la simulación, `SIM_VERSION`, los hechos o `content_version` |
| Nombres (ES y EN) e iconos de CommunityDragon en la caché, descargados en tiempo de ejecución | Tienda, componentes, objetos por parche simulado o por meta de la carrera |
| Cara a cara y resultado del mapa (los dos sitios de `ChampionItems`) | Contenido ficticio: conserva los iconos genéricos |

### Lo que da el dato (comprobado el 13-12)

| Fuente | ¿Objetos por jugador y partida? | Coste |
| --- | --- | --- |
| **`ScoreboardPlayers.Items`** de Leaguepedia (Cargo) | **Sí:** inventario final de 6 huecos, nombres en inglés separados por `;` (huecos vacíos y algún componente). Incluye las seis ligas, **también la LPL** | La misma consulta que ya hace `data:summoners` (campeón, rol y hechizos de las partidas oficiales del año), con un campo más: 23.960 filas, unas 48 páginas, ~9 min a 11 s por página. Si se comparte la consulta, **0 peticiones extra** |
| Caché de timelines (`data:timelines`) | No: el resumen no guarda compras. La timeline de Riot sí tiene `ITEM_PURCHASED` | Volver a pedir 1.721 páginas de ~1,2 MB y no tiene LPL. Descartada |
| Consultas actuales del snapshot (`queries.ts`) | No piden `Items` | — |
| CommunityDragon `v1/items.json` (`default` y `es_es`) | Id, nombre, `iconPath`, `categories`, `priceTotal`, `from`/`to` y descripción | ~0,7 MB por idioma; iconos PNG en `assets/items/icons2d/` (200 comprobado) |

Ejemplo real: Aatrox jungla, `Guardian Angel;Sundered Sky;Spear of Shojin;Mercury's Treads;Warden's Mail;Control Ward`.

## 2. Lista de tests

### Contrato (`packages/contracts`)

- `realItemBuildsSchema` acepta el fichero publicado y rechaza: id de objeto no entero, categoría fuera de las 9 de `Item`, una lista con un objeto repetido, una lista de campeón con menos de `minGames` partidas y una lista de un id que no está en `items`.

### Pipeline (`tools/data-pipeline`, issue A)

- **Nombres a ids:** un nombre de Leaguepedia se resuelve al id de la Grieta (el menor id en tienda por debajo de 100.000; si ninguno en tienda tiene ese nombre, el menor fuera de tienda, como los objetos transformados: Muramana; los duplicados de ARAM y Arena, 22xxxx y 77xxxx, no cuentan), sin distinguir mayúsculas ni el tipo de apóstrofo. Un nombre sin id se cuenta y se lista en la salida; nunca se inventa.
- **Objeto terminado:** cuentan los objetos sin mejora (`to` vacío), las botas de nivel 2 o más y los de apoyo terminados; fuera componentes, consumibles, guardianes de visión, trinkets y objetos iniciales de línea o jungla. Huecos vacíos ignorados.
- **Categorías:** cada objeto lleva una o varias de las 9: `boots` (`Boots`, y solo esa: un jugador no dibuja dos pares), `crit` (`CriticalStrike`), `mage` (`SpellDamage`), `fighter` (`Damage` sin crítico), `tank` (vida y armadura o resistencia, sin daño), `armor` (`Armor`), `magicResist` (`SpellBlock`), `utility` (`Aura`, regeneración de maná sin daño físico ni crítico, o de apoyo) y `antiHeal` (la descripción aplica Heridas graves). Lo que la regla no decide va en `item-manual.ts`, con fuente. Tabla de casos con objetos reales (Filo infinito: `crit`; Espino: `tank`, `armor`, `antiHeal`; Reloj de Zhonya: `mage`, `armor`).
- **Builds:** con filas de fixture, cada lista de campeón y rol ordena por veces comprado (empate por id), solo con `minGames` partidas o más del campeón en ese rol y como mucho `maxItems` objetos. Las listas por tipo de campeón (con `championKind` del núcleo) y por rol agregan las mismas filas.
- **Privacidad:** la consulta pide solo campeón, rol, hechizos y objetos: ninguna partida, equipo ni jugador llega a la caché ni al repo (como `summoners.json`).
- **Tamaño:** el fichero publicado ocupa como máximo **64 KB**.
- **Offline:** `--offline` regenera los mismos bytes desde la caché; sin la respuesta en caché, falla.

### Main: caché (`apps/desktop/src/main/assets`, issue B)

- Con transporte falso: descarga `items.json` en `default` y `es_es` del parche activo y guarda en `catalog/items.json` solo id y nombre ES/EN de los ids de `item-builds.json`.
- Descarga `items/<id>.png` desde el `iconPath` validado (patrón estricto, en minúsculas, ≤ 1 MB, PNG real). Un `iconPath` raro o un PNG falso se descarta y ese objeto queda sin icono.
- Una caché anterior a este plan solo descarga lo que falta y la app abre sin esperar; «Vaciar caché» borra los iconos de objetos y los vuelve a bajar.
- Sin red: no falla y deja la caché como estaba.

### Vista (`apps/desktop/src/renderer/match`, issue C)

- **Asignación** (`realItemsFor`, pura): cada hueco recibe un objeto real cuya lista de categorías incluye la del hueco; **nunca repite un objeto en un jugador**; busca en la lista del campeón y rol, después en la de su tipo y rol, después en la del rol; si no queda ninguno, ese hueco es genérico.
- **Estable al comprar** (fast-check): la asignación de los primeros `n` objetos es el prefijo de la de los seis. Un objeto ya dibujado no cambia al comprar el siguiente.
- **Determinista:** misma entrada, misma salida; sin azar ni reloj.
- **Ficticio:** un campeón que no está en el catálogo real da todos los huecos genéricos.
- **Componente:** con nombre e icono en caché, el hueco muestra la imagen y el tooltip el nombre en el idioma de la UI; sin icono, sin nombre o si la imagen falla, el icono genérico de hoy con su texto. El lector de pantalla lee el nombre real.
- **E2E sin red:** el cara a cara y el resultado se ven con los objetos genéricos y sin errores.
- **Simulación igual:** este plan no toca `packages/core/match` ni el contenido que carga el núcleo; los goldens y la calibración no cambian.

## 3. Diseño

### 3.1 Pipeline: `item-builds.json` (issue A)

Nuevo `pnpm data:items` → `packages/core/content/real/item-builds.json`, validado con `real-item-builds.ts`.

- **Consulta:** la de `acquireSummoners` con `SP.Items` añadido, en una función compartida. `data:summoners` y `data:items` piden exactamente la misma consulta, así que la segunda sale de la caché del cliente. La caché de `data:summoners` se invalida una vez.
- **Catálogo:** `items.json` de CommunityDragon del parche fijado en `champions.ts`, solo para resolver nombres y clasificar; se guardan id y categorías, nunca nombres, iconos ni descripciones.
- **Forma:**

```jsonc
{
  "provenance": { "builds": { "source": "Leaguepedia", "licence": "CC BY-SA 3.0", "season": 2026, "rows": 23960, "unmatched": 12, "minGames": 10 },
                  "items": { "source": "CommunityDragon", "patch": "16.23", "url": "…" } },
  "items": [{ "id": 3031, "categories": ["crit"] }],
  "champions": [{ "champion": "aatrox", "kind": "fighter" }],
  "builds": [{ "champion": "aatrox", "role": "jungle", "games": 41, "items": [6333, 3161] }],
  "kinds": [{ "kind": "fighter", "role": "top", "items": [] }],
  "roles": [{ "role": "top", "items": [] }]
}
```

- **Umbrales:** `minGames` 10 por campeón y rol; `maxItems` 12 por lista, y las listas de tipo y de rol con al menos 4 objetos por categoría si existen. `champions` lista todos los campeones reales con su tipo, para el respaldo de los que no tienen build.
- Se ejecuta a mano, como `data:summoners`, tras `data:champions` (necesita el tipo de cada campeón).
- **Tipo de campeón:** Node no puede cargar `championKind` del núcleo (importa sin extensión), así que el pipeline lo repite en `kindOf` y un test lo compara con el del núcleo para todos los campeones reales. Decisión del usuario del 13-12: se mantiene así, sin tocar `packages/core/match`.

### 3.2 Asignación a cada hueco (issue C)

`realItemsFor(build: Item[], champion, role, builds)` devuelve un id o `null` por hueco:

1. Candidatos, en orden y sin repetir: la lista del campeón en ese rol, la de su tipo en ese rol y la del rol.
2. Para cada hueco, de izquierda a derecha: el primer candidato que tenga la categoría del hueco y no se haya usado en este jugador.
3. Sin candidato, `null`: ese hueco se dibuja genérico.

La build de la simulación repite la categoría principal hasta cuatro veces (`[main, boots, main, main, main, main]`), así que el luchador recibe sus cuatro objetos de luchador más comprados, distintos. Como la vista solo ve los objetos ya pagados, que son un prefijo de la build, asignar en orden hace que un hueco nunca cambie.

**Dónde vive:** la vista del resultado se construye en el renderer a partir de los hechos `match.ended`, que guardan las categorías. Por eso la asignación es una función pura del renderer y **nunca se guarda**: ni hechos, ni vistas del núcleo, ni contenido de la carrera. Las series ya jugadas también muestran objetos reales.

### 3.3 Caché de nombres e iconos (issue B)

- Main importa `item-builds.json` (como `logos.json` y `photos.json`) para saber qué ids pedir.
- Con el parche activo del catálogo de campeones, descarga `items.json` en `default` y `es_es` (límite de 4 MB, como el catálogo), y guarda `catalog/items.json` con `{ id: { en, es } }`.
- Iconos: `iconPath` `/lol-game-data/assets/ASSETS/Items/Icons2D/<fichero>.png` → `<parche>/plugins/rcp-be-lol-game-data/global/default/assets/items/icons2d/<fichero en minúsculas>`, a `items/<id>.png`. Unos 150–250 iconos, alrededor de 1–2 MB.
- Como las ultis (#1183, #1288): una caché vieja solo completa lo que falta y la app abre sin esperarlo. Una instalación nueva lo baja con el resto del parche.
- El renderer recibe, por los recursos opcionales, los nombres en caché y las builds; `useRealItem(id)` da `{ src, name }` o nada.
- **Nada de Riot en el repo:** el JSON publicado solo lleva ids numéricos y categorías (como los ids de hechizo de `summoners.json`); nombres e iconos solo en la caché del usuario.

#### Hecho en #1527

| Punto | Cómo quedó |
| --- | --- |
| Ids que se piden | `items[].id` de `item-builds.json`, que main importa como `logos.json` y valida con el contrato de A (`realItemBuildsSchema`). Solo ids de la Grieta (hasta 99.999) y 512 como máximo; un fichero no válido no pide nada |
| Nombres | Del objeto con ese id exacto en `default` y `es_es`; un nombre vacío, de más de 128 caracteres o con caracteres de control o bidi deja el objeto fuera |
| `iconPath` | En minúsculas debe ser `/lol-game-data/assets/assets/items/icons2d/` más hasta dos carpetas y el fichero `.png`; cada nombre son letras, dígitos y `_` unidos por puntos sueltos (hay iconos reales con punto o en subcarpeta), así que ningún tramo es `.` ni `..`. Se baja solo de `raw.communitydragon.org` por HTTPS, sin redirecciones, como el resto de la caché |
| Caché | `catalog/items.json`, `items/<id>.png` y la lista `items` de ids intentados en el manifiesto del parche. Falta un objeto si no está en esa lista o su icono está dañado: solo se baja lo que falta y la app no lo espera. Un 404 del icono cuenta como intentado, y también un catálogo que el parche no tiene (404 o 410) o que no es válido, sin borrar los nombres ya guardados (#1531; igual con los datos del campeón para las definitivas); un error del servidor (5xx, 403, 408 o 429) (también en un icono, que conserva su nombre) o sin red, no. El renderer solo ve un icono si su fichero sigue cuadrando con el manifiesto |
| «Vaciar caché» | Borra nombres e iconos de objetos; la siguiente sincronización los baja con el resto del parche |
| Renderer | `assets.items()` da `{ id: { en, es, icon } }`; `useRealItem(id)` da `{ src, name }` solo si hay nombre e icono. Las builds no viajan por IPC: el renderer las importará en C con el contrato de A |

### 3.4 Pantalla (issue C)

`ChampionItems` recibe además campeón y rol. Cada hueco con objeto real muestra su icono a 16 px (o el tamaño de `--item-slot`), con el mismo borde y la misma separación de hoy. Tooltip: el nombre real como título y, debajo, la categoría que usa la simulación («Luchador»), para que el desglose siga cuadrando. Sin icono, el icono genérico de hoy. Lo comprueban las capturas del cara a cara y del resultado.

La categoría principal que decide la simulación se contrasta con estas builds en `items-real.test.ts` (#1533): desde entonces un `engage` mágico compra mago (utilidad en support) y uno físico luchador, como en el pro. Detalle y excepciones, en el [plan 08](08-simulacion-de-partida.md#ampliación-08-12-nivel-y-objetos-por-jugador-338).

## 4. Cómo se le explica al jugador

- Cada jugador lleva los objetos que los pros suelen comprar con ese campeón en ese rol: los ves con su icono y su nombre bajo el jugador en el cara a cara y en «Todas las estadísticas».
- Si el campeón casi no se juega en el pro, lleva los de los campeones de su tipo o los de su rol.
- Al pasar el ratón ves el nombre del objeto y la clase que cuenta en la partida (crítico, luchador, mago, tanque, apoyo, botas, armadura, resistencia mágica o antisanación). La partida solo usa esa clase, así que dos objetos de la misma clase valen lo mismo.
- Sin conexión la primera vez, ves los iconos genéricos hasta que se descarguen.

La [guía del jugador](../guia/partida.md#nivel-y-objetos) se actualiza en el PR del issue C.

## 5. Troceado en issues

| Issue | Entregable | Label | Test que lo cierra |
| --- | --- | --- | --- |
| A (#1526) | `data:items`: consulta compartida con `data:summoners`, clasificación, `item-builds.json`, contrato, README del pipeline y atribución en Créditos | `area:data-pipeline` | Tests del pipeline y del contrato de §2 |
| B (#1527) | Caché de nombres e iconos de objetos en main y recursos opcionales | `area:ui` | Tests de caché de §2 |
| C (#1528) | `realItemsFor`, `ChampionItems` con objetos reales, guía del jugador y capturas | `area:ui` | Tests de vista, componente y E2E sin red de §2; aprobación de las capturas por el usuario |

A y B pueden ir en paralelo (B se prueba con un `item-builds.json` de fixture); C depende de los dos.

## 6. Documentación que cambia

- [Pipeline](../../tools/data-pipeline/README.md): sección de `data:items` (A).
- [Registro de datos reales](../decisions/datos-reales.md): fila de este plan (aquí) y la del comando si cambia algo al implementarlo.
- [Guía del jugador](../guia/partida.md) y [NOTICE.md](../../NOTICE.md) si hace falta citar los marcadores (C y A).

## 7. Riesgos

| Riesgo | Respuesta |
| --- | --- |
| Leaguepedia escribe un nombre distinto al de CommunityDragon o un objeto retirado en un parche | Se lista sin id en la salida y en la procedencia; ese objeto no entra. Si pasan de un 5 % de las filas, el comando avisa |
| CommunityDragon cambia un id o un `iconPath` en un parche nuevo | Ese hueco cae al genérico; el siguiente `data:items` lo corrige |
| La clasificación por categorías falla en un objeto | `item-manual.ts` con fuente, como `champion-kit-manual.ts` |

## 8. Decisiones del usuario (13-12-2026)

Aprobadas por el usuario el 13-12, todas según la recomendación del plan.

| Pregunta | Decisión |
| --- | --- |
| Tooltip | Nombre real como título y, debajo, la clase que cuenta en la partida |
| Series ya jugadas | También muestran objetos reales (carreras guardadas y resultados antiguos): es solo dibujo y la asignación es fija |
| Hueco sin objeto real | Solo ese hueco queda genérico; el resto del jugador sigue con objetos reales |
| Actualización | `data:items` se ejecuta a mano, como `data:summoners`; no entra en el workflow semanal |
