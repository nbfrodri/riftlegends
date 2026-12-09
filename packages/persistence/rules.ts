// The v4 migration of a career's content copy (#904, #883): the match rules of
// a copy saved before them get what the match reads since. Frozen like the
// migration: it does not read the packaged rules, which later builds may
// change.
import { z } from "zod";

/** Seconds a nexus tower takes to rebuild (#883). */
const NEXUS_TOWER_RESPAWN = 180;
/** Gold to each player for a rebuilt nexus tower: a nexus turret's (#904). */
const REBUILT_NEXUS_TOWER = 250;
/** The herald is up from its first second for 4:45, once (#904). */
const HERALD_UP = 285;

/** What the migration reads of the copy; every other field is kept as it is. */
const copySchema = z.looseObject({
	match: z
		.looseObject({
			rules: z
				.looseObject({
					objectives: z.looseObject({
						herald: z.looseObject({
							first: z.number(),
							respawn: z.number().optional(),
							despawn: z.number().optional(),
						}),
					}),
					nexusTowerRespawn: z.number().optional(),
					economy: z.looseObject({
						rebuiltNexusTower: z.number().optional(),
					}),
				})
				.optional(),
		})
		.optional(),
});

/** The content copy with the rules of #904, if it lacks them. */
export function withRebuildingNexusTowers(json: string): string {
	const copy = copySchema.parse(JSON.parse(json));
	const rules = copy.match?.rules;
	if (!rules) return json;
	const { herald } = rules.objectives;
	if (
		rules.nexusTowerRespawn !== undefined &&
		rules.economy.rebuiltNexusTower !== undefined &&
		herald.despawn !== undefined &&
		herald.respawn === undefined
	)
		return json;
	const { respawn: _, ...kept } = herald;
	rules.objectives.herald = {
		...kept,
		despawn: herald.despawn ?? herald.first + HERALD_UP,
	};
	rules.nexusTowerRespawn ??= NEXUS_TOWER_RESPAWN;
	rules.economy.rebuiltNexusTower ??= REBUILT_NEXUS_TOWER;
	return JSON.stringify(copy);
}

// The v5 migration (plan 38, #1115): what the rules of this build changed for
// the pace of patch 26.01: the gold of the farm, the towers and the
// inhibitors, how much the gold lead weighs and how often a win by one player
// is pressed. Frozen like the migration.

/** Farm gold of a team per minute (decision 5 of plan 38: always the new one). */
const PASSIVE = 1520;
/** What every tower pays its team, calibrated with K16. */
const TOWER = 850;
/** What an inhibitor pays its team. */
const INHIBITOR = 1300;
/** Chance, per 10,000, that a window won by one player is pressed. */
const COMMIT_BY_ONE = 8500;
/** Points the gold lead is worth at most, and for a full one. */
const GOLD_LEAD_POINTS = 10_000_000;
const GOLD_MAX_POINTS = 8_000_000;

const structurePaceSchema = z.looseObject({
	match: z
		.looseObject({
			rules: z
				.looseObject({
					economy: z.looseObject({ passive: z.number() }),
					conversion: z.looseObject({ commit: z.array(z.number()) }),
				})
				.optional(),
		})
		.optional(),
});

/** The content copy with the rules of #1115, whatever it had. */
export function withStructurePace(json: string): string {
	const copy = structurePaceSchema.parse(JSON.parse(json));
	const rules = copy.match?.rules;
	if (!rules) return json;
	rules.economy.passive = PASSIVE;
	rules.economy.tower = TOWER;
	rules.economy.inhibitor = INHIBITOR;
	rules.conversion.commit[0] = COMMIT_BY_ONE;
	rules.goldLeadPoints = GOLD_LEAD_POINTS;
	rules.goldMaxPoints = GOLD_MAX_POINTS;
	return JSON.stringify(copy);
}

// The v8 migration (plan 38, #1133): an inhibitor pays what this build says.
// The games the closing rules of #1133 end earlier leave the winner a smaller
// lead, and the gold of an inhibitor is what puts it back in K16. Frozen like
// the migration.

/** What an inhibitor pays its team. */
const INHIBITOR_GOLD = 1400;

const inhibitorGoldSchema = z.looseObject({
	match: z
		.looseObject({
			rules: z
				.looseObject({
					economy: z.looseObject({ inhibitor: z.number().optional() }),
				})
				.optional(),
		})
		.optional(),
});

/** The content copy with the inhibitor gold of #1133, whatever it had. */
export function withInhibitorGold(json: string): string {
	const copy = inhibitorGoldSchema.parse(JSON.parse(json));
	const rules = copy.match?.rules;
	if (!rules) return json;
	rules.economy.inhibitor = INHIBITOR_GOLD;
	return JSON.stringify(copy);
}

// The v9 migration (plan 35, #905): the elder comes six minutes after the
// soul, so it has no time of its own and the rules of a copy lose it. Its
// respawn stays as the copy had it. Frozen like the migration.

const elderSchema = z.looseObject({
	match: z
		.looseObject({
			rules: z
				.looseObject({
					objectives: z.looseObject({
						elder: z.looseObject({ first: z.number().optional() }),
					}),
				})
				.optional(),
		})
		.optional(),
});

/** The content copy with the elder of #905, if it has a time of its own. */
export function withElderAfterSoul(json: string): string {
	const copy = elderSchema.parse(JSON.parse(json));
	const rules = copy.match?.rules;
	if (!rules || rules.objectives.elder.first === undefined) return json;
	const { first: _, ...kept } = rules.objectives.elder;
	rules.objectives.elder = kept;
	return JSON.stringify(copy);
}

// The v10 migration (plan 39 §9, #1192): a nexus tower takes seconds of its
// own, the same at any minute: 8, from the pro line of the nexus (26 s from
// the last inhibitor to the nexus, 10 of them for the nexus). Frozen like the
// migration.

/** Seconds a whole nexus tower takes (plan 39 §9). */
const NEXUS_TOWER_SECONDS = 8;

const nexusTowerSchema = z.looseObject({
	match: z
		.looseObject({
			rules: z
				.looseObject({
					conversion: z.looseObject({
						cost: z.looseObject({ nexusTower: z.number().optional() }),
					}),
				})
				.optional(),
		})
		.optional(),
});

/** The content copy with the nexus tower of #1192, if it lacks it. */
export function withNexusTowerSeconds(json: string): string {
	const copy = nexusTowerSchema.parse(JSON.parse(json));
	const rules = copy.match?.rules;
	if (!rules || rules.conversion.cost.nexusTower !== undefined) return json;
	rules.conversion.cost.nexusTower = NEXUS_TOWER_SECONDS;
	return JSON.stringify(copy);
}
