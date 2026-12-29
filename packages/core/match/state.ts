import {
	type AiContent,
	type MatchContent,
	type MatchEvent,
	ROLES,
	type Side,
} from "@rift-legends/contracts";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import type { Choice } from "./choices";
import type { Plans } from "./composition/plans";
import {
	type CompositionTable,
	compositionTable,
	gamePlans,
} from "./composition/table";
import { conversionDelay } from "./conversion-delay";
import type { ConversionWindow } from "./conversion-window";
import { fightEnd, openWindow } from "./conversion-window";
import { type DrakeOrder, drakeOrder, hastened, ultHaste } from "./drakes";
import { type EarlyConversion, NOT_CONVERTED } from "./early-fade";
import { farmed, markEconomy, type SideEconomy, type Slot } from "./economy";
import { type MatchPlays, startPlays } from "./events";
import { farmExperience, markExperience } from "./experience";
import {
	type LanePriority,
	type LaneSeen,
	markLaneSeen,
	markPriority,
	NEVER_SEEN,
	NO_PRIORITY,
} from "./lane-pressure";
import {
	inhibitorDown,
	type LostPlates,
	markPlates,
	markStructure,
	NO_FALL,
	type SideMap,
} from "./map-state";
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
import { type Lineup, profiles } from "./profile";
import { type SideContext, sideContext } from "./side-context";
import { markSiege, NO_SIEGES, type SiegePriority } from "./siege-priority";
import { spellPairs } from "./spells";

export { earnPassive } from "./economy";
export {
	inhibitorDown,
	LANES,
	type Lane,
	nexusTowersDown,
} from "./map-state";
export { GRUBS, minuteOf, soulOf, soulTaken } from "./objective-state";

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
	readonly composition: CompositionTable;
	/** What each team goes for and avoids, from its composition (#355). */
	readonly plans: Plans;
	/** The elements of the map's dragons, unknown to the player (#910). */
	readonly drakeOrder: DrakeOrder;
}

type SideState = SideEconomy &
	SideObjectives &
	SideMap & {
		/** Who is down and until when, by role (plan 08, #528). */
		readonly players: SidePlayers;
		/** Plates lost of the standing tower of each lane (plan 45, #1395). */
		readonly plates: LostPlates;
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
	/** Second of the last death of the last team fight; its window takes what follows (#1982). */
	readonly fought: number;
	/** The fights and lone kills whose side chose whether to go for the baron, in order (#2073). */
	readonly choices: readonly Choice[];
	/** Who won the last contest of each lane (#907). */
	readonly priority: LanePriority;
	/** When each lane last had a play, for the roams (#1539). */
	readonly laneSeen: LaneSeen;
	/** Who sieged each lane last, for the pits next to it (plan 45, E3). */
	readonly sieges: SiegePriority;
	/** Who had converted its early game, settled once (plan 08, V2). */
	readonly converted: EarlyConversion;
	/** What each player had at the last five-minute mark, as the pros' gold is kept (#1301). */
	readonly goldMark: Readonly<Record<Side, readonly number[]>>;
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
	const start: Omit<SideState, "players"> = {
		gold: 0,
		paid: ROLES.map(() => 0),
		xp: ROLES.map(() => 0),
		banked: ROLES.map(() => 0),
		kills: 0,
		drakes: [],
		grubs: 0,
		heralds: 0,
		barons: 0,
		elders: 0,
		towers: { top: 0, mid: 0, bot: 0 },
		towerSeconds: { top: [], mid: [], bot: [] },
		nexusTowers: [0, 0],
		nexusTowerFalls: [NO_FALL, NO_FALL],
		inhibitors: { top: 0, mid: 0, bot: 0 },
		inhibitorFalls: { top: NO_FALL, mid: NO_FALL, bot: NO_FALL },
		plates: { top: 0, mid: 0, bot: 0 },
		buffs: { herald: 0, baron: 0, elder: 0 },
	};
	const carried = (lineup: Lineup) =>
		startPlayers(spellPairs(setup.match, lineup.roles));
	const { objectives } = setup.match.rules;
	const blue = sideContext(setup, rng, setup.blue, setup.red, us, "blue");
	const red = sideContext(setup, rng, setup.red, setup.blue, them, "red");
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
			composition: compositionTable(setup),
			plans: gamePlans(setup),
			drakeOrder: drakeOrder(setup.seed, setup.game),
		},
		minute: 0,
		blue: { ...start, players: carried(setup.blue) },
		red: { ...start, players: carried(setup.red) },
		objectives: startObjectives(objectives),
		winner: null,
		plays: startPlays(),
		window: null,
		fought: 0,
		choices: [],
		priority: NO_PRIORITY,
		laneSeen: NEVER_SEEN,
		sieges: NO_SIEGES,
		converted: NOT_CONVERTED,
		goldMark: { blue: start.paid, red: start.paid },
	};
}

/** The players once `e` is played: its victims down, what it spent on cooldown. */
const playersAfter = (state: MatchState, e: MatchEvent) =>
	markSpent(markDeaths(state, e), e, (side, role) =>
		ultHaste(state, side, role),
	);

/**
 * `state` with only the players of `event` marked, for what the same contest
 * plays after it: who fell is down and what was spent is not spent again.
 */
export function withPlayersOf(
	state: MatchState,
	event: Omit<MatchEvent, "game" | "minute">,
): MatchState {
	const { game } = state.context;
	const { minute } = state;
	const { blue, red } = playersAfter(state, { game, minute, ...event });
	return {
		...state,
		blue: { ...state.blue, players: blue },
		red: { ...state.red, players: red },
	};
}

/** One event's mark on the side that won it and on the other side. */
function mark(state: MatchState, e: MatchEvent): MatchState {
	const { rules } = state.context;
	const loserSide = other(e.side);
	let { won, lost } = markEconomy(state, e, loserSide);
	let objectives = state.objectives;
	switch (e.kind) {
		case "lane":
		case "siege":
			lost = { ...lost, plates: markPlates(lost.plates, e) };
			break;
		case "tower":
		case "inhibitor":
			lost = markStructure(lost, e, rules);
			lost = { ...lost, plates: markPlates(lost.plates, e) };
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
	const players = hastened(state, e, playersAfter(state, e));
	const xp = markExperience(state, e);
	return {
		...state,
		[e.side]: { ...won, players: players[e.side], xp: xp[e.side] },
		[loserSide]: { ...lost, players: players[loserSide], xp: xp[loserSide] },
		objectives,
		window:
			e.kind === "fight"
				? openWindow(
						players,
						e,
						conversionDelay(
							state.context,
							e,
							new Set(Object.values(state.context[e.side].players)),
							inhibitorDown(state[loserSide], fightEnd(e)),
						),
					)
				: state.window,
		fought: e.kind === "fight" ? fightEnd(e) : state.fought,
		winner: e.kind === "nexus" ? e.side : state.winner,
		priority: markPriority(state.priority, e),
		laneSeen: markLaneSeen(state.laneSeen, e),
		sieges: markSiege(state.sieges, e),
	};
}

/** Applies the events of a minute, in order. */
export function applyEvents(
	state: MatchState,
	events: readonly MatchEvent[],
): MatchState {
	return events.reduce(mark, state);
}
