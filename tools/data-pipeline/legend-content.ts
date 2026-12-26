import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { careerStrength } from "./career.ts";
import type { CargoRow, Client } from "./client.ts";
import { picksOf, rateSeason } from "./legend-prime.ts";
import { acquireSurvey } from "./legend-queries.ts";
import { acquireLegendStats, acquireOtherPicks } from "./legend-stats.ts";
import {
	type Selected,
	sameLinks,
	seasonsFor,
	selection,
} from "./legend-survey.ts";
import { legendPool, parseLegends, primeOf } from "./legends.ts";
import { championResolver, groupBy } from "./normalization.ts";
import { compare, provenanceOf, readChampions } from "./queries.ts";
import { dataDragonUrl, dataDragonVersion } from "./scope.ts";
import { minPlayerGames } from "./season.ts";

const occupiedFiles = [
	"players.json",
	"staff.json",
	"second-division-players.json",
	"second-division-staff.json",
] as const;

/** Who is already in the content, and as what. */
export async function occupiedIds(
	textOf: (file: (typeof occupiedFiles)[number]) => string | Promise<string>,
) {
	const occupied = new Map<string, "staff" | "roster">();
	for (const file of occupiedFiles) {
		const rows = JSON.parse(await textOf(file));
		for (const row of rows)
			occupied.set(row.id, file.endsWith("staff.json") ? "staff" : "roster");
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
async function profiles(
	client: Client,
	{ players, base }: { players: Selected[]; base: CargoRow[] },
	canonical: (rows: CargoRow[]) => CargoRow[],
) {
	const stats: CargoRow[] = [];
	for (const [year, names] of seasonsFor(players)) {
		const rows = await acquireLegendStats(
			client,
			year,
			[...names].sort(compare),
		);
		for (const row of canonical(rows))
			stats.push({ ...row, Year: String(year) });
	}
	const primes = players.map((p) => ({
		player: p,
		prime: bestSeason(p, base, stats),
	}));
	const needed = primes.flatMap(({ player, prime }) =>
		player.games.filter(
			(r) =>
				Number(r.Year) === prime.year || Number(r.Year) === player.lastYear,
		),
	);
	const other = canonical(await acquireOtherPicks(client, needed));
	return { primes, stats: [...stats, ...other] };
}
export async function writeLegends(
	client: Client,
	cacheDir: string,
	outputDir: string,
	season: number,
) {
	const survey = await acquireSurvey(client, season);
	const occupied = await occupiedIds((file) =>
		readFile(join(outputDir, file), "utf8"),
	);
	const selected = selection(survey, occupied, season);
	const { primes, stats } = await profiles(
		client,
		selected,
		sameLinks(survey.people),
	);
	const champions: { id: string; name: string }[] = JSON.parse(
		await readFile(join(outputDir, "champions/champions.json"), "utf8"),
	);
	const known = new Set(champions.map((c) => c.id));
	const catalog = await client
		.withCache(cacheDir)
		.get(dataDragonUrl, readChampions);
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
	const { queries, ...origin } = provenanceOf(client.queries);
	const provenance = { ...origin, dataDragonVersion, queries };
	const body = `${JSON.stringify(
		{ provenance, season, checklist: selected.checklist, players },
		null,
		"\t",
	)}\n`;
	parseLegends(body);
	await writeFile(join(outputDir, "legends.json"), body);
	return players.length;
}
