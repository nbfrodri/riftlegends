import { LAST_LANE_PLATES, type Side } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";
import { idiv } from "../../math/int";
import { pick, weighted } from "../../rng/helpers";
import { CONTEST_IDS } from "../../rng/scopes";
import type { Rng } from "../../rng/streams";
import type { MatchCause } from "../cause-keys";
import { planCause, plannedChance } from "../initiative";
import {
	LANES,
	type Lane,
	plateGold,
	platesLeft,
	towersDownAt,
} from "../map-state";
import { gameSecond } from "../player-state";
import { presenceOf, upAt, weightsOf } from "../presence";
import { lanesNextTo, type PitArea } from "../siege-priority";
import { type MatchState, other } from "../state";
import { type Contest, type ContestEvent, paid, roll } from "./contest";
import { edge, outcome } from "./edge";
import { objectiveUp } from "./objectives";

// Sieges of plan 45, E3 (#1397): from 15:00 a side takes plates of a lane
// tower of the other without felling it, on side pressure (stream 43) or as
// a poke before a living objective (stream 41; user, decision 8: one kind,
// two triggers). Before it the plates have a pace of their own
// (`early-plates`, #2028). The last plate falls with the tower, so a siege
// leaves at least one. Rates, plates and pokes are the pros' (`pro-plays.json`).

/** The first minute with these sieges: 15:00 to 16:00. */
const FIRST_MINUTE = LAST_LANE_PLATES + 1;
/** Where the phases of the pro rate start: 15:00, 20:00, 25:00, 30:00, 35:00. */
const PHASE_STARTS = [15, 20, 25, 30, 35].map((minute) => minute * 60);
const LANERS = ["top", "mid", "bot"] as const;

const { rate, plates: platesByCount, pokes } = plays.sieges;
const SIEGES = rate.reduce((sum, [sieges = 0]) => sum + sieges, 0);
/** Share of the pro sieges that are pokes, per 10,000. */
const POKE_SHARE = idiv((pokes[0] ?? 0) * 10_000, SIEGES);

/** The lanes next to a pit with its objective up at `at`. */
function nextToLivePits(state: MatchState, at: number): readonly Lane[] {
	const up = (pit: PitArea) =>
		pit === "dragon"
			? objectiveUp(state, "dragon", at) || objectiveUp(state, "elder", at)
			: objectiveUp(state, "baron", at) || objectiveUp(state, "herald", at);
	const pits = (["dragon", "baron"] as const).filter(up);
	return LANES.filter((lane) =>
		pits.some((pit) => lanesNextTo(pit).includes(lane)),
	);
}

/**
 * Chance, per 10,000, of a siege in one minute of one lane of a side with a
 * lane tower up, at second `at`: the pros' sieges per minute of such a lane in
 * its phase.
 */
function siegeRate(at: number) {
	const phase = PHASE_STARTS.reduce(
		(found, start, i) => (at >= start ? i : found),
		-1,
	);
	const [sieges = 0, seconds = 0] = rate[phase] ?? [];
	return seconds > 0 ? idiv(sieges * 60 * 10_000, seconds) : 0;
}

/** Lanes, of both sides, that have a lane tower up at second `at`. */
const standing = (state: MatchState, at: number) =>
	(["blue", "red"] as const).reduce(
		(sum, side) =>
			sum +
			LANES.filter((lane) => towersDownAt(state[side], lane, at) < 3).length,
		0,
	);

/**
 * Plates left at second `at` on the tower of `lane` that stands then. One
 * that falls later in the minute has none: its fall, resolved earlier, paid
 * them all (#1588).
 */
function platesAt(lost: MatchState["blue"], lane: Lane, at: number) {
	if (towersDownAt(lost, lane, at) < lost.towers[lane]) return 0;
	return platesLeft(lost.towers, lost.plates, lane);
}

/** The lane pressure and game plan a side brings to a siege, on top of its profile. */
export function siegeCauses(
	state: MatchState,
	side: Side,
	play: "poke" | "sidePressure",
): MatchCause[] {
	const { lanePressure } = state.context[side];
	const perPoint = state.context.rules.plays.siege.lanePressure;
	const mean = idiv(
		LANERS.reduce((sum, role) => sum + lanePressure[role], 0),
		LANERS.length,
	);
	return [
		{ key: "lanePressure", points: (mean - 50) * perPoint },
		...planCause(state, side, play),
	];
}

/** Plates of one siege, as the pros' sieges take, and never more than `most`. */
function platesOf(rng: Rng, most: number) {
	const weights = platesByCount.slice(0, most < 4 ? most : 4);
	return weighted(rng, weights) + 1;
}

/** The event of a siege: `winner` took `taken` plates of a tower of `lane` that stands. */
export const siegeEvent = ({
	winner,
	lane,
	tier,
	minute,
	second,
	taken,
	told,
}: {
	winner: Side;
	lane: Lane;
	tier: 1 | 2 | 3;
	minute: number;
	second: number;
	taken: number;
	told: ReturnType<typeof outcome>;
}): ContestEvent => ({
	kind: "siege",
	side: winner,
	zone: `lane-${lane}`,
	tier,
	second,
	kills: [],
	plates: paid(winner, taken),
	gold: paid(winner, taken * plateGold(tier, gameSecond(minute, second))),
	...told,
});

const siege = (id: number, poke: boolean): Contest => ({
	id,
	due: (state) => state.minute >= FIRST_MINUTE,
	resolve(state, rng, second) {
		const at = gameSecond(state.minute, second);
		const share = poke ? POKE_SHARE : 10_000 - POKE_SHARE;
		const chance = idiv(siegeRate(at) * standing(state, at) * share, 10_000);
		const play = poke ? "poke" : "sidePressure";
		if (!roll(rng, plannedChance(state, play, chance))) return [];
		const result = edge(
			state,
			"siege",
			{
				blue: siegeCauses(state, "blue", play),
				red: siegeCauses(state, "red", play),
			},
			undefined,
			at,
		);
		// A siege needs someone up: with nobody on either side there is none.
		const weights = weightsOf(state.context.rules, "siege");
		const up = upAt(state, at);
		if (presenceOf(weights, up.blue) + presenceOf(weights, up.red) === 0)
			return [];
		const winner: Side = roll(rng, result.blue) ? "blue" : "red";
		const lost = state[other(winner)];
		const lanes = poke ? nextToLivePits(state, at) : LANES;
		// The last plate falls with the tower (V13).
		const targets = lanes.filter((lane) => platesAt(lost, lane, at) >= 2);
		if (targets.length === 0) return [];
		const lane = pick(rng, targets);
		const taken = platesOf(rng, platesAt(lost, lane, at) - 1);
		return [
			siegeEvent({
				winner,
				lane,
				tier: (towersDownAt(lost, lane, at) + 1) as 1 | 2 | 3,
				minute: state.minute,
				second,
				taken,
				told: outcome(result, winner),
			}),
		];
	},
});

export const SIDE_PRESSURE_CONTEST = siege(CONTEST_IDS.sidePressure, false);
export const POKE_CONTEST = siege(CONTEST_IDS.poke, true);
export const SIEGE_CONTESTS: readonly Contest[] = [
	POKE_CONTEST,
	SIDE_PRESSURE_CONTEST,
];
