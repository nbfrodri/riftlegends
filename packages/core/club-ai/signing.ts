import { clamp, max, min, roundHalfEven } from "../math/int";
import type { BreakdownLine } from "./decide";

// What a club weighs of a player it could sign or renew (plan 17, M1; plan 52,
// §4.1), in points of level: the breakdown reads only what the user sees of
// him. Doing without him is worth nothing, so a total above zero wants him.

/** What the club is looking for. */
export const NEEDS = {
	/** A vacancy on the last day to fill it: anyone is better than nobody. */
	lastDay: 300,
	/** Nobody plays the position: without someone the club cannot play. */
	vacancy: 30,
	/** The starter whose contract ends: letting him go leaves a vacancy. */
	renewal: 10,
	/** He would stay anyway, or plays behind someone: only he counts. */
	keep: 0,
	/** Someone plays it well below the rest of the squad. */
	weakness: 5,
} as const;

/** From here his experience counts. */
const VETERAN_AGE = 26;
/** From here a long contract is a risk: his best years are behind him. */
const LATE_AGE = 28;
/** Up to here he still has room to grow, and the longer he stays the better. */
const YOUNG_AGE = 22;

export interface SigningCase {
	readonly need: keyof typeof NEEDS;
	readonly level: number;
	/** The level he has to reach: the starter's he replaces, or the squad's. */
	readonly than: number;
	readonly age: number;
	readonly years: number;
	readonly salary: number;
	readonly fee: number;
	/** What the board allows for wages and for transfers in the season. */
	readonly wageCap: number;
	readonly transferBudget: number;
	/** Whether his club has put him up for sale. */
	readonly forSale: boolean;
}

/** Between two alike, the one whose club is ready to sell. */
const FOR_SALE_POINTS = 3;

/** What `amount` is of `limit`, up to all of it, in `points`. */
const share = (amount: number, limit: number, points: number) =>
	amount >= limit ? points : roundHalfEven(amount * points, max(1, limit));

/** What the years after the first are worth: with most players, one more. */
function lengthPoints(age: number, years: number) {
	const extra = years - 1;
	if (age <= YOUNG_AGE) return extra;
	return age < LATE_AGE ? min(extra, 1) : -extra;
}

const potentialPoints = (age: number) => 2 * clamp(YOUNG_AGE - age, 0, 4);
const experiencePoints = (age: number) => clamp(age - VETERAN_AGE, 0, 3);

/** The breakdown of signing him, without the lines that weigh nothing. */
export function signingLines(option: SigningCase): BreakdownLine[] {
	const { need, level, than, age, years } = option;
	const lines: BreakdownLine[] = [
		{ factor: "need", points: NEEDS[need] },
		{ factor: "level", points: level - than },
		{ factor: "potential", points: potentialPoints(age) },
		{ factor: "experience", points: experiencePoints(age) },
		{
			factor: "cost",
			points: -(
				share(option.salary, option.wageCap, 40) +
				share(option.fee, option.transferBudget, 10)
			),
		},
		{ factor: "forSale", points: option.forSale ? FOR_SALE_POINTS : 0 },
		{ factor: "contract", points: lengthPoints(age, years) },
	];
	return lines.filter(({ points }) => points !== 0);
}

/** What a club weighs of a substitute it could release (plan 52, K2). */
export interface PartingCase
	extends Pick<SigningCase, "level" | "than" | "age" | "transferBudget"> {
	/** This season's wage, which the club pays to end his contract. */
	readonly owed: number;
}

/**
 * The breakdown of letting him go to make room: what it loses with him counts
 * against, so the first to go is whoever is weaker, cheaper and has less left.
 */
export function partingLines(option: PartingCase): BreakdownLine[] {
	const { level, than, age, owed, transferBudget } = option;
	const lines: BreakdownLine[] = [
		{ factor: "need", points: NEEDS.vacancy },
		{ factor: "level", points: than - level },
		{ factor: "potential", points: -potentialPoints(age) },
		{ factor: "experience", points: -experiencePoints(age) },
		{ factor: "cost", points: -share(owed, transferBudget, 40) },
	];
	return lines.filter(({ points }) => points !== 0);
}

/** What it is worth to please someone who wants to leave. */
const REQUEST_POINTS = 20;

/** The breakdown of putting up for sale someone who asks to leave (R3). */
export const leavingLines = (isStarter: boolean): BreakdownLine[] => [
	{ factor: "request", points: REQUEST_POINTS },
	...(isStarter ? [{ factor: "need", points: -NEEDS.vacancy } as const] : []),
];
