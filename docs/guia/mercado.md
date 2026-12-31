# Mercado

Plan: [17, mercado](../plans/17-mercado.md). Decisiones: [índice](../decisions/README.md#producto-y-alcance).

**En resumen:** en la barra lateral, **Mercado** enseña a todos los jugadores de tu carrera con lo que valen y cuándo acaban contrato. Arriba ves si puedes fichar y con qué. En el Sandbox es solo una lista de consulta, sin dinero ni contratos.

## Arriba: ventana y límites

| Parte | Qué dice |
| --- | --- |
| **Abierto o Cerrado** | Si se puede fichar ahora, cuántos días quedan y hasta cuál, o desde cuándo. «Cierra hoy» es el último día para fichar. «Cierra al continuar» avisa de que la ventana acaba antes del siguiente día que se juega, y «Abre al continuar», de que empieza antes |
| **Para fichar** | Lo que queda del presupuesto de fichajes. En blanco con el mercado cerrado: el dinero está, pero no se puede usar |
| **Para sueldos** | El margen hasta el tope. Si lo pasas, dice por cuánto y sale en rojo |
| **Jugadores** | Los que tienes, con una marca por plaza, qué posición falta si no tienes a nadie en ella, y cuántos de tus titulares son importados. El reloj de arena avisa de que a uno le falta una temporada para dejar libre su plaza; el tooltip dice a quién |

- **Con ofertas sin respuesta:** en morado, junto a la barra, lo que reservan, y entre las plazas, las que ocuparían. Se libera si las retiras o te dicen que no.
- Los dos números son los de [Finanzas](finanzas.md#la-pantalla-finanzas), con el mismo desglose al pasar el ratón.
- **Plantilla fija:** mientras juegas un internacional no puedes fichar, aunque la ventana esté abierta.

## Cuando para «Continuar»

«Continuar» para en Inicio con un diálogo que junta todo lo del mercado de ese día. Arriba, cuántos días quedan para el cierre.

| Cuándo | Qué enseña |
| --- | --- |
| **Se abre el mercado** | Lo que tienes para fichar y para sueldos, tus puestos de staff vacíos, a quién se le acaba el contrato este año y los mejores libres de tu región |
| **Novedades del mercado** | Las ofertas que te llegan y lo que te contestan |
| **Algo acaba hoy** | Las ofertas y peticiones que no puedes dejar para mañana. Una oferta sin respuesta se pierde; una petición cuenta como un no |
| **Ya tienes la lista** | Quien vuelve de una [búsqueda](#encargar-una-búsqueda) y las caras de quienes trae. Con el mercado cerrado no para: te lo dice el [Correo](correo.md) |
| **Último día de mercado** | Lo que sigue a medias, que se pierde si no se cierra, y si te falta alguien |

- Pulsa una fila o una cara para abrir su ficha y responder ahí.
- **Si el último día no tienes a nadie en una posición,** «Continuar» se desactiva hasta que fiches. «Buscar en el mercado» te lleva a los jugadores de esa posición. Ejemplo: aceptas un club sin Mid el día en que cierra su mercado; antes de seguir tienes que fichar uno.

## La lista

- **Valor:** un rango, porque nadie sabe la cifra exacta. Ordena por su centro. Más en [Valor y traspasos](finanzas.md#valor-y-traspasos).
- **Contrato:** el año en que acaba; en amarillo si es este.
- **Libre** en verde, en lugar del equipo, es quien no tiene club. **En venta** marca a quien su club quiere vender.
- **Atajos:** «Libres», «Fin de contrato» y «En venta» filtran con un clic. También puedes filtrar por valor y por el año en que acaba el contrato.

## Staff

En **Mercado > Staff** buscas a quien te falta. Arriba eliges el **puesto**: cada uno enseña a quien lo ocupa en tu club y un hueco por cada plaza vacía.

| Columna | Qué dice |
| --- | --- |
| **Rol** | El puesto por el que se le conoce. Puede valer más en otro |
| **Nivel** | Lo bueno que sería en el puesto elegido. Al lado, cuánto mejor o peor que el tuyo; si tienes varios, que el más flojo. Con una plaza vacía no se compara con nadie |
| **Valor** | Un rango, como el de los jugadores |
| **Cláusula** | Lo que cuesta llevárselo de su club. En gris, el mercado está cerrado; en rojo, no te llega el dinero |
| **Contrato** | El año en que acaba; en amarillo si es este |

- Al abrir va primero el mejor en ese puesto y, a igual nivel, el más barato.
- **Libre** en verde es quien no tiene club: no hay cláusula que pagar.
- Pulsa una fila para ver su ficha. En la vista **Contrato** le ofreces el puesto elegido, le renuevas o le despides: [cómo se hace](staff.md#contratar-renovar-y-despedir).

**Ejemplo:** tu head coach tiene nivel 71. Uno de nivel 78 sale con «78 +7».

## El contrato de un jugador

En la ficha de cualquier jugador, la vista **Contrato** dice qué le importa de tu club, qué contrato tiene y qué costaría. Si hay una oferta o una petición suya pendiente, la vista es de eso ([abajo](#ofertas-y-peticiones)).

**La rueda** tiene seis cosas:

| Cosa | A favor o en contra según |
| --- | --- |
| **Dinero** | Si lo que cobra ahora es mucho o poco para lo que vale |
| **Ganar** | El nivel de tu equipo y a qué aspira, frente al suyo |
| **Jugar** | Si tiene más nivel que los de su posición en tu equipo |
| **Su región** | Si jugaría en su región y en un idioma que habla |
| **Su club** | Las temporadas que lleva en él, también antes de tu carrera, y, si es tuyo, cómo le has tratado |
| **Años** | Si por su edad prefiere un contrato largo o corto |

- **Verde hacia fuera** es a favor de tu club y **rojo hacia dentro**, en contra. Cuanto más larga, más pesa.
- **La cuña ancha** es lo que le importa el doble, por su personalidad, que está en el centro.
- **Los años de antes de tu carrera** cuentan hasta 5. Faker lleva 13 temporadas en T1 y cuentan 5; cada una que juegue en tu carrera suma otra. Si cambia de club, empieza de cero.
- Al abrir la ficha se ve el contrato aunque el puntero quede sobre una cuña. Mueve el ratón sobre ella o usa las flechas para ver el porqué. El asterisco marca lo que es una estimación.

**Al lado:** lo que cobra, hasta qué año, lo que pide su club y su **cláusula**, la cantidad fija que permite llevárselo sin negociar con su club. En la barra de arriba, la franja blanca es lo que suele pedirse y la línea amarilla, la cláusula. La de debajo es lo que tienes para fichar: verde si hoy puedes, gris con el mercado cerrado o la plantilla fija. También dice si ocuparía una plaza de importado o la de otro importado, y sale en amarillo si no te quedan. De los tuyos ves lo que puedes pedir por ellos.

**Su residencia** decide si ocupa plaza de importado en tu liga:

| Dice | Qué significa |
| --- | --- |
| **Local** | Es de un país de tu región o empezó la carrera en tu liga. No ocupa plaza |
| **Residente** | Empezó la carrera en otra liga de tu región. No ocupa plaza |
| **Residente desde 2030** | Se lo ganó con cuatro temporadas completas seguidas en tu región. Lo pierde si se va a otra o pasa una temporada entera sin club |
| **Importado: le faltan 2 temporadas** | Ocupa plaza si es titular. Si se va a otra región o pasa una temporada entera sin club, vuelve a empezar |

Los años son una estimación del juego, por eso llevan asterisco: en la realidad hace falta un permiso que nadie publica. Cuando un jugador tuyo se hace residente, **Inicio** lo avisa hasta tu primera serie de la temporada.

**Ejemplo:** Canna, coreano, ficha por un club de la LEC antes de empezar 2027 y no se mueve de la región. En 2030 dice «Importado: le falta 1 temporada», y en la pretemporada de 2031, «Residente desde 2031»: su plaza queda libre.

**Abajo:** los botones de lo que puedes hacer con él. Si uno está apagado, debajo dice por qué: «Te faltan 2,51 M$», «Mercado cerrado» o «Es tu único Top».

| Es | Puedes |
| --- | --- |
| De otro club | **Ofrecer** o **Pagar la cláusula** |
| Agente libre | **Ofrecer** |
| Tuyo | **Renovar**, **Poner en venta** o **Rescindir**, que cuesta su sueldo de esta temporada y se confirma antes |

**Ejemplo:** Chovy es leal, así que «Su club» le importa el doble. Con T1, «Ganar» está en contra porque Gen.G tiene más nivel. Su cláusula es de 5,61 M$ y T1 tiene 3,10 M$: le faltan 2,51 M$.

## Hacer una oferta

«Ofrecer», «Renovar» y «Pagar la cláusula» abren el mismo formulario junto a la rueda. **La rueda cambia mientras mueves la oferta**, así que ves qué le convence antes de enviarla. No dice si aceptará.

| Parte | Qué es |
| --- | --- |
| **Para su club** | El traspaso. No sale al renovar ni con un agente libre. Si llegas a la cláusula, su club no puede negarse, pero el jugador sí |
| **Para él, al año** | Su sueldo |
| **Años** | Hasta qué temporada firma, tres como mucho. Al renovar no puedes darle menos de lo que ya tiene |
| **Fichar y Sueldos** | Lo que te quedaría si dicen que sí |

- **Las cifras** se escriben o se mueven con la barra, también con el teclado. «300000» y «0,3» son lo mismo.
- **En cada barra:** la franja blanca de debajo es lo normal, con su cifra; la marca blanca, su cláusula o lo que cobra ahora; la ámbar, lo que te han pedido. **Lo rayado en rojo es lo que no puedes pagar**, desde «Tu límite».
- **«Pide 0,56 M$»:** si cambias una cifra que te han pedido, este botón la vuelve a poner exacta.
- **Quién contesta:** su club y él, hoy. Un agente libre elige el próximo día de mercado entre todas sus ofertas; hasta entonces puedes cambiarla o retirarla.
- **Tres rondas** por jugador y ventana. Tras cada respuesta, «Cambiar la oferta» sigue desde lo que te pidieron.
- **Un no que él quería evitar:** si su club te rechaza en la tercera ronda y el jugador quería venir, se enfada y pide salir, como los tuyos. A un suplente lo ponen **En venta**.

**Ejemplo:** ofreces por Humanoid 0,56 M$ y 230.000 $ al año. Team Vitality lo vende y él pide 273.216 $. Puedes dárselos o cambiar la oferta en la ronda 2.

## Que negocie el director

Tú negocias siempre, salvo lo que le encargues a tu **director deportivo**. En el formulario de la oferta, **«Que negocie el director»** abre sus límites:

| Límite | Qué es |
| --- | --- |
| **Traspaso máximo** | Solo si hay que pagar a un club |
| **Sueldo máximo** | Al año |
| **Años de contrato** | Exactos. «Sin fijar» son dos, o los mínimos que permitan las reglas |

- **Nunca se pasa de ellos.** «Sin límite» es lo que puede pagar el club. Lo que pones aquí vale **solo para esa operación**, hasta que se cierre.
- **Los límites generales se ponen en Staff.** Con ellos empieza cada encargo, y si los cambias llegan a los que no tienen límites propios.
- **Cuanto mejor es, menos regala:** da entre un 0 % y un 10 % más de lo que le piden. Con quien no tiene club, todos dan un 10 % más, para no perderlo por poco.
- **Si algo no cabe, se para y dice por qué,** como «Pide más que tu sueldo máximo». Pulsa «Que siga el director» y dale otro límite, o sigue tú. En Negociaciones verás «espera otro límite», o que le frenan los límites del club.
- **Al firmar** dice cuánto ha ahorrado de cada límite. También sale en Negociaciones.
- **Si bajas un límite general,** retira sus ofertas que ya no entran, salvo las que tienen límites propios. Las tuyas no las toca.
- **El botón se apaga** si no tienes director, si está en una búsqueda, si es su propio contrato o si esa negociación la empezaste tú.

**Ejemplo:** le pones 300.000 $ de sueldo máximo. El jugador pide 200.000 $ y tu director, de nivel 68, le da un 3,2 % más: firma por 206.400 $ y ha ahorrado 93.600 $ al año.

## Cuando acaba un contrato

Si no renuevas a un jugador, se va al acabar su contrato. La excepción es **el único de su posición**: sigue un año más con el mismo sueldo, para que puedas jugar. Te lo dicen Inicio, hasta tu primera serie, y su ficha.

## Ofertas y peticiones

Las ofertas por tus jugadores, lo que contestan a las tuyas y lo que te piden salen en [Correo](correo.md) y, los más urgentes, en los **avisos de Inicio**, primero lo que caduca antes. Si varios clubes quieren al mismo jugador, el aviso dice la oferta más alta y cuántos más hay. El aviso abre su mensaje y el botón del mensaje, su ficha en «Contrato»; si varios jugadores piden lo mismo el mismo día, abre los contratos de Plantilla. Si hay varias cosas con el mismo jugador, eliges cuál arriba.

**Te ofrecen por un jugador tuyo.** La rueda es la del club que lo quiere: verde es lo que le atrae de irse. En el centro, si se iría o por cuánto al año. Al lado, lo que pagan frente a lo normal y a su cláusula, quién te queda en su posición, su popularidad y lo que tendrías para fichar.

| Botón | Qué pasa |
| --- | --- |
| **Rechazar** | Sigue contigo. Si quería irse, se enfada; el botón lo avisa antes |
| **Pedir más** | Eliges la cifra. **Si pueden pagarla, aceptan en el acto** y contesta él; si no, vuelven con lo máximo que pagan. Hay tres rondas. El botón avisa antes de lo que pasará: si se vende hoy, si además tienen que pagarle lo que pide, si él dirá que no o si es la última ronda y ya no podrá pedir más |
| **Vender** | Falta su sí: si el club puede pagarle el sueldo que pide, se va hoy |

- **Cláusula pagada:** no puedes rechazar ni pedir más. Decide él.
- **Con una jornada a medias** no se contesta nada, tampoco lo que te piden, hasta que acabe.
- **Si no puedes vender**, el botón dice por qué, como «Es tu único Mid».

**Contesta a una oferta tuya.** Ves lo que pide, lo que le ofreciste y lo que cobra ahora, con todas las cifras, y lo que te quedaría para fichar y para sueldos. Son las cifras **de hoy**: si su club se refuerza mientras lo piensas, puede pedir más o dejar de querer venir, y entonces el aviso desaparece. «Darle 273.216 $» acepta su cifra y firma hoy; si es agente libre, elige el próximo día de mercado. «Cambiar la oferta» abre el formulario para probar otra cifra. Si es su club quien pide más, «Pagar» acepta la suya y después decide él.

**Te pide algo.** Tienes 28 días; si no contestas, cuenta como un no. Dice hasta cuándo espera y cómo se cumple:

| Pide | Se cumple | Si te niegas |
| --- | --- | --- |
| **Renovar** | Si le renuevas antes, desde ahí mismo | Lo recuerda al negociar |
| **Jugar más** | Si pasa a ser titular antes | Lo recuerda al negociar |
| **Irse** | Si lo pones en venta, desde ahí mismo. Si lo quitas en esa ventana, rompes tu promesa: el botón te avisa antes | Se enfada, si no lo estaba ya |

- **Competidor**. Si es suplente, pide jugar tras perderse más de un tercio de las series del último split. Los demás esperan a superar la mitad.
- **Leal**. El nivel y los objetivos del club pueden animarlo a quedarse, pero nunca empujarlo a salir. El detalle de «Ganar» indica cuándo los descarta.
- **Ambicioso**. Si el club no jugó playoffs ni torneos internacionales, en noviembre exige más para quedarse. Si eso decide su salida, lo verás en la petición.
- **Mercenario**. Puede pedir renovar con dos temporadas por delante si el sueldo habitual para su valor supera al suyo en más de un 25 %. Si acaba la temporada antes del plazo, no hay penalización.

**Ejemplo:** CTBC Flying Oyster ofrece 0,61 M$ por Vladi, más de lo normal (0,34 a 0,49 M$) y menos que su cláusula (0,85 M$). Se iría por 359.824 $ al año. Si lo vendes, te quedas sin Mid.

## Negociaciones

En **Mercado > Negociaciones** están todas tus ofertas y las que te hacen, una fila por jugador. El número de la pestaña es lo que te toca responder.

| Columna | Qué dice |
| --- | --- |
| **El otro club** | Si lo vende y por cuánto, o cuánto ofrece por el tuyo |
| **Tú** | Lo que ofreciste o lo que tienes que decidir |
| **El jugador** | Si vendría, si se iría o cuánto pide |

- **Te toca responder** va primero, con el último día para hacerlo. «Antes de continuar» avisa de que ese día llega antes del próximo que se juega. Si no contestas, caduca.
- **Esperan respuesta:** decide otro, como un agente libre o un jugador con la cláusula pagada.
- **Cerradas en esta ventana:** cómo acabó cada una y por quién. Se vacía al abrir la siguiente.
- Pulsa una fila para responder o cambiar la oferta en su ficha.

## Encargar una búsqueda

Te falta un Mid y no quieres mirar cien fichas. Pulsa **Encargar búsqueda** y manda a un analista, a tu assistant coach o a tu director deportivo. En **Plantilla**, una posición sin nadie tiene el mismo botón.

| Eliges | Qué es |
| --- | --- |
| **Posición** | Debajo, quién juega ahí ahora y su nivel |
| **Lo quieres** | Para ya, con futuro o que salga barato |
| **Traspaso y sueldo** | Hasta lo que te queda |
| **Edad y nivel** | Si te importan |
| **Quién busca** | Cuánto tarda y si suele acertar. Con mejor ojo para el talento, vuelve antes y trae más nombres: de tres a cinco |

- **Mientras busca no hace su trabajo**, y antes de enviarlo ves qué pierdes. Sin analista, los valores son menos precisos; sin assistant, no hay «Pedir ayuda» en el draft de las series que empiecen; sin director, negocias tú.
- **Quien no volvería antes de que acabe la temporada** sale apagado, con la fecha.
- **Si vuelve con el mercado cerrado**, te avisa: verás la lista, pero no podrás fichar hasta que abra.
- **Si se va del club o cambia de puesto**, te quedas sin lista. También puedes cancelar.

En **Mercado > Búsquedas** están quien busca, con los días que faltan, y las cinco últimas listas. De cada nombre ves por qué lo trae, el traspaso, el sueldo estimado y si querría venir. «Contrato» abre su ficha para ofrecerle. Quien ya fichó por otro club sigue en la lista, apagado. Si tu mercado está abierto ese día, van primero los que puedes fichar ya. Los demás solo completan la lista, con «Su club no puede vender ahora»: el mercado de su liga ya cerró.

Si nadie cumple lo que pediste, dice qué cambio lo arreglaría. «Encargar otra» ya lo trae puesto.

**Ejemplo:** pides un Mid para ya. Tu analista vuelve en 11 días con tres nombres; el primero tiene 4 puntos más de nivel que tu titular y querría venir.

## Movimientos

En **Mercado > Movimientos** ves quién se refuerza en cada liga durante su última ventana. En cada club, arriba, quien llega; debajo, en gris, quien se va; y al lado, lo que ha gastado.

Elige una cara y abajo verás de dónde viene, a dónde va, cuándo, por cuánto y **por qué**: «Mejoran en ADC», «Necesitaban un Top» o «No le renovaron: su manager cuida el gasto». La segunda parte sale cuando el [perfil de su manager](carrera.md) inclinó la decisión. En un fichaje, ves el estilo si un manager Estable no habría elegido al mismo jugador en esa ronda. También puede decidir al comparar a dos jugadores que no encajan del todo con su estilo. Pulsa ese pie para abrir su ficha.

Sus jugadores también les piden renovar o salir, y cada club contesta el día en que se abre su mercado.

**Ejemplo:** Hanwha Life Esports ficha a Aiming, de Kiwoom DRX, por 2,45 M$ porque mejora en ADC.
