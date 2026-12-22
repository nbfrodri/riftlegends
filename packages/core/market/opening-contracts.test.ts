import {
	playerContract,
	type StaffMember,
	staffContract,
	staffId,
} from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { leagueFinances } from "../content/league-finances";
import { openingContracts } from "./opening-contracts";
import { realOpening } from "./opening-contracts.fixtures";
import { staffMarketValue } from "./staff-value";
import { withSigningBuyout } from "./transfer";

// Plan 30, C3 and T5 (#1609): what each real person earns on the first day.

const season = 2026;
const opening = realOpening();
const contracts = openingContracts(opening);

const faker = opening.players.find(({ id }) => id === "Faker");
const coach = opening.staff.find(({ team }) => team === "T1");
if (!faker || !coach) throw new Error("Missing T1");

function teamLeague(team: string) {
	const league = opening.teams.find(({ id }) => id === team)?.league;
	if (!league) throw new Error(`No league for ${team}`);
	return league;
}

/** Only one player and one coach, with the ends given. */
const pair = (ends: Partial<typeof opening.ends>) =>
	openingContracts({
		...opening,
		players: [faker],
		staff: [coach],
		ends: { players: [], staff: [], ...ends },
	});

it("C3: everyone in a team has one valid contract with the money marked as estimated", () => {
	const people = [...opening.players, ...opening.staff].map(({ id }) => id);
	const signed = [
		...contracts.players.map(({ player }) => player),
		...contracts.staff.map((contract) => contract.staff),
	];
	expect([...signed].sort()).toEqual([...new Set(people)].sort());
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

it("who plays and coaches signs as a player if fielded, and as staff if not", () => {
	const both = { ...coach, id: staffId.parse(faker.id) };
	const sign = (sub: boolean) =>
		openingContracts({
			...opening,
			players: [
				{ ...faker, sub },
				{ ...faker, id: "Starter", sub: false },
			].slice(0, sub ? 2 : 1),
			staff: [both],
		});
	expect(sign(false).players.map(({ player }) => player)).toEqual([faker.id]);
	expect(sign(false).staff).toEqual([]);
	expect(sign(true).players.map(({ player }) => player)).toEqual(["Starter"]);
	expect(sign(true).staff.map((contract) => contract.staff)).toEqual([
		faker.id,
	]);
});

it("T6: staff are valued by the position they hold on the first day", () => {
	const assistant = opening.staff.find(
		({ knownRole }) => knownRole.role === "assistantCoach",
	);
	if (!assistant) throw new Error("Missing assistant");
	const alone = { ...assistant, id: staffId.parse("Promoted") };
	const boss = {
		...assistant,
		id: staffId.parse("Boss"),
		knownRole: { role: "headCoach" as const },
	};
	const buyoutOf = (staff: StaffMember[]) =>
		openingContracts({
			...opening,
			players: [],
			staff,
			ends: { players: [], staff: [] },
		}).staff[0]?.buyout;
	const value = staffMarketValue({
		member: alone,
		position: "headCoach",
		league: teamLeague(assistant.team),
		titles: { league: 0, international: 0 },
	}).value;
	expect(buyoutOf([alone])).toBe((value * 5) / 4);
	expect(buyoutOf([alone, boss])).toBeLessThan(value);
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

it("no player earns less than the minimum of the league, which staff do not have", () => {
	const teamOf = new Map(opening.players.map(({ id, team }) => [id, team]));
	const floors = new Set<string>();
	for (const { player, salary } of contracts.players) {
		const league = teamLeague(teamOf.get(player) ?? "");
		const { minimumSalary } = leagueFinances(league);
		expect(salary).toBeGreaterThanOrEqual(minimumSalary);
		if (salary === minimumSalary) floors.add(league);
	}
	expect([...floors]).toContain("LCS");
	const analyst = opening.staff.find(({ id }) => id === "Gaax");
	const paid = contracts.staff.find(({ staff }) => staff === "Gaax");
	expect(analyst?.team).toBe("Fnatic");
	expect(paid?.salary).toBeLessThan(leagueFinances("LEC").minimumSalary);
});

it("the same content gives the same contracts", () => {
	expect(openingContracts(structuredClone(opening))).toEqual(contracts);
});

it("a team without a league is an error, never a free contract", () => {
	expect(() =>
		openingContracts({ ...opening, teams: opening.teams.slice(1) }),
	).toThrow(RangeError);
});
