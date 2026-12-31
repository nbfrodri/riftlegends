import {
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import type { Emitted } from "../server/dispatcher";
import { earlyMarks, objectiveMarks } from "./ended-marks";
import { levelIn } from "./experience";
import { decisive, weighedAs } from "./explain";
import { itemsIn } from "./items";
import { jungleEdge } from "./jungle-farm";
import { MATCH_CONTESTS, matchDuration, playEvents, playMatch } from "./loop";
import { multikillsOf } from "./multikills";
import { playerStats } from "./player-stats";
import { type Contest, summarize } from "./profile";
import type { MatchSetup, MatchState } from "./state";

const SIDES: readonly Side[] = ["blue", "red"];

/** A player's level and items as the game ends (#338). */
function progressOf(state: MatchState, player: string) {
	const slot = state.context.slots.get(player);
	if (!slot) return {};
	const role = ROLES[slot.index] as Role;
	return {
		level: levelIn(state, slot.side, role),
		items: [...itemsIn(state, slot.side, role)],
	};
}

/** The contest each kind of event belongs to, for adaptation (F12). */
const CONTEST_OF: Record<MatchEvent["kind"], Contest> = {
	lane: "lane",
	gank: "jungle",
	invade: "jungle",
	roam: "jungle",
	kill: "fight",
	dive: "fight",
	fight: "fight",
	grub: "objective",
	dragon: "objective",
	herald: "objective",
	baron: "objective",
	elder: "objective",
	siege: "siege",
	tower: "siege",
	inhibitor: "siege",
	nexus: "siege",
};

/**
 * Plays a whole game and returns its facts, without positions: the
 * `match.started` summary, one `match.event` per event and `match.ended`.
 * `decisive` points at events by their index within the game, and `snapshots`
 * is its map minute by minute. A test can play with other contests, to end
 * the game when it needs to.
 */
export function playGame(
	setup: MatchSetup,
	contests: Parameters<typeof playMatch>[1] = MATCH_CONTESTS,
) {
	const { snapshots, ...played } = playMatch(setup, contests);
	return { ...gameOf(setup, played), snapshots };
}

/**
 * The same game without its map, for whoever only reads its facts: the AI's
 * series, played again to be seen, and the win probability (#1751).
 */
export const playGameFacts = (setup: MatchSetup) =>
	gameOf(setup, playEvents(setup, MATCH_CONTESTS));

/** What a played game gives: its winner, its facts and its final state. */
function gameOf(
	setup: MatchSetup,
	{ state, events, marked }: ReturnType<typeof playEvents>,
) {
	const { context } = state;
	const side = state.winner as Side;
	const winner = context[side].team;
	const duration = matchDuration(events.at(-1));
	const indexed = events.map((event, position) => ({ ...event, position }));
	const teams = {
		blue: {
			team: context.blue.team,
			players: context.blue.players,
			champions: setup.blue.roles,
			kinds: context.blue.kinds,
			vision: context.blue.vision,
			farming: context.blue.farming,
			form: context.blue.form,
		},
		red: {
			team: context.red.team,
			players: context.red.players,
			champions: setup.red.roles,
			kinds: context.red.kinds,
			vision: context.red.vision,
			farming: context.red.farming,
			form: context.red.form,
		},
	};
	const farming = { blue: context.blue.farming, red: context.red.farming };
	const swings = decisive(indexed, side);
	const top = swings[0] ? events[swings[0].event] : undefined;
	const early = earlyMarks(events, marked, setup.match.rules);
	const facts: Emitted[] = [
		{
			type: "match.started",
			game: setup.game,
			blue: context.blue.team,
			red: context.red.team,
			profiles: Object.fromEntries(
				SIDES.map((s) => [s, summarize(context[s].profile)]),
			),
			jungle: { farming, edge: jungleEdge(farming) },
		},
		...events.map((event) => ({ type: "match.event", ...event })),
		{
			type: "match.ended",
			game: setup.game,
			winner,
			duration,
			players: playerStats(indexed, teams, setup.match.rules, duration).map(
				(line, i) => ({
					...line,
					...early[i],
					...progressOf(state, line.player),
				}),
			),
			decisive: swings,
			multikills: multikillsOf(events),
			...objectiveMarks(events, state),
		},
	];
	/** Where the winner gained the most: what the loser's coach adapts to. */
	const edge = top ? CONTEST_OF[weighedAs(top)] : null;
	return { winner, edge, events, facts, state };
}
