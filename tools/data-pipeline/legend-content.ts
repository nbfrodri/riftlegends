import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { careerStrength } from "./career.ts";
import { type CargoRow, Client } from "./client.ts";
import { picksOf, rateSeason } from "./legend-prime.ts";
import { acquireLegendStats, acquireOtherPicks } from "./legend-stats.ts";
import {
	readSurvey,
	type Selected,
	seasonsFor,
	selection,
} from "./legend-survey.ts";
import { legendPool, parseLegends, primeOf } from "./legends.ts";
import { championResolver, groupBy } from "./normalization.ts";
import { compare, readChampions } from "./queries.ts";
import { dataDragonUrl, dataDragonVersion } from "./scope.ts";
import { minPlayerGames } from "./season.ts";

async function readIds(dir: string) {
	const occupied = new Map<string, "staff" | "roster">();
	for (const file of [
		"players",
		"staff",
		"second-division-players",
		"second-division-staff",
	]) {
		const rows = JSON.parse(await readFile(join(dir, `${file}.json`), "utf8"));
		for (const row of rows)
			occupied.set(row.id, file.endsWith("staff") ? "staff" : "roster");
	}
	return occupied;
}
function bestSeason(player: Selected, base: CargoRow[], stats: CargoRow[]) {
	const prime = primeOf(
		player.history
			.filter((s) => s.games >= minPlayerGames)
			.flatMap(
				({ year }) =>
					rateSeason(
						base,
						stats,
						player.id,
						year,
						careerStrength(player.history, year),
					) ?? [],
			),
	);
	if (!prime) throw new Error(`No qualifying prime for ${player.id}`);
	return prime;
}
async function profiles(client: Client, players: Selected[], base: CargoRow[]) {
	const stats: CargoRow[] = [];
	for (const [year, names] of seasonsFor(players)) {
		const rows = await acquireLegendStats(
			client,
			year,
			[...names].sort(compare),
		);
		for (const row of rows) stats.push({ ...row, Year: String(year) });
	}
	const primes = players.map((p) => ({
		player: p,
		prime: bestSeason(p, base, stats),
	}));
	const needed: CargoRow[] = primes.flatMap(({ player, prime }) =>
		player.games.filter(
			(r) =>
				Number(r.Year) === prime.year || Number(r.Year) === player.lastYear,
		),
	);
	// Leaguepedia files the 2022 LPL All-Star under 2023. It is the only
	// official Chinese competition missing from the survey for that year.
	if (
		players.some(
			(p) =>
				p.lastYear === 2023 &&
				p.residency === "China" &&
				!p.games.some((r) => r.Year === "2023"),
		)
	)
		needed.push({ Year: "2023", League: "LPL All-Star 2022" });
	const other = await acquireOtherPicks(client, needed);
	return { primes, stats: [...stats, ...other] };
}
export async function writeLegends(
	client: Client,
	cacheDir: string,
	outputDir: string,
	season: number,
) {
	const survey = await readSurvey(join(cacheDir, "measure-free-agents"));
	const selected = selection(survey.rows, await readIds(outputDir), season);
	const { primes, stats } = await profiles(
		client,
		selected.players,
		selected.base,
	);
	const champions: { id: string; name: string }[] = JSON.parse(
		await readFile(join(outputDir, "champions/champions.json"), "utf8"),
	);
	const known = new Set(champions.map((c) => c.id));
	const catalog = await new Client({ cacheDir, offline: true }).get(
		dataDragonUrl,
		readChampions,
	);
	const { find } = championResolver({ champions: catalog });
	const players = primes.map(({ player, prime }) => {
		const { id, handle, birthDate, residency, points, status, lastYear } =
			player;
		const picks = new Map<number, string[]>();
		const rows = stats.filter((r) => r.Link === id);
		for (const [year, lines] of groupBy(rows, (r) => r.Year ?? "")) {
			picks.set(
				Number(year),
				lines.flatMap(picksOf).flatMap((name) => find(name) ?? []),
			);
		}
		const { year: primeYear, team: primeTeam, estimated, ...profile } = prime;
		const { estimated: poolEstimated, ...pool } = legendPool(
			picks,
			primeYear,
			lastYear,
			season,
			known,
		);
		if (!pool.mastery.length) throw new Error(`No champion pool for ${id}`);
		return {
			id,
			handle,
			birthDate,
			residency,
			points,
			status,
			lastYear,
			primeYear,
			primeTeam,
			...profile,
			estimated,
			...pool,
			poolEstimated,
		};
	});
	const queries = [...client.queries]
		.sort(([a], [b]) => compare(a, b))
		.map(([url, retrievedAt]) => ({ url, retrievedAt }));
	const provenance = {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		retrievedAt: [...client.queries.values()].sort(compare).at(-1),
		licence: "CC BY-SA 3.0",
		attribution:
			"Datos normalizados de los colaboradores de Leaguepedia (https://lol.fandom.com/wiki/Leaguepedia), CC BY-SA 3.0 Unported.",
		survey: survey.source,
		dataDragonVersion,
		queries,
	};
	const body = `${JSON.stringify(
		{ provenance, season, checklist: selected.checklist, players },
		null,
		"\t",
	)}\n`;
	parseLegends(body);
	await writeFile(join(outputDir, "legends.json"), body);
	return players.length;
}
