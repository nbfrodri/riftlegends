import { ROLES, type Role } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";
import { idiv } from "../../math/int";

// The weight of one draw of a melee support among who dies in a fight
// (#1548, user 14-12). A fight draws its dead one after another without
// repeating, so with two or more dead a support's weight moves his deaths
// per pick less than itself: with all five dead, not at all. The weights
// that give the ratio per pick asked for are found here, once, from the pros'
// moments of two deaths or more (`trades`, `earlyTrades`) and their fight
// deaths by role (`FIGHT_DEATHS`), in whole numbers: no seed takes part.

/**
 * Weight of each role to die in a fight: its pro deaths from 14:00, when the
 * fights start (Leaguepedia, 1,721 Riot timelines of 2026, #1227).
 */
export const FIGHT_DEATHS: Readonly<Record<Role, number>> = {
	top: 7689,
	jungle: 8173,
	mid: 7120,
	bot: 6597,
	support: 7653,
};

const ONE = 10_000;
/** Scale of the chances of the search: one in a million. */
const SURE = 1_000_000;
/** The highest draw weight searched, per 10,000. */
const MOST = 100_000;

const OTHERS = ROLES.filter((role) => role !== "support").map(
	(role) => FIGHT_DEATHS[role],
);

/**
 * The pros' side-moments by how many of the side died (index 1 to 5), in
 * the moments of two deaths or more: each one counts its loser's dead and,
 * if any, its winner's.
 */
const SIDES = (() => {
	const sides = [0, 0, 0, 0, 0, 0];
	for (const table of [plays.trades, plays.earlyTrades])
		table.forEach((row, index) => {
			row.forEach((moments, other) => {
				if (index + 1 + other < 2) return;
				sides[index + 1] = (sides[index + 1] ?? 0) + moments;
				if (other > 0) sides[other] = (sides[other] ?? 0) + moments;
			});
		});
	return sides;
})();

/** Chance, per million, that the support of weight `support` is not among `k` draws from `left` and him. */
function missed(left: readonly number[], support: number, k: number): number {
	if (k === 0) return SURE;
	const total = left.reduce((sum, w) => sum + w, support);
	return left.reduce(
		(sum, w, i) =>
			sum +
			idiv(
				w *
					missed(
						left.filter((_, j) => j !== i),
						support,
						k - 1,
					),
				total,
			),
		0,
	);
}

/** The support's expected deaths, per million, over the pros' side-moments, at draw weight `weight`. */
function deaths(weight: number): number {
	const support = idiv(FIGHT_DEATHS.support * weight, ONE);
	return SIDES.reduce(
		(sum, moments, k) => sum + moments * (SURE - missed(OTHERS, support, k)),
		0,
	);
}

/** The least whole `x` in `[from, to]` with `rises(x)`, for `rises` false then true. */
function least(from: number, to: number, rises: (x: number) => boolean) {
	let low = from;
	let high = to;
	while (low < high) {
		const middle = idiv(low + high, 2);
		if (rises(middle)) high = middle;
		else low = middle + 1;
	}
	return low;
}

/**
 * The draw weights, per 10,000, of a ranged and a melee support: the melee
 * one dies `ratio` (per 10,000) times as often per pick in the pros' fights,
 * and over the pros' `picks` (ranged, melee) the support dies as often as at
 * 10,000.
 */
export function meleeDrawWeights(
	[ranged, melee]: readonly number[],
	ratio: number,
): readonly [number, number] {
	const picks = (ranged ?? 0) + (melee ?? 0);
	const total = picks * deaths(ONE);
	/** The ranged weight that keeps the total with a melee one of `heavy`. */
	const light = (heavy: number) =>
		least(
			1,
			ONE,
			(x) => (ranged ?? 0) * deaths(x) + (melee ?? 0) * deaths(heavy) >= total,
		);
	const heavy = least(
		ONE,
		MOST,
		(x) => deaths(x) * ONE >= ratio * deaths(light(x)),
	);
	return [light(heavy), heavy];
}
