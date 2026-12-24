import { ROLES, type Side } from "@rift-legends/contracts";
import { type IdentityTemplate, withIdentities } from "../fixtures/identities";
import { MATCH_CONTESTS, matchDuration, playMinute } from "../loop";
import { createMatch, type MatchState } from "../state";
import { atLeast, between } from "./band-math";
import type { BandRow } from "./bands";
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
function powerCurve(own: Peak, rival: Peak, perSide: number, from = 0) {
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

export type PowerCurve = ReturnType<typeof powerCurve>;

/** The limits of K15: wins of each side of a pairing in %, minutes and points of wins. */
export const K15 = { wins: { min: 45, max: 55 }, minutes: 2, fade: 5 } as const;

/** The pairings of K15, `own` against `rival`. */
const PAIRINGS = {
	"early against mid": ["early", "mid"],
	"mid against late": ["mid", "late"],
	"early against late": ["early", "late"],
} as const satisfies Record<string, readonly [Peak, Peak]>;
export type Pairing = keyof typeof PAIRINGS;

/** The curve of a pairing: `perSide` games on each side from seed `from`. */
export function pairingCurve(pairing: Pairing, perSide: number, from = 0) {
	const [own, rival] = PAIRINGS[pairing];
	return powerCurve(own, rival, perSide, from);
}

/** Minutes the median win of `rival` takes over the one of `own`. */
export const longerWins = ({ minutes }: PowerCurve) =>
	minutes.rival - minutes.own;
/** Points of wins the fade takes from the games `own` had not converted. */
export const fadeCost = ({ unconverted }: PowerCurve) =>
	unconverted.unfaded - unconverted.faded;

/** The rows of K15 in the calibration report (#2005), as its test judges them. */
export function powerBandRows(
	curves: Readonly<Record<Pairing, PowerCurve>>,
): BandRow[] {
	const wins = (pairing: Pairing) =>
		between(
			`K15 ${pairing}, wins of the first, %`,
			curves[pairing].winRate,
			K15.wins.min,
			K15.wins.max,
			2,
		);
	const fade = (pairing: Pairing) =>
		atLeast(
			`K15 ${pairing}, cost of the fade, pp`,
			fadeCost(curves[pairing]),
			K15.fade,
			2,
		);
	return [
		wins("early against mid"),
		fade("early against mid"),
		wins("mid against late"),
		wins("early against late"),
		fade("early against late"),
		atLeast(
			"K15 early against late, minutes between the median wins",
			longerWins(curves["early against late"]),
			K15.minutes,
			2,
		),
	];
}
