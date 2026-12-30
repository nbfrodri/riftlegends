import type { Role } from "./draft/index";
import type { StaffRole } from "./staff";

// Plan 30 §8.2: the tables of the market value, as data so the calibration
// (M2, M3) changes them without touching the rule. Dollars are whole; the
// factors are fixed point, 10,000 being 1.

type Row = readonly [level: number, dollars: number];

interface LeagueFactor {
	readonly factor: number;
	/** No published wages or transfers of the league back the factor. */
	readonly estimated: boolean;
}

/** Plain numbers, not literals: calibration changes them. */
interface MarketValueTables {
	/** At least one row, in rising level. */
	readonly base: readonly [Row, ...Row[]];
	readonly limits: { readonly min: number; readonly max: number };
	/** By league id; a league without a row has no value. */
	readonly league: Readonly<Record<string, LeagueFactor>>;
	readonly role: Readonly<Record<Role, number>>;
	readonly form: number;
	readonly titles: {
		readonly league: number;
		readonly international: number;
		readonly max: number;
	};
	readonly awards: { readonly leagueMvp: number; readonly allPro1: number };
	readonly staffPosition: Readonly<Record<StaffRole, number>>;
	readonly transfer: {
		readonly priceByYears: readonly [number, number, number, number];
		readonly buyoutFirstYear: number;
		readonly buyoutPerExtraYear: number;
	};
}

/** A second division pays a quarter of its top league (plan 53 §4.4). */
const secondDivision = (top: number): LeagueFactor => ({
	factor: top / 4,
	estimated: true,
});

const EAST = 10_000;
const WEST = 9000;
/**
 * The ceiling plan 30 §8.2 sets for the leagues under the western ones. LCP
 * and CBLOL share it: no published figure tells what they pay apart, and the
 * level of their players already separates their values.
 */
const REST = 6000;

/**
 * What each league pays, fixed through the career: it does not follow the
 * strength of its teams. Leagues of the same tier share the factor.
 */
const LEAGUE_FACTORS: MarketValueTables["league"] = {
	LCK: { factor: EAST, estimated: true },
	LPL: { factor: EAST, estimated: true },
	LEC: { factor: WEST, estimated: false },
	LCS: { factor: WEST, estimated: false },
	LCP: { factor: REST, estimated: true },
	CBLOL: { factor: REST, estimated: true },
	"LCK CL": secondDivision(EAST),
	LFL: secondDivision(WEST),
	LES: secondDivision(WEST),
	PRM: secondDivision(WEST),
	TCL: secondDivision(WEST),
	NACL: secondDivision(WEST),
	LRN: secondDivision(WEST),
	CD: secondDivision(REST),
	LRS: secondDivision(REST),
	VCS: secondDivision(REST),
	LJL: secondDivision(REST),
	PCS: secondDivision(REST),
	/** The only league of the fictional content. */
	"rift-league": { factor: EAST, estimated: false },
};

export const MARKET_VALUE: MarketValueTables = {
	/** Level and whole dollars; linear in between, the first row below 50. */
	base: [
		[50, 22_000],
		[60, 88_000],
		[70, 330_000],
		[75, 605_000],
		[80, 990_000],
		[85, 1_650_000],
		[90, 2_750_000],
		[95, 4_400_000],
		[100, 6_600_000],
	],
	limits: { min: 20_000, max: 10_000_000 },
	league: LEAGUE_FACTORS,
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
	/** Titles of the last two seasons, each, and the cap they share with awards. */
	titles: { league: 1000, international: 1500, max: 2500 },
	/** Awards of the last two seasons, each: a league's MVP and its best team. */
	awards: { leagueMvp: 1000, allPro1: 500 },
	/** The staff value by the position held; no age projection (plan 29, E1). */
	staffPosition: {
		headCoach: 5000,
		assistantCoach: 3000,
		analyst: 2000,
		positionalCoach: 2000,
		psychologist: 2000,
		sportingDirector: 4000,
	},
	transfer: {
		/** One, two, three, or four or more seasons remaining. */
		priceByYears: [6000, 10_000, 11_500, 12_500],
		buyoutFirstYear: 12_500,
		buyoutPerExtraYear: 2500,
	},
};
