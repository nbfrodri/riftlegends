import type { Role } from "./draft/index";
import type { StaffRole } from "./staff";

// Plan 30 §8.2: the tables of the market value, as data so the calibration
// (M2, M3) changes them without touching the rule. Dollars are whole; the
// factors are fixed point, 10,000 being 1.

type Row = readonly [level: number, dollars: number];

/** Plain numbers, not literals: calibration changes them. */
interface MarketValueTables {
	/** At least one row, in rising level. */
	readonly base: readonly [Row, ...Row[]];
	readonly limits: { readonly min: number; readonly max: number };
	readonly league: { readonly floor: number; readonly span: number };
	readonly role: Readonly<Record<Role, number>>;
	readonly form: number;
	readonly titles: {
		readonly league: number;
		readonly international: number;
		readonly max: number;
	};
	readonly staffPosition: Readonly<Record<StaffRole, number>>;
	readonly transfer: {
		readonly priceByYears: readonly [number, number, number, number];
		readonly buyoutFirstYear: number;
		readonly buyoutPerExtraYear: number;
	};
}

export const MARKET_VALUE: MarketValueTables = {
	/** Level and whole dollars; linear in between, the minimum below 50. */
	base: [
		[50, 20_000],
		[60, 80_000],
		[70, 300_000],
		[75, 550_000],
		[80, 900_000],
		[85, 1_500_000],
		[90, 2_500_000],
		[95, 4_000_000],
		[100, 6_000_000],
	],
	limits: { min: 20_000, max: 10_000_000 },
	/** The league factor: `floor + span × league level / 10,000`. */
	league: { floor: 3000, span: 7000 },
	/** 1 in every role: the level is already relative to its role. */
	role: {
		top: 10_000,
		jungle: 10_000,
		mid: 10_000,
		bot: 10_000,
		support: 10_000,
	},
	/**
	 * Each rating point over or under the median of the role and league moves
	 * the value 1 %, up to this share either way.
	 */
	form: 1500,
	/** Titles of the last two seasons, each, and their cap. */
	titles: { league: 1000, international: 1500, max: 2500 },
	/** The staff value by the position held; no age projection (plan 29, E1). */
	staffPosition: {
		headCoach: 5000,
		assistantCoach: 3000,
		analyst: 2000,
		positionalCoach: 2000,
		psychologist: 2000,
	},
	transfer: {
		/** One, two, three, or four or more seasons remaining. */
		priceByYears: [6000, 10_000, 11_500, 12_500],
		buyoutFirstYear: 12_500,
		buyoutPerExtraYear: 2500,
	},
};
