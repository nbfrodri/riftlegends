import { max, min } from "../../math/int";
import type { OfferedEffect, OfferedOption } from "./offer";

// What a club's decisions can move in a season (plan 55 §4). The room is taken
// when a dilemma opens, for the best and the worst way each option can end
// (R4), so later no prize is clipped and no debt forgiven.

/** The least and the most: equal once nothing is pending. */
interface Range {
	readonly low: number;
	readonly high: number;
}

/** Shares of the budget and of the wage cap; objectives changed, by count. */
type Totals = Readonly<Record<OfferedEffect["kind"], Range>>;

/** What is taken of the current season and of the next. */
export interface Reserved {
	readonly this: Totals;
	readonly next: Totals;
}

const CAPS: Readonly<Record<OfferedEffect["kind"], number>> = {
	transfers: 1500,
	wageCap: 500,
	target: 1,
};

const KINDS = Object.keys(CAPS) as OfferedEffect["kind"][];

const totals = (rangeOf: (kind: OfferedEffect["kind"]) => Range): Totals => ({
	transfers: rangeOf("transfers"),
	wageCap: rangeOf("wageCap"),
	target: rangeOf("target"),
});

const NOTHING = totals(() => ({ low: 0, high: 0 }));

/** A season no decision has touched, nor the next. */
export const NOTHING_RESERVED: Reserved = { this: NOTHING, next: NOTHING };

const plus = (a: Range, b: Range): Range => ({
	low: a.low + b.low,
	high: a.high + b.high,
});

function rangeOf(effect: OfferedEffect): Range {
	if (effect.kind === "target") return { low: 1, high: 1 };
	const { share, until } = effect;
	return until
		? { low: min(0, share), high: max(0, share) }
		: { low: share, high: share };
}

const sumOf = (
	effects: readonly OfferedEffect[],
	season: keyof Reserved,
	kind: OfferedEffect["kind"],
) =>
	effects
		.filter(
			(effect) =>
				effect.kind === kind &&
				(effect.kind === "target" ? "this" : effect.season) === season,
		)
		.map(rangeOf)
		.reduce(plus, { low: 0, high: 0 });

/** What `option` can move, from its worst end to its best. */
export function movedBy({ effects, later }: OfferedOption): Reserved {
	const inSeason = (season: keyof Reserved) =>
		totals((kind) => {
			const kept = sumOf(later?.kept ?? [], season, kind);
			const broken = sumOf(later?.broken ?? [], season, kind);
			return plus(sumOf(effects, season, kind), {
				low: min(kept.low, broken.low),
				high: max(kept.high, broken.high),
			});
		});
	return { this: inSeason("this"), next: inSeason("next") };
}

/** `reserved` with the room `option` takes. */
export function reserve(reserved: Reserved, option: OfferedOption): Reserved {
	const moved = movedBy(option);
	const both = (season: keyof Reserved) =>
		totals((kind) => plus(reserved[season][kind], moved[season][kind]));
	return { this: both("this"), next: both("next") };
}

export const withinCaps = (reserved: Reserved) =>
	[reserved.this, reserved.next].every((season) =>
		KINDS.every(
			(kind) =>
				season[kind].low >= -CAPS[kind] && season[kind].high <= CAPS[kind],
		),
	);
