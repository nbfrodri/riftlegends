import {
	type MatchContent,
	ROLES,
	type Role,
	type Side,
	type Spell,
} from "@rift-legends/contracts";
import type { MatchCause } from "./cause-keys";
import { playerPoints, type Weights } from "./presence";
import type { Contest } from "./profile";
import type { Lane, MatchState } from "./state";

/**
 * Summoner spells as contest resources (plan 08, #374), with the ultimate's
 * mechanism (#339): a spell ready helps its side in the contests it is for,
 * and goes on cooldown after a contest it counted in, win or lose. The
 * cooldown is a second of the game in the player's state; nothing ticks.
 */

type SpellPair = readonly [Spell, Spell];

/** The two spells of a player: his champion's usual pair in the role, or the role's. */
export function spellsOf(
	rules: MatchContent["rules"],
	champion:
		| { readonly spells?: Partial<Record<Role, SpellPair>> | undefined }
		| undefined,
	role: Role,
): SpellPair {
	return champion?.spells?.[role] ?? rules.summoners[role];
}

/** The pair of each role of a lineup, as `spellsOf` assigns it. */
export function spellPairs(
	match: MatchContent,
	roles: Readonly<Record<Role, string>>,
): Record<Role, SpellPair> {
	const byId = new Map(match.champions.map((c) => [c.id, c]));
	return Object.fromEntries(
		ROLES.map((role) => [
			role,
			spellsOf(match.rules, byId.get(roles[role]), role),
		]),
	) as Record<Role, SpellPair>;
}

/** What a player's champion is for the spells of the rival, fixed for the game. */
export interface SpellThreat {
	/** A `dive` or `engage` champion: Exhaust answers him. */
	readonly diver: boolean;
	/** Kinds of hard crowd control of the kit: Cleanse answers two or more. */
	readonly cc: readonly string[];
}

function spellThreat(
	champion:
		| {
				readonly archetypes: readonly string[];
				readonly ccKinds?: readonly string[] | undefined;
		  }
		| undefined,
): SpellThreat {
	return {
		diver:
			(champion?.archetypes.includes("dive") ||
				champion?.archetypes.includes("engage")) ??
			false,
		cc: champion?.ccKinds ?? [],
	};
}

type ThreatSource = Parameters<typeof spellThreat>[0];

/** The threat of each role of a lineup, from its champions. */
export const spellThreats = (
	champions: ReadonlyMap<string, NonNullable<ThreatSource>>,
	roles: Readonly<Record<Role, string>>,
) =>
	Object.fromEntries(
		ROLES.map((role) => [role, spellThreat(champions.get(roles[role]))]),
	) as Record<Role, SpellThreat>;

/** Where a spell can turn a contest; a gank is the `jungle` contest. */
const HELPS: Readonly<Record<Spell, readonly Contest[]>> = {
	flash: ["jungle", "fight"],
	teleport: ["objective", "fight"],
	ignite: ["lane", "jungle"],
	exhaust: ["jungle", "fight"],
	heal: ["lane", "fight"],
	barrier: ["lane", "fight"],
	cleanse: ["fight"],
	// Always up with the jungler: the steal of #508 already plays it.
	smite: [],
	// No play of the simulation uses it yet.
	ghost: [],
};

/** Whether `spell` helps in `contest`. */
const helps = (spell: Spell, contest: Contest) =>
	HELPS[spell].includes(contest);

/** Who brings his spells to a gank: the players of the lane it hits. */
const GANKED: Readonly<Record<Lane, readonly Role[]>> = {
	top: ["top"],
	mid: ["mid"],
	bot: ["bot", "support"],
};

/** The spells that can turn a contest, each with its own cause, in a fixed order. */
const CAUSE_ORDER = [
	"flash",
	"teleport",
	"ignite",
	"exhaust",
	"heal",
	"barrier",
	"cleanse",
] as const satisfies readonly Spell[];
type Helping = (typeof CAUSE_ORDER)[number];

type Spent = { role: Role; resource: Spell; readyAt: number };
type Cooling = { role: Role; resource: Spell };

interface Spells {
	/** One cause per spell with the points of blue over red. */
	readonly causes: readonly MatchCause[];
	readonly spent: Record<Side, Spent[]>;
	readonly onCooldown: Record<Side, Cooling[]>;
}

const share = (points: number, part: number) =>
	(points * part - ((points * part) % 10_000)) / 10_000;

/** Whether the rival answers what `spell` is for, which makes it worth more. */
function answers(
	spell: Spell,
	threats: Readonly<Record<Role, SpellThreat>>,
	rivals: readonly Role[],
) {
	if (spell === "exhaust") return rivals.some((role) => threats[role].diver);
	if (spell === "cleanse") {
		return new Set(rivals.flatMap((role) => threats[role].cc)).size >= 2;
	}
	return false;
}

/**
 * The spells of a contest at `at`: those of the players up with weight in it
 * that help there, each worth its share of one player of its role, more
 * against the rival traits it answers. A gank counts the spells of the lane it
 * hits. A spell worth 0 never counts, so it is never spent (C1).
 */
export function spellsIn(
	state: MatchState,
	contest: Contest,
	weights: Weights,
	up: Readonly<Record<Side, readonly Role[]>>,
	at: number,
	lane?: Lane,
): Spells {
	const { rules, spellCooldowns } = state.context;
	const worths = rules.cooldowns.spells;
	const taking = (side: Side) =>
		up[side].filter(
			(role) =>
				weights[role] > 0 &&
				(contest !== "jungle" || !lane || GANKED[lane].includes(role)),
		);
	const players = { blue: taking("blue"), red: taking("red") };
	const points = new Map<Helping, number>();
	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	const side = (which: Side) => {
		const rival: Side = which === "blue" ? "red" : "blue";
		const threats = state.context[rival].threats;
		const rivals = up[rival].filter((role) => weights[role] > 0);
		const spent: Spent[] = [];
		const onCooldown: Cooling[] = [];
		for (const role of players[which]) {
			for (const { id, readyAt } of state[which].players[role].spells) {
				if (id === "smite" || id === "ghost" || !helps(id, contest)) continue;
				const base = share(playerPoints(contest, weights[role]), worths[id]);
				if (base === 0) continue;
				if (readyAt > at) {
					onCooldown.push({ role, resource: id });
					continue;
				}
				const scaled = answers(id, threats, rivals)
					? (base * worths.boost - ((base * worths.boost) % 100)) / 100
					: base;
				const sign = which === "blue" ? 1 : -1;
				points.set(id, (points.get(id) ?? 0) + sign * scaled);
				spent.push({ role, resource: id, readyAt: at + spellCooldowns[id] });
			}
		}
		return { spent, onCooldown };
	};
	const blue = side("blue");
	const red = side("red");
	const causes: MatchCause[] = [];
	for (const key of CAUSE_ORDER) {
		const value = points.get(key) ?? 0;
		if (value !== 0) causes.push({ key, points: value });
	}
	return {
		causes,
		spent: { blue: blue.spent, red: red.spent },
		onCooldown: { blue: blue.onCooldown, red: red.onCooldown },
	};
}

/** The ultimates' list and the spells' of each side, or nothing when both are empty. */
export function joined<T, U>(
	ults: Record<Side, T[]> | undefined,
	spells: Record<Side, U[]>,
): Record<Side, (T | U)[]> | undefined {
	const blue = [...(ults?.blue ?? []), ...spells.blue];
	const red = [...(ults?.red ?? []), ...spells.red];
	return blue.length + red.length > 0 ? { blue, red } : undefined;
}
