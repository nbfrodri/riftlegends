import { readFileSync } from "node:fs";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { CompetitionId, PlayerId, StaffId } from "../ids";
import {
	LEAGUE_RULES,
	leagueRules,
	playerContract,
	staffContract,
} from "../index";

const terms = { salary: 0, untilSeason: 2027, estimated: ["salary"] };
const player = { player: "rookie", ...terms };

describe("C1: annual contracts in whole dollars", () => {
	it("accepts the current season, optional buyouts and separate holders", () => {
		const signed = playerContract(2027).parse(player);
		expect(signed).toEqual(player);
		expectTypeOf(signed.player).toEqualTypeOf<PlayerId>();
		const staff = { staff: "coach", ...terms, untilSeason: 2028, buyout: 0 };
		const hired = staffContract(2027).parse(staff);
		expect(hired).toEqual(staff);
		expectTypeOf(hired.staff).toEqualTypeOf<StaffId>();
		expect(staffContract(2027).safeParse(player).success).toBe(false);
	});

	it.each([-1, 0.5, Number.MAX_SAFE_INTEGER + 1])(
		"rejects %s dollars",
		(amount) => {
			for (const field of ["salary", "buyout"]) {
				expect(
					playerContract(2027).safeParse({ ...player, [field]: amount })
						.success,
				).toBe(false);
			}
		},
	);

	it("rejects expired, incomplete and ambiguous contracts", () => {
		for (const change of [
			{ untilSeason: 2026 },
			{ untilSeason: 2027.5 },
			{ untilSeason: undefined },
			{ salary: undefined },
			{ estimated: undefined },
			{ estimated: ["player"] },
			{ player: "" },
			{ staff: "coach" },
		]) {
			expect(
				playerContract(2027).safeParse({ ...player, ...change }).success,
			).toBe(false);
		}
	});
});

const rules = {
	league: "custom",
	minimumSalary: 10,
	minRosterSize: 5,
	maxRosterSize: 8,
	importSlots: 2,
	estimated: [],
};

describe("C2: league rules", () => {
	it("defaults to three lock days and allows a league without a cap", () => {
		const parsed = leagueRules.parse(rules);
		expectTypeOf(parsed.league).toEqualTypeOf<CompetitionId>();
		expect(parsed).toEqual({ ...rules, rosterLockDays: 3 });
		const capped = { ...rules, salaryCap: 100, rosterLockDays: 0 };
		expect(leagueRules.parse(capped)).toEqual(capped);
	});

	it("rejects invalid limits and unknown fields", () => {
		for (const change of [
			{ minimumSalary: -1 },
			{ salaryCap: 1.5 },
			{ minRosterSize: 4 },
			{ maxRosterSize: 4 },
			{ importSlots: 9 },
			{ importSlots: -1 },
			{ rosterLockDays: -1 },
			{ rosterLockDays: 1.5 },
			{ currency: "USD" },
		]) {
			expect(leagueRules.safeParse({ ...rules, ...change }).success).toBe(
				false,
			);
		}
	});

	it("covers every packaged league once and marks the real estimates", () => {
		const leagues = new Set<string>();
		for (const file of ["teams", "second-division-teams"]) {
			const path = new URL(
				`../../core/content/real/${file}.json`,
				import.meta.url,
			);
			for (const team of JSON.parse(readFileSync(path, "utf8")))
				leagues.add(team.league);
		}
		expect(LEAGUE_RULES.map((row) => row.league).sort()).toEqual(
			[...leagues, "rift-league"].sort(),
		);
		for (const row of LEAGUE_RULES) {
			expect(leagueRules.parse(row)).toEqual(row);
			expect(row.rosterLockDays).toBe(3);
			if (row.league === "rift-league") {
				expect(row.salaryCap).toBeUndefined();
			} else {
				expect(row.estimated).toEqual(
					expect.arrayContaining([
						"minimumSalary",
						"minRosterSize",
						"maxRosterSize",
						"importSlots",
					]),
				);
				if (row.league === "LCK") {
					expect(row.salaryCap).toBeGreaterThan(0);
					expect(row.estimated).toContain("salaryCap");
				}
			}
		}
	});
});
