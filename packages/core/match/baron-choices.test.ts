import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { baronChoicesOf } from "./calibration/chases";
import { matchSetup } from "./fixtures/setup";
import { minuteOfSecond } from "./player-state";
import { createMatch, other } from "./state";

const state = createMatch(matchSetup());
const at = (second: number) => ({
	minute: minuteOfSecond(second),
	second: second % 60,
});
const event = (own: Partial<MatchEvent>): MatchEvent => ({
	game: 1,
	minute: 1,
	second: 0,
	kind: "fight",
	side: "blue",
	zone: "baron-pit",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
	...own,
});
/** A fight `side` wins at `second` that leaves those rivals down for 55 s. */
const won = (side: Side, second: number, roles: readonly Role[]) =>
	event({
		...at(second),
		side,
		kills: roles.map((role) => ({
			killer: state.context[side].players.mid,
			victim: state.context[other(side)].players[role],
			assists: [],
			respawnAt: second + 55,
		})),
	});
const baron = (side: Side, second: number) =>
	event({ ...at(second), side, kind: "baron" });
const two = ["top", "mid"] as const;

// As `timeline-baron-takes.ts` counts the pros (#2005, #2073): "a later team
// fight won by the rival takes the baron from the one before it, and a lone kill
// is part of its minute" of `timeline-baron-takes.test.ts`.
it("a baron after two won fights is the last one's choice, whoever won it", () => {
	const barons = (events: readonly MatchEvent[]) =>
		baronChoicesOf(state, events).map((choice) => choice.baron);
	const first = won("blue", 1300, two);
	expect(barons([first, baron("blue", 1340)])).toEqual([true]);
	expect(
		barons([first, won("blue", 1320, ["bot", "support"]), baron("blue", 1340)]),
	).toEqual([false, true]);
	// A lone kill in its minute is part of it, whoever gets it.
	for (const side of ["blue", "red"] as const)
		expect(
			barons([first, won(side, 1320, ["bot"]), baron("blue", 1340)]),
		).toEqual([true]);
	// The last one is the rival's: blue's baron is no take of either.
	const back = won("red", 1320, ["top", "jungle", "bot"]);
	expect(barons([first, back, baron("blue", 1340)])).toEqual([false, false]);
	// A baron at the second a fight ends comes before it.
	expect(
		barons([first, won("red", 1340, ["bot"]), baron("blue", 1340)]),
	).toEqual([true]);
});
