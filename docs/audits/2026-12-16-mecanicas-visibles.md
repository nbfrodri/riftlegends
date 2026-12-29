# Auditoría: qué mecánicas ve el jugador (16-12-2026)

**Hoy, de 21 mecánicas que leen la partida, la IA de draft o la evolución de los jugadores, 8 se ven enteras, 10 a medias y 3 nada.** Lo peor: la forma del día, la química y la adaptación del coach solo asoman como etiqueta en el registro, sin valor; el resultado del mapa ya no dice por qué se ganó (desde #1140); y el pico propio no tiene estimación en ningún plan. De los planes aprobados, casi todos dicen dónde se ve cada cosa; fallan el pico propio y la personalidad ajena, que se muestran como «Desconocida».

**Principio** (decisión del usuario, 16-12): toda mecánica que cambia el rendimiento de un equipo o la simulación tiene un elemento visual: pantalla, valor (cifra, palabra o rango) y una línea en un desglose. Lo oculto (pico propio, potencial, rangos de scouting) se muestra como estimación o rango, nunca como nada.

- **Visible:** pantalla con el valor y una línea que explica su efecto.
- **Parcial:** se ve el valor pero no su efecto, o el efecto (causa en el registro) pero no el valor.
- **Oculto:** no se ve.

Rutas: `core/` es `packages/core/`; `ui/` es `apps/desktop/src/renderer/`. Las propuestas respetan [estilo-visual.md](../decisions/estilo-visual.md) y las reglas generales: palabras e iconos en vez de signos o «Δ», tooltip Caja del ui-kit y nada de texto de relleno.

## Lo que lee el juego hoy

| # | Mecánica | Dónde vive | Dónde se ve hoy | Estado | Hueco | Propuesta (pantalla, forma y línea del desglose) |
| --- | --- | --- | --- | --- | --- | --- |
| V1 | Atributos del jugador (24 de 25 los lee la partida) | `core/match/profile/factors.ts`, `side-context.ts`, `mental.ts` | Ficha (`ui/draft/board/player-card.tsx`, `ui/database/player-dialog.tsx`) con tooltip de cada atributo; causa en el registro | Visible | — | — |
| V2 | Maestría por campeón; sin maestría, la mitad de la Versatilidad | `core/match/profile/factors.ts:176` | Pool con barra (`player-pools.tsx`); tooltip de Versatilidad; causa «Maestría» | Visible | — | — |
| V3 | Conocimiento de matchups, según el tamaño del matchup | `core/match/profile/factors.ts:45,96` | Atributo con tooltip; counters en `champion-relations.tsx`; causa «Matchups» | Visible | — | — |
| V4 | Sinergias y matchups entre campeones | `core/match/profile/factors.ts:80,104` | `champion-relations.tsx`; causas «Sinergia» y «Matchup» | Visible | — | — |
| V5 | Datos del campeón: poder por fase, arquetipos, CC, movilidad, primera línea, melee | `core/match/profile/factors.ts:133`, `side-context.ts` | Ficha del campeón (`champion-card.tsx`); causas. El rasgo melee y las marcas de quién murió no se veían hasta #1831 | Visible | — | #1831 |
| V6 | Comunicación con curva de eslabón débil | `core/match/weak-link.ts` | Atributo; nota «X coordinó mal la jugada» (`ui/match/struggle-note.tsx`) | Visible | — | — |
| V7 | Shotcalling en objetivos y peleas | `core/match/mental.ts:146-150` | Atributo; causa «Shotcalling» | Visible | — | — |
| V8 | Objetos, hechizos, niveles y oro | `core/match/items.ts`, `spells.ts`, `experience.ts` | Cara a cara y registro (`ui/match/face-to-face.tsx`, `cause-tags.tsx`) | Visible | — | — |
| P1 | Tier del campeón y −6 si se juega fuera de su posición | `core/match/profile/factors.ts:20-21` | Tier en la tier list y el pool; causa «Meta» | Parcial | Roles no avisa del campeón fuera de posición | Roles: aviso «Lucian no se juega de jungla» y el coste en el tooltip (ya en el [plan 08](../plans/08-simulacion-de-partida.md), #1289) |
| P2 | Identidad y coherencia de la composición | `core/match/composition/identities.ts` | La ficha del campeón dice a qué composiciones aporta; causas «Identidad» y «Coherencia» | Parcial | No se ve qué composición forma tu draft ni si es coherente | Tablero del draft, cabecera de cada equipo: «Composición: Pelea en grupo, coherente» con icono; tooltip con lo que suma cada campeón |
| P3 | Química de las parejas del contenido | `core/match/profile/factors.ts:217` | Solo la causa «Química» | Parcial | Ningún valor en ninguna pantalla | Ficha del equipo y previa: las tres parejas con su química en palabras; la causa del registro cita la pareja |
| P4 | Forma del día (tirada por equipo y jugador, ancho según Constancia) | `core/match/form.ts:33` | Solo la causa «Forma» | Parcial | El jugador no sabe quién tuvo buen o mal día | Resultado del mapa: «Forma del día» por jugador en palabras («Muy buena», «Mala») con icono; tooltip «Su Constancia 45 la hizo variar más» |
| P5 | Contexto de la serie: presión por fase (Experiencia), dos derrotas seguidas (Resiliencia), confianza tras ganar, Concentración desde el game 4 | `core/match/mental.ts:130-137,88` | Causas «Confianza», «Experiencia», «Resiliencia», «Concentración» | Parcial | Antes del game no se ve qué pesa | Previa de la serie y del game: línea «Final: pesa la Experiencia» o «Tras dos derrotas: pesa la Resiliencia», con el mejor y el peor de cada equipo en ese atributo |
| P6 | Ventaja del lado azul y lado del foso | `core/match/mental.ts:130` | Elección de lado con los motivos de la IA (`ui/draft/side-screen.tsx`); causa «Lado» | Parcial | No se dice cuánto vale el lado | Elección de lado: «El lado azul da una ventaja pequeña» en el tooltip, con el mismo peso que en el registro |
| P7 | Adaptación del coach entre games | `core/match/mental.ts:153` | Solo la causa «Adaptación» | Parcial | El valor del coach no se ve | Previa del game 2 en adelante: «Adaptación de su coach: alta» y lo que adapta (la disputa que perdió) |
| P8 | Plan de partida (ritmo, objetivos, riesgo) | `core/match/lineup.ts`, `contracts/draft/plan.ts` | Tu plan con sugerencia y motivos (`ui/draft/plan-screen.tsx`) | Parcial | El plan del rival no se ve | «Plan del rival según tu analista» en la pantalla del plan (ya en el [plan 47](../plans/47-tactica.md), #1666) |
| P9 | Coach de la IA: personalidad y nivel, que fija la dificultad | `core/ai/choose.ts:66-69`, `core/ai/profiles.ts` | Draft rápido (`ui/draft/setup-screen.tsx:277`) y desglose de la IA (`ai-decision-panel.tsx`) | Parcial | En la carrera no se ve el coach del rival | Previa de la serie: coach rival con personalidad (icono y nombre) y nivel, con el mismo tooltip que el draft rápido |
| P10 | Juego en equipo | Nadie lo lee en `core/` | Atributo con tooltip «Juega para el plan: tras ganar una pelea va a por el objetivo» | Parcial (al revés) | El tooltip promete un efecto que la partida aún no tiene (pasó a la Fase 7) | Tooltip: «Aún no cuenta en la partida» hasta que llegue su efecto |
| O1 | Perfil de cada equipo por fase y por disputa | `core/match/profile/index.ts`, hecho `match.started` (`contracts/draft/match.ts:178`) | No se ve | Oculto | Quién es más fuerte y dónde solo se intuye | Previa del game, tras el draft: barras en espejo por fase (inicio, medio, final) y por disputa; tooltip con las tres causas que más pesan. Junto al rango de victoria (#1658) |
| O2 | Evolución anual por edad y Ética de trabajo | `core/players/development.ts:110` | No se ve (aún no se aplica en la carrera) | Oculto | — | La del [plan 16](../plans/16-curvas-de-edad.md#6-ui): tarjeta «Evolución de la plantilla» y motivo en el tooltip |
| O3 | Pico propio (−2 a +2 años) | `core/players/age.ts:25` | No se ve | Oculto | Ningún plan lo muestra como estimación | Ficha: «Pico: 24–27 años (estimado)», más estrecho cuanto más se sabe; con conocimiento alto, la cifra |

Quedan fuera del recuento porque nada los lee aún: el estilo regional (`core/meta/region-style.ts`, plan 18) y el staff del contenido (`contracts/draft/match.ts:517`, plan 29).

**Hallazgo aparte:** desde #1140 el resultado del mapa ya no muestra «Tres disputas decisivas» con sus causas. Las frases `draft.result.cause.*` siguen en los catálogos (las exige `packages/i18n/test/catalogs.test.ts`), pero ninguna pantalla las usa. El resultado no dice por qué se ganó.

**Fuera de la partida:** la confianza de la directiva decide el despido (`core/career/sacking.ts:81`) y no se ve en Inicio. Ya tiene su issue, #1104.

## Lo que traen los planes aprobados

| Plan | Mecánica | ¿Dice pantalla, valor y desglose? | Hueco |
| --- | --- | --- | --- |
| [08](../plans/08-simulacion-de-partida.md) | Campeón fuera de posición | Sí: aviso en Roles y causa | — |
| [16](../plans/16-curvas-de-edad.md) | Curvas de edad | Sí: tarjeta, icono y motivo | El pico propio no tiene estimación: «la etapa usa la curva sin el pico» |
| [16](../plans/16-regens-y-retiradas.md) | Regens, retiradas, popularidad | Sí: potencial como rango («78–88») | — |
| [17](../plans/17-decisiones-de-jugadores.md) | Decisiones de los jugadores | Sí: «A favor» y «En contra» con barras | — |
| [18](../plans/18-meta-y-parches.md) | Meta, parches y lectura del staff | Sí: tier del staff con su confianza; la fuerza real, oculta por diseño | — |
| [19](../plans/19-scouting.md) | Scouting | Sí: rangos y «Conocimiento» | S7: personalidad y pico propio como «Desconocida» hasta conocerlos bien |
| [20](../plans/20-entrenamiento-y-scrims.md) | Entrenamiento y scrims | Sí: lo ganado cada semana y la tendencia de la maestría | — |
| [21](../plans/21-moral-y-quimica.md) | Moral, química e idioma | Sí: palabra, motivos y causas | — |
| [29](../plans/29-staff.md) | Staff | Sí: cada desglose dice quién lo mejora | — |
| [29](../plans/29-staff-sugerencias-en-el-draft.md) | Ayuda del assistant | Sí: tres opciones con motivos | — |
| [37](../plans/37-probabilidad-de-victoria.md) | Probabilidad de victoria | Sí: rango según el analista | — |
| [40](../plans/40-naturalezas-de-jugador.md) | Naturalezas | Sí: insignia, cifra frente al rol y causa | — |
| [47](../plans/47-tactica.md) | Táctica y pausas | Sí: «Plan ejecutado: bien», plan rival | — |
| 49 (rama `docs/personality`) | Personalidad | Sí: icono, rasgos y causas | La de un jugador ajeno hereda el «Desconocida» del plan 19 |
| [50](../plans/50-roles-del-jugador.md) | Varias posiciones | Sí: dominio (rango si no es tuyo) y causa | — |
| 52 (rama `docs/ai-clubs`) | IA de los clubes | Sí: perfil del manager y motivo de cada fichaje | — |
| 21 ampliación (rama `docs/chemistry-staff`, #1759) | Confianza con el staff y el manager | Sí: palabra, tendencia, motivos y líneas en los desgloses | — |
| #1453 (sin plan) | Forma persistente | El título dice «en la Plantilla»; falta el plan | Que el plan diga valor y desglose |

## Previa de serie y mapa (#1783)

| Id | Dónde se ve |
| --- | --- |
| P5 | [Previa de la serie](../guia/carrera.md) y «Lado y orden»: el mejor y el peor de cada equipo, con foto y barra |
| P6 | «Lado y orden»: tooltip del lado azul |
| P7 | «Lado y orden»: el coach que perdió el último mapa, su adaptación y la disputa que ajusta |
| P9 | Previa de la serie: nombre, personalidad y nivel del coach rival |
| O1 | [Plan de partida](../guia/draft.md#plan-de-partida): barras en espejo que siguen el plan elegido. El plan del rival no cuenta, porque es secreto (#1666) |

## Issues

Aprobados por el usuario el 16-12.

| Issue | Título | Pantalla | Cubre |
| --- | --- | --- | --- |
| [#1782](https://github.com/nbfrodri/riftlegends/issues/1782) | `ui(draft): show each team's composition and the off-position cost` | Tablero del draft y Roles | P1, P2 |
| [#1783](https://github.com/nbfrodri/riftlegends/issues/1783) | `ui(career): series and game preview with rival coach, pressure, side and team profile` | Previa de la serie y del game | P5, P6, P7, P9, O1 (junto a #1658) |
| [#1784](https://github.com/nbfrodri/riftlegends/issues/1784) | `ui(result): say why the game was won, with each player's form of the day` | Resultado del mapa | P4, hallazgo de #1140, y la química de P3 en la causa |
| [#1785](https://github.com/nbfrodri/riftlegends/issues/1785) | `ui(competition): key-pair chemistry on the team profile` | Ficha del equipo | P3 (antes de #1655, que la hará evolucionar) |
| [#1786](https://github.com/nbfrodri/riftlegends/issues/1786) | `fix(ui): teamwork tooltip says it does not count in the match yet` | Ficha del jugador | P10 |
| [#1787](https://github.com/nbfrodri/riftlegends/issues/1787) | `docs(plans): show the own peak and an unknown personality as estimates` | Planes 16, 19 y 49 | O3 y S7 del plan 19 |

Ya existen: #1104 (confianza de la directiva), #1453 (forma persistente), #1655 (moral y química), #1658 (probabilidad de victoria), #1666 (plan del rival) y #1000 (meta del staff).
