import { describe, expect, it } from "vitest";
import { rules as content } from "../content/data";
import { reach, windowReach } from "./contests/reach";
import { defended, outnumbered } from "./fixtures/defended";
import { matchSetup } from "./fixtures/setup";
import { gameSecond } from "./player-state";
import { createMatch, type MatchState } from "./state";

// Plan 39 §9, R1 (#1192): pro teams take the base in one go even as the
// third defender comes back (77-90 % end within 30 s of the first inhibitor
// with 0-1 defenders up; the nexus falls with 3 up in 13 % of games). A
// window that has started with the base open goes on against 3 defenders.

const { closeWithUp } = content.conversion;
const now = gameSecond(30, 20);

/** Red with `alive` players up, its towers down and `open` an inhibitor down. */
const sieged = (alive: number, open: boolean, minute = 30): MatchState => {
	const state = createMatch(matchSetup({ seed: 3 }));
	return defended(
		{
			...state,
			minute,
			red: {
				...state.red,
				towers: { top: 3, mid: 3, bot: 3 },
				inhibitors: { top: open ? gameSecond(34, 0) : 0, mid: 0, bot: 0 },
			},
		},
		alive,
		gameSecond(minute + 2, 0),
	);
};

describe("R1 · a close that has started goes on against one defender more", () => {
	it("closes against closeWithUp + 1 defenders once started with the base open", () => {
		const state = sieged(closeWithUp + 1, true);
		expect(reach(state, "blue", now).closing).toBe(false);
		expect(windowReach(state, "blue", now, true).closing).toBe(true);
	});

	it("not against two defenders more", () => {
		const state = sieged(closeWithUp + 2, true);
		expect(windowReach(state, "blue", now, true).closing).toBe(false);
	});

	it("not on the first attempt of the window", () => {
		const state = sieged(closeWithUp + 1, true);
		expect(windowReach(state, "blue", now, false)).toEqual(
			reach(state, "blue", now),
		);
	});

	it("not while the base is closed", () => {
		const state = sieged(closeWithUp + 1, false);
		expect(windowReach(state, "blue", now, true)).toEqual(
			reach(state, "blue", now),
		);
	});

	it("is the reach of always with fewer defenders or before the nexus can fall", () => {
		for (let alive = 0; alive <= closeWithUp; alive++) {
			const state = sieged(alive, true);
			expect(windowReach(state, "blue", now, true)).toEqual(
				reach(state, "blue", now),
			);
		}
		const early = sieged(
			closeWithUp + 1,
			true,
			content.conversion.nexusFrom - 1,
		);
		const second = gameSecond(content.conversion.nexusFrom - 1, 20);
		expect(windowReach(early, "blue", second, true)).toEqual(
			reach(early, "blue", second),
		);
	});

	it("needs a lead of two players, as the baron's and the first inhibitor's: five against three (E, plan 39 §9)", () => {
		// Pro closes after a late ace fall with the winner's own dead: 76, 61,
		// 37 and 18 % with 0, 1, 2 and 3 of them (1,593 fights from minute 25).
		const state = sieged(closeWithUp + 1, true);
		const fourUp = outnumbered(state, 1, gameSecond(32, 0));
		expect(windowReach(fourUp, "blue", now, true)).toEqual(
			reach(fourUp, "blue", now),
		);
		expect(windowReach(fourUp, "blue", now, true).closing).toBe(false);
	});
});
