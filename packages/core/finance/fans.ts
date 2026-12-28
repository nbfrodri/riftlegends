import type { ClubFans, Money } from "@rift-legends/contracts";
import { type Fixed, SCALE } from "../math/fixed";
import { ceilDiv, clamp, idiv, max, min, roundHalfEven } from "../math/int";

// The fans of the clubs of a league (plan 30, fans and prestige; #2013). What
// a club has is its share of a fixed total, told in the dollars its fans bring
// in: the first club's opening tariff is 100 %. Once a year each share moves a
// little and the total never does. Pure and without dice.

/** The most a club moves in a year, as a share of the first club's fans over SCALE. */
export const YEARLY_FANS_CAP = 800;

/** Rates over `SCALE`: the medium pace, chosen by the user (D2). */
const PACE = {
	/** Of the way to what the club's final place opens with. */
	result: 1500,
	/** Of the first club's fans, per point of honours. */
	title: 30,
	/** Of the first club's fans, per point the squad is known. */
	squad: 5,
	least: 4000,
	most: 15_000,
};

/** What a club did in the year that closed. */
export interface FansClub {
	readonly team: string;
	/** Before the change, in dollars. */
	readonly fans: Money;
	/** Final place in its league, from 1: whoever won the last final. */
	readonly placement: number;
	/** `honourPoints` of the year's titles and lost finals. */
	readonly honours: Fixed;
	/** How well known its players are, on average. */
	readonly squad: Fixed;
}

interface MovedFans extends Pick<FansClub, "team" | "fans"> {
	readonly parts: ClubFans["parts"];
}

const UNMOVED = { result: 0, titles: 0, rivals: 0, squad: 0, balance: 0 };

const total = (values: readonly number[]) =>
	values.reduce((sum, value) => sum + value, 0);
const mean = (values: readonly number[]) =>
	roundHalfEven(total(values), max(1, values.length));

interface Target {
	readonly wanted: number;
	readonly low: number;
	readonly high: number;
}

const at = ({ wanted, low, high }: Target, raise: number) =>
	clamp(wanted + raise, low, high);

/**
 * What each club gets so that they add up to `sum`: what it wants, raised or
 * lowered by the same amount for everyone who still has room. The dollars that
 * do not divide go one each in the order of the clubs. `sum` has to lie
 * between the lows and the highs.
 */
function balanced<T extends Target>(targets: readonly T[], sum: number) {
	const reached = (raise: number) =>
		total(targets.map((target) => at(target, raise)));
	// The largest raise that does not go over the sum, by halves.
	let raise = targets.reduce((r, { wanted, low }) => min(r, low - wanted), 0);
	let over = targets.reduce((r, { wanted, high }) => max(r, high - wanted), 0);
	over++;
	while (over - raise > 1) {
		const middle = raise + idiv(over - raise, 2);
		if (reached(middle) <= sum) raise = middle;
		else over = middle;
	}
	let left = sum - reached(raise);
	return targets.map((target) => {
		const own = at(target, raise);
		if (!left || at(target, raise + 1) === own) return { ...target, fans: own };
		left--;
		return { ...target, fans: own + 1 };
	});
}

/**
 * The fans of the clubs of a league after a year, in their order, with the
 * reasons, which add up to the change. `tariffs` is what the fans of each
 * place open with, from the first.
 */
export function yearlyFans(
	tariffs: readonly Money[],
	clubs: readonly FansClub[],
): MovedFans[] {
	const [first = 0] = tariffs;
	const last = tariffs.at(-1) ?? 0;
	// Where every place is worth the same there is nothing to share out (A8).
	if (first === last)
		return clubs.map(({ team, fans }) => ({ team, fans, parts: UNMOVED }));
	const cap = idiv(first * YEARLY_FANS_CAP, SCALE);
	const least = ceilDiv(first * PACE.least, SCALE);
	const most = idiv(first * PACE.most, SCALE);
	const per = (rate: number, points: number) =>
		roundHalfEven(first * rate * points, SCALE * SCALE);
	const titles = ({ honours }: FansClub) => per(PACE.title, honours);
	const known = ({ squad }: FansClub) => per(PACE.squad, squad);
	const usual = mean(clubs.map(known));
	const allTitles = total(clubs.map(titles));
	const targets = clubs.map((club) => {
		const { team, fans: before, placement } = club;
		const champion = placement === 1;
		const placed = (tariffs[placement - 1] ?? last) - before;
		const reasons = {
			result: roundHalfEven(placed * PACE.result, SCALE),
			titles: titles(club),
			// What the others won, shared out among all but the one that won it.
			rivals:
				0 - roundHalfEven(allTitles - titles(club), max(1, clubs.length - 1)),
			squad: known(club) - usual,
		};
		return {
			team,
			before,
			champion,
			reasons,
			wanted: before + total(Object.values(reasons)),
			// The bounds never push a club that is already past them, and winning
			// the league never costs fans (#2059).
			low: champion ? before : min(before, max(before - cap, least)),
			high: max(before, min(before + cap, most)),
		};
	});
	return balanced(targets, total(clubs.map(({ fans }) => fans))).map(
		({ team, before, champion, fans, wanted, reasons }) => {
			const balance = fans - wanted;
			// What a champion is spared comes off what its place would take.
			const spared =
				champion && fans === before
					? clamp(0 - reasons.result, 0, max(0, balance))
					: 0;
			return {
				team,
				fans,
				parts: {
					...reasons,
					result: reasons.result + spared,
					balance: balance - spared,
				},
			};
		},
	);
}
