import { z } from "zod";
import { defineFacts } from "./facts";
import { competitionId, playerId, staffId, teamId } from "./ids";
import { ROLES } from "./roles";

/** Annual salaries, buyouts and league limits in whole US dollars. */
export const money = z.int().nonnegative();
export type Money = z.output<typeof money>;

const agreedTerms = {
	salary: money,
	untilSeason: z.int().positive(),
	buyout: money.exactOptional(),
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
		rosterLockDays: z.int().nonnegative().default(3),
		estimated: z.array(
			z.enum([
				"minimumSalary",
				"salaryCap",
				"minRosterSize",
				"maxRosterSize",
				"importSlots",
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
	);

export type LeagueRules = z.output<typeof leagueRules>;
