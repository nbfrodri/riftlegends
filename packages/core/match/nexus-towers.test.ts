import type { MatchEvent } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { lazy } from "../test/lazy";
import { target } from "./contests/structures";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { trackSnapshots } from "./snapshot";
import { applyEvents, createMatch, type MatchState } from "./state";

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
			inhibitors: { top: 99, mid: 0, bot: 0 },
		},
	};
	let taken = state;
	for (const minute of minutes) {
		taken = applyEvents({ ...taken, minute }, [nexusTower(minute)]);
	}
	return taken;
}

const next = (state: MatchState, minute: number) =>
	target(state.red, "top", minute, true);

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

	it("the map snapshot shows how many are down and the minute each is back", () => {
		const state = openBase([20, 21]);
		const capture = trackSnapshots(base(), fictionalMatchContent);
		const at = (minute: number) =>
			capture({ ...state, minute }, [], minute * 60).red;
		expect(at(21)).toMatchObject({ nexusTowers: 2, nexusRespawns: [23, 24] });
		expect(at(23)).toMatchObject({ nexusTowers: 1, nexusRespawns: [24] });
		expect(at(24)).toMatchObject({ nexusTowers: 0, nexusRespawns: [] });
		expect(capture(base(), [], 0).blue.nexusRespawns).toEqual([]);
	});
});
