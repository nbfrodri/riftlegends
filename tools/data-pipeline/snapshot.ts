import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
	type RealSnapshot,
	realSnapshotSchema,
} from "@rift-legends/contracts/real-snapshot";
import { mergeSamePlayers } from "./canonical-players.ts";
import { type CargoRow, Client, type ClientOptions } from "./client.ts";
import { normalizeGames } from "./games.ts";
import { leagueTeamIds } from "./league-members.ts";
import { parseApiTeams, teamsUrl } from "./logos.ts";
import {
	championResolver,
	field,
	indexBy,
	orderBy,
	required,
	teamResolver,
} from "./normalization.ts";
import {
	officialStarters,
	preferOfficialStarters,
} from "./official-starters.ts";
import { acquirePlayerAliases } from "./player-aliases.ts";
import {
	acquire,
	acquireScoreboard,
	compare,
	inList,
	type SourceData,
	teamKey,
} from "./queries.ts";
import { closeRoleGaps, keepUnfilledLeagues } from "./roster-gaps.ts";
import { normalizeRosters } from "./rosters.ts";
import {
	dataDragonVersion,
	type LeagueScope,
	leagues,
	secondDivisionDir,
	snapshotFile,
} from "./scope.ts";
import { discoverSeason, discoverSecondDivisions, seasonOf } from "./season.ts";
import {
	secondDivisionPlayers,
	uniqueHandles,
} from "./second-division-players.ts";

interface SnapshotOptions extends ClientOptions {
	outputDir: string;
	scope?: readonly LeagueScope[];
}

function serialize(snapshot: RealSnapshot) {
	// Keep each game and its statistics on one line for compact diffs.
	const blocks = Object.entries(snapshot).map(([key, value]) => {
		const rows = Array.isArray(value) ? value : null;
		const body = rows?.length
			? `[\n${rows.map((row) => `\t\t${JSON.stringify(row)}`).join(",\n")}\n\t]`
			: JSON.stringify(value);
		return `\t"${key}": ${body}`;
	});
	return `{\n${blocks.join(",\n")}\n}\n`;
}

function withoutRetrievalDates(snapshot: RealSnapshot) {
	const { retrievedAt: _, queries, ...provenance } = snapshot.provenance;
	return JSON.stringify({
		...snapshot,
		provenance: { ...provenance, queries: queries.map(({ url }) => url) },
	});
}

async function preserveUnchanged(file: string, snapshot: RealSnapshot) {
	const existing = await readFile(file, "utf8").catch(
		(error: NodeJS.ErrnoException) => {
			if (error.code !== "ENOENT") throw error;
		},
	);
	if (existing === undefined) return serialize(snapshot);
	try {
		const previous = realSnapshotSchema.safeParse(JSON.parse(existing));
		if (
			previous.success &&
			withoutRetrievalDates(previous.data) === withoutRetrievalDates(snapshot)
		)
			return existing;
	} catch (error) {
		if (!(error instanceof SyntaxError)) throw error;
	}
	return serialize(snapshot);
}

/** The published snapshot of a league, if there is a valid one. */
async function published(outputDir: string, league: string) {
	const body = await readFile(
		join(outputDir, snapshotFile(league)),
		"utf8",
	).catch((error: NodeJS.ErrnoException) => {
		if (error.code !== "ENOENT") throw error;
	});
	if (body === undefined) return undefined;
	try {
		return realSnapshotSchema.safeParse(JSON.parse(body)).data;
	} catch (error) {
		if (error instanceof SyntaxError) return undefined;
		throw error;
	}
}

async function publish(outputDir: string, files: ReadonlyMap<string, string>) {
	const staging = join(dirname(outputDir), `.real-${randomUUID()}`);
	await mkdir(staging, { recursive: true });
	try {
		for (const [file, body] of files)
			await writeFile(join(staging, file), body);
		await mkdir(outputDir, { recursive: true });
		for (const file of files.keys())
			await rename(join(staging, file), join(outputDir, file));
	} finally {
		await rm(staging, { recursive: true, force: true });
	}
}

interface Build {
	options: SnapshotOptions;
	client: Client;
	closedSeasons: Client;
	scope: readonly LeagueScope[];
	/** Written to each file when the scope was discovered. */
	season: number | undefined;
	/** Folder of the league files. */
	target: string;
	/** Players of another tier: they keep their team there (D4). */
	reserved?: ReadonlySet<string>;
	topHandles?: ReadonlySet<string>;
}

/** Writes the top leagues' snapshots, one file per league. */
export async function snapshot(
	options: SnapshotOptions,
	client = new Client(options),
	closedSeasons = client.withCache(join(options.cacheDir, "history")),
) {
	const discovered = options.scope
		? undefined
		: await discoverSeason(
				client,
				new Date(options.now?.() ?? Date.now()),
				undefined,
				closedSeasons,
			);
	const scope = options.scope ?? discovered?.scope ?? [];
	const missing = scope.filter(({ pages }) => pages.length === 0);
	if (!scope.length || missing.length)
		throw new Error(
			`No played tournaments for the snapshot scope: ${missing.map(({ id }) => id).join(", ")}`,
		);
	return build({
		options,
		client,
		closedSeasons,
		scope,
		season: discovered?.season,
		target: options.outputDir,
	});
}

/**
 * Writes the second divisions' snapshots (plan 53) to `second-divisions/`,
 * for the season of the published top leagues. A player of a top-league
 * season stays there (D4); a second division without a season is skipped.
 */
export async function secondDivisionSnapshot(
	options: SnapshotOptions,
	parent = new Client(options),
	closedSeasons = parent.withCache(join(options.cacheDir, "history")),
) {
	// Its own query log: the provenance lists only the second divisions' queries.
	const client = parent.withCache(options.cacheDir);
	const top = (
		await Promise.all(leagues.map(({ id }) => published(options.outputDir, id)))
	).filter((row) => row !== undefined);
	const season = seasonOf(top);
	if (!season)
		throw new Error("No published top league: run the top snapshot first");
	// A guest team (KCB in the LEC) does not keep its players out of its league.
	const members = top.flatMap((snapshot) => {
		const ids = leagueTeamIds(snapshot);
		return snapshot.seasonPlayers.filter(({ team }) => ids.has(team));
	});
	const discovered = options.scope
		? undefined
		: await discoverSecondDivisions(client, season, closedSeasons);
	const scope = options.scope ?? discovered?.scope ?? [];
	const skipped = discovered?.skipped ?? [];
	if (!scope.length)
		return { totals: [], stale: [], vacancies: [], bytes: 0, skipped };
	const result = await build({
		options,
		client,
		closedSeasons,
		scope,
		season: discovered ? season : undefined,
		target: join(options.outputDir, secondDivisionDir),
		topHandles: new Set(members.map(({ name }) => name.toLowerCase())),
		reserved: new Set(members.map(({ id }) => id)),
	});
	return { ...result, skipped };
}

/** A team without a Leaguepedia page keeps its scoreboard name, without logo. */
function teamEntry(
	id: string,
	row: CargoRow | undefined,
	logos: SourceData["logos"],
) {
	if (!row) return { id, name: id };
	const file = field(row, "Image");
	const logo = file && logos.get(file);
	return {
		id,
		name: required(row, "Name"),
		short: field(row, "Short"),
		logo: logo ? { file, ...logo } : undefined,
	};
}

async function build({
	options,
	client,
	closedSeasons,
	scope,
	season,
	target,
	reserved,
	topHandles,
}: Build) {
	const source = await acquire(client, scope);
	const { pages, resolve } = teamResolver(source);
	const champions = championResolver(source);
	const {
		games,
		people,
		oddities: gameOddities,
	} = normalizeGames(source, resolve, champions.find);
	champions.check();
	const tournaments = indexBy(
		source.tournaments.map((row) => ({
			id: required(row, "OverviewPage"),
			name: required(row, "Name"),
			startsOn: field(row, "DateStart"),
			endsOn: field(row, "Date"),
		})),
		(row) => row.id,
		"tournament",
	);
	const {
		rosters,
		seasonPlayers,
		oddities: rosterOddities,
	} = normalizeRosters(source, games, people, tournaments, resolve);
	const pastGames = new Map<string, RealSnapshot["games"]>();
	for (const { id, previousPages } of scope) {
		if (!previousPages?.length) continue;
		const scoreboard = await acquireScoreboard(
			closedSeasons,
			inList("OverviewPage", previousPages),
			false,
		);
		const { games } = normalizeGames(
			{ ...scoreboard, drafts: [] },
			teamKey,
			() => undefined,
		);
		pastGames.set(id, games);
	}
	const aliases = await acquirePlayerAliases(
		client,
		scope.flatMap(({ pages }) => pages),
	);
	const sources = () => {
		const recorded = new Map([...client.queries, ...closedSeasons.queries]);
		return {
			retrievedAt: [...recorded.values()].sort().at(-1),
			queries: [...recorded]
				.sort(([a], [b]) => compare(a, b))
				.map(([url, retrievedAt]) => ({ url, retrievedAt })),
		};
	};
	const provenance = {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		...sources(),
		licence: "CC BY-SA 3.0",
		attribution:
			"Datos normalizados de los colaboradores de Leaguepedia (https://lol.fandom.com/wiki/Leaguepedia), CC BY-SA 3.0 Unported.",
		dataDragonVersion,
	};
	let missingLogos = 0;
	const built: RealSnapshot[] = [];
	for (const league of scope) {
		const selected = new Set(league.pages);
		const previousGames = pastGames.get(league.id);
		const leagueGames = games.filter((game) => selected.has(game.tournament));
		const leagueRosters = rosters.filter((row) => selected.has(row.tournament));
		const teams = [...new Set(leagueRosters.map(({ team }) => team))]
			.sort(compare)
			.map((id) => {
				const { logo, ...team } = teamEntry(id, pages.get(id), source.logos);
				if (!logo) missingLogos++;
				return { ...team, league: league.id, logo };
			});
		const validated = realSnapshotSchema.parse({
			provenance,
			...(season ? { season } : {}),
			league: { id: league.id, name: league.name },
			tournaments: [...selected].sort(compare).map((id) => {
				const row = tournaments.get(id);
				if (!row || !leagueGames.some((game) => game.tournament === id))
					throw new Error(`Missing tournament or games: ${id}`);
				return row;
			}),
			teams,
			rosters: leagueRosters,
			seasonPlayers: orderBy(
				league.pages.flatMap((page) => seasonPlayers.get(page) ?? []),
				(row) => row.id,
			),
			games: leagueGames,
			...(previousGames?.length ? { previousGames } : {}),
		});
		built.push(validated);
	}
	const files = new Map<string, string>();
	const totals = [];
	// The role-gap lookup is a query too, so provenance is refreshed after it.
	// The official lolesports roster breaks ties between starters and covers gaps.
	// It has its own client so the provenance only lists Leaguepedia queries.
	const apiTeams = await new Client(options).get(teamsUrl, parseApiTeams);
	// A league whose gap nobody real can fill keeps its published file.
	const previous = reserved
		? []
		: (
				await Promise.all(
					built.map(({ league }) => published(target, league.id)),
				)
			).filter((row) => row !== undefined);
	const merged = mergeSamePlayers(built, aliases);
	const filled = await closeRoleGaps(
		client,
		preferOfficialStarters(
			reserved ? secondDivisionPlayers(merged, reserved) : merged,
			apiTeams,
		),
		undefined,
		officialStarters(apiTeams),
		previous,
		reserved,
	);
	// Only the playable tier needs five starters. Keep the recorded rosters after D4.
	const { publish: closed, stale } = topHandles
		? { publish: uniqueHandles(filled.snapshots, topHandles), stale: [] }
		: keepUnfilledLeagues(filled, previous);
	for (const validated of closed.map((row) => ({
		...row,
		provenance: { ...row.provenance, ...sources() },
	}))) {
		const file = snapshotFile(validated.league.id);
		files.set(
			file,
			await preserveUnchanged(
				join(target, file),
				realSnapshotSchema.parse(validated),
			),
		);
		totals.push({
			league: validated.league.id,
			teams: validated.teams.length,
			players: validated.seasonPlayers.length,
			coaches: new Set(
				validated.rosters.flatMap((row) =>
					row.coaches.map((coach) => coach.id),
				),
			).size,
			games: validated.games.length,
		});
	}
	await publish(target, files);
	return {
		totals,
		vacancies: reserved ? filled.unfilled : [],
		oddities: { ...gameOddities, ...rosterOddities, missingLogos },
		stale,
		bytes: Buffer.byteLength([...files.values()].join("")),
	};
}
