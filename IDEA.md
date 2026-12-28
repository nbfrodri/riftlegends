# Rift Legends — Documento de idea

> Estado: en desarrollo (visión del juego; el avance de cada fase está en el plan general). Stack decidido en el [ADR 0001](docs/decisions/0001-stack-tecnologico.md) (Electron + TypeScript + React). Hoja de ruta en [docs/plans/00-plan-general.md](docs/plans/00-plan-general.md).

## 1. Qué es

**Rift Legends** es un juego de gestión de esports de League of Legends para escritorio, jugable en **Windows y Linux** con el mismo nivel de soporte (macOS fuera de alcance). El jugador dirige un equipo profesional: prepara drafts, toma decisiones de plantilla y estrategia y compite temporada tras temporada.

Es la evolución de **DraftSim**, que sirve como prueba de concepto de funcionalidades: draft con IA, simulación de partidas, torneos, temporadas y franquicias de varios años. DraftSim creció a base de parches; Rift Legends parte de cero con un diseño pensado desde el inicio como **juego**, no como simulador.

## 2. Simulador frente a juego

| DraftSim (simulador) | Rift Legends (juego) |
|---|---|
| Sandbox: el usuario observa y configura todo | El jugador tiene un **rol** y un equipo propio |
| Toda la información es visible | **Información imperfecta**: hay que investigar al rival |
| Sin objetivos | Objetivos, expectativas y consecuencias |
| Las decisiones son ajustes | Las decisiones tienen **coste** y compensaciones |
| La simulación es el producto | La simulación es el **motor**; el producto es la experiencia |

La simulación sigue siendo central: partidas, temporadas, mercado y evolución de jugadores se simulan. Pero todo se organiza alrededor de lo que el jugador decide y siente.

## 3. Pilares de diseño

1. **El draft es el momento estrella.** Es la decisión más táctica y la que más se juega en directo. Debe sentirse tensa, legible y espectacular.
2. **Las decisiones importan y se explican.** Cada resultado debe poder rastrearse hasta sus causas: composición, forma, estrategia, meta.
3. **Historias emergentes.** Rachas, rivalidades, dinastías, jóvenes promesas y veteranos en declive surgen de los sistemas, no de guiones.
4. **Realismo competitivo reconocible.** Ligas, formatos, calendario y meta inspirados en el circuito profesional real.
5. **Respeto por el tiempo del jugador.** Se puede jugar cada decisión o delegar y avanzar rápido.

## 4. Bucle de juego

### Bucle principal (día a día)

1. Avanzar el calendario hasta el siguiente evento: partido, ventana de fichajes, parche, reunión.
2. Prepararse: scouting del rival, entrenamiento, scrims, elección de estrategia.
3. Jugar el **draft** (con sugerencias del assistant coach) o delegarlo en el head coach.
4. Ver la partida (resumen animado, timeline de eventos o simulación instantánea).
5. Reaccionar: moral, forma, prensa, ajustes para el siguiente partido.

### Bucle de temporada

Split regional → playoffs → torneos internacionales → offseason (mercado, renovaciones, academia) → siguiente año.

### Bucle de carrera

Construir un proyecto a largo plazo: subir de nivel competitivo, ganar títulos, crear una dinastía o reconstruir tras un fracaso. Riesgo de despido si no se cumplen las expectativas, como opción al crear la carrera ([plan 14 §6](docs/plans/14-carrera.md)).

## 5. Rol del jugador

El jugador es el **manager** del equipo: decide y contrata, también al staff. Controla:

- **Draft**: lo juega él, con sugerencias del assistant coach, o lo delega en el head coach, que draftea con la ayuda del assistant coach. Se elige antes de cada serie.
- **Staff**: contrata head coach, assistant coach, analistas, coaches por posición, psicólogo y director deportivo; cada uno mejora un sistema, salvo el head coach, que mejora tres (ver §7, *Staff*).
- **Finanzas**: presupuesto de la directiva, sueldos, fichajes y buyouts (ver §7, *Finanzas*).
- **Estrategia de partida**: plan de juego, prioridades de objetivos, nivel de riesgo.
- **Plantilla**: titulares, suplentes, academia, fichajes, renovaciones y salidas.
- **Preparación**: foco del entrenamiento (meta frente a comfort picks, sinergias, scouting).
- **Gestión humana**: moral, química entre jugadores, carga de trabajo.

No controla directamente las mecánicas dentro de la partida: el resultado se simula según las decisiones y la calidad del equipo.

## 6. Modos de juego

| Modo | Descripción |
|---|---|
| **Carrera** | Modo principal. Eliges un equipo (o empiezas en una liga menor) y juegas temporadas indefinidamente. |
| **Draft rápido** | Una partida o serie de draft contra la IA. Ideal para practicar. El draft local entre dos personas queda para más adelante. |
| **Torneo** | Configura y juega un torneo suelto: Worlds, MSI o uno personalizado. |
| **Sandbox / Realidades** | Heredado de DraftSim: simula temporadas IA contra IA, historias alternativas, edición libre de meta y plantillas. |

Carrera, Draft rápido, Torneo y Sandbox se eligen en el menú principal. Dentro de una carrera no hay draft rápido ni torneo sueltos: se juega lo que toca y se practica con scrims (decisión del 26-11-2026).

## 7. Sistemas principales

Inventario basado en DraftSim, que ya validó que estos sistemas funcionan y aportan profundidad.

### Draft
- Fases de picks y bans, reglas de lado azul y rojo, fearless draft.
- IA de draft con puntuación explicable (meta, rol, sinergias, counters, comfort, rival).
- Dificultad y **personalidades de draft** por equipo (meta, comfort, counterpick, pocket picks…).
- Coaches con distinta fuerza de draft.

### Simulación de partida
- Timeline por fases: líneas, objetivos, peleas y cierre.
- Influyen composición, nivel y forma de los jugadores, química, estrategia y meta.
- Pivote estratégico a mitad de partida para hacer legibles las remontadas.
- Estadísticas por jugador (KDA, oro, participación) y nota por partido.

### Competición
- Ligas regionales (LCK, LPL, LEC, LCS, CBLOL, LCP) e internacionales (First Stand, MSI, Worlds).
- Formatos: liga, grupos, Swiss y eliminatorias simple y doble.
- Series al mejor de 1, 3 y 5, con elección de lado por el perdedor.

### Jugadores y carrera
- Identidad estable, atributos, pool de campeones, forma, edad y evolución.
- Mercado de fichajes, agentes libres, academias y renovaciones.
- Premios: MVP, All-Pro, finales y registros históricos.

### Staff
- Se contrata y se despide como a los jugadores: mercado, sueldo y contrato.
- **Head coach:** draftea si el usuario se lo delega; su personalidad y fuerza de draft deciden la IA del equipo (plan 07).
- **Assistant coach:** sugiere picks y bans con su razón (el desglose de la IA de draft) y mejora el draft del head coach.
- **Analistas:** mejoran el scouting y la lectura del meta.
- **Coaches por posición:** mejoran el entrenamiento de los jugadores de su línea.
- **Psicólogo:** moral, temple y resistencia mental.
- **Director deportivo:** negocia dentro de los límites por operación que le fija el manager y ayuda a estimar el valor de los jugadores ([plan 30](docs/plans/30-finanzas.md)).
- Con datos reales, el staff de cada equipo sale de Leaguepedia; lo que no se mide (su nivel) se estima y se marca.
- **Regla de diseño:** cada rol mejora **un solo sistema** y su efecto se ve en el desglose de ese sistema (p. ej. «+3 de preparación por el analista»). La excepción es el head coach, que mejora tres: draft, adaptación entre games y plan de partida. Un rol que no cambia nada visible no entra.

### Finanzas
- **Primera versión, sencilla** ([plan 30](docs/plans/30-finanzas.md)): la directiva fija el presupuesto de fichajes y el tope de sueldos. Patrocinadores y demás ingresos se calculan solos. Las primas, las instalaciones y el impuesto de lujo se pueden añadir después; por ahora los topes de cada liga son duros.
- **Ingresos:** reparto de la liga, patrocinadores (según reputación, región y resultados), premios de torneos, afición y merchandising, y ventas de jugadores (traspasos y buyouts cobrados).
- **Gastos:** sueldos de jugadores y staff, primas, academia, instalaciones y bootcamps, viajes a internacionales, y traspasos y buyouts pagados.
- **Contratos:** duración (hasta un split o año concreto), sueldo, primas por títulos y **buyout**. Con contrato en vigor se negocia el traspaso con el club; si se paga el buyout, el club no puede negarse, salvo que sea su único jugador de esa posición y no pueda sustituirlo a tiempo. Al acabar el contrato, agente libre.
- **Reglas por liga como datos:** límite salarial e impuesto de lujo donde existan (p. ej. LCK), tamaño de plantilla y academia.
- **Directiva:** fija el presupuesto de cada temporada y los objetivos. Con la opción de despido activa (por defecto), su confianza baja con los objetivos incumplidos y a cero te despide ([plan 14 §6](docs/plans/14-carrera.md)); si las cuentas van mal, limita fichajes u obliga a vender.
- Dinero en enteros y como hechos append-only (cada movimiento queda en el historial y en un informe mensual).

### Nacionalidad e idioma
- Cada jugador y miembro del staff tiene **nacionalidad** (con su bandera) e **idiomas**. Con datos reales, la nacionalidad sale de Leaguepedia.
- Cada equipo tiene un **idioma de trabajo** (el de su región). Quien no lo habla comunica peor: baja la química y el efecto de su atributo de comunicación en las disputas.
- El idioma se aprende con el tiempo en el equipo (más rápido con buena comunicación y si comparte idioma con compañeros); compartir nacionalidad da algo de química.
- Las **plazas de importados** de cada liga (y la residencia que convierte a un importado en local) son datos de la liga y limitan el mercado.

### Meta
- Tiers de campeones que cambian con los parches: lo que domina se prioriza o se banea.
- **Parches entre splits** con notas generadas, que obligan a adaptarse.
- Cada carrera tiene su propio meta, y cada equipo draftea con su lectura de él ([plan 18](docs/plans/18-meta-y-parches.md)).

### Historial
- Hall of Fame, récords, palmarés, perfiles de jugadores y equipos, head-to-head.
- Toda la historia se construye a partir de lo que ha ocurrido de verdad en la partida guardada.

### Partidas guardadas
- Carreras ilimitadas, cada una con su propio equipo; autoguardado, modo ironman opcional, copias de seguridad y exportar o importar una carrera.

## 8. Novedades respecto a DraftSim

- **Scouting e información imperfecta** (decisión del usuario del 23-11-2026):
  - **Rivales:** los pools y tendencias se revelan investigando o viendo partidos.
  - **Búsqueda de talento:** una **lista abierta** con todos los jugadores conocidos (ligas top y segundas divisiones) y sus atributos aproximados, más **ojeadores por región** que afinan esos rangos con el tiempo y la calidad del staff, y que son la única forma de descubrir regens y talentos de SoloQ. Los ojeadores cuestan dinero y, desde el 26-12, son personas de tu staff con un encargo ([plan 58](docs/plans/58-busqueda-de-candidatos.md)).
  - **De dónde salen los jugadores:** segundas divisiones reales (LCK CL, LDL, ERL, NACL, Circuito Desafiante…) desde Leaguepedia, con atributos por liga; **regens** de SoloQ con potencial oculto; y **leyendas** históricas.
  - **Leyendas:** al empezar la carrera, un grupo de jugadores históricos (p. ej. Uzi) vuelve de su retirada como **agentes libres**, y la IA también puede ficharlos. Su versión mezcla su prime (experiencia, temple y lectura, sacados de su mejor año en Leaguepedia) con su edad actual (mecánicas y constancia).
  - **Academias:** las segundas divisiones son también la liga de las academias: el filial juega allí y se suben jugadores.
- **Ascensos y descensos** (decisión del usuario del 23-11-2026). Se elige por liga al crear la carrera:
  - **Por defecto, el sistema real:** franquicias, sin descensos. Un equipo de segunda llega a primera **comprando una plaza** (cuando un club la vende o la liga se amplía) o por **invitación por méritos** (p. ej. ganar EMEA Masters o la LCK CL) si queda una plaza libre.
  - **Con ascensos activados:** al **final de la temporada**, con la clasificación anual (suma de splits). El último de primera baja y el campeón de segunda sube directamente. El penúltimo de primera juega una **serie de promoción** contra el subcampeón de segunda.
- **Objetivos de directiva y presupuesto**: expectativas por temporada y consecuencias si no se cumplen.
- **Moral y dinámica de vestuario**: química, egos, conflictos por minutos.
- **Entrenamiento con coste de oportunidad**: no se puede preparar todo a la vez.
- **Scrims** (partidos de práctica):
  - **Cómo se consiguen:** bloques semanales automáticos o peticiones a un equipo concreto en un hueco del calendario. El otro equipo acepta o no según nivel, reputación, relación y si os enfrentáis pronto. La IA también pide scrims y scrimea entre sí.
  - **Con quién (decisión del usuario, 04-12-2026):** en la temporada, solo con equipos de tu región. En un internacional, con los clasificados para ese torneo y con los equipos de la región que lo acoge, aunque no vayan. La sede de cada internacional es una región al azar, con la semilla de la carrera.
  - **Desde dónde:** en Entrenamiento (calendario semanal de bloques y huecos) y con «Pedir scrim» en la ficha de un equipo.
  - **Qué mejoran:** forma y química, dominio de los campeones practicados, preparación contra un estilo de rival y lectura del meta del parche.
  - **Información en ambos sentidos:** ves parte del pool y las tendencias del rival, y él ve las tuyas. Hay que decidir si practicar las estrategias buenas o esconderlas.
  - **Presentación:** resultado y resumen del staff (victorias, picks probados, notas); opcionalmente, jugar tú el draft del scrim.
- **Presentación de juego**: un draft animado y con tensión, celebraciones, noticias y titulares.
- **Narrativa emergente**: prensa, rivalidades y momentos destacados generados a partir de los sistemas.

## 9. Fuera de alcance (por ahora)

- Multijugador online y servidores.
- Control mecánico de campeones dentro de la partida.
- Reproducción exacta de cada parche real.
- Monetización de cualquier tipo.

## 10. Lecciones de DraftSim

Para que Rift Legends no repita los problemas de la prueba de concepto:

- **Diseño modular desde el principio**: módulos pequeños con una responsabilidad clara; nada de ficheros de miles de líneas.
- **Reglas del juego separadas** de la interfaz y del almacenamiento.
- **Lo ocurrido como fuente de verdad**: guardar los hechos (partidos jugados, fichajes, premios) y derivar de ellos estadísticas e historial, en vez de reconstruirlos a posteriori.
- **Simulación determinista** con semilla, reproducible y testeable.
- **Contenido como datos** (campeones, equipos, meta) separado del código.
- **Documentación viva**: decisiones registradas y contratos de dominio desde el día uno.
- **Usar DraftSim como referencia** para validar que el nuevo motor produce resultados comparables.

## 11. Aspectos legales

Rift Legends es un **fan project no oficial y gratuito**, sin afiliación con Riot Games.

- Debe cumplir la política de contenido de fans de Riot ("Legal Jibber Jabber"): sin monetización, con el aviso legal correspondiente y sin aparentar ser un producto oficial.
- Nombres, ilustraciones, iconos y sonidos de League of Legends pertenecen a Riot Games.
- Los datos de la comunidad (CommunityDragon, Meraki Analytics, Leaguepedia) se atribuyen según sus condiciones.
- **Cláusula de juegos**: la política de Riot prohíbe expresamente usar su PI en juegos y apps, aunque sean gratuitos. Se usa contenido real de LoL **asumiendo ese riesgo** (Riot podría pedir la retirada).
- **Nombre**: "Rift Legends" coincide con la European Regional League (ERL) oficial de Polonia y Europa del Este. Se mantiene igualmente, como riesgo asumido.
- **Mitigaciones**: el repositorio y los binarios no contienen assets de Riot (el arte se descarga de Data Dragon, CommunityDragon y las webs de esports en tiempo de ejecución a una caché local); los datos de esports proceden de un snapshot de Leaguepedia con atribución CC BY-SA; sin esa descarga se juega igual, con iconos propios; el código se licencia por separado (MIT/Apache).

## 12. Preguntas abiertas

Resueltas (19-11-2026):

- ~~¿Se empieza en una liga top o se puede subir desde ligas menores?~~ Primero ligas top; ligas menores y ascensos en una fase posterior.
- ~~¿Jugadores reales, ficticios o ambos?~~ Reales al inicio y regens ficticios con el paso de los años. Desde el 23-11-2026, también segundas divisiones reales y leyendas históricas como agentes libres (§8).
- ~~¿Cuánto detalle tiene la visualización de partidas?~~ Primero timeline de eventos; minimapa animado 2D después.
- ~~¿Existe el despido o la carrera es infinita?~~ Despido opcional al crear la carrera, activado por defecto, con ofertas de otros clubes (decidido el 05-12 y el 06-12, [plan 14 §6](docs/plans/14-carrera.md)).
- ~~¿Draft local entre dos personas desde el inicio?~~ No por ahora.
- ~~Stack tecnológico y arquitectura~~ Ver el [ADR 0001](docs/decisions/0001-stack-tecnologico.md).

Otras decisiones:

- Interfaz en español e inglés (i18n) desde el inicio.
- Primer hito jugable: draft rápido completo contra la IA (draft broadcast, serie simulada y resultado).

Abiertas:

- ~~Estilo visual~~ Resuelto: Caja ([ADR 0002](docs/decisions/0002-estilo-visual.md)).
- Detalle de cada sistema: se define en los planes específicos de `docs/plans/`.
