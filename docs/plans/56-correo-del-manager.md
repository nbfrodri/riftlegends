# Plan 56: correo del mánager

- **Estado:** aprobado por el usuario (26-12-2026), con el diseño A y las [decisiones de §7](#7-decisiones-del-usuario-26-12-2026).
- **Fase:** 6. Troceado en #2121–#2124 ([§5](#5-troceado)). Hechos los pasos 1 ([cómo quedó](#hecho-en-2121)), 2 ([cómo quedó](#hecho-en-2122)) y 3 ([cómo quedó](#hecho-en-2123)).
- **Espera a:** nada; #2043 (leer hechos por trozos) y #1620 (ofertas recibidas y peticiones) están hechos.
- **Ya decidido por el usuario (26-12):** una sección «Correo» en la barra lateral, con el número de lo que espera; Noticias cuenta el mundo y Correo lo que va dirigido a ti; cada mensaje dice quién, qué y hasta cuándo, tiene su botón y se guarda; Inicio sigue enseñando los cuatro más urgentes. Las decisiones del [plan 55](55-decisiones-en-las-noticias.md) se responden según quién pregunta, con la misma tarjeta con cifras en los dos sitios.

**Conclusión.** El correo es la lista de avisos de Inicio, entera y con memoria. No hay un segundo sistema: una consulta dice qué espera tu respuesta, e Inicio, la barra lateral y el correo la leen. Lo ya cerrado se rehace desde los hechos de la carrera, sin guardar textos y sin migración.

## Cómo se le explica al jugador

En «Correo» te llega lo que necesita algo de ti: otro club quiere a tu jugador, uno de los tuyos pide renovar, la directiva te reta o te ofrecen otro banquillo. Arriba está lo que espera tu respuesta, con los días que quedan; debajo, lo que solo hay que leer. Cada mensaje enseña una cara, una cifra y un botón. Si no respondes, pasa lo mismo que hoy: la oferta caduca o la petición cuenta como no atendida. El correo nunca para «Continuar».

| Dónde | Qué ve |
| --- | --- |
| Barra lateral | «Correo» debajo de «Inicio», con el número de mensajes que esperan respuesta en un círculo sobre el icono. Sin ninguno, sin número |
| Correo, lo que espera | De menos a más días: quién, qué quiere, la cifra y hasta cuándo |
| Correo, para leer | Lo informativo y lo ya cerrado, con cómo acabó: «Vendido», «Lo atendiste», «Caducó». Lo que no has visto lleva «Nuevo» |
| Mensaje abierto | Quién escribe, la cifra grande, lo justo para decidir y el botón. Si es una decisión, sus tarjetas con cifras |
| Inicio | Los cuatro más urgentes. Al pulsar uno se abre en el correo. Si hay más, lo dice el número de la barra |

## 1. Lista de tests

### Qué espera tu respuesta (`packages/core/career/mail`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | Espera respuesta justo lo que hoy se puede responder: peticiones abiertas, ofertas por los tuyos, contraofertas a las tuyas, ofertas de otros clubes para ti y la decisión abierta cuando no es de prensa ni de afición (fast-check contra las consultas de cada sistema) | Sin club: solo las ofertas para ti |
| E2 | Un asunto es un mensaje: las rondas de una negociación actualizan el suyo; varios clubes por el mismo jugador van en uno, con la oferta más alta y el plazo más corto; las peticiones iguales del mismo día, también, y se cierra cuando se cierran todas | Pagan la cláusula con otra oferta abierta; renuevas a dos de los tres que lo pedían |
| E3 | Una decisión sobre algo que ya tiene mensaje va dentro de él | D6 en la oferta enorme; H1 en la oferta del otro banquillo |
| E4 | Orden: menos días primero; empate, por antigüedad. Sin fecha conocida, al final | «Antes de tu segunda serie» sin fecha de serie |
| E5 | Inicio enseña los cuatro primeros de esa lista y la barra lateral, cuántos son. Los tres sitios dan siempre lo mismo | 0, 4, 5 y 12 mensajes |
| E6 | Consultar el correo no cambia nada: mismos hechos y mismos bytes con y sin abrirlo | Temporada entera |

### Qué queda guardado

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| G1 | Lo cerrado sale de los hechos que lo abren y lo cierran, con su desenlace (fast-check: abiertos + cerrados = todos los asuntos) | Petición retirada; oferta caducada al cerrar la ventana |
| G2 | Cerrar y reabrir la carrera da los mismos mensajes en el mismo orden; rehacer las cachés, también | A mitad de una ventana |
| G3 | Una carrera anterior enseña lo que sus hechos permiten, y nada sale como «Nuevo» | Quinta temporada; un hecho de una versión vieja que ya no se entiende: se salta |
| G4 | Al cambiar de club, los mensajes del club anterior quedan para leer, con su escudo, y ninguno espera respuesta | Despido con una oferta sin responder; vuelves a un club años después |
| G5 | Leer una página cuesta lo mismo el primer año que el décimo: 30 mensajes, buscados por su posición (se cuenta el trabajo, no el tiempo) | Diez temporadas |
| G6 | «Nuevo» se quita al abrir la sección. Sin marca guardada, nada es nuevo | Restaurar una copia: la marca queda por delante de la carrera y se recorta; importar en otro equipo |

### Qué no escribe, y cuánto

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| N1 | Nada de lo que ves pasar al hacerlo tú: la respuesta inmediata de un club, tu propia renovación, un despido tuyo | El agente libre responde otro día: eso sí escribe |
| N2 | Nada que ya cuente Noticias: resultados, premios, fichajes y despidos ajenos, plazas, afición | Un ayudante tuyo se va a otro club: escribe, porque deja un hueco |
| N3 | Un aviso técnico (la copia mensual fallida) sigue solo en Inicio | Con cuatro mensajes urgentes: se ve igual |
| N4 | Los contratos que acaban van en un solo mensaje por temporada, sin quien ya tiene su petición abierta | Todos piden renovar: no sale |
| N5 | Banda (grupo lento, tres clubes, tres temporadas): fuera de las ventanas, como mucho dos mensajes nuevos por semana en el 95 % de las semanas; dentro, como mucho cinco | Club fuerte con varios clubes detrás de sus titulares |

### Textos y pantallas

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| X1 | Los textos solo admiten club, persona, puesto, competición, cifra y fecha. De un jugador o técnico, en tercera persona y sin motivos: «Faker pide renovar» | Repaso de todas las claves ES y EN |
| U1 | A 1280×720 cabe sin scroll de página: semana normal, decisión con tres opciones, buzón lleno, nada pendiente y buzón vacío. La barra lateral, con sus quince secciones, tampoco lo necesita | Nombres más largos; EN; barra plegada; mínimo de la ventana |
| U2 | E2E: Inicio avisa de una oferta, se abre en el correo, se responde en la ficha y el mensaje queda «para leer» con su desenlace; el número baja | Reabrir entre medias |
| U3 | Teclado y lector: la lista dice quién, qué, días y si es nuevo; al responder, el foco pasa al siguiente que espera | Era el último |
| U4 | «Continuar» para en los mismos días con y sin correo | Mensajes sin responder al avanzar |

## 2. Diseño

### De dónde sale cada mensaje

| Quién escribe | Mensaje | Se abre con | Se cierra con | Espera respuesta |
| --- | --- | --- | --- | --- |
| Otro club | Quiere a un jugador tuyo | `market.offerMade` recibida | `market.offerAnswered`, `market.transferred` | Sí |
| Otro club | Pide más por alguien que quieres | `market.offerAnswered` con `counter` | Lo mismo | Sí |
| Otro club | Te ofrece su banquillo | `career.offerReceived` | `career.offerAccepted`, `Declined`, `Expired` | Sí |
| Jugadores | Piden renovar, jugar más o salir; uno por tipo y día | `player.requested` | `player.requestResolved` | Sí |
| Jugador | Un agente libre responde a tu oferta otro día | `market.offerAnswered` | El mismo hecho | Solo si pide más |
| Directiva | Una decisión suya ([plan 55](55-decisiones-en-las-noticias.md)) | `dilemma.opened` | `dilemma.answered`, o `dilemma.settled` si queda sin efecto | Sí |
| Directiva | Objetivo cumplido o fallado | `career.objectiveResolved` | El mismo hecho | No |
| Patrocinador | Una decisión suya | `dilemma.opened` | `dilemma.answered` | Sí |
| Staff | Una decisión suya | `dilemma.opened` | `dilemma.answered` | Sí |
| Staff | Quién acaba contrato, jugadores y staff | Los contratos del estado, desde que empieza el último split | `contract.expired`, agrupados | No |
| Staff | Vuelve con los candidatos que le encargaste buscar, o dice por qué no hay lista ([plan 58](58-busqueda-de-candidatos.md)). Abre la lista en el Mercado | `search.finished` | El mismo hecho | No |
| Staff | Pagan la cláusula de alguien del staff, y su puesto queda vacío | `staff.signed` desde tu club | El mismo hecho | No |

- **Lo que espera** se lee del estado, que ya lo tiene todo: no se abre ningún hecho. Es lo que cuenta la barra lateral.
- **Lo que queda** se lee de los hechos. Un mensaje es el hecho que lo abre y el que lo cierra; el texto lo pone una plantilla de los catálogos ES y EN.
- **Un mensaje sin hecho propio** (quién acaba contrato) cuenta como nuevo desde el primer hecho de ese split.
- **Importancia:** no hay niveles. Lo que espera va arriba, por días; lo demás, por fecha.
- **Una fuente:** las que hoy junta `useHomeAlerts` con las peticiones, las negociaciones y las ofertas para ti pasan a ser esta consulta. Los avisos que no son correo (copia fallida, el semanal de Noticias, plazas de Worlds) siguen en Inicio: la copia fallida, la primera; los demás, detrás de los mensajes y si caben, porque cada uno tiene su pantalla. La ventana «N avisos más» desaparece: el correo hace su papel.

### Hecho en #2121

La consulta es `career.waitingMail` y sale solo del estado. Inicio la lee en lugar de las tres fuentes que juntaba.

- **Inicio:** la copia fallida va primero y los demás avisos, detrás de los mensajes. Hasta el paso 3, «N avisos más» seguía y cada aviso abría lo de siempre; el de varias peticiones iguales abre Plantilla y el de alguien del staff que pide más, las negociaciones del Mercado.
- **Otros banquillos:** un mensaje por club. Antes iban todos en un aviso. Sin club, Inicio ya es la lista de esas ofertas y no las repite. El plazo es el último día para responder, el mismo que en la ventana de ofertas.
- **Empates (E4):** el estado no guarda qué día empezó cada asunto. Con el mismo plazo van primero las negociaciones, después las peticiones y después los banquillos; dentro de cada grupo, en el orden en que llegaron.
- **La decisión abierta** entra desde #2087, si no la pregunta la prensa ni la afición. Al acabar se guarda como los demás: respondida, sin respuesta, sin efecto o con el club que dejaste. Desde #2090 se responde en el propio mensaje.
- **Una petición de un jugador que siguió un año más por falta de relevo** (#1886) va en el mismo aviso si es la única de ese día; si hay varias, cada cosa en el suyo.

### Cómo se lee una carrera larga

Cada temporada deja unos 136.000 hechos (medido en una carrera de cuatro años), y al manager le tocan unas decenas. Recorrerlos al abrir el correo sería caro.

Una tabla caché, `projections_mail`, guarda la posición de los hechos que son mensaje y el club que dirigías. Se escribe al guardar, como `projections_weeks` (#2043), y se rehace con las demás: **sin migración.** Leer una página son 30 posiciones por clave.

| Presupuesto | Valor |
| --- | --- |
| Número de la barra e Inicio | Solo estado, cero hechos leídos |
| Una página de 30 | Como mucho 60 hechos, por posición |
| Tamaño | Unos 10 KB por temporada (estimado) |

### Leído y sin leer

- Una marca por carrera, «visto hasta el hecho N», en los ajustes de la app, junto al idioma. No cambia el juego, así que no va en la carrera ni es un hecho.
- Se pone al abrir la sección. La usan el correo («Nuevo») y Noticias (su aviso semanal, #2044): una sola pieza.
- Sin marca, nada es nuevo. Si se pierde (restablecer ajustes, otro equipo), solo desaparecen etiquetas «Nuevo».
- El número de la barra **no** cuenta lo nuevo, sino lo que espera respuesta. Abrir un mensaje no lo baja; responderlo, sí.

### Hecho en #2122

La consulta es `career.keptMail`: una página de lo que queda para leer, de lo más nuevo a lo más viejo, y desde qué hecho es nuevo cada mensaje de `career.waitingMail`.

- **Cuándo queda un mensaje:** cuando ya no espera nada de lo que lleva dentro. Las ofertas por un jugador van juntas mientras alguna espere, y lo mismo las peticiones iguales del mismo día. Cada una enseña cómo acabó.
- **Tus ofertas:** solo quedan si te pidieron más o si contestan otro día (N1). Si pidieron más y no seguiste, ningún hecho lo cierra: sale como caducada, con la fecha en que lo pidieron. También si después cambias de club, te despiden o esa persona firma en otro sitio: ningún hecho dice si ya había caducado, y un mensaje cerrado no cambia.
- **Al llegar a un club** con negociaciones abiertas, sus ofertas se cuentan en ese momento con los hechos de siempre (`market.offerMade` y `market.offerAnswered`). El mercado entre clubes de la IA no las cuenta (#1619), salvo la que espera la respuesta de un agente libre (#1432). Esa se cuenta otra vez, porque el correo solo sigue las del club desde que llegas.
- **Un final que no se entiende** no arrastra lo que llega en otras temporadas: el asunto viejo se cierra con lo que sí se lee, sin esa parte.
- **Quién acaba contrato:** desde el último split sale del estado, con el equipo de hoy; al irse, de `contract.expired`. Son dos mensajes, uno antes y otro después.
- **La fecha** de cada mensaje es el día en que está la carrera, también en los días de mercado antes de enero (`career.dayReached`, #1741).
- **La caché:** `projections_mail` tiene una fila por mensaje cerrado, con el club y las posiciones de sus hechos. Lo que sigue abierto va en el contexto de las proyecciones. Es la versión 10, sin migración.
- **El límite de 60 hechos** corta la página antes de 30 mensajes si alguno lleva muchos. Un mensaje solo siempre cabe.
- **Nuevo:** un mensaje es nuevo por lo último que no hiciste tú. Rechazar una oferta no lo marca; que caduque, sí.
- **La marca:** Noticias y Correo usan la misma pieza (`seen-marks.ts`), cada uno con su valor. Con uno solo, abrir Noticias quitaría los «Nuevo» del correo. Al abrir una carrera restaurada, la del correo se recorta. La pone la pantalla, en el paso 3.
- **La búsqueda de candidatos** no está: `search.finished` aún no existe y su mensaje lo añade #2117.

### Hecho en #2123

La pantalla está en `renderer/careers/mail`: `waiting-letters.ts` y `kept-letters.ts` dicen qué cuenta cada mensaje, y el resto lo dibuja igual sea cual sea.

- **Abierto:** el más urgente o, sin nada pendiente, el último para leer. El elegido va en la dirección, así que se conserva al volver, también si es de una página anterior. Su fila se ve entera en la lista.
- **Varias ofertas cerradas:** cada club lleva su importe y su marca. El mensaje solo dice un desenlace si se le vendió o si todas acabaron igual.
- **Inicio** dice lo que pide un jugador con las mismas palabras que el correo.
- **Dónde se responde:** la ficha en «Contrato», los contratos de Plantilla si piden varios, las negociaciones si es del staff y las ofertas de otros clubes. Con varias ofertas por un jugador, el mensaje las enseña y la ficha abre la más alta.
- **Al responder** se abre el siguiente que espera, con el foco en su fila; sin ninguno, en el título.
- **«Nuevo»** dura hasta salir de la sección. La marca se pone al abrirla.
- **«Ver anteriores»** pide otra página.
- **Lo que es para leer** tiene un botón para saber más: la ficha, el club, la competición, el staff o los contratos.

### Qué cuenta cada pantalla

| | Correo | Mercado > Negociaciones (#1887) | Ficha > Contrato (#1620) | Noticias |
| --- | --- | --- | --- | --- |
| Para qué | Enterarte y no perder un plazo | Comparar lo que tienes en marcha | Responder | Saber qué pasa en el mundo |
| Enseña | Quién, qué, una cifra y hasta cuándo | Todas las negociaciones, también las que esperan al otro: ronda, coste y dinero reservado | El desglose y el formulario | Fichajes hechos, tuyos y ajenos |
| Se responde aquí | Las decisiones. Lo demás abre su ficha o la oferta | No: abre la ficha | Sí | Prensa y afición |
| Guarda | Siempre | Solo esta ventana | No | Por semanas |

La parada «Algo te toca» (#1743) enseña las filas de esta misma consulta que vencen ese día.

### Decisiones del plan 55

La situación gana un campo con quién pregunta. De él sale el sitio: **prensa y afición, a Noticias; el resto, al correo.** El reparto de las 48 está en el [plan 55](55-decisiones-en-las-noticias.md#dónde-se-responde-cada-una): 23 al correo (13 de las 21 de la Fase 6) y 25 a Noticias (8).

- La tarjeta es un solo componente. En el correo llena el mensaje abierto.
- El suceso y el desenlace siguen siendo noticia en los dos casos. En el correo, el mensaje cerrado dice qué elegiste.
- Los clubes de la IA no tienen correo.

### Cambiar de club

El correo no añade reglas: hoy las peticiones se retiran sin castigo y las demás ofertas para ti caducan. Lo del club que dejas se cierra ese día, «Cambiaste de club», aunque su negociación siga sin ti. Los mensajes viejos se siguen leyendo, con el escudo del club que dirigías.

### Personas reales

Los mensajes son avisos cortos en tercera persona, no cartas. Un jugador o técnico real sale como sujeto de un hecho («Oner pide jugar más»), nunca con una frase, un motivo o su vida privada. Los managers inventados y la directiva tampoco firman textos: el mismo formato para todos es más corto y evita dudas.

### Lo que toca de otros planes

| Plan | Qué cambia |
| --- | --- |
| [14](14-carrera.md) | I2: sin la ventana «N avisos más»; un aviso abre su mensaje. Hecho en el paso 3 |
| [17](17-mercado.md) y [17, decisiones](17-decisiones-de-jugadores.md) | Las peticiones salen en Correo y, si son de las cuatro más urgentes, en Inicio |
| [22](22-noticias-y-rumores.md) | La marca de «visto» es la misma |
| [29](29-staff-contratacion.md) | Sus dos avisos de Inicio (A5 y contratos que acaban) son mensajes |
| [55](55-decisiones-en-las-noticias.md) | Dónde se responde cada decisión. Ya corregido |
| [58](58-busqueda-de-candidatos.md) | Quien vuelve de una búsqueda escribe un mensaje para leer. Hecho en #2118 |

## 3. Cuánto escribe

**Estimado:** de 10 a 20 mensajes por temporada, casi todos en la pretemporada y entre splits. La mayoría de las semanas, ninguno.

| Mensaje | Por temporada | De dónde sale la cifra |
| --- | --- | --- |
| Piden renovar | 1 o 2 (de 2 a 5 jugadores **el mismo día**) | Medido |
| Otro club quiere a uno de los tuyos | 0 a 2 | Medido |
| Otro banquillo | 0 a 3 | Tope del código ([plan 14](14-carrera.md)), sin las vacantes |
| Piden jugar más o salir | 0 a 2 | Estimado: el manager de la medida no hace nada |
| Respuestas a tus ofertas | 0 a 6 | Estimado: depende de cuánto fiches |
| Objetivos | 3 o 4 | Uno por split y el de la temporada |
| Decisiones | 1 a 3 en la Fase 6 | [Plan 55](55-decisiones-en-las-noticias.md#cuenta-previa), 13 de 21 |
| Búsquedas de candidatos | Las que encargues | [Plan 58](58-busqueda-de-candidatos.md); no están en la suma |
| Contratos que acaban y staff que se va | 1 a 3 | Reglas del [plan 29](29-staff-contratacion.md) |

La medida son tres temporadas de mercado de G2 Esports, Dplus Kia, HANJIN BRION y T1 con el mercado de la IA y un manager que no actúa: poca muestra, sin partidos y con las semillas elegidas a mano. El paso 4 la repite con temporadas jugadas.

Dos consecuencias en el diseño: las peticiones iguales del mismo día van en un mensaje (E2), porque si no cinco avisos iguales taparían los demás; y la pantalla tiene que verse bien **sin nada pendiente**, que será lo normal.

## 4. Pantalla

**Elegida por el usuario (26-12): A.** Se compararon tres direcciones con capturas de la app a 1280×720 (semana normal, decisión, buzón lleno, nada pendiente y vacío). El buzón vacío, la barra e Inicio son iguales en las tres.

| | Idea | Va bien si | Coste |
| --- | --- | --- | --- |
| **A. Portada y dos bandejas** | El mensaje abierto, grande a la izquierda; a la derecha, lo que espera y, aparte, lo que es para leer | Quieres ver todo a la vez, con la misma lectura que Noticias | La que menos arriesga |
| **B. Cara a cara** | Un mensaje llena la pantalla; los demás, una fila de caras debajo | Quieres vivir cada oferta como una escena | Lo de leer queda detrás de una pestaña |
| **C. Cuenta atrás** | Lo que espera son columnas ordenadas por fecha; la elegida se abre | Lo importante es el plazo | Sin nada pendiente, que es lo normal, pierde su idea; una decisión pierde las caras para caber |

## 5. Troceado

| Paso | Issue | Tests | Depende de |
| --- | --- | --- | --- |
| 1 | #2121 `feat(career): one list of what waits for the manager` | E1, E2, E4–E6, N1–N3, X1 | — |
| 2 | #2122 `feat(career): keep the manager's mail from the career's facts` | G1–G6, N4 | 1, #2043 |
| 3 | #2123 `feat(desktop): mail screen, its count and the Home notices` | U1–U4, X1 | 2 |
| 4 | #2124 `test(calibration): how many messages a season brings` | N5 | 2 |

La decisión abierta entra en la lista con el paso 1 o con #2087, el que llegue después. E3 se cierra en #2091 y #2092, que traen D6 y H1 y dependen del paso 1; la decisión de U1, en #2090. El mensaje de una búsqueda lo añade quien llegue después, el paso 2 o #2117. El paso 3 crea `docs/guia/correo.md`.

**Orden con lo ya abierto:** paso 1, ya; #2043 → paso 2 → paso 3 → #2090. En paralelo, #2044 (usa la misma marca: quien llegue antes la crea), #1887 (no depende) y #1743 (tras el paso 1). #2084–#2089 no esperan al correo.

### Cambios en los issues del plan 55

Hechos el 26-12 en #2087 y #2089–#2095. El campo de #2084 va en su rama.

| Issue | Cambio en su texto |
| --- | --- |
| #2084 | En curso. Cada situación lleva quién pregunta: `board`, `sponsor`, `staff`, `player`, `club`, `press` o `fans`. Si ya no llega, va en #2087 |
| #2087 | R6: «la persona o el club de la **pregunta**». S7: verla es tener su aviso en Inicio, su mensaje en Correo o su noticia. La consulta de la decisión abierta dice quién pregunta |
| #2088 | Sin cambios |
| #2089 | D1, D2 y D5 las pregunta la directiva: **se responden en Correo** |
| #2090 | Título: `feat(desktop): answer a dilemma in the news or the mail, with its promises`. Una tarjeta para los dos sitios; el aviso de una del correo es su mensaje, y el de una de prensa o afición, el semanal de Noticias. U2 se hace con una de cada. Depende también del paso 3. El diseño ya está elegido: tarjetas con cifras |
| #2091 | C1, D3, D4, D6 y D7 se responden en Correo. D6, dentro del mensaje de la oferta (E3) |
| #2092 | A4, A7, A8, A9 y H3, en Noticias. B2, E4 y H1, en Correo; H1, dentro del mensaje de la oferta (E3) |
| #2093 | B1, B3 y B4 se responden en Noticias. Sin más cambios |
| #2094 | G1 y G3 se responden en Correo |
| #2095 | Los clubes de la IA no tienen correo. Lo que se lee de ellos sigue en Noticias |

Los de la Fase 7 y la 8 (#2099–#2105) siguen la misma tabla; su texto se cambia al cogerlos.

## 6. Riesgos y repaso

| Riesgo | Mitigación |
| --- | --- |
| Parece una oficina | Caras, una cifra y un botón. Sin asuntos, carpetas, borrar, archivar ni buscar |
| Lo mismo contado en tres sitios | La [tabla de arriba](#qué-cuenta-cada-pantalla) y N1, N2 |
| La barra lateral no cabe con quince | Filas de 29 px a 720 px de alto (hoy, 31); lo comprueba U1 |
| Un hecho de mensaje se añade y nadie lo apunta en la caché | G1 compara con el estado; subir la versión de las cachés las rehace |

**Repaso como adversario: qué se quitó.**

| Idea | Por qué fuera |
| --- | --- |
| Guardar los mensajes en la carrera | Los hechos ya los tienen. Pedía migración y podía contradecirlos |
| Leído por mensaje | Una marca por carrera basta, y Noticias la necesita igual |
| Borrar, archivar, fijar, buscar, filtrar por remitente | Con este volumen no hacen falta |
| Niveles de importancia | El plazo ya ordena |
| Responder a una oferta dentro del correo | Repetiría el formulario y el desglose de la ficha |
| Parar «Continuar» por un mensaje | Las paradas ya paran por lo que lo merece |

**Lo que queda dudoso:** la fecha de una decisión que vence «antes de tu segunda serie» no existe hasta que hay calendario; mientras tanto dice el plazo con palabras y va al final (E4).

## 7. Decisiones del usuario (26-12-2026)

| # | Pregunta | Decisión |
| --- | --- | --- |
| 1 | ¿Qué diseño? | **A, mensaje y lista.** Enseña a la vez lo que espera y lo que no, y se lee como la portada de Noticias |
| 2 | ¿Dónde se ven «Tus promesas», si nacen en los dos sitios? | **En Noticias.** El mensaje cerrado del correo dice qué elegiste |
| 3 | Un agente libre responde a tu oferta días después. ¿Te escribe? | **Sí.** Es la única respuesta que no ves en el momento |
| 4 | ¿Qué cuenta el número de la barra, y dónde se responde una oferta? | **Lo que espera respuesta,** no lo que falta por leer. Las ofertas se responden en la ficha del jugador |
