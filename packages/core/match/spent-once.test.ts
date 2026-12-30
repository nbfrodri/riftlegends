import { ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { idiv } from "../math/int";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { gameSecond } from "./player-state";

/** Every use of an ultimate or a spell before it was back, in the game of `seed`. */
function usedTwice(seed: number): string[] {
	const setup = matchSetup({ seed });
	const { events } = playMatch(setup, MATCH_CONTESTS);
	const { hextechHaste } = setup.match.rules.drakes;
	const back = new Map<string, number>();
	const early: string[] = [];
	for (const event of events) {
		const at = gameSecond(event.minute, event.second);
		for (const side of ["blue", "red"] as const)
			for (const { role, resource, readyAt } of event.spent?.[side] ?? []) {
				const key = `${side} ${role} ${resource}`;
				if (at < (back.get(key) ?? 0))
					early.push(`seed ${seed}: ${key} at ${at}, a ${event.kind}`);
				back.set(key, readyAt);
			}
		if (event.kind !== "dragon" || event.drake !== "hextech") continue;
		// A hextech dragon shortens what is left (#911): at most by this, that of
		// an ultimate cast without haste.
		for (const role of ROLES) {
			const key = `${event.side} ${role} ult`;
			const left = (back.get(key) ?? 0) - at;
			if (left > 0)
				back.set(key, at + idiv(left * 100, 100 + hextechHaste) - 1);
		}
	}
	return early;
}

describe("what a player spends is spent once (#1301)", () => {
	it.each([0, 10, 20, 30, 40, 50, 60, 70])(
		"no ultimate or spell is used again before it is back, whatever the events of the minute: 10 games from seed %i",
		(from) => {
			const games = Array.from({ length: 10 }, (_, i) => usedTwice(from + i));
			expect(games.flat()).toEqual([]);
		},
	);
});
