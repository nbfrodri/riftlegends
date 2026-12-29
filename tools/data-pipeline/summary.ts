import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
	type RealSnapshot,
	realSnapshotSchema,
} from "@rift-legends/contracts/real-snapshot";
import { bridgePlayers, bridgeSection } from "./bridge-players.ts";
import { groupBy } from "./normalization.ts";
import type { UnfilledGap } from "./roster-gaps.ts";
import {
	leagues,
	secondDivisionDir,
	secondDivisions,
	snapshotFile,
} from "./scope.ts";
import { seasonOf } from "./season.ts";
import { commonSeason } from "./second-division-content.ts";

type League = Pick<
	RealSnapshot,
	"league" | "season" | "teams" | "seasonPlayers" | "games"
>;

function markdown(value: string) {
	return value
		.replace(/\s+/g, " ")
		.replace(/&/g, "&amp;")
		.replace(/@/g, "&#64;")
		.replace(/[\\`*_{}[\]()#+.!|<>~]/g, "\\$&");
}

function collectChampions(matches: League["games"], champions: Set<string>) {
	for (const game of matches) {
		for (const side of game.teams) {
			for (const id of [...side.picks, ...side.bans]) if (id) champions.add(id);
		}
		for (const { champion } of game.lines)
			if (champion) champions.add(champion);
	}
}

function index(leagues: readonly League[]) {
	const teams = new Map<string, string>();
	const players = new Map<
		string,
		{ name: string; team: string; club: string }
	>();
	const champions = new Set<string>();
	const games = new Map<string, number>();
	for (const {
		league,
		teams: clubs,
		seasonPlayers,
		games: matches,
	} of leagues) {
		const names = new Map(clubs.map(({ id, name }) => [id, markdown(name)]));
		const label = (id: string) =>
			`${names.get(id) ?? markdown(id)} (${markdown(league.id)})`;
		for (const { id } of clubs) teams.set(id, label(id));
		for (const { id, name, team } of seasonPlayers)
			players.set(id, { name, team, club: label(team) });
		collectChampions(matches, champions);
		games.set(league.id, matches.length);
	}
	return { teams, players, champions, games };
}

function section(title: string, items: string[]) {
	return [
		`### ${title} (${items.length})`,
		"",
		...(items.length ? items.sort().map((item) => `- ${item}`) : ["Ninguno."]),
		"",
	];
}

export function summarize(before: readonly League[], after: readonly League[]) {
	const previous = index(before);
	const current = index(after);
	const previousSeason = seasonOf(before);
	const currentSeason = seasonOf(after);
	const transfers: string[] = [];
	for (const [id, player] of current.players) {
		const old = previous.players.get(id);
		if (old && old.team !== player.team)
			transfers.push(`${markdown(player.name)}: ${old.club} → ${player.club}`);
	}
	const newTeams = [...current.teams]
		.filter(([id]) => !previous.teams.has(id))
		.map(([, name]) => name);
	const newChampions = [...current.champions]
		.filter((id) => !previous.champions.has(id))
		.map(markdown);
	const leagues = [
		...new Set([...previous.games.keys(), ...current.games.keys()]),
	].sort();
	const skipped = secondDivisions
		.filter(
			({ id }) =>
				!after.some(
					(row) => row.league.id === id && seasonOf([row]) === currentSeason,
				),
		)
		.map(({ id }) => id);
	return [
		...(previousSeason && currentSeason && previousSeason !== currentSeason
			? [`### Cambio de temporada de ${previousSeason} a ${currentSeason}`, ""]
			: []),
		...section("Fichajes", transfers),
		...section("Equipos nuevos", newTeams),
		...section("Campeones nuevos en partidas", newChampions),
		"### Partidas por liga",
		"",
		"| Liga | Antes | Ahora |",
		"| --- | ---: | ---: |",
		...leagues.map(
			(id) =>
				`| ${markdown(id)} | ${previous.games.get(id) ?? 0} | ${current.games.get(id) ?? 0} |`,
		),
		...(skipped.length ? ["", skippedDivisions(skipped, currentSeason)] : []),
	].join("\n");
}

/** Second divisions with no tournament in the season: skipped, not an error (D2). */
export function skippedDivisions(ids: readonly string[], season?: number) {
	return section(
		`Segundas divisiones sin temporada${season ? ` ${season}` : ""}`,
		ids.map(markdown),
	).join("\n");
}

/** Leagues that kept their published file because a role had nobody real. */
export function staleLeagues(gaps: readonly UnfilledGap[]) {
	const byLeague = groupBy(gaps, ({ league }) => league);
	if (!byLeague.size) return "";
	return section(
		"Ligas sin actualizar",
		[...byLeague].map(
			([league, rows]) =>
				`${markdown(league)}: ${rows
					.map(({ name, role }) => `sin ${role} real en ${markdown(name)}`)
					.join("; ")}. Se mantiene el fichero publicado`,
		),
	).join("\n");
}

async function readLeague(file: string) {
	const body = await readFile(file, "utf8").catch(
		(error: NodeJS.ErrnoException) => {
			if (error.code !== "ENOENT") throw error;
		},
	);
	return body === undefined
		? undefined
		: realSnapshotSchema.parse(JSON.parse(body));
}

/** The six top leagues, which must exist, and the second divisions found. */
async function readLeagues(directory: string) {
	const top = await Promise.all(
		leagues.map(async ({ id }) => {
			const league = await readLeague(join(directory, snapshotFile(id)));
			if (!league) throw new Error(`Missing ${snapshotFile(id)}`);
			return league;
		}),
	);
	const second = await Promise.all(
		secondDivisions.map(({ id }) =>
			readLeague(join(directory, secondDivisionDir, snapshotFile(id))),
		),
	);
	return [...top, ...second.filter((row) => row !== undefined)];
}

if (import.meta.main) {
	const [before, after] = process.argv.slice(2);
	if (!before || !after)
		throw new Error("Usage: node summary.ts <before-dir> <after-dir>");
	const [previous, current] = await Promise.all([
		readLeagues(before),
		readLeagues(after),
	]);
	console.log(summarize(previous, current));
	const topIds = new Set<string>(leagues.map(({ id }) => id));
	const top = current.filter(({ league }) => topIds.has(league.id));
	const second = current.filter(({ league }) => !topIds.has(league.id));
	commonSeason(top, second);
	// Written by `pnpm data:content` (plan 53 §4.2).
	const points: { league: string; points: number }[] = JSON.parse(
		await readFile(join(after, "second-division-points.json"), "utf8"),
	);
	console.log(
		`\n${bridgeSection(
			bridgePlayers(
				top,
				second,
				new Map(points.map((row) => [row.league, row.points])),
			),
		)}`,
	);
}
