import { PLAYER_STATS, type PlayerStatKey } from "@rift-legends/contracts";

// How the screens show the pro stats of plan 42 (§3.4, §3.7): the groups of
// the card and the leaders, the radar axes and each figure in its unit.

export type StatGroup = "lane" | "economy" | "fights" | "vision";

/** The stats a screen names: solo kills per game only goes in a tooltip. */
export type ShownStat = Exclude<PlayerStatKey, "soloKillsPerGame">;

/**
 * The stats each screen shows, by group. Six at most per group, so the
 * leaders fit beside the career's sidebar at 1280×720; solo kills per game
 * only goes in the tooltip of the total.
 */
export const STAT_GROUPS = [
	["lane", ["gd10", "csd10", "xpd10", "gd15", "csd15", "xpd15"]],
	[
		"economy",
		["gpm", "cspm", "goldShare", "dpm", "damageShare", "damageTakenShare"],
	],
	[
		"fights",
		["kda", "killParticipation", "deathShare", "soloKills", "firstBloodRate"],
	],
	["vision", ["vspm", "wpm", "wcpm", "cwpm"]],
] as const satisfies readonly (readonly [
	StatGroup,
	readonly PlayerStatKey[],
])[];

export type RadarAxis =
	| "lane"
	| "farming"
	| "damage"
	| "participation"
	| "survival"
	| "vision";

/** The six percentile axes of the stat radar, by the user (P5). */
export const STAT_RADAR_AXES = [
	["lane", "gd15"],
	["farming", "cspm"],
	["damage", "dpm"],
	["participation", "killParticipation"],
	["survival", "deathShare"],
	["vision", "vspm"],
] as const satisfies readonly (readonly [RadarAxis, ShownStat])[];

/** The lane differences, the only figures with a sign (§3.7). */
const SIGNED = new Set<PlayerStatKey>([
	"gd10",
	"csd10",
	"xpd10",
	"gd15",
	"csd15",
	"xpd15",
]);

/** What the simulation estimates in a career season (P1, P2; plan 42, §7). */
export const ESTIMATED_IN_CAREER = new Set<PlayerStatKey>([
	"damageTakenShare",
	"wpm",
	"wcpm",
	"cwpm",
]);

/** The stats of Riot's timelines, which the LPL's games lack (§3.5). */
export const TIMELINE_STATS = new Set<PlayerStatKey>([
	...SIGNED,
	"damageTakenShare",
	"soloKills",
	"soloKillsPerGame",
	"firstBloodRate",
	"wpm",
	"wcpm",
	"cwpm",
]);

const formats = new Map<string, Intl.NumberFormat>();

/** One number format per language and stat shape, built once. */
function formatOf(locale: string, stat: PlayerStatKey) {
	const { scale } = PLAYER_STATS[stat];
	const key = `${locale}|${scale}|${SIGNED.has(stat)}`;
	let format = formats.get(key);
	if (!format) {
		const digits = scale === 10_000 ? 1 : Math.log10(scale);
		format = new Intl.NumberFormat(locale, {
			...(scale === 10_000 && { style: "percent" }),
			minimumFractionDigits: digits,
			maximumFractionDigits: digits,
			...(SIGNED.has(stat) && { signDisplay: "exceptZero" }),
		});
		formats.set(key, format);
	}
	return format;
}

/** A stat's integer figure in its unit, or a dash when there is none. */
export function formatStat(
	stat: PlayerStatKey,
	value: number | null,
	locale: string,
): string {
	if (value === null) return "—";
	return formatOf(locale, stat).format(value / PLAYER_STATS[stat].scale);
}
