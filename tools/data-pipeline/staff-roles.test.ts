import { describe, expect, test } from "vitest";
import { person } from "./normalization.ts";
import {
	buildStaffSources,
	knownRole,
	type StaffSnapshot,
} from "./staff-roles.ts";

// Plan 29, D1–D2: who is on each real staff, with the role Leaguepedia gives.

describe("knownRole (D2)", () => {
	test.each([
		["Head Coach", { role: "headCoach" }],
		["Interim Head Coach", { role: "headCoach" }],
		["Head Coach/Support", { role: "headCoach" }],
		["Assistant Coach", { role: "assistantCoach" }],
		["Assistant Head Coach", { role: "assistantCoach" }],
		["Strategic Coach", { role: "assistantCoach" }],
		["Assistant Coach/Analyst", { role: "assistantCoach" }],
		["Analyst", { role: "analyst" }],
		["Data Analyst", { role: "analyst" }],
		["Head Analyst", { role: "analyst" }],
		["Coach/Analyst", { role: "analyst" }],
		["Data Coach", { role: "analyst" }],
		["Positional Coach/Bot", { role: "positionalCoach", position: "bot" }],
		["Jungle Coach", { role: "positionalCoach", position: "jungle" }],
		["Sports Psychologist", { role: "psychologist" }],
		["Mental Coach", { role: "psychologist" }],
	])("%s is a concrete role", (label, role) => {
		expect(knownRole(label)).toEqual(role);
	});

	test.each(["Coach", "Positional Coach", "Bot", "General Manager", "", null])(
		"%s is not a concrete role",
		(label) => {
			expect(knownRole(label)).toBeUndefined();
		},
	);
});

const tournaments = [
	{ id: "LCK/Spring", name: "Spring", startsOn: "2026-01-10" },
	{
		id: "LCK/Summer",
		name: "Summer",
		startsOn: "2026-06-10",
		endsOn: "2026-09-01",
	},
];
const coach = (id: string, name = id) => ({ id, name, role: "Coach" });
const snapshot: StaffSnapshot = {
	league: { id: "LCK", name: "LoL Champions Korea" },
	tournaments,
	teams: [
		{ id: "Gen.G", name: "Gen.G Esports", league: "LCK" },
		{ id: "T1", name: "T1", league: "LCK" },
	],
	rosters: [
		{
			tournament: "LCK/Spring",
			team: "Gen.G",
			players: [],
			coaches: [coach("Old"), coach("Ryu")],
		},
		{
			tournament: "LCK/Summer",
			team: "Gen.G",
			players: [],
			coaches: [coach("Ryu"), coach("Lyn"), coach("Mover")],
		},
		{
			tournament: "LCK/Spring",
			team: "T1",
			players: [],
			coaches: [coach("Mover")],
		},
		{
			tournament: "LCK/Summer",
			team: "T1",
			players: [],
			coaches: [coach(person("Tom (Im Jae-hyeon)").id, "Tom")],
		},
	],
};
const none = { order: [], changes: [], titles: [], people: [] };

describe("buildStaffSources (D1, D2)", () => {
	test("each team keeps the coaches of its latest roster, in roster order", () => {
		const order = [
			{ Page: "LCK/Summer", Link: "Lyn", Order: "1" },
			{ Page: "LCK/Summer", Link: "Ryu", Order: "2" },
			{ Page: "LCK/Summer", Link: "Mover", Order: "3" },
		];
		const rows = buildStaffSources([snapshot], { ...none, order });
		expect(
			rows
				.filter(({ team }) => team === "Gen.G")
				.map(({ id, order: at }) => [id, at]),
		).toEqual([
			["Lyn", 1],
			["Ryu", 2],
			["Mover", 3],
		]);
		expect(rows.some(({ id }) => id === "Old")).toBe(false);
	});

	test("someone on two staffs stays with the latest roster", () => {
		const rows = buildStaffSources([snapshot], none);
		expect(rows.filter(({ id }) => id === "Mover")).toEqual([
			expect.objectContaining({ team: "Gen.G" }),
		]);
	});

	test("the role is the last one the person joined the team with", () => {
		const changes = [
			{
				Link: "Ryu",
				Team: "Gen.G Esports",
				Date: "2025-11-17 00:00:00",
				Direction: "Join",
				Role: "Assistant Coach",
			},
			{
				Link: "Ryu",
				Team: "Gen.G",
				Date: "2025-12-01 00:00:00",
				Direction: "Join",
				Role: "Head Coach",
			},
			{
				Link: "Ryu",
				Team: "Other",
				Date: "2026-01-01 00:00:00",
				Direction: "Join",
				Role: "Analyst",
			},
			{
				Link: "Lyn",
				Team: "Gen.G",
				Date: "2025-11-28 00:00:00",
				Direction: "Join",
				Role: "Coach",
			},
		];
		const rows = buildStaffSources([snapshot], { ...none, changes });
		const of = (id: string) => rows.find((row) => row.id === id);
		expect(of("Ryu")?.role).toEqual({ role: "headCoach" });
		expect(of("Lyn")?.role).toBeUndefined();
		expect(of("Mover")?.role).toBeUndefined();
	});

	test("a role taken after the season does not count: the roster is the season's", () => {
		const changes = [
			{
				Link: "Lyn",
				Team: "Gen.G",
				Date: "2025-11-27 00:00:00",
				Direction: "Join",
				Role: "Coach",
			},
			{
				Link: "Lyn",
				Team: "Gen.G",
				Date: "2026-11-17 00:00:00",
				Direction: "Join",
				Role: "Head Coach",
			},
		];
		const rows = buildStaffSources([snapshot], { ...none, changes });
		expect(rows.find(({ id }) => id === "Lyn")?.role).toBeUndefined();
	});

	test("the first year on any staff, not as a player, is when the career started", () => {
		const changes = [
			{
				Link: "Lyn",
				Team: "A",
				Date: "2015-01-01 00:00:00",
				Direction: "Join",
				Role: "Mid",
			},
			{
				Link: "Lyn",
				Team: "B",
				Date: "2019-05-01 00:00:00",
				Direction: "Join",
				Role: "Positional Coach/Mid",
			},
			{
				Link: "Lyn",
				Team: "Gen.G",
				Date: "2023-01-01 00:00:00",
				Direction: "Join",
				Role: "Coach",
			},
		];
		const rows = buildStaffSources([snapshot], { ...none, changes });
		expect(rows.find(({ id }) => id === "Lyn")?.since).toBe(2019);
		expect(rows.find(({ id }) => id === "Ryu")?.since).toBeUndefined();
	});

	test("titles count league playoffs and international events once each, never qualifiers", () => {
		const titles = [
			{ Link: "Ryu", Page: "LCK/2025/Playoffs", League: "LoL Champions Korea" },
			{ Link: "Ryu", Page: "LCK/2025/Playoffs", League: "LoL Champions Korea" },
			{
				Link: "Ryu",
				Page: "2024 Worlds/Main Event",
				League: "World Championship",
			},
			{
				Link: "Ryu",
				Page: "LCK/2019 Season/Regional Finals",
				League: "World Championship",
			},
			{
				Link: "Ryu",
				Page: "LCK/2025 Season/Road to MSI",
				League: "LoL Champions Korea",
			},
		];
		const rows = buildStaffSources([snapshot], { ...none, titles });
		expect(rows.find(({ id }) => id === "Ryu")).toMatchObject({
			titles: 1,
			internationalTitles: 1,
		});
		expect(rows.find(({ id }) => id === "Lyn")).toMatchObject({
			titles: 0,
			internationalTitles: 0,
		});
	});

	test("nationality and birth date come from the players' query, through disambiguated links", () => {
		const people = [
			{
				Link: person("Tom (Im Jae-hyeon)").id,
				Page: null,
				Country: "South Korea",
				NationalityPrimary: null,
				Birthdate: "1992-04-07",
			},
			{
				Link: "Unknown",
				Page: null,
				Country: "France",
				NationalityPrimary: null,
				Birthdate: null,
			},
		];
		const rows = buildStaffSources([snapshot], { ...none, people });
		const tom = rows.find(({ name }) => name === "Tom");
		expect(tom).toMatchObject({ nationality: "KR", birthDate: "1992-04-07" });
		expect(rows.every(({ id }) => id !== "Unknown")).toBe(true);
	});

	test("only derived facts are kept: no raw roles, links or legal names (D4)", () => {
		const rows = buildStaffSources([snapshot], none);
		const keys = new Set(rows.flatMap((row) => Object.keys(row)));
		expect([...keys].sort()).toEqual(
			["id", "internationalTitles", "name", "order", "team", "titles"].sort(),
		);
		expect(JSON.stringify(rows)).not.toContain("Im Jae-hyeon");
	});
});
