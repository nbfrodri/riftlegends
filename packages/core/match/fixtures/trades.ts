import type { Side } from "@rift-legends/contracts";
import { expect } from "vitest";
import { SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import type { ContestEvent } from "../contests/contest";
import { FIGHT_CONTEST } from "../contests/fights";
import { createMatch, type MatchState, other } from "../state";
import { matchSetup } from "./setup";

/** Both teams with these averages of aggression and positioning, at `minute`. */
export function styled(
	aggression: number,
	positioning: number,
	minute = 20,
): MatchState {
	const base = { ...createMatch(matchSetup()), minute };
	const side = (s: Side) => ({
		...base.context[s],
		aggression,
		positioning,
	});
	return {
		...base,
		context: { ...base.context, blue: side("blue"), red: side("red") },
	};
}

/** The fights at `state`'s minute of `seeds` games from seed `from`, with the players of the side that lost. */
export function fightEvents(state: MatchState, seeds: number, from = 0) {
	const players = (s: Side) => new Set(Object.values(state.context[s].players));
	const out: { event: ContestEvent; losers: Set<string> }[] = [];
	for (let seed = from; seed < from + seeds; seed++) {
		const game = { ...state, context: { ...state.context, seed } };
		const rng = createRng(
			deriveSeed(seed, SCOPES.match, 1, state.minute, FIGHT_CONTEST.id),
		);
		for (const event of FIGHT_CONTEST.resolve(game, rng, 30))
			out.push({ event, losers: players(other(event.side)) });
	}
	return out;
}

/** Within four standard errors of the pro share `want` (percent) over `n`. */
export function nearPro(share: number, want: number, n: number, label: string) {
	const variance = (want * (100 - want)) / n;
	expect(
		(share - want) ** 2,
		`${label}: ${share} against ${want}`,
	).toBeLessThanOrEqual(16 * variance);
}

/** Style at the centre of the real players: the pro table as it is. */
export const CENTRE = 72;
