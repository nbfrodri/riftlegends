import type { Role } from "./draft/index";
import type { PlayerAttribute } from "./draft/player-attributes";

export const LEVEL_STRETCH = { numerator: 13, denominator: 10 } as const;

const roleFocus: Record<Role, readonly PlayerAttribute[]> = {
	top: [
		"lanes",
		"waves",
		"farming",
		"teamfight",
		"positioning",
		"composure",
		"matchupKnowledge",
	],
	jungle: [
		"macro",
		"objectiveControl",
		"roaming",
		"anticipation",
		"vision",
		"shotcalling",
		"skirmishing",
	],
	mid: [
		"lanes",
		"mechanics",
		"roaming",
		"teamfight",
		"waves",
		"positioning",
		"lanePressure",
	],
	bot: [
		"farming",
		"mechanics",
		"positioning",
		"teamfight",
		"aggression",
		"lanes",
	],
	support: [
		"vision",
		"roaming",
		"communication",
		"shotcalling",
		"anticipation",
		"objectiveControl",
		"teamwork",
	],
};

const focusWeight = 3;

export function levelWeight(role: Role, attribute: PlayerAttribute) {
	return roleFocus[role].includes(attribute) ? focusWeight : 1;
}
