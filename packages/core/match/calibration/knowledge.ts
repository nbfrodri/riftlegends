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

/** Team `a`'s mid lane contests in one game: how many it played and won. */
function midLane(setup: MatchSetup) {
	const { state, events } = playMatch(setup, MATCH_CONTESTS);
	const side = state.context.blue.team === "a" ? "blue" : "red";
	const mid = events.filter((e) => e.kind === "lane" && e.zone === "lane-mid");
	return {
		played: mid.length,
		won: mid.filter((e) => e.side === side).length,
		events,
	};
}

/**
 * Paired games of two equal control teams (K32, plan 34 #906): with the same
 * seed, team `a` plays once with its mid's matchup knowledge at `low` and once
 * at `high`; team `b`'s mid keeps the pool's 60. The mid matchup is `net` for
 * `a` on half the seeds and `-net` on the other half, and team `a` plays blue
 * on even seeds and red on odd ones.
 */
export function matchupProbes(pairs: number, net: number, low = 40, high = 80) {
	const totals = { low: { played: 0, won: 0 }, high: { played: 0, won: 0 } };
	let same = 0;
	for (let seed = 0; seed < pairs; seed++) {
		const base = scenario(0, seed, "control");
		const sign = seed % 4 < 2 ? 1 : -1;
		const draft =
			net === 0
				? base.draft
				: {
						...base.draft,
						matchups: [
							{
								champion: base.blue.roles.mid,
								against: base.red.roles.mid,
								role: "mid" as const,
								value: sign * net,
							},
						],
					};
		const knowing = (value: number): MatchContent => ({
			...base.match,
			players: base.match.players.map((p) =>
				p.id === "a-mid"
					? { ...p, attributes: { ...p.attributes, matchupKnowledge: value } }
					: p,
			),
		});
		const swap = seed % 2 === 1;
		const blue = swap ? base.red : base.blue;
		const red = swap ? base.blue : base.red;
		const [lowGame, highGame] = [low, high].map((value) => {
			const match = knowing(value);
			return midLane({
				...base,
				draft,
				match,
				blue,
				red,
				mental: {
					blue: mentalEdge(draft, match, blue, "blue", opening),
					red: mentalEdge(draft, match, red, "red", opening),
				},
			});
		}) as [ReturnType<typeof midLane>, ReturnType<typeof midLane>];
		totals.low.played += lowGame.played;
		totals.low.won += lowGame.won;
		totals.high.played += highGame.played;
		totals.high.won += highGame.won;
		if (JSON.stringify(lowGame.events) === JSON.stringify(highGame.events))
			same++;
	}
	const rate = ({ played, won }: { played: number; won: number }) =>
		played === 0 ? 0 : (won / played) * 100;
	return {
		/** Percentage points more mid lane contests team `a` wins with `high`. */
		gain: rate(totals.high) - rate(totals.low),
		/** Pairs whose two games were the same event for event. */
		same,
	};
}
