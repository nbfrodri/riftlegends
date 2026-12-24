import type { AiContent, Role } from "@rift-legends/contracts";
import { fictionalContent } from "./content";

type Champion = AiContent["champions"][number];

/** What tells a champion of a crossing scenario from the rest. */
export interface Shape {
	readonly id: string;
	readonly role: Role;
	/** Another lane it plays. */
	readonly flex?: Role;
	readonly archetypes: Champion["archetypes"];
	readonly kit?: Champion["kit"];
}

/**
 * Content where only the identities tell the champions apart: same tier and
 * damage, a lane or two each, and no matchups, synergies or player pools.
 */
export function shapedContent(shapes: readonly Shape[]): AiContent {
	return {
		...fictionalContent,
		champions: shapes.map(({ id, role, flex, archetypes, kit = [] }) => ({
			id,
			name: id,
			positions: [role, flex]
				.filter((lane) => lane !== undefined)
				.map((lane) => ({ role: lane, tier: "A" })),
			damage: "utility",
			archetypes,
			kit,
			ccKinds: [],
			power: "mid",
		})),
		matchups: [],
		synergies: [],
		players: fictionalContent.players.map((player) => ({
			...player,
			mains: [],
			secondary: [],
			weak: [],
		})),
	};
}
