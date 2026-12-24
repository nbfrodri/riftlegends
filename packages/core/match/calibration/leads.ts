import { min } from "../../math/int";
import { lazy } from "../../test/lazy";
import { MATCH_CONTESTS, playEvents } from "../loop";
import { type Pool, scenario } from "./scenarios";

// K16's winner's lead (#1548, user 15-12) and K35's second barons (#1982,
// user 24-12) on 12,000 games: only what the bands read of each game, played
// in parts so that each part is a test of its own under the default time
// limit, as K30's pairs (#1559).

/** One game: its length in minutes, the winner's gold lead at the end and the barons that fell. */
export interface Lead {
	readonly minutes: number;
	readonly lead: number;
	readonly objectives: { readonly barons: number };
}

function leadOf(pool: Pool, seed: number): Lead {
	const { state, events } = playEvents(scenario(0, seed, pool), MATCH_CONTESTS);
	const winner = state.winner ?? "blue";
	const loser = winner === "blue" ? "red" : "blue";
	return {
		minutes: state.minute,
		lead: state[winner].gold - state[loser].gold,
		objectives: { barons: events.filter((e) => e.kind === "baron").length },
	};
}

/** The games of seeds `from` to `to` (not included) of `pool`, in parts of `partSize`. */
export function leadSample(
	pool: Pool,
	from: number,
	to: number,
	partSize: number,
) {
	const parts: { from: number; to: number; games: () => Lead[] }[] = [];
	for (let start = from; start < to; start += partSize) {
		const end = min(to, start + partSize);
		parts.push({
			from: start,
			to: end,
			games: lazy(() =>
				Array.from({ length: end - start }, (_, i) => leadOf(pool, start + i)),
			),
		});
	}
	return { parts, games: lazy(() => parts.flatMap((part) => part.games())) };
}
