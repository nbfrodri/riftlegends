import { ROLES, type Role } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { int } from "../../rng/helpers";
import { SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { lazy } from "../../test/lazy";
import { type ChampionKind, killFactor } from "../champion-kind";
import { matchSetup } from "../fixtures/setup";
import { createMatch, type MatchState } from "../state";
import { LANE_CONTESTS } from "./lane";

const base = lazy(() => ({ ...createMatch(matchSetup()), minute: 3 }));
const SEEDS = 4000;

/** Both sides with `kind` in every role, so the winner does not matter. */
function withKind(kind: ChampionKind | null): MatchState {
	const state = base();
	const kinds = Object.fromEntries(ROLES.map((r) => [r, kind])) as Record<
		Role,
		ChampionKind | null
	>;
	return {
		...state,
		context: {
			...state.context,
			blue: { ...state.context.blue, kinds },
			red: { ...state.context.red, kinds },
		},
	};
}

/** Plays a lane contest over many seeds: the share of won lanes with a kill. */
function killRate(state: MatchState, id: number) {
	const contest = LANE_CONTESTS.find((c) => c.id === id);
	let kills = 0;
	let next = 0;
	for (let seed = 0; seed < SEEDS; seed++) {
		const rng = createRng(deriveSeed(seed, SCOPES.match, 1, 3, id));
		const events = contest?.resolve(state, rng, 30) ?? [];
		kills += events[0]?.kills.length ?? 0;
		next += int(rng, 0, 9999);
	}
	return { rate: (kills / SEEDS) * 100, next };
}

describe("R1 · a won lane ends in a kill as often as the winner's kind scores (#326)", () => {
	// 25 % of won lanes end in a kill for a champion that scores like its role.
	const neutral = lazy(() => killRate(withKind(null), 1));

	it("a tank top kills less in lane and an assassin more, by the pro kill factor", () => {
		const tank = killRate(withKind("tank"), 1).rate;
		const assassin = killRate(withKind("assassin"), 1).rate;
		expect(neutral().rate).toBeGreaterThan(23);
		expect(neutral().rate).toBeLessThan(27);
		expect(tank).toBeLessThan(neutral().rate);
		expect(assassin).toBeGreaterThan(neutral().rate);
		expect(
			Math.abs(tank - (25 * killFactor("top", "tank")) / 1000),
		).toBeLessThan(2);
	});

	it("the mid lane follows its kind too; the bot lane, a pair, does not", () => {
		expect(killRate(withKind("tank"), 2).rate).toBeLessThan(
			killRate(withKind(null), 2).rate,
		);
		expect(killRate(withKind("tank"), 3).rate).toBe(
			killRate(withKind(null), 3).rate,
		);
	});

	it("draws the same rolls whatever the kind", () => {
		expect(killRate(withKind("tank"), 1).next).toBe(neutral().next);
	});
});
