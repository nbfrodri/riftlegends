import type {
	AiContent,
	Personality,
	Side,
	TeamStrategy,
} from "@rift-legends/contracts";
import { priorityOf } from "../../match/contests/objectives";
import { PIT_SIDE } from "../../match/contests/pit-side";
import { SCALE } from "../../math/fixed";

/** An objective priority: the dragon pit, or the top side's grubs, herald and baron. */
export type ObjectivePlan = Exclude<TeamStrategy["objectives"], "balanced">;

type Champion = Pick<AiContent["champions"][number], "power" | "archetypes">;

/**
 * The plan of the pits a side's half of the map favours (#363), or null when
 * they ask for both plans or none.
 */
export function sidePlan(side: Side): ObjectivePlan | null {
	const plans = new Set<ObjectivePlan>();
	for (const [pit, favoured] of Object.entries(PIT_SIDE)) {
		if (favoured?.side === side)
			plans.add(priorityOf(pit as keyof typeof PIT_SIDE));
	}
	return plans.size === 1 ? ([...plans][0] as ObjectivePlan) : null;
}

/** The plan each personality brings when its coach sets none (plan 07). */
const PERSONALITY_PLAN: Partial<Record<Personality, ObjectivePlan>> = {
	early: "dragon",
	scaling: "baron",
	"side-lane": "baron",
};

/** The team's own plan: its coach's objective priority, or its personality's. */
export function planOf(
	personality: Personality,
	objectives: TeamStrategy["objectives"] | undefined,
): ObjectivePlan | undefined {
	if (objectives && objectives !== "balanced") return objectives;
	return PERSONALITY_PLAN[personality];
}

/**
 * How well a champion fits a plan, a point per trait. The traits are the ones
 * the suggested game plan reads (`viewPlan`): early power and engage lean to
 * the dragon, mid power, poke and splitpush to the baron.
 */
export function planFit(champion: Champion, plan: ObjectivePlan): number {
	const has = (tag: Champion["archetypes"][number]) =>
		champion.archetypes.includes(tag) ? SCALE : 0;
	if (plan === "dragon")
		return (
			(champion.power === "early" ? SCALE : 0) + (has("engage") || has("dive"))
		);
	return (
		(champion.power === "mid" ? SCALE : 0) + has("poke") + has("splitpush")
	);
}

/**
 * Points of the component `sideObjectives` for a pick: its fit to the plan its
 * map side favours, unless the team's own plan is the other one.
 */
export function sideObjectivePoints(
	champion: Champion,
	side: Side,
	plan: ObjectivePlan | undefined,
): number {
	const wanted = sidePlan(side);
	if (!wanted || (plan && plan !== wanted)) return 0;
	return planFit(champion, wanted);
}
