import type { MatchContent } from "@rift-legends/contracts";
import { div, type Fixed, mul, SCALE } from "../../math";
import { clamp } from "../../math/int";
import type { MatchCause } from "../cause-keys";
import type { MatchState } from "../state";

type UsefulGoldRules = Pick<
	MatchContent["rules"],
	"fullBuildGold" | "goldOverflow"
>;
type GoldRules = UsefulGoldRules &
	Pick<MatchContent["rules"], "goldLeadPoints" | "goldMaxPoints">;

/**
 * Gold that still helps a player: all of it up to the full build, and only the
 * overflow share of what is above (plan 08, G3).
 */
export function usefulGold(gold: number, rules: UsefulGoldRules): number {
	if (gold <= rules.fullBuildGold) return gold;
	const over = gold - rules.fullBuildGold;
	// `over * overflow` is exact in a double; round half to even like `mul`.
	const scaled = over * rules.goldOverflow;
	const whole = (scaled - (scaled % SCALE)) / SCALE;
	const rest = scaled % SCALE;
	const counted =
		rest * 2 > SCALE || (rest * 2 === SCALE && whole % 2 === 1)
			? whole + 1
			: whole;
	return rules.fullBuildGold + counted;
}

/**
 * Lead of `own` over `rival` in useful gold, per 10,000 of what both have
 * (one entry per player); 0 while nobody has any (plan 08, G2).
 */
export function relativeLead(
	own: readonly number[],
	rival: readonly number[],
	rules: UsefulGoldRules,
): Fixed {
	const useful = (team: readonly number[]) =>
		team.reduce((sum, gold) => sum + usefulGold(gold, rules), 0);
	const ownGold = useful(own);
	const rivalGold = useful(rival);
	const total = ownGold + rivalGold;
	if (total === 0) return 0 as Fixed;
	return div((ownGold - rivalGold) as Fixed, total as Fixed);
}

/**
 * Points of edge for blue from the gold of both teams (one entry per player).
 * The lead is relative to the useful gold of both sides, so it weighs more
 * early and little once the players are complete (plan 08, G2), and it weighs
 * by the kind of contest as much as with the pros (#1926).
 */
export function goldLead(
	blue: readonly number[],
	red: readonly number[],
	rules: GoldRules,
	contest: keyof GoldRules["goldLeadPoints"],
): number {
	const cap = rules.goldMaxPoints[contest];
	return clamp(
		mul(relativeLead(blue, red, rules), rules.goldLeadPoints[contest] as Fixed),
		-cap,
		cap,
	);
}

/**
 * What a gold lead weighs until 15:00 and until 20:00, per 10,000 of what it
 * weighs later (#1301): the pros' slope in each span over the one of
 * `goldLeadPoints`, which #1926 measured from 15:00 on. The pipeline measures
 * them again in `pro-gold.json`, from 5:00 on, the first mark of gold; here the
 * first weight counts from 0:00. The lane and the jungle weigh the same all
 * game, as the pros' lone kills do.
 */
const EARLY_WEIGHT = {
	fight: { until15: 4370, until20: 5820 },
	siege: { until15: 5250, until20: 6450 },
	objective: { until15: 3940, until20: 8010 },
} as const;

/** The share of its later weight that a gold lead has in `contest` in `minute`, counted from 1. */
function weightIn(
	contest: keyof GoldRules["goldLeadPoints"],
	minute: number,
): Fixed {
	if (contest === "lane" || contest === "jungle" || minute > 20)
		return SCALE as Fixed;
	const { until15, until20 } = EARLY_WEIGHT[contest];
	return (minute > 15 ? until20 : until15) as Fixed;
}

/** The gold of both teams in a contest, seen from blue: `goldLead` by the minute and by `weight`, per 10,000 of the usual (#2069). */
export function goldCauses(
	{ blue, red, context, minute }: MatchState,
	contest: keyof GoldRules["goldLeadPoints"],
	weight: number = SCALE,
): readonly MatchCause[] {
	const lead = goldLead(blue.paid, red.paid, context.rules, contest);
	const points = mul(
		mul(lead as Fixed, weightIn(contest, minute)),
		weight as Fixed,
	);
	return points === 0 ? [] : [{ key: "gold", points }];
}
