# Plan 55: decisiones en las noticias

- **Estado:** aprobado por el usuario (26-12-2026), con las [decisiones de §8](#8-decisiones-del-usuario-26-12-2026). Troceado en #2084–#2105 ([§6](#6-troceado)). Hechos #2084–#2090.
- **Fase:** por partes. De 48 situaciones, 21 caben en la Fase 6, 24 en la 7 y 3 en la 8 ([catálogo](#3-catálogo)).
- **Espera a:** #2043 y #2044 (noticias y su pantalla, Fase 6) y #1886 (ofertas). Cada situación espera, además, a los sistemas que mueve ([troceado](#6-troceado)).
- **Ya decidido por el usuario:** cuatro familias (prensa, rumores, afición y patrocinadores, directiva), ampliadas el 26-12 con vestuario, staff, veteranos y jóvenes, tu futuro, preparar torneos, proyecto del club, crisis con la afición, y exhibiciones y retos; solo si pasa algo grande, de 8 a 10 al año; no responder es «sin comentarios», sin castigo; «Continuar» nunca se para por una.
- **Cambio del 26-12:** se responden según quién pregunta. Prensa y afición, en Noticias; el resto, en el correo del [plan 56](56-correo-del-manager.md) ([reparto](#dónde-se-responde-cada-una)).

**Conclusión.** Algo que pasa en tu club puede traer una decisión con dos o tres opciones. Cada opción enseña lo que da y lo que cuesta. Las situaciones son datos sobre una lista cerrada de efectos y promesas. Todas salen de hechos de la carrera, y quien habla eres siempre tú.

## Cómo se le explica al jugador

Cuando pasa algo grande en tu club, te piden una decisión, en Noticias si pregunta la prensa o la afición y en Correo si es la directiva, un patrocinador, tu staff, un jugador u otro club: qué dices tras perder una final, si aceptas el reto de la directiva o si la afición entra a ver un entrenamiento. Antes de elegir ves qué gana y qué cuesta cada opción. Algunas son una promesa o una apuesta, y semanas después otra noticia cuenta cómo acabó. Si no respondes, no cambia nada.

| Dónde | Qué ve |
| --- | --- |
| Noticias o Correo, según quién pregunta | La pregunta con sus opciones, en la misma tarjeta; en cada una, flecha y palabra por efecto, y cifra si es dinero, puntos o probabilidad. Hasta cuándo se puede responder |
| Noticias, «Tus promesas» | Las abiertas, con su avance: «Alinear al suplente: 1 de 3 series» |
| Inicio | Un aviso con su plazo. Si es del correo, es su mensaje; si es de Noticias, ocupa su aviso semanal, no añade otro |
| El sistema que cambia | Una línea con el nombre de la decisión en su desglose ([§4](#4-efectos)) |
| Noticias, al cerrarse | «Cumpliste», «No cumpliste», «Salió bien», «Salió mal» o «Quedó sin efecto», y por qué |

Ejemplo:

```
SEGUNDO SPLIT                              Responde antes de tu segunda serie
Acabasteis terceros y se os pedía llegar a playoffs. La directiva os reta a acabar en el top 4.

[ Acepto ]                  [ Acepto, sin adelanto ]    [ Prefiero sitio en los sueldos ]
+ 310.000 $ para fichar     + 387.500 $ el año que      + 3 % de tope de sueldos
- El objetivo pasa a ser      viene si llegáis          - 155.000 $ para fichar
  el top 4; si lo fallas,   - 232.500 $ el año que        Se os sigue pidiendo playoffs
  cuenta como fallado         viene si no

Sin comentarios: no cambia nada.
```

## 1. Lista de tests

### Elegir la situación (`packages/core/career/dilemmas`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| S1 | Una situación solo se abre si su [fuente](#de-dónde-sale-cada-dato) tiene el suceso y se cumplen todas sus condiciones (fast-check) | Sin sucesos: nada. A3 si la serie ganada era la final: no sale |
| S2 | Nunca dos abiertas; nunca dos seguidas de la misma familia; el mismo [tipo de elección](#tipos-de-elección) no sale si fue una de las dos últimas; nunca más de 10 al año. Una temporada entera sin esa familia o ese tipo acaba su descanso, así que ningún club pasa más de una sin decisiones si hay sucesos (fast-check) | Título de liga y clasificación la misma semana. Catálogo de una sola familia |
| S3 | La misma situación no vuelve esa temporada ni la siguiente, salvo A8 y A9 | Ganar Worlds dos años seguidos: las dos veces |
| S4 | Gana la más importante; el empate lo decide la semilla | Reabrir justo antes de la pasada da la misma |
| S5 | Solo sale con dos opciones posibles o más. La que contradice una promesa abierta no se ofrece | Objetivo que ya es la final: sin reto. LCP, split 3: playoffs y top 4 son lo mismo y ese escalón se salta. «No ser último» no baja |
| S6 | Nunca dos preguntas sobre lo mismo: una petición abierta de un jugador impide su situación | Pidió renovar y no has contestado: ni B2 ni E4 |
| S7 | **Siempre la ves antes de que caduque:** se abre contigo delante o con una parada tuya antes de su plazo (fast-check) | Offseason entera; ventana entre splits de una semana; dos series en un fin de semana |

### Responder

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| R1 | **Lo que se ve es lo que se aplica:** cada efecto, y la probabilidad de una apuesta, salen con la cifra guardada al abrirse | El presupuesto o el ranking cambian entre medias |
| R2 | No responder y «Sin comentarios» dejan los mismos sistemas y los mismos hechos de dinero y mercado | Caduca al cambiar de temporada |
| R3 | Todo efecto aparece una vez en el desglose de su sistema y el desglose sigue sumando | Dos efectos en el mismo sistema |
| R4 | **El tope se reserva al abrir:** no se ofrece una opción que, en su mejor o su peor final, pase el tope de esta temporada o de la siguiente. El tope nunca recorta un premio ni perdona una deuda (fast-check) | Un adelanto y «Ganar ya» el mismo año; premio y deuda en la misma temporada |
| R5 | Una opción que deja de ser posible queda desactivada con su motivo | Te gastaste el dinero que costaba |
| R6 | Si la persona o el club de la pregunta desaparece antes de que respondas, se cierra «sin efecto» y dice por qué | Pagan su cláusula; se retira; caduca la oferta |
| R7 | Responder es idempotente por `expectedPosition` | Doble clic; reintento tras reabrir |

### Promesas y apuestas

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| P1 | Una promesa se cumple o se rompe una sola vez, con un hecho; el avance sale de los hechos | Cumplida el último día |
| P2 | **Cuenta tu acto, no el resultado:** ofrecer la renovación vale aunque diga que no, si llega a su valor de mercado | Oferta ridícula: no cuenta |
| P3 | Si se vuelve imposible sin que lo decidas tú, queda sin efecto y sin castigo | Pagan su cláusula; se retira; te despiden |
| P4 | Como mucho dos abiertas | Tercera: esa situación no sale |
| P5 | **La apuesta es justa:** lo que ganas por su probabilidad es lo que pierdes por la suya, con un punto de redondeo (fast-check) | Fuera del 15 al 70 %: no se ofrece |
| P6 | La apuesta sobre tu próxima serie se cierra antes de que puedas abrir su previa, que da otra probabilidad ([plan 37](37-probabilidad-de-victoria.md)) | Sin parada antes de esa serie: no se ofrece |

### Directiva y dinero

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| B1 | Los objetivos de un club salen de **una sola función,** «los de su puesto más sus decisiones», que leen presupuesto, confianza, managers de la IA, llegada a un club y ofertas | Club de la IA con objetivo cambiado, cerrado y reabierto antes y después del veredicto: misma confianza, despido y presupuesto |
| B2 | Un objetivo subido y fallado cuesta lo mismo que cualquier otro fallado: recorte del presupuesto y, con despido activado, confianza | Despido desactivado o tu primer año: solo el recorte |
| B3 | Una opción que puede acabar en despido lo dice antes de elegir | D2 tras un objetivo ya fallado esa temporada |
| B4 | Lo pendiente para el año que viene se aplica una vez, al fijar los presupuestos | Guardar y reabrir entre medias |

### Carrera, IA y textos

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| K1 | Cerrar y reabrir da la misma situación, promesas y plazos | Entre el suceso y la pasada, a mitad de semana |
| K2 | Una carrera anterior abre igual, sin decisiones viejas | Quinta temporada |
| K3 | «Continuar» no se para y da los mismos hechos que día a día | Vence mientras avanza; lotes de distinto tamaño |
| K4 | Con un día o una serie a medias no pasa nada: la pasada espera al cierre del día | Lunes con tu serie en juego |
| K5 | Si cambias de club, el dinero y los objetivos se quedan en el club y tus promesas acaban sin efecto | Despido con una apuesta abierta |
| K6 | Lo que debe un club lo hereda quien llega, y se ve antes de aceptar su oferta | Coges un club de la IA con un adelanto |
| K7 | Sin club no se abre nada ni cuenta para el máximo del año | Despedido en marzo, club nuevo en mayo |
| K8 | El máximo del año se pone a cero en cada temporada; los descansos, las familias y los tipos siguen, hasta una temporada entera | Última de un año y primera del siguiente |
| I1 | Los clubes de la IA siguen la misma regla y los mismos efectos; decide el perfil de su manager | Club sin manager: no responde. Manager despedido: sus promesas, sin efecto |
| I2 | Con las decisiones apagadas, los mismos bytes en los partidos hasta el primer efecto | Golden de la temporada |
| X1 | Los textos solo admiten club, persona, competición, cifra, edad, fecha y posición. Ninguno dice qué opina, quiere o se plantea una persona real | B7 y B2; repaso de todas las claves ES y EN |
| X2 | Cada situación tiene tres textos y usa el siguiente cada vez | Cuarta vez: vuelve al primero |
| X3 | Un test recorre el catálogo y falla si una opción no cuesta nada, si una es igual o mejor que otra o que callar en todos los sistemas, o si falta un texto o su línea en el desglose | Opción cuyo único coste es una promesa: vale si la promesa quita algo posible hoy |

### Bandas (grupo lento, 10 temporadas, 20 semillas)

| # | Banda |
| --- | --- |
| M1 | Con el catálogo entero, de 8 a 10 decisiones al año de media, en un club fuerte, uno medio y uno débil. En la Fase 6, de 2 a 4 |
| M2 | Ninguna situación pasa del 10 % del total (15 % en la Fase 6). Se retoca o se quita la que salga en menos del 3 % de las temporadas en los tres tipos de club; H2 se mide solo en carreras con cambio de club |
| M3 | **Ninguna opción gana siempre:** una IA que mira el estado real del club no elige la misma opción de una situación más del 75 % de las veces |
| M4 | Jugar siempre la primera opción, la última, al azar, callar o apostar solo cuando la previa da más que el ranking no cambia el puesto medio más de medio puesto, ni el dinero más de un 5 % |
| M5 | Los despidos de managers de la IA y las bandas de los planes [30](30-aficion-y-prestigio.md#1-lista-de-tests) y [54](54-rivalidades-y-animo-de-la-aficion.md) siguen en verde |

### Pantallas

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | La tarjeta con tres opciones cabe a 1280×720, en Noticias y en Correo; teclado y lector dicen efecto y coste de cada una | EN; nombre largo |
| U2 | E2E, con una de Noticias y una de Correo: abrir el aviso de Inicio, elegir, ver la línea en su sistema y la noticia del desenlace | Reabrir entre medias |

## 2. Cómo se elige

### Cuándo se mira

| Pasada | Para qué |
| --- | --- |
| Al cerrar el último día que se juega de cada semana: con series o, sin partidos, de mercado. Una semana sin ninguno no tiene pasada | Lo normal |
| Al cerrar el día de tu serie, si es de playoffs, final o internacional | No llegar tarde: la siguiente puede ser al otro día |
| Dentro de «Continuar» a la pretemporada (`career.nextSeason`) | C1, D5, D7 y H3 |
| Al abrir y cerrar cada ventana, y tras una operación o una oferta por un jugador tuyo | Todo lo del mercado: ahí estás delante |

En cada pasada:

1. **Candidatas:** los sucesos de las dos últimas semanas. Una que pierde su turno espera a la siguiente pasada; a las dos semanas se olvida, aunque no haya habido ninguna.
2. **Opciones:** se quitan las imposibles, las que chocan con una promesa abierta y las que no caben en el [tope](#4-efectos).
3. **Fuera:** las situaciones que descansan, repiten familia o tipo, se quedan con menos de dos opciones o caducarían sin una parada tuya.
4. **Gana la de más importancia.** Empate, por la semilla.

| Regla | Valor de partida |
| --- | --- |
| Importancia | 3: título, final, crisis, llegada a un club. 2: normal. 1: solo si no hay otra cosa |
| Separación | Una semana |
| Descanso | El resto de esa temporada y toda la siguiente. A8 y A9 no descansan. La familia y el tipo descansan por número de decisiones y, como mucho, lo mismo |
| Máximo al año | 10; la última, solo para importancia 3 |
| Plazo | Hasta que empieza tu segunda serie desde que se abre. Las de mercado, hasta el cierre de la ventana. Sin series por delante, hasta el fin de la temporada |

Si tienes puesto «Simular» al llegar tu serie, esas series no te paran, y una decisión puede caducar mientras avanzas. El aviso de Inicio sigue saliendo y no se pierde nada.

### Tipos de elección

Dos situaciones distintas pueden pedir lo mismo. Estos cinco tipos no se repiten hasta que pasan otras dos decisiones o una temporada entera: **apuesta** (A2, A5, F4), **meta con plazo** (C4), **tiempo para la afición** (A6, C5, C6), **dinero hoy o mañana** (C1, C2, C7, C9, D1–D7) y **cambio de entrenamiento** (E2, E3, F1–F3).

### Cuenta previa

| Catálogo | Club fuerte | Club medio | Club débil |
| --- | --- | --- | --- |
| Solo Fase 6 (21) | 4 al año | 3 | 2 |
| Fases 6 y 7 (45) | 9 | 8 o 9 | 8 |
| Entero (48) | 9 | 9 | 8 |

Son estimaciones con frecuencias puestas a mano, no una medida; M1 lo mide con carreras de verdad. Cada situación vuelve, de media, cada tres temporadas, y con tres textos el mismo tarda unas nueve.

## 3. Catálogo

**Cómo leerlo.** Los porcentajes de «fichajes» y «tope» son sobre el presupuesto anual del club. «Un escalón» es un paso del objetivo: no ser último, playoffs, top 6 (si pide otro puesto que los playoffs y la liga tiene más de seis clubes), top 4, final. «Su club ±1» es lo que pesa en un jugador el trato recibido, la línea «Su club» de su ficha. «Pide un 5 % más» es al renovar. En todas se puede callar, y entonces no cambia nada. Las cifras son de partida.

### A. Prensa

| # | Situación y cuándo sale | Opciones: gana; cuesta | Fase y espera |
| --- | --- | --- | --- |
| A1 | **Mala racha.** Tres derrotas oficiales seguidas, y el ranking esperaba ganar alguna | **«La culpa es mía»:** confianza de los titulares +3; ánimo −6<br>**«Hay que exigir más»:** ánimo +6; moral −2<br>**«Toca entrenar»:** una sesión más por semana, dos semanas; moral −1 | 7: #1649, #1777, #2037, #1642 |
| A2 | **Derbi a la vista.** Eliminatoria o final contra «Rivales» o más, con una parada antes | **«Este vale más»:** apuesta de 10 de ánimo<br>**«Es para la afición»:** ánimo +6; una sesión menos | 7: #2036, #2037, #1642 |
| A3 | **Habéis tumbado a un gigante.** Ganas en playoffs con menos del 25 % según el ranking, o en liga con menos del 15 %, y no era la final | **«Prima para el equipo»:** moral +2; fichajes −2 %<br>**«Mañana se entrena»:** una sesión más esa semana; moral −1 | 7: #1649, #1642 |
| A4 | **Final de liga perdida** | **«Seguimos los cinco»:** su club +1 a los titulares; cada uno pide un 5 % más, y promesa de no vender ni rescindir a ninguno hasta cerrar la próxima ventana<br>**«Habrá refuerzos»:** fichajes +5 %; su club −1 a los titulares, y promesa de un titular nuevo de más nivel; si no, −5 % el año que viene | 6: #1886 |
| A5 | **¿A quién dedicas el título?** Ganas tu liga, el MSI o First Stand | **«A la afición»:** ánimo +6; dos sesiones menos<br>**«Al equipo»:** confianza de los titulares +3; fichajes −4 %<br>**«Queremos el siguiente»:** apuesta de 10 de ánimo a llegar a la próxima final | 7: #1777, #2037, #1642 |
| A6 | **Vuelve un exjugador tuyo.** Primera serie contra él; estuvo tres temporadas o ganó un título contigo | **Homenaje:** ánimo +6; una sesión menos<br>**«Hoy es un rival»:** confianza de los titulares +3; ánimo −6 | 7: #1777, #2037, #1642 |
| A7 | **Uno de los tuyos, premiado:** MVP o primer equipo ideal de la liga | **«Es intocable»:** su club +1; pide un 5 % más, y promesa de no venderlo hasta acabar la temporada siguiente<br>**«El premio es de todos»:** su club +1 a los otros cuatro titulares; −1 a él | 6: #1886 |
| A8 | **Campeones del mundo** | **«Los cinco siguen»:** su club +1 a los titulares; cada uno pide un 5 % más, y promesa de no vender a ninguno hasta acabar la temporada siguiente<br>**«Es el momento de renovar el equipo»:** fichajes +8 % el año que viene; su club −1 a los titulares<br>**«A por el segundo»:** tope +4 % el año que viene; fichajes −6 % ese año | 6: #1886 |
| A9 | **Final de Worlds perdida** | **«Este equipo merece otra»:** tope +4 % el año que viene; fichajes −6 % ese año<br>**«Nos falta un jugador»:** eliges una posición y sus candidatos te miran mejor (+3); su club −1 a tu titular en ella | 6: #1886 |

### B. Rumores y ofertas

| # | Situación y cuándo sale | Opciones: gana; cuesta | Fase y espera |
| --- | --- | --- | --- |
| B1 | **Han preguntado por tu titular.** Has rechazado una oferta por él y la ventana sigue abierta | **«No se vende»:** su club +1; pide un 5 % más, y promesa hasta el cierre<br>**«Por una oferta grande, sí»:** lo miran más clubes, desde la parte alta de su valor; su club −1, y si llega, vendes o rompes tu palabra | 6: #1620, #1886 |
| B2 | **Último año de contrato de un veterano.** Empieza el último split; titular con cinco años o más en el club, sin renovar y con su petición ya cerrada | **«Quiero que siga»:** su club +1; pide un 5 % más, y promesa de ofrecerle al menos su valor<br>**«Buscamos relevo»:** los candidatos a su puesto te miran mejor (+3); su club −1 | 6: #1886 |
| B3 | **Un antiguo jugador tuyo, libre.** Tres temporadas o un título contigo, y ya negocias con otro para esa posición | **«La puerta está abierta»:** «su club» le pesa a tu favor (+3); su club −1 a tu titular<br>**«Ya no es su sitio»:** su club +1 a tu titular; promesa de no ofertarle en esa ventana | 6: #1886 |
| B4 | **Os han pagado la cláusula** de un titular | **«Vendrá un titular ya»:** los candidatos te miran mejor (+3); los clubes piden un 5 % más por esa posición<br>**«El dinero puede esperar»:** fichajes +10 % el año que viene; −8 % ahora | 6: #1886 |
| B5 | **Rumor sobre tu titular,** «Probable» o «Firme» | **«No está en venta»:** confianza +5; pide un 5 % más, y promesa hasta el cierre<br>**«Escuchamos ofertas»:** ofertan más clubes; confianza −5<br>**«Vamos a renovarle»:** confianza +3; promesa de ofrecerle al menos su valor antes de la ventana | 8: #2041 |
| B6 | **Otro club va a por alguien que sigues** | **«Lo queremos»:** «jugar» le pesa a tu favor (+3); su club pide un 5 % más y la confianza de tu titular baja 3<br>**«No pujamos»:** confianza de tu titular +3; promesa de no ofertarle en esa ventana | 8: #2041, #1637 |
| B7 | **Un gran rival mira a tu plantilla.** Rumor de un club con «Rivales» o más | **«A ese club, no»:** ánimo +6; no puedes venderle ni ponerlo en venta hasta el cierre<br>**«A quien pague»:** ese club llega a un 10 % más; ánimo −6 | 8: #2041, #2036 |

### C. Afición y patrocinadores

Los patrocinadores van por su tipo («una marca de periféricos»), sin nombre.

| # | Situación y cuándo sale | Opciones: gana; cuesta | Fase y espera |
| --- | --- | --- | --- |
| C1 | **Un patrocinador nuevo.** Tu puesto por afición cambió en pretemporada | **Con tu jugador más popular:** fichajes +4 %; pide un 5 % más, y si lo vendes ese año devuelves el doble<br>**Con los cinco titulares:** fichajes +6 %; los cinco piden un 5 % más<br>**Por clasificarte:** apuesta del 4 % de fichajes a jugar un internacional | 6: #1886 |
| C2 | **Campaña antes del internacional.** Clasificado y con tres semanas por delante | **Entera:** fichajes +6 %; dos sesiones menos por semana, tres semanas<br>**Un día:** fichajes +2 %; una sesión menos | 7: #1642 |
| C3 | **Has vendido a un ídolo.** Titular «Popular» o más, con 14 días de ventana | **«Vendrá alguien a su altura»:** ánimo +8; te piden un 5 % más por esa posición, y si no llega, −10<br>**«Había que hacerlo»:** fichajes +3 %; ánimo −6 | 7: #2037 |
| C4 | **La afición protesta contra el club.** Tres semanas en «Enfadada» | **Ponerte una meta:** ánimo +8; sin dos victorias en cuatro series, −10<br>**Entradas gratis:** ánimo +6; fichajes −4 % | 7: #2037 |
| C5 | **Semana de playoffs.** Clasificado y con cinco días o más | **Abrir las puertas:** ánimo +6; tu rival conoce mejor los dos campeones que más entrenas<br>**Cámaras en la preparación:** fichajes +5 %; lo mismo, con todos tus rivales de playoffs<br>**A puerta cerrada:** una sesión más; ánimo −6 | 7: #2037, #1637, #1642 |
| C6 | **Amistoso de pretemporada.** Cuatro semanas libres; eliges rival | **En casa, con entradas:** fichajes +3 %; ocupa las sesiones de ese día y todos ven tus campeones<br>**A puerta cerrada:** los efectos de un scrim y nadie ve nada; ocupa las sesiones de ese día y ánimo −3 | 7: #1645, #2037 |
| C7 | **Vuestro primer internacional** en esta carrera | **Que viaje la afición:** ánimo +8; fichajes −4 %<br>**Ese dinero, al equipo:** fichajes +4 %; ánimo −6 | 7: #2037 |
| C8 | **Se retira una leyenda del club.** Cinco años o un título aquí | **Homenaje:** ánimo +6; fichajes −3 %<br>**Un puesto en el staff:** confianza de los titulares +3; promesa de ofrecérselo antes del split, y su sueldo cuenta en tu tope | 7: #1693, #1777, #2037 |
| C9 | **Vuestro mejor puesto contigo,** desde tu tercer split en el club | **Subir las entradas:** fichajes +4 %; ánimo −6<br>**Entradas a mitad de precio:** ánimo +6; fichajes −3 % | 7: #2037 |

### D. Directiva

| # | Situación y cuándo sale | Opciones: gana; cuesta | Fase y espera |
| --- | --- | --- | --- |
| D1 | **El reto.** Acabas el split mejor de lo pedido, queda otro y hay un escalón por encima de lo que se os pide en él | **Acepto:** fichajes +8 % ya; tu próximo objetivo sube ese escalón, solo uno<br>**Acepto, sin adelanto:** fichajes +10 % el año que viene si llegas; −6 % si no. El objetivo no cambia<br>**Prefiero sitio en los sueldos:** tope +3 %; fichajes −4 %. El objetivo no cambia | 6 |
| D2 | **La última oportunidad.** Objetivo fallado, «En peligro» en la confianza de la directiva ([plan 52](52-managers-en-peligro-y-residencia.md)) y otro split por delante. Importancia 3 | **«Me juego el puesto»:** fichajes +8 %; el objetivo sube un escalón<br>**«Necesito tiempo»:** baja un escalón; fichajes −8 % el año que viene<br>**«Con los que hay»:** baja un escalón; promesa de no fichar en la próxima ventana | 6 |
| D3 | **Qué hacer con el éxito.** Ganas tu liga | **Primas:** su club +1 a los titulares; fichajes −5 %<br>**Renovar a los campeones:** tope +4 % el año que viene; fichajes −6 % ese año | 6: #1886 |
| D4 | **Refuerzos sin dinero.** Se abre la ventana entre splits tras un objetivo fallado | **Un adelanto:** fichajes +10 % hoy; −12 % el año que viene<br>**Recortar sueldos:** la mitad de lo recortado pasa a fichajes; tope −3 %. Solo si tus contratos ya ocupan el 95 % del tope | 6: #1741, #1743 |
| D5 | **Los sueldos no caben.** En pretemporada, tus contratos pasan del tope nuevo | **Mover dinero:** tope hasta +4 %; 2 $ de fichajes por cada 1 $, con un máximo del 12 %<br>**Prometer bajarlos:** tope +4 % hasta cerrar la ventana entre splits; si no bajas, fichajes −10 % el año que viene | 6 |
| D6 | **Una oferta enorme.** Pagan por tu titular un 30 % más que la parte alta de su valor | **Vender para mejorar:** cobras y fichajes +5 %; sin un relevo de más nivel antes del cierre, −8 % el año que viene<br>**«Respondo yo»:** rechazas la oferta y el tope sube un 4 % el año que viene si cumples el próximo objetivo; si no, fichajes −8 % | 6: #1620, #1886, #1743 |
| D7 | **Reconstruir o ganar ya.** En pretemporada, faltan dos titulares o más del año anterior | **Reconstruir:** objetivos un escalón más bajos; fichajes −10 %<br>**Ganar ya:** fichajes +10 %; objetivos un escalón más altos y −12 % el año que viene | 6: #1741, #1886 |

### E. Plantilla

| # | Situación y cuándo sale | Opciones: gana; cuesta | Fase y espera |
| --- | --- | --- | --- |
| E1 | **¿Titular o suplente?** El suplente gana su serie con mejor nota que la media del titular, o sientas dos series a un titular «Popular» | **«El puesto es suyo»:** confianza del suplente +5; la del titular −5, y ánimo −6 si es «Popular». Promesa: tres series<br>**«Vuelve el titular»:** confianza del titular +5; la del suplente −5. Promesa: tres series<br>**Se reparten:** confianza de los dos +3; la química de esa posición crece a la mitad de ritmo cuatro semanas | 7: #1705, #1777, #1650 |
| E2 | **Un fichaje que no habla el idioma** de trabajo | **Clases:** lo aprende el doble de rápido ocho semanas; una sesión suya menos por semana<br>**Que aprenda jugando:** la química sube ×1,25 ocho semanas; el idioma, a la mitad | 7: #1650, #1651, #1642 |
| E3 | **Tres titulares nuevos** o más en pretemporada | **Concentración:** la química sube ×1,25 cuatro semanas; fichajes −3 % y una sesión menos por semana<br>**Trabajo individual:** la mejora sube ×1,1 cuatro semanas; la química, ×0,75 | 7: #1650, #1642 |
| E4 | **Dos renovaciones y solo cabe una** en tu tope, con la ventana de noviembre abierta y sus peticiones ya cerradas | **Un esfuerzo de los dos:** cada uno pide un 5 % menos; su club −1 a ambos<br>**Que la directiva haga sitio:** tope +3 %; fichajes −5 % | 6: #1741, #1886 |
| E5 | **Siete victorias seguidas** | **Que juegue un suplente:** moral +2; promesa de alinearlo en la próxima serie, sin un titular<br>**«Nadie descansa»:** ánimo +6; moral −1 | 7: #1649, #1705, #2037 |
| E6 | **Un joven que despunta.** Hasta 20 años y tres series seguidas entre las dos mejores notas del equipo | **«Es el futuro»:** confianza +5; pide un 5 % más, y promesa de no venderlo esa temporada<br>**«Paso a paso»:** la mejora sube ×1,1 cuatro semanas; confianza −3 | 7: #1642, #1777 |

### F. Grandes torneos

| # | Situación y cuándo sale | Opciones: gana; cuesta | Fase y espera |
| --- | --- | --- | --- |
| F1 | **Clasificados: ¿cómo llegamos?** Diez días o más hasta el internacional | **Viajar antes:** cuatro bloques de scrims con clasificados y con la sede; fichajes −3 % y todos ven tus campeones<br>**Despedida en casa:** ánimo +6; una sesión menos | 7: #1645, #2037 |
| F2 | **Fuera de Worlds,** con seis semanas o más sin partidos | **Volver ya:** una sesión más por semana, cuatro semanas; moral −2<br>**Vacaciones:** moral +2; dos sesiones menos por semana, cuatro semanas<br>**Gira con la afición:** ánimo +6 y fichajes +2 %; una sesión menos por semana, ocho semanas o hasta la pretemporada | 7: #1642, #1649, #2037 |
| F3 | **El parche os quita campeones.** En la lectura de tu staff baja un tier el mejor campeón de dos titulares, a tres semanas de playoffs o de un internacional | **Cambiar ya:** la maestría sube ×1,25 dos semanas; los atributos, a la mitad<br>**«Confiamos en lo nuestro»:** confianza de esos titulares +3; la maestría, a la mitad dos semanas | 7: #999, #1642, #1777 |
| F4 | **Un sorteo duro.** Dos clubes del top 5 mundial en tu grupo o cuadro | **«Vamos a pasar»:** apuesta de 10 de ánimo<br>**Estudiar a uno:** informe completo del rival que elijas; dos sesiones menos | 7: #2037, #1639, #1642 |

### G. Staff y cantera

| # | Situación y cuándo sale | Opciones: gana; cuesta | Fase y espera |
| --- | --- | --- | --- |
| G1 | **Un club busca head coach y tu assistant está entre sus tres primeros candidatos** | **Prometerle el puesto:** quedarse le pesa a favor (+3); promesa de que sea tu head coach antes del próximo split<br>**Mejorar su contrato:** quedarse le pesa a favor (+3); pide un 5 % más, y promesa de ofrecerle la renovación antes de que abra la ventana. La cláusula sigue como se firmó y él decide | 6: #1765 |
| G2 | **¿Sigue tu head coach?** Dos objetivos fallados seguidos con él | **Respaldarlo:** confianza del staff en ti +5; promesa de mantenerlo hasta fin de temporada<br>**Buscar relevo:** los candidatos te miran mejor (+3); confianza del staff en ti −5 | 7: #1772, #1778 |
| G3 | **Un hueco y alguien en la academia.** Se va un titular y tienes a uno de su posición | **Apostar por él:** fichajes +8 % el año que viene si juega la mitad de los mapas del split; si no, −5 %<br>**Que compita:** +3 % si juega uno de cada cuatro; si no, −2 % | 6: #1802, #1705 |

### H. Tu carrera

| # | Situación y cuándo sale | Opciones: gana; cuesta | Fase y espera |
| --- | --- | --- | --- |
| H1 | **Otro club te ofrece su banquillo.** Has recibido su oferta y sigue abierta | **«Me quedo»:** la rechazas y su club +1 a los titulares; sin ofertas de nadie hasta acabar la temporada siguiente, salvo que te despidan<br>**«Lo estoy pensando»:** tu directiva responde con fichajes +5 %; su club −1 a los titulares. La oferta sigue en pie | 6: #1886 |
| H2 | **Tu antiguo club enfrente,** por primera vez | **«Les debo mucho»:** la confianza que recuerdan de ti allí +5; ánimo −6<br>**«Hoy solo importa este club»:** ánimo +6; esa confianza −5 | 7: #1777, #2037 |
| H3 | **Primer día en el club,** también al empezar la carrera | **«Confío en esta plantilla»:** su club +1 a los titulares; promesa de no vender a ninguno en la primera ventana<br>**«Habrá cambios»:** fichajes +5 %; su club −1 a los titulares | 6: #1886 |

| Familia | Fase 6 | Fase 7 | Fase 8 | Total |
| --- | --- | --- | --- | --- |
| A. Prensa | 4 | 5 | — | 9 |
| B. Rumores y ofertas | 4 | — | 3 | 7 |
| C. Afición y patrocinadores | 1 | 8 | — | 9 |
| D. Directiva | 7 | — | — | 7 |
| E. Plantilla | 1 | 5 | — | 6 |
| F. Grandes torneos | — | 4 | — | 4 |
| G. Staff y cantera | 2 | 1 | — | 3 |
| H. Tu carrera | 2 | 1 | — | 3 |
| **Total** | **21** | **24** | **3** | **48** |

### Dónde se responde cada una

Cada situación dice quién pregunta. En **negrita**, las de la Fase 6. El suceso y el desenlace son noticia en todos los casos.

| Dónde | Quién pregunta | Situaciones | Total |
| --- | --- | --- | --- |
| Correo | Directiva | **D1–D7**; D6, dentro del mensaje de esa oferta | 7 |
| Correo | Patrocinador | **C1**, C2 | 2 |
| Correo | Staff | E2, E3, E5, F1–F3, **G1**, G2, **G3** | 9 |
| Correo | Sobre un jugador, en tercera persona | **B2**, E1, **E4**, E6 | 4 |
| Correo | Otro club | **H1**, dentro del mensaje de su oferta | 1 |
| Noticias | Prensa | A1–A3, **A4**, A5, A6, **A7–A9**, **B1**, **B3**, **B4**, B5–B7, F4, H2, **H3** | 18 |
| Noticias | Afición | C3–C9 | 7 |

Son 23 en Correo (13 en la Fase 6) y 25 en Noticias (8).

**Descartadas:**

| Idea | Por qué |
| --- | --- |
| Partido benéfico contra tu gran rival | Inventa un acto de un club real, y premiaba negarse. Lo sustituye C6 |
| Scrims para quien juega el MSI por la plaza de todos | Sale en menos del 3 % de las temporadas |
| Plaza de importado libre | Eliges lo que ya ibas a hacer |
| Guardar un puesto a quien puede retirarse | Obligaba a titular con sus planes personales. Lo cubren B2 y C8 |
| Pactar la salida de quien pide irse | Es una tercera respuesta a su petición, que sí castiga no contestar. Se propone para el [plan 17](17-decisiones-de-jugadores.md) |
| Mejorar el centro de entrenamiento | El [plan 30](30-finanzas.md) deja fuera las instalaciones |
| Cesiones, polémicas, lesiones, vida privada | No hay hechos de donde salgan, o rompen la regla de personas reales |

## 4. Efectos

Lista cerrada: una situación solo combina filas de esta tabla y de la de promesas. «Al año» es la suma de todas las decisiones de un club y se reserva al abrir cada una (R4).

| Efecto | Por decisión | Al año | Frente a lo que ya existe | Dónde se ve |
| --- | --- | --- | --- | --- |
| Fichajes, este año o el siguiente | 2 a 12 % | ±15 % de cada temporada | «Pedir más», 25 %; recorte por objetivos, hasta 50 % | Finanzas |
| Tope de sueldos | 3 o 4 % | ±5 % | 60 % de los ingresos. Nunca pasa el tope de la liga | Finanzas |
| Objetivo, un escalón | 1 | 1 | Lo fija tu puesto por afición | Reunión e Inicio |
| Su club (Fase 6) | ±1; promesa rota, −2 | ±2 por jugador | Petición atendida o rechazada, ±1; un año en el club, +1 | Ficha > Contrato |
| Interés de un candidato | +3 en un factor, una ventana | — | Ser titular, ±10; su región, 4 | Su respuesta a la oferta |
| Lo que piden él o su club | ±5 % | 5 % por persona | Hasta tres rondas de negociación | Ficha > Contrato |
| Quién oferta y hasta cuánto | Más clubes, o uno hasta un 10 % más; una ventana | — | Poner en venta | Negociaciones |
| Sin ofertas para ti | Hasta acabar la temporada siguiente | — | De 0 a 3 cada pretemporada | Inicio |
| Moral | ±1 o ±2 | — | Entra en el tope diario del [plan 21](21-moral-y-quimica.md), junto a la charla | Tooltip de la moral |
| Confianza (Fase 7) | ±3 a todos, ±5 a uno | ±10 por persona | Promesa rota, −15 | Tooltip de la confianza |
| Ánimo de la afición | ±3 a ±8; apuesta, hasta +8,5; meta fallada, −10 | ±20 | Título, +20; vender a una estrella, −15 | Tooltip del ánimo |
| Sesiones | 1 o 2 por semana | 8 | Hasta 5 por semana | Entrenamiento |
| Ritmo de química, idioma, maestría o mejora | ×0,5 a ×2, ocho semanas como mucho | — | Con los techos de cada sistema | Su desglose |
| Lo que saben de tus campeones, o tú de un rival | Un paso | — | Lo que da una partida oficial | Informe del rival |
| Scrims | Hasta cuatro bloques | — | Los efectos normales de un scrim | Entrenamiento |

| Promesa | Se cumple con | Rota |
| --- | --- | --- |
| No vender, no rescindir o no ofertar a alguien | Pasa el plazo | Su club −2; confianza, −15 desde #1777 |
| No fichar en una ventana | Se cierra la ventana | No se puede romper: el botón queda desactivado con su motivo, salvo para cubrir una posición vacía |
| Ofrecer una renovación o un puesto | Una oferta de al menos su valor | Como la primera |
| Alinear a alguien en N series | Las juega | Como la primera |
| Mantener o ascender a un head coach | Sigue o llega al puesto en plazo | Confianza del staff −5; en la Fase 6, quedarse deja de pesarle a favor |
| Fichar a un titular de más nivel | Firma antes del cierre | El dinero o el ánimo que dice la opción |
| Cumplir una meta: N victorias, un puesto, unos mapas o un tope | El hecho llega en plazo | Lo que dice la opción |

- **Su club y confianza no se suman.** Cuando llegue #1777, lo que mueve «Su club» pasa a ser un motivo de confianza, como las peticiones.
- **Apuesta.** Los dos resultados y la probabilidad van en el botón: «Si ganáis, +7; si perdéis, −3. El ranking os da un 30 %». Con 10 en juego, ganas `10 × (1 − p)` y pierdes `10 × p`. Para llegar a una final o clasificarse, `p` sale de una tabla por puesto, calibrada con temporadas de la IA. Solo hay cuatro situaciones con apuesta: A2, A5, F4 y C1.
- **Por qué ±6 de ánimo.** Cada palabra ocupa 20 puntos y cada semana vuelve un 10 % a la calma: con ±3 no se notaba.
- **Nada se cuenta dos veces.** La derrota, el título o la venta ya mueven moral, ánimo y confianza por su plan. La decisión suma solo su línea.
- **La partida no cambia por su cuenta.** Los efectos llegan a ella solo por sistemas que ya la mueven, con sus topes. Nada toca `core/match` ni `SIM_VERSION`. C5 y la parte de C6 y F1 que enseña tus campeones no salen hasta que la IA de draft use lo que aprende.

## 5. Diseño

### Una situación es un dato

```ts
{
  id: "board-challenge", family: "board", asker: "board", pattern: "money", weight: 2,
  when: { event: "objectiveMet", all: ["betterThanAsked", "splitLeft", "stepAbove"] },
  until: "secondSeries",
  options: [
    { id: "accept", effects: [{ kind: "transfers", share: 800 }, { kind: "target", to: "up" }] },
    { id: "no-advance", later: { promise: { kind: "place" },
      kept: [{ kind: "transfers", share: 1000, season: "next" }],
      broken: [{ kind: "transfers", share: -600, season: "next" }] } },
    { id: "wages", effects: [{ kind: "wageCap", share: 300 }, { kind: "transfers", share: -400 }] },
  ],
}
```

- **Condiciones, efectos y promesas** son listas cerradas de funciones puras del núcleo, cada una con sus tests. Una situación con piezas que ya existen pide una fila, sus textos ES y EN y un caso en el golden. Una pieza nueva pide su fila en [§4](#4-efectos).
- Una situación entra cuando existen **todos** sus sistemas. No sale con efectos a medias.
- En el código se llama `dilemma`, porque `decision` ya es el motivo de un club de la IA.

### Lo que cada fila necesita además

La forma de #2084 cubre D1, D2 y D5. El resto del catálogo pide sus efectos y promesas de [§4](#4-efectos) y, algunas filas, algo que la forma aún no tiene. Lo añade el paso que las escribe.

| Filas | Qué falta |
| --- | --- |
| A9, C6, F4 | Un dato en la respuesta: la posición o el rival que eliges |
| E1, D4 | Una condición por opción o por efecto: «si es Popular», «si tus contratos ocupan el 95 % del tope» |
| D6, H1 | Una acción: vender, o rechazar la oferta |
| D7 | Cambiar todos los objetivos de la temporada, no solo el del próximo split |
| Las que afectan a personas (A4, B1, E1…) | El papel de cada una en el suceso (titular, suplente) y el tope del año por persona |
| A2, B7, C4, E2, G3 | Nada en la forma: solo sus efectos y promesas |

### De dónde sale cada dato

Los comandos del núcleo solo ven el estado; los hechos están en SQLite. Por eso el suceso se apunta **cuando ocurre**, no al hacer la pasada.

| Fuente | Qué da | Situaciones que la necesitan |
| --- | --- | --- |
| Estado de la carrera | Resultados, contratos, objetivos, confianza, ofertas, ánimo, rivalidad, alineación | Todas |
| Campo nuevo: sucesos pendientes | Oferta rechazada, venta, cláusula pagada, retirada, título, final perdida, oferta para ti. Se apuntan al emitir el hecho y se borran a las dos semanas | A4, A5, A8, A9, B1, B4, C3, C7, C8, D3, D6, E4, G1, G3, H1, H3 |
| Lector del host, como `recordRows` | Puntos del ranking, premios, y años y títulos de cada jugador y manager en cada club | A1–A3, A6, A7, B3, C7–C9, F4, H2, y la `p` de toda apuesta |

El lector da lo que había **al cerrar el día anterior.** Si leyera «hasta el último comando», jugar un día en dos lotes daría otra decisión que jugarlo en uno.

### Qué se guarda

| Hecho | Campos |
| --- | --- |
| `dilemma.opened` | `id`, `situation`, `team`, `day`, `about` (personas y clubes), `text` (cuál de sus tres textos), `objective` (el split que cambia o se juega, si lo hay), `options` con sus cifras y su `p` ya calculadas |
| `dilemma.answered` | `id`, `option`, o `null` si no respondes |
| `dilemma.settled` | `id`, `outcome` (`kept`, `broken`, `won`, `lost` o `void`) y, si es `void`, el motivo |
| `finance.adjusted` | `team`, `season`, `kind` (`transfers` o `wageCap`), `amount`, `dilemma`. `finance.moved` no sirve: exige una persona |
| `career.objectiveChanged` | `team`, `season`, `objective`, `target` y `dilemma`: el puesto que pasa a pedir la directiva en un split sin resolver |

- **Estado:** la abierta, los sucesos pendientes, las promesas, las decisiones de esta temporada y la anterior, el último texto de cada situación y el tope reservado de cada club. En un campo opcional, **sin migración.** Una versión anterior de la app no abre la carrera.
- **Lo que se debe al año siguiente y los objetivos cambiados** no van en el estado: salen de sus hechos al reabrir, como el resto del dinero (#2086).
- **Objetivos.** Hoy presupuesto, managers de la IA, llegada a un club, perspectivas de un fichaje y fichas llaman a `boardObjectives` con la semilla. Todas pasan a una función, `clubObjectives`, que suma los objetivos cambiados.
- **Al reabrir,** las consultas `boardFacts` y `financeFacts` de `persistence/store.ts` leen listas cerradas de tipos: se les añaden los nuevos. `foldFinances` trata hoy cualquier hecho desconocido como la respuesta a «Pedir más»: gana una rama por tipo.
- **La noticia** es la de siempre (#2043): sale del hecho que la causa, se responda donde se responda. **El mensaje** del correo sale de `dilemma.opened` ([plan 56](56-correo-del-manager.md#de-dónde-sale-cada-mensaje)). El desenlace es noticia propia y sale de `dilemma.settled`. Las dos cuentan en las ocho por semana.
- **Coste estimado:** tus decisiones, unos 10 KB al año; las de los clubes de la IA, unos 120 KB. Lo miden `season-size.bench` y `season-year.bench`.

### Hecho en #2087

El núcleo abre, cierra y guarda la decisión: `packages/core/career/dilemmas` (`open.ts`, `cycle.ts` y `answer.ts`).

- **Situaciones:** la carrera las recibe en `CareerSetup.dilemmas`; la app le pasa `DILEMMAS` desde `core-host/career.ts` (#2090).
- **Plazo:** la decisión caduca al empezar tu segunda serie desde que se abrió, o con la temporada. La primera es la parada en la que la ves.
- **Responder** es el comando `dilemma.answer`. También vale con una serie tuya esperando. «Sin comentarios» y caducar dejan el mismo hecho.
- **Consulta:** `career.dilemma` da las opciones, el último día si ya se sabe y, en cada opción, por qué ya no se puede elegir: el dinero para fichar, el tope de la liga, un objetivo ya resuelto, una ventana ya cerrada o unas rondas gastadas.
- **Si alguien se va** (venta, despido o fin de contrato, tenga contrato o no), la decisión abierta sobre esa persona se cierra sin efecto y lo que aún no se había preguntado se olvida.
- **Al irte del club** la abierta y las promesas acaban sin efecto (`clubLeft` o `sacked`). El dinero y los objetivos se quedan en el club.
- **Medido** en dos temporadas de la liga ficticia, con decisiones de prueba: unos 550 bytes de hechos por decisión respondida, 0,8 KB más en el estado como mucho y menos de 1 ms por comando. Sin situaciones, el estado no cambia ni un byte y mirarlo cuesta 0,02 ms.

### Hecho en #2088

Promesas y apuestas se resuelven solas al comparar la carrera antes y después de cada comando (`settle.ts`). Sale un solo `dilemma.settled`, y su dinero va en líneas de Finanzas con la decisión.

| Promesa o apuesta | Cuándo se resuelve |
| --- | --- |
| Un puesto en el split | Con el veredicto del split |
| No fichar en una ventana | Al cerrarse la que esté abierta o, si no, la próxima. Solo cuenta jugadores. La oferta se rechaza (`promised-no-signings`), salvo para una posición vacía. Al prometerlo, o al cubrirse esa posición, se retiran las ofertas que un agente libre aún piensa |
| Un titular de más nivel | El día que firma alguien mejor que quien era titular de su posición al prometerlo; si no llega, al cerrarse la ventana |
| Sueldos bajo el tope (D5) | Al cerrarse la ventana entre splits, ya sin la subida |
| Ofrecer la renovación | Con una oferta que llegue al sueldo de su valor ese día. Rota si lo vendes, lo rescindes o acaba la temporada. Sin efecto si se va por su cláusula o se retira. No se ofrece ni se puede elegir si ya gastaste las rondas de esa ventana |
| Llegar a la final o a un internacional | Con el resultado; si la temporada acaba sin él, perdida |
| Tu próxima serie | Al acabar esa serie |

- **El tope de D5 vuelve solo:** otra línea, con el importe contrario, al cerrarse el primer día después de la ventana. También si ya no diriges ese club.
- **Próxima serie:** solo se ofrece al cerrar el día de una serie tuya, que es la parada, y caduca al empezar la siguiente.
- **Consulta:** `career.promises` da cada una con su último día y, si va de dinero, lo que llevas y lo que pide.
- **Probabilidad de llegar,** por tu puesto en el ranking dentro de tu liga. Sale de 40 temporadas de contenido real sin decisiones (ocho semillas, cinco años cada una, las seis ligas juntas): 240 casos por puesto para clasificarse y 720 para la final, la mitad en los puestos 9 y 10. Redondeada al 1 % y sin que un puesto peor tenga más. Solo se ofrece entre el 15 y el 70 %.

| Puesto | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Final del split | 68 % | 49 % | 35 % | 18 % | 15 % | 6 % | 5 % | 3 % | 3 % | 1 % |
| Un internacional | 93 % | 84 % | 75 % | 47 % | 38 % | 23 % | 17 % | 14 % | 14 % | 6 % |

Las demás promesas de [§4](#4-efectos) y el efecto «Su club» llegan con las filas que las usan (#2091–#2093).

### Hecho en #2089

D1, D2 y D5 salen, se responden y acaban en una carrera del núcleo. En el juego salen desde #2090. Sus filas y sus efectos ya estaban; esto es lo que faltaba:

- **Textos** ES y EN de las tres: `dilemmaText`, en `packages/i18n/src/dilemmas.ts`, da el nombre, el texto y las opciones a la tarjeta de #2090.
- **Cifras del texto** (`figures`): el puesto y lo que se pedía en D1; los sueldos y el tope en D5. Se guardan como eran al preguntar y van también en el mensaje del correo.
- **Aviso de cada opción** (B3): la consulta `career.dilemma` dice en `miss` qué pasa si fallas el objetivo que cambia.

| `miss` | Cuándo |
| --- | --- |
| `sacking` | Fallar puede despedirte, ya o si después fallas también lo que quede. Sale en las tres opciones de D2, también en las que bajan el objetivo |
| `trust` | La opción sube el objetivo y fallarlo baja la confianza de la directiva |
| `counts` | La opción sube el objetivo, pero fallarlo no baja la confianza: vas sobrado, el despido está desactivado o es tu primer año |

- **Golden de las decisiones:** `dilemmas/board.test.ts`, con capturas de Vitest: cuándo sale cada una, sus opciones con cifras y cómo acaba. Va aparte de los goldens de la simulación, para que retocar una cifra no obligue a subir `SIM_VERSION`.

**Frecuencia medida** en contenido real: 10 temporadas (cuatro semillas, 2027–2029), 57 clubes de seis ligas. Decisiones por club y temporada, con los descansos de [§2](#2-cómo-se-elige):

| Puesto por afición | D1 | D2 | D5 | Las tres |
| --- | --- | --- | --- | --- |
| 1 a 3 | 0,06 | 0,31 | 0 | 0,38 |
| 4 a 7 | 0,18 | 0,23 | 0 | 0,41 |
| 8 o peor | 0,26 | 0,01 | 0 | 0,26 |

- **No dominan:** 0,36 al año de media. Sin los descansos serían 0,67.
- **D5 no salió:** en los clubes de la IA los sueldos no pasaron del 91 % del tope. Solo puede verla quien apure el suyo.
- **Son de la misma familia,** así que mientras no haya otras sale una cada dos temporadas como mucho.

### Hecho en #2090

La tarjeta que responde (`careers/decision`), con el diseño A: una tarjeta por opción y lo que da y cuesta en cifras. Desde aquí las decisiones de la directiva salen en el juego.

- **Un componente para los dos sitios.** En Correo ocupa el mensaje abierto; en Noticias, la columna de la destacada en la última semana, y vuelve a ella desde un recuadro si lees otra noticia. De prensa y afición aún no hay ninguna (#2091, #2092): los tests usan una de prueba.
- **Al responder** la tarjeta se queda cerrada con lo elegido. En Correo se guarda; en Noticias, hasta salir de la pantalla. No se responde mientras la carrera avanza. Ya cerrada nombra años y split («para fichar en 2027»), para leerla en otra temporada.
- **«Con los que hay»** dice hasta cuándo no fichas (`closes`) y cuántas ofertas a agentes libres retira (`withdraws`), con la misma regla de `signings.ts` que las retira.
- **«Tus promesas»** en la última semana: la promesa, su avance si va de sueldos y hasta cuándo.
- **Finanzas y la reunión** dan una línea a cada decisión en el tope que mueve. «Pendiente para {año}» suma lo ya seguro y los dos finales de cada promesa abierta.
- **El desenlace** es la noticia `decision`: siete plantillas, según cumpla, falle, gane, pierda o quede sin efecto (cambio de club, despido o persona que se va). `dilemma.settled` lleva lo que prometías y el dinero sale de su `finance.adjusted`: la noticia no depende del estado.
- **Carreras de antes:** sin migración. Ninguna tenía decisiones; las primeras salen al cerrar la semana siguiente.

### Los clubes de la IA

- La misma pasada, el mismo catálogo y los mismos topes. El club elige con `club-ai/decide`: cada efecto es una línea y el perfil la pesa. Callar vale cero, así que si nada compensa, calla.
- **Ganar ya** acepta retos y apuestas; **Ahorrador** prefiere el dinero; **Cantera** apuesta por la academia y reconstruye.
- Un efecto vale para la IA cuando su sistema existe para ella. «Su club» solo existe hoy en tu club, así que esas esperan a la confianza (#1779). El dinero y los objetivos valen desde el primer día.
- F3 usa la lectura del staff de cada club, nunca el tier real.

### Lo que toca de otros planes

| Plan | Qué cambia |
| --- | --- |
| [14](14-carrera.md) | La confianza lee los objetivos con sus cambios. Sus reglas no cambian: un fallo aislado nunca despide |
| [30](30-finanzas.md) | Una línea nueva en fichajes y en el tope de sueldos, y un hecho de dinero. El patrocinio base no cambia |
| [17](17-mercado.md) | Los factores de una oferta y lo que piden el jugador y su club leen sus líneas |
| [20](20-entrenamiento-y-scrims.md) | F1 adelanta diez días los scrims del internacional (su test C1) |
| [22](22-noticias-y-rumores.md) | N5 sigue: las frases de los botones son tuyas, no de una persona de la noticia |
| [56](56-correo-del-manager.md) | Las que no son de prensa ni de afición llegan como mensaje. Sigue habiendo una sola abierta, esté donde esté (S2) |
| [49](49-personalidad.md) | Su fila «Prensa» dice qué opinaría cada jugador. Aquí solo gradúa cuánto cambia su moral en A1, nunca como frase suya; se propone reescribirla así |

## 6. Troceado

El 1, el 2 y el 3 pueden empezar ya. «Depende de» cita los pasos de esta tabla por su número y los issues de otros planes con #. Hasta #1886 el dinero para fichar no se puede gastar en pantalla, así que el 7 no se publica antes.

| Paso | Issue | Título | Tests | Fase | Depende de |
| --- | --- | --- | --- | --- | --- |
| 1 | #2084 | `feat(core): dilemmas as data and their pure pick` | S1–S6, R4, X3 | 6 | — |
| 2 | #2085 | `feat(career): ranking, awards and past clubs for the core's commands` | K3 en su parte | 6 | — |
| 3 | #2086 | `feat(core): one source for a club's objectives and board money` | B1–B4, K6 | 6 | — |
| 4 | #2087 | `feat(career): open, answer, expire and save a dilemma` | S7 sin ventanas, R1–R3, R5–R7, K1–K5, K7, K8, X2 | 6 | 1–3 |
| 5 | #2088 | `feat(core): promises and fair bets settled by the career's facts` | P1–P6 | 6 | 4 |
| 6 | #2089 | `feat(career): first board dilemmas` (D1, D2, D5) | Un caso por fila, X1 | 6 | 5 |
| 7 | #2090 | `feat(desktop): answer a dilemma in the news or the mail, with its promises` | U1, U2 | 6 | 6, #1886, #2044, #2123 |
| 8 | #2091 | `feat(career): sponsor, money and project dilemmas` (C1, D3, D4, D6, D7) | S7 con ventanas, un caso por fila, E3 del plan 56 | 6 | 5, #1620, #1741, #1743, #1886, #2121 |
| 9 | #2092 | `feat(career): press, renewal and manager dilemmas` (A4, A7–A9, B2, E4, H1, H3) | Un caso por fila, E3 del plan 56 | 6 | 5, #1741, #1886, #2121 |
| 10 | #2093 | `feat(career): transfer window dilemmas` (B1, B3, B4) | Un caso por fila | 6 | 8 |
| 11 | #2094 | `feat(career): assistant and academy dilemmas` (G1, G3) | Un caso por fila | 6 | 5, #1705, #1765, #1802 |
| 12 | #2095 | `feat(core): AI clubs answer their dilemmas by manager profile` | I1, I2 | 6 | 6, #1763 |
| 13 | #2096 | `test(calibration): how often dilemmas come up and that no answer wins` | M1–M5 de la Fase 6 | 6 | 8–12 |
| 14 | #2097 | `feat(core): dilemma effects on morale, trust and the fans` | R3, R4 | 7 | 5, #1649, #1777, #2037 |
| 15 | #2098 | `feat(core): dilemma effects on training, scrims, pace and rival knowledge` | R3, R4 | 7 | 5, #1637, #1642, #1645, #1650, #1651 |
| 16 | #2099 | `feat(career): press and fans dilemmas` (A1–A3, A5, A6, C3, C4, C7–C9, H2) | Un caso por fila | 7 | 14, 15, #1693, #2036 |
| 17 | #2100 | `feat(career): sponsor, open doors and friendly dilemmas` (C2, C5, C6) | Un caso por fila | 7 | 14, 15 |
| 18 | #2101 | `feat(career): lineup and head coach dilemmas` (E1, E5, E6, G2) | Un caso por fila | 7 | 14, 15, #1705, #1772, #1778 |
| 19 | #2102 | `feat(career): training and language dilemmas` (E2, E3, F2, F3) | Un caso por fila | 7 | 14, 15, #999 |
| 20 | #2103 | `feat(career): tournament dilemmas` (F1, F4) | Un caso por fila | 7 | 14, 15, #1639 |
| 21 | #2104 | `test(calibration): dilemmas with the whole catalogue` | M1–M5 | 7 | 16–20 |
| 22 | #2105 | `feat(career): dilemmas from transfer rumours` (B5–B7) | Un caso por fila | 8 | 14, #1637, #2036, #2041 |

El 7 amplía la página `docs/guia/noticias.md` que crea #2044. La tarjeta con cifras ya está elegida por el usuario (26-12). Lo que cambia en el texto de cada issue está en el [plan 56](56-correo-del-manager.md#cambios-en-los-issues-del-plan-55).

## 7. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Siempre hay una respuesta buena | X3 sobre los datos, M3 y M4 en carreras jugadas |
| Se repiten | Descanso de una temporada entera, familias alternas, tipos que descansan y tres textos |
| En la Fase 6 salen pocas y casi todas de dinero | [Decisión 2](#8-decisiones-del-usuario-26-12-2026); la variedad llega con la moral y la afición |
| Demasiados efectos pequeños | Lista cerrada, una línea con el nombre de la decisión y topes al año |
| Los efectos de la IA disparan sus despidos o su dinero | Mismos topes y M5 |
| Un disparador con frecuencias estimadas a mano | M1 y M2 las miden con temporadas jugadas; se retoca el dato |

## 8. Decisiones del usuario (26-12-2026)

| # | Pregunta | Decisión |
| --- | --- | --- |
| 1 | Si aceptas el reto de la directiva y lo fallas, ¿puede acercarte al despido? | **Sí, como cualquier objetivo fallado.** Se avisa antes de elegir, y hay otra opción en la que solo te juegas dinero |
| 2 | ¿Cuándo empieza? | **En la Fase 6, con las 21 que ya caben,** aunque salgan de 2 a 4 al año y casi todas de dinero, directiva y fichajes. Las 8 a 10 llegan en la Fase 7 |
| 3 | Responder a rumores pide que existan los rumores, que siguen en la Fase 8. ¿Se adelantan? | **No.** En la Fase 6 respondes a ofertas de verdad (B1, D6) y los rumores se suman en la 8 |
| 4 | ¿Se leen en Noticias las decisiones de los otros managers? | **Sí, solo de tu liga y una por semana como mucho.** Son managers inventados: nada se pone en boca de alguien real |
| 5 | ¿Puede una decisión pesar en la temporada siguiente (un adelanto que se devuelve)? | **Sí, solo en la siguiente,** con lo pendiente siempre a la vista en Finanzas |
