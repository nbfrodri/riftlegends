# Carrera y directiva

Plan: [14, carrera](../plans/14-carrera.md). Decisiones: [índice](../decisions/README.md#producto-y-alcance).

**En resumen:** eres el manager de un equipo real. Juegas su temporada día a día con «Continuar», que para cuando pasa algo tuyo. La directiva te pone objetivos según el puesto de tu equipo en su liga.

## Empezar

1. **Menú principal > Carrera > Nueva:** nombre, contenido (Real o Ficticio), equipo e ironman (ver [copias](copias.md)).
2. Al elegir equipo ves lo que espera su directiva. Cuanto mejor es el equipo, más exige.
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

En camino (plan 14, §6, #1059). Al crear la carrera hay una casilla, «Despido y cambios de club», **activada por defecto**.

- **Con ella:** si incumples los objetivos de forma grave, la directiva te despide al acabar la temporada. Otros clubes pueden ofrecerte banquillo, mejor cuanto mayor sea tu reputación; si aceptas, cambias de club y la carrera sigue con todo su historial.
- **Despedido y sin ofertas:** esperas unas semanas del juego a que lleguen; pueden venir de equipos peores. Si acaba el plazo sin aceptar ninguna, la carrera termina y queda en solo lectura.
- **Sin ella:** los veredictos solo informan, como ahora.

## Avanzar con «Continuar»

El botón está bajo la fecha, en la barra lateral, y se ve en toda la carrera. Avanza hasta la siguiente parada:

| Parada | Qué abre |
| --- | --- |
| Sorteo | La ceremonia del sorteo |
| Reunión de la directiva | Los objetivos (al empezar) o el veredicto («Objetivo cumplido: top 4 en la LCK Cup. Acabasteis terceros») |
| Tu serie | La previa |
| Fin de la temporada | El resumen: «Objetivos cumplidos: 2 de 4» |

Tu serie para el día en su sitio: las series de ese día que van detrás de la tuya no se juegan hasta que juegues la tuya o la delegues; el siguiente «Continuar» las juega.

Mientras avanza, el botón dice «Parar». Si no se puede avanzar, dice por qué («Tu serie contra T1 está pendiente»).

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
| Barra lateral | Escudo, nombre del equipo, fecha del juego y «Continuar». Inicio, Calendario, Mercado, Competición, Campeones y Base de datos; Plantilla, Entrenamiento, Noticias e Historial, «Próximamente» |
| Inicio | Próxima serie (clic para ver al rival), objetivos con su estado y puesto, últimas 5 series y tu clasificación |
| Fin de temporada | La segunda temporada llega con la offseason (Fase 6) |

Siguiente: [competición](competicion.md) y [copias y guardado](copias.md).
