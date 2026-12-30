import type { ScheduleView } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { matchdaysOf } from "../src/renderer/competition/season";

// The matchday of a stage in the list of competitions (#2246) is the one the
// calendar names, however many days it takes.

type Slot = ScheduleView[number];

const slot = (
	day: number,
	status: Slot["status"],
	round: Slot["round"],
): Slot => ({
	id: `${day}`,
	competition: "LEC",
	stage: "spring",
	day,
	order: { index: 0, count: 1 },
	teams: ["a", "b"],
	status,
	...(round && { round }),
});
const matchday = (day: number, n: number, status: Slot["status"]) =>
	slot(day, status, { kind: "matchday", n });

it("tells the matchday in play when each one takes several days", () => {
	const season = [
		matchday(86, 1, "played"),
		matchday(87, 1, "played"),
		matchday(88, 2, "played"),
		matchday(93, 2, "ready"),
		matchday(94, 3, "ready"),
	];
	expect(matchdaysOf(season)).toEqual({ current: 2, finished: 1, total: 3 });
});

it("does not count a tiebreaker as one more matchday", () => {
	const season = [
		matchday(86, 1, "played"),
		matchday(87, 2, "played"),
		slot(88, "played", { kind: "tiebreaker" }),
	];
	expect(matchdaysOf(season)).toEqual({ current: 2, finished: 2, total: 2 });
});

it("counts the match days of a bracket, which has no matchdays", () => {
	const season = [
		slot(142, "played", { kind: "semifinal", index: 1 }),
		slot(142, "ready", { kind: "semifinal", index: 2 }),
		slot(143, "pending", { kind: "final" }),
	];
	expect(matchdaysOf(season)).toEqual({ current: 0, finished: 0, total: 2 });
});

it("finishes the last matchday with its last series, not its first", () => {
	const season = [
		matchday(86, 1, "played"),
		matchday(93, 2, "played"),
		matchday(94, 2, "ready"),
	];
	expect(matchdaysOf(season)).toEqual({ current: 2, finished: 1, total: 2 });
});

it("counts the rounds of a Swiss, as the calendar does, and not their days", () => {
	const season = [
		slot(20, "played", { kind: "swiss", n: 1 }),
		slot(21, "played", { kind: "swiss", n: 1 }),
		slot(22, "played", { kind: "swiss", n: 2 }),
		slot(23, "ready", { kind: "swiss", n: 2 }),
		slot(24, "pending", { kind: "swiss", n: 3 }),
	];
	expect(matchdaysOf(season)).toEqual({ current: 2, finished: 1, total: 3 });
});
