import { expect, test } from "vitest";
import { viewMatch } from "../draft/match-view";
import type { RunningSeason, SeasonContent, SeasonSession } from "./handlers";
import { accepted, client, season, teams, window } from "./season.fixtures";
import { playDay } from "./season-day";
import {
	closedSeriesMatch,
	closedSeriesSummary,
	seriesMatch,
	seriesSummary,
} from "./season-records";
import { playSeasonSeries } from "./season-series";

// #1595: an AI series is played again with the players of the day it was
// played, although they changed later. Its record carries only what differed
// that day from the career's own content.

const plan = {
	...season,
	competitions: [
		{
			...season.competitions[0],
			stages: [
				{
					id: "split",
					window,
					entrants: {
						kind: "fixed",
						teams: teams.slice(0, 2).map(({ id }) => id),
					},
					play: { type: "roundRobin", size: 2, rounds: 1, bestOf: 1 },
				},
			],
		},
	],
};

const opened = (): SeasonSession & { readonly season: RunningSeason } => {
	const core = client();
	accepted(core.send("season.create", plan));
	const state = core.state();
	if (!state.season) throw new Error("no season");
	return { ...state, season: state.season };
};

/** `copy` once its player `id` has changed, as a year older would leave them. */
function grown(copy: SeasonContent, id: string, by: number): SeasonContent {
	return {
		...copy,
		content: {
			...copy.content,
			players: copy.content.players.map((player) =>
				player.id === id ? { ...player, level: by, mains: [] } : player,
			),
		},
		match: {
			...copy.match,
			players: copy.match.players.map((player) =>
				player.id === id
					? { ...player, attributes: { ...player.attributes, lanes: by } }
					: player,
			),
		},
		roster: { players: copy.content.players, original: copy },
	};
}

/** The season's only series, played while the season has `content`. */
function played(content?: SeasonContent) {
	const start = opened();
	const running = { ...start.season, content: content ?? start.season.content };
	const day = running.calendar[0]?.series[0]?.day ?? 0;
	const done = playDay({ ...start, season: running }, { day });
	if (!done.ok) throw new Error(JSON.stringify(done.error));
	const after = done.state.season;
	const [record] = after?.records.values() ?? [];
	if (!after || !record) throw new Error("nothing played");
	return { state: done.state, season: after, record };
}

test("a series is played again with its players as they were that day", () => {
	const copy = opened().season.content;
	const then = grown(copy, "forge-top", 1);
	const { state, season, record } = played(then);
	const whole = playSeasonSeries(
		then,
		record.fixture,
		record.seed,
		record.fearless,
		record.seriesStage,
	);
	if (!whole.ok) throw new Error("series");
	const first = viewMatch(whole.state, { game: 1 });
	const params = { series: record.id, game: 1 };
	expect(seriesMatch(state, params)).toEqual(first);
	const later = {
		...state,
		season: { ...season, content: grown(copy, "forge-top", 99) },
	};
	expect(seriesMatch(later, params)).toEqual(first);
	// Once its season is closed only the career's own content is left.
	expect(closedSeriesMatch(copy, record, params)).toEqual(first);
	expect(closedSeriesSummary(record)).toEqual(
		seriesSummary(state, { series: record.id }),
	);
	// The players of the career's content would give another game.
	const { starters: _, ...without } = record;
	expect(closedSeriesMatch(copy, without, params)).not.toEqual(first);
});

test("the record carries only what changed in its starters", () => {
	const copy = opened().season.content;
	expect(played().record).not.toHaveProperty("starters");
	expect(played(grown(copy, "shoal-top", 1)).record.starters).toEqual([
		{
			id: "shoal-top",
			content: { level: 1, mains: [] },
			match: {
				attributes: expect.objectContaining({ lanes: 1 }),
			},
		},
	]);
	// Whoever does not play leaves nothing.
	expect(played(grown(copy, "sunspoke-top", 1)).record).not.toHaveProperty(
		"starters",
	);
});

test("a series of another season is not the running one's", () => {
	const { state, record } = played();
	const of = (season: number) =>
		seriesSummary(state, { series: record.id, season });
	expect(of(2026)).toEqual(seriesSummary(state, { series: record.id }));
	expect(of(2025)).toMatchObject({ error: { code: "unknown-series" } });
	expect(
		seriesMatch(state, { series: record.id, game: 1, season: 2025 }),
	).toMatchObject({ error: { code: "unknown-series" } });
});
