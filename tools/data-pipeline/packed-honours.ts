import type {
	HonourCompetition,
	RealHonours,
} from "@rift-legends/contracts/real-player-honours";
import { presentClub } from "./club-names.ts";
import type { HonourYear } from "./honour-queries.ts";
import { eventOfLeague } from "./honours.ts";
import { playerResolver } from "./player-careers.ts";
import type { buildPlayerHonours } from "./player-honours.ts";
import { compare } from "./queries.ts";
import { starterGames } from "./scope.ts";

// Plan 27, R1 (#1721): the honours as the content and each career keep them.

/** The player of `ids` behind each row of any year. */
export const honourPlayers = (
	years: readonly HonourYear[],
	ids: readonly string[],
) =>
	playerResolver(
		years.flatMap(({ played, awards }) => [...played, ...awards]),
		ids,
	);

/** The years each player had `starterGames` or more games in main leagues. */
export function starterYears(
	years: readonly HonourYear[],
	ids: readonly string[],
): ReadonlyMap<string, number[]> {
	const playerOf = honourPlayers(years, ids);
	const starters = new Map<string, number[]>();
	for (const { phases, played } of years) {
		const league = new Set(
			phases
				.filter(({ League }) => !eventOfLeague.has(League ?? ""))
				.map(({ Phase }) => Phase),
		);
		const games = new Map<string, number>();
		for (const row of played.filter(({ Phase }) => league.has(Phase))) {
			const id = playerOf(row);
			if (id) games.set(id, (games.get(id) ?? 0) + Number(row.Games ?? 0));
		}
		const year = Number(phases[0]?.Year);
		for (const [id, count] of games)
			if (count >= starterGames)
				starters.set(id, [...(starters.get(id) ?? []), year]);
	}
	return starters;
}

const finalist = (name: string) => ({ name, id: presentClub(name) });

/** Each competition once, in the order they were played, and who won it by its index. */
export function packHonours(
	{ players, coverage }: ReturnType<typeof buildPlayerHonours>,
	starters: ReturnType<typeof starterYears>,
): RealHonours {
	const named = new Set(
		players.flatMap(({ titles, lostFinals, awards }) =>
			[...titles, ...lostFinals, ...awards].map(
				({ competition }) => competition,
			),
		),
	);
	const competitions = coverage
		.filter(({ name }) => named.has(name))
		.map(
			({ year, event, name, champion, runnerUp }): HonourCompetition => ({
				year,
				event,
				name,
				...(champion && { champion: finalist(champion) }),
				...(runnerUp && { runnerUp: finalist(runnerUp) }),
			}),
		);
	const at = new Map(competitions.map(({ name }, index) => [name, index]));
	const indexOf = ({ competition }: { competition: string }) => {
		const index = at.get(competition);
		if (index === undefined) throw new Error(`Unknown ${competition}`);
		return index;
	};
	const honours = new Map(players.map((player) => [player.id, player]));
	const ids = [...new Set([...honours.keys(), ...starters.keys()])];
	return {
		competitions,
		players: ids.sort(compare).map((player) => {
			const won = honours.get(player);
			return {
				player,
				titles: won?.titles.map(indexOf) ?? [],
				lostFinals: won?.lostFinals.map(indexOf) ?? [],
				awards: won?.awards.map((entry) => [indexOf(entry), entry.award]) ?? [],
				starterYears: starters.get(player) ?? [],
			};
		}),
	};
}
