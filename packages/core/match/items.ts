import type {
	AiContent,
	Item,
	MatchContent,
	Role,
} from "@rift-legends/contracts";

/**
 * Simplified items (plan 08, #338): each player has a build of six generic
 * items fixed at the start of the game, and owns the first ones his gold
 * pays for. No components, no selling, no chance.
 */

type Catalog = MatchContent["rules"]["items"];
export type BuildChampion = Pick<
	AiContent["champions"][number],
	"damage" | "archetypes" | "kit" | "split"
>;
export type Lineup = Readonly<Record<Role, BuildChampion | undefined>>;

/** The build of each role of a team against `rivals`. */
export function teamBuilds(
	_own: Lineup,
	_rivals: Lineup,
): Record<Role, readonly Item[]> {
	return { top: [], jungle: [], mid: [], bot: [], support: [] };
}

/** The items of `build` that `gold` has paid for: each one once its total is reached. */
export function ownedItems(
	_build: readonly Item[],
	_gold: number,
	_catalog: Catalog,
): readonly Item[] {
	return [];
}

/** Ability haste of a set of items. */
export function hasteOf(_items: readonly Item[], _catalog: Catalog): number {
	return -1;
}
