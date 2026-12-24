import type { Side } from "@rift-legends/contracts";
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
	inhibitorDown,
	type Lane,
	type MatchState,
	nexusTowersDown,
	other,
} from "../state";
import { type ContestEvent, paid } from "./contest";
import { type Reach, SHORT } from "./reach";
import { BASE_TIER } from "./siege-chances";

// Which structure a side has next in a lane and what its fall leaves, for the
// pushes, the windows and the sieges of the nexus.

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
