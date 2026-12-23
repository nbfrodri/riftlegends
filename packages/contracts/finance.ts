import { z } from "zod";
import { defineFacts } from "./facts";
import { competitionId, playerId, staffId, teamId } from "./ids";
import { ROLES } from "./roles";

/** Annual salaries, buyouts and league limits in whole US dollars. */
export const money = z.int().nonnegative();
export type Money = z.output<typeof money>;

/**
 * The most a salary or a buyout can be, for signings and offers alike. A value
 * is at most 10 million (`MARKET_VALUE.limits`), so a buyout of five more
 * years stays under 30 million. A thousand million leaves a wide margin for
 * what a user offers, and the wages of nine million people still add up
 * exactly.
 */
export const MAX_CONTRACT_MONEY = 1_000_000_000;
const contractMoney = money.max(MAX_CONTRACT_MONEY);

const agreedTerms = {
	salary: contractMoney,
	untilSeason: z.int().positive(),
	buyout: contractMoney.exactOptional(),
};
/** What a fact tells of a contract signed in the career: nothing estimated. */
export const signedContract = z.strictObject(agreedTerms);

function contractTerms(currentSeason: number) {
	return {
		...agreedTerms,
		untilSeason: agreedTerms.untilSeason.min(currentSeason),
		estimated: z.array(z.enum(["salary", "untilSeason", "buyout"])),
	};
}

export function playerContract(currentSeason: number) {
	return z.strictObject({ player: playerId, ...contractTerms(currentSeason) });
}

export function staffContract(currentSeason: number) {
	return z.strictObject({ staff: staffId, ...contractTerms(currentSeason) });
}

/**
 * The contracts of a saved career (#1613), one per person. A finished one
 * stays as it was signed until something ends it.
 */
export const savedContracts = z
	.array(z.union([playerContract(1), staffContract(1)]))
	.refine((contracts) => {
		const people = contracts.map((contract) =>
			"player" in contract ? contract.player : contract.staff,
		);
		return new Set<string>(people).size === people.length;
	});

export type PlayerContract = z.output<ReturnType<typeof playerContract>>;
export type StaffContract = z.output<ReturnType<typeof staffContract>>;

/** Plan 17: the fee actually paid, independent of the asking price. */
export const marketFacts = defineFacts({
	"market.transferred": {
		player: playerId,
		from: teamId,
		to: teamId,
		fee: money,
	},
});

export const leagueRules = z
	.strictObject({
		league: competitionId,
		minimumSalary: money,
		salaryCap: money.exactOptional(),
		minRosterSize: z.int().min(ROLES.length),
		maxRosterSize: z.int().positive(),
		importSlots: z.int().nonnegative(),
		/** Whoever starts the career in one of these leagues is a resident here. */
		residentFrom: z.array(competitionId),
		rosterLockDays: z.int().nonnegative().default(3),
		estimated: z.array(
			z.enum([
				"minimumSalary",
				"salaryCap",
				"minRosterSize",
				"maxRosterSize",
				"importSlots",
				"residentFrom",
			]),
		),
	})
	.refine((rules) => rules.minRosterSize <= rules.maxRosterSize, {
		path: ["maxRosterSize"],
	})
	.refine((rules) => rules.importSlots <= rules.maxRosterSize, {
		path: ["importSlots"],
	})
	.refine(
		({ salaryCap, minimumSalary, minRosterSize }) =>
			salaryCap === undefined || minimumSalary * minRosterSize <= salaryCap,
		{ path: ["salaryCap"] },
	)
	.refine((rules) => rules.residentFrom.includes(rules.league), {
		path: ["residentFrom"],
	});

export type LeagueRules = z.output<typeof leagueRules>;

/** Units of 1/10,000. */
const share = z.int().min(0).max(10_000);

/** What the clubs of a league earn and how they spend it (plan 30 §3). */
export const leagueFinances = z
	.strictObject({
		league: competitionId,
		distribution: money,
		prizePerWin: money,
		/** Best seed first. Sponsorship is the amount at full reputation. */
		bySeed: z.array(z.strictObject({ sponsorship: money, fans: money })).min(1),
		/** Yearly salary as a share of the market value. */
		salaryShare: share,
		/** Shares of the club's yearly income. */
		transferShare: share,
		wageShare: share,
		estimated: z.array(
			z.enum([
				"distribution",
				"prizePerWin",
				"bySeed",
				"salaryShare",
				"transferShare",
				"wageShare",
			]),
		),
	})
	.refine((row) => row.transferShare + row.wageShare <= 10_000, {
		path: ["transferShare"],
	});

export type LeagueFinances = z.output<typeof leagueFinances>;
