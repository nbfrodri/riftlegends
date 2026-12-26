import {
	type CareerOverview,
	type MarketOverview,
	playerId,
} from "@rift-legends/contracts";
import {
	everyone,
	leagueOf,
	type MarketState,
	startersOf,
} from "./market-people";
import { residencyOf } from "./residency";

// What the screens tell of residency (plan 52, #2047).

/** The imports who start for `team`, with the seasons each one lacks. */
export function importPlayers(
	state: MarketState,
	team: string,
): MarketOverview["importPlayers"] {
	const league = leagueOf(state, team);
	return startersOf(state, team).flatMap(({ id, handle }) => {
		const residency = residencyOf(state, id, league);
		return residency.status === "import"
			? [
					{
						player: playerId.parse(id),
						handle,
						seasonsLeft: residency.seasonsLeft,
					},
				]
			: [];
	});
}

/**
 * The user's players who have become residents this season: Inicio tells it
 * until the user's first series.
 */
export function newResidents(
	state: MarketState,
): NonNullable<CareerOverview["residents"]> {
	const { career, season } = state;
	const { team } = career;
	const hasPlayed = [...season.records.values()].some(({ teams }) =>
		teams.includes(team),
	);
	if (hasPlayed) return [];
	const league = leagueOf(state, team);
	return everyone(season).flatMap(({ id, handle, team: club }) => {
		if (club !== team) return [];
		const residency = residencyOf(state, id, league);
		return residency.status === "resident" && residency.since === season.year
			? [{ player: playerId.parse(id), handle }]
			: [];
	});
}
