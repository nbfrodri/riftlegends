import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	type CareerYear,
	type RealPlayerCareers,
	realPlayerCareers,
} from "@rift-legends/contracts/real-player-careers";
import type { CargoRow, Client } from "./client.ts";
import { firstOfficialYear } from "./legend-queries.ts";
import { historical } from "./legends.ts";
import {
	field,
	groupBy,
	hashLink,
	idResolver,
	person,
} from "./normalization.ts";
import { compare, provenanceOf } from "./queries.ts";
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

/** Events whose sides are put together for them: nobody's club. */
const eventSides = new Set([
	"KeG Championship",
	"LPL All-Star 2022",
	"North America Scouting Grounds",
]);

/**
 * Who played for each team in the official games of a year, in every league.
 * A person can be filed under several links, so each row also brings the page
 * its link leads to. No query names a player. `Games` is only evidence, to
 * check a doubtful club in the cache.
 */
export async function acquirePlayerClubs(
	client: Client,
	year: number,
): Promise<CargoRow[]> {
	const group = "SP.Link,SP.Team,PR.OverviewPage";
	const rows = await client.cargo(
		"ScoreboardPlayers=SP,Tournaments=T,PlayerRedirects=PR",
		"SP.Link=Link,PR.OverviewPage=Page,SP.Team=Team,GROUP_CONCAT(DISTINCT T.League)=Leagues,COUNT(DISTINCT SP.GameId)=Games",
		`T.Year='${year}' AND T.IsOfficial='1' AND T.TournamentLevel<>'Showmatch' AND T.League<>''`,
		group,
		{
			group_by: group,
			join_on: "SP.OverviewPage=T.OverviewPage,SP.Link=PR.AllName",
			cacheRow: (row) => ({
				...hashLink(row),
				Page: row.Page ? person(row.Page).id : null,
			}),
		},
	);
	return rows.map((row) => ({ ...row, Year: String(year) }));
}

/** The player of `ids` behind each row, by its link or by the page it leads to. */
function playerResolver(rows: readonly CargoRow[], ids: Iterable<string>) {
	const resolve = idResolver(ids);
	// Null: two players of the content share the page, so it tells neither.
	const ofPage = new Map<string, string | null>();
	for (const { Link, Page } of rows) {
		const id = Link ? resolve(Link) : undefined;
		if (!id || !Page) continue;
		const owner = ofPage.get(Page);
		ofPage.set(Page, owner === undefined || owner === id ? id : null);
	}
	return ({ Link, Page }: CargoRow) => {
		const linked = Link ? resolve(Link) : undefined;
		if (linked || !Page) return linked;
		const owner = ofPage.get(Page);
		return owner === undefined ? resolve(Page) : (owner ?? undefined);
	};
}

function clubOf(row: CargoRow) {
	const team = field(row, "Team");
	return team === "No Team" ? undefined : team;
}

function careerYear(year: number, rows: readonly CargoRow[]): CareerYear {
	const leaguesOf = (row: CargoRow) => (row.Leagues ?? "").split(",");
	const own = rows.filter(
		(row) => !leaguesOf(row).every((league) => eventSides.has(league)),
	);
	const regions = new Set(
		rows.flatMap(leaguesOf).flatMap((league) => regionOf.get(league) ?? []),
	);
	const clubs = new Set(own.flatMap((row) => clubOf(row) ?? []));
	return {
		year,
		regions: [...regions].sort(compare),
		clubs: [...clubs].sort(compare),
		...(clubs.size ? {} : { unknown: own.length ? "no-team" : "event-side" }),
	};
}

/** The regions and clubs of each player of `ids`, by year. */
export function buildPlayerCareers(
	rows: readonly CargoRow[],
	ids: Iterable<string>,
): RealPlayerCareers["players"] {
	const playerOf = playerResolver(rows, ids);
	const careers = groupBy(rows, (row) => playerOf(row) ?? "");
	careers.delete("");
	return [...careers]
		.map(([id, played]) => ({
			id,
			years: [...groupBy(played, (row) => row.Year ?? "")]
				.map(([year, ofYear]) => careerYear(Number(year), ofYear))
				.sort((a, b) => a.year - b.year),
		}))
		.sort((a, b) => compare(a.id, b.id));
}

/** The careers of `ids` up to `season`, with the queries they come from. */
export async function playerCareers(
	client: Client,
	season: number,
	ids: Iterable<string>,
): Promise<RealPlayerCareers> {
	const rows: CargoRow[] = [];
	for (let year = firstOfficialYear; year <= season; year++)
		rows.push(...(await acquirePlayerClubs(client, year)));
	return {
		provenance: provenanceOf(client.queries),
		season,
		players: buildPlayerCareers(rows, ids),
	};
}

export function serializePlayerCareers(file: RealPlayerCareers) {
	const rows = file.players.map((row) => `\t\t${JSON.stringify(row)}`);
	return `{\n\t"provenance": ${JSON.stringify(file.provenance)},\n\t"season": ${file.season},\n\t"players": [\n${rows.join(",\n")}\n\t]\n}\n`;
}

/** Writes player-careers.json for the players of `outputDir`. */
export async function writePlayerCareers(
	client: Client,
	outputDir: string,
	season: number,
) {
	const players: { id: string }[] = JSON.parse(
		await readFile(join(outputDir, "players.json"), "utf8"),
	);
	const ids = players.map(({ id }) => id);
	const file = await playerCareers(client, season, ids);
	await writeFile(
		join(outputDir, "player-careers.json"),
		serializePlayerCareers(file),
	);
	return file.players.length;
}

/** Reads player-careers.json; throws on a malformed file or an unknown field. */
export const parsePlayerCareers = (body: string): RealPlayerCareers =>
	realPlayerCareers.parse(JSON.parse(body));
