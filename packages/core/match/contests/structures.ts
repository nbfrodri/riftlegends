import type { Side } from "@rift-legends/contracts";
import towers from "../../content/real/pro-towers.json";
import { SCALE } from "../../math";
import { idiv } from "../../math/int";
import { int } from "../../rng/helpers";
import { CONTEST_IDS } from "../../rng/scopes";
import { withMarks } from "../attribution/champion-weights";
import { planCauses } from "../initiative";
import {
	fellInhibitor,
	fellNexusTower,
	fellTower,
	inhibitorDownIn,
	nexusTowersAt,
	PLATE_GOLD,
	PLATES,
	rebuiltNexusTower,
	towersDownAt,
} from "../map-state";
import { gameSecond } from "../player-state";
import {
	GRUBS,
	inhibitorDown,
	LANES,
	type Lane,
	type MatchState,
	nexusTowersDown,
	other,
} from "../state";
import { TAKE, towerChance } from "../turrets";
import { type Contest, type ContestEvent, paid, roll } from "./contest";
import { edge, outcome } from "./edge";
import {
	baronPressure,
	pushReach,
	type Reach,
	SHORT,
	siegeMarks,
} from "./reach";
import { BASE_TIER } from "./siege-chances";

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
const [FOLLOWED = 0, ALONE = 1] = towers.baseTurretChain.alone;
/**
 * Chance, per 10,000, that a push that takes a base turret goes on to its
 * inhibitor: with no fight won in the 60 s before, an inhibitor of the pros
 * followed 59 % of their base turrets within 15 s, of any lane (#1848).
 */
const CHAIN = idiv(FOLLOWED * SCALE, ALONE);
/** Extra chance per grub stack, and for the voidmites of the third. */
const GRUB_TAKE = 100;
const VOIDMITES_TAKE = 150;

export type Loss = Pick<
	MatchState["blue"],
	| "towers"
	| "towerSeconds"
	| "nexusTowers"
	| "nexusTowerFalls"
	| "inhibitors"
	| "inhibitorFalls"
	| "plates"
>;

export type Target =
	| { readonly kind: "tower"; readonly tier: 1 | 2 | 3 | 4 }
	| { readonly kind: "inhibitor" }
	| { readonly kind: "nexus" };

/**
 * The next structure of `loser` the push in `lane` reaches at second `at` of
 * the game, if any, as far as its `reach` goes: the inner tower only when
 * the side goes for it (#1478); the base turret only when `base` (#1848) and
 * the inhibitor only when `pressing` (E8), or right after its base turret
 * (`CHAIN`); the nexus towers and the nexus only
 * when `closing` (E6), so a push of the minute never ends the game by itself
 * (plan 08, #530). It counts the structures down at `at`: one that falls
 * later in the minute still stands (#1597).
 */
export function target(
	loser: Loss,
	lane: Lane,
	at: number,
	reach: Reach = SHORT,
): Target | null {
	const down = towersDownAt(loser, lane, at);
	if (down === 0) return { kind: "tower", tier: 1 };
	if (down < BASE_TIER - 1)
		return reach.inner ? { kind: "tower", tier: 2 } : null;
	if (down < BASE_TIER) {
		return reach.base ? { kind: "tower", tier: BASE_TIER } : null;
	}
	if (!inhibitorDownIn(loser, lane, at)) {
		return reach.pressing ? { kind: "inhibitor" } : null;
	}
	if (nexusTowersDown(loser, at) < 2) {
		return reach.closing ? { kind: "tower", tier: 4 } : null;
	}
	if (reach.closing && inhibitorDown(loser, at)) return { kind: "nexus" };
	return null;
}

/**
 * What taking `next` in `lane` is: the event, with the `winner`'s gold, and
 * the structures `loser` has left after it.
 */
export function structureEvent(
	next: Target,
	lane: Lane,
	winner: Side,
	loss: Loss,
	minute: number,
	economy: MatchState["context"]["rules"]["economy"],
	base: Pick<ContestEvent, "side" | "second" | "kills" | "chance" | "causes">,
): { event: ContestEvent; loss: Loss } {
	const atBase = `base-${other(winner)}` as const;
	// Down for the rest of the minute; the state sets its respawn.
	const fell = gameSecond(minute, base.second);
	const rest = gameSecond(minute + 1, 0);
	if (next.kind === "nexus") {
		return {
			event: { ...base, kind: "nexus", zone: atBase, gold: paid(winner, 0) },
			loss,
		};
	}
	if (next.kind === "inhibitor") {
		return {
			event: {
				...base,
				kind: "inhibitor",
				zone: `lane-${lane}`,
				gold: paid(winner, economy.inhibitor),
			},
			loss: fellInhibitor(loss, lane, fell, rest),
		};
	}
	if (next.tier < 4) {
		// A lane tower falls with the plates it has left; each plate pays once,
		// so the tower pays the rest of its gold (plan 45, E3).
		const taken = loss.plates[lane];
		const left = PLATES - taken;
		const owed = economy.tower - taken * PLATE_GOLD;
		return {
			event: {
				...base,
				kind: "tower",
				tier: next.tier,
				zone: `lane-${lane}`,
				gold: paid(winner, owed > 0 ? owed : 0),
				...(left > 0 ? { plates: paid(winner, left) } : {}),
			},
			loss: {
				...fellTower(loss, lane, fell),
				plates: { ...loss.plates, [lane]: 0 },
			},
		};
	}
	// A rebuilt nexus tower pays the bounty of a nexus turret (#904).
	const gold = paid(
		winner,
		rebuiltNexusTower(nexusTowersAt(loss, fell), fell)
			? economy.rebuiltNexusTower
			: economy.tower,
	);
	return {
		event: { ...base, kind: "tower", tier: 4, zone: atBase, gold },
		loss: fellNexusTower(loss, fell, rest),
	};
}

/**
 * Chance, per 10,000, that a push won by `winner` takes a structure at second
 * `at` of the game. The baron's buff counts once its side is back from its
 * base (`baronPressure`, #1951).
 */
export function takeChance(state: MatchState, winner: Side, at: number) {
	const { buffs, grubs } = state[winner];
	let chance = TAKE + grubs * GRUB_TAKE;
	if (grubs >= GRUBS) chance += VOIDMITES_TAKE;
	for (const buff of ["herald", "baron", "elder"] as const) {
		const helps =
			buffs[buff] > state.minute &&
			(buff !== "baron" || baronPressure(state, winner, at));
		if (helps) chance += BUFF_TAKE[buff];
	}
	return chance;
}

/**
 * Chance, per 10,000, that a push won by `winner` takes `next` at second `at`
 * of the game from `loser`, as the push has left it: a tower's goes with the
 * inverse of its effective health (E5), an inner tower's as the outer one's
 * (#1478), and none goes over 10,000.
 */
export function pushChance(
	state: MatchState,
	winner: Side,
	next: Target,
	at: number,
	loser: Loss = state[other(winner)],
) {
	const chance = takeChance(state, winner, at);
	if (next.kind === "inhibitor") return (chance * INHIBITOR_PERCENT) / 100;
	if (next.kind === "tower") {
		const rebuilt =
			next.tier === 4 && rebuiltNexusTower(nexusTowersAt(loser, at), at);
		// An inner tower falls as the outer one: how often a side goes for it
		// is the pros' (`innerTowerChance`, #1478).
		const tier = next.tier === 2 ? 1 : next.tier;
		return towerChance(chance, tier, at, rebuilt);
	}
	const late =
		state.minute > NEXUS_RAMP_FROM ? state.minute - NEXUS_RAMP_FROM : 0;
	return (chance * (NEXUS_PERCENT + NEXUS_RAMP * late)) / 100;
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
			const next = target(
				lost[loser],
				lane,
				fall,
				pushReach(state, winner, lost[loser], lane, fall),
			);
			if (!next) continue;
			const chance = pushChance(state, winner, next, fall, lost[loser]);
			if (!take(next, chance)) continue;
			took++;
			// A push that takes the base turret goes on to its inhibitor, at the
			// same second (#1474), as often as the pros (#1848).
			if (next.kind === "tower" && next.tier === BASE_TIER)
				take({ kind: "inhibitor" }, CHAIN);
		}
		return events;
	},
};

export const STRUCTURE_CONTESTS: readonly Contest[] = [push];
