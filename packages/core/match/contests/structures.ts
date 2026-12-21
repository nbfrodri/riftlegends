import type { Side } from "@rift-legends/contracts";
import towers from "../../content/real/pro-towers.json";
import { SCALE } from "../../math";
import { idiv, min } from "../../math/int";
import { int } from "../../rng/helpers";
import { CONTEST_IDS } from "../../rng/scopes";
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
import { effectiveHealth } from "../turrets";
import { type Contest, type ContestEvent, paid, roll } from "./contest";
import { edge, outcome } from "./edge";
import { pushReach, type Reach, SHORT } from "./reach";

/**
 * First minute teams push for structures: the 16th, from 15:00, when the
 * outer towers have lost their plating and the first one falls (plan 38).
 */
const PUSH_FROM = 16;
/**
 * Chance, per 10,000, that a won push takes an inner tower; the rest go up or
 * down with their health (E5). A balance constant.
 */
const TAKE = 1800;
/** The tier of the base turret, the one before the inhibitor. */
const BASE_TIER = 3;
/** The structure a push chance is scaled from: the inner tower, in tier 2. */
const REFERENCE_TIER = 2;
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
const BUFF_TAKE = { herald: 2500, baron: 4000, elder: 5000 } as const;
/**
 * Chance, per 10,000, that a push that takes a base turret goes on to its
 * inhibitor (#1848): the pros follow 71 % of their base turrets with an
 * inhibitor within 15 s (`pro-towers.json`, `baseTurretChain`).
 */
const CHAIN = idiv(
	towers.baseTurretChain.followed * SCALE,
	towers.baseTurretChain.turrets,
);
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
 * the side goes for it (#1478); the base turret and the
 * inhibitor only when `pressing` (E8): the pros take nearly every base turret
 * on the way to its inhibitor (#1474); the nexus towers and the nexus only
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
		return reach.pressing ? { kind: "tower", tier: BASE_TIER } : null;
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

/** Chance, per 10,000, that a push won by `winner` takes a structure. */
export function takeChance(state: MatchState, winner: Side) {
	const { buffs, grubs } = state[winner];
	let chance = TAKE + grubs * GRUB_TAKE;
	if (grubs >= GRUBS) chance += VOIDMITES_TAKE;
	for (const buff of ["herald", "baron", "elder"] as const) {
		if (buffs[buff] > state.minute) chance += BUFF_TAKE[buff];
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
	const chance = takeChance(state, winner);
	if (next.kind === "inhibitor") return (chance * INHIBITOR_PERCENT) / 100;
	if (next.kind === "tower") {
		const rebuilt =
			next.tier === 4 && rebuiltNexusTower(nexusTowersAt(loser, at), at);
		const reference = effectiveHealth(REFERENCE_TIER, at);
		// An inner tower falls as the outer one: how often a side goes for it
		// is the pros' (`innerTowerChance`, #1478).
		const tier = next.tier === 2 ? 1 : next.tier;
		return min(
			SCALE,
			idiv(chance * reference, effectiveHealth(tier, at, rebuilt)),
		);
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
		// Lanes whose push took a structure: each takes the next second (#1682).
		let took = 0;
		for (const lane of LANES) {
			const result = edge(
				state,
				"siege",
				{},
				undefined,
				gameSecond(state.minute, first),
			);
			const winner: Side = roll(rng, result.blue) ? "blue" : "red";
			const loser = other(winner);
			// The second this lane's structures would fall at.
			const second = seconds[took] ?? 59;
			const fall = gameSecond(state.minute, second);
			const take = () => {
				const next = target(
					lost[loser],
					lane,
					fall,
					pushReach(state, winner, lost[loser], lane, fall),
				);
				if (!next) return null;
				if (!roll(rng, pushChance(state, winner, next, fall, lost[loser])))
					return null;
				const taken = structureEvent(
					next,
					lane,
					winner,
					lost[loser],
					state.minute,
					economy,
					{ side: winner, second, kills: [], ...outcome(result, winner) },
				);
				lost[loser] = taken.loss;
				// One push uses the ultimates once, on the first structure it takes.
				const { spent: _, ...rest } = taken.event;
				events.push(events.length === 0 ? taken.event : rest);
				return next;
			};
			const taken = take();
			if (taken) took++;
			// A push that takes the base turret goes on to its inhibitor, at the
			// same second (#1474), as often as the pros (#1848).
			if (
				taken?.kind === "tower" &&
				taken.tier === BASE_TIER &&
				roll(rng, CHAIN)
			)
				take();
		}
		return events;
	},
};

export const STRUCTURE_CONTESTS: readonly Contest[] = [push];
