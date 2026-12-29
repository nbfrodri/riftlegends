# Plan 16 (ampliación): regens y retiradas de jugadores y staff

- **Estado:** aprobado por el usuario (16-12-2026), con las [decisiones de §9](#9-decisiones-del-usuario-16-12-2026); troceado en [§10](#10-troceado). Hechos #1686–#1691. Siguen #1692–#1696. Petición del usuario del 16-12: jugadores y staff se retiran, y un jugador sin equipo puede seguir unos años como agente libre, jugando SoloQ y haciendo streaming, antes de retirarse. El palmarés frena la retirada y la popularidad se ve en la ficha (D11 y D12).
- **Fase:** 6. Segunda parte del plan 16 (jugadores, evolución y regens); la primera son las [curvas de edad](16-curvas-de-edad.md).
- **Depende de:** curvas de edad y pico propio ([plan 16](16-curvas-de-edad.md)), segunda temporada ([plan 14 §7](14-carrera.md#7-segunda-temporada-1429)), contratos, agentes libres y personalidad ([plan 17](17-decisiones-de-jugadores.md)), SoloQ y ojeadores ([plan 19](19-scouting.md)), staff ([plan 29](29-staff.md)), finanzas ([plan 30](30-finanzas.md); el valor de mercado de su ampliación §8, #1670, en revisión), naturalezas ([plan 40](40-naturalezas-de-jugador.md)), estadísticas pro ([plan 42](42-estadisticas-pro.md)), meta y estilos regionales ([plan 18](18-meta-y-parches.md)), persistencia ([plan 13](13-persistencia.md)) y semillas ([plan 05](05-rng-determinismo.md)).
- **Ya decidido y no se reabre:** jugadores reales al inicio y regens después (19-11); regens del SoloQ con potencial oculto, y solo los ojeadores los descubren ([IDEA §8](../../IDEA.md#8-novedades-respecto-a-draftsim), 23-11; [plan 19](19-scouting.md#7-decisiones-del-usuario-16-12-2026)); sin potencial oculto ni retiradas hasta los regens ([plan 16](16-curvas-de-edad.md#10-decisiones-del-usuario-11-12-2026), D6); el pico propio sale de la semilla y está oculto (D3, D4); el staff no decae por físico y su retirada llega con la contratación ([plan 29 §5](29-staff.md#5-edad)); al acabar el contrato, agente libre ([plan 17](17-decisiones-de-jugadores.md), R5); regens y ficticios con silueta en vez de foto ([plan 11](11-datos-reales.md), «Ficha de jugador»); naturaleza de los regens por sorteo según su rol ([plan 40](40-naturalezas-de-jugador.md)); los regens no tienen estadísticas pro hasta que juegan ([plan 42](42-estadisticas-pro.md), «Sin datos»).

## 1. Objetivo y alcance

Cada año salen jugadores de las ligas y entran otros. Un jugador **se retira** según su edad, su nivel, los años sin equipo, su personalidad y su palmarés. Antes puede pasar años como **agente libre activo**: juega SoloQ, hace streaming y se le puede fichar. Cada región recibe una **hornada de regens** que nace en su SoloQ, con potencial oculto, para que las ligas no se vacíen ni se inflen. El staff también se retira, y cada año aparece staff nuevo: exjugadores y gente nueva.

| Entra | Queda fuera |
| --- | --- |
| Retirada de jugadores y de staff, con su desglose | Leyendas al empezar la carrera (otra sección del plan 16); aquí solo que usan el estado de agente libre y se retiran igual |
| Estado «agente libre activo en SoloQ» y cómo cambia su nivel | Ladder del SoloQ y ojeadores ([plan 19](19-scouting.md)): aquí, quién está en él |
| Regens: cuántos, de qué rol, con qué nivel y potencial, identidad y pool | Segundas divisiones y academias (snapshot de la Fase 6, [plan 24](00-plan-general.md#índice-de-planes-específicos-docsplansnn-md)): cuando existan, los regens fichados pueden ir ahí |
| Crecimiento de los regens hacia su potencial | Contratar y despedir staff (ampliación del plan 29): aquí, quién entra en el mercado de staff |
| Palmarés y **popularidad** de cada jugador, desde los datos reales y la carrera | Usar la popularidad en el valor de mercado ([plan 30 §8](30-finanzas.md)) y en la afición del club: solo el enganche (§7) |
| Exjugadores que pasan al staff, con atributos de su carrera | Hall of Fame y récords ([plan 27](00-plan-general.md#fase-8--narrativa-e-historial)): aquí, solo los hechos que leerá |
| Staff nuevo cada año | Noticias de retiradas (plan 22): aquí, solo los hechos |
| Bandas de 10 temporadas: edad, nivel, entradas y salidas | Vueltas de retirados: no hay, salvo las leyendas |

## Cómo se le explica al jugador

Cada fin de temporada algunos jugadores se retiran. Pesa sobre todo la edad, pero también el nivel, los años sin equipo, la personalidad y la ética de trabajo. El palmarés pesa según la personalidad: a un competidor sus títulos le hacen seguir, y un jugador equilibrado puede retirarse en lo más alto tras ganar Worlds; quien tiene contrato lo cumple ([D1](#9-decisiones-del-usuario-16-12-2026)). Cada jugador tiene una **popularidad**, que sale de sus títulos, premios, años de titular y mejor nivel. Un jugador sin equipo no se retira enseguida: sigue en el SoloQ de su región, y si es popular hace streaming y tarda más en retirarse; así que puedes ficharlo, aunque pierde algo de juego en equipo y pide menos cada año que pasa. Cada año nace en el SoloQ de cada región una hornada de jóvenes (regens) con un potencial oculto: solo tus ojeadores los descubren, y con buen staff de desarrollo y minutos crecen antes. Algunos retirados pasan al staff como analistas o coaches de su posición, con atributos que salen de su carrera, y cada año llega también staff nuevo.

| Dónde | Qué ve |
| --- | --- |
| Inicio, en la pretemporada | Tarjeta «Retiradas y nuevos talentos»: quién se retiró (los tuyos primero), con edad y motivo, y cuántos regens nacieron en tu región |
| Ficha de un jugador tuyo en su último año de contrato | «Se plantea retirarse», con el motivo en el tooltip («31 años y nivel por debajo de su liga») ([D10](#9-decisiones-del-usuario-16-12-2026)) |
| Ficha de cualquier jugador | «Popularidad» en palabras (de «Desconocido» a «Leyenda»), con el desglose en el tooltip: títulos, premios, años de titular y mejor nivel |
| Ficha de un agente libre | «Agente libre desde 2028», «Juega SoloQ» o «Hace streaming», su rango del SoloQ y «Pierde juego en equipo» en el tooltip |
| Ficha de un regen | Silueta, nick, bandera, edad, rango del SoloQ, campeones más jugados y «Potencial: 78–88» según tu ojeo |
| Ficha de un retirado | «Retirado en 2029» y su carrera: temporadas, clubes, títulos y partidas; si pasó al staff, enlace a su ficha de staff |
| Base de datos y Mercado | Filtro «Estado»: con club, agente libre, regen o retirado |
| Guía | Página nueva `docs/guia/retiradas-y-regens.md`, al implementar |

Sin probabilidades en cifras ni signos: el motivo se dice con palabras.

## 2. Lista de tests

### Retirada de jugadores (`packages/core/players/retirement.ts`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | **Más edad nunca baja la probabilidad de retirarse** (fast-check, a igual resto) | Edad efectiva 21 y 32; pico propio −2 y +2 |
| R2 | **Más años sin equipo nunca la bajan**; más nivel frente a su liga y más ética de trabajo nunca la suben (fast-check) | Ética 0 y 100; nivel 0 y 100 |
| R3 | La personalidad solo cambia su multiplicador (tabla de §4): dos jugadores iguales con distinta personalidad difieren solo en esa parte | Equilibrado: ×1 |
| R4 | **Quién se mira:** solo quien acaba contrato esa temporada o está sin equipo ([D1](#9-decisiones-del-usuario-16-12-2026)); con contrato en vigor, nunca | Contrato que acaba el día del cierre |
| R5 | **Determinista:** la tirada sale del ámbito `retirement` con (semilla de la carrera, temporada, jugador); mismo estado, misma lista; ningún otro flujo se mueve | Linux y Windows; reabrir antes y después del cierre |
| R6 | La probabilidad queda entre 0 y el tope de §4, en punto fijo; el desglose (edad, nivel, años sin equipo, personalidad, ética, palmarés, streaming) multiplica exactamente la probabilidad | Todo en el máximo: el tope, nunca 100 % |
| R7 | El primer año sin equipo no se retira nadie menor de 27 ([D2](#9-decisiones-del-usuario-16-12-2026)) | 26 años con ética 0 |
| R8 | El aviso «Se plantea retirarse» sale de la misma función, con los valores que tendrá al cierre; no hace ninguna tirada | Renovar al jugador: el aviso desaparece |
| R9 | **Competidor y Ambicioso:** más palmarés nunca sube la probabilidad (fast-check, a igual resto); el factor nunca baja del suelo de §4 | Sin títulos: ×1; tres Worlds: el suelo |
| R10 | **Leal:** más palmarés con su club (el actual o el último) nunca la sube; los títulos con otros clubes no la cambian (fast-check) | Leal que ganó Worlds en otro club |
| R11 | **Equilibrado y Casero:** fuera del año siguiente a un título grande, más palmarés nunca la sube; el cierre siguiente a ganar Worlds, MSI o First Stand, su factor sube según §4 («en lo más alto») y solo ese año | Título grande y fin de contrato el mismo año; un año después |
| R12 | **Mercenario:** el palmarés no cambia la probabilidad; más popularidad nunca la sube (fast-check) | Mercenario con tres Worlds y poca popularidad |
| R13 | El palmarés cuenta siempre que se mira al jugador, con o sin streaming; su línea del desglose dice el motivo en palabras según la personalidad (D11) | ES y EN |

### Agente libre activo (`packages/core/players`, `market`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| L1 | Un jugador sin contrato y sin retirar está en el SoloQ de su región (la de su última liga) y se le puede ofrecer contrato como a cualquier agente libre (plan 17, P7) | Regen sin descubrir: está en el ladder, pero el usuario no lo ve (plan 19, G4) |
| L2 | Cada pretemporada sin equipo suma 1 a «años sin equipo»; firmar lo pone a 0 | Firma y lo sueltan en la misma ventana |
| L3 | **Sin equipo, la curva del plan 16 solo baja:** ningún atributo sube en un año sin competir (corrección técnica del 26-12, por realismo); el año siguiente al último jugado aún cuenta como jugado. Los años de entrenador no cuentan como competir (#1804); un suplente con contrato no está «sin equipo». Además: el grupo Mecánicas baja como con entrenamiento 0,25 (el SoloQ mantiene las manos), y Comunicación, Trabajo en equipo, Liderazgo en partida y Control de objetivos bajan 1 punto por año, con la ética del plan 16 | Atributo a 0; regen que nunca ha tenido equipo: exento, sigue subiendo con su curva y no le baja nada por juego en equipo (#1692, #1693) |
| L4 | Cada año sin equipo baja un paso su listón del plan 17 (pide menos); nunca por debajo del sueldo mínimo de su liga | Cinco años sin equipo |
| L5 | «Hace streaming» si su popularidad (§5) llega al umbral; si no, «Juega SoloQ». Es solo un estado que retrasa la retirada: no da ingresos ni cambia lo que pide (D3) | Popularidad justo en el umbral |

### Palmarés y popularidad (`packages/core/players/popularity.ts`, puro; `tools/data-pipeline`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| F1 | **Monótona:** un título más, un premio más, un año más de titular o más nivel máximo nunca bajan el palmarés ni la popularidad (fast-check) | Todo a cero: «Desconocido». Quien pase por 80, 90 y 85 cuenta 90: la carrera guarda su nivel de cada temporada ([#1432](https://github.com/nbfrodri/riftlegends/issues/1432)) |
| F2 | **Orden de los títulos:** a igual resto, un Worlds pesa más que un MSI o un First Stand, y estos más que una liga; una final perdida pesa la mitad que el título | Subcampeón de Worlds frente a campeón de liga |
| F3 | Pros reales: títulos por torneo y con qué club, finales, premios y años de titular salen de Leaguepedia con la consulta de `history.json`, solo esos campos y con su atribución; dos ejecuciones sin red dan los mismos bytes | Premio que no consta: 0 y marcado como estimado |
| F4 | En la carrera se acumulan desde las proyecciones (palmarés, plan 13) y los premios cuando existan (plan 22); el nivel máximo es el mayor tras cada pretemporada | Regen sin títulos; retirado: su popularidad queda fija |
| F5 | El nivel de popularidad en palabras sale de la misma función que el umbral del streaming | ES y EN |

### Regens: cuántos y cómo nacen (`packages/core/players/regens.ts`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| G1 | **Hornada por región** = máx(mínimo, objetivo − activos), con objetivo y mínimo de §5 ([D4](#9-decisiones-del-usuario-16-12-2026)) | Región por encima del objetivo: solo el mínimo |
| G2 | El rol de cada regen va al rol con más hueco en su región frente a objetivo/5; empate por semilla | Todos los roles iguales |
| G3 | **Determinista:** cada regen sale del ámbito `regen` con (semilla de la carrera, temporada, región, índice); misma entrada, mismo regen byte a byte | Hornada de 0 |
| G4 | Nace con 16–18 años y no puede jugar en una liga hasta la edad mínima de esa liga (dato, 17 por defecto) | Fichado a los 16: suplente hasta cumplirla; la alineación lo rechaza |
| G5 | **Nivel al nacer y potencial** salen de las distribuciones de §5, relativas a la mediana de titulares de la liga de su región; potencial ≥ nivel + 5 y ≤ 95 | Región ficticia con una liga de cuatro equipos |
| G6 | Atributos coherentes con su rol: los clave de su rol, de media, por encima de los demás (propiedad sobre 10⁴ regens) | Support con nivel mínimo |
| G7 | Naturaleza por el sorteo del plan 40; personalidad por el reparto real del plan 17; pico propio con `agePeak` como cualquier jugador | Personalidad sin señal: reparto por semilla |
| G8 | Pool: mains y secundarios de su rol desde el estilo de su región ([plan 18](18-meta-y-parches.md)), con maestría más baja que la de los pros de su liga | Rol con pocos campeones en el estilo |

### Regens: identidad (`packages/core/players/identity.ts`, contenido)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| N1 | **Nick** de un generador con fragmentos inventados (datos del contenido), 3–12 caracteres ASCII; único en la carrera | 10.000 regens de una carrera: ninguno repetido |
| N2 | **Nunca un nick real:** ninguno coincide, sin distinguir mayúsculas ni símbolos, con un `handle` del contenido ni de las leyendas | Contenido real entero; nick «Faker» en la lista de fragmentos: se descarta y se tira el siguiente |
| N3 | Sin nombre real: solo nick, como los jugadores del contenido ([D7](#9-decisiones-del-usuario-16-12-2026)) | — |
| N4 | **Nacionalidad** por el reparto local de su región (sin importados, §3) e idiomas los de su país, como los reales ([D6](#9-decisiones-del-usuario-16-12-2026)) | Región LCP con varios países |
| N5 | Foto: silueta siempre ([plan 11](11-datos-reales.md)); ninguna petición de red para un regen | Sin red |
| N6 | Ids `regen-<año>-<región>-<n>`, dentro del límite de ids de jugador | Temporada 2099, índice 999 |

### Regens: crecimiento (`packages/core/players`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| C1 | Hasta la edad efectiva 24, cada pretemporada el regen cierra una parte del hueco entre su nivel y su potencial (§5), además de la curva del plan 16 | Nivel ya igual al potencial: solo la curva |
| C2 | **Más ética, más minutos o mejor coach de su posición (Trabajo con jóvenes) nunca dan menos crecimiento** (fast-check) | Sin coach: valor base; titular frente a SoloQ |
| C3 | El crecimiento nunca pasa el potencial ni 100 en ningún atributo; se reparte por grupos según su edad (Mecánicas antes) | Potencial 95 |
| C4 | Los jugadores reales no tienen potencial: su evolución es la del plan 16, byte a byte | Golden de la primera pretemporada |

### Exjugadores al staff y staff nuevo (`packages/core/staff`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| S1 | Al retirarse, un jugador pasa al mercado de staff con la probabilidad de §6 ([D5](#9-decisiones-del-usuario-16-12-2026)); la tirada es del ámbito `retirement` con otro índice | Retirado a los 21 |
| S2 | Su rol conocido es analista o coach de su posición según §6; sus 25 atributos salen de la tabla de §6 y se marcan «desde su carrera», no estimados | Jugador sin títulos ni partidas internacionales |
| S3 | **Retirada del staff:** solo al acabar contrato o sin club; más edad o más años sin club nunca bajan la probabilidad; más Reputación nunca la sube (fast-check) | 70 años; 3 años sin club |
| S4 | **Staff nuevo** por región hasta el objetivo de §6, primero los exjugadores y después generados; roles por hueco, primero los puestos vacíos de los clubes de la región (psicólogo, coach de posición, analista) | Región por encima del objetivo: nadie nuevo |
| S5 | Staff generado: 23–35 años, nick y nacionalidad con las reglas N1–N6, atributos alrededor del nivel de §6 por semilla; sin potencial, solo la edad del plan 29 | Psicólogo generado: sus pesos del plan 29 |

### Carrera, hechos e historial (`packages/core/career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| H1 | **Orden en `career.nextSeason`:** retiradas de jugadores y staff, hornada de regens y staff nuevo, y después la offseason (plan 17) y la evolución (plan 16) | Usuario despedido en la parada final |
| H2 | Un hecho `players.retired` y uno `regens.born` por cierre, compactos (§7); `staff.retired` y `staff.joined` igual | Cierre sin ninguna retirada: hechos con lista vacía |
| H3 | Un retirado nunca juega, no entra en la evolución, el ladder ni el mercado, y sigue en la Base de datos con su carrera | Retirado con una oferta abierta: la oferta se cierra con `retired` |
| H4 | La carrera de un retirado suma las temporadas reales previas (`history.json`) y las de la carrera (proyecciones, [plan 13](13-persistencia.md)) | Regen retirado sin ninguna partida oficial |
| H5 | Cerrar y reabrir antes o después del cierre da lo mismo que seguir sin cerrar | Matar el proceso a mitad del guardado del cierre |
| H6 | **Rendimiento:** el cierre cuenta una pasada por jugador y miembro del staff activos; los retirados no cuentan | Población de la temporada 10 |
| H7 | Draft rápido y Torneo: sin retiradas ni regens | — |

### Persistencia y UI

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| M1 | Una carrera guardada antes del plan migra con todos «con club» o «agente libre» según su contrato, 0 años sin equipo y sin regens hasta su primer cierre; migrar dos veces no hace nada | Fixture del esquema anterior |
| M2 | Un año añade como mucho 300 KB al fichero (unos 70 regens y 20 miembros del staff nuevos); lo mide `season-size.bench` | 10 temporadas |
| U1 | Tarjeta «Retiradas y nuevos talentos» en la pretemporada, con los tuyos primero, motivo en palabras y enlace a la ficha | Ninguna retirada tuya |
| U2 | Ficha: popularidad en palabras con su desglose, estado, años sin equipo, «Se plantea retirarse», rango y pool del SoloQ y «Potencial» como rango según el conocimiento (plan 19) | ES y EN; lector de pantalla: «potencial entre 78 y 88» |
| U3 | Filtro «Estado» en Base de datos y Mercado; un retirado no sale en el Mercado | Regen sin descubrir: no sale en ninguno |
| U4 | Cabe a 1280×720; capturas visuales; E2E de cerrar una temporada y ver la tarjeta | Nick de 12 caracteres |

### Calibración (grupo lento): 10 temporadas IA contra IA, 20 semillas

| # | Banda | Referencia (§3) |
| --- | --- | --- |
| B1 | Jugadores activos de cada región dentro de ±10 % del objetivo cada año | Que las ligas no se vacíen ni se inflen |
| B2 | Titulares de cada liga en la temporada 10: mediana de edad 22–24; con 27 o más, entre el 5 y el 20 %; P99 de edad ≤ 33 | Hoy: mediana 22–23 y un 5–18 % con 27 o más por rol |
| B3 | Mediana de edad al retirarse entre 25 y 28 | Retiradas típicas a los 25–26 (plan 16 §3) |
| B4 | Debutantes por año entre el 10 y el 22 % de las plantillas; su mediana de edad, 19–21; su nivel mediano, de 5 a 11 por debajo del de su liga | Hoy: 60 de 385 (16 %), 20 años y 8 por debajo |
| B5 | El nivel mediano de los titulares de cada liga no se aleja más de 2 puntos del inicial, y el orden de las ligas se mantiene | El nivel de las ligas no se hunde ni se infla |
| B6 | Jugadores del contenido real entre los titulares de la temporada 10: entre el 5 y el 30 % | De los titulares de 2026, el 21 % ya jugaba en 2019 |
| B7 | Titulares con nivel ≥ 85 por liga dentro de ±50 % de los iniciales | Siguen saliendo estrellas |
| B8 | Entre los agentes libres que vuelven a firmar, al menos un 5 % lleva un año o más sin equipo; la mediana de años sin equipo al retirarse, 1–2 | Petición del usuario: unos años activo antes de retirarse |
| B10 | Competidores y Ambiciosos que ganaron un Worlds se retiran, en mediana, al menos 1 año más tarde que el resto; en 10 temporadas y 20 semillas hay algún Equilibrado o Casero que se retira justo tras ganar un título grande | D11: el palmarés frena la retirada según la personalidad |
| B9 | Staff activo de cada región dentro de ±10 % de su objetivo; mediana de edad del staff entre 30 y 40 | Coaches mayores que los jugadores |

## 3. Datos

Contenido real (`packages/core/content/real`, 07-12-2026): 385 jugadores de las seis ligas. El historial (`history.json`) cubre las partidas en ligas principales de 2019 a 2025.

| Dato | Valor | Uso |
| --- | --- | --- |
| Debutantes de 2026 (sin partidas previas en una liga principal) | 60 de 385 (16 %): LPL 14, CBLOL 15, LCK 9, LCP 8, LEC 7, LCS 7 | Tamaño de la hornada (B4); las salidas son parecidas, porque las plazas no cambian |
| Edad de esos debutantes | Mediana 20; de 17 a 23 casi todos (uno de 25 y otro de 30) | Edad al nacer y al debutar (G4, B4) |
| Nivel de esos debutantes | Mediana 68 (frente a 76 de todos), P90 76, máximo 82 | Nivel al nacer y potencial (G5, B4) |
| Años desde el debut en una liga principal | 0: 60; 1: 48; 2: 35; 3: 43; 4: 34; 5: 44; 6: 40; 7 o más: 81 | B6 |
| Títulos en `history.json` (2019–2025) | 341 de liga y 57 internacionales, sin separar Worlds, MSI y First Stand; sin finales ni premios | F3, hecho en #1686: `honours` los separa y añade finales, premios y años de titular ([pipeline](../../tools/data-pipeline/README.md#palmarés-f3-del-plan-16)) |
| Nacionalidad por liga | LCK 65 de 66 KR; LPL 71 CN y 16 KR; LCS 19 US y 17 KR; CBLOL 40 BR y 12 KR; LEC 15 KR y el resto europeos; LCP 23 VN y 17 TW | Reparto local de los regens (N4): sin los importados, que llegan por el mercado |

Cálculo: `players.json`, `history.json`, `birthdates.json` y `nationalities.json`; edad a 15-01-2026 como en el plan 16. Leaguepedia no da quién se retiró, así que la tasa de retiradas no se mide directamente: se calibra con B1–B3. Las edades de retirada públicas están en el [plan 16 §3](16-curvas-de-edad.md#3-datos).

## 4. Retiradas de jugadores

- **Cuándo:** una vez al año, al cierre de la temporada, dentro de `career.nextSeason` (H1). Se mira a quien acaba contrato esa temporada y a los agentes libres (R4).
- **Probabilidad** = base por edad × nivel × años sin equipo × personalidad × ética × palmarés × streaming, con un tope del 95 %. Punto fijo, escala 10.000.
- **Tirada:** una por jugador mirado, del ámbito nuevo `retirement`. El desglose va en el hecho.

| Edad efectiva (edad − pico propio − ajuste del rol, plan 16) | ≤ 21 | 22–23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | ≥ 32 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Base | 1 % | 2 % | 4 % | 6 % | 9 % | 13 % | 18 % | 24 % | 30 % | 38 % | 50 % |

| Factor | Regla (valores de partida, a calibrar con B1–B3 y B8) |
| --- | --- |
| Nivel frente a la mediana de titulares de su liga (la última) | 5 o más por encima: ×0,5; dentro de ±5: ×1; 5 o más por debajo: ×1,5 |
| Años sin equipo | 0 y 1: ×1 (R7); 2: ×1,5; 3: ×2,5; 4 o más: ×4 |
| Personalidad (plan 17) | Competidor ×0,75; Mercenario ×0,85; Equilibrado y Casero ×1; Leal ×1,1; Ambicioso ×1,15 |
| Ética de trabajo | El factor de bajada del plan 16, limitado a 0,75–1,25: más ética, menos retirada |
| Palmarés (§5, siempre que se le mira, D11) | Según la personalidad, tabla siguiente |
| Streaming (solo sin equipo, D3) | ×0,7 |

**Palmarés por personalidad** (valores de partida, a calibrar con B3 y B10). «Punto» es un punto de palmarés de §5.

| Personalidad | Factor | Suelo | Línea del desglose |
| --- | --- | --- | --- |
| Competidor, Ambicioso | ×(1 − 3 % por punto) | ×0,5 | «Sus títulos le hacen seguir compitiendo» |
| Leal | ×(1 − 3 % por punto ganado con su club); los demás títulos no cuentan | ×0,5 | «Sus títulos con su club lo retienen» |
| Equilibrado, Casero | ×(1 − 1 % por punto) | ×0,8 | «Su palmarés lo retiene un poco» |
| Equilibrado, Casero, el cierre siguiente a ganar Worlds, MSI o First Stand | El factor anterior × 1,25 | — | «Quiere retirarse en lo más alto» |
| Mercenario | El palmarés no cuenta; ×(1 − 1 % por punto de popularidad) | ×0,6 | «Su popularidad lo mantiene» |

Ejemplo: un ADC de 29 años sin pico propio, 3 puntos por debajo de su liga, sin equipo desde hace dos años, Competidor y sin títulos: 24 % × 1 × 1,5 × 0,75 ≈ 27 %. Con un Worlds (10 puntos), su palmarés lo deja en ×0,7: unos 19 %.

- **Aviso** ([D10](#9-decisiones-del-usuario-16-12-2026)): en el último año de contrato de un jugador tuyo, con una probabilidad del 25 % o más al cierre, su ficha dice «Se plantea retirarse» con los motivos que más pesan (R8). Renovarlo lo quita, porque con contrato no se mira (R4).

**Hecho en #1688** (`players/retirement.ts` y `retirement-honours.ts`, puros; los llama #1693):

- Orden del desglose: edad, nivel, años sin equipo, personalidad, ética, palmarés, streaming, primer año sin equipo (R7) y tope. Cada línea lleva su multiplicador y los puntos que suma o quita. Los puntos suman la probabilidad, con el tope en su propia línea, y un factor ×1 no tiene línea (plan 49, X4).
- R7 vale para quien está sin equipo con 0 o 1 pretemporadas, por edad real; quien acaba contrato sí puede retirarse antes de los 27.
- «En lo más alto» mira los títulos de la temporada que se cierra.
- Quien llama dice qué títulos son «con su club»: la función no compara nombres de clubes.
- El aviso enseña los dos motivos que más suben la probabilidad (a calibrar en #1696).
- Ámbito `retirement` = 26, con semilla, temporada, número de tirada (0 aquí; el paso al staff, S1, usa el siguiente) y jugador.

## 5. Agentes libres y regens

### Agente libre activo

- **Estado del jugador:** con club, agente libre (con `freeSince`), o retirado. Los regens son agentes libres desde que nacen.
- **Dónde está:** en el ladder del SoloQ de su región ([plan 19](19-scouting.md#soloq)); su rango sale de su nivel y su forma, como el de los pros.
- **Cómo cambia (L3):** las bajadas de la curva del plan 16, sin subidas, con el grupo Mecánicas a cuota de entrenamiento 0,25, y −1 al año en Comunicación, Trabajo en equipo, Liderazgo en partida y Control de objetivos, con la ética. Al firmar, deja de bajar; recuperarlo es cosa del entrenamiento (plan 20).
- **Mercado (L4):** su listón baja un paso de sueldo por año sin equipo (5 % del sueldo de referencia, con el peso de su personalidad). Se respeta el mínimo de la liga que oferta.
- **Streaming (L5):** con 12 puntos de legado o más, «Hace streaming». Solo estado: retrasa la retirada (§4) y nada más (D3).

**Hecho en #1689 (L1–L5).** `market.players` da `freeAgent` con el año de salida, las pretemporadas sin club y la actividad. Cada firma reinicia la cuenta, aunque vuelva a quedar libre en la misma ventana. Si salió ya empezada la liga, ese año aún cuenta como jugado. La pretemporada y las versiones históricas usan la misma curva de `players/development.ts`. El desglose de entrenamiento recoge el SoloQ y la falta de práctica en equipo.

En la ficha, junto al rango de SoloQ, #1695 mostrará «Agente libre desde 2028» y «Juega SoloQ» o «Hace streaming». El desglose dirá «Pierde juego en equipo».

### Palmarés y popularidad (D11, D12)

| Pieza | Puntos (valores de partida, a calibrar con B3, B8 y B10) |
| --- | --- |
| **Palmarés** | Worlds 10; MSI o First Stand 5; liga 3. Final perdida: la mitad |
| Premios | MVP de liga 3; MVP de una final 2; equipo ideal de la liga 1, sea el primero, el segundo o el tercero (cuando existan, plan 22; los reales, si constan en Leaguepedia) |
| Años de titular | 1 por temporada con 20 o más partidas en una liga principal |
| Nivel máximo | máx(0, nivel máximo de su carrera − 75) / 2 |
| **Popularidad** | Palmarés + premios + años de titular + nivel máximo |

- **Pros reales (F3):** títulos, finales y años de titular desde `history.json`, ampliado para separar Worlds, MSI y First Stand, con el club de cada título, y para traer las finales; premios, si constan. Su nivel máximo de partida es el del contenido. Lo que no consta va a 0 y marcado.
- **Carrera (F4):** se suma desde las proyecciones; no se guarda aparte.
- **En palabras:** Desconocido (< 4), Conocido (4–11), Popular (12–24), Estrella (25–49), Leyenda (≥ 50).
- **Enganches:** el valor de mercado ([plan 30 §8](30-finanzas.md)) y la afición del club ([plan 30](30-finanzas.md), ingresos) podrán leer la popularidad; sus planes deciden cómo.

**Hecho en #1687** (`players/popularity.ts`, puro): puntos en punto fijo con su desglose, y el umbral del streaming es el nivel «Popular» de la misma tabla. Desde #2016 el mismo módulo da, aparte, la popularidad de hoy; la retirada y el streaming siguen leyendo esta.

**La consulta, hecha en #1721:** `career.playerHonours` da el nivel, los puntos de cada parte, los años de titular y el mejor nivel. La ficha la muestra desde el rediseño ([#2002](https://github.com/nbfrodri/riftlegends/issues/2002)): palabra, cinco pasos y desglose al señalarla (parte de U2, #1997). El resto de U2, con #1695.

### Hornada de regens

- **Cuándo:** al cierre, tras las retiradas (H1). Nacen en el SoloQ de las seis regiones (KR, CN, EUW, NA, BR y LCP).
- **Cuántos ([D4](#9-decisiones-del-usuario-16-12-2026)):** objetivo = plazas de plantilla de las ligas de la región × 1,25; activos = jugadores con club en esas ligas y agentes libres de la región; hornada = máx(6, objetivo − activos). El 25 % de margen da agentes libres y regens donde elegir. El primer cierre llena ese margen (unos 96 regens entre todas las regiones, de 6 a 23 por región); después entra más o menos lo que se retira.
- **Rol (G2):** al de más hueco en la región.
- **Nivel al nacer y potencial** (relativos a M, la mediana de titulares de la liga de la región):

| | Mediana | P90 | P99 | Límites |
| --- | --- | --- | --- | --- |
| Nivel al nacer (16–18 años) | M − 18 | M − 10 | M − 4 | ≥ 40 |
| Potencial | M − 4 | M + 4 | M + 12 | ≥ nivel + 5, ≤ 95 |

  Con M = 76, un regen típico nace con 58 y puede llegar a 72; uno de cada diez, a 80. Valores a calibrar con B4, B5 y B7.
- **Atributos:** el perfil de su rol (media de los titulares reales de ese rol) escalado a su nivel, con ruido por semilla de ±6 y los clave del rol por encima (G6). Mismos pesos de nivel que el plan 16.
- **Pool (G8):** 1–2 mains y 2–4 secundarios entre los campeones de su rol del estilo de su región, ponderados por su sesgo; maestría 40–65.
- **Identidad:** nick generado (N1, N2), sin nombre real (N3), nacionalidad local e idiomas (N4), fecha de nacimiento con día por semilla, silueta (N5).
- **SoloQ ([D8](#9-decisiones-del-usuario-16-12-2026)):** rango, LP y campeones más jugados, del ladder del plan 19; se ven según el conocimiento. Estadísticas pro solo tras jugar partidas oficiales ([plan 42](42-estadisticas-pro.md), «Sin datos»).
- **La IA** descubre a los regens de su región cuando llegan a Challenger, o antes según su analista (Detectar talento). El usuario solo con ojeadores (plan 19, G4).

**Hecho en #1690** (`players/regens.ts`, `regen-birth.ts` y `regen-traits.ts`, puros; los llama #1693). `regenBatch` recibe la semilla de la carrera, la temporada, los nicks ocupados y su región: las plantillas de la liga **al empezar la carrera** (plazas, mediana y perfil de cada rol), los activos por posición, los campeones y el estilo. Con el contenido real, la primera hornada son 99:

| | KR | CN | EUW | NA | BR | LCP |
| --- | --- | --- | --- | --- | --- | --- |
| Regens | 17 | 23 | 15 | 13 | 17 | 14 |
| Nivel al nacer, mediana y P90 | 65 y 73 | 62 y 70 | 59 y 67 | 55 y 64 | 50 y 58 | 56 y 65 |
| Potencial, mediana y P90 | 79 y 86 | 77 y 84 | 74 y 83 | 70 y 78 | 64 y 72 | 71 y 78 |

- **Independencia:** una hornada solo depende de su región. Cada región tiene sus propios nicks, distintos de los de las demás y de los managers de la IA. Un nick ocupado solo cambia el nick.
- **Nicks (N1):** la mitad son una palabra corta, común o inventada, de 3 a 7 letras («Salsa», «Malko»), y la otra mitad, dos piezas cortas («Rikomay»). Cada región tiene 80 palabras y 1.260 de dos piezas. Las palabras duran entre 10 y 20 temporadas; después siguen las de dos piezas y, cuando también se acaban, vuelven todos con un número detrás: primero el 2, luego el 3.
- **Ámbitos:** `regen` = 29 (temporada, número y región; el número 0 reparte las posiciones) y `regenRoles` = 30 (segunda posición, [plan 50](50-roles-del-jugador.md#25-regens-con-la-ampliación-del-plan-16)).
- **Atributos:** pesan lo que dice su nivel en la escala de los titulares de su rol. La experiencia sale 12 puntos por debajo del perfil, porque en los titulares es el atributo más alto y un novato no la tiene.
- **Pool:** además del sesgo de la región cuenta el tier del campeón en el contenido; sin él, medio pool eran campeones que nadie juega.
- **Naturaleza:** el reparto por rol del [plan 40](40-naturalezas-de-jugador.md#3-las-10-naturalezas-con-datos), inclinado por los atributos con que nace. El 20 % tiene secundaria. La partida aún no la lee.
- **Personalidad:** se sortea entre las de los jugadores de su liga. El pico propio es `agePeak`, sin guardar nada.
- **Nacionalidad (N4):** la de los jugadores de su liga cuyo país es de esa región. En BR entran Argentina, Chile y Perú, por su segunda división. Los **idiomas** no se guardan: el contenido no los tiene en ningún jugador; saldrán del país con el [plan 21](21-moral-y-quimica.md).
- **Edad (G4):** 16–18 años el 1 de enero de su primera temporada. `meetsLeagueAge` da el mínimo de 17; que la alineación lo rechace queda para #1693.
- **SoloQ (D8):** sin datos propios. El rango y los LP salen de `ladder` con su nivel, y sus campeones más jugados son su pool.
- **Nicks reales (N2):** quien llama pasa los ocupados con `nickKey`. La carrera solo carga los de sus jugadores, staff y coaches; #1693 debe sumar leyendas, agentes libres y segundas divisiones. Hoy ningún nick posible coincide con uno de ellos.
- **Guardado, para #1693:** `player` y `match` van con los jugadores del estado y `potential` aparte, por id, para que ninguna vista lo lea por error. Lo verá el jugador solo como rango (#1695).

### Crecimiento hacia el potencial

```
hueco      = potencial − nivel                       (solo hasta la edad efectiva 24)
ritmo      = 20 % × ética (0,5–1,5) × minutos × (1 + Trabajo con jóvenes del coach de su posición / 200)
minutos    = titular 1,25; suplente 1,0; sin equipo (SoloQ) 0,75
subida     = hueco × ritmo, repartida por los grupos del plan 16 según su edad
```

Se suma a la curva del plan 16 en la misma pretemporada, con su mismo techo y sus restos en centésimas. Sin azar: el potencial se tira una vez, al nacer.

**Hecho en #1691** (`players/growth.ts`, puro). `developPlayer` admite una entrada opcional, `growth`: potencial, minutos y Trabajo con jóvenes del coach. Quien no la lleva, como los jugadores reales, evoluciona igual que antes, byte a byte.

- **Reparto por grupos** (Mecánicas, Línea, Lectura y Veteranía), según la edad efectiva: 4-3-2-1 hasta los 18, 3-3-2-2 hasta los 20, 2-2-3-3 hasta los 22 y 1-2-3-4 hasta los 24.
- **Tope:** si la curva y el crecimiento juntos pasan del potencial, el crecimiento se recorta para acabar justo en él. Solo la curva puede pasarlo.
- **Año sin equipo tras competir (L3):** no crece. El 0,75 del SoloQ es para quien aún no ha tenido club.
- **Desglose:** el crecimiento va en su propia causa, `growth`, en centésimas y con el techo ya aplicado. La ética, los minutos y el coach van dentro de ella; `workEthic` sigue siendo solo la de la curva.

Ejemplo: mid sin pico propio, nivel 58 a los 16, atributos a 52 y potencial 72. Nivel tras la pretemporada de cada edad:

| Cuidados | Ética | 17 | 18 | 19 | 20 | 22 | 24 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Solo la curva | 50 / 70 / 90 | 60 / 61 / 61 | 63 / 64 / 64 | 65 / 66 / 67 | 67 / 69 / 70 | 69 / 71 / 72 | 70 / 72 / 74 |
| SoloQ, sin coach | 50 / 70 / 90 | 62 / 62 / 63 | 66 / 67 / 68 | 68 / 70 / 71 | 70 / 72 / 74 | 73 / 74 / 76 | 74 / 76 / 78 |
| Titular, coach con 70 | 50 / 70 / 90 | 64 / 65 / 66 | 69 / 70 / 72 | 71 / 72 / 74 | 73 / 74 / 77 | 75 / 76 / 79 | 77 / 77 / 80 |

**A calibrar en #1696, por decisión del usuario (29-12): el potencial es un techo real.** Un regen no lo pasará nunca, tampoco con la curva; bien cuidado, lo alcanzará hacia los 23–24 años y, mal cuidado, se quedará por debajo. Aún no es así: la curva sola ya da unos 14 niveles entre los 17 y los 24, y un regen típico llega a los 19–20 y después lo pasa.

**Para #1693:**

- **Nivel:** `developSquads` pasa hoy el nivel del contenido inicial. A los jugadores reales no les afecta, porque su nivel se recalcula aparte. Para un regen hay que pasar el que tiene ahora (`levels.at(-1)`, o el de nacimiento el primer año) y guardar el `level` que devuelve `developPlayer`: recalcularlo desde el nacimiento puede pasar el potencial en un punto por redondeo.
- **Minutos y coach:** son entradas explícitas. La carrera sabe quién es titular y quién ocupa cada puesto de coach, pero aún no lo resume por temporada.
- **Hecho:** `players.developed` guarda cuatro causas por atributo. Falta sitio para la quinta.

**Dónde lo verá el jugador (#1695):** en el desglose de la evolución de la ficha, como una línea propia, «Crece hacia su potencial». La cifra exacta permitiría deducir el potencial, así que irá en palabras o redondeada.

## 6. Staff: retiradas, exjugadores y staff nuevo

### Retirada del staff

Solo al acabar contrato o sin club (S3), al cierre.

| Edad | < 45 | 45–54 | 55–59 | 60–64 | ≥ 65 |
| --- | --- | --- | --- | --- | --- |
| Base | 1 % | 3 % | 10 % | 25 % | 50 % |

Años sin club: 2, ×2; 3 o más, ×4. Reputación de 80 o más: ×0,7. Tope del 95 %.

### Exjugadores al staff ([D5](#9-decisiones-del-usuario-16-12-2026))

- **Probabilidad:** 30 %; 60 % si la media de Liderazgo en partida, Comunicación, Experiencia y Macro es 75 o más.
- **Rol conocido:** analista si Macro + Anticipación supera a Comunicación + Liderazgo en partida; si no, coach de su posición. Llega como agente libre del staff; el head coach sale de ascensos ([plan 29](29-staff.md), P8).

| Atributo del staff | Sale de |
| --- | --- |
| Macro, Comunicación, Experiencia, Temple | El mismo atributo del jugador |
| Lectura en vivo | Anticipación |
| Preparación | Matchups |
| Gestión de pools | Versatilidad |
| Especialidad de rol | Media de sus atributos clave de rol |
| Motivación, Manejo de egos | Liderazgo en partida |
| Disciplina | Ética de trabajo |
| Reputación | Títulos y años en ligas principales |
| Resto | 40 ± 10 por semilla |

### Staff nuevo

- **Objetivo** por región: staff de los clubes de la región al empezar la carrera × 1,25, contando los puestos vacíos de psicólogo y coach de posición (plan 29, decisión 6).
- **Al crear la carrera:** una bolsa inicial de staff libre con esta misma regla, sin exjugadores ([ampliación del plan 29](29-staff-contratacion.md), B1, #1942).
- **Cada cierre:** primero los exjugadores; si falta, staff generado (mínimo 2 por región), 23–35 años, con el rol del puesto más vacío de la región. Su nivel en ese puesto, alrededor de la mediana del staff real de su rol menos 10, con ±8 por semilla.

## 7. Hechos, estado y versión

| Hecho | Campos |
| --- | --- |
| `players.retired` | `season`, `players`: [{`player`, `age`, `chance`, `causes`: {`age`, `level`, `free`, `personality`, `ethic`, `honours`, `stream`}, `toStaff?`}] |
| `regens.born` | `season`, `regens`: [{`player`, `region`, `role`}] |
| `staff.retired` | `season`, `staff`: [{`person`, `age`, `chance`}] |
| `staff.joined` | `season`, `staff`: [{`person`, `region`, `role`, `from` (`player` o `new`)}] |

- **Estado:** el regen entero (identidad, atributos, potencial, pool) va en el estado de la carrera, como los jugadores del contenido, porque evoluciona. Los hechos solo dicen quién y cuándo. La etapa sin equipo se reconstruye de los movimientos (§5).
- **Ámbitos RNG nuevos** en el registro: `retirement` y `regen` (este último también para el staff generado). No se mueve ningún flujo existente.
- **`SIM_VERSION`:** no sube ([cuándo sube](05-rng-determinismo.md#cuándo-sube-sim_version); corregido el 26-12). La carrera da otros hechos al cierre, pero ninguna partida se juega de otra manera. El golden de la temporada no cambia; un golden nuevo cubre el primer cierre.
- **Historial ([plan 27](00-plan-general.md#fase-8--narrativa-e-historial)):** `players.retired`, el palmarés, la popularidad y las proyecciones de carrera bastan para la despedida, el Hall of Fame y los récords. El retirado nunca se borra (H3).

## 8. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Las ligas se llenan de regens mediocres o se quedan sin estrellas | Potencial relativo a la liga, B5 y B7 |
| Demasiados agentes libres veteranos que nadie ficha | L4 los abarata y R2 los retira con los años; B8 |
| Un nick generado se parece a un pro real | N2 contra el contenido y las leyendas; los fragmentos se revisan al escribirlos |
| Sin segundas divisiones, los regens van directos a las plantillas de las ligas top | Se ven como suplentes jóvenes; las academias llegan con el snapshot de segundas divisiones |
| El fichero crece con los regens de cada año | M2 en el bench semanal |

## 9. Decisiones del usuario (16-12-2026)

Recomendaciones aprobadas por el usuario, salvo P3, que se simplifica, y dos peticiones nuevas (D11 y D12).

| # | Pregunta | Decisión |
| --- | --- | --- |
| D1 | ¿Puede retirarse un jugador con contrato en vigor? | **No:** solo al acabar su contrato o sin equipo (R4) |
| D2 | ¿Cuánto puede seguir un agente libre? | **Sin tope fijo:** la probabilidad sube cada año sin equipo, y en el primero no se retira nadie menor de 27 (R7) |
| D3 | ¿Qué hace el streaming? | **Solo un estado visible que retrasa la retirada**; sin ingresos ni efecto en el sueldo (L5) |
| D4 | ¿Cuántos regens entran al año? | **Objetivo por región:** lo que falta hasta las plazas × 1,25, con un mínimo de 6 (G1) |
| D5 | ¿Pueden los retirados pasar al staff? | **Sí, una parte**, al mercado de staff como analista o coach de su posición, con atributos de su carrera (S1, S2) |
| D6 | ¿De dónde son los regens? | **Nacionalidad local de su región**; los importados llegan por el mercado (N4) |
| D7 | ¿Llevan nombre real? | **Solo nick**, como los jugadores del contenido (N3) |
| D8 | ¿Qué datos de SoloQ tiene un regen? | **Rango, LP y campeones más jugados** (§5) |
| D9 | ¿Cómo se ve el potencial? | **Como rango según el ojeo** («Potencial: 78–88») (U2) |
| D10 | ¿Se avisa de una retirada propia? | **Sí:** «Se plantea retirarse» en su último año de contrato, con el motivo (R8) |
| D11 | Petición del usuario | **El palmarés cambia la retirada según la personalidad**, cada vez que se mira al jugador: Competidor y Ambicioso siguen; Leal, por los títulos con su club; Equilibrado y Casero pueden retirarse en lo más alto tras un título grande; al Mercenario le cuenta la popularidad (§4, R9–R13, B10) |
| D12 | Petición del usuario | **Popularidad completa:** títulos por importancia (Worlds > MSI y First Stand > liga; finales a la mitad), premios, años de titular y nivel máximo; real desde Leaguepedia y acumulada en la carrera; visible en la ficha y usada por el umbral del streaming (§5, F1–F5). Con #2016 esta cuenta pasa a ser el **legado**, y la popularidad de hoy, que también baja, va aparte ([plan 30](30-aficion-y-prestigio.md#5-popularidad-de-hoy-y-legado)) |

## 10. Troceado

Issues del milestone de la Fase 6, en el tablero.

| # | Issue | Tests | Depende de (paso o issue) |
| --- | --- | --- | --- |
| 1 | [#1686](https://github.com/nbfrodri/riftlegends/issues/1686) `data`: real players' honours, finals, awards and years as a starter | F3 | — |
| 2 | [#1687](https://github.com/nbfrodri/riftlegends/issues/1687) `feat(core)`: honours and popularity | F1, F2, F5 | 1 |
| 3 | [#1688](https://github.com/nbfrodri/riftlegends/issues/1688) `feat(core)`: player retirement chance with its breakdown | R1–R13 | 2, #1615 |
| 4 | [#1689](https://github.com/nbfrodri/riftlegends/issues/1689) `feat(core)`: free agents active in solo queue | L1–L5 | 2, #1616, #1618, #1056 |
| 5 | [#1690](https://github.com/nbfrodri/riftlegends/issues/1690) `feat(core)`: regen batch, identity and solo queue profile | G1–G8, N1–N6 | #1056 |
| 6 | [#1691](https://github.com/nbfrodri/riftlegends/issues/1691) `feat(core)`: regen growth towards hidden potential | C1–C4 | 5, #1432 |
| 7 | [#1692](https://github.com/nbfrodri/riftlegends/issues/1692) `feat(core)`: staff retirement, former players on staff and new staff | S1–S5 | 3, 5, #1444 |
| 8 | [#1693](https://github.com/nbfrodri/riftlegends/issues/1693) `feat(career)`: retirements, regens and new staff at season close | H1–H7, F4 | 3, 4, 5, 6, 7, #1432, #1618 |
| 9 | [#1694](https://github.com/nbfrodri/riftlegends/issues/1694) `feat(persistence)`: migrate saved careers for retirements and regens | M1, M2 | 8 |
| 10 | [#1695](https://github.com/nbfrodri/riftlegends/issues/1695) `feat(desktop)`: retirements card, player status, popularity and potential | U1–U4 | 8, #1434, #1641 |
| 11 | [#1696](https://github.com/nbfrodri/riftlegends/issues/1696) `test(calibration)`: ten-season bands for retirements and regens | B1–B10 | 8, #1435, #1619 |

Ningún paso sube `SIM_VERSION` ni va por la cadena `sim:`. Los pasos 1–7 son funciones puras y datos; el 8 las aplica en la carrera. El Hall of Fame (plan 27) leerá los hechos del paso 8 cuando tenga plan.
