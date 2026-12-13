import type { MatchEvent } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { lazy } from "../test/lazy";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { gameSecond } from "./player-state";

// Plan 45, E5 (#1399): invades (`invade`, stream 44), the lone kills in the
// victim's own jungle from 2:00 to 14:00 and the level-1 plays of minutes 1
// and 2; and, approved by the user on 13-12, early fights placed with the
// pros' jungle share and lane duels that no longer kill before 2:00.

const games = lazy(() =>
	Array.from({ length: 120 }, (_, seed) =>
		playMatch(matchSetup({ seed }), MATCH_CONTESTS),
	),
);
const events = (kind: MatchEvent["kind"]) =>
	games().flatMap((game) => game.events.filter((e) => e.kind === kind));
const at = (e: MatchEvent) => gameSecond(e.minute, e.second);
const inJungle = (e: MatchEvent) => e.zone.startsWith("jungle-");

it("plays the sample games", () => {
	expect(games()).toHaveLength(120);
});

describe("level 1 is the invades' (D2, user 13-12)", () => {
	it("a lane duel before 2:00 never kills", () => {
		const early = events("lane").filter((e) => at(e) < 2 * 60);
		expect(early.length).toBeGreaterThan(100);
		for (const e of early) expect(e.kills).toEqual([]);
	});

	it("a lane duel from 2:00 still can", () => {
		expect(
			events("lane").some((e) => at(e) >= 2 * 60 && e.kills.length > 0),
		).toBe(true);
	});
});

describe("early fights take the pros' jungle share (D1, user 13-12)", () => {
	it("before 14:00, about 30 % of the fights are in a jungle quadrant and the rest at the pits", () => {
		const early = events("fight").filter((e) => at(e) < 14 * 60);
		expect(early.length).toBeGreaterThan(80);
		const share = (early.filter(inJungle).length * 100) / early.length;
		expect(share).toBeGreaterThan(18);
		expect(share).toBeLessThan(42);
		for (const e of early.filter((e) => !inJungle(e)))
			expect(["dragon-pit", "baron-pit"]).toContain(e.zone);
	});

	it("from 14:00, the four quadrants and the two pits stay equally likely", () => {
		const late = events("fight").filter((e) => at(e) >= 14 * 60);
		expect(late.length).toBeGreaterThan(300);
		const share = (late.filter(inJungle).length * 100) / late.length;
		expect(share).toBeGreaterThan(58);
		expect(share).toBeLessThan(75);
	});
});
