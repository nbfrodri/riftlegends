# Plan 16: curvas de edad por grupo de atributos

- **Estado:** aprobado por el usuario (11-12-2026; [decisiones](#10-decisiones-del-usuario-11-12-2026)). Hechos #1430, [#1431](#hecho-en-1431), [#1432 y #1433](#hecho-en-1432-y-1433), #1434 y #1435. Issue [#1057](https://github.com/nbfrodri/riftlegends/issues/1057) (petición del usuario del 04-12).
- **Fase:** 6. Es la primera parte del plan 16 (jugadores, evolución y regens); [regens y retiradas](16-regens-y-retiradas.md) tienen su propio fichero, y la forma, en el [plan 57](57-forma-de-los-jugadores.md).
- **Depende de:** [plan 34](34-atributos-nuevos.md) (25 atributos), [plan 11](11-datos-reales.md) (fecha de nacimiento y nivel), [plan 14](14-carrera.md) (pretemporada y «Continuar»), [plan 05](05-rng-determinismo.md) (semillas y punto fijo) y la segunda temporada de la carrera ([#1429](https://github.com/nbfrodri/riftlegends/issues/1429)).

## 1. Objetivo y alcance

Cada año, los atributos de un jugador cambian según su edad, y **no todos igual**: las manos llegan antes a su pico que la lectura de la partida, y la veteranía sigue subiendo cuando las mecánicas ya bajan. Cada jugador tiene además su propio pico (precoces y tardíos) y su ética de trabajo frena el declive.

| Entra | Queda fuera |
| --- | --- |
| Cuatro grupos de atributos con su curva por edad | Retiradas y regens (otra sección del plan 16) |
| Pico propio de cada jugador, determinista por semilla | Entrenamiento: aquí solo el punto de enganche (plan 20) |
| Efecto de Ética de trabajo en la curva | Potencial oculto (va con los regens; [pregunta P7](#9-preguntas-para-el-usuario)) |
| Recalcular el nivel tras cada cambio | Forma, moral y maestría |
| Hecho anual con el desglose, informe en la pretemporada y tooltip en la ficha | Leyendas: usarán estas curvas para pasar de su prime a su edad actual, en su propia sección |
| Bandas A1–A6 sobre la cohorte real envejecida | Bandas de salida de la Fase 6 (10 temporadas con retiradas y regens) |

## Cómo se le explica al jugador

Tus jugadores cambian cada pretemporada según su edad. Las mecánicas (mecánicas, escaramuzas, agresividad, farming) alcanzan su mejor momento hacia los 19–23 años y bajan poco a poco desde los 25; la lectura del mapa llega a los 24–28 y aguanta hasta tarde; la experiencia y la cabeza fría siguen subiendo hasta pasados los 30. Cada jugador madura a su ritmo: algunos son precoces y otros tardíos. Un jugador con mucha ética de trabajo mejora más rápido de joven y decae más despacio de veterano. Tú decides a quién fichar y a quién renovar sabiendo que un mid de 27 años perderá manos y ganará lectura.

| Dónde | Qué ve |
| --- | --- |
| Pretemporada (Inicio) | «Evolución de la plantilla»: cada jugador con los atributos que suben o bajan, con icono de flecha arriba o abajo y su número nuevo |
| Ficha de jugador | Junto a cada atributo que cambió en la última pretemporada, el mismo icono; el tooltip dice el motivo: «Bajó 1 por la edad (27 años); su ética de trabajo lo frenó» |
| Ficha de jugador, cabecera | La etapa por grupo en palabras: «Mecánicas: en su mejor momento», «Lectura: aún mejorando», «Veteranía: subiendo» |
| Ficha de jugador, cabecera | El pico propio como estimación: «Pico: 24–27 años (estimado)», más estrecho cuanto más sabes de él y la cifra con conocimiento alto (plan 19, S7) |
| Guía | Página nueva `docs/guia/evolucion.md` con las curvas, un ejemplo y el efecto de la ética de trabajo |

Sin signos ni «Δ»: el cambio se dice con icono y palabras.

## 2. Lista de tests

### Curvas (`packages/core/players`, funciones puras sin RNG)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | **Mecánicas no suben por la edad pasado el pico** (propiedad, fast-check): a igual resto, la parte de la edad de `mechanics`, `skirmishing`, `aggression` y `farming` nunca es positiva a los 28 o más | Pico propio +2 (el más tardío) y ética 100 |
| E2 | **La experiencia no baja por la edad entre 20 y 28** (propiedad): la parte de la edad del grupo Veteranía nunca es negativa en ese tramo | Pico propio −2 (el más precoz) y ética 0 |
| E3 | **Orden de los picos** (propiedad): para cualquier pico propio, la edad en que cada grupo deja de subir respeta Mecánicas ≤ Línea ≤ Lectura ≤ Veteranía | Rol support con su ajuste |
| E4 | **Ética de trabajo** (propiedad): a igual resto, más ética nunca da menos subida ni más bajada; ética no cambia con la edad | Ética 0 y 100; el factor se queda en 0,5–1,5 |
| E5 | **Rendimientos decrecientes:** la subida se reduce cerca de 100 y nunca lleva un atributo por encima de 100; la bajada nunca por debajo de 0 | Atributo 99 con la mayor subida; atributo 1 con la mayor bajada |
| E6 | **Fracciones sin pérdida:** un cambio de 0,5 al año suma 1 punto en dos años; el resto se guarda en centésimas enteras, sin flotantes | Restos negativos; 10 años seguidos dan lo mismo que la suma de las curvas |
| E7 | **Pico propio determinista:** misma semilla de carrera y jugador, mismo pico; reparto −2..+2 con pesos 1·2·4·2·1 en 10⁴ jugadores dentro de tolerancia | Dos carreras con semillas distintas: picos distintos para el mismo jugador ([P3](#9-preguntas-para-el-usuario)) |
| E7b | **Pico propio visible como estimación** (regla en [S7 del plan 19](19-scouting.md#2-lista-de-tests)): con conocimiento bajo, la ficha de un jugador ajeno muestra un rango de años que contiene el real, nunca «Desconocido»; con conocimiento alto, la cifra. Tus jugadores, siempre la cifra | **Conocimiento bajo: se ve una estimación, nunca «Desconocido»** |
| E8 | **Sin fecha de nacimiento:** se usa la mediana de su rol en el contenido (22 o 23) y el informe lo marca como estimado | Solo año de nacimiento: `ageOn` del contrato |
| E9 | **Enganche del entrenamiento:** una cuota entrenada de 0 no cambia nada; con cuota 5.000 la bajada se reduce a la mitad y la subida no cambia | Cuota fuera de 0–5.000: error |
| E10 | **Nivel:** el nivel cambia con la media ponderada de los cambios de atributos (pesos y estiramiento ×1,3 del pipeline, [plan 11](11-datos-reales.md#diseño)); sin cambios, el nivel es el mismo byte a byte | Los pesos viven en `contracts`, y el pipeline da el mismo contenido byte a byte tras moverlos |

### Carrera (`packages/core/career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| E11 | Al empezar cada pretemporada se emite un hecho `players.developed` con, por jugador que cambia, sus atributos nuevos y las causas (edad, ética, entrenamiento) | Jugador sin cambios visibles: no aparece, pero su resto sí avanza |
| E12 | **Una vez por año:** cerrar y reabrir antes o después del hecho da el mismo resultado que continuar sin cerrar | Reabrir justo tras el hecho; dos pretemporadas seguidas |
| E13 | La primera temporada no aplica evolución (los atributos del contenido ya son los de ese año) | Carrera creada a mitad de temporada |
| E14 | La partida lee los atributos nuevos desde el día siguiente al hecho | Serie jugada el mismo día de la pretemporada |
| E15 | **Rendimiento:** aplicar la evolución a todo el contenido (≈ 400 jugadores hoy, ≈ 1.500 con segundas divisiones) cuenta una pasada por jugador y atributo | Medido por conteo, no por reloj |

### Persistencia y UI

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| E16 | Una carrera guardada antes del plan se migra con restos 0 y sin hechos nuevos; migrar dos veces no hace nada | Fixture del esquema anterior |
| E17 | El informe de pretemporada lista solo los jugadores del usuario con cambios; flecha y número con nombre accesible y tooltip con las causas, ES y EN | Jugador sin fecha: «edad estimada» en el tooltip |
| E18 | La etapa por grupo de la ficha sale de la misma función que la curva | Jugador de 17 años; de 32 |

### Calibración (Monte Carlo, grupo lento)

Cohorte: los jugadores reales del contenido, envejecidos 10 pretemporadas **sin retiradas ni entrenamiento**, con 20 semillas de carrera. A1–A4 comparan a cada jugador consigo mismo antes y después de cada pretemporada y acumulan los cambios medios por edad cumplida para que la distinta composición de cada grupo de edad no distorsione la curva.

| # | Banda | Referencia |
| --- | --- | --- |
| A1 | La media del grupo Mecánicas alcanza su máximo entre 20 y 24 años | Pico 19–23 del issue; declive de la velocidad desde los 24 ([Thompson et al., 2014](#3-datos)) |
| A2 | La media de Lectura alcanza su máximo entre 24 y 29 | Issue |
| A3 | La media de Veteranía no baja antes de los 31 | Issue; `experience` del contenido real sube hasta los 24–25 y se mantiene (§3) |
| A4 | El nivel medio por edad tiene su máximo entre 23 y 26, y a los 28–30 está entre 1 y 5 puntos por debajo | Contenido real: máximo a los 24–25 (77,1) y 2,5 por debajo a los 28+ (§3) |
| A5 | Cambio anual medio del nivel: entre +1 y +4 a los 19; entre −0,5 y −3 a los 29 | Contenido real: +5,8 de los ≤19 a los 24–25, unos 5 años |
| A6 | Tras 10 años, ningún atributo pasa de 99 y el P99 de los atributos es ≤ 97 | Rendimientos decrecientes (E5) |

## 3. Datos

### Contenido real (Leaguepedia, CC BY-SA 3.0, `packages/core/content/real`, 07-12-2026)

385 titulares y suplentes de las seis ligas; 7 sin fecha de nacimiento. Edad a 15-01-2026.

| Rol | Jugadores | P10 | Mediana | P90 | Máxima | Media | 27 o más |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Top | 71 | 19 | 23 | 27 | 30 | 22,8 | 13 % |
| Jungla | 78 | 19 | 23 | 26 | 30 | 22,7 | 6 % |
| Mid | 76 | 19 | 22 | 26 | 29 | 22,6 | 8 % |
| ADC | 73 | 20 | 23 | 25 | 28 | 22,8 | 5 % |
| Support | 80 | 20 | 23 | 27 | 31 | 23,6 | 18 % |

**Medias por edad** (corte transversal):

| Edad | ≤19 | 20–21 | 22–23 | 24–25 | 26–27 | 28+ |
| --- | --- | --- | --- | --- | --- | --- |
| Jugadores | 40 | 77 | 108 | 90 | 48 | 15 |
| Nivel | 71,3 | 73,4 | 75,0 | **77,1** | 76,6 | 74,6 |
| Mecánicas | 71,1 | 71,9 | 71,2 | 71,8 | 71,2 | 67,7 |
| Agresividad | 71,4 | 72,5 | 71,5 | 71,9 | 70,2 | 67,7 |
| Matchups | 71,0 | 72,5 | 73,3 | 74,3 | 73,6 | 71,9 |
| Experiencia | 71,9 | 75,0 | 78,5 | **81,3** | 80,7 | 78,7 |
| Temple | 71,0 | 72,2 | 73,1 | 73,9 | 73,3 | 71,6 |

Cómo leerlo:

- **El nivel sube unos 6 puntos de los 19 a los 25 y baja después.** A4 y A5 salen de aquí.
- **Mecánicas y agresividad bajan a partir de los 26–27** (unos 4 puntos a los 28+), y la experiencia se queda alta. Es la forma del issue.
- **Sesgo de supervivencia:** a los 28 solo siguen los buenos, así que el declive real es mayor que el que se ve. Además, los atributos del pipeline son percentiles **dentro de rol y liga**, así que aplanan las diferencias por edad. Por eso las curvas no se ajustan a esta tabla: solo la usan como límite de las bandas.
- **Support dura más:** media de 23,6 frente a 22,6–22,8 y un 18 % con 27 años o más (5–13 % en el resto). Top le sigue. Base del ajuste por rol ([P5](#9-preguntas-para-el-usuario)).

Cálculo: `players.json` del contenido real, edad con la regla de `ageOn` a 15-01-2026 y medias simples por tramo.

### Fuentes públicas

| Fuente | Qué aporta |
| --- | --- |
| Thompson, Blair y Henrey, [«Over the Hill at 24»](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3981764/), *PLOS ONE*, 2014. 3.305 jugadores de StarCraft 2 de 16 a 44 años | La velocidad de respuesta empieza a bajar hacia los 24, también en los mejores; los mayores lo compensan con mejor uso de atajos y estrategia. Base de separar Mecánicas de Lectura y Veteranía |
| [lolvvv, LCS 2017–2022](https://www.lolvvv.com/blog/too-old-for-professional-league-of-legends-esports) | Edad media de los titulares de 21,3 (2017) a 22,4–22,9 (2019–2022); los más veteranos, 29. Coincide con nuestra mediana de 23 |
| [Inven Global, edad y rendimiento](https://www.invenglobal.com/articles/17689/whats-the-relation-between-age-and-performance-in-esports) | Retiradas típicas a los 25–26 (Khan, Smeb, Kuro, GorillA); entrenadores que atribuyen la retirada más a la motivación que a la edad. Apoya el peso de la ética de trabajo |

No hay un estudio público de la duración de la carrera por rol en LoL; lo más fiable es nuestro corte de Leaguepedia. La duración real por rol se medirá con el historial de equipos de Leaguepedia en la sección de retiradas.

## 4. Grupos y curvas

### Grupos

| Grupo | Atributos | Pico | Después |
| --- | --- | --- | --- |
| Mecánicas | Mecánicas, Escaramuzas, Agresividad, Farming | 19–23 | Bajan poco a poco desde ~25 |
| Línea | Líneas, Presión de línea, Posicionamiento, *Gestión de oleadas, Peleas* | 21–25 | Bajan despacio |
| Lectura | Macro, Visión, Anticipación, Control de objetivos, Matchups, *Roaming, Versatilidad* | 24–28 | Se mantienen hasta tarde |
| Veteranía | Experiencia, Temple, Resistencia mental, Constancia, Liderazgo en partida, Comunicación, *Concentración, Trabajo en equipo* | 26–30+ | Suben o se mantienen |
| — | Ética de trabajo | Personalidad: no cambia con la edad | Modula los demás |

En cursiva, los seis atributos que el issue no asignaba: asignación aprobada en [P1](#9-preguntas-para-el-usuario).

### Cambio anual por edad (puntos por año, antes de ética y techo)

`edad efectiva = edad − pico propio − ajuste del rol`

| Edad efectiva | Mecánicas | Línea | Lectura | Veteranía |
| --- | --- | --- | --- | --- |
| ≤ 18 | +2,0 | +2,0 | +2,5 | +2,5 |
| 19–20 | +1,0 | +1,5 | +2,0 | +2,5 |
| 21 | 0 | 0 | +2,0 | +2,0 |
| 22–23 | 0 | 0 | +1,0 | +2,0 |
| 24 | −0,5 | 0 | 0 | +1,5 |
| 25 | −1,0 | 0 | 0 | +1,5 |
| 26 | −1,0 | −1,0 | 0 | +0,5 |
| 27 | −1,5 | −1,0 | 0 | +0,5 |
| 28 | −1,5 | −1,0 | 0 | +0,5 |
| 29 | −2,0 | −1,0 | −0,5 | +0,5 |
| 30 | −2,0 | −1,5 | −0,5 | +0,5 |
| 31 | −2,0 | −1,5 | −0,5 | 0 |
| ≥ 32 | −2,0 | −1,5 | −1,0 | 0 |

Ejemplo: un mid de 27 sin pico propio y con ética media pierde 1,5 en cada mecánica y 1 en cada atributo de línea, mantiene la lectura y gana 0,5 en veteranía. Si parte sin centésimas acumuladas y sus atributos están en 70, baja 1 punto de nivel. Un ADC de 19 sube unos 2 puntos de nivel al año.

Son valores de partida: A1–A6 los ajustan en el issue de calibración.

### Pico propio y rol

- **Pico propio:** −2, −1, 0, +1 o +2 años con pesos 1·2·4·2·1 (40 % sin desplazar). Sale de `deriveSeed(semilla de la carrera, SCOPES.agePeak, id del jugador)`, con un ámbito nuevo en el registro: no hay estado que guardar ni flujo que mover. Desplaza los cuatro grupos a la vez.
- **Ajuste del rol:** support +1 año en todos los grupos (§3); el resto, 0 ([P5](#9-preguntas-para-el-usuario)).

### Ética de trabajo, techo y entrenamiento

Todo en punto fijo (escala 10.000) y centésimas de punto enteras, redondeo mitad hacia par ([plan 05](05-rng-determinismo.md)).

| Pieza | Regla |
| --- | --- |
| Ética | `f = (ética − 70) × 10.000 / 120`. Subida × (10.000 + f), bajada × (10.000 − f), cada factor limitado a 5.000–15.000. Con ética 100: sube ×1,25 y baja ×0,75; con 10: sube ×0,5 y baja ×1,5 |
| Techo | La subida se multiplica por `min(1, (100 − valor) / 30)`: a 85 cuenta la mitad; a 100, nada |
| Entrenamiento (plan 20) | La bajada se multiplica por `1 − cuota entrenada`, con la cuota en 0–0,5. Aquí solo se define la entrada; quién la decide y su coste son del plan 20 |
| Restos | Cada jugador guarda un resto por atributo en centésimas (−99..99). El atributo visible sube o baja 1 al cruzar ±100. La partida solo lee el entero |

### Nivel

El nivel no se recalcula de cero (el del pipeline lleva un término de carrera que el núcleo no tiene): **nivel = nivel del contenido + media ponderada de los cambios visibles desde entonces × 1,3**. Parte siempre del contenido, así que el redondeo no se acumula de un año a otro. Cada rol tiene siete atributos clave, salvo bot, que tiene seis. Cada atributo clave pesa 3 y los demás pesan 1. Los pesos y el factor ×1,3 están en `packages/contracts` para que núcleo y pipeline usen los mismos.

## 5. Carrera, hechos y persistencia

- **Cuándo:** una vez al año, al empezar la pretemporada de la segunda temporada y siguientes ([P2](#9-preguntas-para-el-usuario)), con la edad del 15 de enero de la temporada que se abre. La pretemporada empieza en noviembre en un día que cambia cada año: con la edad de ese día, un cumpleaños de noviembre podría contar dos veces o ninguna. Es también la edad del valor de mercado y de las bandas A1–A6.
- **Hecho `players.developed`:** compacto, una entrada por jugador con cambios visibles (id, edad, nivel, atributos nuevos y causas en centésimas). El estado guarda atributos, restos y el nivel de cada temporada de todos los jugadores del contenido de la carrera.
- **Sin azar** en la evolución anual ([P6](#9-preguntas-para-el-usuario)): solo el pico propio sale de la semilla. Lo mismo con cualquier orden de aplicación.
- **Versión:** `SIM_VERSION` no sube ([cuándo sube](05-rng-determinismo.md#cuándo-sube-sim_version); corregido el 26-12): cambian los atributos, no cómo se juega. Antes hace falta #1595, para que una serie de otro año se vuelva a ver con los atributos de entonces. El golden de la temporada (3 primeros días) no cambia; un golden nuevo cubre la primera pretemporada.
- **Migración:** las carreras guardadas reciben restos 0 (E16): esquema v29.

## 6. UI

- **Inicio, en la pretemporada:** el aviso «Evolución de la plantilla» abre el informe con tus jugadores que cambiaron. Ocupa, como mucho, el cuarto de los avisos del [plan 14](14-carrera.md#inicio). Una fila por jugador, primero quien más mejora: foto, nivel con los puntos que gana o pierde y la media de cada grupo de edad con los suyos; el grupo que no cambia sale apagado. El tooltip de un grupo da cada atributo que cambió, antes y ahora, y las causas (la media de sus atributos, con un decimal). Todo un grupo se mueve siempre en el mismo sentido, así que lleva una sola flecha. El aviso cuenta quién mejora y quién baja por su nivel o, si no cambia, por la suma de sus atributos. El nombre abre la ficha en Atributos. [Guía](../guia/evolucion.md)
- **Ficha:** en la rueda, una flecha junto al nombre de cada atributo que cambió en la última pretemporada. Las causas van en la columna de al lado, no en un tooltip: la rueda no lleva ventanas encima (#2002). En la cabecera, una curva por grupo con el punto de su etapa («aún mejora», «en su mejor momento», «va a menos»), en palabras en el tooltip.
- **Pico propio como estimación** ([P4](#9-preguntas-para-el-usuario), cambiado en #1787): la etapa usa la curva sin el pico propio; la ficha muestra el rango de años y el informe anual deja ver si un jugador es precoz o tardío.

## 7. Troceado

| # | Issue | Cierra |
| --- | --- | --- |
| 1 | #1430 `feat(contracts)`: grupos de edad, curvas y pesos del nivel en contratos; el pipeline los usa sin cambiar ningún byte | E10 |
| 2 | #1431 `feat(core)`: evolución anual pura (curva, pico propio, ética, techo, restos, enganche del entrenamiento, nivel) | E1–E9 |
| 3 | #1432 `feat(career)`: aplicar en la pretemporada, hecho, estado y reabrir; depende de la segunda temporada (#1429) y de #1595 | E11–E15 |
| 4 | #1433 `feat(persistence)`: migración de carreras | E16 |
| 5 | #1434 `feat(desktop)`: informe de pretemporada, iconos, tooltip y etapa en la ficha; guía `evolucion.md` | E17, E18 |
| 6 | #1435 `test(calibration)`: bandas A1–A6 en el grupo lento y ajuste de la tabla | A1–A6 |

### Hecho en #1431

Funciones puras en `packages/core/players`, todavía sin enganchar a la carrera (#1432):

| Función | Qué hace |
| --- | --- |
| `agePeak` | Pico propio desde la semilla de la carrera y el id del jugador |
| `roleMedianAges`, `developmentAge` | Edad del día de la pretemporada, o la mediana de su rol marcada como estimada |
| `developPlayer` | Un año de un jugador: atributos, restos, nivel y causas |
| `levelAfter` | Nivel tras los cambios visibles |

Detalles que el plan no fijaba:

- **Causas en centésimas:** edad, ética, techo y entrenamiento; suman el cambio del año. El techo solo resta en las subidas y el entrenamiento solo en las bajadas.
- **Mediana con un número par de jugadores:** la media de los dos centrales, redondeada mitad hacia par. Un rol sin ninguna fecha (contenido ficticio) usa 23.
- **Nivel:** `developPlayer` redondea el cambio de un año; la carrera lo calcula desde el contenido ([#1432](#hecho-en-1432-y-1433)).
- **En los límites:** un atributo en 100 no guarda resto positivo, y uno en 0 no lo guarda negativo.

### Hecho en #1432 y #1433

`career/player-years.ts` (`developSquads`) envejece a todos los jugadores del contenido, también suplentes y agentes libres. Orden de `career.nextSeason`:

1. Temporada nueva (`season.created`) y su primer día (`career.dayReached`).
2. **Evolución** (`players.developed`).
3. Afición y presupuestos, objetivos y directivas de la IA. La afición y la reputación leen lo que pasó en la temporada cerrada, con el nivel de entonces.
4. Ofertas al usuario, contratos que acaban, relevos y retiradas de managers, y peticiones. Los valores y sueldos ya son los del año nuevo.
5. Noticias: estrellas y leyendas nuevas. El mercado abre después, día a día.

- **Quién lee qué:** mercado, valores, sueldos, IA, Base de datos y partida leen el contenido de la temporada (`season.content`), ya evolucionado. Leen el original (`career.content`) las repeticiones de series cerradas y el nivel con el que empezó cada jugador.
- **Popularidad:** cada temporada cerrada cuenta con el nivel que tuvo el jugador en ella, y su mejor nivel es el mayor de todos: quien pasa de 80 a 90 y a 85 conserva el 90. Los años anteriores a la carrera usan el nivel inicial.
- **Series de otro año:** cada registro guarda lo que sus jugadores tenían distinto del contenido. Un test con contenido real repite series de la primera y la segunda temporada tras dos pretemporadas.
- **Mercado:** los fichajes de la IA cambian con los niveles. Salió un caso sin contar: un agente libre que firmaba días después de la oferta dejaba el fichaje sin su `market.offerMade`. Ahora la oferta que espera respuesta se cuenta el día que se hace.
- **Migración v29:** añade la semilla de la carrera, leída de `career.created`, y la evolución vacía. Una carrera guardada en su tercera temporada empieza a envejecer en la siguiente pretemporada; sus temporadas anteriores cuentan con el nivel inicial.

Medido el 28-12 con contenido real (385 jugadores), cinco pretemporadas y las semillas 7, 11 y 23, sin jugar los games:

| Qué | Medida |
| --- | --- |
| `players.developed` | 136 a 176 KB por temporada |
| Evolución en el estado | 63 a 73 KB, al principio del JSON: guardar un comando cuesta lo mismo con ella que sin ella (mediana de 1,4 ms al serializar) |
| CPU de `career.nextSeason` | De 130–165 a 172–235 ms |

Nivel medio de los titulares, de 2026 a 2031 (las tres semillas):

| LCK | LPL | LEC | LCP | LCS | CBLOL | Todos los jugadores |
| --- | --- | --- | --- | --- | --- | --- |
| 82,5 → 82,2–82,5 | 79,9 → 80,5–81,5 | 76,0 → 76,7–77,3 | 73,5 → 75,6–76,8 | 72,9 → 73,0–74,7 | 67,7 → 69,7–70,8 | 74,9 → 75,0 |

Ni se hunde ni se infla. Sin retiradas ni regens, la media general ya baja desde 2029 (semilla 7: de 75,6 a 75,0). Las bandas, en #2021.

## 8. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Sin retiradas, la cohorte envejece y el nivel medio de las ligas baja año a año | Las bandas A1–A6 no miden el nivel de las ligas; eso es la salida de la Fase 6, con retiradas y regens |
| Las curvas inflan la veteranía hasta 100 en jugadores longevos | Techo decreciente (E5) y A6 |
| Atributos del contenido relativos a rol y liga: un 71 en LCK no es un 71 en CBLOL | No afecta a la forma de la curva, que es relativa al valor actual; el techo se revisa en A6 |

## 9. Preguntas para el usuario

| # | Pregunta | Opciones | Recomendación |
| --- | --- | --- | --- |
| P1 | ¿En qué grupo van los seis atributos que el issue no asignaba? | **A.** Gestión de oleadas y Peleas a Línea; Roaming y Versatilidad a Lectura; Concentración y Trabajo en equipo a Veteranía. **B.** Cada uno al grupo de su área de la ficha (Línea, Mapa→Lectura, Pelea→Mecánicas, Mental y Equipo→Veteranía). **C.** Sin curva: no cambian con la edad | **A**: Peleas depende del posicionamiento más que de las manos, y Versatilidad (pool) crece con los años |
| P2 | ¿Cuándo se aplica la evolución? | **A.** Una vez al año, en la pretemporada. **B.** Cada mes del juego, en pasos pequeños. **C.** Al cerrar cada split | **A**: un solo momento que el jugador espera y entiende, y un hecho al año |
| P3 | ¿El pico propio es de la carrera o del jugador? | **A.** De la carrera: sale de su semilla, así que cada carrera es distinta. **B.** Del jugador: el mismo en todas las carreras. **C.** Sin pico propio | **A**: encaja con el meta propio de cada carrera y evita que un jugador real sea siempre «el que decae antes» |
| P4 | ¿Se ve el pico propio? | **A.** Como estimación: un rango de años que se estrecha con el conocimiento (plan 19, S7) y el informe anual; el staff lo afina (plan 29). **B.** Siempre visible en la ficha. **C.** Oculto sin forma de verlo | **A**: da valor al staff y al seguimiento sin esconderlo para siempre |
| P5 | ¿Ajuste de la curva por rol? | **A.** Support +1 año en todos los grupos. **B.** Sin ajuste. **C.** Uno por rol (top +0,5, support +1, el resto 0) | **A**: es la única diferencia clara en los datos (§3); top está en el borde |
| P6 | ¿Azar en la evolución anual? | **A.** Ninguno: la variedad sale del pico propio y la ética. **B.** Ruido pequeño (±0,5 por grupo y año) con su flujo | **A**: más fácil de explicar en el tooltip y de probar; el azar ya llega con forma y regens |
| P7 | ¿Potencial oculto ya en este plan? | **A.** No: solo techo decreciente; el potencial llega con los regens. **B.** Sí: techo propio por jugador, que limita la subida | **A**: los jugadores reales ya están cerca de su nivel; el potencial importa sobre todo en los regens |
| P8 | ¿Retiradas en este plan? | **A.** No: van con los regens, que las reponen. **B.** Sí, una probabilidad por edad y rol | **A**: sin regens, las retiradas vacían las plantillas |

## 10. Decisiones del usuario (11-12-2026)

Todas las recomendaciones de §9, aprobadas por el usuario. P7 y P8 se le enseñaron dentro del plan, sin objeciones.

| # | Decisión |
| --- | --- |
| D1 | Los grupos de §4: Gestión de oleadas y Peleas en Línea; Roaming y Versatilidad en Lectura; Concentración y Trabajo en equipo en Veteranía |
| D2 | La evolución se aplica una vez al año, en la pretemporada, sin azar |
| D3 | El pico propio es de la carrera: sale de su semilla, así que cambia entre carreras |
| D4 | El pico propio se ve como estimación («24–27 años»), nunca como «Desconocido»; la cifra, con conocimiento alto. Cambia el «oculto» del 11-12 (#1787) |
| D5 | Support, +1 año en todos los grupos; el resto de roles, sin ajuste |
| D6 | Sin potencial oculto ni retiradas en este plan: llegan con los regens |
