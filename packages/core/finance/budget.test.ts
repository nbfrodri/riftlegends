import * as fc from "fast-check";
import { expect, it } from "vitest";
import { LEAGUE_RULES } from "../content/league-rules";
import teamStats from "../content/real/team-stats.json";
import { SCALE } from "../math/fixed";
import { type BudgetInput, clubBudget, countingCap } from "./budget";

// Example tariffs only. Plan 30 does not set the league's income or shares.
function league(id: string) {
	const rules = LEAGUE_RULES.find((row) => row.league === id);
	if (!rules) throw new Error(id);
	return {
		...rules,
		distribution: 1_000_000,
		bySeed: [
			{ sponsorship: 800_000, fans: 300_000 },
			{ sponsorship: 600_000, fans: 200_000 },
		],
		prizePerWin: 10_000,
		transferShare: 2500,
		wageShare: 6000,
	};
}

const opening: BudgetInput = {
	league: league("rift-league"),
	leagueRank: 2,
	reputation: 5000,
	results: null,
	verdicts: [],
	unspent: 0,
};

const met = { objective: "spring", met: true, placement: 1 };
const missed = { objective: "qualify", met: false, qualified: null };

it("B1: uses the content's wins in year one and the club's seed and reputation", () => {
	const results = teamStats.teams.find((team) => team.team === "FURIA");
	if (!results) throw new Error("Missing team results");
	const input = { ...opening, league: league(results.league), results };
	const prizes = results.wins * 10_000;
	expect(clubBudget(input).income).toEqual({
		value: 1_500_000 + prizes,
		parts: {
			distribution: 1_000_000,
			sponsorship: 300_000,
			prizes,
			fans: 200_000,
		},
	});
	expect(
		clubBudget({ ...input, leagueRank: 1, reputation: SCALE }).income.parts,
	).toEqual({
		distribution: 1_000_000,
		sponsorship: 800_000,
		prizes,
		fans: 300_000,
	});
});

it("D1: once the fans have moved, the sponsorship follows them (#2014)", () => {
	const { parts, value } = clubBudget({ ...opening, fans: 240_000 }).income;
	// 80 % of the first club's fans: 80 % of its sponsors, at half reputation.
	expect(parts).toMatchObject({ fans: 240_000, sponsorship: 320_000 });
	expect(value).toBe(1_560_000);
	// At its opening share, a first club has what its seed has.
	expect(
		clubBudget({ ...opening, leagueRank: 1, fans: 300_000 }).income,
	).toEqual(clubBudget({ ...opening, leagueRank: 1 }).income);
});

it("B2: with no history the board funds both shares without a cut", () => {
	const result = clubBudget(opening);
	expect(result.income.value).toBe(1_500_000);
	expect(result.transferBudget).toEqual({
		value: 375_000,
		parts: { base: 375_000, objectives: 0, carryover: 0 },
	});
	expect(result.wageCap).toEqual({
		value: 900_000,
		parts: { base: 900_000, leagueMinimum: 0 },
	});
});

it("B2: rounds each share of the income half to even", () => {
	for (const [distribution, transfers] of [
		[1_000_002, 375_000],
		[1_000_006, 375_002],
	] as const) {
		const league = { ...opening.league, distribution };
		const { transferBudget } = clubBudget({ ...opening, league });
		expect(transferBudget.value).toBe(transfers);
	}
});

it("B4: missed objectives cut only transfers, proportionally up to half", () => {
	for (const [verdicts, cut] of [
		[[met], 0],
		[[missed, met], 93_750],
		[[missed], 187_500],
	] as const) {
		const result = clubBudget({ ...opening, verdicts });
		expect(result.transferBudget.parts.objectives).toBe(0 - cut);
		expect(result.transferBudget.value).toBe(375_000 - cut);
		expect(result.wageCap.value).toBe(900_000);
	}
});

it("B4: funds the minimum roster even when the income is short", () => {
	const expensive = {
		...opening.league,
		minimumSalary: 300_000,
		minRosterSize: 6,
	};
	expect(clubBudget({ ...opening, league: expensive }).wageCap).toEqual({
		value: 1_800_000,
		parts: { base: 900_000, leagueMinimum: 900_000 },
	});
});

it("B4: the board's limit does not stop at the league cap, which leaves out the academy", () => {
	const lck = { ...league("LCK"), distribution: 19_500_000 };
	expect(clubBudget({ ...opening, league: lck }).wageCap).toEqual({
		value: 12_000_000,
		parts: { base: 12_000_000, leagueMinimum: 0 },
	});
});

it("B4: even an odd base cannot lose more than half", () => {
	const league = { ...opening.league, distribution: 1_000_012 };
	const result = clubBudget({ ...opening, league, verdicts: [missed] });
	expect(result.transferBudget.value).toBe(187_502);
});

it("B5: carries half, rounded to even, up to one new annual budget after the cut", () => {
	for (const [unspent, carryover] of [
		[1, 0],
		[3, 2],
		[187_500, 93_750],
		[375_000, 187_500],
		[900_000, 187_500],
	] as const) {
		const result = clubBudget({ ...opening, verdicts: [missed], unspent });
		expect(result.transferBudget.parts.carryover).toBe(carryover);
		expect(result.transferBudget.value).toBe(187_500 + carryover);
		expect(result.wageCap.value).toBe(900_000);
	}
});

const dollars = fc.integer({ min: 0, max: 30_000_000 });
const share = fc.integer({ min: 0, max: SCALE });
const inputs = fc.record({
	league: fc
		.record({
			rules: fc.constantFrom(league("rift-league"), league("LCK")),
			distribution: dollars,
			transferShare: share,
			wageShare: share,
		})
		.map(({ rules, ...rates }) => ({ ...rules, ...rates })),
	leagueRank: fc.integer({ min: 1, max: 2 }),
	reputation: share,
	results: fc.record({ wins: fc.nat(150) }),
	verdicts: fc.array(fc.boolean(), { maxLength: 10 }).map((flags) =>
		flags.map((met, i) => ({
			objective: String(i),
			met,
			placement: met ? 1 : 8,
		})),
	),
	unspent: dollars,
});

it("B1-B5: identical inputs give identical whole dollars and every breakdown sums exactly", async () => {
	await fc.assert(
		fc.property(inputs, (input) => {
			const result = clubBudget(input);
			expect(clubBudget(structuredClone(input))).toEqual(result);
			for (const { value, parts } of [
				result.income,
				result.transferBudget,
				result.wageCap,
			]) {
				const amounts = Object.values(parts);
				expect(amounts.every(Number.isSafeInteger)).toBe(true);
				expect(amounts.reduce((sum, part) => sum + part, 0)).toBe(value);
			}
			const { base, objectives, carryover } = result.transferBudget.parts;
			expect(-2 * objectives).toBeLessThanOrEqual(base);
			expect(carryover).toBeLessThanOrEqual(base + objectives);
		}),
	);
});

it("B3: more income or one more met objective never lowers either limit", async () => {
	await fc.assert(
		fc.property(inputs, dollars, (input, extra) => {
			const verdicts = [...input.verdicts, missed];
			const before = clubBudget({ ...input, verdicts });
			const league = {
				...input.league,
				distribution: input.league.distribution + extra,
			};
			for (const after of [
				clubBudget({ ...input, league, verdicts }),
				clubBudget({
					...input,
					verdicts: [...input.verdicts, { ...missed, met: true }],
				}),
			]) {
				expect(after.transferBudget.value).toBeGreaterThanOrEqual(
					before.transferBudget.value,
				);
				expect(after.wageCap.value).toBeGreaterThanOrEqual(
					before.wageCap.value,
				);
			}
		}),
	);
});

it("rejects missing tariffs, fractional dollars, invalid shares and overflow", () => {
	for (const change of [
		{ leagueRank: 3 },
		{ unspent: 0.5 },
		{ unspent: -1 },
		{ league: { ...opening.league, transferShare: SCALE + 1 } },
		{ league: { ...opening.league, distribution: Number.MAX_SAFE_INTEGER } },
	])
		expect(() => clubBudget({ ...opening, ...change })).toThrow(RangeError);
});

it("P2: the cap that leaves less is the one that counts, the board's in a tie", () => {
	const board = { cap: 500, left: 200 };
	expect(countingCap(board, null)).toEqual({ by: "board", ...board });
	expect(countingCap(board, { cap: 450, left: 200 }).by).toBe("board");
	expect(countingCap(board, { cap: 450, left: 150 })).toEqual({
		by: "league",
		cap: 450,
		left: 150,
	});
	// The academy only counts for the board's, so the higher cap may leave less.
	expect(countingCap(board, { cap: 400, left: 250 }).by).toBe("board");
});
