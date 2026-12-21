import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { realSnapshotSchema } from "@rift-legends/contracts/real-snapshot";
import { mergeSamePlayers } from "./canonical-players.ts";
import type { Season } from "./career.ts";
import { type CargoRow, Client, type ClientOptions } from "./client.ts";
import {
	awardNames,
	buildHonours,
	type Honours,
	hasHonour,
	starterYearsOf,
	validateHonours,
} from "./honours.ts";
import {
	field,
	hashLink,
	idResolver,
	roleOf,
	teamResolver,
} from "./normalization.ts";
import { compare, inList, readTeams } from "./queries.ts";
import {
	domesticLeagues,
	historySpan,
	internationalLeagues,
	leagues,
	notFinal,
} from "./scope.ts";
import { seasonOf } from "./season.ts";

/** Regional qualifiers are filed under the Worlds league; they are not international events. */
const notInternational = /Regional Finals|Qualif/i;

export function historyYears(season: number, span = historySpan): number[] {
	return Array.from({ length: span }, (_, index) => season - span + index);
}

const tables = "ScoreboardPlayers=SP,Tournaments=T";
const joinGames = { join_on: "SP.OverviewPage=T.OverviewPage" };
const official = (year: number) =>
	`T.Year='${year}' AND T.IsOfficial='1' AND T.TournamentLevel='Primary'`;
export const historicalLeagueFilter = (year: number) =>
	`${official(year)} AND ${inList("T.League", domesticLeagues)}`;

/** Four aggregated queries per season: about 2 000 rows instead of a million. */
export async function acquireYear(client: Client, year: number) {
	const byPosition = "SP.Link,SP.IngameRole,SP.Role";
	const games = await client.cargo(
		tables,
		"SP.Link=Link,SP.IngameRole=IngameRole,SP.Role=Role,COUNT(*)=Games",
		historicalLeagueFilter(year),
		byPosition,
		{ ...joinGames, group_by: byPosition, cacheRow: hashLink },
	);
	const events = await client.cargo(
		tables,
		"SP.Link=Link,T.OverviewPage=Page",
		`${official(year)} AND ${inList("T.League", internationalLeagues)}`,
		"SP.Link,T.OverviewPage",
		{ ...joinGames, group_by: "SP.Link,T.OverviewPage", cacheRow: hashLink },
	);
	const ofAnyLeague = inList("T.League", [
		...domesticLeagues,
		...internationalLeagues,
	]);
	const byResult =
		"TP.Link,T.OverviewPage,T.League,TR.Place_Number,TP.Team,TP.Role";
	const results = await client.cargo(
		"TournamentPlayers=TP,TournamentResults=TR,Tournaments=T",
		"TP.Link=Link,T.OverviewPage=Page,T.League=League,TR.Place_Number=Place,TP.Team=Team,TP.Role=Role",
		`${official(year)} AND TR.Place_Number IN ('1','2') AND ${ofAnyLeague} AND (T.IsPlayoffs='1' OR ${inList("T.League", internationalLeagues)})`,
		byResult,
		{
			join_on: "TP.PageAndTeam=TR.PageAndTeam,TP.OverviewPage=T.OverviewPage",
			group_by: byResult,
			cacheRow: hashLink,
		},
	);
	// This table leaves its own Link empty: Player holds the page.
	const byAward = "IA.Player,T.OverviewPage,T.League,T.IsPlayoffs,IA.Display";
	const awards = await client.cargo(
		"IndividualAchievements=IA,Tournaments=T",
		"IA.Player=Link,T.OverviewPage=Page,T.League=League,T.IsPlayoffs=Playoffs,IA.Display=Display",
		`${official(year)} AND ${ofAnyLeague} AND ${inList("IA.Display", awardNames)}`,
		byAward,
		{
			join_on: "IA.OverviewPage=T.OverviewPage",
			group_by: byAward,
			cacheRow: hashLink,
		},
	);
	return { year, games, events, results, awards };
}
export type YearData = Awaited<ReturnType<typeof acquireYear>>;

export interface PlayerHistory {
	id: string;
	seasons: Season[];
	/** Missing in files older than #1686. */
	honours?: Honours;
}

function addGames(season: Season, row: CargoRow) {
	const games = Number(row.Games ?? 0) || 0;
	season.games += games;
	const role = roleOf(field(row, "IngameRole")) ?? roleOf(field(row, "Role"));
	if (!role) return;
	season.gamesByRole ??= {};
	season.gamesByRole[role] = (season.gamesByRole[role] ?? 0) + games;
}

/**
 * Per player of the snapshot: one record per past season with games in a
 * main league, international events played and titles won. Ids that are not
 * in `ids` are dropped, so no other name is stored.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function buildHistory(
	years: readonly YearData[],
	ids: Iterable<string>,
): PlayerHistory[] {
	const resolve = idResolver(ids);
	const seasons = new Map<string, Map<number, Season>>();
	const entry = (link: string | null, year: number) => {
		const id = link ? resolve(link) : undefined;
		if (!id) return undefined;
		const byYear = seasons.get(id) ?? new Map<number, Season>();
		seasons.set(id, byYear);
		const season = byYear.get(year) ?? {
			year,
			games: 0,
			internationalEvents: 0,
			titles: 0,
			internationalTitles: 0,
		};
		byYear.set(year, season);
		return { id, season };
	};
	for (const { year, games, events, results } of years) {
		for (const row of games) {
			const found = entry(row.Link ?? null, year);
			if (found) addGames(found.season, row);
		}
		const played = new Set<string>();
		for (const row of events) {
			const page = row.Page ?? "";
			if (notInternational.test(page)) continue;
			// Play-In and Main Event pages are one event.
			const event = page.split("/")[0] ?? page;
			const found = entry(row.Link ?? null, year);
			if (!found || played.has(`${found.id}\u0000${event}`)) continue;
			played.add(`${found.id}\u0000${event}`);
			found.season.internationalEvents++;
		}
		const won = new Set<string>();
		for (const row of results) {
			const page = row.Page ?? "";
			if (row.Place !== "1" || notFinal.test(page)) continue;
			const found = entry(row.Link ?? null, year);
			if (!found || won.has(`${found.id}\u0000${page}`)) continue;
			won.add(`${found.id}\u0000${page}`);
			if (internationalLeagues.some((league) => league === row.League))
				found.season.internationalTitles++;
			else found.season.titles++;
		}
	}
	return [...seasons]
		.map(([id, byYear]) => ({
			id,
			seasons: [...byYear.values()]
				.filter(
					(s) =>
						s.games + s.internationalEvents + s.titles + s.internationalTitles >
						0,
				)
				.sort((a, b) => a.year - b.year),
		}))
		.filter(({ seasons: list }) => list.length > 0)
		.sort((a, b) => compare(a.id, b.id));
}

/** Adds the honours; a player with honours and no season of games is kept. */
export function withHonours(
	players: readonly PlayerHistory[],
	honours: ReadonlyMap<string, Honours>,
): PlayerHistory[] {
	const seasons = new Map(players.map((player) => [player.id, player.seasons]));
	return [...honours]
		.filter(([id, won]) => seasons.has(id) || hasHonour(won))
		.map(([id, won]) => {
			const played = seasons.get(id) ?? [];
			return {
				id,
				seasons: played,
				honours: { ...won, starterYears: starterYearsOf(played) },
			};
		})
		.sort((a, b) => compare(a.id, b.id));
}

export interface HistoryFile {
	provenance: {
		source: string;
		domain: string;
		retrievedAt: string;
		licence: string;
		attribution: string;
		window: { from: number; to: number };
		queries: { url: string; retrievedAt: string }[];
	};
	players: PlayerHistory[];
}

export function serializeHistory(file: HistoryFile) {
	const rows = file.players.map((row) => `\t\t${JSON.stringify(row)}`);
	return `{\n\t"provenance": ${JSON.stringify(file.provenance)},\n\t"players": ${rows.length ? `[\n${rows.join(",\n")}\n\t]` : "[]"}\n}\n`;
}

function numberField(row: Record<string, unknown>, key: string) {
	const value = row[key];
	if (!Number.isSafeInteger(value) || (value as number) < 0)
		throw new Error(`Invalid history field: ${key}`);
	return value as number;
}

function validatePositions({ games, gamesByRole }: Season) {
	if (gamesByRole === undefined) return;
	if (
		!gamesByRole ||
		typeof gamesByRole !== "object" ||
		Array.isArray(gamesByRole)
	)
		throw new Error("Invalid history field: gamesByRole");
	let total = 0;
	for (const role of Object.keys(gamesByRole)) {
		if (roleOf(role) !== role) throw new Error(`Invalid history role: ${role}`);
		total += numberField(gamesByRole, role);
	}
	if (total > games) throw new Error("Position counts exceed season games");
}

/** Reads history.json; throws on a malformed file. */
export function parseHistory(text: string): HistoryFile {
	const body = JSON.parse(text) as HistoryFile;
	if (!body || typeof body !== "object" || !Array.isArray(body.players))
		throw new Error("Invalid history file");
	for (const player of body.players) {
		if (typeof player.id !== "string" || !Array.isArray(player.seasons))
			throw new Error("Invalid history player");
		for (const season of player.seasons) {
			for (const key of [
				"year",
				"games",
				"internationalEvents",
				"titles",
				"internationalTitles",
			])
				numberField(season as unknown as Record<string, unknown>, key);
			validatePositions(season);
		}
		if (player.honours !== undefined)
			validateHonours(player.honours, player.seasons);
	}
	return body;
}

const withoutDates = (file: HistoryFile) =>
	JSON.stringify({
		...file,
		provenance: {
			...file.provenance,
			retrievedAt: undefined,
			queries: file.provenance.queries.map(({ url }) => url),
		},
	});

/** Keeps the published bytes (and dates) when only retrieval dates changed. */
export async function preserveHistory(path: string, file: HistoryFile) {
	try {
		const existing = await readFile(path, "utf8");
		if (withoutDates(parseHistory(existing)) === withoutDates(file))
			return existing;
	} catch {
		// Missing or unreadable: write the new one.
	}
	return serializeHistory(file);
}

interface HistoryOptions extends ClientOptions {
	/** Folder with the league snapshots; history.json is written next to them. */
	outputDir: string;
	/** Clubs change their name: their pages are not kept with the closed seasons. */
	teamsCacheDir: string;
	span?: number;
}

/** Resolves the names a club had in those years to its Leaguepedia page. */
async function clubResolver(client: Client, years: readonly YearData[]) {
	const names = years.flatMap(({ results }) =>
		results.flatMap((row) => field(row, "Team") ?? []),
	);
	return teamResolver(
		await readTeams(client, [...new Set(names)].sort(compare)),
	).resolve;
}

/**
 * Career history of the players in the snapshot: the `span` seasons before
 * `season`. Those seasons are over, so their cached responses never expire.
 */
export async function history(
	options: HistoryOptions,
	client = new Client(options),
) {
	const snapshots = mergeSamePlayers(
		await Promise.all(
			leagues.map(async ({ id }) =>
				realSnapshotSchema.parse(
					JSON.parse(
						await readFile(
							join(options.outputDir, `${id.toLowerCase()}.json`),
							"utf8",
						),
					),
				),
			),
		),
	);
	const season = seasonOf(snapshots);
	if (!season) throw new Error("Cannot determine the season of the snapshot");
	const years = historyYears(season, options.span);
	const ids = snapshots.flatMap((snapshot) =>
		snapshot.seasonPlayers.map(({ id }) => id),
	);
	const data: YearData[] = [];
	for (const year of years) data.push(await acquireYear(client, year));
	const teams = client.withCache(options.teamsCacheDir);
	const honours = buildHonours(data, ids, await clubResolver(teams, data));
	const players = withHonours(buildHistory(data, ids), honours);
	const queries = new Map([...client.queries, ...teams.queries]);
	const file: HistoryFile = {
		provenance: {
			source: "Leaguepedia",
			domain: "lol.fandom.com",
			retrievedAt: [...queries.values()].sort(compare).at(-1) ?? "",
			licence: "CC BY-SA 3.0",
			attribution:
				"Datos normalizados de los colaboradores de Leaguepedia (https://lol.fandom.com/wiki/Leaguepedia), CC BY-SA 3.0 Unported.",
			window: { from: years[0] ?? season, to: years.at(-1) ?? season },
			queries: [...queries]
				.sort(([a], [b]) => compare(a, b))
				.map(([url, retrievedAt]) => ({ url, retrievedAt })),
		},
		players,
	};
	const path = join(options.outputDir, "history.json");
	const body = await preserveHistory(path, file);
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, body);
	return { players: players.length, requests: queries.size, years };
}
