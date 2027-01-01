# Copias y guardado

Planes: [13, persistencia](../plans/13-persistencia.md) y [28, gestor de carreras](../plans/28-gestor-de-carreras.md). Decisiones: [índice](../decisions/README.md#producto-y-alcance).

**En resumen:** todo se guarda solo, tras cada acción. No hay botón de guardar. El juego hace copias por ti y puedes exportar una carrera a un fichero.

## Guardado

- Cada acción se guarda en disco antes de que veas su resultado. Si el juego se cierra de golpe, al volver estás en la última acción.
- Puedes salir en cualquier momento, también a mitad de un draft: «Continuar» te devuelve al mismo punto.
- Si el disco falla, sale **«No se pudo guardar»** con el motivo (disco lleno, sin permiso o error del disco). La carrera sigue como en el último guardado y la siguiente acción lo vuelve a intentar.

## Tu carrera no cambia con las actualizaciones

| Qué se actualiza | Qué pasa con tu carrera |
| --- | --- |
| Datos (jugadores, equipos, campeones) | Nada: cada carrera guarda su propia copia del contenido con que empezó |
| La simulación | La carrera sigue con las reglas nuevas sin tocar lo ya jugado. El minuto a minuto de las series antiguas de la IA deja de estar disponible; su resultado y sus estadísticas, no |
| Una carrera de una versión más nueva | No se abre hasta que actualices el juego |

## Copias

| Copia | Cuándo | Cuántas |
| --- | --- | --- |
| Mensual | Al empezar cada mes del juego | Las 3 últimas |
| De seguridad | Antes de actualizar la carrera a una versión nueva o de restaurar una copia | La última |

Las copias se guardan comprimidas: cada una ocupa alrededor de la cuarta parte de la carrera. El juego comprueba cada copia antes de sustituir a la anterior. Las que hizo una versión anterior siguen valiendo.

Si la copia del mes no se puede hacer (disco lleno, carpeta sin permiso o fallo del disco), **Inicio lo avisa** con el motivo. La carrera se sigue guardando y el mes siguiente lo vuelve a intentar; el aviso se quita cuando una copia sale bien. Si se juntan varios meses antes de que acabe una copia, solo se guarda la del último. Pasa con un disco lento y, en carreras muy largas, también al final de una temporada.

**Restaurar** reemplaza la carrera y la abre. En una carrera de muchas temporadas tarda unos segundos: la pantalla de carga dice «Restaurando la copia» y después «Abriendo la carrera». Si no se puede restaurar, vuelves a «Copias» con el motivo. Si la carrera actual está sana, se guarda una copia para deshacer la restauración. Si está dañada, no se guarda y no se puede deshacer; conservas la copia de seguridad anterior. Cuenta como dañada también si aún se abre pero su copia no se podría restaurar. Si es de una versión más nueva del juego, se guarda, pero solo podrás volver a ella cuando actualices. La confirmación te dice cuál es tu caso: el juego lee la carrera entera al abrir «Copias» y, mientras tanto, pone «Cargando» y no deja restaurar.

## Ironman

Se elige al crear la carrera, en «Ajustes de la carrera». Solo puedes restaurar la última copia válida para recuperar una carrera dañada. Si el juego detecta el daño al abrirla, busca «Restaurar copia» en «Cargar». Puedes seguir exportando e importando.

## Exportar e importar

| Acción | Qué hace |
| --- | --- |
| Exportar | Guarda la carrera en un fichero `.rlcareer` comprimido donde elijas (no dentro de la carpeta de carreras): un año real pasa de unos 71 MB a unos 10 MB. Sirve de copia manual o para llevarla a otro ordenador. Una carrera de más de 1 GiB no se puede exportar, porque tampoco se podría importar |
| Importar | Crea **siempre una carrera nueva** y la abre; si el nombre se repite, añade « (2)». Acepta también los `.rlcareer` exportados con versiones anteriores. Rechaza ficheros que no sean carreras de Rift Legends o estén dañados (también los comprimidos que estén cortados) |

## Qué ves en pantalla

| Dónde | Qué |
| --- | --- |
| Menú principal, Carrera | «Continuar» (la última jugada), «Nueva» y «Cargar» |
| Cargar | Cada carrera con su equipo, fecha del juego, última vez abierta, tamaño e «Ironman»; «Abrir», «Exportar» y «Borrar» en cada fila e «Importar» arriba |
| Borrar | Pide confirmación: borra la carrera y sus copias y no se puede deshacer |
| Carrera dañada | «No se puede abrir» en su fila |
| Carrera que el disco no deja leer | «No se ha podido leer», el motivo (falló el disco, otro programa la usa o falta permiso) y «Reintentar». Puede estar perfectamente, así que no se puede borrar ni restaurar hasta que se lea |
| Pantalla de carga | Al entrar en una carrera (abrir, continuar, crear, importar o restaurar), su escudo, nombre, temporada y fecha del juego, con «Abriendo la carrera» o, si hay que pasarla a esta versión del juego, «Actualizando la carrera». Al restaurar dice antes «Restaurando la copia». Solo sale si la carga tarda más de un instante (150 ms) y se quita cuando Inicio está listo; si la carrera no se puede abrir, vuelves a la pantalla de antes con el motivo |
| Inicio | «No se pudo hacer la copia de este mes», con el motivo, si falló la última copia mensual |

Siguiente: [carrera y directiva](carrera.md).
