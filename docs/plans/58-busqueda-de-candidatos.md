# Plan 58: búsqueda de candidatos

- **Estado:** aprobado por el usuario (26-12-2026), con las [decisiones de §8](#8-decisiones-del-usuario-26-12-2026); troceado en [§5](#5-troceado) (#2116–#2120 y #1638). Petición del usuario del 26-12: que alguien del staff busque jugadores para el equipo, y también staff.
- **Fase:** 6 para buscar entre los conocidos; 7 para las regiones y el SoloQ, con el [plan 19](19-scouting.md).
- **Depende de:** ficha «Contrato» y formulario de oferta (#1886), días de mercado (#1741, #1743), staff en el Mercado (#1943, #1944) y el correo ([plan 56](56-correo-del-manager.md)).
- **Ya decidido y no se reabre:** lo ajeno se ve como estimación (plan 19); lo que quiere un jugador se ve en su ficha, sin su listón (plan 17); la IA usa las mismas funciones que el usuario (plan 52); cada cosa que cambia algo se ve (16-12).

**Conclusión.** Un **encargo**: dices qué te falta y con qué dinero, lo hace alguien de tu staff, tarda unos días y vuelve con una lista de tres a cinco nombres con su motivo. Sirve igual para jugadores y para staff. Los clubes de la IA ya hacen esa lista cada vez que fichan; el usuario, no. Lo que aporta sobre los filtros es **quién querría venir**: de los que encajan en nivel y dinero, solo firmaría uno de cada tres ([§3](#3-qué-aporta-sobre-los-filtros)).

## Cómo se le explica al jugador

Te falta un Mid y no quieres mirar cien fichas. Encargas la búsqueda a tu analista, a tu assistant o a tu director deportivo: qué posición, cuánto puedes pagar y si lo quieres para ya o con futuro. En unos días te escribe con unos pocos nombres: por qué cada uno, cuánto costaría y si querría venir. Mientras busca no hace su trabajo de siempre. Cuanto mejor detecta el talento, antes vuelve y mejor ordena la lista. Desde ahí abres la ficha y ofreces.

| Dónde | Qué ve |
| --- | --- |
| Mercado, botón «Encargar búsqueda» | Jugador o staff; posición o puesto; dinero para el fichaje y para el sueldo, con lo que te queda; edad; «Para ya», «Con futuro» o «Que salga barato». Y quién lo hace, con los días que tardará y lo que deja de hacer |
| Plantilla y Staff, en un hueco | El mismo botón, con la posición o el puesto ya puestos |
| Mercado > Búsquedas | La que está en marcha, con los días que faltan y «Cancelar», y las cinco últimas listas |
| Correo | «Tu analista ha encontrado cuatro Mids», con sus caras. Se abre la lista |
| La lista | Por persona: el motivo principal con su cifra, precio o cláusula, sueldo estimado, si querría venir y un botón a «Contrato» |
| Staff | «Buscando un Mid, vuelve el 14 de junio», en quien lo hace |

Ejemplo:

```
Un Mid por menos de 0,5 M$, para ya                    Lo buscó tu assistant, 9 días
1  Mejora a tu Mid en 4 puntos       0,21 a 0,28 M$    unos 180.000 $ al año   Querría venir
2  Acaba contrato: su club lo da     0,08 a 0,11 M$    unos 150.000 $ al año   Querría venir
3  19 años y ya es como el tuyo      0,40 a 0,52 M$    unos 120.000 $ al año   Habría que convencerle
```

Si no hay nadie, dice qué lo impide: «Con 0,5 M$, nadie mejora a tu Mid. Con 0,8 M$, tres».

## 1. Lista de tests

### La lista (`packages/core/career/search`, puro)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| L1 | Todos los de la lista cumplen lo pedido: posición, dinero, sueldo, edad y nivel (fast-check) | Cláusula igual al dinero que hay |
| L2 | **No filtra nada oculto:** dos carreras que solo se distinguen en lo que el usuario no ve (valor exacto dentro del mismo rango, listón, cómo le ha tratado su club, pico propio) dan la misma lista, el mismo orden y los mismos textos (fast-check) | Valor justo en el borde del rango |
| L3 | Usa el mismo desglose que un club de la IA (`rankOptions`); «Para ya», «Con futuro» y «Que salga barato» son los pesos de los perfiles Ganar ya, Cantera y Ahorrador | Empate: por id |
| L4 | «Querría venir», «Habría que convencerle» y «Difícil» salen de lo que ya enseña su ficha. Los difíciles solo entran si no hay otros tres | Agente libre; nadie querría |
| L5 | Cada nombre lleva de uno a tres motivos, con su cifra, y ninguno se inventa: sale del desglose o de un dato público | Sin ningún motivo a favor: no entra |
| L6 | Sin candidatos, da el límite que falla y la cifra mínima con la que habría alguno | Ni con todo el dinero hay nadie |
| L7 | **Mejor ojo, mejor lista:** con más Detectar talento nunca tarda más ni trae menos nombres (fast-check); en 200 búsquedas, el valor real de lo recomendado por lo que cuesta no es peor con 90 que con 30 | Atributo 0 y 100 |
| L8 | Mira a cada candidato una vez (se cuenta el trabajo, no el tiempo) | Carrera con segundas divisiones y agentes libres: unos 1.800 |
| L9 | Staff: lo mismo con nivel en el puesto y cláusula fija; el que ya tienes no sale | Libre fuera de ventana: se puede fichar |
| L10 | **Primero los fichables:** con tu mercado abierto, nadie que no se pueda fichar ese día quita el sitio a uno que sí y que cumple lo pedido (fast-check); los fichables salen delante | Tu mercado cerrado: el orden de siempre. Ningún fichable: la lista entera con el aviso |

### El encargo (`packages/core/career`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| E1 | Lo hace un analista, el assistant o el director deportivo que tenga su puesto; una búsqueda por persona | Los tres puestos vacíos: botón desactivado con el motivo |
| E2 | Mientras dura, su puesto cuenta como vacío para lo que dice [§4](#qué-deja-de-hacer); al volver, todo queda como estaba | Dos analistas: cuenta el otro |
| E3 | La lista se hace el día que vuelve, con el mundo de ese día | El elegido fichó ayer por otro: no sale |
| E4 | Si deja el club o el puesto, o cambias de club, la búsqueda se cierra sin lista y lo dice | Le pagan la cláusula a mitad |
| E5 | Con la ventana abierta, «Continuar» para el día que llega la lista; con la ventana cerrada, no | Llega el último día del mercado |
| E6 | Cerrar y reabrir da lo mismo; una carrera anterior abre sin búsquedas | A mitad de una |
| E7 | Ninguna partida cambia: mismos hechos de series con y sin búsquedas | Buscar con una serie esa semana |

### Pantalla (`apps/desktop`)

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| U1 | Encargo, espera, lista y lista vacía caben a 1280×720 en ES y EN | Cinco nombres largos |
| U2 | Quien fichó por otro después de la lista sigue en ella, apagado, con su club nuevo | Los cinco |
| U3 | E2E: encargar un Mid, continuar, abrir la lista desde el correo, ofrecer desde «Contrato» | Teclado y lector |

## 2. Qué hay hoy

| Pieza | Qué hace | Qué falta |
| --- | --- | --- |
| Filtros del Mercado | Posición, edad, nivel, valor, contrato y liga | No saben quién querría venir ni suman traspaso y sueldo |
| Ficha > Contrato | Lo que le importa de tu club, de uno en uno | Comparar |
| **Clubes de la IA** (`market-shortlist.ts`) | **Ya hacen la lista:** por cada hueco o posición floja, quién mejora al titular y pueden pagar, ordenado por el desglose y el perfil de su manager. Prueban con tres por ronda, sin coste ni espera | No prevén si querrá: ofrecen y ven |
| IA con staff | Nada aún; #1765 le da la misma función | — |
| Ojeadores (plan 19, Fase 7) | Encargo pagado por región; estrechan rangos y descubren SoloQ | No contestan «búscame un Mid» |
| Director deportivo (#1621) | Negocia dentro de tus límites y puede llevar un encargo | — |

## 3. Qué aporta sobre los filtros

Medido el 26-12 con el contenido real al empezar una carrera: nueve clubes, sus cinco posiciones y dos semillas, 90 búsquedas de alguien como mucho un punto por debajo del titular y que quepa en el dinero.

| Pregunta | Respuesta |
| --- | --- |
| ¿Cuántos encajan en posición, nivel y dinero? | 14 de mediana |
| ¿Cuántos de ellos firmarían, con hasta un 30 % más del sueldo estimado? | 5 de mediana. En 8 de 90 búsquedas, ninguno |
| ¿Se puede saber con lo que ya enseña la ficha? | Casi siempre: «Querría venir» firma en 408 de 414; «Habría que convencerle», en 179 de 478; «Difícil», en 7 de 624 |

En la muestra inicial hacía falta abrir 14 fichas para comparar el interés. No se midió si su club vendería, ni el staff, ni una carrera avanzada, donde también cuenta cómo le ha tratado su club, que no se ve.

**Comprobación de #2116 (29-12-2026).** Al crear la carrera con G2 Esports, Fnatic, T1, Gen.G, Cloud9, Team Liquid, Dignitas, Hanwha Life Esports y DetonatioN FocusMe, semillas 7 y 11, repetimos las 90 búsquedas. Exigimos como mínimo el nivel del titular menos un punto, plaza, cupo de importados y dinero para el precio y el sueldo estimados. Encajaron 9 de mediana y firmaron 3. En 20 búsquedas no firmó nadie.

Se mantienen los cortes de −2 y −15 puntos. Comparamos el mejor plazo de uno a tres años al sueldo estimado con la respuesta real al subirlo hasta un 30 %, sin pasar el tope. Firmaron 334 de 336 en «Querría venir», 142 de 351 en «Habría que convencerle» y 5 de 556 en «Difícil».

## 4. Diseño

### Qué cambia según quién busca

Solo cuenta **Detectar talento**, el atributo que ya valora a jugadores y staff (plan 29 §4). Nadie trae datos falsos: las cifras son siempre las del Mercado.

| Detectar talento | Tarda | Trae |
| --- | --- | --- |
| Hasta 50 | De 11 a 14 días | 3 nombres |
| De 51 a 75 | De 8 a 11 días | 4 nombres |
| Más de 75 | De 5 a 8 días | 5 nombres |

- **Orden:** estima el coste a partir del centro del rango público. Cuanto mejor ojo tiene, menos se aparta de ese centro. Solo cambia el orden. Para filtrar y mostrar se usa el precio del Mercado, limitado por la cláusula. Con mal ojo pone primero a quien cree una ganga. En la Fase 7, también con el nivel como él lo ve.
- **Primero los fichables (D5):** si vuelve con tu mercado abierto, van delante, en ese mismo orden, los agentes libres y aquellos cuyo club puede vender ese día. Los demás solo completan la lista, con «Su club no puede vender ahora». Nadie entra sin cumplir lo pedido. Los difíciles siguen solo hasta completar tres (L4), sean fichables o no. Con tu mercado cerrado no cambia nada.
- **Medida de D5:** 4.680 listas de seis clubes reales (G2, Fnatic, T1, Gen.G, Cloud9 y Bilibili), semillas 7 y 11, cada seis días de sus ventanas, al empezar la carrera y sin nivel mínimo. Cambia el 22 %. Los nombres fichables pasan del 90 % al 99,5 %. El nivel medio baja 0,5 puntos en total y 2,3 en las listas que cambian (de 76,9 a 74,5). Con un nivel mínimo en el encargo, nadie baja de él.
- **Cuánto se fía:** la lista dice «Lo tiene claro», «Bastante seguro» o «Con dudas», según ese mismo atributo.
- **Comprobación de L7:** en 200 búsquedas de un Top barato (semillas 0 a 199 de la liga de prueba), el valor real del primer recomendado dividido por el traspaso más un año de sueldo fue de media 2,80 con Detectar talento 90 y 2,48 con 30.

### Qué deja de hacer

Su puesto cuenta como vacío, con las reglas que ya existen para un puesto vacío. No hay penalizaciones nuevas.

| Quién | Mientras busca |
| --- | --- |
| Analista | Los rangos de valor del Mercado los da el siguiente analista; sin otro, son los más anchos. La previa da una palabra en vez del rango de victoria |
| Assistant | Sin «Pedir ayuda» en las series que empiezan mientras busca: «Tu assistant coach está buscando candidatos» |
| Director deportivo | Negocias tú (D3 del [plan 30](30-finanzas.md#director-deportivo)) |

- **La lectura del meta no cambia:** la usa el draft delegado, y una búsqueda no debe tocar una partida (E7).
- **El head coach no busca:** su puesto es la partida. Los coaches de posición y el psicólogo, tampoco: hoy no dejarían de hacer nada, así que saldría gratis.
- **Casi todos los clubes pueden:** de los 58 de las ligas top, 57 tienen assistant o analista, y solo 23 tienen analista. Es un motivo para contratarlo.

### Si querría venir

La cuenta de `market.outlook`, con el sueldo estimado y los mejores años, sin el listón oculto (±3 puntos) y con lo que el usuario puede ver. «Querría venir», desde −2; «Habría que convencerle», desde −15; menos, «Difícil». Los cortes se comprobaron en §3.

**Motivos posibles:** mejora al titular; acaba contrato; está libre o en venta; fue suplente más de la mitad del último split; jugaría en su región; cuesta menos que otros de su nivel; joven que aún mejora. Que alguien esté descontento con su club **no se sabe** y no se dice: solo los signos públicos.

Se enseñan como mucho tres, por este orden de utilidad, igual para los tres perfiles:

| # | Motivo | Cifra |
| --- | --- | --- |
| 1 | Cubre el hueco, o mejora al titular | Su nivel, o los puntos que le saca |
| 2 | Está libre | — |
| 3 | Acaba contrato | La temporada |
| 4 | Está en venta | Lo que pediría su club |
| 5 | Cuesta menos que otros de su nivel | Cuánto menos, en %: traspaso más un año de sueldo, frente al del medio de los demás de su posición y nivel. Desde un 20 %, y con tres con quienes comparar |
| 6 | Joven que aún mejora | Su edad |
| 7 | Fue suplente más de la mitad del último split | El % de series que no jugó. No se dice de quien ha llegado al club esta temporada |
| 8 | Volvería a su región | Los puntos de «Su región» en su decisión |

- **Su región** es la del club donde empezó la carrera, como en su decisión. Por eso no sale al empezar: solo cuando alguien se ha ido a otra.
- **El último split** sale de las series de la temporada en juego. En la offseason aún no hay ninguna, y el motivo no sale.

**Sin candidatos**, el límite es uno de estos:

| Límite | Cuándo |
| --- | --- |
| `squadFull` | No queda plaza en la plantilla. No se mira a nadie |
| `importSlots` | Alguien cumple todo lo pedido, pero sería un importado de más |
| Dinero, sueldo, edad o nivel | La cifra más cercana con la que habría alguien |
| `noMatch` | Nadie, tampoco cambiando lo pedido. Incluye a quien necesita a la vez otra cifra y una plaza de importado |

### Un solo sistema con los ojeadores

| Quiero | Con qué |
| --- | --- |
| Mirar yo | Filtros |
| Que alguien me lo busque | **Encargo** |
| Que alguien negocie | Director deportivo |

Cambia P2 del plan 19 ([D3](#8-decisiones-del-usuario-26-12-2026)): el ojeador de la Fase 7 deja de ser algo aparte y pasa a ser **el mismo encargo con un campo más, «Dónde»**.

| Dónde | Qué da | Cuesta | Fase |
| --- | --- | --- | --- |
| Entre los conocidos | La lista | Su tiempo | 6 |
| Una región y su SoloQ | Lo de G3–G5 del plan 19: estrecha los rangos de esa región y descubre a quien nadie conoce. Con «qué busco», además, la lista | Su tiempo y dinero de fichajes (P3 no cambia) | 7 |

En la Fase 7, además, cada candidato de una lista sube un paso de conocimiento (#2120): sus rangos se estrechan.

### Paridad con la IA

- **Buscar jugadores:** ya lo hace, con la misma función y sin esperar. El encargo da al usuario lo que la IA tiene; por eso la IA no deja a nadie sin puesto. Los días son un coste solo del usuario, que a cambio puede mirar él y fichar hoy.
- **Buscar staff:** con #1765, la misma función.
- **Regiones:** #1768 no cambia.

### Hechos y datos guardados

| Hecho | Campos |
| --- | --- |
| `search.started` | `person`, `need`, `day`, `until` |
| `search.finished` | `person`, `found`: por candidato, id, motivos y si querría; o el límite que falla; o por qué se cerró |

En el estado van la búsqueda en marcha y las cinco últimas listas, en campos opcionales, como los del mercado: **sin migración**. Precio, sueldo y club se leen al abrir la lista, no se guardan. **`SIM_VERSION` no sube.**

## 5. Troceado

| # | Fase | Issue | Tests | Depende de |
| --- | --- | --- | --- | --- |
| 1 | 6 | [#2116](https://github.com/nbfrodri/riftlegends/issues/2116) `feat(core)`: rank candidates for a need, with reasons and interest | L1–L8 | — |
| 2 | 6 | **Hecho** [#2117](https://github.com/nbfrodri/riftlegends/issues/2117) `feat(career)`: a staff member searches for some days and comes back with a list | E1–E7 | 1, #1741, #1743 |
| 3 | 6 | **Hecho** [#2118](https://github.com/nbfrodri/riftlegends/issues/2118) `feat(desktop)`: order a search and read its list in the market and the mail | U1–U3 | 2, #1886, #2123 (correo) |
| 4 | 6 | [#2119](https://github.com/nbfrodri/riftlegends/issues/2119) `feat(career)`: search for staff too | L9 y su parte de U1 | 3, #1943, #1944 |
| 5 | 7 | [#1638](https://github.com/nbfrodri/riftlegends/issues/1638) `scouting`: send a staff member to a region to discover its solo queue players | G3–G5 y G7 del plan 19 | 2, #1056 |
| 6 | 7 | [#2120](https://github.com/nbfrodri/riftlegends/issues/2120) `scouting`: candidates of a search become better known | El de su issue, como G2 del plan 19 | 2, 5, #1637 |

**Paso 2 (#2117).** `search.start` y `search.cancel` permiten un encargo por analista, assistant o director deportivo (#1621). `market.searches` devuelve quién está disponible, los encargos y las cinco últimas listas. La lista se hace tras los fichajes de ayer y antes de las series de hoy. Se excluye a quien ya fichó esta temporada. Si cambia el puesto o el club, o se abre otra temporada, el encargo se cierra sin lista y el hecho indica el motivo. El correo queda para #2118.

**Paso 3 (#2118).** El botón está en el Mercado y en Plantilla, junto a cada posición sin nadie; en Staff llega con #2119. `search.start` rechaza a quien no volvería antes de la última serie de la temporada, y el diálogo lo enseña antes. La lista lee al abrirse el sueldo habitual y si alguien ya fichó. En el correo, que te quiten a quien busca o que acabe la temporada también se cuenta; cancelar, no.

Cada texto de «Mientras busca» sale cuando su sistema existe: el del assistant ya está en el draft (#1626); el del director, en el botón de encargarle una oferta y en sus instrucciones de Staff ([plan 30](30-finanzas.md#hecho-en-1621)). El paso 1 separa de `market-shortlist.ts` la parte que puntúa; la disponibilidad del día se queda allí. El paso 3 actualiza `docs/guia/mercado.md` y pide el visto bueno del diseño con capturas.

## 6. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| La lista llega cuando ya cerró el mercado | Se puede encargar con la ventana cerrada, dice qué día vuelve antes de confirmar y E5 |
| Comparar el rango ancho y el estrecho de un valor acerca a la cifra exacta | Ya se puede hoy, vaciando el puesto de analista. No lo empeora; si se arregla, es en `value-range.ts` |
| Con «Querría venir» se ficha sin fallar | Es lo que ya dice la ficha. Su club aún puede pedir más, y otro puede adelantarse |

## 7. Crítica: ¿es un filtro con más pasos?

| Objeción | Respuesta |
| --- | --- |
| **La cuenta se puede dar al instante.** Un botón «Candidatos», o una columna «Querría venir» en la tabla, con el paso 1 y media pantalla | Cierto. Es la versión más barata, dos PR en vez de cuatro, y lo mejor si solo importa la utilidad. Pierde lo que pidió el usuario: que lo haga una persona tuya, que importe quién es y que cueste algo. El usuario eligió el encargo ([D1](#8-decisiones-del-usuario-26-12-2026)) |
| **Entonces, ¿esperar no es un estorbo?** | En parte. Por eso son días, no semanas, no bloquea nada y quien tenga prisa sigue teniendo filtros y fichas. Lo que no hay que hacer es poner además la columna en la tabla: nadie encargaría nada |
| **En la Fase 6 el ojeador no sabe nada que tú no puedas ver** | Sí: hoy los atributos se ven exactos. Ahorra trabajo, no descubre. En la Fase 7, con rangos y SoloQ, sí descubre |
| **El coste es pequeño con varios analistas** | Es a propósito: tener más staff da margen. Con uno solo, se nota en todo el Mercado |
| **Cuatro PR más en una fase con cien pendientes** | Ninguno bloquea a otro issue. El usuario los quiere en la 6 ([D4](#8-decisiones-del-usuario-26-12-2026)) |

**Ya recortado:** datos falsos de un mal ojeador, varios encargos por persona, presupuesto propio de ojeo, un puesto nuevo de ojeador y avisos de jugadores descontentos.

## 8. Decisiones del usuario (26-12-2026)

Las cuatro recomendaciones, aprobadas por el usuario.

| # | Pregunta | Decisión |
| --- | --- | --- |
| D1 | ¿Cómo pides candidatos? | **Se lo encargas a alguien de tu staff** y vuelve en unos días; no hay un botón que dé la lista al momento |
| D2 | ¿Qué cuesta? | **Mientras busca, esa persona no hace su trabajo.** El dinero, solo para enviarla a otra región |
| D3 | ¿Los ojeadores por región son lo mismo? | **Sí, el mismo encargo,** eligiendo dónde busca; lo hace una persona tuya. Cambia P2 del plan 19 |
| D4 | ¿Cuándo? | **Entre los conocidos, en la Fase 6;** las regiones, en la 7 |
| D5 | ¿Y si su club no puede vender el día que vuelve? (31-12) | **Primero los fichables.** Los demás solo completan la lista, con su aviso. Confirmado tras ver la medida del §4 |
| D6 | ¿Cómo se ve si querría venir? (31-12) | **Un círculo de línea** con visto, interrogación o aspa, igual en Negociaciones. Pantallas de Búsquedas centradas, aprobadas |

## 9. Qué cambia en otros planes

- [Plan 19](19-scouting.md): P2 y «Ojeadores» son este encargo. La calidad es la de quien va, no la del mejor analista.
- [Plan 17](17-decisiones-de-jugadores.md): la lista que llega con la ventana abierta entra en «algo te toca» (P8).
- [Plan 29](29-staff.md#4-qué-sistema-lee-cada-atributo) y su [ampliación](29-staff-contratacion.md): «Búsqueda de candidatos» en la tabla de sistemas; «Ver candidatos» de un puesto vacío convive con «Encargar búsqueda».
- [Plan 52](52-ia-de-los-clubes.md#3-inventario-qué-decide-el-usuario-y-qué-hace-la-ia): fila 25 del inventario.
- [Plan 56](56-correo-del-manager.md): un mensaje más del staff, para leer.
