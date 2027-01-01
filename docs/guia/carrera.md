# Carrera y directiva

Plan: [14, carrera](../plans/14-carrera.md). Decisiones: [índice](../decisions/README.md#producto-y-alcance).

**En resumen:** eres el manager de un equipo real. Juegas su temporada día a día con «Continuar», que para cuando pasa algo tuyo. La directiva te pone objetivos según el puesto de tu equipo en su liga.

## Empezar

1. **Menú principal > Carrera > Nueva:** eliges el club. Arriba está su liga en escalera, con el puesto de cada club en el mundo y lo que pide su directiva: cuanto mejor es el club, más exige. Debajo ves el club elegido: sus cinco titulares con su nivel, los suplentes, el staff y el dinero que tendrás para fichar y para sueldos el primer día. «Comparar» lo pone cara a cara con otro, también de otra liga, y «Elegir este club» te cambia a ese. Lo marcado con * es una estimación. «Siguiente» pasa a los ajustes.
2. **Ajustes de la carrera:** el nombre (si lo dejas vacío, «Equipo Año»), **Ironman** (No por defecto; ver [copias](copias.md#ironman)) y **Despido y cambios de club** (Sí por defecto; ver [abajo](#despido-y-ofertas)). Quedan fijos durante toda la carrera. «Volver» lleva al equipo sin perder lo elegido y «Empezar» crea la carrera.
3. No hay dificultad que elegir: la IA de cada rival sale de su coach (ver [draft](draft.md#cómo-piensa-la-ia)).

## Mi club

Pulsa **Mi club** bajo Correo, el escudo o el nombre de tu equipo para ver su ficha. **Volver** te devuelve a la pantalla anterior. Si cambias de club, el acceso sigue al nuevo. Mientras estés sin equipo, desaparece.

## Objetivos de la directiva

Se fijan por el puesto del equipo en su liga (de 1 a N equipos), sin azar. El primer año es el de su fuerza; después, el de su [afición](finanzas.md#afición-y-prestigio), que sube o baja como mucho dos puestos al año. Hay un objetivo por cada split y, para los mejores, uno de temporada.

| Puesto en su liga | En cada split | En la temporada |
| --- | --- | --- |
| 1.º | Llegar a la final | Clasificarse para Worlds |
| 2.º y 3.º (y 4.º en la LPL) | Acabar entre los cuatro primeros | Clasificarse para Worlds si su puesto entra en las plazas de su liga; en el último que entra, para MSI o Worlds |
| Resto de la mitad alta | Acabar entre los seis primeros, o llegar a los playoffs si caben menos de seis | Ninguno |
| Los demás que caben en los playoffs | Llegar a los playoffs | Ninguno |
| Resto | No acabar último | Ninguno |

**Ejemplo:** en la LCK (10 equipos, 6 en playoffs y 3 plazas fijas para Worlds), al 1.º se le pide la final en los 3 splits y Worlds; al 2.º, top 4 y Worlds; al 3.º, top 4 y MSI o Worlds; al 4.º y al 5.º, top 6; al 6.º, playoffs, y a los demás, no acabar últimos.

Una carrera guardada antes de esta tabla conserva los objetivos de la temporada en juego y la estrena en la siguiente.

- **Puesto en el split:** va delante quien llegó más lejos; en la misma fase, su puesto en ella.
- **Clasificación:** cumplido al conseguir plaza; no cumplido cuando tu liga ya repartió todas las plazas.
- En la reunión y en Inicio ves si cumpliste cada objetivo. Con «Despido y cambios de club» activado, cada veredicto también puede decidir si sigues en el cargo.

## Despido y ofertas

La opción «Despido y cambios de club» está activada por defecto al crear la carrera.

- **Confianza de la directiva.** La directiva revisa su confianza tras cada veredicto, también a mitad de temporada. Si llega a cero, te despide. Tu primer año con cada club está protegido y tampoco cuenta en tu contra después. En Inicio ves la confianza (alta, media o baja, con su porcentaje) y cuánto la movió cada temporada que cuenta. Ejemplo: «2025: 1 de 3 objetivos», con una flecha roja y un 63: perdiste 63 puntos.
- **Cuenta lo cerca que te quedaste.** Un fallo a un solo puesto o a una sola ronda de playoffs es «por poco» y cuenta como medio. Ser campeón suma más que cumplir sin más. Clasificarse es sí o no, y acabar último siempre es un fallo entero. La reunión lo dice bajo cada objetivo, «A un puesto», «A una ronda» o «Campeones», con lo que movió la confianza. Con la confianza llena, ni un título la sube: «Confianza sin cambios».
- **Cuenta lo que queda.** Un objetivo pendiente aún se puede cumplir, así que el primer fallo pesa poco. Ejemplo con tres objetivos fallados de lejos: la confianza baja al 94 %, después al 37 % y, con el último, a cero. Cumplir uno nunca la baja y fallarlo nunca la sube. Un split al que tu club ya no llega deja de contar como pendiente desde que se sabe, y el aviso de peligro lo tiene en cuenta.
- **Fallo grave.** Si incumples todos los objetivos de la temporada, dos o más y ninguno por poco, te despiden.
- **Fallo repetido.** Si incumpliste más de la mitad de los objetivos el año anterior y este también, te despiden en cuanto lo que queda ya no puede arreglarlo: con tres objetivos, al segundo fallo de lejos. Un fallo aislado nunca basta.
- **Vacantes a mitad de temporada.** Las directivas de los demás clubes aplican las mismas reglas. Si despiden a su manager y tu reputación alcanza el nivel del club, puedes recibir una oferta ese mismo día. Si ya tienes una oferta de ese club, no se duplica.
- **Relevos.** Un club sin manager contrata a otro: el de mejor reputación de los que están sin club o, si ninguno da el nivel, uno nuevo. Si te ha hecho una oferta, espera a tu respuesta o a que caduque. Lo mismo hace tu antiguo club cuando te vas. Sus objetivos y su staff no cambian. Inicio te avisa de los despidos y relevos de tu liga y de tus antiguos clubes hasta que juegas tu siguiente serie o cambia la temporada.
- **El manager de cada club.** La ficha de un club muestra quién lo dirige, desde cuándo, su reputación y su perfil; pasa el ratón por el perfil para ver qué significa. «Ver trayectoria» abre sus clubes, resultados, trofeos y despidos.
  - **Comprador:** ficha aunque no tenga hueco y mira menos el precio. Si un titular pide irse, lo pone en venta.
  - **Cantera:** prefiere jóvenes con margen, al fichar y al renovar.
  - **Ganar ya:** busca nivel actual y veteranos, con contratos cortos.
  - **Ahorrador:** renueva barato, deja ir a los caros y guarda dinero.
  - **Estable:** decide por lo que más necesita el equipo.
- **La directiva de cada club.** Junto a su manager ves si confía en él (alta, media o baja), con los mismos cortes que la tuya. **«En peligro»** quiere decir que otra temporada con más de la mitad de los objetivos sin cumplir supone su despido, así que ahí puede quedar un puesto libre. Cuando basta con un fallo más, el detalle dice «Si falla el próximo objetivo, lo puede despedir». Una confianza baja sin ese aviso es la de un club que falló el año pasado y ya ha salvado este. «Primer año» es un manager recién llegado: no lo despiden esta temporada. El detalle, al pasar el ratón o con el teclado: cada objetivo que cuenta y si se cumplió. Ejemplo: 1 de 3 cumplidos, sin ningún fallo por poco, deja la confianza en el 37 % y al manager en peligro.
- **Ofertas:** llegan sobre todo en la pretemporada, tengas club o no, de cualquier liga y región, y mejores cuanto mayor sea tu reputación. Cada una dice el nivel del club en su liga, cuánto confía en su manager actual (o si acaba de despedirlo), si su idioma de trabajo es nuevo para ti y el último día para responder. En la pretemporada, un club con el manager en peligro tiene el doble de peso en el sorteo de ofertas. Aceptes la que aceptes, su directiva empieza con toda la confianza en ti. Aceptar y rechazar te explican antes qué pasa. Con club, puedes ignorarlas: Inicio te avisa.
- **Cambiar de club:** al aceptar una oferta, las demás caducan y la carrera sigue con el club nuevo: mismo fichero, fecha y palmarés. A mitad de temporada sigues su temporada desde ese día, y su directiva solo te pide lo que queda por decidir. Si ya estaba todo decidido, te lo dice en la reunión y tendrás objetivos nuevos la temporada siguiente. Si tienes una serie pendiente, juégala antes de aceptar. Si llegas con un split empezado, su objetivo sale en la lista: cumplirlo sube la confianza y fallarlo no la baja. Lo mismo vale para el objetivo de clasificarse si la liga del club ya había empezado. Es una directiva nueva: lo que hiciste con el club anterior no cuenta para su confianza.
- **Despedido sin ofertas:** esperas hasta el inicio de la próxima temporada, y «Continuar» se para en cada oferta y no sigue hasta que respondas a todas. Mientras tanto, la temporada sigue sin ti. Cuanto más esperas, más modestos son los clubes que te llaman. Las últimas ofertas son las de la pretemporada: si las rechazas todas o no llega ninguna, la carrera termina. Al abrirla ves su resumen y tus clubes, y puedes consultar todas sus pantallas.
- **Reputación:** de 0 a 10.000; pesan tus puestos de las últimas 3 temporadas (40 %), tus títulos e internacionales (30 %) y el nivel de la liga donde los lograste (30 %). La ves con sus tres partes en las ofertas, durante la espera y en «Tu trayectoria».
- **Tu trayectoria:** la ficha del manager, que no tiene atributos propios (las mejoras vienen del staff). Una página con tus clubes y fechas, resultados por temporada, trofeos, despidos y reputación.
- **Sin la opción**, los veredictos solo informan. Nadie pierde su puesto y no recibes ofertas. Las carreras anteriores a la opción abren sin despido y pueden activarlo una vez, en Inicio; no se puede deshacer.

## Avanzar con «Continuar»

El botón está bajo la fecha, en la barra lateral, y se ve en toda la carrera. Avanza hasta la siguiente parada:

| Parada | Qué abre |
| --- | --- |
| Sorteo | La ceremonia del sorteo |
| Reunión de la directiva | Los objetivos y el [presupuesto](finanzas.md) (al empezar la temporada o llegar a un club) o el veredicto («Objetivo cumplido: top 4 en la LCK Cup. Acabasteis terceros»), con si sigues en el cargo |
| Plaza en Worlds para tu liga | Al acabar el MSI, las dos ligas que ganan [una plaza más](competicion.md#plazas-internacionales) |
| Mercado | [Lo que hay que saber ese día](mercado.md#cuando-para-continuar): abre tu ventana, te llega una oferta o una respuesta, es el último día para contestar o cierra con algo a medias |
| Tu serie | La previa, con la forma de los dos equipos y el cara a cara |
| Ofertas, solo sin equipo | La lista de ofertas; hay que responder a todas para seguir |
| Fin de la temporada | El resumen: «Objetivos cumplidos: 2 de 4» |
| Fin de la carrera | El resumen y tus clubes; «Continuar» queda desactivado |

En el fin de la temporada, «Continuar» pasa a la **pretemporada del año siguiente**: la nueva temporada con los mismos formatos y equipos, sin partidos jugados. Empieza a mediados de noviembre, cuando abre el mercado, y hasta la primera serie «Continuar» pasa por los días de mercado. Se abre la reunión con sus objetivos, que se fijan otra vez por el puesto del equipo en su liga, que puede haber cambiado con sus resultados. Las plantillas cambian: acaban contratos y los clubes fichan (ver [mercado](mercado.md)). Los jugadores tienen un año más: los jóvenes mejoran y los veteranos pierden mecánicas, pero ganan experiencia. Su nivel, su valor y lo que piden cambian con ello. Lo jugado en la temporada anterior se conserva.

Tu serie para el día en su sitio: las series de ese día que van detrás de la tuya no se juegan hasta que juegues la tuya o la delegues; el siguiente «Continuar» las juega.

Mientras avanza, el botón dice «Parar». Si no se puede avanzar, dice por qué («Tu serie contra T1 está pendiente»).

Debajo de «Continuar» está «Un día»: avanza un solo día, con series o de mercado, y para, aunque no pase nada. Si ese día toca tu serie, para en ella y abre su previa, como «Continuar». Si toca un sorteo, abre su ceremonia y, al cerrarla, para sin jugar el día. Está desactivado por los mismos motivos y mientras avanza.

## Tu serie

Antes de cada serie eliges:

| Opción | Qué pasa |
| --- | --- |
| Jugar el draft | Haces tú el draft, los roles y el plan de partida, y ves la partida. Puedes [dejar el draft a tu coach](draft.md#tu-coach-ayuda-o-draft-en-sus-manos) y recuperarlo cuando quieras |
| Que lo juegue el coach | La juega tu coach, con su personalidad y su nivel, como un equipo de la IA |

En la previa ves la personalidad y el nivel del coach rival. En playoffs, finales y torneos internacionales, compara quién tiene más y menos Experiencia en cada equipo.

La previa dice también tu [probabilidad de ganar la serie](draft.md#probabilidad-de-victoria), según tu analista. No hace falta esperar a que termine de calcularse.

En **Ajustes > Partida**, «Al llegar tu serie» puede ser «Parar» (por defecto) o «Simular» (siempre delega). Una serie empezada no se abandona, pero puedes dejarla a medias:

- **Ajustes:** «Volver» te deja en el mismo paso. Si estabas viendo la partida, sigue en el mismo segundo y en pausa.
- **Menú principal:** te pregunta antes y dice por dónde seguirás, por ejemplo «Seguirás en el draft del mapa 2». La serie ya está guardada. Si estabas viendo la partida, ese mapa empieza de nuevo con el mismo resultado.
- **Al acabar la serie,** la barra lateral queda libre: ve a cualquier sección o pulsa «Continuar», sin pasar por «Volver a Inicio». Si la directiva tiene algo que decirte, la reunión sale igual.
- **Más sitio para la serie:** la barra lateral se contrae sola mientras la juegas o la ves, y al salir vuelve a como la tenías. Si la abres a mano (el botón o Alt+B), se queda abierta hasta que acabe esa serie.

## Qué ves en pantalla

| Dónde | Qué |
| --- | --- |
| Barra lateral | Escudo, nombre del equipo, fecha del juego, «Continuar» y «Un día». Inicio, [Correo](correo.md) con el número de lo que espera tu respuesta, Calendario, [Plantilla](plantilla.md), [Staff](staff.md#quién-ocupa-cada-puesto), [Mercado](mercado.md), [Finanzas](finanzas.md), [Competición](competicion.md), [Ranking](ranking.md), Campeones, Base de datos, Tu trayectoria, [Noticias](noticias.md) e [Historial](historial.md). Entrenamiento, «Próximamente» |
| Inicio | Arriba, tu próxima serie: los dos equipos, sus titulares, su puesto en la liga y en el mundo y sus últimas 5 series, con la más reciente primero (clic en el rival para verlo, o en una serie para ver su resultado). Debajo, los avisos: fallos, lo que espera tu respuesta (ofertas y peticiones, primero lo que caduca antes), plazas de Worlds que ganan otras ligas y cambios de manager. Salen los cuatro primeros; un aviso de algo que espera tu respuesta abre su mensaje en [Correo](correo.md), que guarda el resto. Abajo, la directiva (confianza, dinero y objetivos), tu tabla o cuadro y el ranking mundial |
| Inicio, tu tabla | Sobre las filas, si tu equipo está «Dentro por ahora», «Fuera por ahora» o en play-in, y cuántas plazas hay. «Clasificado» y «Eliminado» solo salen cuando ningún resultado puede cambiarlo; si depende de un empate sin resolver, sigue «por ahora». Una línea más clara marca en la tabla dónde acaban las plazas |
| Inicio, tu cuadro | En una eliminatoria, tus cruces con su marcador, el siguiente rival (o «Por decidir») y adónde vas si ganas y si pierdes. Al acabar, hasta dónde llegaste, hasta tu siguiente serie de liga. Pulsa un resultado para abrir la serie, o «Ver cuadro» |
| Inicio, sin equipo | Quién te despidió y por qué, qué falta para seguir, tu reputación y tus clubes |
| Tu trayectoria | Cada temporada con su club, fechas, puestos, objetivos y trofeos; al lado, tu reputación y los totales |
| Fin de temporada | El resumen de objetivos; «Continuar» abre la pretemporada del año siguiente |

Siguiente: [competición](competicion.md) y [copias y guardado](copias.md).
