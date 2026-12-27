import type { Side } from "@rift-legends/contracts";
import { min, SCALE } from "../../math";
import { idiv } from "../../math/int";
import { int } from "../../rng/helpers";
import { CONTEST_IDS } from "../../rng/scopes";
import { withMarks } from "../attribution/champion-weights";
import { planCauses } from "../initiative";
import { nexusTowersAt, rebuiltNexusTower } from "../map-state";
import { gameSecond } from "../player-state";
import { GRUBS, LANES, type MatchState, other } from "../state";
import { TAKE, towerChance } from "../turrets";
import { type Contest, type ContestEvent, roll } from "./contest";
import { edge, outcome } from "./edge";
import {
	baronPressure,
	hasNumbers,
	openLanes,
	pushReach,
	type Reach,
} from "./reach";
import {
	BASE_TIER,
	baronInnerPace,
	CHAIN,
	CHAIN_WITHOUT_REACH,
	outerPace,
} from "./siege-chances";
import { siegeMarks } from "./siege-marks";
import {
	type Loss,
	structureEvent,
	type Target,
	target,
} from "./structure-fall";

/** First minute of pushes: the 16th, from 15:00, once the plates are gone (plan 38). */
const PUSH_FROM = 16;
/** Share of that chance, in percent, that a push takes an inhibitor. */
const INHIBITOR_PERCENT = 250;
/**
 * A push of the minute takes the nexus with this share, in percent, of the
 * chance, plus a share more per minute after the 30th. Most games end in the
 * window after a won fight instead (plan 08, #530). The ramp went from 3 to 6
 * when nexus towers began to rebuild: a push rarely finds both down (#883).
 */
const NEXUS_PERCENT = 2;
const NEXUS_RAMP = 6;
const NEXUS_RAMP_FROM = 30;
/**
 * What each buff adds to that chance. The baron's: away from the window of a
 * won fight, the pros take 0.87 towers a minute with it and 0.14 without, and
 * the simulation took 0.55 with it at 4000 (#1254).
 */
const BUFF_TAKE = { herald: 2500, baron: 9000, elder: 5000 } as const;
/** Extra chance per grub stack, and for the voidmites of the third. */
const GRUB_TAKE = 100;
const VOIDMITES_TAKE = 150;

/**
 * Chance, per 10,000, that a push won by `winner` takes a structure at second
 * `at` of the game. The baron's buff counts from its side being back from
 * its base to its last second (`baronPressure`, #1951, #2073).
 */
export function takeChance(state: MatchState, winner: Side, at: number) {
	const { buffs, grubs } = state[winner];
	let chance = TAKE + grubs * GRUB_TAKE;
	if (grubs >= GRUBS) chance += VOIDMITES_TAKE;
	for (const buff of ["herald", "baron", "elder"] as const) {
		const helps =
			buff === "baron"
				? baronPressure(state, winner, at)
				: buffs[buff] > state.minute;
		if (helps) chance += BUFF_TAKE[buff];
	}
	return chance;
}

/**
 * Chance, per 10,000, that a push won by `winner` takes `next` at second `at`
 * of the game from `loser`, as the push has left it, though the pace of an
 * inner one counts the lanes open when the minute began: a tower's goes with the
 * inverse of its effective health (E5), an inner tower's as the outer one's
 * (#1478) before the pace of each (`paced`), and none goes over 10,000. With
 * the baron's buff and without the numbers every push won takes an outer tower:
 * even so they fall 0.57 times a minute each, and to the pros 0.60 (#2027).
 */
export function pushChance(
	state: MatchState,
	winner: Side,
	next: Target,
	at: number,
	loser: Loss = state[other(winner)],
) {
	const chance = takeChance(state, winner, at);
	if (next.kind === "inhibitor")
		return min(SCALE, (chance * INHIBITOR_PERCENT) / 100);
	if (next.kind === "tower") {
		const rebuilt =
			next.tier === 4 && rebuiltNexusTower(nexusTowersAt(loser, at), at);
		// An inner tower falls as the outer one: how often a side goes for it
		// is the pros' (`innerTowerChance`, #1478).
		const tier = next.tier === 2 ? 1 : next.tier;
		if (next.tier === 1 && baronOnly(state, winner, at)) return SCALE;
		return towerChance(
			paced(state, winner, next.tier, at, chance),
			tier,
			at,
			rebuilt,
		);
	}
	const late =
		state.minute > NEXUS_RAMP_FROM ? state.minute - NEXUS_RAMP_FROM : 0;
	return min(SCALE, (chance * (NEXUS_PERCENT + NEXUS_RAMP * late)) / 100);
}

/** Whether `side` sieges with the baron's buff at second `at` and without the numbers. */
const baronOnly = (state: MatchState, side: Side, at: number) =>
	baronPressure(state, side, at) && !hasNumbers(state, side, at);

/**
 * `chance` of a push of `side` at a tower of `tier` at second `at`, at the pros'
 * pace without the numbers: an outer one without the baron's buff (`outerPace`,
 * #2005) and an inner one with it (`baronInnerPace`, #2027), by the lanes open
 * in `state`: one opened in the same minute does not count yet (#2073).
 */
function paced(
	state: MatchState,
	side: Side,
	tier: number,
	at: number,
	chance: number,
) {
	if (tier === 1 && !hasNumbers(state, side, at))
		return idiv(chance * outerPace(at), SCALE);
	if (tier !== 2 || !baronOnly(state, side, at)) return chance;
	return idiv(chance * baronInnerPace(openLanes(state, side, at), at), SCALE);
}

/**
 * What a push of reach `how` takes one after the other, with the chance of
 * each: `next`, and past a base turret its inhibitor, at the same second
 * (#1474), as often as the pros with that reach or without it (#1848, #1951).
 */
function pushSteps(
	next: Target,
	chance: number,
	{ pressing }: Reach,
): readonly (readonly [Target, number])[] {
	if (next.kind !== "tower" || next.tier !== BASE_TIER) return [[next, chance]];
	return [
		[next, chance],
		[{ kind: "inhibitor" }, pressing ? CHAIN : CHAIN_WITHOUT_REACH],
	];
}

/**
 * Each minute, each lane is pushed by whoever wins it; a push may take the
 * next structure in order: three towers, the inhibitor, two nexus towers and
 * the nexus, which can only fall while one of its inhibitors and both nexus
 * towers are down.
 */
const push: Contest = {
	id: CONTEST_IDS.push,
	due: (state) => state.minute >= PUSH_FROM,
	resolve(state, rng, first) {
		const lost: Record<Side, Loss> = { blue: state.blue, red: state.red };
		const events: ContestEvent[] = [];
		// The first push is at the contest's second, the others come after it.
		const seconds = [
			first,
			...LANES.slice(1).map(() => int(rng, first, 59)),
		].sort((a, b) => a - b);
		const { economy } = state.context.rules;
		const at = gameSecond(state.minute, first);
		const pushEdge = (play: "midPush" | "sidePush") =>
			edge(state, "siege", planCauses(state, play), undefined, at);
		const sideEdge = pushEdge("sidePush");
		// Lanes whose push took a structure: each takes the next second (#1682).
		let took = 0;
		for (const lane of LANES) {
			const result = lane === "mid" ? pushEdge("midPush") : sideEdge;
			const winner: Side = roll(rng, result.blue) ? "blue" : "red";
			const loser = other(winner);
			// The second this lane's structures would fall at.
			const second = seconds[took] ?? 59;
			const fall = gameSecond(state.minute, second);
			const take = (next: Target, chance: number) => {
				if (!roll(rng, chance)) return false;
				const taken = structureEvent(
					next,
					lane,
					winner,
					lost[loser],
					state.minute,
					economy,
					{
						side: winner,
						second,
						kills: [],
						...withMarks(
							outcome(result, winner),
							siegeMarks(state, winner, next, fall),
						),
					},
				);
				lost[loser] = taken.loss;
				// One push uses the ultimates once, on the first structure it takes.
				const { spent: _, ...rest } = taken.event;
				events.push(events.length === 0 ? taken.event : rest);
				return true;
			};
			const how = pushReach(state, winner, lost[loser], lane, fall);
			const next = target(lost[loser], lane, fall, how);
			if (!next) continue;
			const chance = pushChance(state, winner, next, fall, lost[loser]);
			const failed = pushSteps(next, chance, how).findIndex(
				([step, odds]) => !take(step, odds),
			);
			if (failed !== 0) took++;
		}
		return events;
	},
};

export const STRUCTURE_CONTESTS: readonly Contest[] = [push];
