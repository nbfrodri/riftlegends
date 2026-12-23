import { MATCH_CONTESTS, playEvents } from "../loop";
import type { MatchSetup } from "../state";
import { probed } from "./probed";
import { scenario } from "./scenarios";

/** Team `a`'s mid lane contests in one game: how many it played and won. */
function midLane(setup: MatchSetup) {
	const { state, events } = playEvents(setup, MATCH_CONTESTS);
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
		const game = (value: number) =>
			midLane(probed({ ...base, draft }, "mid", "matchupKnowledge", value));
		const lowGame = game(low);
		const highGame = game(high);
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
