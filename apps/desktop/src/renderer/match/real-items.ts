import type { Item, Role } from "@rift-legends/contracts";
import {
	type RealItemBuilds,
	realItemBuildsSchema,
} from "@rift-legends/contracts/real-item-builds";
import published from "../../../../../packages/core/content/real/item-builds.json";

/** The lists of `item-builds.json` that choose a real item (plan 46). */
export type ItemBuilds = Pick<
	RealItemBuilds,
	"items" | "champions" | "builds" | "kinds" | "roles"
>;

/** The published builds (#1526), checked against their contract. */
export const realItemBuilds: ItemBuilds = realItemBuildsSchema.parse(published);

export function realItemsFor(
	build: readonly Item[],
	_champion: string,
	_role: Role,
	_builds: ItemBuilds,
): (number | null)[] {
	return build.map(() => null);
}
