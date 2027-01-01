import type { Item, MatchContent, Role, Side } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts";
import { indexContent } from "../content/content-index";
import { type Fixed, SCALE, toInt } from "../math";
import type { Rng } from "../rng/streams";
import { sideWeights } from "./attribution/weights";
import type { ChampionKind } from "./champion-kind";
import { type Form, rollForm } from "./form";
import { teamBuilds } from "./items";
import { rosterIds, teamStrategy } from "./lineup";
import type { MentalEdge } from "./mental";
import type { Lineup, Profile } from "./profile";
import { type SpellThreat, spellThreats } from "./spells";
import type { MatchSetup } from "./state";
import { type UltKit, ultKit } from "./ultimates";

/** What stays fixed for a side during a game. */
export interface SideContext {
	readonly team: string;
	readonly strategy: MatchContent["teams"][number]["strategy"];
	readonly profile: Profile;
	readonly aggression: number;
	readonly positioning: number;
	/** How the team and each player play today; drawn once per game (#770). */
	readonly form: Form;
	readonly mental: MentalEdge | null;
	/** Player id in each role. */
	readonly players: Readonly<Record<Role, string>>;
	/** The `vision` attribute of each role's player (issue #499). */
	readonly vision: Readonly<Record<Role, number>>;
	/** The `farming` attribute of the jungler (#2247). */
	readonly farming: number;
	/** The `lanePressure` attribute of each role's player (#907). */
	readonly lanePressure: Readonly<Record<Role, number>>;
	/** The `skirmishing` attribute of each role's player (plan 45, #1395). */
	readonly skirmishing: Readonly<Record<Role, number>>;
	/** The `anticipation` attribute of each role's player (plan 45, #1396). */
	readonly anticipation: Readonly<Record<Role, number>>;
	/** The `roaming` attribute of each role's player (plan 45, E6, #1400). */
	readonly roaming: Readonly<Record<Role, number>>;
	/** Mechanics and objective control of the jungler, combined for Smite. */
	readonly smite: number;
	/** The mobility of each role's champion, for who dies in ganks and dives (#1548). */
	readonly mobility: Readonly<Record<Role, number>>;
	/** Whether each role's champion is melee, for who dies in fights (#1548). */
	readonly melee: Readonly<Record<Role, boolean>>;
	/** The kind of each role's champion, for its kills and damage (#326). */
	readonly kinds: Readonly<Record<Role, ChampionKind | null>>;
	/** How many of its champions peak early (plan 08, V2). */
	readonly earlyPeaks: number;
	/** Weight of each role to score and to assist a kill (issue #346). */
	readonly attribution: Readonly<
		Record<Role, { kill: number; assist: number }>
	>;
	/** Each role's ultimate: its cooldown by rank and whether it is key (#339). */
	readonly ultimates: Readonly<Record<Role, UltKit>>;
	/** What each role's champion is for the rival's spells (#374). */
	readonly threats: Readonly<Record<Role, SpellThreat>>;
	/** The six items each role buys, in order, fixed for the game (#338). */
	readonly builds: Readonly<Record<Role, readonly Item[]>>;
}

/**
 * What stays fixed for one side during a game. Draws the form of the day
 * from `rng`, the stream of minute 0.
 */
export function sideContext(
	setup: Pick<MatchSetup, "draft" | "match" | "mental">,
	rng: Rng,
	lineup: Lineup,
	rival: Lineup,
	profile: Profile,
	which: Side,
): SideContext {
	const mental = setup.mental?.[which] ?? null;
	// Each player's consistency widens or narrows his roll (F10, #770).
	const form = rollForm(rng, mental?.variance);
	const ids = rosterIds(setup.draft, lineup.team);
	const { champions } = indexContent(setup.draft);
	const roster = ROLES.map((role) => {
		const id = ids[role];
		const player = setup.match.players.find((p) => p.id === id);
		if (!player) throw new Error(`No match data for player ${id}`);
		return player.attributes;
	});
	const stats = (role: Role) => {
		const id = lineup.roles[role];
		const found = setup.match.champions.find((c) => c.id === id);
		if (!found) throw new Error(`No match data for champion ${id}`);
		return found;
	};
	const jungler = roster[ROLES.indexOf("jungle")];
	if (!jungler) throw new Error(`No jungler for ${lineup.team}`);
	const byRole = (
		key: "vision" | "lanePressure" | "skirmishing" | "anticipation" | "roaming",
	) =>
		Object.fromEntries(
			ROLES.map((role, i) => [
				role,
				(roster[i] as (typeof roster)[number])[key],
			]),
		) as Record<Role, number>;
	const average = (key: "aggression" | "positioning") =>
		toInt(
			((roster.reduce((sum, p) => sum + p[key], 0) * SCALE) /
				roster.length) as Fixed,
		);
	return {
		team: lineup.team,
		form,
		mental,
		strategy: teamStrategy(setup.match, lineup.team),
		profile,
		players: ids,
		smite: jungler.mechanics + jungler.objectiveControl,
		vision: byRole("vision"),
		farming: jungler.farming,
		lanePressure: byRole("lanePressure"),
		skirmishing: byRole("skirmishing"),
		anticipation: byRole("anticipation"),
		roaming: byRole("roaming"),
		mobility: Object.fromEntries(
			ROLES.map((role) => [role, stats(role).mobility]),
		) as Record<Role, number>,
		melee: Object.fromEntries(
			ROLES.map((role) => [role, stats(role).melee]),
		) as Record<Role, boolean>,
		earlyPeaks: ROLES.filter(
			(role) => champions.get(lineup.roles[role])?.power === "early",
		).length,
		...sideWeights(champions, lineup.roles, roster),
		ultimates: Object.fromEntries(
			ROLES.map((role) => [role, ultKit(champions.get(lineup.roles[role]))]),
		) as SideContext["ultimates"],
		threats: spellThreats(champions, lineup.roles),
		builds: teamBuilds(
			champions,
			setup.match.champions,
			lineup.roles,
			rival.roles,
		),
		aggression: average("aggression"),
		positioning: average("positioning"),
	};
}
