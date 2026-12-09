import {
	type AiContent,
	type Item,
	type MatchContent,
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import { indexContent } from "../content/content-index";
import { type Fixed, SCALE, toInt } from "../math";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { sideWeights } from "./attribution/weights";
import type { ChampionKind } from "./champion-kind";
import { type CompositionTable, compositionTable } from "./composition/table";
import type { ConversionWindow } from "./conversion-window";
import { openWindow } from "./conversion-window";
import { farmed, markEconomy, type SideEconomy, type Slot } from "./economy";
import { type MatchPlays, startPlays } from "./events";
import { farmExperience, markExperience } from "./experience";
import { type Form, rollForm } from "./form";
import { teamBuilds } from "./items";
import { rosterIds, teamStrategy } from "./lineup";
import { markStructure, type SideMap } from "./map-state";
import type { MentalEdge } from "./mental";
import {
	markObjective,
	type ObjectiveTimers,
	type SideObjectives,
	startObjectives,
} from "./objective-state";
import {
	markDeaths,
	markSpent,
	type SidePlayers,
	startPlayers,
} from "./player-state";
import { type Lineup, type Profile, profiles } from "./profile";
import { type SpellThreat, spellPairs, spellThreats } from "./spells";
import { type UltKit, ultKit } from "./ultimates";

export { earnPassive } from "./economy";
export {
	inhibitorDown,
	LANES,
	type Lane,
	nexusTowersDown,
} from "./map-state";
export { GRUBS, minuteOf, SOUL } from "./objective-state";

export interface MatchSetup {
	/** Root seed of the series (plan 05). */
	readonly seed: number;
	readonly game: number;
	readonly draft: AiContent;
	readonly match: MatchContent;
	readonly blue: Lineup;
	readonly red: Lineup;
	/** Mental and series edge of each side (F6–F12); none in a lone game. */
	readonly mental?: Readonly<Record<Side, MentalEdge>>;
}

interface SideContext {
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
	/** Mechanics and objective control of the jungler, combined for Smite. */
	readonly smite: number;
	/** The kind of each role's champion, for its kills and damage (#326). */
	readonly kinds: Readonly<Record<Role, ChampionKind | null>>;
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

/** What stays fixed during a game. */
interface MatchContext {
	readonly seed: number;
	readonly game: number;
	readonly rules: MatchContent["rules"];
	/** Seconds of cooldown of each summoner spell (#374). */
	readonly spellCooldowns: MatchContent["spellCooldowns"];
	readonly blue: SideContext;
	readonly red: SideContext;
	/** Side and role of each player, to pay the gold of an event. */
	readonly slots: ReadonlyMap<string, Slot>;
	/** Passive income each role farms in a minute. */
	readonly farm: readonly number[];
	/** Experience each role farms in a minute alive (#338). */
	readonly farmXp: readonly number[];
	/** Blue's edge from both compositions by contest and phase (#350, #351). */
	readonly composition: CompositionTable;
}

type SideState = SideEconomy &
	SideObjectives &
	SideMap & {
		/** Who is down and until when, by role (plan 08, #528). */
		readonly players: SidePlayers;
		/** Experience of each player, by role (#338). */
		readonly xp: readonly number[];
		/**
		 * Gold each player has for items, by role: what he had earned when the
		 * last minute ended. The farm of the minute being played is credited as
		 * it begins and a death takes part back, so it buys nothing yet (#338).
		 */
		readonly banked: readonly number[];
	};

export interface MatchState {
	readonly context: MatchContext;
	/** The last minute played; 0 before the game starts. */
	readonly minute: number;
	readonly blue: SideState;
	readonly red: SideState;
	/** Minute from which each objective can be taken. */
	readonly objectives: ObjectiveTimers;
	readonly winner: Side | null;
	readonly plays: MatchPlays;
	/** What a won fight lets its winner take before the rival is level (#530). */
	readonly window: ConversionWindow | null;
}

export const other = (side: Side): Side => (side === "blue" ? "red" : "blue");

export function createMatch(setup: MatchSetup): MatchState {
	const { us, them } = profiles(
		setup.draft,
		setup.match,
		setup.blue,
		setup.red,
	);
	// No contest plays minute 0: the form of the day has that stream.
	const rng = createRng(deriveSeed(setup.seed, SCOPES.match, setup.game, 0, 0));
	const { champions } = indexContent(setup.draft);
	const side = (
		lineup: Lineup,
		rival: Lineup,
		profile: Profile,
		which: Side,
	): SideContext => {
		const mental = setup.mental?.[which] ?? null;
		// Each player's consistency widens or narrows his roll (F10, #770).
		const form = rollForm(rng, mental?.variance);
		const ids = rosterIds(setup.draft, lineup.team);
		const roster = ROLES.map((role) => {
			const id = ids[role];
			const player = setup.match.players.find((p) => p.id === id);
			if (!player) throw new Error(`No match data for player ${id}`);
			return player.attributes;
		});
		const jungler = roster[ROLES.indexOf("jungle")];
		if (!jungler) throw new Error(`No jungler for ${lineup.team}`);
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
			vision: Object.fromEntries(
				ROLES.map((role, i) => [
					role,
					(roster[i] as { vision: number }).vision,
				]),
			) as SideContext["vision"],
			...sideWeights(champions, lineup.roles, roster),
			ultimates: Object.fromEntries(
				ROLES.map((role) => [role, ultKit(champions.get(lineup.roles[role]))]),
			) as SideContext["ultimates"],
			threats: spellThreats(champions, lineup.roles),
			builds: teamBuilds(champions, lineup.roles, rival.roles),
			aggression: average("aggression"),
			positioning: average("positioning"),
		};
	};
	const start: Omit<SideState, "players"> = {
		gold: 0,
		paid: ROLES.map(() => 0),
		xp: ROLES.map(() => 0),
		banked: ROLES.map(() => 0),
		kills: 0,
		dragons: 0,
		grubs: 0,
		heralds: 0,
		barons: 0,
		elders: 0,
		towers: { top: 0, mid: 0, bot: 0 },
		nexusTowers: [0, 0],
		inhibitors: { top: 0, mid: 0, bot: 0 },
		buffs: { herald: 0, baron: 0, elder: 0 },
	};
	const carried = (lineup: Lineup) =>
		startPlayers(spellPairs(setup.match, lineup.roles));
	const { objectives } = setup.match.rules;
	const blue = side(setup.blue, setup.red, us, "blue");
	const red = side(setup.red, setup.blue, them, "red");
	const slots = new Map<string, Slot>();
	for (const [which, team] of [
		["blue", blue],
		["red", red],
	] as const) {
		ROLES.forEach((role, index) => {
			slots.set(team.players[role], { side: which, index });
		});
	}
	return {
		context: {
			seed: setup.seed,
			game: setup.game,
			rules: setup.match.rules,
			spellCooldowns: setup.match.spellCooldowns,
			blue,
			red,
			slots,
			farm: farmed(setup.match.rules.economy.passive),
			farmXp: farmExperience(setup.match.rules.experience),
			composition: compositionTable(
				setup.draft,
				setup.match,
				setup.blue,
				setup.red,
			),
		},
		minute: 0,
		blue: { ...start, players: carried(setup.blue) },
		red: { ...start, players: carried(setup.red) },
		objectives: startObjectives(objectives),
		winner: null,
		plays: startPlays(),
		window: null,
	};
}

/** One event's mark on the side that won it and on the other side. */
function mark(state: MatchState, e: MatchEvent): MatchState {
	const { rules } = state.context;
	const loserSide = other(e.side);
	let { won, lost } = markEconomy(state, e, loserSide);
	let objectives = state.objectives;
	switch (e.kind) {
		case "tower":
		case "inhibitor":
			lost = markStructure(lost, e, rules);
			break;
		case "grub":
		case "dragon":
		case "herald":
		case "baron":
		case "elder":
			({ won, lost, objectives } = markObjective(
				won,
				lost,
				objectives,
				e,
				loserSide,
				rules.objectives,
			));
			break;
	}
	const players = markSpent(markDeaths(state, e), e);
	const xp = markExperience(state, e);
	return {
		...state,
		[e.side]: { ...won, players: players[e.side], xp: xp[e.side] },
		[loserSide]: { ...lost, players: players[loserSide], xp: xp[loserSide] },
		objectives,
		window:
			e.kind === "fight"
				? openWindow(players, e, rules.conversion.delay)
				: state.window,
		winner: e.kind === "nexus" ? e.side : state.winner,
	};
}

/** Applies the events of a minute, in order. */
export function applyEvents(
	state: MatchState,
	events: readonly MatchEvent[],
): MatchState {
	return events.reduce(mark, state);
}
