import {
	PLAYER_PERSONALITIES,
	type PlayerPersonality,
	type Role,
} from "@rift-legends/contracts";
import { type Fixed, mul, SCALE } from "../math/fixed";
import { clamp } from "../math/int";
import { int } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed, idWords } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { effectiveAge } from "./age";
import { workEthicFactors } from "./development";
import { hostsStream } from "./popularity";
import {
	type HonoursInput,
	type HonoursReason,
	honoursMultiplier,
} from "./retirement-honours";

// Plan 16, §4 (R1–R13): whether a player retires at the close of a season. A
// base by age times one multiplier per cause, in fixed point. The figures are
// starting values, to calibrate in #1696 (B1–B3, B8 and B10).

/** Last effective age of each base chance; past the last one, `OLDEST_BASE`. */
const AGE_BASE = [
	[21, 100],
	[23, 200],
	[24, 400],
	[25, 600],
	[26, 900],
	[27, 1_300],
	[28, 1_800],
	[29, 2_400],
	[30, 3_000],
	[31, 3_800],
] as const;
const OLDEST_BASE = 5_000;

/** Points over or under his league from which the level counts. */
const LEVEL_GAP = 5;
const ABOVE_LEAGUE = 5_000;
const BELOW_LEAGUE = 15_000;

/** By preseasons without a team; any more, `LONGEST_FREE`. */
const YEARS_FREE: readonly number[] = [SCALE, SCALE, 15_000, 25_000];
const LONGEST_FREE = 40_000;
/** Nobody younger retires in his first year without a team (D2). */
const FIRST_YEAR_AGE = 27;

const ETHIC_LIMITS = { min: 7_500, max: 12_500 } as const;
const STREAMING = 7_000;
const CAP = 9_500;

/** Chance from which the club hears that he thinks about it (D10). */
const WARNING_CHANCE = 2_500;
const WARNING_REASONS = 2;

/** A player as he is at the close of `season`. */
export interface RetirementInput extends HonoursInput {
	readonly role: Role;
	/** Whole years (`developmentAge`). */
	readonly age: number;
	/** Own peak shift, −2..+2 (`agePeak`). */
	readonly peak: number;
	readonly level: number;
	/** Median level of the starters of his league, or of his last one. */
	readonly leagueLevel: number;
	readonly workEthic: number;
	/** Last season of his contract; null for a free agent. */
	readonly untilSeason: number | null;
	/** Preseasons since he was left without a team (L2); 0 under contract. */
	readonly yearsFree: number;
}

type Cause =
	| {
			readonly factor:
				| "age"
				| "level"
				| "yearsFree"
				| "workEthic"
				| "streaming"
				| "firstYearFree";
	  }
	| { readonly factor: "personality"; readonly personality: PlayerPersonality }
	| { readonly factor: "honours"; readonly reason: HonoursReason };

/** What a cause adds to the chance or takes from it; a neutral one has no line. */
type RetirementLine =
	| (Cause & { readonly multiplier: Fixed; readonly points: number })
	| { readonly factor: "cap"; readonly points: number };

interface Retirement {
	readonly chance: Fixed;
	/** Their points add up to `chance`, and their multipliers give it, but the cap. */
	readonly lines: readonly RetirementLine[];
}

function ageBase(input: RetirementInput) {
	const effective = effectiveAge(input);
	return AGE_BASE.find(([through]) => effective <= through)?.[1] ?? OLDEST_BASE;
}

function levelMultiplier({ level, leagueLevel }: RetirementInput) {
	if (level - leagueLevel >= LEVEL_GAP) return ABOVE_LEAGUE;
	return leagueLevel - level >= LEVEL_GAP ? BELOW_LEAGUE : SCALE;
}

/** Every cause but the age, in the order of the breakdown. */
function multipliers(
	input: RetirementInput,
	catalog: typeof PLAYER_PERSONALITIES,
): readonly (Cause & { readonly multiplier: number })[] {
	const { personality, workEthic, yearsFree } = input;
	const free = input.untilSeason === null;
	const spared = free && yearsFree <= 1 && input.age < FIRST_YEAR_AGE;
	const streams = free && hostsStream(input.popularity);
	return [
		{ factor: "level", multiplier: levelMultiplier(input) },
		{ factor: "yearsFree", multiplier: YEARS_FREE[yearsFree] ?? LONGEST_FREE },
		{
			factor: "personality",
			personality,
			multiplier: catalog[personality].effects.retirement,
		},
		{
			factor: "workEthic",
			multiplier: clamp(
				workEthicFactors(workEthic).fall,
				ETHIC_LIMITS.min,
				ETHIC_LIMITS.max,
			),
		},
		{ factor: "honours", ...honoursMultiplier(input) },
		{ factor: "streaming", multiplier: streams ? STREAMING : SCALE },
		{ factor: "firstYearFree", multiplier: spared ? 0 : SCALE },
	];
}

/**
 * The chance that a player retires at the close of the season, with its
 * breakdown. Undefined for one under contract, who sees it out (D1).
 */
export function retirementChance(
	input: RetirementInput,
	catalog = PLAYER_PERSONALITIES,
): Retirement | undefined {
	if (input.untilSeason !== null && input.untilSeason > input.season)
		return undefined;
	const base = ageBase(input) as Fixed;
	const lines: RetirementLine[] = [
		{ factor: "age", multiplier: base, points: base },
	];
	let chance = base;
	for (const cause of multipliers(input, catalog)) {
		const multiplier = cause.multiplier as Fixed;
		if (multiplier === SCALE) continue;
		const next = mul(chance, multiplier);
		lines.push({ ...cause, multiplier, points: next - chance });
		chance = next;
	}
	if (chance <= CAP) return { chance, lines };
	lines.push({ factor: "cap", points: CAP - chance });
	return { chance: CAP as Fixed, lines };
}

/**
 * Why a player in the last year of his contract thinks about retiring, what
 * weighs the most first; undefined when he does not (R8). It draws nothing:
 * `input` holds the values he will have at the close.
 */
export function retirementWarning(
	input: RetirementInput,
): readonly RetirementLine[] | undefined {
	if (input.untilSeason === null) return undefined;
	const found = retirementChance(input);
	if (!found || found.chance < WARNING_CHANCE) return undefined;
	return found.lines
		.filter(({ points }) => points > 0)
		.sort((a, b) => b.points - a.points)
		.slice(0, WARNING_REASONS);
}

/** First seed word of each draw of the scope; the move to staff takes the next (S1). */
const RETIRES_DRAW = 0;

/** The one draw of a player looked at, against his chance (R5). */
export function retires(
	{
		careerSeed,
		season,
		player,
	}: {
		readonly careerSeed: number;
		readonly season: number;
		readonly player: string;
	},
	chance: Fixed,
): boolean {
	const seed = deriveSeed(
		careerSeed,
		SCOPES.retirement,
		season,
		RETIRES_DRAW,
		...idWords(player),
	);
	return int(createRng(seed), 0, SCALE - 1) < chance;
}
