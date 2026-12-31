import { LAST_LANE_PLATES, type Side } from "@rift-legends/contracts";
import pro from "../../content/real/pro-plates.json";
import { SCALE } from "../../math";
import { idiv } from "../../math/int";
import { weighted } from "../../rng/helpers";
import { CONTEST_IDS } from "../../rng/scopes";
import { LANES, type Lane, platesLeft } from "../map-state";
import { MID_GAME } from "../phase";
import { gameSecond } from "../player-state";
import { presenceOf, upAt, weightsOf } from "../presence";
import { type MatchState, other } from "../state";
import { type Contest, roll } from "./contest";
import { edge, outcome } from "./edge";
import { siegeCauses, siegeEvent } from "./siege";
import { structureEvent } from "./structure-fall";

// The plates of the outer towers from 2:00 to 15:00 (#2028): in each lane they
// fall in groups at the pros' pace (`pro-plates.json`), and the group that
// takes the last plate fells the tower, as in 789 of 797 of the pros' falls
// before 15:00. From 15:00 the pushes and the sieges take over.

/** First minute of the plates: 2:00 to 3:00. */
const FIRST_MINUTE = 3;
/** Where the spans of `rate` start, and those of `plates`. */
const RATE_STARTS = [2, 5, 8, 11, 14].map((minute) => minute * 60);
const PLATE_STARTS = [2, 11, 14].map((minute) => minute * 60);

/**
 * Share, per 10,000, of the groups from 14:00 that fell a tower on their own:
 * of the pros' 2,138 falls in 10,000 games between 14:00 and 15:00, 144 are
 * those the windows of a won fight already take here (`conversion`), measured
 * over 8,000 games. Before 14:00 they take none to speak of (17). It is a
 * count of our own games, not the pros': measure it again when those windows,
 * the fights before 15:00 or the cost of a tower change.
 */
const ALONE = SCALE - idiv(144 * SCALE, 2138);

const spanOf = (starts: readonly number[], at: number) =>
	starts.filter((from) => at >= from).length - 1;

/** The pros' counts for a lane: mid's towers lose far fewer plates. */
const proOf = (lane: Lane) => (lane === "mid" ? pro.mid : pro.side);

/**
 * Chance, per 10,000, that an outer tower of `lane` that stands with `off`
 * plates off loses a group of them in the minute of second `at`: the pros'
 * groups for each minute one stood so.
 */
export function groupChance(lane: Lane, at: number, off: number): number {
	const [groups = 0, seconds = 0] =
		proOf(lane).rate[spanOf(RATE_STARTS, at)]?.[off] ?? [];
	return seconds > 0 ? idiv(groups * 60 * SCALE, seconds) : 0;
}

/** The pros' groups that took one, two... of the plates left on such a tower. */
export const groupSizes = (
	lane: Lane,
	at: number,
	off: number,
): readonly number[] =>
	proOf(lane).plates[spanOf(PLATE_STARTS, at)]?.[off] ?? [];

/** Who gets the plates: the lane's contest before 14:00, a siege's from it. */
function plateEdge(state: MatchState, lane: Lane, at: number) {
	if (at < MID_GAME * 60) return edge(state, "lane", {}, lane, at);
	const causes = (side: Side) => siegeCauses(state, side, "sidePressure");
	return edge(
		state,
		"siege",
		{ blue: causes("blue"), red: causes("red") },
		undefined,
		at,
	);
}

/** Whether someone of either side is up to take plates of `lane` at `at`. */
function contested(state: MatchState, lane: Lane, at: number) {
	const { rules } = state.context;
	const weights =
		at < MID_GAME * 60
			? weightsOf(rules, "lane", lane)
			: weightsOf(rules, "siege");
	const up = upAt(state, at);
	return presenceOf(weights, up.blue) + presenceOf(weights, up.red) > 0;
}

const plates = (lane: Lane, id: number): Contest => ({
	id,
	due: ({ minute }) => minute >= FIRST_MINUTE && minute <= LAST_LANE_PLATES,
	resolve(state, rng, second) {
		const at = gameSecond(state.minute, second);
		if (!contested(state, lane, at)) return [];
		const result = plateEdge(state, lane, at);
		const winner: Side = roll(rng, result.blue) ? "blue" : "red";
		const lost = state[other(winner)];
		// Its outer tower is down, or falls later in the minute with them all.
		if (lost.towers[lane] > 0) return [];
		const off = lost.plates[lane];
		// One side wins the lane each minute, so its chance counts for the two
		// towers: each loses its plates at the pros' pace.
		if (!roll(rng, 2 * groupChance(lane, at, off))) return [];
		const taken = weighted(rng, groupSizes(lane, at, off)) + 1;
		// A group of plates uses no spell or ultimate of its own.
		const { spent: _, ...told } = outcome(result, winner);
		if (taken < platesLeft(lost.towers, lost.plates, lane))
			return [
				siegeEvent({
					winner,
					lane,
					tier: 1,
					minute: state.minute,
					second,
					taken,
					told,
				}),
			];
		if (at >= MID_GAME * 60 && !roll(rng, ALONE)) return [];
		const { economy } = state.context.rules;
		return [
			structureEvent(
				{ kind: "tower", tier: 1 },
				lane,
				winner,
				lost,
				state.minute,
				economy,
				{ side: winner, second, kills: [], ...told },
			).event,
		];
	},
});

const IDS: Readonly<Record<Lane, number>> = {
	top: CONTEST_IDS.platesTop,
	mid: CONTEST_IDS.platesMid,
	bot: CONTEST_IDS.platesBot,
};

/** One contest a lane, each at its own second of the minute. */
export const EARLY_PLATE_CONTESTS: readonly Contest[] = LANES.map((lane) =>
	plates(lane, IDS[lane]),
);
