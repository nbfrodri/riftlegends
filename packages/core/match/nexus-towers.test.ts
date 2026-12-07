import type { MatchEvent } from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { lazy } from "../test/lazy";
import { edge } from "./contests/edge";
import { target } from "./contests/structures";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { LANES } from "./map-state";
import { gameSecond } from "./player-state";
import { trackSnapshots } from "./snapshot";
import { applyEvents, createMatch, type MatchState, other } from "./state";

// Since season 2025 the two nexus towers are back three minutes after they
// fall, like an inhibitor five minutes after (#883).
const base = lazy(() => createMatch(matchSetup()));

/** Blue takes one of red's nexus towers at `minute`. */
const nexusTower = (minute: number): MatchEvent => ({
	game: 1,
	minute,
	second: 10,
	kind: "tower",
	tier: 4,
	side: "blue",
	zone: "base-red",
	kills: [],
	gold: { blue: fictionalMatchContent.rules.economy.tower, red: 0 },
	chance: 5000,
	causes: [],
});

/** Red's base open in the top lane, with its nexus towers taken at `minutes`. */
function openBase(minutes: readonly number[]): MatchState {
	const first = minutes[0] ?? 20;
	const state: MatchState = {
		...base(),
		minute: first,
		red: {
			...base().red,
			towers: { top: 3, mid: 0, bot: 0 },
			// The inhibitor stays down for the whole test.
			inhibitors: { top: 99 * 60, mid: 0, bot: 0 },
		},
	};
	let taken = state;
	for (const minute of minutes) {
		taken = applyEvents({ ...taken, minute }, [nexusTower(minute)]);
	}
	return taken;
}

/** Second of the game of `second` in `minute`; minute 1 starts at 0. */
const at = (minute: number, second: number) => (minute - 1) * 60 + second;

/** A push that can close the game. */
const CLOSING = { closing: true, pressing: true };

/** What a push reaches at second 10 of `minute`, when a tower would fall. */
const next = (state: MatchState, minute: number) =>
	target(state.red, "top", at(minute, 10), CLOSING);

describe("nexus towers rebuild three minutes after falling (#883)", () => {
	it("the rules give them a respawn of three minutes", () => {
		expect(fictionalMatchContent.rules.nexusTowerRespawn).toBe(180);
	});

	it("a fallen nexus tower is down for three minutes and then back", () => {
		const state = openBase([20, 21]);
		// Both down: the nexus is next.
		expect(next(state, 21)).toEqual({ kind: "nexus" });
		expect(next(state, 22)).toEqual({ kind: "nexus" });
		// The first one is back at 23: it has to fall again first.
		expect(next(state, 23)).toEqual({ kind: "tower", tier: 4 });
	});

	it("the nexus cannot fall once its two towers are back", () => {
		const state = openBase([20, 20]);
		expect(next(state, 22)).toEqual({ kind: "nexus" });
		expect(next(state, 23)).toEqual({ kind: "tower", tier: 4 });
		expect(next(state, 30)).toEqual({ kind: "tower", tier: 4 });
	});

	it("a tower back can fall again, and the nexus needs both down at once", () => {
		const back = openBase([20, 21]);
		const again = applyEvents({ ...back, minute: 23 }, [nexusTower(23)]);
		expect(next(again, 23)).toEqual({ kind: "nexus" });
		// The second tower of the first pair is back at 24.
		expect(next(again, 24)).toEqual({ kind: "tower", tier: 4 });
	});

	it("they are back at the second they fell plus three minutes (#904)", () => {
		const state = openBase([20, 21]);
		expect(target(state.red, "top", at(23, 9), CLOSING)).toEqual({
			kind: "nexus",
		});
		expect(target(state.red, "top", at(23, 10), CLOSING)).toEqual({
			kind: "tower",
			tier: 4,
		});
	});

	it("the map snapshot shows how many are down and the second each is back", () => {
		const state = openBase([20, 21]);
		const capture = trackSnapshots(base(), fictionalMatchContent);
		const end = (minute: number) =>
			capture({ ...state, minute }, [], minute * 60).red;
		expect(end(21)).toMatchObject({
			nexusTowers: 2,
			nexusRespawns: [at(23, 10), at(24, 10)],
		});
		expect(end(23)).toMatchObject({
			nexusTowers: 1,
			nexusRespawns: [at(24, 10)],
		});
		expect(end(24)).toMatchObject({ nexusTowers: 0, nexusRespawns: [] });
		expect(capture(base(), [], 0).blue.nexusRespawns).toEqual([]);
	});

	it("a rebuilt nexus tower still counts 80 % of a fallen one for the side that opened the base (#904)", () => {
		// The base stays open: back at 40 % of its health, it falls again soon.
		const structures = (state: MatchState, second: number) =>
			edge(state, "siege", {}, undefined, second).causes.find(
				(c) => c.key === "structures",
			)?.points ?? 0;
		const once = openBase([20]);
		const intact: MatchState = {
			...once,
			red: { ...once.red, nexusTowers: [0, 0] },
		};
		const inhibitor = structures(intact, at(21, 0));
		const down = structures(once, at(21, 0));
		const rebuilt = structures(once, at(24, 0));
		expect(down).toBe(2 * inhibitor);
		expect(rebuilt).toBe(inhibitor + (inhibitor * 80) / 100);
	});
});

describe("nothing rebuilds once the nexus has fallen (#1073)", () => {
	it("the last snapshot is the map at the second the nexus falls", () => {
		fc.assert(
			fc.property(fc.nat(1_000_000), (seed) => {
				const { events, state, snapshots } = playMatch(
					matchSetup({ seed }),
					MATCH_CONTESTS,
				);
				const nexus = events.find((e) => e.kind === "nexus");
				const last = snapshots.at(-1);
				if (!nexus || !last) throw new Error("the game has no end");
				const fell = gameSecond(nexus.minute, nexus.second);
				// The loser's nexus fell with both its nexus towers down.
				expect(last[other(nexus.side)].nexusTowers).toBe(2);
				for (const side of ["blue", "red"] as const) {
					const down = state[side].nexusTowers.filter((back) => back > fell);
					expect(last[side].nexusTowers).toBe(down.length);
					expect(last[side].nexusRespawns).toEqual(down.sort((a, b) => a - b));
					for (const lane of LANES) {
						const back = state[side].inhibitors[lane];
						expect(last[side].inhibitors[lane]).toBe(back > fell ? back : null);
					}
				}
			}),
			{ numRuns: 150 },
		);
	});
});
