import { DRAKES, type Drake } from "@rift-legends/contracts";
import { lazy } from "../../test/lazy";
import { MATCH_CONTESTS, playMatch } from "../loop";
import { soulOf } from "../objective-state";
import type { MatchState } from "../state";
import { scenario } from "./scenarios";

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

/** The souls in the games of equal control teams of `count` seeds from `from`. */
const souls = (from: number, count: number) =>
	Array.from({ length: count }, (_, i) =>
		soulResult(
			playMatch(scenario(0, from + i, "control"), MATCH_CONTESTS).state,
		),
	).filter((soul) => soul !== undefined);

/** Souls of each type and the win rate (0–100) of the teams with them. */
export function soulRates(sample: readonly Soul[]) {
	return DRAKES.map((drake) => {
		const own = sample.filter((soul) => soul.drake === drake);
		const wins = own.filter(({ won }) => won).length;
		return { drake, count: own.length, rate: (wins / own.length) * 100 };
	});
}

/**
 * The souls of equal teams (K36, plan 35), played on first use in `count`
 * parts of `size` seeds, so that a test of its own plays each part.
 */
export function soulSample(count: number, size: number) {
	const parts = Array.from({ length: count }, (_, i) => ({
		from: i * size,
		souls: lazy(() => souls(i * size, size)),
	}));
	return {
		parts,
		rates: lazy(() => soulRates(parts.flatMap((part) => part.souls()))),
	};
}
