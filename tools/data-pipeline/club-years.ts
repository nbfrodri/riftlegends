import type { RealClubYears } from "@rift-legends/contracts/real-club-years";
import type { RealPlayerCareers } from "@rift-legends/contracts/real-player-careers";
import { presentClub } from "./club-names.ts";
import { compare } from "./queries.ts";

/**
 * Since when each player had been at the club he finished the last season in
 * (plan 17, #2052): his years in a row there up to the one before `season`. A
 * year without games or without a known club ends them, and whoever has none in
 * the last one is left out. Only clubs of `teams` have a row.
 */
export function buildClubYears(
	players: RealPlayerCareers["players"],
	teams: readonly string[],
	season: number,
): RealClubYears {
	const teamOf = new Map(teams.map((id) => [presentClub(id), id]));
	return players
		.flatMap(({ id, years }) => {
			const clubsIn = new Map(
				years.map(({ year, clubs }) => [
					year,
					new Set(clubs.map((name) => teamOf.get(presentClub(name)))),
				]),
			);
			return [...(clubsIn.get(season - 1) ?? [])].flatMap((team) => {
				if (team === undefined) return [];
				let since = season - 1;
				while (clubsIn.get(since - 1)?.has(team)) since--;
				return [{ id, team, since }];
			});
		})
		.sort((a, b) => compare(a.id, b.id) || compare(a.team, b.team));
}
