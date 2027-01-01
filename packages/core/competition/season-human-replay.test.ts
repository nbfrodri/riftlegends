import { type MapSnapshot, ROLES } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { viewMatch } from "../draft/match-view";
import { recountCs } from "../match/recount-cs";
import { SIM_VERSION } from "../version";
import type { SeasonSession } from "./handlers";
import { type Core, core, season } from "./season-human.fixtures";
import {
	type SeriesRecord,
	type SeriesTimeline,
	seriesMatch,
} from "./season-records";

interface DraftView {
	phase: string;
	turn: { team: string; action: string; options?: string[] } | null;
	blue: { team: string; picks: string[] };
	red: { team: string; picks: string[] };
	availability: { champion: string; status: string }[];
}

/**
 * Plays the user's series with choices the coach AI would not make: the last
 * side option, no bans and the last free champion of the pool.
 */
function playAgainstTheGrain(
	{ send, query }: Core,
	series: string,
	afterMap: () => void,
) {
	const facts = send("season.playSeries", { series, timer: false });
	for (let guard = 0; guard < 400; guard++) {
		if (facts.some(({ type }) => type === "competition.seriesRecorded"))
			return facts;
		const view = query("draft.view", {}) as unknown as DraftView;
		const { turn } = view;
		if (view.phase === "result") {
			facts.push(...send("match.play", {}));
			afterMap();
		} else if (turn?.team !== "forge") facts.push(...send("draft.ai", {}));
		else if (turn.action === "side")
			facts.push(
				...send("side.choose", {
					team: "forge",
					choice: turn.options?.at(-1),
				}),
			);
		else if (turn.action === "ban")
			facts.push(...send("draft.ban", { team: "forge", champion: null }));
		else if (turn.action === "pick") {
			const free = view.availability.filter(({ status }) => status === "free");
			facts.push(
				...send("draft.pick", {
					team: "forge",
					champion: free.at(-1)?.champion,
				}),
			);
		} else {
			const mine = view.blue.team === "forge" ? view.blue : view.red;
			const roles = Object.fromEntries(
				ROLES.map((role, index) => [role, mine.picks[index]]),
			);
			facts.push(...send("draft.roles", { team: "forge", roles }));
		}
	}
	throw new Error("the series never ended");
}

/** Plays day 0 and then the user's series against the grain; its id and facts. */
function playUserSeries(client: Core, afterMap = () => {}) {
	client.send("season.create", season);
	const day = client.send("season.playDay", { day: 0 });
	const pending = day.find(({ type }) => type === "competition.seriesPending");
	const schedule = client.query("competition.schedule", {
		team: "forge",
	}) as unknown as { id: string; day: number }[];
	const id = schedule.find(({ day }) => day === pending?.day)?.id as string;
	expect(id).toBeDefined();
	return { id, facts: playAgainstTheGrain(client, id, afterMap) };
}

test("#726: the user's series keeps its timeline, whatever the versions", () => {
	const client = core();
	const { id, facts } = playUserSeries(client);
	expect(facts.some(({ type }) => type === "match.event")).toBe(true);
	const state = client.state();
	const season = state.season;
	const record = season?.records.get(id);
	if (!season || !record) throw new Error("record");
	expect(record).not.toHaveProperty("human");
	const games = record.games.length;
	const views = Array.from({ length: games }, (_, i) =>
		client.query("match.view", { game: i + 1 }),
	);
	// After an update the user's series is read as stored, not played again.
	const updated = {
		...state,
		season: {
			...season,
			records: new Map(season.records).set(id, {
				...record,
				versions: { sim: SIM_VERSION, content: record.versions.content + 1 },
			}),
		},
	};
	for (const [i, view] of views.entries())
		expect(seriesMatch(updated, { series: id, game: i + 1 })).toEqual(view);
});

test("#649: the user's series detail is the series the user played", () => {
	const client = core();
	const { id, facts } = playUserSeries(client);
	const games = facts.filter(({ type }) => type === "match.ended").length;
	expect(games).toBeGreaterThanOrEqual(2);

	const played = client.query("series.summary", {});
	expect(client.query("season.seriesSummary", { series: id })).toEqual(played);
	for (let game = 1; game <= games; game++)
		expect(client.query("season.matchView", { series: id, game })).toEqual(
			client.query("match.view", { game }),
		);
});

/** The state with what the season keeps of `series` changed. */
function savedAs(
	state: SeasonSession,
	series: string,
	change: Partial<SeriesRecord>,
): SeasonSession {
	const { season } = state;
	const record = season?.records.get(series);
	if (!season || !record) throw new Error("record");
	const records = new Map(season.records).set(series, { ...record, ...change });
	return { ...state, season: { ...season, records } };
}

/** The maps of a user's series, and what counts its CS as version `sim` did. */
function timelineOf(state: SeasonSession, series: string) {
	const record = state.season?.records.get(series);
	const rules = state.season?.content.match.rules;
	if (!record?.timeline || !rules) throw new Error("timeline");
	const { matches, maps } = record.timeline;
	const countedIn = (sim: number) => ({
		matches,
		maps: maps.map((snapshots, game) =>
			recountCs(matches[game] ?? [], snapshots, rules, sim),
		),
	});
	return { record, timeline: record.timeline, countedIn };
}

/** Every map of `series` shows what `timeline` has. */
function showsAs(
	state: SeasonSession,
	series: string,
	timeline: SeriesTimeline,
) {
	for (const i of timeline.maps.keys())
		expect(seriesMatch(state, { series, game: i + 1 })).toMatchObject(
			viewMatch(timeline, { game: i + 1 }),
		);
}

// #1174 came without a new version: some games of 38 kept the cosmetic CS.
test.each([37, 38])(
	"#1174: a series saved by version %i shows the CS of its facts, not the CS it saved",
	(sim) => {
		const client = core();
		const { id } = playUserSeries(client);
		const { record, countedIn } = timelineOf(client.state(), id);
		const counted = countedIn(sim);
		const legacy = {
			...counted,
			maps: counted.maps.map((snapshots) =>
				snapshots.map((snapshot) => ({
					...snapshot,
					players: snapshot.players.map((p) => ({ ...p, cs: p.cs + 7 })),
				})),
			),
		};
		const saved = savedAs(client.state(), id, {
			versions: { ...record.versions, sim },
			timeline: legacy,
		});
		showsAs(saved, id, counted);
	},
);

test("#1869: a series of an older simulation keeps the CS it was played with", () => {
	const client = core();
	const { id } = playUserSeries(client);
	const { record, timeline, countedIn } = timelineOf(client.state(), id);
	// What a game of version 76 saved: a minute of farm was the pro CS per
	// minute, with the time down already in it.
	const older = countedIn(76);
	expect(older).not.toEqual(timeline);
	const saved = savedAs(client.state(), id, {
		versions: { ...record.versions, sim: 76 },
		timeline: older,
	});
	showsAs(saved, id, older);
});

test("#1869: a series that goes on after an update keeps the CS of the maps played before it", () => {
	const client = core();
	let before: readonly MapSnapshot[] | undefined;
	// The first map was played by version 76; the update comes before the second.
	const { id } = playUserSeries(client, () => {
		if (before) return;
		client.edit((state) => {
			const { human, season } = state;
			if (!human || !season) throw new Error("series");
			const { matches, maps } = human.state;
			before = recountCs(
				matches[0] ?? [],
				maps[0] ?? [],
				season.content.match.rules,
				76,
			);
			expect(before).not.toEqual(maps[0]);
			const played = { ...human.state, maps: [before] };
			return { ...state, human: { ...human, state: played } };
		});
	});
	const { record, timeline, countedIn } = timelineOf(client.state(), id);
	expect(record.versions.sim).toBe(SIM_VERSION);
	expect(timeline.maps[0]).toEqual(before);
	// The maps after it, with the CS of this version. The facts do not have the
	// Farming that moves a jungler's (#2247): his is the one the game ended with.
	expect(timeline.maps.length).toBeGreaterThan(1);
	const laners = (maps: SeriesTimeline["maps"]) =>
		maps.slice(1).map((snapshots) =>
			snapshots.map((snapshot) => ({
				...snapshot,
				players: snapshot.players.filter(
					(_, i) => ROLES[i % ROLES.length] !== "jungle",
				),
			})),
		);
	expect(laners(timeline.maps)).toEqual(laners(countedIn(SIM_VERSION).maps));
	for (const [game, facts] of timeline.matches.entries()) {
		if (game === 0) continue;
		const ended = facts.find(({ type }) => type === "match.ended");
		expect(timeline.maps[game]?.at(-1)?.players.map((p) => p.cs)).toEqual(
			((ended?.players ?? []) as { cs: number }[]).map((line) => line.cs),
		);
	}
	showsAs(client.state(), id, timeline);
});
