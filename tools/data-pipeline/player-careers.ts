import {
	type CareerYear,
	type RealPlayerCareers,
	realPlayerCareers,
} from "@rift-legends/contracts/real-player-careers";
import type { CargoRow } from "./client.ts";
import { historical } from "./legends.ts";
import { field, idResolver } from "./normalization.ts";
import { compare } from "./queries.ts";
import { secondDivisions } from "./scope.ts";

/**
 * Top league of the region of each domestic competition. Events between
 * regions and leagues that cover several are left out: they place nobody.
 */
const regionOf = new Map<string, string>([
	...historical,
	...secondDivisions.map(({ name, top }) => [name, top] as const),
	["Challengers Korea", "LCK"],
	["LCK Academy Series", "LCK"],
	["LoL Secondary Pro League", "LPL"],
	["European Masters", "LEC"],
	["EMEA Masters", "LEC"],
	["NA Academy League", "LCS"],
	["Brazilian Challenger Circuit", "CBLOL"],
	["Elite Challenger Series", "LCP"],
]);

/**
 * The regions and clubs of each player of `ids`, by year. `people` lists the
 * competitions of everyone with 30 official games; `stats` names the clubs,
 * but only of the leagues and years the legends need.
 */
export function buildPlayerCareers(
	people: readonly CargoRow[],
	stats: readonly CargoRow[],
	ids: Iterable<string>,
): RealPlayerCareers["players"] {
	const resolve = idResolver(ids);
	const careers = new Map<
		string,
		Map<number, { regions: Set<string>; clubs: Set<string> }>
	>();
	const yearOf = (row: CargoRow, year: string | null | undefined) => {
		const id = row.Link ? resolve(row.Link) : undefined;
		if (!id || !Number(year)) return undefined;
		const years = careers.get(id) ?? new Map();
		careers.set(id, years);
		const found = years.get(Number(year)) ?? {
			regions: new Set<string>(),
			clubs: new Set<string>(),
		};
		years.set(Number(year), found);
		return found;
	};
	for (const row of people)
		for (const entry of row.Leagues?.split(",") ?? []) {
			const [year, league] = entry.split("|");
			const region = regionOf.get(league ?? "");
			if (region) yearOf(row, year)?.regions.add(region);
		}
	for (const row of stats) {
		const club = field(row, "Team");
		if (club) yearOf(row, row.Year)?.clubs.add(club);
	}
	return [...careers]
		.map(([id, years]) => ({
			id,
			years: [...years]
				.map(
					([year, { regions, clubs }]): CareerYear => ({
						year,
						regions: [...regions].sort(compare),
						clubs: [...clubs].sort(compare),
					}),
				)
				.sort((a, b) => a.year - b.year),
		}))
		.sort((a, b) => compare(a.id, b.id));
}

export function serializePlayerCareers(file: RealPlayerCareers) {
	const rows = file.players.map((row) => `\t\t${JSON.stringify(row)}`);
	return `{\n\t"provenance": ${JSON.stringify(file.provenance)},\n\t"players": [\n${rows.join(",\n")}\n\t]\n}\n`;
}

/** Reads player-careers.json; throws on a malformed file or an unknown field. */
export const parsePlayerCareers = (body: string): RealPlayerCareers =>
	realPlayerCareers.parse(JSON.parse(body));
