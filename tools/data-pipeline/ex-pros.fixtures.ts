import type { CargoRow } from "./client.ts";
import type { ExProSource } from "./ex-pro-queries.ts";
import type { ExProScale } from "./ex-pros.ts";

const roles = ["Top", "Jungle", "Mid", "Bot", "Support"];

/** One stats row as the pipeline asks for it: every field filled in. */
export function statsRow(
	link: string,
	year: number,
	overrides: CargoRow = {},
): CargoRow {
	const games = Number(overrides.Games ?? "40");
	const filled = String(games);
	return {
		Link: link,
		Year: String(year),
		League: "LCK Challengers League",
		Role: "Mid",
		Team: "Old Club",
		Won: "Yes",
		Playoffs: "0",
		Games: filled,
		LastGame: `${year}-08-01 10:00:00`,
		Minutes: String(games * 30),
		TeamKills: String(games * 15),
		K: String(games * 4),
		D: String(games * 2),
		A: String(games * 6),
		CS: String(games * 260),
		Gold: String(games * 12_000),
		GoldGames: filled,
		Damage: String(games * 18_000),
		DamageGames: filled,
		Vision: String(games * 35),
		VisionGames: filled,
		Picks: Array.from({ length: games }, (_, i) =>
			i % 3 ? "Ahri" : "Azir",
		).join(","),
		...overrides,
	};
}

export interface Career {
	link: string;
	/** Page of the person; the link itself by default. */
	page?: string;
	person?: CargoRow | null;
	stats: CargoRow[];
	clubs?: CargoRow[];
}

const clubRow = (page: string, row: CargoRow): CargoRow => ({
	Link: row.Link ?? "",
	Page: page,
	Team: row.Team ?? "",
	Leagues: row.League ?? "",
	Games: row.Games ?? "",
	Year: row.Year ?? "",
});

/** The answers of Leaguepedia for these careers. */
export function exProSource(careers: readonly Career[]): ExProSource {
	return {
		people: careers.flatMap(({ link, page = link, person }) =>
			person === null
				? []
				: [
						{
							Link: page,
							Birthdate: "1999-03-04",
							Country: "South Korea",
							NationalityPrimary: "",
							IsRetired: "0",
							...person,
						},
					],
		),
		clubs: careers.flatMap(
			({ link, page = link, stats, clubs }) =>
				clubs ?? stats.map((row) => clubRow(page, row)),
		),
		stats: careers.flatMap(({ stats }) => stats),
		games: [],
		finals: [],
	};
}

/** Nine peers in each role, so a season has somebody to compare with. */
export const peers = (year: number, league = "LCK Challengers League") =>
	roles.flatMap((Role) =>
		Array.from(
			{ length: 9 },
			(_, i): Career => ({
				link: `Peer ${Role} ${i}`,
				person: null,
				stats: [
					statsRow(`Peer ${Role} ${i}`, year, {
						Role,
						League: league,
						Team: `Team ${i}`,
						K: String(80 + 10 * i),
						CS: String(9_000 + 200 * i),
						Won: i % 2 ? "Yes" : "No",
					}),
				],
			}),
		),
	);

/** Any level enters, unless a test says otherwise. */
export const openScale: ExProScale = {
	points: new Map([
		["LCK", 4],
		["LCK CL", 0],
		["LEC", 0],
		["TCL", -3],
	]),
	regionPoints: new Map([
		["LCK", 0],
		["LPL", -5],
		["LCP", -5],
	]),
	medians: new Map([
		["LCK", 0],
		["LPL", 0],
		["LEC", 0],
		["LCP", 0],
		["LCS", 0],
		["CBLOL", 0],
	]),
};
