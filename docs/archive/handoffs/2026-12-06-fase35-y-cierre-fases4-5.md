# Handoff: Fase 3.5 en curso y cierre de las Fases 4 y 5

Estado: archivado. Sustituido por [2026-12-08-fase35-en-serie.md](../../handoffs/2026-12-08-fase35-en-serie.md). Sustituye a [2026-12-01-fase4-a-fase5.md](2026-12-01-fase4-a-fase5.md).

Decisiones en el [registro](../../decisions/README.md); estado de cada fase en el [plan general](../../plans/00-plan-general.md). Cómo se fusiona: [scripts/README.md](../../../scripts/README.md).

## ▶ Estado para retomar (06-12)

`main` en verde, también `verify-windows`. `SIM_VERSION` 31. Todos los issues abiertos tienen milestone (los sueltos, en **Mantenimiento**).

| Frente | Dónde está |
| --- | --- |
| Fase 3.5 | Paso 0 hecho (#934). Siguen #1073 (bug: torres del nexo tras caer el nexo), después #935 y el orden del plan general, de uno en uno |
| Fase 4 | Quedan #1075, #773, #661, #670 y #429 |
| Fase 5 | Quedan #1074 (botón «Un día» junto a «Continuar», decidido) y #764 |
| Fase 6 | Plan de despido y ofertas aprobado (plan 14 §6, #1059); sus issues de tarea, por crear |
| Pruebas del usuario en Windows (05-12) | #1073 a #1088, ya con fase |

## Avisos

- **Ramas apiladas fusionadas con squash:** antes de traer `main`, fusionar la última cabeza de cada PR anterior y después `origin/main`, con rerere desactivado (`GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=rerere.enabled GIT_CONFIG_VALUE_0=false`).
- **Auto-merge de Dependabot:** no lanza el CI de `main`; lanzarlo con `gh workflow run ci.yml --ref main` y vigilarlo (#1071).
- **Carreras guardadas:** si un PR cambia la forma de las reglas o del contenido, hace falta una migración de la copia del contenido (`packages/persistence/schema.ts`) y una carrera congelada `schema-vN.sql` (#934).
- **Utilidades de Tailwind propias:** `scroll-edge-*` solo acepta valores entre corchetes (`scroll-edge-[16px]`); una clase inexistente no avisa (#1067).
- **Intermitentes conocidos:** tooltip del radar en `database.spec` en Windows (#961) y T9 de `settings.spec` (#963): relanzar el job.
- **Runner de Windows:** pantalla de 1024×768, menor que la ventana mínima; los fallos solo en `verify-windows` suelen venir de ahí.
- **Registro de decisiones:** `merge=union` puede duplicar una fila; `decision-log.test.ts` lo detecta.
- **`/tmp` con cuota:** para runs largos, `TMPDIR` en `~/.cache/rift-tmp/`.

## Reglas del usuario

- Respuestas en español, claras y breves. Nada de «AI slop» ni de «·» u otros signos como separador.
- **TDD estricto:** commit del test en rojo y después el de la implementación.
- **Nada de `git stash`** ni force-push.
- **Títulos de PR en inglés** y cuerpo en español.
- Visto bueno del usuario (con capturas, o vídeo si hay animación) antes de encolar; **encolar cada PR en cuanto se aprueba**, sin acumularlos.
- Vigilar el CI de cada PR y el de `main` tras cada fusión; diagnosticar cada fallo.
- No ensanchar bandas, no subir límites de tests ni reducir muestras; no ajustar constantes a la semilla.
- Subagentes: el usuario elige modelo y effort. Portátil de 16 GB: como máximo 3 a la vez y solo con 6 GB libres; la cola con `systemd-run --user ... -p MemoryMax=3G`.
