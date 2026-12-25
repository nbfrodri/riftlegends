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

En la ficha de cualquier jugador, la vista **Contrato** dice qué le importa de tu club, qué contrato tiene y qué costaría. Todavía no se puede ofrecer nada desde ahí.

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

## En camino

- Hacer ofertas, renovar y vender desde la ficha, y ver tus negociaciones y los fichajes de los demás ([plan 17](../plans/17-mercado.md#4-troceado)).
