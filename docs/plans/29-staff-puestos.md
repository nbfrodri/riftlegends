# Ampliación del plan 29: menos puestos y un segundo puesto

- **Estado:** aprobado por el usuario (30-12-2026; [decisiones](#4-decisiones-del-usuario-30-12-2026)). Lo pidió él: un club no debería necesitar tanta gente.
- **Amplía:** [plan 29](29-staff.md) (puestos y cupos) y [contratación](29-staff-contratacion.md).
- **Cambia** la decisión del 11-12 «un puesto por persona y cupos». Hoy hay 11 puestos (12 con el director deportivo, #1621) y los clubes reales tienen 2,6 personas de staff de media en nuestros datos.
- **No cambia:** los puestos los asigna el manager, cada uno rinde según sus atributos, y el sueldo es el de su mejor puesto (22-12).

## Cómo se le explica al jugador

Tu staff tiene siete puestos: head coach, assistant coach, dos analistas, coach de posición, psicólogo y director deportivo. El coach de posición entrena a los cinco titulares y tiene una especialidad: al jugador de esa posición le enseña algo mejor. Si te falta gente o dinero, una persona puede llevar dos puestos, pero rinde algo menos en los dos. En Staff ves quién lleva dos, cuánto pierde y qué puestos siguen vacíos.

## 1. Lista de tests

| # | Comportamiento | Caso límite |
| --- | --- | --- |
| N1 | Siete puestos por club: 1 head coach, 1 assistant, 2 analistas, 1 coach de posición, 1 psicólogo y 1 director deportivo | Club con tres analistas: el tercero queda sin puesto |
| N2 | El coach de posición entrena a los cinco. Su **especialidad** es la posición de su rol conocido o la que jugó, y solo suma | Sin especialidad conocida: igual para los cinco |
| N3 | Una persona ocupa como mucho dos puestos distintos (fast-check sobre secuencias de fichar, despedir, asignar y acabar contrato) | Dos plazas de analista para la misma persona: `invalid-command` |
| N4 | Comparten head coach, assistant, analista y coach de posición. Psicólogo y director deportivo, no | Psicólogo a analista: deja el de psicólogo, como hoy |
| N5 | Con dos puestos, su calidad baja 10 puntos en los dos, en todos los sistemas que la leen y con su línea en el desglose | Deja uno: la recupera al momento |
| N6 | Cubrir un puesto vacío nunca es peor para ese puesto que dejarlo vacío (fast-check): cuenta al menos el valor base | Calidad 52 con dos puestos: cuenta 50 |
| N7 | A igual nivel, una persona por puesto rinde más que una en dos | Mismo nivel en los dos puestos |
| N8 | El segundo puesto no cambia el sueldo. Al renovar o fichar pide el de su mejor puesto (R2) | Assistant que también es analista: pide el de assistant |
| N9 | Quien sale a buscar candidatos deja sus dos trabajos mientras dura el encargo | El otro analista cubre el suyo |
| N10 | Si se va, sus dos puestos quedan vacíos | Head coach con dos puestos: asciende otro (P8) y el segundo queda vacío |
| N11 | **IA y comienzo de la carrera:** cada uno ocupa el puesto de su rol conocido; después, los huecos de assistant, analista y coach de posición los cubre como segundo puesto quien más nivel tenga en él. El head coach de la IA solo dobla si no hay nadie más | Club con una sola persona |
| N12 | La IA ficha para un puesto doblado solo si mejora la suma de los dos y le cabe en el tope | Sin margen: sigue doblado |
| N13 | **Carreras guardadas:** de los coaches de posición queda el de más nivel, y de los analistas, los dos primeros. Los demás siguen en el club, con su contrato y sin puesto | Oferta en curso para un puesto que ya no existe: pasa al nuevo o a sin puesto |
| N14 | Los hechos antiguos con cinco coaches o tres analistas se siguen leyendo; el historial no cambia | Carrera del esquema anterior |

## 2. Diseño

### Puestos

| Puesto | Hoy | Propuesta | Puede llevar otro |
| --- | ---: | ---: | --- |
| Head coach | 1 | 1 | Sí |
| Assistant coach | 1 | 1 | Sí |
| Analista | 3 | 2 | Sí |
| Coach de posición | 5 | 1 | Sí |
| Psicólogo | 1 | 1 | No |
| Director deportivo (#1621, hecho y pendiente de entrar) | 1 | 1 | No |
| **Total** | **12** | **7** | |

- **Dos analistas y no más:** en cada sistema cuenta el mejor (S5), así que un tercero apenas aporta. El segundo cubre al primero cuando sale a buscar y permite dos encargos a la vez.
- **Un coach para los cinco:** sus sistemas (entrenamiento, jóvenes y confianza) llegan en la Fase 7, así que hoy no cambia el juego de nadie. La confianza del [plan 21](21-quimica-con-staff-y-manager.md) pasa a ser la de cada titular en ese coach.
- **Especialidad:** +10 % a la mejora semanal del jugador de su posición. Provisional, se calibra en #1642.

### Coste de llevar dos puestos

Baja 10 puntos sobre 100 en los dos. Ejemplo: tu assistant tiene 74 de assistant y 66 de coach de posición. Con los dos puestos cuenta 64 y 56; sin nadie, el de coach contaría 50.

La cifra es provisional. Se da por buena si cumple N6 y N7 y si, con los sueldos de hoy, un club con dinero prefiere un staff completo y uno pobre, doblar.

### Dinero

Sueldos al año en la LEC con todos en nivel 78, con el factor de cada puesto del [plan 30](30-finanzas.md#staff):

| Staff | Personas | Sueldos |
| --- | ---: | ---: |
| Todos los puestos de hoy, con director deportivo | 12 | ~790.000 $ |
| Los siete puestos | 7 | ~530.000 $ |
| Con un solo analista y el assistant también de coach de posición | 5 | ~420.000 $ |

En el tercer caso, la segunda plaza de analista queda vacía: con uno basta para que sus sistemas funcionen.

### Qué ve el jugador

| Dónde | Qué |
| --- | --- |
| Staff (carrera) | Siete puestos en vez de la tira de cinco coaches. Quien lleva dos sale en los dos, con «También analista» y su nivel ya rebajado; el tooltip dice cuánto pierde |
| Selector de cada puesto | Junto a cada candidato, su nivel en ese puesto, y «Dejaría assistant» o «Llevaría los dos» para elegir |
| Ficha del staff | Sus dos puestos y, si es coach de posición, su especialidad con el icono de rol |
| Mercado > Staff | «Puestos 5 de 7» |
| Desgloses | «Lleva dos puestos: −10» |

Los clubes de la IA se ven igual. Las pantallas se enseñan con capturas antes de fusionar.

## 3. Troceado

| Issue | Entregable | Tests |
| --- | --- | --- |
| [#2223](https://github.com/nbfrodri/riftlegends/issues/2223) | `core`: siete puestos, segundo puesto, su coste y migración de las carreras guardadas | N1, N3–N10, N13, N14 |
| [#2224](https://github.com/nbfrodri/riftlegends/issues/2224) | `core`: la IA y el comienzo de la carrera cubren huecos con segundos puestos | N11 |
| [#2225](https://github.com/nbfrodri/riftlegends/issues/2225) | `ui`: Staff, selector, ficha, Mercado y guía | Pantallas de «Qué ve el jugador» |

- **Dentro de issues que ya existen:** la especialidad (N2) en #1642, la confianza en #1775, los fichajes de la IA (N12) en #1765 y el objetivo de staff nuevo por región, con siete puestos, en #1692.
- **Orden:** después de #1621 y #1444, que tocan los mismos ficheros, y antes de #1765 y #1692, para no hacerlos con los puestos de hoy.
- **Simulación:** no cambia. Ninguna partida lee todavía el staff; #1442 y #1443, que lo harán, ya lo encuentran así.

## 4. Decisiones del usuario (30-12-2026)

| # | Pregunta | Decisión |
| --- | --- | --- |
| 1 | ¿Cuántos puestos? | Siete, con un coach para los cinco roles, su especialidad (+10 %) y dos analistas |
| 2 | ¿Qué cuesta llevar dos? | Rinde menos en los dos (−10, provisional) y cobra lo mismo |
| 3 | ¿Quién puede? | Todos menos el psicólogo y el director deportivo. En la IA, el head coach solo si no hay nadie más |
