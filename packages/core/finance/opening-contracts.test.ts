import {
	playerContract,
	type StaffMember,
	staffContract,
} from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { leagueFinances } from "../content/league-finances";
import players from "../content/real/players.json";
import staff from "../content/real/staff.json";
import teams from "../content/real/teams.json";
import { withSigningBuyout } from "../market/transfer";
import { openingContracts } from "./opening-contracts";
import { realOpening } from "./opening-contracts.fixtures";

// Plan 30, C3 and T5 (#1609): what each real person earns on the first day.

const season = 2026;
const opening = realOpening();
const contracts = openingContracts(opening);

const faker = players.find(({ id }) => id === "Faker");
const coach = staff.find(({ team }) => team === "T1");
if (!faker || !coach) throw new Error("Missing T1");

/** Only one player and one coach, with the ends given. */
const pair = (ends: Partial<typeof opening.ends>) =>
	openingContracts({
		...opening,
		players: [faker],
		staff: [coach as StaffMember],
		ends: { players: [], staff: [], ...ends },
	});

it("C3: everyone in a team has one valid contract with the money marked as estimated", () => {
	expect(contracts.players).toHaveLength(opening.players.length);
	expect(contracts.staff).toHaveLength(opening.staff.length);
	for (const contract of contracts.players)
		expect(playerContract(season).parse(contract)).toEqual(contract);
	for (const contract of contracts.staff)
		expect(staffContract(season).parse(contract)).toEqual(contract);
	for (const contract of [...contracts.players, ...contracts.staff]) {
		expect(contract.estimated).toEqual(
			expect.arrayContaining(["salary", "buyout"]),
		);
		expect(contract.buyout).toBeGreaterThan(0);
	}
});

it("C3: a known end is used as it is; without one, this season, marked", () => {
	const known = { id: "Faker", team: "T1", untilSeason: 2029 };
	const [signed] = pair({ players: [known] }).players;
	expect(signed).toMatchObject({ untilSeason: 2029 });
	expect(signed?.estimated).not.toContain("untilSeason");
	const unknown = pair({});
	for (const contract of [...unknown.players, ...unknown.staff]) {
		expect(contract.untilSeason).toBe(season);
		expect(contract.estimated).toContain("untilSeason");
	}
});

it("C3: ignores the end of a contract with a former team, or one already over", () => {
	for (const stale of [
		{ id: "Faker", team: "Gen.G", untilSeason: 2029 },
		{ id: "Faker", team: "T1", untilSeason: 2025 },
	]) {
		const [contract] = pair({ players: [stale] }).players;
		expect(contract?.untilSeason).toBe(season);
		expect(contract?.estimated).toContain("untilSeason");
	}
});

it("T5: more signed years raise the buyout, never the salary", () => {
	const [short] = pair({}).players;
	const [long] = pair({
		players: [{ id: "Faker", team: "T1", untilSeason: 2027 }],
	}).players;
	if (!short || !long) throw new Error("Missing contract");
	expect(long.salary).toBe(short.salary);
	// 1.25 times the value for one season and 1.5 for two.
	expect(long.buyout).toBe(((short.buyout ?? 0) * 6) / 5);
	const value = (short.buyout ?? 0) / 1.25;
	expect(short.buyout).toBe(withSigningBuyout(short, season, value).buyout);
	const { salaryShare } = leagueFinances("LCK");
	expect(short.salary).toBeCloseTo((value * salaryShare) / 10_000, -1);
});

it("nobody earns less than the minimum of the league", () => {
	const leagueOf = new Map(teams.map(({ id, league }) => [id, league]));
	const floors = new Set<string>();
	for (const [index, { team }] of opening.players.entries()) {
		const league = leagueOf.get(team);
		if (!league) continue;
		const salary = contracts.players[index]?.salary;
		const { minimumSalary } = leagueFinances(league);
		expect(salary).toBeGreaterThanOrEqual(minimumSalary);
		if (salary === minimumSalary) floors.add(league);
	}
	expect([...floors]).toContain("LCS");
});

it("the same content gives the same contracts", () => {
	expect(openingContracts(structuredClone(opening))).toEqual(contracts);
});

it("a team without a league is an error, never a free contract", () => {
	expect(() =>
		openingContracts({ ...opening, teams: opening.teams.slice(1) }),
	).toThrow(RangeError);
});
