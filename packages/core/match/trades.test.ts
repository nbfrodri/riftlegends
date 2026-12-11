import type { Side } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import plays from "../content/real/pro-plays.json";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { FIGHT_CONTEST } from "./contests/fights";
import { matchSetup } from "./fixtures/setup";
import { createMatch, type MatchState, other } from "./state";

/** Both teams with these averages of aggression and positioning. */
function styled(aggression: number, positioning: number): MatchState {
	const base = { ...createMatch(matchSetup()), minute: 20 };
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

/** The fights at 20:00 of `seeds` games, as the loser's and the winner's deaths. */
function fights(state: MatchState, seeds: number) {
	const players = (s: Side) => new Set(Object.values(state.context[s].players));
	const out: { lost: number; traded: number }[] = [];
	for (let seed = 0; seed < seeds; seed++) {
		const game = { ...state, context: { ...state.context, seed } };
		const rng = createRng(
			deriveSeed(seed, SCOPES.match, 1, 20, FIGHT_CONTEST.id),
		);
		for (const event of FIGHT_CONTEST.resolve(game, rng, 30)) {
			const losers = players(other(event.side));
			const lost = event.kills.filter((k) => losers.has(k.victim)).length;
			out.push({ lost, traded: event.kills.length - lost });
		}
	}
	return out;
}

/** Style at the centre of the real players: the pro table as it is. */
const CENTRE = 72;

it("the winner's deaths follow the pro table by the loser's deaths, even fights included (#1396)", () => {
	// `pro-plays.json`, `trades`: the fights from 14:00 by how many the loser
	// lost (rows 1 to 5), counted by the winner's deaths (0 to as many). For
	// the loser losing 1, 2 and 3, the sim's shares are within four standard
	// errors of the pros'.
	const drawn = fights(styled(CENTRE, CENTRE), 12_000);
	for (const lost of [1, 2, 3]) {
		const row = plays.trades[lost - 1] as number[];
		const pro = row.reduce((sum, n) => sum + n, 0);
		const mine = drawn.filter((fight) => fight.lost === lost);
		expect(mine.length, `lost ${lost}`).toBeGreaterThan(300);
		row.forEach((count, traded) => {
			const want = (count * 100) / pro;
			const n = mine.filter((fight) => fight.traded === traded).length;
			const share = (n * 100) / mine.length;
			const variance = (want * (100 - want)) / mine.length;
			expect(
				(share - want) ** 2,
				`lost ${lost}, traded ${traded}: ${share} against ${want}`,
			).toBeLessThanOrEqual(16 * variance);
		});
	}
	// Even fights happen, as with the pros (1–1 in 11.5 % of the one-death fights).
	expect(drawn.some(({ lost, traded }) => lost === traded)).toBe(true);
});

it("aggressive teams trade more, a well positioned winner less: a small tilt over the pro table (#1396)", () => {
	const mean = (state: MatchState) => {
		const drawn = fights(state, 4_000);
		return drawn.reduce((sum, f) => sum + f.traded, 0) / drawn.length;
	};
	const centre = mean(styled(CENTRE, CENTRE));
	expect(mean(styled(CENTRE + 10, CENTRE))).toBeGreaterThan(centre);
	expect(mean(styled(CENTRE, CENTRE + 10))).toBeLessThan(centre);
});
