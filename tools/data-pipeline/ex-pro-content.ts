import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	type RealFreeAgent,
	realFreeAgents,
} from "@rift-legends/contracts/real-free-agents";
import { levelsByPoints } from "./bridge-players.ts";
import type { CargoRow, Client } from "./client.ts";
import { lastChineseDivision } from "./ex-pro-leagues.ts";
import { acquireExPros } from "./ex-pro-queries.ts";
import { leagueSeason } from "./ex-pro-ratings.ts";
import { buildExPros, type ExProScale } from "./ex-pros.ts";
import {
	belowTop,
	type DivisionPoints,
	median,
	nearestPoints,
	startersOf,
} from "./league-points.ts";
import { leagueOffset } from "./league-strength.ts";
import { occupiedIds } from "./legend-content.ts";
import { parseLegends } from "./legends.ts";
import { championResolver, groupBy } from "./normalization.ts";
import { provenanceOf, readChampions, serializeRows } from "./queries.ts";
import {
	dataDragonUrl,
	leagues,
	secondDivisions,
	type TopLeagueId,
} from "./scope.ts";
import { type TopContent, topMedian } from "./second-division-content.ts";

/**
 * China has had no second division since 2025. Its points follow the median
 * rule of the others (plan 53, §4.2): those that leave the starters of the
 * last LDL season 8 levels below the starters of the LPL.
 */
export function chineseScale(stats: readonly CargoRow[], topLevel: number) {
	const seasons = groupBy(
		stats.filter((row) => row.League === lastChineseDivision),
		(row) => row.Year ?? "",
	);
	const last = Math.max(...[...seasons.keys()].map(Number));
	const { profileOf, starters } = leagueSeason(seasons.get(String(last)) ?? []);
	const levels = levelsByPoints(profileOf, starters());
	return {
		points: nearestPoints(
			(points) => median(levels(points)),
			topLevel - belowTop,
		),
		median: topLevel - belowTop,
	};
}

interface SecondDivisionPlayer {
	team: string;
	role: string;
	sub?: boolean;
	level: number;
}

/** The points and medians of each region, from the content of today. */
export function exProScale(
	divisions: readonly Pick<DivisionPoints, "league" | "points">[],
	second: {
		teams: readonly { id: string; league: string }[];
		players: readonly SecondDivisionPlayer[];
	},
	china: ReturnType<typeof chineseScale>,
): ExProScale {
	const points = new Map<string, number>([
		...Object.entries(leagueOffset),
		...divisions.map((row) => [row.league, row.points] as const),
	]);
	const leagueOf = new Map(second.teams.map(({ id, league }) => [id, league]));
	const starters = startersOf(second.players);
	const regionPoints = new Map<TopLeagueId, number>([["LPL", china.points]]);
	const medians = new Map<TopLeagueId, number>([["LPL", china.median]]);
	for (const { id } of leagues) {
		const own = secondDivisions.filter(
			(row) => row.top === id && divisions.some((d) => d.league === row.id),
		);
		if (!own.length) continue;
		const names = new Set(own.map((row) => row.id));
		regionPoints.set(id, median(own.map((row) => points.get(row.id) ?? 0)));
		medians.set(
			id,
			median(
				starters
					.filter((row) => names.has(leagueOf.get(row.team) ?? ""))
					.map((row) => row.level),
			),
		);
	}
	return { points, regionPoints, medians };
}

/** The clients of the queries: `own` holds those that only this file needs. */
export type ExProClients = Parameters<typeof acquireExPros>[0] & {
	dataDragon: Client;
};

export async function writeFreeAgents(
	clients: ExProClients,
	outputDir: string,
	season: number,
): Promise<RealFreeAgent[]> {
	const text = (file: string) => readFile(join(outputDir, file), "utf8");
	const read = async (file: string) => JSON.parse(await text(file));
	const [teams, topPlayers] = await Promise.all([
		read("teams.json"),
		read("players.json"),
	]);
	const top: TopContent = { teams, players: topPlayers };
	const champions: { id: string }[] = await read("champions/champions.json");
	const known = new Set(champions.map(({ id }) => id));
	const legends = parseLegends(await text("legends.json")).players;
	const source = await acquireExPros(clients, season);
	const { find } = championResolver({
		champions: await clients.dataDragon.get(dataDragonUrl, readChampions),
	});
	const players = buildExPros(source, {
		season,
		occupied: [
			...(await occupiedIds(text)).keys(),
			...legends.map(({ id }) => id),
		],
		scale: exProScale(
			await read("second-division-points.json"),
			{
				teams: await read("second-division-teams.json"),
				players: await read("second-division-players.json"),
			},
			chineseScale(source.stats, topMedian(top, "LPL")),
		),
		championOf: (name) => {
			const id = find(name);
			return id && known.has(id) ? id : undefined;
		},
	});
	const queries = new Map(
		[clients.own, clients.careers, clients.legends].flatMap((client) => [
			...client.queries,
		]),
	);
	const file = realFreeAgents.parse({
		provenance: provenanceOf(queries),
		season,
		players,
	});
	await writeFile(join(outputDir, "free-agents.json"), serializeRows(file));
	return players;
}

/**
 * The file without whoever has joined a roster or a staff since it was
 * written (R2). `data:content` runs it, with no network.
 */
export function withoutOccupied(text: string, occupied: Iterable<string>) {
	const taken = new Set([...occupied].map((id) => id.toLowerCase()));
	const file = realFreeAgents.parse(JSON.parse(text));
	return serializeRows({
		...file,
		players: file.players.filter(({ id }) => !taken.has(id.toLowerCase())),
	});
}
