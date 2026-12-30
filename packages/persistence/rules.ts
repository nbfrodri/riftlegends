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

// The v10 migration (plan 08, #338): each player levels with his experience
// and buys items with his gold, so the level curve by role and the estimated
// haste curve leave the rules. Frozen like the migration.

/** Experience of a game: the table of levels 2 to 18 and its sources. */
const EXPERIENCE = {
	levels: [
		280, 660, 1140, 1720, 2400, 3180, 4060, 5040, 6120, 7300, 8580, 9960, 11440,
		13020, 14700, 16480, 18360,
	],
	farm: { top: 540, jungle: 420, mid: 500, bot: 400, support: 260 },
	kill: 55,
	assist: 25,
	objectives: { grub: 25, dragon: 100, herald: 100, baron: 300, elder: 200 },
};
/** Price and ability haste of each generic item. */
const ITEMS = {
	boots: { cost: 1100, haste: 0 },
	crit: { cost: 3100, haste: 0 },
	fighter: { cost: 3100, haste: 15 },
	mage: { cost: 3000, haste: 15 },
	tank: { cost: 2800, haste: 10 },
	utility: { cost: 2300, haste: 20 },
	armor: { cost: 2700, haste: 0 },
	magicResist: { cost: 2800, haste: 10 },
	antiHeal: { cost: 2900, haste: 0 },
};
/** What a level and an item over the rival of the same role are worth. */
const SPIKES = { level: 25, item: 50 };

const rulesSchema = z.looseObject({
	match: z.looseObject({ rules: z.looseObject({}).optional() }).optional(),
});

/** The content copy with the levels and items of #338, whatever it had. */
export function withLevelsAndItems(json: string): string {
	const copy = rulesSchema.parse(JSON.parse(json));
	const rules = copy.match?.rules;
	if (!rules) return json;
	delete rules.levelCurve;
	delete rules.ultHaste;
	rules.experience = EXPERIENCE;
	rules.items = ITEMS;
	rules.spikes = SPIKES;
	return JSON.stringify(copy);
}

// The v18 migration (plan 08, #354): when an early composition has converted
// and how it fades if it has not. Frozen like the migration.

/** The rules of the early fade, calibrated with K15. */
const EARLY_FADE = {
	earlyConvertLead: 500,
	earlyFadeFrom: 20,
	earlyFadeTo: 30,
	earlyFadePoints: 150_000,
};

/** The content copy with the early fade of #354, whatever it had. */
export function withEarlyFade(json: string): string {
	const copy = rulesSchema.parse(JSON.parse(json));
	const rules = copy.match?.rules;
	if (!rules) return json;
	Object.assign(rules, EARLY_FADE);
	return JSON.stringify(copy);
}

// The v19 migration (plan 35, #1347): how often the plays of a map happen,
// which was in the code before. Frozen like the migration.

/** The chances of the plays that this build moved to the rules. */
const PLAYS = {
	dragon: { first: 2987, later: 7133 },
	grub: { contest: 5000, split: 2400 },
	gank: {
		chance: 1100,
		skirmishing: 50,
		lanePressure: 50,
		tempo: { slow: -1000, balanced: 0, fast: 1000 },
	},
	soloKill: 1300,
	roam: 8700,
	diveTurret: 3_800_000,
	siege: { pitPriority: 1_500_000, lanePressure: 1500 },
};

/** The content copy with the chances of the plays of #1347, whatever it had. */
export function withPlayChances(json: string): string {
	const copy = rulesSchema.parse(JSON.parse(json));
	const rules = copy.match?.rules;
	if (!rules) return json;
	rules.plays = PLAYS;
	return JSON.stringify(copy);
}

// The v20 migration (plan 35, #911 and #912): what each drake type and soul
// weigh in each contest, hextech's haste and the vengeance. Frozen like the
// migration.

/** Points for each contest, in the order of the plan's table. */
const byContest = (
	lane: number,
	jungle: number,
	fight: number,
	objective: number,
	siege: number,
) => ({ lane, jungle, fight, objective, siege });

/** The drake effects, calibrated with K35 and K36. */
const DRAKE_EFFECTS = {
	dragon: {
		infernal: byContest(0, 0, 40_000, 30_000, 30_000),
		mountain: byContest(0, 0, 50_000, 0, 50_000),
		ocean: byContest(40_000, 30_000, 0, 0, 30_000),
		cloud: byContest(0, 40_000, 20_000, 40_000, 0),
		hextech: byContest(0, 0, 0, 0, 8870),
		chemtech: byContest(0, 0, 60_000, 0, 40_000),
	},
	soul: {
		infernal: byContest(0, 0, 120_000, 90_000, 90_000),
		mountain: byContest(0, 0, 150_000, 0, 150_000),
		ocean: byContest(0, 0, 100_000, 100_000, 100_000),
		cloud: byContest(0, 0, 90_000, 120_000, 90_000),
		hextech: byContest(0, 0, 150_000, 75_000, 75_000),
		chemtech: byContest(0, 0, 200_000, 0, 100_000),
	},
	hextechHaste: 5,
	hasteWorth: byContest(1420, 1584, 10_504, 4249, 469),
	vengeance: 20_000,
};

/** The content copy with the drake effects of #911 and #912, whatever it had. */
export function withDrakeEffects(json: string): string {
	const copy = rulesSchema.parse(JSON.parse(json));
	const rules = copy.match?.rules;
	if (!rules) return json;
	rules.drakes = DRAKE_EFFECTS;
	return JSON.stringify(copy);
}

// The v21 migration (plan 35, #893 and #1254): what the objectives and the
// first tower pay since patch 26.1 and how often the baron is taken. Frozen
// like the migration.

/** The killer's gold and the global one of each player. */
const OBJECTIVE_GOLD = {
	firstTower: 300,
	grub: { killer: 30, each: 0 },
	dragon: { killer: 75, each: 0 },
	herald: { killer: 100, each: 0 },
	baron: { killer: 100, each: 150 },
	elder: { killer: 100, each: 150 },
};

/** The pro chances of the baron from 20:00, 25:00 and 30:00. */
const BARON_PLAYS = {
	first: [552, 986, 1672],
	later: [0, 2145, 3382],
	afterFight: {
		first: [
			[3270, 4475, 2750],
			[5287, 6624, 3803],
			[5571, 5873, 2893],
		],
		later: [
			[0, 0, 0],
			[6786, 6061, 2152],
			[6228, 4269, 1166],
		],
		open: [5672, 3077, 769],
	},
};

/** The content copy with `change` made to its match rules, if it has any. */
function withRules(
	json: string,
	change: (rules: Record<string, unknown>) => Record<string, unknown>,
): string {
	const copy = rulesSchema.parse(JSON.parse(json));
	const rules = copy.match?.rules;
	if (!rules) return json;
	Object.assign(rules, change(rules));
	return JSON.stringify(copy);
}
const own = z.looseObject({}).optional();

/** The content copy with the objectives of #893 and #1254, whatever it had. */
export const withObjectiveRules = (json: string): string =>
	withRules(json, ({ economy, plays }) => ({
		economy: { ...own.parse(economy), ...OBJECTIVE_GOLD },
		plays: { ...own.parse(plays), baron: BARON_PLAYS },
	}));

// The v22 migration (plan 08, #540): how often a won lane ends in a kill.
// Frozen like the migration.

/** Chance, per 10,000, that a won bot lane kills: the pros' before 14:00. */
const LANE_KILL = 1570;

/** The content copy with the lane kills of #540, whatever it had. */
export const withLaneKills = (json: string): string =>
	withRules(json, ({ plays }) => ({
		plays: { ...own.parse(plays), soloKill: LANE_KILL },
	}));

// The v25 migration (plan 08, #1926): what the gold lead weighs in each kind
// of contest, from the pros, its caps, and the blue side refitted to them.
// Frozen like the migration.

const GOLD_WEIGHTS = {
	blueSide: 30_000,
	goldLeadPoints: byContest(
		10_000_000,
		10_000_000,
		57_000_000,
		61_900_000,
		49_300_000,
	),
	goldMaxPoints: byContest(
		8_000_000,
		8_000_000,
		45_600_000,
		49_520_000,
		39_440_000,
	),
};

/** The content copy with the gold weights and blue side of #1926, whatever it had. */
export const withGoldWeights = (json: string): string =>
	withRules(json, () => GOLD_WEIGHTS);

// The v26 migration (plan 35, #1982 and #1951): how often the baron is taken
// after picking off a rival, and without the share of the winner of a fight
// with the rival's base open, now the simulation's own. Frozen like the
// migration.

/** The pro chances in that minute, from 20:00, 25:00 and 30:00. */
const BARON_AFTER_PICK = {
	first: [1527, 3641, 5232],
	later: [0, 4978, 5207],
};

/** The content copy with the baron after a pick of #1982, whatever it had. */
export const withBaronAfterPick = (json: string): string =>
	withRules(json, ({ plays }) => {
		const { baron, ...others } = own.parse(plays) ?? {};
		const { afterFight, ...rest } = own.parse(baron) ?? {};
		const { open: _, ...shut } = own.parse(afterFight) ?? {};
		return {
			plays: {
				...others,
				baron: { ...rest, afterPick: BARON_AFTER_PICK, afterFight: shut },
			},
		};
	});

// The v27 migration (plans 35 and 08, #2005): how often the baron is taken is
// the simulation's own, from the pros' counts, and no longer a rule. The blue
// side is refitted with the power phases. Frozen like the migration.

const BLUE_SIDE = 20_000;

/** The content copy with the blue side of #2005 and without the chances of the baron, whatever it had. */
export const withSideAndNoBaronPlays = (json: string): string =>
	withRules(json, ({ plays }) => {
		const { baron: _, ...others } = own.parse(plays) ?? {};
		return { blueSide: BLUE_SIDE, plays: others };
	});

// The v30 migration (plan 38, #1301): the gold of patch 26.01 for the kills,
// the assists, the towers by level and the inhibitors. The rebuilt nexus tower
// loses its own: every nexus tower pays that. Frozen like the migration.

const PATCH_GOLD = {
	kill: 300,
	assist: 150,
	/** What a kill pays more per level of the victim over the sixth. */
	killLevel: { after: 6, gold: 10 },
	/** Outer with its plates, inner, inhibitor's and nexus. */
	tower: [850, 125, 125, 250],
	inhibitor: 50,
};

/** The content copy with the gold of #1301, whatever it had. */
export const withPatchGold = (json: string): string =>
	withRules(json, ({ economy }) => {
		const { rebuiltNexusTower: _, ...rest } = own.parse(economy) ?? {};
		return { economy: { ...rest, ...PATCH_GOLD } };
	});

// The v31 migration (plan 38, #2186): the inner and the inhibitor's towers pay
// their five plates too, and the blue side that balances it. Frozen like the
// migration.

const INNER_PLATES = {
	/** Each of the three in a lane with its plates, and nexus. */
	tower: [850, 725, 725, 250],
	blueSide: 20_000,
};

/** The content copy with the plates of the deeper towers and the blue side of #2186, whatever it had. */
export const withInnerPlates = (json: string): string =>
	withRules(json, ({ economy }) => ({
		blueSide: INNER_PLATES.blueSide,
		economy: { ...own.parse(economy), tower: INNER_PLATES.tower },
	}));
