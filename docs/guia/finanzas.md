# Finanzas

Plan: [30, finanzas](../plans/30-finanzas.md). Decisiones: [índice](../decisions/README.md#producto-y-alcance).

**En resumen:** el dinero lo lleva la directiva. En cada pretemporada te da dos números: lo que puedes gastar en fichajes y el máximo que puedes pagar en sueldos al año. Los ves en la reunión que abre la temporada; lo que queda de cada uno, en Inicio y en **Finanzas**.

**En euros:** en **Ajustes > General > Moneda** eliges dólares (por defecto) o euros, a un cambio fijo de 1 € = 1,13 $. Solo cambia cómo se ve el dinero: la carrera es la misma y puedes cambiarlo cuando quieras. Los ejemplos de esta guía van en dólares.

## De dónde salen

| Número | Qué lo forma |
| --- | --- |
| **Ingresos del club** | Reparto de la liga, patrocinio, premios (por cada partida ganada la temporada anterior) y [afición](#afición-y-prestigio) |
| **Fichajes** | El 20 % de los ingresos, menos el recorte por objetivos no cumplidos, más la mitad de lo que sobró el año pasado |
| **Tope de sueldos** | El 60 % de los ingresos, y nunca menos de lo que cuesta una plantilla con el sueldo mínimo de la liga |

- **Recorte:** si la temporada anterior el club falló todos sus objetivos, pierde la mitad del presupuesto de fichajes; si falló una parte, lo que toca. Aquí un fallo por poco cuenta entero, no medio como en la confianza de la directiva. El tope de sueldos no baja por eso.
- **Lo que sobra:** pasa la mitad, como mucho otro presupuesto anual.
- Los demás clubes siguen las mismas reglas.

**Ejemplo:** Gen.G empieza 2026 con 16.933.520 $ de ingresos. Son 3.386.704 $ para fichajes y 10.160.112 $ de tope de sueldos.

## Afición y prestigio

Cada club tiene una parte de la afición de su liga, y su puesto en ese reparto es su **prestigio**. El primer año va por la fuerza de los equipos: en la LCK, el primero ingresa por afición el doble que el último. Después cambia un poco cada pretemporada, para ti y para los demás clubes con la misma regla:

| Qué cuenta | Efecto |
| --- | --- |
| **Tu puesto final en la liga** | Te acerca a la afición que tiene un club de ese puesto. Acabar siempre quinto te deja con la de un quinto |
| **Tus títulos** | Suman: Worlds lo que más, después MSI y First Stand, y después tu liga. Una final perdida, la mitad |
| **Lo que ganaron tus rivales** | Los títulos y las finales de los demás clubes de tu liga te restan un poco: la afición de la liga es siempre la misma. Lo tuyo no te resta |
| **Lo populares que son tus jugadores** | Suma si tus cinco jugadores más usados son más populares que la media de tu liga, y resta si lo son menos. Cuenta lo que ganaron en los últimos años, sin el año que acaba: fichar a una estrella se nota en la pretemporada siguiente |

- **El campeón nunca pierde:** si ganas la última final del año de tu liga, esa pretemporada mantienes o subes tu afición, aunque ya tuvieras más de la que toca a un primero. Ganar solo un split anterior no basta.
- **Poco a poco:** en un año, un club gana o pierde como mucho el 8 % de la afición con la que empezó el primero, y dos puestos.
- **El dinero la sigue:** más afición es más dinero de afición y de patrocinio. El patrocinio cuenta además el nivel de tu liga.
- **La directiva también:** con más prestigio [pide más](carrera.md#objetivos-de-la-directiva), y los jugadores ven a un club con más ambición.
- Las segundas divisiones se la reparten a partes iguales y no cambia.

**Ejemplo:** el décimo de la LCK gana la liga y Worlds. Sube lo máximo en un año: ingresa un 16 % más por afición y pasa a noveno. Si sigue ganándolo todo, es el primero en unos siete años.

### Dónde ves tu afición

| Sitio | Qué ves |
| --- | --- |
| **Finanzas > Afición** | Una grada con toda la afición de tu liga. Cada club llena su bloque, y el tuyo va iluminado: en verde, los nuevos de este año; en rojo y sin relleno, los que se han ido. Debajo, qué la movió, de más a menos, y cuánto dinero es |
| **Finanzas > Dinero** | Lo que cambian este año la afición y el patrocinio, junto a cada uno |
| **Reunión de pretemporada** | De qué puesto a cuál pasas, el motivo principal y, en el tooltip, lo que pide ahora la directiva |
| **Inicio** | Un aviso en pretemporada, solo si has cambiado de puesto |
| **Ficha de cualquier club** | Su puesto por afición y su flecha, con los motivos en el tooltip |

- **La flecha** dice cuántos puestos sube o baja. Si no cambia de puesto, pone «Crece», «Estable» o «Baja».
- **El tooltip del dinero** suma todos los motivos. «Reparto de la liga» es lo que se ajusta para que nadie pase del máximo de un año y la afición de la liga siga siendo la misma.
- **El porcentaje** solo sale en el tooltip y es una estimación del juego, no seguidores reales.
- **El primer año** aún no hay flecha ni motivos: la grada se mueve en la pretemporada siguiente.

## Popularidad de un jugador

En una carrera, la ficha de cada jugador dice lo conocido que es hoy: Desconocido, Conocido, Popular o Estrella. Sube al ganar títulos y premios, y baja si deja de ganar: cada éxito se va olvidando en cinco años.

- **La curva** la sigue año a año, con los trofeos en el año en que los ganó. La línea de puntos es el siguiente nivel. A su derecha, los cuatro niveles se llenan hasta donde está hoy, y el trozo verde o rojo es lo que ha cambiado en el último año.
- **El tooltip** dice cuánto le falta para subir, el margen antes de bajar y lo que se olvida el año que viene si no gana nada.
- **La parte más fina de la curva** son los años anteriores a tu carrera. Está estimada con su nivel inicial.
- **«Leyenda»** es una insignia sobre su foto por todo lo que ganó. No se pierde nunca, aunque su popularidad de hoy baje.

**Ejemplo:** en una carrera, Wunder llega a 2029 como «Leyenda» por sus cuatro ligas y su MSI, pero hoy es solo «Popular»: hace años que no gana.

## El dinero de tus decisiones

Lo que ganas o pierdes con una [decisión](correo.md#decisiones) sale con su nombre en el desglose de lo que toca, aquí y en la reunión de pretemporada. Lo que cuenta para el año siguiente está siempre a la vista en «Pendiente para 2027»: el importe si ya es seguro, o los dos posibles si depende de una promesa.

## Pedir más

En esa misma reunión puedes pedir más dinero para fichajes: un 25 % de tu presupuesto anual antes del recorte. Solo una vez por temporada y antes de jugar el primer día, también si cambias de club. Si cierras la reunión sin pedirlo, Inicio tiene el botón «Reunión con la directiva» bajo los objetivos, para volver.

La directiva mira tu reputación y su confianza en ti, sin azar:

| Media de las dos (de 0 a 10.000) | Respuesta |
| --- | --- |
| 7.500 o más | Todo lo que pides |
| De 5.500 a 7.499 | La mitad |
| Menos de 5.500 | Nada |

La respuesta dice el motivo y los dos valores. Si te lo niega, no pasa nada más: no pierdes confianza ni presupuesto.

**Ejemplo:** con 2.431 de reputación y la confianza completa, la media es 6.215: te da la mitad, «aún te falta reputación».

## La pantalla Finanzas

Está en la barra lateral, y el panel «Finanzas» de Inicio también la abre. Solo informa: aquí no se cambia nada. Tiene dos vistas, «Dinero» y «[Afición](#dónde-ves-tu-afición)». Esto es lo que hay en «Dinero»:

| Parte | Qué dice |
| --- | --- |
| **Puedes gastar… en fichajes** | Lo que queda: el presupuesto de la directiva, más las ventas, menos lo gastado y lo reservado en ofertas sin respuesta |
| **Puedes pagar… más en sueldos** | El margen hasta el tope. Si tu liga tiene un tope propio, cuenta el más bajo de los dos |
| **Entra este año, Se reparte, A dónde va** | El recorrido del dinero: de dónde viene, cuánto va a fichajes, a sueldos y al club, y en qué se usa |
| **Contratos** | Cada jugador y miembro del staff con su puesto y su sueldo al año, agrupados por el año en que acaban |

- **Colores:** azul es gastado, morado es esperando respuesta, verde es libre y rojo es por encima del tope.
- **El porqué de cada cifra** sale al pasar el ratón o al llegar a ella con el tabulador: la cantidad exacta y su desglose.
- **Se lo queda el club:** solo un 80 % de los ingresos va a fichajes y sueldos. El resto son los gastos del club, más el recorte por objetivos no cumplidos y lo que la directiva permite en sueldos pero el tope de tu liga no.
- **Extra de la directiva:** lo que sobró el año pasado y lo concedido al pedir más. Es solo para fichajes y se suma a los ingresos del club, igual que las ventas.
- **Lo pone el club:** aparece si los sueldos pasan de lo que deja el dinero del año. El club paga la diferencia.
- **Por encima del tope:** los contratos firmados se respetan, pero no puedes fichar hasta bajar de él. Solo puedes renovar a alguien si con su nuevo sueldo vuelves a estar bajo el tope.
- **El asterisco** marca lo estimado: los contratos reales no son públicos, y el tope de la LCK tampoco.

**Ejemplo:** la directiva de Gen.G permite 10.160.112 $ en sueldos, pero el tope de la LCK es de 8.500.000 $. Cuenta el de la LCK.

## Valor y traspasos

El valor dice cuánto vale una persona hoy, jugador o staff. Lo ves en su ficha y, los jugadores, también en el [Mercado](mercado.md).

- **Es un rango** porque lo estima el mejor entre tus analistas (Detectar talento) y tu director deportivo (su nivel). Cuanto mejor es, más estrecho; sin ninguno, es el más ancho. La cifra real siempre está dentro, pero no tiene por qué estar en el centro.
- **Por qué vale eso** sale al pasar el ratón por el valor: quién lo estima y qué sube o baja la cifra, cada cosa con una barra de una a tres partes.

| Qué cuenta | Qué se lee |
| --- | --- |
| Nivel | «Nivel alto», «Nivel medio» o «Nivel bajo» |
| Edad, solo en jugadores | «Aún mejora» o «Va a menos», según lo que se espera de los dos próximos años |
| Liga | «Liga que paga bien» o «Liga que paga poco» |
| Puesto, solo en el staff | «Puesto bien pagado» o «Puesto menos pagado» |
| Títulos, solo en jugadores | «Títulos recientes»: cada liga ganada en un año suma un 10 %, aunque sean varios splits, y cada internacional, un 15 % |
| Premios, solo en jugadores | «Premios recientes»: ser MVP de una liga suma un 10 % y estar en su primer equipo ideal, un 5 % |

- **Títulos y premios** cuentan si son de las dos últimas temporadas o de la que está en juego, y juntos suman como mucho un 25 %. Los títulos cuentan primero: si ya llegan al 25 %, los premios no suman nada y no salen en la lista. El sueldo que pide sigue al valor. Los contratos ya firmados no cambian.
- **Sus rivales:** la ficha pone su foto entre las de quienes valen justo más y justo menos en su misma posición y liga, y dice su puesto. El asterisco avisa de que es una estimación: su rango se solapa con el de otro y el orden real puede ser distinto.
- **El contrato no cambia el valor**, solo el precio de traspaso: cuantos más años le quedan, más pide su club, y nunca más que su [cláusula](mercado.md#el-contrato-de-un-jugador).

**Ejemplo:** «1,6–2,1 M$» y «2.º ADC*» quiere decir que vale entre 1,6 y 2,1 millones y que, por lo que se ve, solo hay un ADC más caro en su liga.
