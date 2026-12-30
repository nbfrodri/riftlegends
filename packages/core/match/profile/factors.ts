import {
	type AiContent,
	type MatchContent,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import { indexContent, playedPairs } from "../../content/content-index";
import { div, type Fixed, fromInt, SCALE } from "../../math";
import { roundHalfEven } from "../../math/int";
import { weakLink } from "../weak-link";
import type { Phase } from "./index";

/** A team's champion in each role. */
export interface Lineup {
	readonly team: string;
	readonly roles: Readonly<Record<Role, string>>;
}

export type Factors = Readonly<Record<string, Fixed>>;

/**
 * Points a champion adds in each phase by when it peaks. Calibrated with K15
 * (plan 08, #354 and #1926, refitted with the same rule in #2005 and #1301):
 * five of a peak against five of another win 45 to 55 %, and the early wins are
 * shorter. The lowest early points that pass of those tried on the final code
 * (sums of 30 and 35), since in the pros an early champion brings some gold and
 * no wins, and fewer of them in the mid phase than a mid champion has: 10 and
 * 25 tied with these and broke that (#1905). A late point weighs more, since it
 * decides the game.
 */
const POWER = {
	early: { early: 15, mid: 20, late: 0 },
	mid: { early: 0, mid: 25, late: 0 },
	late: { early: 0, mid: 0, late: 45 },
} as const satisfies Record<Phase, Record<Phase, number>>;
const TIER_POINTS = { "S+": 6, S: 4, A: 2, B: 0, C: -2, D: -4 } as const;
const OFF_ROLE = -6;
const TEMPO = { slow: -3, balanced: 0, fast: 3 } as const;
/** Attributes the profile averages over the team; the rest act in play. */
const AREAS = [
	"lanes",
	"farming",
	"waves",
	"macro",
	"roaming",
	"vision",
	"anticipation",
	"objectiveControl",
	"teamfight",
	"mechanics",
	"positioning",
	"communication",
	"skirmishing",
] as const;

/**
 * Size of a role's matchup at which a laner's matchup knowledge counts in
 * full: the net of two matchups of −7 to 7, the range of the real content
 * (plan 34). The contract allows up to 10, so a larger one counts as 14.
 */
const FULL_MATCHUP = 14;

const fixed = (n: number) => (n * SCALE) as Fixed;
/** A player's value of an area: communication after the weak-link curve (#768). */
const areaOf = (
	attributes: MatchContent["players"][number]["attributes"],
	key: (typeof AREAS)[number],
) => (key === "communication" ? weakLink(attributes[key]) : attributes[key]);
/** How far the average of five values is above `mid`, in fixed point (exact). */
const centred = (sum: number, mid = 50) =>
	((sum - 5 * mid) * (SCALE / 5)) as Fixed;

function players(draft: AiContent, match: MatchContent, lineup: Lineup) {
	const roster = indexContent(draft).rosters.get(lineup.team);
	return ROLES.map((role) => {
		const player = roster?.get(role);
		if (!player) throw new Error(`No player for ${lineup.team} in ${role}`);
		const rated = match.players.find((p) => p.id === player.id);
		if (!rated) throw new Error(`No match data for player ${player.id}`);
		return { role, champion: lineup.roles[role], ...rated };
	});
}

function combat(match: MatchContent, ids: readonly string[]) {
	const stats = ids.map((id) => {
		const champion = match.champions.find((c) => c.id === id);
		if (!champion) throw new Error(`No match data for champion ${id}`);
		return champion;
	});
	const total = (key: "frontline" | "cc") =>
		stats.reduce((sum, c) => sum + c[key], 0);
	return { frontline: total("frontline"), cc: total("cc") };
}

/** How much `us` wins the matchup of `role` by: its edge minus the rival's, −20 to 20. */
function netMatchup(draft: AiContent, us: Lineup, them: Lineup, role: Role) {
	const { matchups } = indexContent(draft);
	const edge = (a: string, b: string) =>
		matchups.get(a)?.get(role)?.get(b) ?? 0;
	return (
		edge(us.roles[role], them.roles[role]) -
		edge(them.roles[role], us.roles[role])
	);
}

/**
 * A laner's matchup knowledge, as it counts in his lane (plan 34, #906):
 * `50 + (knowledge − 50) × |net| / 14`. An even matchup gives 50 whatever he
 * knows, so it adds nothing; an uneven one goes to who knows it better, wins
 * he the matchup or not. Between 0 and 100. The jungler has no lane: 50.
 */
function knowledgeOf(role: Role, knowledge: number, net: number): Fixed {
	if (role === "jungle") return fixed(50);
	const size = net < 0 ? -net : net;
	const counted = size < FULL_MATCHUP ? size : FULL_MATCHUP;
	return (50 * SCALE +
		roundHalfEven((knowledge - 50) * counted * SCALE, FULL_MATCHUP)) as Fixed;
}

function draftFactors(draft: AiContent, us: Lineup, them: Lineup) {
	const { champions, synergies } = indexContent(draft);
	const ours = ROLES.map((role) => {
		const champion = champions.get(us.roles[role]);
		if (!champion) throw new Error(`Unknown champion ${us.roles[role]}`);
		return { role, champion };
	});
	const meta = ours.reduce((sum, { role, champion }) => {
		const position = champion.positions.find((p) => p.role === role);
		return sum + (position ? TIER_POINTS[position.tier] : OFF_ROLE);
	}, 0);
	let synergy = 0;
	for (let i = 0; i < ours.length; i++) {
		for (let j = i + 1; j < ours.length; j++) {
			const a = ours[i]?.champion.id ?? "";
			synergy += synergies.get(a)?.get(ours[j]?.champion.id ?? "") ?? 0;
		}
	}
	const matchup = ROLES.reduce(
		(sum, role) => sum + netMatchup(draft, us, them, role),
		0,
	);
	const count = (test: (c: (typeof ours)[number]["champion"]) => boolean) =>
		ours.filter(({ champion }) => test(champion)).length;
	const peel = count((c) => c.archetypes.includes("peel"));
	const powerIn = (phase: Phase) =>
		ours.reduce((sum, { champion }) => sum + POWER[champion.power][phase], 0);
	return {
		meta: fixed(meta),
		synergy: fixed(synergy),
		matchup: fixed(matchup),
		"power.early": fixed(powerIn("early")),
		"power.mid": fixed(powerIn("mid")),
		"power.late": fixed(powerIn("late")),
		peel: fixed(2 * (peel < 2 ? peel : 2)),
	};
}

/** The factors a player's own attributes decide, apart from the draft's. */
export const ATTRIBUTE_FACTORS: ReadonlySet<string> = new Set([
	...AREAS,
	"jungler",
	"mastery",
	"matchupKnowledge",
]);

/** What each role brings to the attribute factors, in fixed point and never negative. */
export type PlayerFactors = Readonly<Record<string, Fixed>>;

/**
 * Per role, the raw (not centred) value of every attribute factor. A team's
 * factor is the mean of these over the players that are up, minus 50: with all
 * five up it is the old team average, and a player who is down adds nothing
 * (plan 08, #529). The jungler's factor is his own macro and mechanics, and
 * a laner's matchup knowledge depends on his matchup against `them` (#906).
 */
export function playerFactors(
	draft: AiContent,
	match: MatchContent,
	lineup: Lineup,
	them: Lineup,
): Record<Role, PlayerFactors> {
	const roster = players(draft, match, lineup);
	return Object.fromEntries(
		roster.map((p) => {
			const factors: Record<string, Fixed> = {};
			for (const key of AREAS) factors[key] = fixed(areaOf(p.attributes, key));
			factors.jungler =
				p.role === "jungle"
					? (((p.attributes.macro + p.attributes.mechanics) *
							(SCALE / 2)) as Fixed)
					: (0 as Fixed);
			// A champion the player has never shown: versatility softens it.
			factors.mastery = ((p.mastery.find((m) => m.champion === p.champion)
				?.value ?? p.attributes.versatility / 2) * SCALE) as Fixed;
			factors.matchupKnowledge = knowledgeOf(
				p.role,
				p.attributes.matchupKnowledge,
				netMatchup(draft, lineup, them, p.role),
			);
			return [p.role, factors];
		}),
	) as Record<Role, PlayerFactors>;
}

/** Every input of a team's profile, centred near zero, in fixed point. */
export function teamFactors(
	draft: AiContent,
	match: MatchContent,
	us: Lineup,
	them: Lineup,
): Factors {
	const roster = players(draft, match, us);
	const team = match.teams.find((t) => t.id === us.team);
	if (!team) throw new Error(`No match data for team ${us.team}`);

	const area: Record<string, Fixed> = {};
	for (const key of AREAS) {
		area[key] = centred(
			roster.reduce((sum, p) => sum + areaOf(p.attributes, key), 0),
		);
	}
	const jungler = roster[ROLES.indexOf("jungle")]?.attributes ?? {
		macro: 0,
		mechanics: 0,
	};
	const mastery = roster.reduce(
		(sum, p) =>
			sum +
			// A champion the player has never shown: versatility softens it.
			(p.mastery.find((m) => m.champion === p.champion)?.value ??
				p.attributes.versatility / 2),
		0,
	);
	const { frontline, cc } = combat(match, Object.values(us.roles));
	const pairs = playedPairs(team.chemistry, roster);
	const chemistry =
		pairs.length === 0
			? fixed(0)
			: div(
					fromInt(pairs.reduce((sum, p) => sum + p.value - 50, 0)),
					fromInt(pairs.length),
				);
	const tempo = TEMPO[team.strategy.tempo];
	const knowledge = roster.reduce(
		(sum, p) =>
			sum +
			knowledgeOf(
				p.role,
				p.attributes.matchupKnowledge,
				netMatchup(draft, us, them, p.role),
			),
		0,
	);
	return {
		...area,
		/** The jungler's macro and mechanics, averaged and centred on 50. */
		jungler: ((jungler.macro + jungler.mechanics - 100) * (SCALE / 2)) as Fixed,
		mastery: centred(mastery),
		/** The five laners' matchup knowledge, averaged and centred on 50. */
		matchupKnowledge: roundHalfEven(knowledge - 5 * 50 * SCALE, 5) as Fixed,
		...draftFactors(draft, us, them),
		frontline: centred(frontline, 4),
		cc: centred(cc, 4),
		chemistry,
		"tempo.early": fixed(tempo),
		"tempo.late": fixed(-tempo),
	};
}
