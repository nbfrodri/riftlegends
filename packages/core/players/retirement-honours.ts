import type { PlayerPersonality } from "@rift-legends/contracts";
import { type Fixed, mul, SCALE, sub } from "../math/fixed";
import { max } from "../math/int";
import { type Honour, type Honours, honourPoints } from "./popularity";

// Plan 16, §4 (R9–R13, D11): how what he has won changes the chance that a
// player retires, by his personality. Starting values, to calibrate in #1696.

export type HonoursReason =
	| "keepsCompeting"
	| "titlesWithClub"
	| "slightlyHeld"
	| "atTheTop"
	| "popularity";

/** How his honours, or his popularity, hold a player back (D11). */
interface HonoursRule {
	readonly counts: "all" | "withClub" | "popularity";
	/** Share taken off by each point. */
	readonly perPoint: number;
	readonly floor: number;
	readonly reason: HonoursReason;
	/** Multiplies the rest at the close of a season with a big title. */
	readonly atTheTop?: number;
}

const COMPETES: HonoursRule = {
	counts: "all",
	perPoint: 300,
	floor: 5_000,
	reason: "keepsCompeting",
};
const SETTLED: HonoursRule = {
	counts: "all",
	perPoint: 100,
	floor: 8_000,
	reason: "slightlyHeld",
	atTheTop: 12_500,
};
const HONOURS_RULES: Readonly<Record<PlayerPersonality, HonoursRule>> = {
	competitor: COMPETES,
	ambitious: COMPETES,
	loyal: {
		counts: "withClub",
		perPoint: 300,
		floor: 5_000,
		reason: "titlesWithClub",
	},
	balanced: SETTLED,
	homebody: SETTLED,
	mercenary: {
		counts: "popularity",
		perPoint: 100,
		floor: 6_000,
		reason: "popularity",
	},
};

export interface CareerHonour extends Honour {
	readonly year: number;
	/** Won with his club, or with his last one: the caller knows which it is. */
	readonly withClub: boolean;
}

/** What the rule reads of a player at the close of `season`. */
export interface HonoursInput extends Honours<CareerHonour> {
	readonly personality: PlayerPersonality;
	readonly season: number;
	/** Points of `popularity`. */
	readonly popularity: Fixed;
}

const hasBigTitle = ({ titles, season }: HonoursInput) =>
	titles.some(({ event, year }) => event !== "league" && year === season);

function countedPoints(
	counts: HonoursRule["counts"],
	{ titles, lostFinals, popularity }: HonoursInput,
) {
	if (counts === "popularity") return popularity;
	if (counts === "all") return honourPoints({ titles, lostFinals });
	return honourPoints({
		titles: titles.filter(({ withClub }) => withClub),
		lostFinals: lostFinals.filter(({ withClub }) => withClub),
	});
}

export function honoursMultiplier(input: HonoursInput) {
	const { counts, perPoint, floor, reason, atTheTop } =
		HONOURS_RULES[input.personality];
	const taken = mul(countedPoints(counts, input), perPoint as Fixed);
	const held = max(floor, sub(SCALE as Fixed, taken)) as Fixed;
	return atTheTop !== undefined && hasBigTitle(input)
		? { multiplier: mul(held, atTheTop as Fixed), reason: "atTheTop" as const }
		: { multiplier: held, reason };
}
