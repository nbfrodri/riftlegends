import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseBirthDate } from "./birthdate.ts";
import type { CargoRow } from "./client.ts";
import { internationalLeagues } from "./history.ts";
import { finalPoints, leagueId, legendDecision } from "./legends.ts";
import { groupBy, person } from "./normalization.ts";
import { compare } from "./queries.ts";
import { minPlayerGames } from "./season.ts";

// The 17 Dec measurement is the frozen selection survey from plan 53.
// It predates data:legends. Pin the set of Client cache keys so a partial
// copy cannot silently turn a missing game into eligibility.
const surveyKeys =
	"2554dbae9a0d5cf06d2186352d4edfd87f91fb4d2009bec8c9fe67ec81a2a8c7";
function surveyPage(row: CargoRow | undefined) {
	return (
		row &&
		("ToWildrift" in row ||
			"Events" in row ||
			"Place" in row ||
			"K" in row ||
			("LastYear" in row && !("League" in row)))
	);
}
export async function readSurvey(dir: string) {
	const rows: CargoRow[] = [];
	const keys = createHash("sha256");
	for (const name of (await readdir(dir)).sort(compare)) {
		if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
		const page = JSON.parse(await readFile(join(dir, name), "utf8"));
		const entries: { title: CargoRow }[] = page.body.cargoquery;
		if (
			!page.retrievedAt.startsWith("2026-12-17") ||
			!surveyPage(entries[0]?.title)
		)
			continue;
		keys.update(name);
		for (const { title: r } of entries)
			rows.push({ ...r, Link: person(r.Link ?? r.OverviewPage ?? "").id });
	}
	if (keys.digest("hex") !== surveyKeys)
		throw new Error("Missing or unexpected plan 53 survey pages");
	return { rows, source: { date: "2026-12-17", cacheKeysSha256: surveyKeys } };
}
function candidate(
	row: CargoRow,
	history: CargoRow[],
	occupied: Map<string, "staff" | "roster">,
) {
	const id = row.Link ?? "";
	const games = history.filter((r) => "K" in r);
	const top = games.filter((r) => leagueId(r.League ?? ""));
	const finals = history.filter((r) => "Place" in r);
	const years = Array.from(
		groupBy(top, (r) => r.Year ?? ""),
		([y, lines]) => {
			const year = Number(y);
			const titles = finals.filter(
				(r) => r.Year === y && r.Place === "1" && finalPoints(r) > 0,
			);
			return {
				year,
				games: lines.reduce((n, r) => n + Number(r.Games), 0),
				titles: titles.filter((r) => leagueId(r.League ?? "")).length,
				internationalTitles: titles.filter((r) => !leagueId(r.League ?? ""))
					.length,
				internationalEvents: new Set(
					games
						.filter(
							(r) =>
								r.Year === y &&
								internationalLeagues.some((name) => name === r.League),
						)
						.map((r) => r.League),
				).size,
			};
		},
	).sort((a, b) => a.year - b.year);
	return {
		id,
		handle: id.split("~")[0] ?? id,
		team: row.Team ?? "",
		role: row.Role ?? "",
		occupied: occupied.get(id),
		birthDate: parseBirthDate(row.Birthdate) ?? "",
		residency: row.Residency ?? "",
		lastYear: Math.max(
			0,
			...games.map((r) => Number(r.Year)),
			...history.filter((r) => "LastYear" in r).map((r) => Number(r.LastYear)),
		),
		events: Number(history.find((r) => "Events" in r)?.Events ?? 0),
		years: years.map((s) => s.games),
		finals,
		history: years,
		games,
		top,
	};
}
const controls =
	"Uzi Bang Bjergsen Smeb MaRin Mlxg Imp Ning Froggen Faker TheShy Rookie Doinb Rekkles Jankos Doublelift Maple Levi Deft Mata Clearlove Perkz xPeke brTT".split(
		" ",
	);
export function selection(
	rows: CargoRow[],
	occupied: Map<string, "staff" | "roster">,
	season: number,
) {
	const histories = groupBy(rows, (r) => r.Link ?? "");
	const people = new Map(
		rows.filter((r) => "ToWildrift" in r).map((r) => [r.Link ?? "", r]),
	);
	const decisions = Array.from(people, ([id, row]) => {
		const player = candidate(row, histories.get(id) ?? [], occupied);
		const decision = legendDecision(player, season);
		if (decision.warning) console.warn(decision.warning);
		return { ...player, ...decision };
	}).sort((a, b) => b.points - a.points || compare(a.id, b.id));
	const checklist = Object.fromEntries(
		controls.map((name) => [
			name,
			decisions.find((p) => p.handle.toLowerCase() === name.toLowerCase())
				?.status ?? "missing",
		]),
	);
	const players = decisions
		.filter((p) => p.status === "rule" || p.status === "exception")
		.sort((a, b) => compare(a.id, b.id));
	return { players, checklist, base: rows.filter((r) => "K" in r) };
}
export type Selected = ReturnType<typeof selection>["players"][number];
export function seasonsFor(players: Selected[]) {
	const seasons = new Map<number, Set<string>>();
	for (const player of players) {
		const last = player.history.at(-1)?.year;
		for (const { year, games } of player.history) {
			if (games < minPlayerGames && year !== last) continue;
			const names = seasons.get(year) ?? new Set<string>();
			for (const row of player.top.filter((r) => Number(r.Year) === year))
				if (row.League) names.add(row.League);
			seasons.set(year, names);
		}
	}
	return [...seasons].sort(([a], [b]) => a - b);
}
