import type {
	AiContent,
	MatchContent,
	Role,
	Side,
} from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts";
import { indexContent } from "../content/content-index";
import { type Fixed, SCALE, toInt } from "../math";
import type { Rng } from "../rng/streams";
import { roleWeights } from "./attribution/weights";
import { type Form, rollForm } from "./form";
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
	/** The `lanePressure` attribute of each role's player (#907). */
	readonly lanePressure: Readonly<Record<Role, number>>;
	/** Mechanics and objective control of the jungler, combined for Smite. */
	readonly smite: number;
	/** Weight of each role to score and to assist a kill (issue #346). */
	readonly attribution: Readonly<
		Record<Role, { kill: number; assist: number }>
	>;
	/** Each role's ultimate: its cooldown by rank and whether it is key (#339). */
	readonly ultimates: Readonly<Record<Role, UltKit>>;
	/** What each role's champion is for the rival's spells (#374). */
	readonly threats: Readonly<Record<Role, SpellThreat>>;
}

function strategy(match: MatchContent, team: string) {
	const found = match.teams.find((t) => t.id === team);
	if (!found) throw new Error(`No match data for team ${team}`);
	return found.strategy;
}

function players(draft: AiContent, team: string) {
	const roster = indexContent(draft).rosters.get(team);
	const id = (role: Role) => {
		const player = roster?.get(role);
		if (!player) throw new Error(`No player for ${team} in ${role}`);
		return player.id;
	};
	return {
		top: id("top"),
		jungle: id("jungle"),
		mid: id("mid"),
		bot: id("bot"),
		support: id("support"),
	};
}

/**
 * What stays fixed for one side during a game. Draws the form of the day
 * from `rng`, the stream of minute 0.
 */
export function sideContext(
	setup: Pick<MatchSetup, "draft" | "match" | "mental">,
	rng: Rng,
	lineup: Lineup,
	profile: Profile,
	which: Side,
): SideContext {
	const mental = setup.mental?.[which] ?? null;
	// Each player's consistency widens or narrows his roll (F10, #770).
	const form = rollForm(rng, mental?.variance);
	const ids = players(setup.draft, lineup.team);
	const { champions } = indexContent(setup.draft);
	const roster = ROLES.map((role) => {
		const id = ids[role];
		const player = setup.match.players.find((p) => p.id === id);
		if (!player) throw new Error(`No match data for player ${id}`);
		return player.attributes;
	});
	const jungler = roster[ROLES.indexOf("jungle")];
	if (!jungler) throw new Error(`No jungler for ${lineup.team}`);
	const byRole = (key: "vision" | "lanePressure") =>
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
		strategy: strategy(setup.match, lineup.team),
		profile,
		players: ids,
		smite: jungler.mechanics + jungler.objectiveControl,
		vision: byRole("vision"),
		lanePressure: byRole("lanePressure"),
		attribution: Object.fromEntries(
			ROLES.map((role, i) => [
				role,
				roleWeights(
					role,
					champions.get(lineup.roles[role])?.archetypes ?? [],
					roster[i] as (typeof roster)[number],
				),
			]),
		) as SideContext["attribution"],
		ultimates: Object.fromEntries(
			ROLES.map((role) => [role, ultKit(champions.get(lineup.roles[role]))]),
		) as SideContext["ultimates"],
		threats: spellThreats(champions, lineup.roles),
		aggression: average("aggression"),
		positioning: average("positioning"),
	};
}
