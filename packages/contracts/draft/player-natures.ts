import type { ROLES } from "../roles";
import type { ARCHETYPES } from "./ai";

/**
 * How a player plays, not how well (plan 40): an innate trait, fixed for the
 * whole career. In the catalog order of plan 40 §3, which breaks ties.
 */
export const PLAYER_NATURES = [
	"star",
	"weakside",
	"aggressive",
	"calculated",
	"playmaker",
	"scaling",
	"protector",
	"teamfighter",
	"specialist",
	"versatile",
] as const;

export type PlayerNature = (typeof PLAYER_NATURES)[number];

type Role = (typeof ROLES)[number];

interface NatureRule {
	/** Roles where the pro data tells players apart on its axis (D7). */
	readonly roles: readonly Role[];
	/** Natures a player never has together with this one (D2). */
	readonly opposites: readonly PlayerNature[];
}

const LANERS: readonly Role[] = ["top", "jungle", "mid", "bot"];
const RISK_ROLES: readonly Role[] = ["jungle", "mid", "bot", "support"];

export const NATURE_RULES: Readonly<Record<PlayerNature, NatureRule>> = {
	star: { roles: LANERS, opposites: ["weakside"] },
	weakside: { roles: LANERS, opposites: ["star"] },
	aggressive: { roles: RISK_ROLES, opposites: ["calculated"] },
	calculated: { roles: RISK_ROLES, opposites: ["aggressive"] },
	// Plays or farm outside support; in support, engage or protection.
	playmaker: {
		roles: ["top", "bot", "support"],
		opposites: ["scaling", "protector"],
	},
	scaling: { roles: ["top", "bot"], opposites: ["playmaker"] },
	protector: { roles: ["support"], opposites: ["playmaker"] },
	teamfighter: {
		roles: ["top", "jungle", "mid", "bot", "support"],
		opposites: [],
	},
	specialist: { roles: ["top", "mid"], opposites: ["versatile"] },
	versatile: { roles: ["top", "mid"], opposites: ["specialist"] },
};

/** Champion kinds (archetypes or kit) that play for plays. */
const PLAY_KINDS: ReadonlySet<string> = new Set([
	"engage",
	"pick",
	"hook",
	"dive",
]);
/** Champion kinds that protect. */
const PEEL_KINDS: ReadonlySet<string> = new Set(["peel", "enchanter"]);

/** What a champion lets a support do: look for plays, protect, both or neither. */
export function championSides(
	champion:
		| {
				readonly archetypes: readonly (typeof ARCHETYPES)[number][];
				readonly kit?: readonly string[] | undefined;
		  }
		| undefined,
) {
	const kinds: string[] = [
		...(champion?.archetypes ?? []),
		...(champion?.kit ?? []),
	];
	return {
		plays: kinds.some((kind) => PLAY_KINDS.has(kind)),
		protects: kinds.some((kind) => PEEL_KINDS.has(kind)),
	};
}

/** Why a role's player cannot have this primary and secondary, if they cannot. */
export function natureProblem(
	role: Role,
	primary: PlayerNature,
	secondary: PlayerNature | undefined,
): string | undefined {
	for (const nature of [primary, secondary]) {
		if (nature && !NATURE_RULES[nature].roles.includes(role))
			return `${nature} does not exist for a ${role}`;
	}
	if (secondary === primary) return "the secondary repeats the primary";
	if (secondary && NATURE_RULES[primary].opposites.includes(secondary))
		return `${secondary} is the opposite of ${primary}`;
	return undefined;
}
