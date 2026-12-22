import { DRAKES, type Drake } from "@rift-legends/contracts";
import { soulOf } from "../objective-state";
import type { MatchState } from "../state";

/** The type of the soul of a finished game and whether its side won. */
interface Soul {
	readonly drake: Drake;
	readonly won: boolean;
}

/** The soul of a finished game, or none. */
export function soulResult(state: MatchState): Soul | undefined {
	for (const side of ["blue", "red"] as const) {
		const drake = soulOf(state[side]);
		if (drake) return { drake, won: state.winner === side };
	}
}

/** Souls of each type and the win rate (0–100) of the teams with them. */
export function soulRates(sample: readonly Soul[]) {
	return DRAKES.map((drake) => {
		const own = sample.filter((soul) => soul.drake === drake);
		const wins = own.filter(({ won }) => won).length;
		return { drake, count: own.length, rate: (wins / own.length) * 100 };
	});
}
