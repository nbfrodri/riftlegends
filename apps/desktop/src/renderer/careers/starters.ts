import { ROLES, type Role } from "@rift-legends/contracts";

/** The five of a club that play, from Top to Support. */
export const startersOf = <
	Player extends { readonly role: Role; readonly sub: boolean },
>(
	players: readonly Player[] = [],
) =>
	ROLES.flatMap(
		(role) =>
			players.find((player) => player.role === role && !player.sub) ?? [],
	);
