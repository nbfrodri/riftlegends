import type { ManagerProfile } from "@rift-legends/contracts";
import { roundHalfEven } from "../math/int";
import { weightOf } from "./profiles";

// One decision function for the user and the AI (plan 52, §4.1; #1758): each
// option of a management decision comes with the breakdown the user sees,
// and a club of the AI takes the one with most points once its manager's
// profile weighs them. Nothing here knows which club is the user's (F2).

/** What a line of a management decision's breakdown measures. */
export const DECISION_FACTORS = [
	/** A gap of the squad or the staff that the option fills. */
	"need",
	/** The current level it brings. */
	"level",
	/** Room to grow: youth, regens. */
	"potential",
	/** Veterans and their years. */
	"experience",
	/** The money it spends, in negative points. */
	"cost",
	/** How long it binds the club. */
	"contract",
] as const;
export type DecisionFactor = (typeof DECISION_FACTORS)[number];

/**
 * The limits that rule an option out for anyone (plan 52, F3): the transfer
 * budget, the salary cap, the import slots, the squad size and the window.
 */
export const LIMITS = ["budget", "cap", "slots", "squad", "window"] as const;
type Limit = (typeof LIMITS)[number];

interface BreakdownLine {
	readonly factor: DecisionFactor;
	/** Integer points, negative against the option. */
	readonly points: number;
}

/** An option as the user's screen gives it: its breakdown and its limits. */
export interface DecisionOption {
	readonly id: string;
	readonly lines: readonly BreakdownLine[];
	/** The limits it would break; empty when it can be taken. */
	readonly blocked: readonly Limit[];
}

/** An option weighed: the profile's line, if it changes anything, and the total. */
export interface ScoredOption extends DecisionOption {
	readonly profile?: {
		readonly profile: ManagerProfile;
		readonly points: number;
	};
	readonly total: number;
}

function score(option: DecisionOption, profile: ManagerProfile): ScoredOption {
	let plain = 0;
	let total = 0;
	for (const { factor, points } of option.lines) {
		plain += points;
		total += roundHalfEven(points * weightOf(profile, factor), 100);
	}
	const points = total - plain;
	return points === 0
		? { ...option, total }
		: { ...option, profile: { profile, points }, total };
}

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Every option with its breakdown, the most points first and ties by id. With
 * the Steady profile, the default, it is the order the user's screen shows.
 */
export const rankOptions = (
	options: readonly DecisionOption[],
	profile: ManagerProfile = "steady",
): ScoredOption[] =>
	options
		.map((option) => score(option, profile))
		.sort((a, b) => b.total - a.total || byId(a.id, b.id));

/**
 * What a club of the AI with a manager of `profile` chooses: the first option
 * within every limit, or none (F3).
 */
export const decide = (
	options: readonly DecisionOption[],
	profile: ManagerProfile,
): ScoredOption | null =>
	rankOptions(options, profile).find(({ blocked }) => !blocked.length) ?? null;
