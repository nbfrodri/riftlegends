import type { MapSnapshot, Side, TeamStrategy } from "@rift-legends/contracts";
import { mentalEdge, type SeriesContext } from "../match/mental";
import { playGame, playGameFacts } from "../match/play";
import type { Contest } from "../match/profile";
import type { MatchSetup } from "../match/state";
import type { Emitted, Outcome } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { GameDraft } from "./game";
import { done, humanTeam, WINS_NEEDED } from "./outcome";
import type { MaplessSeries, SeriesConfig, SeriesState } from "./series";
import { priorityTeam } from "./sides";

/** What the mental layer reads about the series, seen from `team`. */
export function seriesContext(
	state: SeriesState,
	config: SeriesConfig,
	team: string,
): SeriesContext {
	const results = state.outcomes.map((o) =>
		o.winner === team ? ("win" as const) : ("loss" as const),
	);
	const last = state.outcomes.at(-1);
	const needed = WINS_NEEDED[config.format];
	return {
		game: state.game,
		// Someone wins the series with this game: the last one or an elimination.
		decisive: state.wins.some((w) => w === needed - 1),
		stage: config.stage ?? "regular",
		results,
		...(last && last.winner !== team && last.edge
			? { rivalEdge: last.edge }
			: {}),
	};
}

/** Records a finished game and either moves on or ends the series. */
export function finishGame(
	state: SeriesState,
	winner: string,
	played: readonly Emitted[] = [],
	edge: Contest | null = null,
	map: readonly MapSnapshot[] = [],
): Outcome<SeriesState> {
	const config = state.config as SeriesConfig;
	const outcomes = [...state.outcomes, { winner, edge }];
	const matches = [...state.matches, played];
	const maps = [...state.maps, map];
	const index = config.teams.indexOf(winner);
	const draft = state.draft as GameDraft;
	const wins: [number, number] = [state.wins[0], state.wins[1]];
	wins[index] = (wins[index] as number) + 1;
	const previous = [
		...state.previous,
		{ [draft.blue]: draft.picks.blue, [draft.red]: draft.picks.red },
	];
	const finished = { type: "game.finished", game: state.game, winner };
	if (wins[index] === WINS_NEEDED[config.format]) {
		return done(
			{
				...state,
				wins,
				previous,
				outcomes,
				matches,
				maps,
				phase: "over",
				chooser: null,
			},
			...played,
			finished,
			{ type: "series.finished", winner, wins },
		);
	}
	return done(
		{
			...state,
			wins,
			previous,
			outcomes,
			matches,
			maps,
			game: state.game + 1,
			phase: "side",
			chooser: priorityTeam(config, outcomes),
			choices: [],
		},
		...played,
		finished,
	);
}

/** What `match.play` takes: the plan the user picks after the draft. */
interface PlayOptions {
	readonly strategy?: TeamStrategy | undefined;
}

/** The drafted game as the match plays it, or why it cannot be played. */
export function draftedGame(
	state: SeriesState,
	config: SeriesConfig,
	{ strategy }: PlayOptions,
) {
	const { content } = state;
	if (!state.match || !content) {
		return reject("invalid-command", { path: "match" });
	}
	let match = state.match;
	if (strategy) {
		const team = humanTeam(config);
		if (team === null) return reject("invalid-command", { path: "strategy" });
		match = {
			...match,
			teams: match.teams.map((entry) =>
				entry.id === team ? { ...entry, strategy } : entry,
			),
		};
	}
	const draft = state.draft as GameDraft;
	const { blue, red } = draft.roles as Required<typeof draft.roles>;
	const lineups = {
		blue: { team: draft.blue, roles: blue },
		red: { team: draft.red, roles: red },
	};
	const mental = (side: Side) =>
		mentalEdge(
			content,
			match,
			lineups[side],
			side,
			seriesContext(state, config, lineups[side].team),
		);
	const setup: MatchSetup = {
		seed: config.seed,
		game: state.game,
		draft: content,
		match,
		...lineups,
		mental: { blue: mental("blue"), red: mental("red") },
	};
	return { ok: true as const, setup };
}

/** Plays the drafted game (plan 08) and records its result and its map. */
export function playResult(
	state: SeriesState,
	config: SeriesConfig,
	options: PlayOptions,
): Outcome<SeriesState> {
	const drafted = draftedGame(state, config, options);
	if (!drafted.ok) return drafted;
	const game = playGame(drafted.setup);
	return finishGame(state, game.winner, game.facts, game.edge, game.snapshots);
}

/** `playResult` for a series nobody opens: its map is not captured (#1751). */
export function playResultOnly(
	state: SeriesState,
	config: SeriesConfig,
	options: PlayOptions,
): Outcome<MaplessSeries> {
	const drafted = draftedGame(state, config, options);
	if (!drafted.ok) return drafted;
	const game = playGameFacts(drafted.setup);
	return finishGame(state, game.winner, game.facts, game.edge);
}
