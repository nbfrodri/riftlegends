/** Twenty-five ratings from 0 to 100, five per area, in the order of plan 34. */
export const PLAYER_ATTRIBUTES = [
	"lanes",
	"farming",
	"waves",
	"lanePressure",
	"matchupKnowledge",
	"macro",
	"roaming",
	"vision",
	"anticipation",
	"objectiveControl",
	"teamfight",
	"mechanics",
	"positioning",
	"aggression",
	"skirmishing",
	"composure",
	"resilience",
	"experience",
	"consistency",
	"focus",
	"shotcalling",
	"communication",
	"versatility",
	"workEthic",
	"teamwork",
] as const;

export type PlayerAttribute = (typeof PLAYER_ATTRIBUTES)[number];

/**
 * Attributes that matter little for a role, so the UI dims them. A display
 * hint only: the simulation does not read it. Roles as in `ROLES`.
 */
export const LOW_RELEVANCE: Record<
	"top" | "jungle" | "mid" | "bot" | "support",
	readonly PlayerAttribute[]
> = {
	top: ["roaming"],
	jungle: ["waves", "lanePressure", "matchupKnowledge"],
	mid: [],
	bot: ["roaming"],
	support: ["farming", "waves"],
};
