import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
	SCHEDULE_TODAY_GOLDEN,
	scheduleTodayText,
} from "./schedule-today-golden";

// V3 of plan 45 (#1395): the calendar is a switch. With the fixed calendar
// of before E1, a game is this golden, event for event. E2's killers,
// assistants and conversion delay (#1396) change every game, so the golden
// is regenerated with the simulation by `pnpm goldens:update`, like the
// neutral ones.
it("V3 · with today's calendar, a game is the golden byte for byte", () => {
	expect(scheduleTodayText()).toBe(readFileSync(SCHEDULE_TODAY_GOLDEN, "utf8"));
});
