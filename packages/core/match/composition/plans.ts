import type { Side } from "@rift-legends/contracts";
import { SCALE } from "../../math";
import { abs, idiv, roundHalfEven } from "../../math/int";
import { PHASES, type Phase } from "../profile";
import type { CrossingSide } from "./crossings";
import type { IdentityId } from "./identities";

// The game plans of plan 08 (Ampliación 23-11, #355): what each identity goes
// for and what it avoids. The plays, their rates and who wins them are those
// of plan 45; a plan only moves how often its team starts each one.

/** The plays a plan looks for or avoids. */
export const PLAYS = [
	/** Sieges before a living objective. */
	"poke",
	/** The rest of the sieges. */
	"sidePressure",
	/** Pushes of the top and bot lanes. */
	"sidePush",
	/** Pushes of the mid lane. */
	"midPush",
	/** Fights with no objective up. */
	"fight",
	/** Fights with an objective up. */
	"objectiveFight",
	/** Who starts a fight when there is one: it never moves who wins it. */
	"engage",
	/** How many hunts there are, for both teams: never whose they are (#2022). */
	"hunt",
	"dive",
	"gank",
	"invade",
	/** Grubs, dragons, heralds, barons and elders contested without a fight. */
	"pit",
] as const;
export type Play = (typeof PLAYS)[number];

/** Weight of each play by phase, per 10,000 of a team without a plan. */
export type GamePlan = Readonly<Record<Play, Readonly<Record<Phase, number>>>>;

/** Weights in percent before 14:00, from 14:00 through 25:59 and from 26:00. */
type Row = readonly [early: number, mid: number, late: number];
const always = (weight: number): Row => [weight, weight, weight];
/** The fights before 14:00 are the lanes' skirmishes: no plan of five moves them. */
const from14 = (weight: number): Row => [100, weight, weight];

/**
 * What each identity goes for (over 100) and avoids (under 100). Balance
 * constants, set with K10 and so that the pro drafts keep each play's rate
 * (`plans.test.ts`). A play it does not list stays as it is.
 */
const TABLE: Readonly<Record<IdentityId, Partial<Record<Play, Row>>>> = {
	siege: {
		poke: always(140),
		fight: from14(85),
		objectiveFight: from14(85),
		engage: from14(60),
	},
	collapse: {
		fight: from14(108),
		objectiveFight: from14(112),
		engage: from14(170),
		poke: always(75),
		sidePressure: always(92),
	},
	backline: {
		engage: from14(110),
		poke: always(125),
		hunt: always(70),
		dive: always(90),
		sidePush: always(75),
		midPush: always(130),
	},
	dive: {
		dive: always(150),
		poke: always(80),
	},
	ambush: {
		hunt: always(130),
		fight: from14(93),
		objectiveFight: from14(90),
		engage: from14(80),
	},
	sidelanes: {
		sidePressure: always(130),
		sidePush: always(170),
		midPush: always(50),
		fight: from14(85),
		objectiveFight: from14(85),
		engage: from14(60),
	},
	earlyTempo: {
		gank: always(130),
		invade: always(150),
		pit: [140, 100, 100],
	},
	lateScaling: {
		gank: always(80),
		invade: always(60),
		fight: [100, 95, 110],
		objectiveFight: [100, 95, 115],
		engage: [100, 70, 120],
		pit: [30, 95, 115],
	},
};

/** The identities of a team with their share, in percent, as in the crossings. */
function shares({
	primary,
	secondary,
}: Pick<CrossingSide, "primary" | "secondary">): readonly [
	IdentityId,
	number,
][] {
	if (primary === null) return [];
	if (secondary === null) return [[primary, 100]];
	return [
		[primary, 75],
		[secondary, 25],
	];
}

/** The plan of a team from its identities; without one, 10,000 everywhere. */
export function gamePlan(
	team: Pick<CrossingSide, "primary" | "secondary">,
): GamePlan {
	const mine = shares(team);
	const weight = (play: Play, phase: 0 | 1 | 2) =>
		mine.reduce(
			(sum, [id, share]) =>
				sum + share * ((TABLE[id][play]?.[phase] ?? 100) - 100),
			SCALE,
		);
	return Object.fromEntries(
		PLAYS.map((play) => [
			play,
			{ early: weight(play, 0), mid: weight(play, 1), late: weight(play, 2) },
		]),
	) as unknown as GamePlan;
}

/**
 * How much the plans move the rate of a play, per 10,000: each side starts
 * half of the plays of a neutral game, so each moves its half.
 */
export const jointWeight = (blue: number, red: number) => idiv(blue + red, 2);

/**
 * Chance, per 10,000, that blue imposes a play it would impose `chance` of
 * the time without plans: the odds, times the ratio of the weights.
 */
export function imposed(chance: number, blue: number, red: number) {
	const ours = chance * blue;
	const theirs = (SCALE - chance) * red;
	return roundHalfEven(ours * SCALE, ours + theirs);
}

/** Points of an edge that multiply the odds by e, before the edge's scale. */
const ODDS_POINTS = 2_580_645;

/**
 * What a weight adds to its side's edge in a play, so that the odds of
 * starting it move as the weights: 2(w − 1)/(w + 1) is ln(w) within 4 %
 * from 0.5 to 2, and 11 % short at 0.3, without a logarithm at run time.
 */
export const planPoints = (weight: number) =>
	idiv(2 * ODDS_POINTS * (weight - SCALE), weight + SCALE);

/** One play a plan moves, in percent over a team without a plan, and when. */
interface PlanPlay {
	readonly play: Play;
	readonly when: "always" | "from14" | Phase;
	readonly percent: number;
}

/** Less than this, in percent, is no news to a manager. */
const TOLD = 5;

/** What a plan goes for and avoids, strongest first, to tell the player. */
export function planPlays(plan: GamePlan): PlanPlay[] {
	const percent = (play: Play, phase: Phase) =>
		idiv(plan[play][phase] - SCALE, 100);
	return PLAYS.flatMap((play): PlanPlay[] => {
		const [early, mid, late] = PHASES.map((phase) => percent(play, phase)) as [
			number,
			number,
			number,
		];
		if (mid === late && (early === mid || early === 0))
			return [
				{ play, when: early === mid ? "always" : "from14", percent: mid },
			];
		return PHASES.map((phase) => ({
			play,
			when: phase,
			percent: percent(play, phase),
		}));
	})
		.filter(({ percent }) => abs(percent) >= TOLD)
		.sort((a, b) => abs(b.percent) - abs(a.percent));
}

export type Plans = Readonly<Record<Side, GamePlan>>;
