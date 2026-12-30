# Guía del jugador

Cómo funciona Rift Legends por dentro, para entenderlo y decidir mejor. Cada fichero explica un sistema con ejemplos y los números que se ven en el juego, y enlaza su plan. Es la base del tutorial guiado (Fase 10b) y de la ayuda dentro del juego.

Al abrir el juego, ves los escudos, logos de liga y fotos que ya tienes guardados mientras se descargan los demás. Los nuevos aparecen sin reiniciar.

| Sistema | Qué explica | Plan |
| --- | --- | --- |
| [Draft](draft.md) | Orden de vetos y picks, lado y orden, fearless, cómo piensa la IA y cómo leerla | [06](../archive/plans/06-reglas-de-draft.md), [07](../archive/plans/07-ia-de-draft.md), [09](../archive/plans/09-draft-rapido-en-la-app.md) |
| [Composiciones](composiciones.md) | Las ocho identidades, sus cruces, el reparto de daño y la curva de poder | [08](../plans/08-simulacion-de-partida.md#diseño--composición-contra-el-rival-320) |
| [Staff](staff.md) | Rol conocido, puestos, nivel y comparación de atributos | [29](../plans/29-staff.md) |
| [Meta y parches](meta.md) | Tiers, la fuerza real, el estilo de cada región y la lectura del staff | [18](../plans/18-meta-y-parches.md) |
| [Cómo se decide una partida](partida.md) | Disputas, atributos, vivos, objetivos, peleas, mental y el desglose | [08](../plans/08-simulacion-de-partida.md), [34](../plans/34-atributos-nuevos.md), [35](../plans/35-objetivos-del-parche.md), [36](../plans/36-backdoor.md) |
| [Competición](competicion.md) | Ligas, splits, formatos, desempates, plazas y sorteos | [12](../plans/12-formatos-de-competicion.md), [33](../plans/33-sorteo-en-vivo.md) |
| [Ranking mundial](ranking.md) | Puntos, cambios semanales, forma, mejor puesto y la gráfica de cada equipo | [51](../plans/51-ranking-mundial.md) |
| [Historial](historial.md) | Campeones de cada año, palmarés, equipos ideales y la carrera de cada jugador y club | [27](../plans/27-historial.md) |
| [Noticias](noticias.md) | Lo que pasó cada semana, la línea de la temporada, los dibujos y el aviso de Inicio | [22](../plans/22-noticias-y-rumores.md) |
| [Correo](correo.md) | Lo que espera tu respuesta, con sus días, y lo que ya acabó | [56](../plans/56-correo-del-manager.md) |
| [Carrera y directiva](carrera.md) | Elegir equipo, objetivos, «Continuar» y la previa de cada serie | [14](../plans/14-carrera.md) |
| [Finanzas](finanzas.md) | El presupuesto de fichajes, el tope de sueldos, pedir más a la directiva y la pantalla Finanzas | [30](../plans/30-finanzas.md) |
| [Mercado](mercado.md) | Si puedes fichar y con qué, el valor y el contrato de cada jugador, tus negociaciones y los fichajes de los demás | [17](../plans/17-mercado.md) |
| [Plantilla](plantilla.md) | Titulares, suplentes, estadísticas de la temporada y contratos | [15](../plans/15-plantilla.md) |
| [Evolución](evolucion.md) | Cambios de pretemporada, causas, etapas y pico personal | [16](../plans/16-curvas-de-edad.md) |
| [Posiciones](posiciones.md) | Posición principal y secundarias, el dominio y los filtros que las incluyen | [50](../plans/50-roles-del-jugador.md) |
| [Copias y guardado](copias.md) | Guardado automático, copias, ironman, exportar e importar | [13](../plans/13-persistencia.md), [28](../plans/28-gestor-de-carreras.md) |
| [Idioma y química](idioma-y-quimica.md) | Química por parejas, comunicación, nacionalidad e idioma de trabajo | [08](../plans/08-simulacion-de-partida.md#atributos-de-jugador), [IDEA §7](../../IDEA.md#nacionalidad-e-idioma) |
| [Estadísticas](estadisticas.md) | Las cifras de pro play, el percentil, la temporada real, la rueda de la ficha y los líderes | [42](../plans/42-estadisticas-pro.md) |

## Cómo se mantiene

- Cada plan de un sistema que ve el jugador tiene la sección **«Cómo se le explica al jugador»** (regla en [AGENTS.md](../../AGENTS.md), paso 1 del flujo). Esta guía se escribe a partir de esas secciones.
- Un PR que cambia lo que ve o decide el jugador actualiza su fichero de la guía.
- Lo que aún no está en el juego se marca **«En camino»** con su plan o issue.
- Solo cifras sacadas de los planes o del código. Los valores internos (puntos de una causa) solo aparecen si ayudan a decidir, y se dice que no se ven en pantalla.
