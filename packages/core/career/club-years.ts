import { FICTIONAL_YEAR } from "../competition/exhibition";
import { clubYearsOf } from "../content/club-years";
import { max, min } from "../math/int";
import type { MarketPlayer, MarketState } from "./market-people";

// How long a player has been at his club, which ties him to it (plan 17,
// `loyalty`; #2052). Nothing of it is saved: what the market keeps is the
// season each signing of the career arrived in.

/**
 * Real years that count at most. With it nobody can sign Faker on the first day
 * of a career, which the user accepted (plan 17, #2052).
 */
export const REAL_YEARS_CAP = 5;

interface ClubSeasons {
	/** Real ones, in a row, up to the season before the career's first. */
	readonly before: number;
	/** Those of the career. */
	readonly inCareer: number;
}

/** The seasons that count for his attachment. */
export const countedSeasons = ({ before, inCareer }: ClubSeasons) =>
	min(before, REAL_YEARS_CAP) + inCareer;

export function clubSeasons(
	{ career, season }: MarketState,
	{ id, team }: Pick<MarketPlayer, "id" | "team">,
): ClubSeasons {
	const joined = career.market.joined[id];
	if (joined !== undefined)
		return { before: 0, inCareer: max(0, season.year - joined) };
	const first = career.content.season ?? FICTIONAL_YEAR;
	const since = clubYearsOf(career.set).find(
		(row) => row.id === id && row.team === team,
	)?.since;
	return {
		before: since === undefined ? 0 : max(0, first - since),
		inCareer: max(0, season.year - first),
	};
}
