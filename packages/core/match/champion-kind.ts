import type { AiContent, Role } from "@rift-legends/contracts";
import { roundHalfEven } from "../math/int";

/**
 * What a champion does in a game, for its kills and damage (plan 08, #326):
 * one kind per champion, the first that fits in this order.
 */
export const CHAMPION_KINDS = [
	"enchanter",
	"tank",
	"carry",
	"engage",
	"mage",
	"assassin",
] as const;
export type ChampionKind = (typeof CHAMPION_KINDS)[number];

type Champion = Pick<
	AiContent["champions"][number],
	"damage" | "archetypes" | "kit"
>;

/** The kind of a champion, or `null` when there is no champion data. */
export function championKind(
	champion: Champion | undefined,
): ChampionKind | null {
	if (!champion) return null;
	const has = (archetype: Champion["archetypes"][number]) =>
		champion.archetypes.includes(archetype);
	if (champion.damage === "utility" || champion.kit?.includes("enchanter"))
		return "enchanter";
	if (has("tank")) return "tank";
	if (has("carry") || has("hypercarry")) return "carry";
	if (has("engage")) return "engage";
	if (champion.damage === "magic") return "mage";
	return "assassin";
}

interface ProCell {
	/** Pro lines of the role with a champion of the kind. */
	readonly lines: number;
	/** Mean share of the team's kills and damage, per 10,000. */
	readonly kill: number;
	readonly damage: number;
}

/** Pro mean share of the team's kills and damage by role, per 10,000 (plan 08). */
const ROLE_PRO: Readonly<Record<Role, Omit<ProCell, "lines">>> = {
	top: { kill: 1827, damage: 2256 },
	jungle: { kill: 2263, damage: 1672 },
	mid: { kill: 2491, damage: 2470 },
	bot: { kill: 2905, damage: 2812 },
	support: { kill: 514, damage: 790 },
};

const cell = (lines: number, kill: number, damage: number): ProCell => ({
	lines,
	kill,
	damage,
});

/**
 * Pro kill and damage shares by role and champion kind (plan 08, #326):
 * Leaguepedia, the 4,756 lines per role of six leagues in 2026.
 */
export const PRO_BY_KIND: Readonly<
	Record<Role, Readonly<Record<ChampionKind, ProCell>>>
> = {
	top: {
		enchanter: cell(0, 0, 0),
		tank: cell(1160, 1354, 1853),
		carry: cell(188, 2377, 2376),
		engage: cell(1157, 1865, 2498),
		mage: cell(251, 2218, 2546),
		assassin: cell(2000, 1978, 2302),
	},
	jungle: {
		enchanter: cell(0, 0, 0),
		tank: cell(1197, 1732, 1618),
		carry: cell(15, 3342, 1561),
		engage: cell(995, 2249, 1478),
		mage: cell(31, 2448, 1971),
		assassin: cell(2518, 2513, 1771),
	},
	mid: {
		enchanter: cell(0, 0, 0),
		tank: cell(212, 1477, 1938),
		carry: cell(1551, 2440, 2559),
		engage: cell(731, 2175, 2493),
		mage: cell(1993, 2782, 2477),
		assassin: cell(269, 2284, 2254),
	},
	bot: {
		enchanter: cell(40, 2188, 2691),
		tank: cell(4, 1639, 1851),
		carry: cell(4612, 2917, 2822),
		engage: cell(10, 1281, 2038),
		mage: cell(84, 2836, 2451),
		assassin: cell(6, 2804, 2781),
	},
	support: {
		enchanter: cell(1172, 354, 668),
		tank: cell(1463, 406, 616),
		carry: cell(2, 1667, 1379),
		engage: cell(1050, 678, 1018),
		mage: cell(928, 589, 925),
		assassin: cell(141, 1231, 1018),
	},
};

/**
 * Fewer pro lines than this and the cell keeps the role's mean. One line's
 * share varies by up to 16.9 pp (kills) and 6.4 pp (damage), so at 100 lines
 * the cell's mean has a standard error of at most 1.7 and 0.64 pp: under half
 * the 3.5 and 2 pp bands. The smallest kept cell has 141 lines and the largest
 * dropped one 84 (bot mage, 1.8 pp), so any cutoff from 85 to 141 keeps the
 * same cells.
 */
const MIN_LINES = 100;

const proOf = (role: Role, kind: ChampionKind | null) => {
	const own = kind ? PRO_BY_KIND[role][kind] : null;
	return own && own.lines >= MIN_LINES ? own : ROLE_PRO[role];
};

/**
 * How much more often than its role a champion scores, in thousandths: the
 * pro kill share of its kind over its role's (top tank 741, support assassin
 * 2,395). 1,000 without a kind or enough pro lines.
 */
export const killFactor = (role: Role, kind: ChampionKind | null): number =>
	roundHalfEven(proOf(role, kind).kill * 1000, ROLE_PRO[role].kill);

/** The pro kill share of a role and kind, per 10,000. */
export const killShareOf = (role: Role, kind: ChampionKind | null): number =>
	proOf(role, kind).kill;

/** Pro assists per team kill of each role, per 10,000 (plan 08, K47). */
const ROLE_ASSISTS: Readonly<Record<Role, number>> = {
	top: 3357,
	jungle: 4932,
	mid: 4010,
	bot: 3640,
	support: 6885,
};

/**
 * Pro assists per team kill by role and kind, per 10,000 (plan 08, K47,
 * #1132): the same lines as `PRO_BY_KIND`, only its cells with 100 or more.
 */
const PRO_ASSISTS: Readonly<
	Record<Role, Readonly<Partial<Record<ChampionKind, number>>>>
> = {
	top: { tank: 3860, carry: 2986, engage: 3568, mage: 3009, assassin: 3023 },
	jungle: { tank: 6011, engage: 4546, assassin: 4576 },
	mid: { tank: 5194, carry: 3866, engage: 4793, mage: 3714, assassin: 3966 },
	bot: { carry: 3627 },
	support: {
		enchanter: 7422,
		tank: 6687,
		engage: 6776,
		mage: 6962,
		assassin: 4820,
	},
};

/** The pro assists per team kill of a role and kind, per 10,000. */
export const assistShareOf = (role: Role, kind: ChampionKind | null): number =>
	(kind ? PRO_ASSISTS[role][kind] : undefined) ?? ROLE_ASSISTS[role];

/** The pro damage share of a role and kind, per 10,000. */
export const damageShareOf = (role: Role, kind: ChampionKind | null): number =>
	proOf(role, kind).damage;
