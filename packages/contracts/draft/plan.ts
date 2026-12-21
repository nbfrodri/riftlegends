import { z } from "zod";
import { position } from "../envelope";

export const teamStrategy = z.strictObject({
	tempo: z.enum(["slow", "balanced", "fast"]),
	objectives: z.enum(["dragon", "balanced", "baron"]),
	risk: z.enum(["safe", "balanced", "risky"]),
});

export type TeamStrategy = z.infer<typeof teamStrategy>;

/** What `match.plan` answers for the only human team after both role assignments. */
const phase = z.enum(["early", "mid", "late"]);

/** What a team's composition goes for and avoids in the game (plan 08, #355). */
const compositionPlan = z.strictObject({
	/** Its primary and secondary identity; none for a team without one. */
	identities: z.array(z.string().min(1).max(64)).max(2),
	/** Each play it moves, in percent over a team without a plan, strongest first. */
	plays: z.array(
		z.strictObject({
			play: z.string().min(1).max(64),
			when: z.union([z.literal(["always", "from14"]), phase]),
			percent: z.int(),
		}),
	),
});

export type CompositionPlan = z.infer<typeof compositionPlan>;

export const matchPlan = z.strictObject({
	game: position,
	team: z.string().min(1).max(64),
	strategy: teamStrategy,
	/** Fixed-point contributions to the lever named by each key's prefix; only those matching the lever's chosen direction, strongest first. */
	causes: z.array(
		z.strictObject({ key: z.string().min(1).max(64), points: z.int() }),
	),
	/** What both compositions go for: their picks are public. */
	compositions: z.strictObject({
		own: compositionPlan,
		rival: compositionPlan,
	}),
});

export type MatchPlan = z.infer<typeof matchPlan>;
