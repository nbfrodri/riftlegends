import {
	type MatchContent,
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import { SCALE } from "../math";
import { max, roundHalfEven } from "../math/int";
import { farmed } from "./economy";

// Why a jungler farms more than his rival (plan 42 §10, #2247), each cause with
// what it is worth in the 1,703 games of 2026 with a timeline: his Farming and
// the epic monsters he finishes, and his deaths (`farmsAt`).

const JUNGLE = ROLES.indexOf("jungle");

/**
 * Ambient gold of a minute, 20.4 every ten seconds (wiki «Gold»): everybody is
 * paid it, so farming better does not move it.
 */
const AMBIENT_GOLD = 122;

/**
 * How much of a minute of camps, per 10,000, a point of Farming over the
 * rival's puts between the two junglers. In the pros it is 0.28 ± 0.03 CS at
 * 15:00, of the 112 a jungler farms by then.
 */
const PACE = 25;

/**
 * CS of an epic monster to who finishes it, less the camps he leaves for it:
 * what one more is worth to the pros (2.8 ± 0.2, and 1.2 ± 0.1 a grub).
 */
const EPIC_CS = 3;
const GRUB_CS = 1;
const EPICS: ReadonlySet<MatchEvent["kind"]> = new Set([
	"dragon",
	"herald",
	"baron",
	"elder",
]);

type BySide<T> = Readonly<Record<Side, T>>;

/** The gold of a jungler's camps in a minute, of the `farm` of a side by role. */
const campGold = (farm: readonly number[]): number =>
	max(0, (farm[JUNGLE] as number) - AMBIENT_GOLD);

/** How much faster blue's jungler clears than his role, per 10,000; red's, as much slower. */
export const jungleEdge = (farming: BySide<number>): number =>
	roundHalfEven(PACE * (farming.blue - farming.red), 2);

/**
 * What each side farms in a minute, by role, and how fast each jungler clears
 * (per 10,000 of the role's pace), from the Farming of both. What one gains the
 * other loses: a camp he takes is not there for his rival.
 */
export function jungleFarm(
	passive: MatchContent["rules"]["economy"]["passive"],
	farming: BySide<number>,
): {
	readonly gold: BySide<readonly number[]>;
	readonly pace: BySide<number>;
} {
	const farm = farmed(passive);
	const edge = jungleEdge(farming);
	const gold = roundHalfEven(campGold(farm) * edge, SCALE);
	const plus = (extra: number) =>
		farm.map((own, i) => (i === JUNGLE ? own + extra : own));
	return {
		gold: { blue: plus(gold), red: plus(-gold) },
		pace: { blue: SCALE + edge, red: SCALE - edge },
	};
}

/** The CS of the epic monsters of `event`, to who finished them. */
export function epicCs(
	event: MatchEvent,
): { readonly side: Side; readonly role: Role; readonly cs: number }[] {
	return (["blue", "red"] as const).flatMap((side) => {
		const role = event.finishers?.[side]?.role;
		if (!role) return [];
		const cs =
			event.kind === "grub"
				? GRUB_CS * (event.grubs?.[side] ?? 0)
				: EPICS.has(event.kind)
					? EPIC_CS
					: 0;
		return cs > 0 ? [{ side, role, cs }] : [];
	});
}
