import { STAFF_ATTRIBUTES, staffMember } from "@rift-legends/contracts/staff";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { buildStaff, type StaffTeam } from "./staff-content.ts";
import type { StaffSource } from "./staff-roles.ts";

// Plan 29, D2–D4: the staff content, with the roles Leaguepedia does not give
// and the attributes estimated from the data (§6).

const team: StaffTeam = {
	id: "T1",
	league: "LCK",
	level: 70,
	draft: { games: 0, winRate: 0.5, lifts: {} },
};
const source = (id: string, order: number, extra: Partial<StaffSource> = {}) =>
	({
		id,
		name: id,
		team: "T1",
		order,
		titles: 0,
		internationalTitles: 0,
		...extra,
	}) satisfies StaffSource;
const build = (sources: StaffSource[], teams = [team]) =>
	buildStaff(sources, teams, 2026);
const roleOf = (rows: ReturnType<typeof build>, id: string) =>
	rows.find((row) => row.id === id)?.knownRole;

describe("known roles (D2)", () => {
	test("a lone coach without a known role is the head coach, estimated", () => {
		const [only] = build([source("A", 1)]);
		expect(only?.knownRole).toEqual({ role: "headCoach" });
		expect(only?.estimated).toContain("role");
	});

	test("without known roles, the roster order gives head coach, assistant and analysts", () => {
		const rows = build(
			["F", "E", "D", "C", "B", "A"].map((id, index) => source(id, 6 - index)),
		);
		expect(rows.map(({ id, knownRole }) => [id, knownRole.role])).toEqual([
			["A", "headCoach"],
			["B", "assistantCoach"],
			["C", "analyst"],
			["D", "analyst"],
			["E", "analyst"],
			["F", "analyst"],
		]);
	});

	test("known roles stay and are not estimated; the rest fill what is left in order", () => {
		const rows = build([
			source("A", 1),
			source("B", 2, { role: { role: "headCoach" } }),
			source("C", 3),
		]);
		expect(roleOf(rows, "B")).toEqual({ role: "headCoach" });
		expect(rows.find(({ id }) => id === "B")?.estimated).not.toContain("role");
		expect(roleOf(rows, "A")).toEqual({ role: "assistantCoach" });
		expect(roleOf(rows, "C")).toEqual({ role: "analyst" });
	});

	test("a staff with known roles and no head coach keeps it empty (P8 fills it)", () => {
		const rows = build([
			source("A", 1, { role: { role: "assistantCoach" } }),
			source("B", 2, { role: { role: "analyst" } }),
		]);
		expect(rows.some(({ knownRole }) => knownRole.role === "headCoach")).toBe(
			false,
		);
	});

	test("the staff of a team outside the content is left out", () => {
		expect(build([source("A", 1, { team: "Gone" })])).toEqual([]);
	});
});

describe("attributes (D3)", () => {
	test("all 25 are whole numbers from 0 to 100, all estimated, and valid content (D4)", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 0, max: 100 }),
				fc.integer({ min: 0, max: 40 }),
				fc.integer({ min: 0, max: 30 }),
				fc.double({ min: 0, max: 1, noNaN: true }),
				(level, years, titles, winRate) => {
					const [row] = buildStaff(
						[source("A", 1, { since: 2026 - years, titles })],
						[{ ...team, level, draft: { games: 20, winRate, lifts: {} } }],
						2026,
					);
					expect(staffMember.parse(row)).toEqual(row);
					for (const key of STAFF_ATTRIBUTES) {
						expect(row?.estimated).toContain(key);
						expect(Number.isInteger(row?.attributes[key])).toBe(true);
					}
				},
			),
		);
	});

	test("the same data gives the same staff, and people of a team differ", () => {
		const sources = [source("A", 1), source("B", 2)];
		expect(build(sources)).toEqual(build(sources));
		const [a, b] = build(sources);
		expect(a?.attributes).not.toEqual(b?.attributes);
	});

	test("the rest sit around the team level", () => {
		const [row] = build([source("A", 1)]);
		for (const key of ["training", "motivation", "gamePlan"] as const)
			expect(Math.abs((row?.attributes[key] ?? 0) - team.level)).toBeLessThan(
				10,
			);
	});

	test("more years and titles never lower experience or reputation", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 0, max: 30 }),
				fc.integer({ min: 0, max: 10 }),
				fc.integer({ min: 0, max: 5 }),
				(years, titles, international) => {
					const at = (extra: Partial<StaffSource>) =>
						build([
							source("A", 1, {
								since: 2026 - years,
								titles,
								internationalTitles: international,
								...extra,
							}),
						])[0]?.attributes;
					const base = at({});
					for (const more of [
						at({ since: 2026 - years - 1 }),
						at({ titles: titles + 1 }),
						at({ internationalTitles: international + 1 }),
					]) {
						expect(more?.experience).toBeGreaterThanOrEqual(
							base?.experience ?? 0,
						);
						expect(more?.reputation).toBeGreaterThanOrEqual(
							base?.reputation ?? 0,
						);
					}
				},
			),
		);
	});

	test("a team that wins its drafts gets more draft, and its signals lift their attribute", () => {
		const draftOf = (draft: StaffTeam["draft"]) =>
			build([source("A", 1)], [{ ...team, draft }])[0]?.attributes;
		const even = draftOf({ games: 30, winRate: 0.5, lifts: {} });
		const winning = draftOf({ games: 30, winRate: 0.7, lifts: {} });
		const creative = draftOf({
			games: 30,
			winRate: 0.5,
			lifts: { pocket: 0.08 },
		});
		expect(winning?.metaReading).toBeGreaterThan(even?.metaReading ?? 0);
		expect(creative?.creativity).toBeGreaterThan(even?.creativity ?? 0);
		expect(creative?.metaReading).toBe(even?.metaReading);
	});
});

describe("identity (D1)", () => {
	test("languages are those of the country; without one, the league's, estimated", () => {
		const [korean] = build([source("A", 1, { nationality: "KR" })]);
		expect(korean?.languages).toEqual(["ko"]);
		expect(korean?.estimated).not.toContain("languages");
		const [unknown] = build([source("A", 1)], [{ ...team, league: "CBLOL" }]);
		expect(unknown?.languages).toEqual(["pt"]);
		expect(unknown?.estimated).toContain("languages");
	});

	test("nationality and birth date go through as they are", () => {
		const [row] = build([
			source("A", 1, { nationality: "BR", birthDate: "1990" }),
		]);
		expect(row).toMatchObject({ nationality: "BR", birthDate: "1990" });
	});
});
