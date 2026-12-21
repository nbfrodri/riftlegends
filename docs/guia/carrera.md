# Carrera y directiva

Plan: [14, carrera](../plans/14-carrera.md). Decisiones: [índice](../decisions/README.md#producto-y-alcance).

**En resumen:** eres el manager de un equipo real. Juegas su temporada día a día con «Continuar», que para cuando pasa algo tuyo. La directiva te pone objetivos según el puesto de tu equipo en su liga.

## Empezar

1. **Menú principal > Carrera > Nueva:** eliges el equipo y ves lo que espera su directiva. Cuanto mejor es el equipo, más exige. «Siguiente» pasa a los ajustes.
2. **Ajustes de la carrera:** el nombre (si lo dejas vacío, «Equipo Año»), **Ironman** (No por defecto; ver [copias](copias.md#ironman)) y **Despido y cambios de club** (Sí por defecto; ver [abajo](#despido-y-ofertas-próximamente)). Quedan fijos durante toda la carrera. «Volver» lleva al equipo sin perder lo elegido y «Empezar» crea la carrera.
3. No hay dificultad que elegir: la IA de cada rival sale de su coach (ver [draft](draft.md#cómo-piensa-la-ia)).

## Objetivos de la directiva

Se fijan por el puesto del equipo en su liga (de 1 a N equipos), sin azar. Hay un objetivo por cada split y, para los mejores, uno de temporada.

| Puesto en su liga | En cada split | En la temporada |
| --- | --- | --- |
| Primer cuarto | Llegar a la final | Clasificarse para Worlds |
| Segundo cuarto | Acabar entre los cuatro primeros | Clasificarse para MSI o Worlds |
| Resto, con plaza de playoffs | Llegar a los playoffs | Ninguno |
| Resto | No acabar último | Ninguno |

**Ejemplo:** en la LCK (10 equipos), del 1.º al 3.º están en el primer cuarto y el 4.º y el 5.º, en el segundo. Con un equipo del primer cuarto la directiva dice: «La directiva espera llegar a la final en todos los splits y clasificarse para Worlds».

- **Puesto en el split:** va delante quien llegó más lejos; en la misma fase, su puesto en ella.
- **Clasificación:** cumplido al conseguir plaza; no cumplido cuando tu liga ya repartió todas las plazas.
- **Consecuencias:** por ahora solo hay veredicto (Cumplido o No cumplido) en la reunión y en Inicio. Por ahora no hay despido (llega con la opción de abajo). El presupuesto llegará con las finanzas (plan 30).

## Despido y ofertas (próximamente)

En camino (plan 14, §6, #1059). Al crear la carrera, en «Ajustes de la carrera», eliges «Despido y cambios de club», **activado por defecto**; no se cambia después. Ya se guarda con la carrera. El despido necesita una temporada anterior, así que no llega hasta la segunda temporada; desde #1429 la segunda temporada ya se juega. Si te despiden, por ahora «Continuar» se desactiva y dice por qué («La directiva te ha despedido.»). Las ofertas de pretemporada ya llegan y se guardan con la carrera (#1101), pero todavía no se ven: su pantalla llega con #1104.

- **Confianza de la directiva:** un medidor en Inicio. Sube con cada objetivo cumplido y baja con cada incumplido. A cero, te despiden. Solo llega a cero con un fallo grave (todos los objetivos de una temporada) o repetido (más de la mitad dos temporadas seguidas). No hay despido en tu primera temporada ni en la primera con un club nuevo.
- **Ofertas:** llegan sobre todo en la pretemporada, tengas club o no, de cualquier liga y región, y mejores cuanto mayor sea tu reputación. A mitad de temporada solo llegan de clubes que acaban de despedir a su manager. En otra región, el idioma de trabajo cuenta. Con club, puedes ignorarlas.
- **Cambiar de club:** al aceptar una oferta, las demás caducan y la carrera sigue con el club nuevo: mismo fichero, fecha y palmarés. A mitad de temporada sigues su temporada desde ese día, y su directiva solo te pide lo que queda por decidir. Si llegas con un split empezado, su objetivo sale en la lista: cumplirlo sube la confianza y fallarlo no la baja. Lo mismo vale para el objetivo de clasificarse si la liga del club ya había empezado. Es una directiva nueva: lo que hiciste con el club anterior no cuenta para su confianza.
- **Despedido sin ofertas:** esperas hasta el inicio de la próxima temporada, y «Continuar» se para en cada oferta. Si entonces no tienes club, la carrera termina y queda en solo lectura.
- **Reputación:** de 0 a 10.000; pesan tus puestos de las últimas 3 temporadas (40 %), tus títulos e internacionales (30 %) y el nivel de la liga donde los lograste (30 %).
- **Tu trayectoria:** la ficha del manager, que no tiene atributos propios (las mejoras vienen del staff). Una página con tus clubes y fechas, resultados por temporada, trofeos, despidos y reputación.
- **Sin la opción:** los veredictos solo informan, como ahora. Las carreras anteriores abren sin despido y pueden activarlo una vez.

## Avanzar con «Continuar»

El botón está bajo la fecha, en la barra lateral, y se ve en toda la carrera. Avanza hasta la siguiente parada:

| Parada | Qué abre |
| --- | --- |
| Sorteo | La ceremonia del sorteo |
| Reunión de la directiva | Los objetivos (al empezar) o el veredicto («Objetivo cumplido: top 4 en la LCK Cup. Acabasteis terceros») |
| Tu serie | La previa |
| Fin de la temporada | El resumen: «Objetivos cumplidos: 2 de 4» |

En el fin de la temporada, «Continuar» pasa a la **pretemporada del año siguiente**: la nueva temporada con los mismos formatos y equipos, sin partidos jugados, y la reunión con sus objetivos, que se fijan otra vez por el puesto del equipo en su liga. Las plantillas siguen igual hasta que lleguen el mercado y la offseason. Lo jugado en la temporada anterior se conserva.

Tu serie para el día en su sitio: las series de ese día que van detrás de la tuya no se juegan hasta que juegues la tuya o la delegues; el siguiente «Continuar» las juega.

Mientras avanza, el botón dice «Parar». Si no se puede avanzar, dice por qué («Tu serie contra T1 está pendiente»).

Debajo de «Continuar» está «Un día»: juega solo las series del día de la fecha y para, aunque no pase nada. Si ese día toca tu serie, para en ella y abre su previa, como «Continuar». Si toca un sorteo, abre su ceremonia y, al cerrarla, para sin jugar el día. Está desactivado por los mismos motivos y mientras avanza.

## Tu serie

Antes de cada serie eliges:

| Opción | Qué pasa |
| --- | --- |
| Jugar | Haces tú el draft, los roles y el plan de partida, y ves la partida |
| Delegar | La juega tu coach, con su personalidad y su nivel, como un equipo de la IA |

En **Ajustes > Partida**, «Al llegar tu serie» puede ser «Parar» (por defecto) o «Simular» (siempre delega). Una serie empezada no se abandona.

En camino: la previa con la forma de los dos equipos y el cara a cara (#816) y las reuniones de la directiva (#817).

## Qué ves en pantalla

| Dónde | Qué |
| --- | --- |
| Barra lateral | Escudo, nombre del equipo, fecha del juego, «Continuar» y «Un día». Inicio, Calendario, [Plantilla](plantilla.md), Mercado, Competición, Campeones y Base de datos. Entrenamiento, Noticias e Historial, «Próximamente» |
| Inicio | Próxima serie (clic para ver al rival), objetivos con su estado y puesto, últimas 5 series y tu clasificación |
| Fin de temporada | El resumen de objetivos; «Continuar» abre la pretemporada del año siguiente |

Siguiente: [competición](competicion.md) y [copias y guardado](copias.md).
