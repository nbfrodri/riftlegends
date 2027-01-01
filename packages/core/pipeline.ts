// What `tools/data-pipeline` uses from the core when it runs under plain node.
// Node cannot load the extensionless `index.ts` or the modules that import
// through it, so this entry lists only modules that load as they are. A guard
// keeps the pipeline from importing anything else (see `pipeline-checks.ts`).
export { tournamentOf } from "./career/tournament.ts";
export {
	buildDoubleElim,
	buildSingleElim,
} from "./competition/bracket.ts";
export { resolveBracket } from "./competition/bracket-state.ts";
export { sourcesOf, stageKey } from "./competition/stage-model.ts";
export { default as coreRules } from "./content/rules.json" with {
	// Stryker disable next-line StringLiteral: import attributes require a literal.
	type: "json",
};
export { killerWeights } from "./match/calibration/killer-weights.ts";
export {
	CHAMPION_KINDS,
	type ChampionKind,
	championKind,
} from "./match/champion-kinds.ts";
export {
	detectIdentities,
	type IdentityChampion,
	type IdentityPick,
} from "./match/composition/identities.ts";
export { respawnTime } from "./match/death-timer.ts";
export { spreeBounty } from "./match/spree.ts";
export {
	SMALL_SAMPLE,
	shareOf,
	TIER_QUOTAS,
	type Tier,
	tierCounts,
	tiersInOrder,
} from "./meta/tiers.ts";
export { currentVersion } from "./players/current-version.ts";
