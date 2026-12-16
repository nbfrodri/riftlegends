import type { MatchEvent } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { fictionalMatchContent } from "./fixtures/content";
import { sampleGames } from "./fixtures/sample-games";
import { matchSetup } from "./fixtures/setup";
import { LANES, type Lane } from "./map-state";
import { gankLane, grubContested, laneMinute, SPANS } from "./schedule";
import { createMatch, type MatchState } from "./state";

// Plan 45, E1 (#1395): ganks, lanes and grubs on a variable calendar.

const sample = sampleGames(300);
const { games } = sample;
const at = (state: MatchState, minute: number): MatchState => ({
	...state,
	minute,
});
const lanesOf = (e: MatchEvent) => e.zone.slice("lane-".length) as Lane;

it.each(sample.parts)(
	"plays the sample games from seed $from to $to",
	({ from, to, games }) => {
		expect(games()).toHaveLength(to - from);
	},
);

describe("V8 · ganks", () => {
	it("happen only from minute 3 to 14, and their number varies between games", () => {
		const counts = new Set<number>();
		for (const { events } of games()) {
			const ganks = events.filter((e) => e.kind === "gank");
			for (const e of ganks) {
				expect(e.minute).toBeGreaterThanOrEqual(3);
				expect(e.minute).toBeLessThanOrEqual(14);
			}
			counts.add(ganks.length);
		}
		expect(counts.size).toBeGreaterThanOrEqual(4);
	});

	it("can miss a whole game and can come in two minutes in a row", () => {
		let none = false;
		let inARow = false;
		for (let seed = 0; seed < 2000 && !(none && inARow); seed++) {
			const state = createMatch(matchSetup({ seed }));
			const minutes = Array.from({ length: 12 }, (_, i) => i + 3).filter(
				(minute) => gankLane(at(state, minute)) !== null,
			);
			if (minutes.length === 0) none = true;
			if (minutes.some((m, i) => minutes[i + 1] === m + 1)) inARow = true;
		}
		expect(none).toBe(true);
		expect(inARow).toBe(true);
	});

	it("is recorded without a kill too", () => {
		const ganks = games().flatMap(({ events }) =>
			events.filter((e) => e.kind === "gank"),
		);
		expect(ganks.some((e) => e.kills.length === 0)).toBe(true);
	});
});

describe("V9 · lanes", () => {
	it("each lane fights once in each three-minute span, at a minute of its own", () => {
		let apart = false;
		for (const { events } of games()) {
			for (const from of SPANS) {
				const span = events.filter(
					(e) => e.kind === "lane" && e.minute >= from && e.minute <= from + 2,
				);
				for (const lane of LANES) {
					expect(
						span.filter((e) => lanesOf(e) === lane).length,
					).toBeLessThanOrEqual(1);
				}
				if (new Set(span.map((e) => e.minute)).size > 1) apart = true;
			}
			const lanes = events.filter((e) => e.kind === "lane");
			expect(lanes.every((e) => e.minute >= 2 && e.minute <= 13)).toBe(true);
		}
		expect(apart).toBe(true);
	});

	it("picks the lane's minute in each span from the seed alone", () => {
		const state = createMatch(matchSetup({ seed: 5 }));
		for (const from of SPANS) {
			for (const lane of LANES) {
				const minute = laneMinute(state, lane, from);
				expect(minute).toBeGreaterThanOrEqual(from);
				expect(minute).toBeLessThanOrEqual(from + 2);
				expect(laneMinute(at(state, minute), lane, from)).toBe(minute);
			}
		}
	});
});

describe("V10 · plates", () => {
	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	it("never more than 5 from a tower, none from the loser and none once its towers have fallen", () => {
		let plates = 0;
		for (const { events } of games()) {
			const fresh = () => ({ top: 0, mid: 0, bot: 0 });
			// Plates taken of the standing tower and towers fallen, by the side that lost them.
			const taken = { blue: fresh(), red: fresh() };
			const fallen = { blue: fresh(), red: fresh() };
			for (const e of events) {
				const loser = e.side === "blue" ? "red" : "blue";
				if (e.kind === "tower" && (e.tier ?? 4) <= 3) {
					fallen[loser][lanesOf(e)]++;
					taken[loser][lanesOf(e)] = 0;
				}
				if (e.kind !== "lane" || !e.plates) continue;
				expect(e.plates[loser]).toBe(0);
				expect(e.plates[e.side]).toBeGreaterThan(0);
				expect(fallen[loser][lanesOf(e)]).toBeLessThan(3);
				taken[loser][lanesOf(e)] += e.plates[e.side];
				expect(taken[loser][lanesOf(e)]).toBeLessThanOrEqual(5);
				plates += e.plates[e.side];
			}
		}
		expect(plates).toBeGreaterThan(0);
	});
});

describe("V11 · grubs", () => {
	it("can be left untaken until they leave", () => {
		const { first, despawn } = fictionalMatchContent.rules.objectives.grub;
		// Every minute with a second in [first, despawn): game minute m is
		// the seconds from (m − 1) × 60.
		const minutes: number[] = [];
		for (let m = 1; (m - 1) * 60 < despawn; m++) {
			if (m * 60 > first) minutes.push(m);
		}
		let never = false;
		for (let seed = 0; seed < 2000 && !never; seed++) {
			const state = createMatch(matchSetup({ seed }));
			never = minutes.every((minute) => !grubContested(at(state, minute)));
		}
		expect(never).toBe(true);
	});

	it("are split 3-0 or 2-1, and nothing is taken after they leave", () => {
		const { despawn } = fictionalMatchContent.rules.objectives.grub;
		for (const { events } of games()) {
			for (const e of events.filter((x) => x.kind === "grub")) {
				expect((e.minute - 1) * 60 + e.second).toBeLessThan(despawn);
				const count = e.grubs;
				if (!count) throw new Error("a grub event carries its counts");
				expect([3, 2]).toContain(count[e.side]);
				expect(count.blue + count.red).toBe(3);
			}
		}
	});
});
