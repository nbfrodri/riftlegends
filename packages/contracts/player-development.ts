import type { Role } from "./draft/index";
import type { PlayerAttribute } from "./draft/player-attributes";

/** Work ethic modulates development but does not age (plan 16, §4). */
export const AGE_GROUPS = {
	mechanics: ["mechanics", "skirmishing", "aggression", "farming"],
	laning: ["lanes", "lanePressure", "positioning", "waves", "teamfight"],
	reading: [
		"macro",
		"vision",
		"anticipation",
		"objectiveControl",
		"matchupKnowledge",
		"roaming",
		"versatility",
	],
	veterancy: [
		"experience",
		"composure",
		"resilience",
		"consistency",
		"shotcalling",
		"communication",
		"focus",
		"teamwork",
	],
} as const satisfies Record<
	string,
	readonly Exclude<PlayerAttribute, "workEthic">[]
>;

type AgeGroup = keyof typeof AGE_GROUPS;

export const AGE_ROLE_SHIFT = {
	top: 0,
	jungle: 0,
	mid: 0,
	bot: 0,
	support: 1,
} as const satisfies Record<Role, number>;

// Inclusive upper age, then annual changes in hundredths of an attribute point.
const curves = [
	[18, 200, 200, 250, 250],
	[20, 100, 150, 200, 250],
	[21, 0, 0, 200, 200],
	[23, 0, 0, 100, 200],
	[24, -50, 0, 0, 150],
	[25, -100, 0, 0, 150],
	[26, -100, -100, 0, 50],
	[27, -150, -100, 0, 50],
	[28, -150, -100, 0, 50],
	[29, -200, -100, -50, 50],
	[30, -200, -150, -50, 50],
	[31, -200, -150, -50, 0],
] as const;

/** Effective age is age minus personal peak shift and role shift. */
export function ageChanges(effectiveAge: number): Record<AgeGroup, number> {
	for (const [through, mechanics, laning, reading, veterancy] of curves) {
		if (effectiveAge <= through)
			return { mechanics, laning, reading, veterancy };
	}
	return { mechanics: -200, laning: -150, reading: -100, veterancy: 0 };
}
