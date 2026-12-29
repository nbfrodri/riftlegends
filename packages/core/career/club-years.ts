import { FICTIONAL_YEAR } from "../competition/exhibition";
import { clubYearsOf } from "../content/club-years";
import { max, min } from "../math/int";
import type { Career } from "./career";
import { leagueDays } from "./league-days";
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

/** Only the last move counts, even after signing and leaving in one window. */
export function freeSpell(
	{ clubMoves }: Pick<Career, "clubMoves">,
	id: string,
	year: number,
) {
	const last = clubMoves.get(id)?.at(-1);
	if (last?.to !== null) return null;
	return { freeSince: last.year, yearsFree: max(0, year - last.year) };
}

/** A midseason release still counts as competing that year (plan 16, L3). */
export function idleSeason(
	career: Pick<Career, "clubMoves" | "season">,
	{ id, team }: { readonly id: string; readonly team: string },
	year: number,
) {
	const moves = career.clubMoves.get(id);
	const last = moves?.at(-1);
	if (last?.to !== null || last.year > year) return false;
	if (last.year < year) return true;
	const { season } = career.season;
	if (!season) return false;
	const club = moves?.at(-2)?.to ?? team;
	const league = season.graph.teams.get(club)?.competition;
	return last.day < leagueDays(season, league, year).first;
}
