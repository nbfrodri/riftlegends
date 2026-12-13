// What the pipeline's checks use from the core. They only run inside Vitest,
// which loads the whole core, so this entry can reach the calendar, bracket
// and match modules that plain node cannot load.
export { seedOrder } from "./competition/bracket.ts";
export { brokenRules } from "./competition/bracket-draw.ts";
export { buildCalendar } from "./competition/calendar.ts";
export { stageFixtures } from "./competition/calendar-fixtures.ts";
export { buildStageGraph } from "./competition/stage-graph.ts";
export { potOf } from "./competition/swiss.ts";
export { CHAMPION_KINDS, championKind } from "./match/champion-kind.ts";
