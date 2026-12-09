import type { AiContent, Role } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts/roles";
import type { MatchSetup } from "../state";

type Champion = AiContent["champions"][number];
type Traits = Partial<
	Pick<Champion, "archetypes" | "kit" | "ccKinds" | "power">
>;
/** What each role's champion brings to a plan; the rest are plain carries. */
export type IdentityTemplate = Readonly<Partial<Record<Role, Traits>>>;

/**
 * One team per identity of plan 08, each the only plan it fills: the least
 * the detector asks for, on plain mid-game carries with known, empty kits.
 */
export const TEMPLATES = {
	none: {},
	siege: {
		mid: { archetypes: ["poke"], kit: ["siege"] },
		bot: { archetypes: ["poke", "carry"] },
		support: { archetypes: ["poke"] },
	},
	collapse: {
		top: { archetypes: ["engage"] },
		jungle: { archetypes: ["engage"] },
		mid: { kit: ["aoe"] },
	},
	/** One protector. */
	backline: {
		top: { archetypes: ["tank"] },
		support: { archetypes: ["peel"] },
	},
	/** Two protectors. */
	backlineGuarded: {
		top: { archetypes: ["tank"] },
		jungle: { kit: ["disengage"] },
		support: { archetypes: ["peel"] },
	},
	dive: {
		top: { archetypes: ["dive"] },
		jungle: { archetypes: ["dive"] },
		mid: { archetypes: ["skirmish"] },
	},
	sidelanes: {
		top: { archetypes: ["splitpush"] },
		mid: { kit: ["duel"] },
		support: { kit: ["disengage"] },
	},
	ambush: {
		top: { archetypes: ["pick"] },
		support: { ccKinds: ["targeted"] },
	},
	earlyTempo: {
		top: { power: "early" },
		jungle: { power: "early", kit: ["invade"] },
		mid: { power: "early" },
	},
	lateScaling: {
		mid: { power: "late" },
		bot: { power: "late" },
		support: { archetypes: ["peel"] },
	},
} as const satisfies Record<string, IdentityTemplate>;

/**
 * `setup` with each side's champions shaped by its template. Damage is even
 * physical and magic and nobody has crowd control, so the damage profile and
 * the lockdown stay out of the way of the identities.
 */
export function withIdentities(
	setup: MatchSetup,
	blue: IdentityTemplate,
	red: IdentityTemplate,
): MatchSetup {
	const shaped = new Map<string, Traits>();
	for (const [lineup, template] of [
		[setup.blue, blue],
		[setup.red, red],
	] as const) {
		for (const role of ROLES) {
			shaped.set(lineup.roles[role], template[role] ?? {});
		}
	}
	return {
		...setup,
		draft: {
			...setup.draft,
			champions: setup.draft.champions.map((c) => {
				const traits = shaped.get(c.id);
				return traits
					? {
							...c,
							archetypes: ["carry"],
							kit: [],
							ccKinds: [],
							power: "mid",
							split: [50, 50, 0],
							...traits,
						}
					: c;
			}),
		},
		match: {
			...setup.match,
			champions: setup.match.champions.map((c) =>
				shaped.has(c.id) ? { ...c, cc: 0 } : c,
			),
		},
	};
}
