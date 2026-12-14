import {
	type AiContent,
	type Item,
	type MatchContent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import { championKind } from "./champion-kind";
import { TANK_FRONTLINE } from "./composition/damage-profile";
import type { MatchState } from "./state";

/**
 * Simplified items (plan 08, #338): each player has a build of six generic
 * items fixed at the start of the game, and owns the first ones his gold
 * pays for. No components, no selling, no chance.
 */

type Catalog = MatchContent["rules"]["items"];
export type BuildChampion = Pick<
	AiContent["champions"][number],
	"damage" | "archetypes" | "kit" | "split"
> &
	Pick<MatchContent["champions"][number], "frontline">;
export type Lineup = Readonly<Record<Role, BuildChampion | undefined>>;

/** The main item of a role whose champion has no data. */
const ROLE_ITEM: Readonly<Record<Role, Item>> = {
	top: "fighter",
	jungle: "fighter",
	mid: "mage",
	bot: "crit",
	support: "utility",
};

/** Damage dealers: one of them answers a rival's healing. */
const DAMAGE_ITEMS = new Set<Item>(["crit", "fighter", "mage"]);

/** Share of the rival's damage of one type, in %, that asks for its resistance. */
const RESIST_FROM = 60;

/** Physical, magic and true damage of a champion in %, from its split or its type. */
function splitOf(champion: BuildChampion | undefined): readonly number[] {
	if (champion?.split) return champion.split;
	if (champion?.damage === "physical") return [100, 0, 0];
	if (champion?.damage === "mixed" || !champion) return [50, 50, 0];
	return [0, 100, 0];
}

/**
 * The main item of a magic engage (#1533), as the pros build it: tank if it
 * stands in front like a tank (Thresh), whose damage does not come from mage
 * items; utility in support (Nami, Seraphine); mage elsewhere (Orianna).
 */
function magicEngageItem(champion: BuildChampion, role: Role): Item {
	if (champion.frontline >= TANK_FRONTLINE) return "tank";
	return role === "support" ? "utility" : "mage";
}

/** The main item of a champion (O1): an engage buys by its damage (#1533). */
function mainItem(champion: BuildChampion | undefined, role: Role): Item {
	const kind = championKind(champion);
	if (!champion || !kind) return ROLE_ITEM[role];
	if (kind === "tank") return "tank";
	if (kind === "enchanter") return "utility";
	const [physical = 0, magic = 0] = splitOf(champion);
	if (magic > physical)
		return kind === "engage" ? magicEngageItem(champion, role) : "mage";
	return kind === "carry" ? "crit" : "fighter";
}

/** The resistance the rival's damage asks for, if one type has 60 % of it. */
function resistAgainst(rivals: Lineup): Item | null {
	const total = (type: number) =>
		ROLES.reduce((sum, role) => sum + (splitOf(rivals[role])[type] ?? 0), 0);
	if (total(0) >= RESIST_FROM * ROLES.length) return "armor";
	if (total(1) >= RESIST_FROM * ROLES.length) return "magicResist";
	return null;
}

/**
 * The build of each role of a team against `rivals` (O1, O2): the main item
 * of its champion, boots second and the main item again. Armor or magic
 * resist against a rival with 60 % of one type of damage, last (third for a
 * tank); one anti-heal, fourth, for the first damage dealer against a rival
 * with an enchanter: the healing the content describes.
 */
export function buildsAgainst(
	own: Lineup,
	rivals: Lineup,
): Record<Role, readonly Item[]> {
	const resist = resistAgainst(rivals);
	const healing = ROLES.some(
		(role) => championKind(rivals[role]) === "enchanter",
	);
	const mains = ROLES.map((role) => mainItem(own[role], role));
	const answer = healing
		? mains.findIndex((item) => DAMAGE_ITEMS.has(item))
		: -1;
	return Object.fromEntries(
		ROLES.map((role, index) => {
			const main = mains[index] as Item;
			const build: Item[] = [main, "boots", main, main, main, main];
			if (resist) build[main === "tank" ? 2 : 5] = resist;
			if (index === answer) build[3] = "antiHeal";
			return [role, build];
		}),
	) as unknown as Record<Role, readonly Item[]>;
}

/**
 * The builds of a team's champions against the rival's, by their ids: the
 * draft content describes each champion and the match content its frontline.
 */
export function teamBuilds(
	champions: ReadonlyMap<string, Omit<BuildChampion, "frontline">>,
	stats: MatchContent["champions"],
	own: Readonly<Record<Role, string>>,
	rivals: Readonly<Record<Role, string>>,
): Record<Role, readonly Item[]> {
	const champion = (id: string): BuildChampion | undefined => {
		const drafted = champions.get(id);
		if (!drafted) return undefined;
		const frontline = stats.find((c) => c.id === id)?.frontline;
		if (frontline === undefined)
			throw new Error(`No match data for champion ${id}`);
		return { ...drafted, frontline };
	};
	const lineup = (ids: Readonly<Record<Role, string>>) =>
		Object.fromEntries(
			ROLES.map((role) => [role, champion(ids[role])]),
		) as unknown as Lineup;
	return buildsAgainst(lineup(own), lineup(rivals));
}

/** The items of `build` that `gold` has paid for: each one once its total is reached. */
export function ownedItems(
	build: readonly Item[],
	gold: number,
	catalog: Catalog,
): readonly Item[] {
	let spent = 0;
	let owned = 0;
	for (const item of build) {
		spent += catalog[item].cost;
		if (spent > gold) break;
		owned += 1;
	}
	return build.slice(0, owned);
}

/** Ability haste of a set of items. */
export const hasteOf = (items: readonly Item[], catalog: Catalog): number =>
	items.reduce((sum, item) => sum + catalog[item].haste, 0);

/**
 * The items a player owns now: his build as far as the gold he had earned
 * when the last minute ended goes (#338), so an item never comes and goes.
 */
export const itemsIn = (
	state: MatchState,
	side: Side,
	role: Role,
): readonly Item[] =>
	ownedItems(
		state.context[side].builds[role],
		state[side].banked[ROLES.indexOf(role)] ?? 0,
		state.context.rules.items,
	);
