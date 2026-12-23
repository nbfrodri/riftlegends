import { ROLES } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { viewMatch } from "../draft/match-view";
import { recountCs } from "../match/recount-cs";
import { SIM_VERSION } from "../version";
import { type Core, core, season } from "./season-human.fixtures";
import { seriesMatch } from "./season-records";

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
function playAgainstTheGrain({ send, query }: Core, series: string) {
	const facts = send("season.playSeries", { series, timer: false });
	for (let guard = 0; guard < 400; guard++) {
		if (facts.some(({ type }) => type === "competition.seriesRecorded"))
			return facts;
		const view = query("draft.view", {}) as unknown as DraftView;
		const { turn } = view;
		if (view.phase === "result") facts.push(...send("match.play", {}));
		else if (turn?.team !== "forge") facts.push(...send("draft.ai", {}));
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
function playUserSeries(client: Core) {
	client.send("season.create", season);
	const day = client.send("season.playDay", { day: 0 });
	const pending = day.find(({ type }) => type === "competition.seriesPending");
	const schedule = client.query("competition.schedule", {
		team: "forge",
	}) as unknown as { id: string; day: number }[];
	const id = schedule.find(({ day }) => day === pending?.day)?.id as string;
	expect(id).toBeDefined();
	return { id, facts: playAgainstTheGrain(client, id) };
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

test("#1174: a stored series shows the CS of its facts, not the CS it saved", () => {
	const client = core();
	const { id } = playUserSeries(client);
	const state = client.state();
	const season = state.season;
	const record = season?.records.get(id);
	if (!season || !record?.timeline) throw new Error("record");
	const views = record.games.map((_, i) =>
		client.query("match.view", { game: i + 1 }),
	);
	// A career saved before #1174 kept a cosmetic CS in every snapshot.
	const legacy = {
		...record.timeline,
		maps: record.timeline.maps.map((snapshots) =>
			snapshots.map((snapshot) => ({
				...snapshot,
				players: snapshot.players.map((p) => ({ ...p, cs: p.cs + 7 })),
			})),
		),
	};
	const saved = {
		...state,
		season: {
			...season,
			records: new Map(season.records).set(id, { ...record, timeline: legacy }),
		},
	};
	for (const [i, view] of views.entries())
		expect(seriesMatch(saved, { series: id, game: i + 1 })).toEqual(view);
});

test("#1869: a series of an older simulation keeps the CS it was played with", () => {
	const client = core();
	const { id } = playUserSeries(client);
	const state = client.state();
	const season = state.season;
	const record = season?.records.get(id);
	if (!season || !record?.timeline) throw new Error("record");
	const { matches, maps } = record.timeline;
	// What a game of version 76 saved: a minute of farm was the pro CS per
	// minute, with the time down already in it.
	const timeline = {
		matches,
		maps: maps.map((snapshots, game) =>
			recountCs(matches[game] ?? [], snapshots, season.content.match.rules, 76),
		),
	};
	expect(timeline).not.toEqual(record.timeline);
	const saved = {
		...state,
		season: {
			...season,
			records: new Map(season.records).set(id, {
				...record,
				versions: { ...record.versions, sim: 76 },
				timeline,
			}),
		},
	};
	for (const i of record.games.keys())
		expect(seriesMatch(saved, { series: id, game: i + 1 })).toEqual(
			viewMatch(timeline, { game: i + 1 }),
		);
});
