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

/** The champion's list in the role, then its kind's, then the role's, without repeats. */
function candidatesFor(
	champion: string,
	role: Role,
	builds: ItemBuilds,
): number[] {
	const kind = builds.champions.find(
		(entry) => entry.champion === champion,
	)?.kind;
	if (kind === undefined) return [];
	const lists = [
		builds.builds.find(
			(list) => list.champion === champion && list.role === role,
		),
		builds.kinds.find((list) => list.kind === kind && list.role === role),
		builds.roles.find((list) => list.role === role),
	];
	return [...new Set(lists.flatMap((list) => list?.items ?? []))];
}

/**
 * The real item drawn in each slot of a player's build (plan 46 §3.2), or
 * null where that slot stays generic. Slots fill left to right with the first
 * unused candidate of their category, so buying the next item never changes
 * the ones already drawn. Only drawing: it is never saved, and a champion
 * outside the real catalog (fictional content) stays generic.
 */
export function realItemsFor(
	build: readonly Item[],
	champion: string,
	role: Role,
	builds: ItemBuilds,
): (number | null)[] {
	const candidates = candidatesFor(champion, role, builds);
	const categories = new Map(
		builds.items.map(({ id, categories }) => [id, categories]),
	);
	const used = new Set<number>();
	return build.map((category) => {
		const id = candidates.find(
			(candidate) =>
				!used.has(candidate) && categories.get(candidate)?.includes(category),
		);
		if (id === undefined) return null;
		used.add(id);
		return id;
	});
}
