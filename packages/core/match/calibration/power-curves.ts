import { ROLES, type Side } from "@rift-legends/contracts";
import { type IdentityTemplate, withIdentities } from "../fixtures/identities";
import { MATCH_CONTESTS, matchDuration, playMinute } from "../loop";
import { createMatch, type MatchState } from "../state";
import { median } from "./play-mix";
import { scenario } from "./scenarios";

const SIDES = ["blue", "red"] as const;
type Peak = "early" | "mid" | "late";

/** Five plain champions that peak in the same phase. */
const peaking = (power: Peak): IdentityTemplate =>
	Object.fromEntries(ROLES.map((role) => [role, { power }]));

/** Plays on until a nexus falls: who won and how long the game was. */
function finish(start: MatchState): { winner: Side; seconds: number } {
	// Folds the minutes itself: a kill after the nexus stays, winner and length are the same (#1991).
	let state = start;
	let seconds = 0;
	while (state.winner === null) {
		const next = playMinute(state, MATCH_CONTESTS);
		state = next.state;
		seconds = matchDuration(next.events.at(-1));
	}
	return { winner: state.winner, seconds };
}

const withoutFade = (state: MatchState): MatchState => ({
	...state,
	context: {
		...state.context,
		rules: { ...state.context.rules, earlyFadePoints: 0 },
	},
});

/** Only an early team fades: any other would replay the same game. */
const fades = (own: Peak, converted: boolean) => own === "early" && !converted;

const percent = (values: readonly boolean[]) =>
	(values.filter(Boolean).length * 100) / values.length;

/**
 * K15 (plan 08, #354): five champions of peak `own` against five of `rival`,
 * equal players and seeds, `perSide` games on each side. The games an early
 * `own` had not converted at the checkpoint are played on from there twice,
 * with the fade and without it.
 */
export function powerCurve(own: Peak, rival: Peak, perSide: number, from = 0) {
	const wins: number[] = [];
	const losses: number[] = [];
	const faded: boolean[] = [];
	const unfaded: boolean[] = [];
	for (const side of SIDES) {
		for (let seed = from; seed < from + perSide; seed++) {
			const base = scenario(0, seed, "control");
			let state = createMatch(
				side === "blue"
					? withIdentities(base, peaking(own), peaking(rival))
					: withIdentities(base, peaking(rival), peaking(own)),
			);
			const { earlyFadeFrom } = state.context.rules;
			while (state.minute < earlyFadeFrom)
				state = playMinute(state, MATCH_CONTESTS).state;
			const end = finish(state);
			(end.winner === side ? wins : losses).push(end.seconds / 60);
			if (!fades(own, state.converted[side])) continue;
			faded.push(end.winner === side);
			unfaded.push(finish(withoutFade(state)).winner === side);
		}
	}
	return {
		/** Games `own` wins, in %. */
		winRate: (wins.length * 100) / (wins.length + losses.length),
		/** Median length of the games each one wins, in minutes. */
		minutes: { own: median(wins), rival: median(losses) },
		/** Games not converted at the checkpoint and what `own` wins of them, in %. */
		unconverted: {
			games: faded.length,
			faded: percent(faded),
			unfaded: percent(unfaded),
		},
	};
}
