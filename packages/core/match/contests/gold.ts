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

/** The gold of both teams in a contest, seen from blue: `goldLead` by `weight`, per 10,000 of the usual (#2069). */
export function goldCauses(
	{ blue, red, context }: MatchState,
	contest: keyof GoldRules["goldLeadPoints"],
	weight: number = SCALE,
): readonly MatchCause[] {
	const lead = goldLead(blue.paid, red.paid, context.rules, contest);
	const points = mul(lead as Fixed, weight as Fixed);
	return points === 0 ? [] : [{ key: "gold", points }];
}
