import type { MatchContent } from "@rift-legends/contracts";
import { MATCH_CONTESTS, playMatch } from "../loop";
import { mentalEdge, type SeriesContext } from "../mental";
import { gameSecond } from "../player-state";
import type { MatchSetup } from "../state";
import { scenario } from "./scenarios";

const opening: SeriesContext = {
	game: 1,
	decisive: false,
	stage: "regular",
	results: [],
};

/** Up to this many players up on the shorter side, a fight is small (plan 34). */
const SMALL = 3;
/** A fight in a jungle quadrant before 20:00 is small too (decision 2, #908). */
const JUNGLE_UNTIL = 20 * 60;

/** Team `a`'s ganks in one game, and how many of its fights were small. */
function ganks(setup: MatchSetup) {
	const { state, events } = playMatch(setup, MATCH_CONTESTS);
	const side = state.context.blue.team === "a" ? "blue" : "red";
	const played = events.filter((e) => e.kind === "gank");
	const fights = events.filter((e) => e.kind === "fight");
	const up = (down: readonly unknown[] | undefined) => 5 - (down?.length ?? 0);
	const small = fights.filter((e) => {
		const blue = up(e.down?.blue);
		const red = up(e.down?.red);
		const jungle =
			e.zone.startsWith("jungle-") &&
			gameSecond(e.minute, e.second) < JUNGLE_UNTIL;
		return (blue < red ? blue : red) <= SMALL || jungle;
	});
	return {
		played: played.length,
		won: played.filter((e) => e.side === side).length,
		fights: fights.length,
		small: small.length,
	};
}

/**
 * Paired games of two equal control teams (K33, plan 34 #908): with the same
 * seed, team `a` plays once with its jungler's skirmishing at `low` and once
 * at `high`; team `b`'s jungler keeps the pool's 60. Team `a` plays blue on
 * even seeds and red on odd ones.
 */
export function skirmishingProbes(pairs: number, low = 40, high = 80) {
	const totals = {
		low: { played: 0, won: 0 },
		high: { played: 0, won: 0 },
	};
	let fights = 0;
	let small = 0;
	for (let seed = 0; seed < pairs; seed++) {
		const base = scenario(0, seed, "control");
		const skirmishing = (value: number): MatchContent => ({
			...base.match,
			players: base.match.players.map((p) =>
				p.id === "a-jungle"
					? { ...p, attributes: { ...p.attributes, skirmishing: value } }
					: p,
			),
		});
		const swap = seed % 2 === 1;
		const blue = swap ? base.red : base.blue;
		const red = swap ? base.blue : base.red;
		for (const [key, value] of [
			["low", low],
			["high", high],
		] as const) {
			const match = skirmishing(value);
			const game = ganks({
				...base,
				match,
				blue,
				red,
				mental: {
					blue: mentalEdge(base.draft, match, blue, "blue", opening),
					red: mentalEdge(base.draft, match, red, "red", opening),
				},
			});
			totals[key].played += game.played;
			totals[key].won += game.won;
			fights += game.fights;
			small += game.small;
		}
	}
	const rate = ({ played, won }: { played: number; won: number }) =>
		played === 0 ? 0 : (won / played) * 100;
	return {
		/** Percentage points more ganks team `a` wins with `high`. */
		gain: rate(totals.high) - rate(totals.low),
		/** Percent of the fights of both games that are small: 3 or fewer up on a side, or in the jungle before 20:00. */
		small: fights === 0 ? 0 : (small / fights) * 100,
	};
}
