# Mercado

Plan: [17, mercado](../plans/17-mercado.md). Decisiones: [índice](../decisions/README.md#producto-y-alcance).

**En resumen:** en la barra lateral, **Mercado** enseña a todos los jugadores de tu carrera con lo que valen y cuándo acaban contrato. Arriba ves si puedes fichar y con qué. En el Sandbox es solo una lista de consulta, sin dinero ni contratos.

## Arriba: ventana y límites

| Parte | Qué dice |
| --- | --- |
| **Abierto o Cerrado** | Si se puede fichar ahora, y hasta qué día o desde cuál. «Cierra al continuar» avisa de que la ventana acaba antes del siguiente día que se juega, y «Abre al continuar», de que empieza antes |
| **Para fichar** | Lo que queda del presupuesto de fichajes. En blanco con el mercado cerrado: el dinero está, pero no se puede usar |
| **Para sueldos** | El margen hasta el tope. Si lo pasas, dice por cuánto y sale en rojo |
| **Jugadores** | Los que tienes, con una marca por plaza, y cuántos de tus titulares son importados |

- Los dos números son los de [Finanzas](finanzas.md#la-pantalla-finanzas), con el mismo desglose al pasar el ratón.
- **Plantilla fija:** mientras juegas un internacional no puedes fichar, aunque la ventana esté abierta.

## La lista

- **Valor:** un rango, porque nadie sabe la cifra exacta. Ordena por su centro. Más en [Valor y traspasos](finanzas.md#valor-y-traspasos).
- **Contrato:** el año en que acaba; en amarillo si es este.
- **Libre** en verde, en lugar del equipo, es quien no tiene club. **En venta** marca a quien su club quiere vender.
- **Atajos:** «Libres», «Fin de contrato» y «En venta» filtran con un clic. También puedes filtrar por valor y por el año en que acaba el contrato.

## El contrato de un jugador

En la ficha de cualquier jugador, la vista **Contrato** dice qué le importa de tu club, qué contrato tiene y qué costaría. Si hay una oferta o una petición suya pendiente, la vista es de eso ([abajo](#ofertas-y-peticiones)). Todavía no puedes hacer tú la primera oferta.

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
- Pasa el ratón o usa las flechas para ver el porqué. El asterisco marca lo que es una estimación.

**Al lado:** lo que cobra, hasta qué año, lo que pide su club y su **cláusula**, la cantidad fija que permite llevárselo sin negociar con su club. La barra es lo que tienes para fichar: verde si hoy puedes, gris con el mercado cerrado o la plantilla fija. También dice si ocuparía una plaza de importado o la de otro importado, y sale en amarillo si no te quedan. De los tuyos ves lo que puedes pedir por ellos.

**Abajo:** qué puedes hacer con él y, si no puedes, por qué: «Te faltan 2,51 M$», «Mercado cerrado» o «Es tu único Top».

**Ejemplo:** Chovy es leal, así que «Su club» le importa el doble. Con T1, «Ganar» está en contra porque Gen.G tiene más nivel. Su cláusula es de 5,61 M$ y T1 tiene 3,10 M$: le faltan 2,51 M$.

## Ofertas y peticiones

Las ofertas por tus jugadores, lo que contestan a las tuyas y lo que te piden salen en los **avisos de Inicio**, primero lo que caduca antes. Pulsa el aviso y se abre su ficha en «Contrato». Si hay varias cosas con el mismo jugador, eliges cuál arriba.

**Te ofrecen por un jugador tuyo.** La rueda es la del club que lo quiere: verde es lo que le atrae de irse. En el centro, si se iría o por cuánto al año. Al lado, lo que pagan frente a lo normal y a su cláusula, quién te queda en su posición, su popularidad y lo que tendrías para fichar.

| Botón | Qué pasa |
| --- | --- |
| **Rechazar** | Sigue contigo. Si quería irse, se enfada; el botón lo avisa antes |
| **Pedir más** | Eliges la cifra. **Si pueden pagarla, aceptan en el acto** y contesta él; si no, vuelven con lo máximo que pagan. Hay tres rondas. El botón avisa antes de lo que pasará: si se vende hoy, si además tienen que pagarle lo que pide, si él dirá que no o si es la última ronda y ya no podrá pedir más |
| **Vender** | Falta su sí: si el club puede pagarle el sueldo que pide, se va hoy |

- **Cláusula pagada:** no puedes rechazar ni pedir más. Decide él.
- **Con una jornada a medias** no se contesta nada, tampoco lo que te piden, hasta que acabe.
- **Si no puedes vender**, el botón dice por qué, como «Es tu único Mid».

**Contesta a una oferta tuya.** Ves lo que pide, lo que le ofreciste y lo que cobra ahora, con todas las cifras, y lo que te quedaría para fichar y para sueldos. Son las cifras **de hoy**: si su club se refuerza mientras lo piensas, puede pedir más o dejar de querer venir, y entonces el aviso desaparece. «Darle 273.216 $» acepta su cifra y firma hoy; si es agente libre, elige el próximo día de mercado. Si es su club quien pide más, «Pagar» acepta la suya y después decide él.

**Te pide algo.** Dice hasta cuándo espera y cómo se cumple:

| Pide | Se cumple | Si te niegas |
| --- | --- | --- |
| **Renovar** | Si le renuevas antes | Lo recuerda al negociar |
| **Jugar más** | Si pasa a ser titular antes | Lo recuerda al negociar |
| **Irse** | Si lo pones en venta, desde ahí mismo | Se enfada, si no lo estaba ya |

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

## Movimientos

En **Mercado > Movimientos** ves quién se refuerza en cada liga durante su última ventana. En cada club, arriba, quien llega; debajo, en gris, quien se va; y al lado, lo que ha gastado.

Elige una cara y abajo verás de dónde viene, a dónde va, cuándo, por cuánto y **por qué**: «Mejoran en ADC», «Necesitaban un Top» o «Acabó su contrato». Pulsa ese pie para abrir su ficha.

**Ejemplo:** Hanwha Life Esports ficha a Aiming, de Kiwoom DRX, por 2,45 M$ porque mejora en ADC.

## En camino

- Las ofertas y las peticiones de este apartado llegarán a tu carrera cuando puedas hacer las tuyas ([#1886](https://github.com/nbfrodri/riftlegends/issues/1886)).

- Hacer ofertas, renovar y poner en venta desde la ficha ([plan 17](../plans/17-mercado.md#4-troceado)).
