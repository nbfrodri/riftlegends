import type { MarketAppraisal, StaffRole } from "@rift-legends/contracts";
import { MARKET_VALUE } from "@rift-legends/contracts";
import { SCALE } from "../math/fixed";
import { roundHalfEven } from "../math/int";
import { leagueFactor } from "./factors";

// Plan 30, U6: why someone is worth what they are, in steps of one to three.
// Each comes from what the user already sees of them, never from the value, so
// it says nothing of where in the range that is. Being at one of the limits
// would give the value away: it is never told.

type Reason = MarketAppraisal["reasons"][number];
type Step = Pick<Reason, "effect" | "weight">;

/** From each figure on, its step; below the last one, the lowest. */
type Steps = readonly (readonly [from: number, step: Step])[];

const up = (weight: number): Step => ({ effect: "up", weight });
const down = (weight: number): Step => ({ effect: "down", weight });

const LEVELS: Steps = [
	[85, up(3)],
	[80, up(2)],
	[75, up(1)],
	[70, down(1)],
	[46, down(2)],
];
/** By the factor of the league, and by the one of the post. */
const LEAGUES: Steps = [
	[SCALE, up(3)],
	[8000, up(2)],
	[5000, down(1)],
];
const POSTS: Steps = [
	[5000, up(2)],
	[3000, down(1)],
	[2000, down(2)],
];

const stepOf = (steps: Steps, figure: number) =>
	steps.find(([from]) => figure >= from)?.[1] ?? down(3);

/** Shares of the value under this one hardly count. */
const LEAST_SHARE = 200;

/** What a part adds or takes, as a share of what it changes. */
function shareStep(share: number): Step | null {
	const size = share < 0 ? -share : share;
	if (size < LEAST_SHARE) return null;
	const weight = size < 1000 ? 1 : size < 3000 ? 2 : 3;
	return share > 0 ? up(weight) : down(weight);
}

const levelReason = (level: number): Reason => ({
	part: "level",
	...stepOf(LEVELS, level),
});
const leagueReason = (league: string): Reason => ({
	part: "league",
	...stepOf(LEAGUES, leagueFactor(league)),
});

/**
 * Of a player: `base` and `age` are parts of his value; `titles` and `awards`,
 * the shares of it that what he won lately adds.
 */
export function playerReasons(player: {
	readonly level: number;
	readonly league: string;
	readonly base: number;
	readonly age: number;
	readonly titles: number;
	readonly awards: number;
}): readonly Reason[] {
	const reasonOf = (part: Reason["part"], share: number): Reason[] => {
		const step = shareStep(share);
		return step ? [{ part, ...step }] : [];
	};
	return [
		levelReason(player.level),
		...reasonOf("age", roundHalfEven(player.age * SCALE, player.base)),
		leagueReason(player.league),
		...reasonOf("titles", player.titles),
		...reasonOf("awards", player.awards),
	];
}

/** Of the staff: the level is the one in `post`, held or known for. */
export const staffReasons = ({
	level,
	league,
	post,
}: {
	readonly level: number;
	readonly league: string;
	readonly post: StaffRole;
}): readonly Reason[] => [
	levelReason(level),
	{ part: "post", ...stepOf(POSTS, MARKET_VALUE.staffPosition[post]) },
	leagueReason(league),
];
