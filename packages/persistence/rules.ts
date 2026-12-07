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

// The v5 migration (plan 38, #1115): the gold of the farm, the towers and the
// inhibitors of this build. Frozen like the migration.

/** Farm gold of a team per minute (decision 5 of plan 38: always the new one). */
const PASSIVE = 1500;
/** What every tower pays its team, calibrated with K16. */
const TOWER = 1000;
/** What an inhibitor pays its team. */
const INHIBITOR = 2000;

const goldSchema = z.looseObject({
	match: z
		.looseObject({
			rules: z
				.looseObject({ economy: z.looseObject({ passive: z.number() }) })
				.optional(),
		})
		.optional(),
});

/** The content copy with the gold of #1115, whatever it had. */
export function withTowerGold(json: string): string {
	const copy = goldSchema.parse(JSON.parse(json));
	const economy = copy.match?.rules?.economy;
	if (!economy) return json;
	economy.passive = PASSIVE;
	economy.tower = TOWER;
	economy.inhibitor = INHIBITOR;
	return JSON.stringify(copy);
}
