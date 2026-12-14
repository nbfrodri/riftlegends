import type { MatchContent } from "@rift-legends/contracts";
import { MATCH_CONTESTS, playMatch } from "../loop";
import { mentalEdge, type SeriesContext } from "../mental";
import type { MatchSetup } from "../state";
import { scenario } from "./scenarios";

const opening: SeriesContext = {
	game: 1,
	decisive: false,
	stage: "regular",
	results: [],
};

/** The minute K31 reads the mid's gold at: the end of the priority (plan 34). */
const MINUTE = 14;

/** Team `a`'s result in one game: whether it won, its mid's gold and first mid lane. */
function play(setup: MatchSetup) {
	const { state, events, snapshots } = playMatch(setup, MATCH_CONTESTS);
	const side = state.context.blue.team === "a" ? "blue" : "red";
	const gold =
		snapshots[MINUTE]?.players.find((p) => p.player === "a-mid")?.gold ?? 0;
	const at = events.findIndex(
		(e) => e.kind === "lane" && e.zone === "lane-mid",
	);
	const first = events[at];
	return {
		won: state.winner === side,
		gold,
		// Who won it and at what chance; its gold reads the pressure.
		first: first ? `${first.side} ${first.chance}` : "",
		// A roam before it (E6) may change it: the mid's pressure moves roams.
		roamedBefore: events
			.slice(0, at < 0 ? events.length : at)
			.some((e) => e.kind === "roam"),
	};
}

/**
 * Paired games of two equal control teams (K31, plan 34 #907): with the same
 * seed, team `a` plays once with its mid's lane pressure at `low` and once at
 * `high`; team `b`'s mid keeps the pool's 60. Team `a` plays blue on even
 * seeds and red on odd ones.
 */
export function lanePressureProbes(pairs: number, low = 40, high = 80) {
	let wins = 0;
	let gold = 0;
	let sameFirst = 0;
	let compared = 0;
	for (let seed = 0; seed < pairs; seed++) {
		const base = scenario(0, seed, "control");
		const pressing = (value: number): MatchContent => ({
			...base.match,
			players: base.match.players.map((p) =>
				p.id === "a-mid"
					? { ...p, attributes: { ...p.attributes, lanePressure: value } }
					: p,
			),
		});
		const swap = seed % 2 === 1;
		const blue = swap ? base.red : base.blue;
		const red = swap ? base.blue : base.red;
		const [lowGame, highGame] = [low, high].map((value) => {
			const match = pressing(value);
			return play({
				...base,
				match,
				blue,
				red,
				mental: {
					blue: mentalEdge(base.draft, match, blue, "blue", opening),
					red: mentalEdge(base.draft, match, red, "red", opening),
				},
			});
		}) as [ReturnType<typeof play>, ReturnType<typeof play>];
		wins += (highGame.won ? 1 : 0) - (lowGame.won ? 1 : 0);
		gold += highGame.gold - lowGame.gold;
		if (lowGame.roamedBefore || highGame.roamedBefore) continue;
		compared++;
		if (highGame.first === lowGame.first) sameFirst++;
	}
	return {
		/** Mean gold more team `a`'s mid has at minute 14 with `high`. */
		gold: gold / pairs,
		/** Percentage points more games team `a` wins with `high`. */
		gain: (wins / pairs) * 100,
		/** Pairs with no roam before the first mid lane contest in either game. */
		compared,
		/** Of those, pairs whose first mid lane contest had the same winner and chance. */
		sameFirst,
	};
}
