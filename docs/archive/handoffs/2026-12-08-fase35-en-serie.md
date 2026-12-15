# Handoff: Fase 3.5 en serie y cierre de las Fases 4 y 5

Estado: archivado (sustituido por [2026-12-15-fase35-y-cierre-fase5.md](../../handoffs/2026-12-15-fase35-y-cierre-fase5.md)). Sustituye a [2026-12-06-fase35-y-cierre-fases4-5.md](./2026-12-06-fase35-y-cierre-fases4-5.md).

Decisiones en el [registro](../../decisions/README.md); estado de cada fase en el [plan general](../../plans/00-plan-general.md); último repaso del proyecto en la [auditoría del 08-12](../../audits/2026-12-08-auditoria.md). Cómo se fusiona: [scripts/README.md](../../../scripts/README.md).

## ▶ Estado para retomar (08-12, tarde)

`main` está en `SIM_VERSION` 33. Se fusionaron la recalibración del cierre de K21 (#1191, con el recorte de C1 aprobado por el usuario) y la exportación comprimida (#1193).

El usuario mantiene la prioridad de la Fase 3.5 para el trabajo nuevo. Lo ya empezado se termina.

| Frente | Dónde está |
| --- | --- |
| Fase 3.5 | Hechos los pasos 0 y 1 (#1115) y el cierre de K21 (#1133). Composiciones (#326, PR #1199 → #338 → #350…) y objetivos (#905, PR #1198 → #906 → #907…). #352 y #364 van al final, tras #350, #351 y #363. [Orden completo](../../plans/00-plan-general.md#orden-de-trabajo-aprobado-el-11-12-2026) |
| Fase 4 | Tras fusionar #1195, solo quedan #584 y #670 |
| Fase 5 | Tras la cola quedan el test de mutación (#974) y el bench semanal (#1200). Cerrados los arreglos de la auditoría (#1160 a #1166) |
| Fase 6 | En espera hasta cerrar la 3.5. Queda el despido: #1101, #1102, #1104 y #1105 |
| Pruebas del usuario en Windows (05-12) | #1073 a #1088 cerradas, salvo #1084 (volumen de la música, Fase 9) |

**Cola de fusión**

1. #1196 (#948)
2. #1194 (#975 y #968)
3. #1195 (#429 y #982)
4. #1198 (#905)
5. #1199 (#326), después de volver a fusionar `main` y subir a `SIM_VERSION` 35.

**Issues nuevos**

- #1192. K21 y K16 quedan al límite fuera del bloque de semillas del test.
- #1197. Disputar los dragones en cuanto aparecen. Hasta entonces, se espera que falle el test K35 del dragón anciano.
- #1200. El bench semanal falla en `main`. Se aborda después de la Fase 3.5.

## Avisos

- **Ramas apiladas fusionadas con squash:** antes de traer `main`, fusionar la última cabeza de cada PR anterior y después `origin/main`, con rerere desactivado (`GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=rerere.enabled GIT_CONFIG_VALUE_0=false`).
- **Auto-merge de Dependabot:** no lanza el CI de `main`; lanzarlo con `gh workflow run ci.yml --ref main` y vigilarlo (#1071).
- **Carreras guardadas:** si un PR cambia la forma de las reglas o del contenido, hace falta una migración de la copia del contenido (`packages/persistence/schema.ts`) y una carrera congelada `schema-vN.sql` (#934).
- **Preparar en paralelo, fusionar en serie** (decisión del usuario del 08-12). Los PR `sim:` se preparan en ramas apiladas y se fusionan de uno en uno. Cuando le toca, cada PR incorpora `main`, sube `SIM_VERSION` a la versión de `main` más uno, regenera los goldens y recalibra.
- **Utilidades de Tailwind propias:** `scroll-edge-*` solo acepta valores entre corchetes (`scroll-edge-[16px]`); una clase inexistente no avisa (#1067).
- **Tests con tiempo:** bajo carga pueden pasar de su límite; no subir el límite, relanzar el job y diagnosticar (#1119 a #1121).
- **Runner de Windows:** pantalla de 1024×768, menor que la ventana mínima; los fallos solo en `verify-windows` suelen venir de ahí.
- **Registro de decisiones:** `merge=union` puede duplicar una fila; `decision-log.test.ts` lo detecta.
- **`/tmp` con cuota:** para runs largos, `TMPDIR` en `~/.cache/rift-tmp/`.

## Reglas del usuario

- Respuestas en español, claras y breves. Nada de «AI slop» ni de signos como separador.
- **TDD estricto:** commit del test en rojo y después el de la implementación.
- **Nada de `git stash`** ni force-push.
- **Títulos de PR en inglés** y cuerpo en español.
- Visto bueno del usuario (con capturas, o vídeo si hay animación) antes de encolar; **encolar cada PR en cuanto se aprueba**, sin acumularlos.
- Vigilar el CI de cada PR y el de `main` tras cada fusión; diagnosticar cada fallo.
- No ensanchar bandas, no subir límites de tests ni reducir muestras; no ajustar constantes a la semilla.
- Subagentes: como máximo 4 a la vez y solo con 6 GB libres (portátil de 16 GB); la cola con `systemd-run --user ... -p MemoryMax=3G`.
- Modelo de los subagentes: Opus high para la cadena `sim:`, la calibración y las reglas del núcleo; Sonnet medium para arreglos de UI, tests y refactors pequeños. El diseño visual va a Codex, con el modelo y effort que elija el usuario.
- Modelos: Opus con effort alto para simulación y núcleo; Sonnet con effort medio para UI pequeña y tests.
- Diseño visual: a Codex, con el modelo y el effort que elija el usuario entre las opciones que se le presentan.
