import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import type { CargoRow } from "./client.ts";
import type { HonourYear } from "./honour-queries.ts";
import { packHonours, starterYears } from "./packed-honours.ts";
import { parsePlayerHonours } from "./player-honours.ts";

// Plan 27, R1 (#1721): the form of the honours that the content and every
// saved career hold: each competition once, and the players point at it.

const korea = "LoL Champions Korea";
const phase = (Phase: string, League = korea) => ({ Phase, League });
const played = (Phase: string, Games: number, fields: CargoRow = {}) => ({
	Phase,
	Team: "A",
	Link: "P",
	Page: "P",
	Games: String(Games),
	...fields,
});
const year = (rows: CargoRow[], Year = "2024"): HonourYear => ({
	phases: [
		{ ...phase("LCK/Spring"), Year },
		{ ...phase("LCK/Summer"), Year },
		{ ...phase("Worlds/Main", "World Championship"), Year },
	],
	places: [],
	played: rows,
	awards: [],
});

test("a starter year needs 20 games in main leagues, all its phases and links together", () => {
	const old = { Link: "P9", Page: "P" };
	const yearsOf = (rows: CargoRow[]) =>
		starterYears([year(rows)], ["P"]).get("P") ?? [];
	expect(
		yearsOf([played("LCK/Spring", 12), played("LCK/Summer", 8, old)]),
	).toEqual([2024]);
	expect(yearsOf([played("LCK/Spring", 19)])).toEqual([]);
	// Games of an international are not of a main league.
	expect(yearsOf([played("LCK/Spring", 19), played("Worlds/Main", 9)])).toEqual(
		[],
	);
});

const league = { year: 2015, event: "league" } as const;
const spring = { ...league, competition: "Champions 2015 Spring" };

test("each competition is kept once, with the present club of a team that changed its name", () => {
	const player = (id: string) => ({
		id,
		titles: [{ ...spring, team: "SK Telecom T1" }],
		lostFinals: [],
		awards: [{ ...spring, award: "finalsMvp" as const }],
	});
	const final = {
		year: 2015,
		event: "league" as const,
		champion: "SK Telecom T1",
		runnerUp: "T1",
		ends: "",
		phases: [],
	};
	expect(
		packHonours(
			{
				players: [player("Faker"), player("Bang")],
				coverage: [
					// Nobody of the content won anything here.
					{ ...final, name: "LJL 2015", champions: 5, finalists: 5 },
					{ ...final, name: spring.competition, champions: 5, finalists: 5 },
				],
			},
			new Map([
				["Bang", [2015]],
				["Smeb", [2015]],
			]),
		),
	).toEqual({
		competitions: [
			{
				year: 2015,
				event: "league",
				name: "Champions 2015 Spring",
				champion: { name: "SK Telecom T1", id: "T1" },
				runnerUp: { name: "T1", id: "T1" },
			},
		],
		players: [
			{
				player: "Bang",
				titles: [0],
				lostFinals: [],
				awards: [[0, "finalsMvp"]],
				starterYears: [2015],
			},
			{
				player: "Faker",
				titles: [0],
				lostFinals: [],
				awards: [[0, "finalsMvp"]],
				starterYears: [],
			},
			// Without honours, but he was a starter.
			{
				player: "Smeb",
				titles: [],
				lostFinals: [],
				awards: [],
				starterYears: [2015],
			},
		],
	});
});

const real = (file: string) =>
	readFile(
		new URL(`../../packages/core/content/real/${file}.json`, import.meta.url),
		"utf8",
	);

test("the published starter years agree with the history of the levels", async () => {
	const { players } = parsePlayerHonours(await real("player-honours"));
	const published = new Map(
		players.map(({ player, starterYears: years }) => [player, years]),
	);
	const history: {
		players: { id: string; seasons: { year: number; games: number }[] }[];
	} = JSON.parse(await real("history"));
	const content: { id: string }[] = JSON.parse(await real("players"));
	const ids = new Set(content.map(({ id }) => id));
	const known = history.players.filter(({ id }) => ids.has(id));
	const missing = known.flatMap(({ id, seasons }) =>
		seasons
			.filter(
				({ year: played, games }) =>
					games >= 20 && !published.get(id)?.includes(played),
			)
			.map((season) => `${id} ${season.year}`),
	);
	expect(missing).toEqual([]);
	expect(published.get("Faker")).toEqual([
		2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024,
		2025, 2026,
	]);
});

test("the staff and the legends have what they won as players", async () => {
	const { competitions, players } = parsePlayerHonours(
		await real("player-honours"),
	);
	const won = (id: string, event: string) =>
		(players.find(({ player }) => player === id)?.titles ?? [])
			.map((index) => competitions[index])
			.filter((competition) => competition?.event === event)
			.map((competition) => competition?.year);
	expect(won("Mata", "worlds")).toEqual([2014]);
	expect(won("Bang", "worlds")).toEqual([2015, 2016]);
	// The key of this player tells them from the others with the same name.
	const uzi = "Uzi~e0f99ccd96cc52c5";
	expect(won(uzi, "worlds")).toEqual([]);
	expect(won(uzi, "msi")).toEqual([2018]);
});
