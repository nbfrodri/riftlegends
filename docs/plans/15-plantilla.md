# Plan 15: Plantilla

- **Estado:** aprobado por el usuario (21-12-2026). Hechos #1889 y #1890. Sin decisiones propias: usa D1 y D4–D6 de la [ampliación del Mercado](17-mercado.md#7-decisiones-del-usuario-21-12-2026).
- **Fase:** 6. Ocupa el número 15, que el índice reservaba a «Pantallas densas y navegación por teclado» sin fichero, y que el plan 21 y #1453 ya citan como el de Plantilla. Las demás pantallas densas de esa fila están hechas en sus planes.
- **Depende de:** carrera ([plan 14](14-carrera.md)), roles y alineación ([plan 50](50-roles-del-jugador.md)), contratos ([plan 30](30-finanzas.md)) y Mercado ([ampliación del plan 17](17-mercado.md)).
- **Bloquea:** [#1706](https://github.com/nbfrodri/riftlegends/issues/1706), [#1453](https://github.com/nbfrodri/riftlegends/issues/1453), [#1655](https://github.com/nbfrodri/riftlegends/issues/1655) y [#1780](https://github.com/nbfrodri/riftlegends/issues/1780).
- **Ya decidido y no se reabre:** la alineación se cambia aquí y vale hasta que la cambies (plan 50, P4); se avisa del coste antes de guardar (plan 50, U2); moral en cinco palabras y tres parejas de química (plan 21); columna «Confía en ti» (ampliación del plan 21); sección «Academia» con «Subir» y «Bajar» (plan 53, U3); renovar se puede siempre (plan 17).

## 1. Lista de tests

### Equipo (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| T1 | «Plantilla» abre `/carrera/plantilla` y queda marcada en la barra lateral; ya no dice «Próximamente» | Serie en juego: bloqueada con su motivo, como las demás |
| T2 | Lista a todos los de tu club: primero los titulares por posición y después los suplentes, con el icono de suplente | 5 jugadores (sin suplentes) y 12 (el máximo de hoy) |
| T3 | Enter o clic en una fila abre la ficha; al cerrarla, el foco vuelve a la fila | — |
| T4 | Al cambiar de club o cerrar un fichaje, la lista es la nueva sin recargar | Sin club: lo dice y no hay acciones |
| T5 | Un dato que falta no rompe la fila | Sin foto, sin edad, sin partidas |

### Alineación (con #1705 y #1706)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| L1 | Cada posición tiene un selector con tus jugadores, ordenados por su nivel en ella | Sin suplentes: solo los cinco |
| L2 | Elegir a quien ya juega en otra posición intercambia a los dos: siempre hay cinco distintos | Mid y top |
| L3 | Si nadie pierde por la posición, el cambio se guarda al momento, como en Staff | El núcleo lo rechaza: vuelve al anterior y dice el motivo |
| L4 | Si alguien queda con poco dominio, antes de guardar se ve quién, su dominio y lo que cuesta, con «Guardar» y «Cancelar» | Los dos del intercambio; salir de la pantalla cancela |
| L5 | La alineación guardada sigue tras reabrir y vale desde la siguiente serie | Titular traspasado: hueco cubierto y aviso en Inicio (C2 del plan 50) |
| L6 | No deja guardar más importados titulares que plazas, con el motivo (D6 del Mercado) | Residente: no cuenta |

### Contratos

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| N1 | Sueldo, fin, valor (rango) y buyout por jugador; primero el que antes acaba; lo estimado, marcado | Contrato sin buyout |
| N2 | El resumen dice total de sueldos, tope, margen y cuánto es del staff | Por encima del tope: lo dice con palabras |
| N3 | Los que acaban esta temporada llevan «Acaba este año» | Ninguno; todos |
| N4 | «Renovar» abre la ficha en «Contrato»; poner en venta y rescindir están allí, con su motivo si no se puede | Ventana cerrada: renovar sí, rescindir no |
| N5 | Rescindir pide confirmación con el coste y lo que libera | Dejaría la plantilla bajo el mínimo: desactivado |
| N6 | El rango, la barra y la cláusula empiezan en la misma posición en todas las filas | Cláusula inferior al valor, sin contrato y cantidades pequeñas junto a millones |

### Las dos vistas

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| A1 | Con 12 jugadores, a 1280×720 y con la barra lateral desplegada, no hay scroll de página ni horizontal | Con forma, moral y confianza ya puestas |
| A2 | Todo con teclado; el aviso de posición se anuncia; ES y EN | — |
| A3 | Capturas de Equipo, Contratos y el aviso; E2E: cambiar la alineación con aviso, reabrir y jugar la serie con ella | — |

## 2. Objetivo y alcance

«Plantilla» está en la barra lateral como «Próximamente». Este plan le da pantalla: **quién juega** y **qué contrato tiene cada uno**. Lo demás (forma, moral, confianza, química y academia) lo traen sus planes; aquí se fija su sitio para que quepa.

| Entra | Queda fuera |
| --- | --- |
| Ruta, vista **Equipo** (alineación y jugadores) y vista **Contratos** | Reglas de alineación, dominio y coste (plan 50) |
| Sitio de las columnas que llegan después | Forma, moral, confianza, líder y química: sus planes |
| Renovar, poner en venta y rescindir, desde la ficha | La negociación (ampliación del Mercado) |
| | Entrenamiento (plan 20), Staff (#1441) y Finanzas (#1622) |

## Cómo se le explica al jugador

En Plantilla ves a tus jugadores y decides quién juega. Eliges a uno para cada posición; si lo pones donde tiene poco dominio, te avisa de lo que pierde antes de guardar. La alineación vale desde la siguiente serie y hasta que la cambies. En «Contratos» ves cuánto cobra cada uno, cuándo acaba y cuánto te queda hasta el tope de sueldos, y desde ahí renuevas, vendes o rescindes.

| Dónde | Qué ve |
| --- | --- |
| Plantilla > Equipo | Las cinco posiciones y la tabla de jugadores; con sus planes, forma, moral, confianza y las tres parejas |
| Plantilla > Contratos | Sueldo, fin, valor y buyout de cada uno, y el total frente al tope |
| Plantilla > Academia | Solo si tu club tiene una (plan 53) |
| Guía | `docs/guia/plantilla.md` |

## 3. Diseño

### Equipo

```
PLANTILLA                                               [ Equipo | Contratos | Academia ]

┌ Alineación ───────────────┐  Jugador            Pos.  Edad  Nivel  Forma    Moral   Confía en ti
│ Top     [ Aro       82 v ]│  [foto] KR Aro      Top    22    82    estable  Buena   Bastante
│ Jungla  [ Teo       79 v ]│  [foto] KR Teo      Jng    20    79    en alza  Alta    Mucho
│ Mid     [ Nuri      84 v ]│  [foto] KR Nuri     Mid    24    84    ...
│ ADC     [ Kane      80 v ]│  [foto] KR Kane     ADC    23    80
│ Support [ Lys       77 v ]│  [foto] KR Lys      Sup    21    77
│                           │  [foto] KR Oren     Sup-S  19    70
│ Vale desde la próxima     │
│ serie                     │  Química   Top y jungla: buena   Mid y jungla: alta   ADC y support: media
└───────────────────────────┘
```

Aviso antes de guardar, dentro del mismo panel:

```
│ Nuri en ADC               │
│ Dominio 64 de 100         │
│ Rendirá algo peor en la   │
│ línea: pierde unos 3      │
│ puntos de victorias       │
│ [ Guardar ] [ Cancelar ]  │
```

- **Dos vistas** porque una sola tabla no cabe: forma, moral, confianza, sueldo, fin, valor y buyout pasan de los 1.037 px útiles.
- **Panel de alineación:** `Select` del ui-kit, como Staff (#1441). Hasta #1706 no sale: la tabla ocupa todo el ancho y los titulares van primero.
- **Presupuesto de ancho** de la tabla con el panel puesto, unos 720 px: Jugador 152, Posición 88, Edad 56, Nivel 56, Forma 88, Moral 120 y Confianza 120, 680 en total. Una columna más necesita quitar otra.
- **Tabla:** la de la página de equipo (`TeamRoster`), cuyas celdas pasan a un módulo común; con jscpd en `verify`, no se copia. Mientras no lleguen forma, moral y confianza, muestra partidas, KDA y DPM.
- **Quién es:** el id de `career.overview.team` y los jugadores de `content.database`.

### Contratos

Hecho en #1890, con el diseño A elegido por el usuario (26-12) y las capturas aprobadas (27-12):

- **Resumen:** lo que queda para sueldos, la barra de jugadores, staff y libre hasta el tope, y cuántos sois. Por encima del tope, lo dice en rojo y con palabras.
- **Tabla** (`DataTable`): sueldo con su barra, años de contrato como bloques, valor frente a la cláusula y «Renovar». Primero quien antes acaba; el año en curso, en amarillo (N3).
- **Marcas junto al nombre:** en venta y petición abierta, con su plazo en el tooltip.
- **«Renovar» y la fila** abren la ficha en «Contrato». Renovar, vender y rescindir solo están allí.
- **Vale y cláusula** (#2228). Bajo la cabecera centrada van el rango a la derecha de su espacio, la barra de ancho común y la cláusula a la izquierda del suyo. Sin cláusula queda el hueco. La barra va de cero al mayor importe de la columna. Si ese máximo alcanza 100.000 en la moneda elegida, toda la columna usa millones con hasta tres decimales para conservar los miles. Por debajo muestra unidades.
- **Rango de lo normal:** el mismo dibujo en la tabla, la ficha y la oferta (`market/usual-range.tsx`): franja sólida con su cifra al lado, línea de la cláusula y tooltip que dice qué es. Sustituye al recuadro blanco, que no se entendía.
- **Valor y precio no son la misma cifra:** la tabla enseña lo que vale; la ficha, lo que se puede pedir, que baja con los años de contrato.

### Estados

| Estado | Qué se ve |
| --- | --- |
| Cargando | Título y vistas en su sitio; «Cargando» en la tabla |
| Error | El mensaje del núcleo en su zona (#1747); la otra vista sigue |
| Sin club | «No tienes equipo» y enlace a las ofertas |
| Ventana cerrada | Alineación y renovar, activos; rescindir y Academia, desactivados con la fecha |
| Carrera sin contratos | No se da: #1613 los crea al abrir |
| App cerrada a mitad | Lo guardado sigue; un aviso sin responder se pierde |

### Datos

| Qué | Consulta o comando | Quién lo entrega |
| --- | --- | --- |
| Equipo, jugadores y temporada | `career.overview`, `content.database`, `team.profile` | Existen |
| Plantilla tras un traspaso | `content.database` al día | [Mercado, paso 1](17-mercado.md#4-troceado) |
| Alineación, candidatos, nivel y coste | `career.setLineup` y la consulta `career.lineup` | #1705 (la consulta se añade a ese issue), sobre #1702 |
| Contratos, valor y límites | `market.players`, `market.overview` | Mercado, paso 2 |
| Venta y rescisión | `market.setListed`, `contract.release` | Mercado, pasos 3 y 4 |

**Datos guardados:** ninguno propio. La alineación la guarda #1705.

### Qué cuelga de aquí

| Issue | Qué añade | Dónde |
| --- | --- | --- |
| #1706 | Selectores y aviso | Panel «Alineación» |
| #1453 | Forma, con icono y palabra ([plan 57](57-forma-de-los-jugadores.md), Fase 7) | Columna Forma; sustituye a las cifras de temporada |
| #1655 | Moral con motivos y las tres parejas | Columna Moral y línea bajo la tabla |
| #1780 | Confianza con motivos | Columna «Confía en ti» |
| #1712 y #1718 | Quién hace las llamadas | Marca junto al nombre |
| #1805 | Academia, «Subir» y «Bajar» | Vista «Academia» |

### Dónde se ve cada efecto

| Efecto | Valor | Línea |
| --- | --- | --- |
| Jugar fuera de su posición | Dominio y puntos de victorias en el aviso | Causa «fuera de su posición» en la partida (#1704) |
| Sueldos | Total y margen | Por persona en Contratos y en Finanzas |
| Forma, moral, confianza, química | Palabra e icono | Motivos en el tooltip, de cada plan |

**Paridad con la IA:** la IA alinea con las mismas reglas y sin aviso, porque solo mueve a alguien si le falta una posición (plan 50, P5). Renueva, vende y rescinde con las mismas funciones.

**Teclado, lector e idiomas:** igual que en el [Mercado](17-mercado.md#teclado-lector-e-idiomas). En los selectores, cada opción se lee entera: «Nuri, nivel 78 en ADC, dominio 64».

## 4. Troceado

Con `type:task` y milestone «Fase 6 — Jugadores, mercado y temporadas».

| # | Issue | Área | Tests que lo cierran | Depende de | ¿Ya? |
| --- | --- | --- | --- | --- | --- |
| 1 | [#1889](https://github.com/nbfrodri/riftlegends/issues/1889) `feat(desktop)`: Squad screen with starters and substitutes | `area:roster`, `area:ui` | T1–T5; A1 y A2 en Equipo | — | **Sí**: solo usa consultas que existen. El fichaje de T4 se prueba al llegar el paso 1 del Mercado |
| 2 | [#1890](https://github.com/nbfrodri/riftlegends/issues/1890) `feat(desktop)`: contracts view in Squad, with renew, sale and release | `area:market`, `area:ui` | N1–N5; A1 y A2 en Contratos | 1; Mercado, pasos 2, 3, 4 y 7 | **Hecho** |

**Issues que ya existen y se ajustan:**

| Issue | Cambio |
| --- | --- |
| #1705 | Suma la consulta `career.lineup` (candidatos con nivel, dominio y coste) y L6 |
| #1706 | Tras el paso 1; se cierra con L1–L6 y A3 además de U2. Sigue esperando a la 3.5 por #1705 |
| #1453, #1655, #1780 y #1805 | Tras el paso 1; usan el sitio fijado arriba |

## 5. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El paso 1 se parece a la página de tu equipo | Es la base de seis issues; celdas compartidas, sin copiar |
| Cada plan añade una columna | Presupuesto de ancho escrito y A1 con todas puestas |
| La alineación tarda por la 3.5 | Los pasos 1 y 2 no la necesitan |

## 6. Qué cambia en otros planes

- [Plan general](00-plan-general.md): la fila 15 pasa a «Plantilla» con su enlace, en la Fase 6.
- [Plan 14](14-carrera.md) y la guía `carrera.md`: Plantilla deja de ser «Próximamente».
- [Plan 50](50-roles-del-jugador.md): un cambio sin coste se guarda al momento; el aviso sale solo si alguien pierde.
