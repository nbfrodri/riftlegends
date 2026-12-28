import { join } from "node:path";
import { DatabaseSync, StatementSync } from "node:sqlite";
import {
	careerContent,
	dayReached,
	type Fact,
	projectFacts,
	saveCareer,
} from "@rift-legends/core";
import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { careerCore } from "../../core/career/career.fixtures";
import { careerLibrary, createCareer, openCareer } from "../index";
import { readProjections } from "../projection-reads";
import { label, meta, peek, storedFacts, tempDir } from "./toy";

const dir = tempDir();
const teams = ["a", "b", "c", "d"].map((id, i) => ({
	id,
	competition: "league",
	region: "region",
	rank: i + 1,
}));
const career = { type: "career.created", team: "a" };
const season = {
	type: "season.created",
	year: 2026,
	teams,
	competitions: [
		{
			id: "league",
			stages: [{ id: "final", play: { type: "singleElim" } }],
		},
	],
};
const series = (day: number, a = "a", b = "b") => ({
	type: "competition.seriesRecorded",
	competition: "league",
	stage: "final",
	day,
	teams: [a, b],
	winner: b,
	score: [1, 2],
	tiebreaker: false,
});
const log = [
	career,
	season,
	series(3),
	series(3, "c", "d"), // Sunday, January 4
	{
		type: "competition.seriesPending",
		competition: "league",
		stage: "final",
		day: 4,
	},
	series(4),
	series(18),
	{
		type: "competition.stageFinished",
		competition: "league",
		stage: "final",
		standings: [],
	},
].map((fact, position) => ({ ...fact, position }));
const content = JSON.stringify({
	match: { teams: teams.map(({ id }) => ({ id, rating: 100 })) },
});

function record(facts: readonly Fact[]) {
	const position = facts[0]?.position ?? 0;
	return {
		position: position + facts.length,
		state: "{}",
		gameDate: "2026-01-01",
		last: { expectedPosition: position, key: "", facts },
	};
}

it("P1 records both perspectives from the content copy and only career competitions", () => {
	const path = join(dir(), "career.sqlite");
	const store = createCareer(path, {
		meta,
		content,
		record: record(log.slice(0, 3)),
	});
	try {
		const { rankingSeries, rankingWeeks } = peek(path, readProjections);
		const weights = {
			year: 2026,
			position: 2,
			week: 0,
			competition: "league",
			stage: "final",
			before: 1600,
			expected: 5000,
			k: 24,
			m: 12500,
		};
		expect(rankingSeries).toEqual([
			{ ...weights, team: "a", opponent: "b", score: [1, 2], change: -15 },
			{ ...weights, team: "b", opponent: "a", score: [2, 1], change: 15 },
		]);
		expect(rankingWeeks).toEqual([]);
	} finally {
		store.close();
	}
	const outside = [
		season,
		series(0),
		career,
		season,
		{ ...series(0), competition: "scrim" },
	].map((fact, position) => ({ ...fact, position }));
	expect(projectFacts(null, outside).rows.rankingSeries).toEqual([]);
	const sunday = projectFacts(null, log.slice(0, 4));
	const practice = projectFacts(sunday.context, [
		{ ...series(4), competition: "scrim", position: 4 },
	]);
	expect(practice.rows.rankingWeeks).toEqual([]);
	expect(practice.context?.ranking).toEqual(sunday.context?.ranking);
});

it("P2 closes on Monday before the pending series, skips empty weeks and closes the last stage", () => {
	const sunday = projectFacts(null, log.slice(0, 4));
	expect(sunday.rows.rankingWeeks).toEqual([]);
	const monday = projectFacts(sunday.context, log.slice(4, 5));
	const weeks = monday.rows.rankingWeeks;
	expect(weeks).toHaveLength(4);
	expect(weeks.map(({ place }) => place)).toEqual([1, 2, 3, 4]);
	for (const { team, points } of weeks) {
		const row = sunday.rows.rankingSeries.find((r) => r.team === team);
		expect(points).toBe((row?.before ?? 0) + (row?.change ?? 0));
	}
	const rest = projectFacts(monday.context, log.slice(5)).rows.rankingWeeks;
	expect(rest.map((r) => r.week)).toEqual([1, 1, 1, 1, 3, 3, 3, 3]);
	expect(rest.find((r) => r.team === "c")?.points).toBe(
		weeks.find((r) => r.team === "c")?.points,
	);
});

it("P2 closes the week once the date reached passes Sunday, before the next series", () => {
	// Sunday's series are over and the career waits on Monday (day 4), with
	// nothing played yet: the week is over, as the season overview shows.
	const paused = projectFacts(null, log.slice(0, 4), [], 4);
	const weeks = paused.rows.rankingWeeks;
	expect(weeks.map(({ week, place }) => [week, place])).toEqual([
		[0, 1],
		[0, 2],
		[0, 3],
		[0, 4],
	]);
	expect(weeks).toEqual(
		projectFacts(null, log.slice(0, 5)).rows.rankingWeeks.slice(0, 4),
	);
	// Still on Sunday, with a batch of its series to come: the week goes on.
	expect(projectFacts(null, log.slice(0, 3), [], 3).rows.rankingWeeks).toEqual(
		[],
	);
	// The next series of the new week does not close it twice.
	const rest = projectFacts(paused.context, log.slice(4)).rows.rankingWeeks;
	expect(rest.map((r) => r.week)).toEqual([1, 1, 1, 1, 3, 3, 3, 3]);
});

it("P3 carries the same ranking across arbitrary cuts, including between Sunday series", async () => {
	const whole = projectFacts(null, log);
	expect(whole.rows.rankingSeries).toHaveLength(8);
	await fc.assert(
		fc.property(
			fc.uniqueArray(fc.integer({ min: 1, max: log.length - 1 })),
			(cuts) => {
				let from = 0;
				let context = null;
				const batches = [];
				for (const to of [...cuts.sort((a, b) => a - b), log.length]) {
					const batch = projectFacts(context, log.slice(from, to));
					batches.push(batch.rows);
					context = batch.context;
					from = to;
				}
				expect(batches.flatMap((r) => r.rankingSeries)).toEqual(
					whole.rows.rankingSeries,
				);
				expect(batches.flatMap((r) => r.rankingWeeks)).toEqual(
					whole.rows.rankingWeeks,
				);
				expect(context).toEqual(whole.context);
			},
		),
		{ examples: [[[3]]] },
	);
});

function revertToV4(path: string) {
	const db = new DatabaseSync(path);
	try {
		db.exec(`
			UPDATE projections_meta SET version = 4;
			ALTER TABLE projections_meta DROP COLUMN reached;
			DROP TABLE projections_ranking_series;
			DROP TABLE projections_ranking_weeks;
		`);
	} finally {
		db.close();
	}
}

it("P3/P4 reopens midweek and rebuilds v4 from the saved ratings and facts", () => {
	const path = join(dir(), "career.sqlite");
	createCareer(path, {
		meta,
		content,
		record: record(log.slice(0, 3)),
	}).close();
	const store = openCareer(path);
	store.save(record(log.slice(3)));
	const rows = peek(path, readProjections);
	store.close();
	expect(rows.rankingWeeks).toHaveLength(12);
	const facts = storedFacts(path);
	revertToV4(path);
	const rebuilt = openCareer(path);
	try {
		expect(peek(path, readProjections)).toEqual(rows);
	} finally {
		rebuilt.close();
	}
	expect(storedFacts(path)).toEqual(facts);
});

/** Play the first round on Sunday and pause before Monday's first series. */
function pausedOnMonday() {
	const game = careerCore();
	const facts = game.send("career.create", {
		team: "forge",
		content: "fictional",
		seed: 3,
	});
	const session = game.session();
	const { career: created } = session.state;
	const running = created?.season.season;
	if (!created || !running) throw new Error("Missing season");
	// Move the fictional Thursday/Friday opener to January 4 and 5, 2026.
	const calendar = running.calendar.map((entry) => ({
		...entry,
		series: entry.series.map((slot) => ({ ...slot, day: slot.day - 4 })),
	}));
	const season = { ...created.season, season: { ...running, calendar } };
	game.restore({
		...session,
		state: { ...session.state, career: { ...created, season } },
	});
	facts.push(...game.send("season.playDay", { day: 3 }));
	const series = game.season()?.season?.pending;
	facts.push(...game.send("season.simulateSeries", { series }));
	facts.push(...game.send("season.playDay", { day: 3 }));
	const { state } = game.session();
	const reached = dayReached(state);
	expect(reached).toBe(4);
	const careers = careerLibrary(join(dir(), "careers"));
	const store = careers.create("first", {
		label,
		meta,
		content: careerContent(state),
		record: {
			...record(facts as Fact[]),
			...saveCareer(state),
			gameDate: "2026-01-04",
			reached,
		},
	});
	try {
		const rows = peek(join(dir(), "careers", "first.sqlite"), readProjections);
		expect(rows.rankingWeeks).toHaveLength(running.graph.teams.size);
		return { careers, rows };
	} finally {
		store.close();
	}
}

it("P2/P4 keeps the closed week on Monday when rebuilding v4 without reached", () => {
	const { careers, rows } = pausedOnMonday();
	revertToV4(join(dir(), "careers", "first.sqlite"));
	const rebuilt = careers.open("first");
	try {
		expect(
			peek(join(dir(), "careers", "first.sqlite"), readProjections),
		).toEqual(rows);
	} finally {
		rebuilt.close();
	}
});

it("P2/P4 keeps the closed week on Monday immediately after export and import", async () => {
	const { careers, rows } = pausedOnMonday();
	const file = join(dir(), "monday.rlcareer");
	await careers.export("first", file);
	await careers.import("copy", file);
	const copy = careers.open("copy");
	try {
		expect(
			peek(join(dir(), "careers", "copy.sqlite"), readProjections),
		).toEqual(rows);
	} finally {
		copy.close();
	}
});

it("P4 rebuilds a current version that lost a table, so the next save works", () => {
	const played = (name: string, lose?: string) => {
		const path = join(dir(), name);
		createCareer(path, {
			meta,
			content,
			record: { ...record(log.slice(0, 4)), reached: 4 },
		}).close();
		if (lose) {
			const db = new DatabaseSync(path);
			try {
				db.exec(`DROP TABLE ${lose}`);
			} finally {
				db.close();
			}
		}
		const store = openCareer(path);
		try {
			expect(peek(path, readProjections).rankingWeeks).toHaveLength(4);
			store.save(record(log.slice(4)));
			return peek(path, readProjections);
		} finally {
			store.close();
		}
	};
	const whole = played("whole.sqlite");
	expect(played("weeks.sqlite", "projections_ranking_weeks")).toEqual(whole);
	expect(played("honours.sqlite", "projections_honours")).toEqual(whole);
});

// #1837: a rebuild reads the facts in batches, and only after the last one is
// the career at the day it has reached.
it("P2 closes the same weeks when an open rebuilds them from several batches", () => {
	const SERIES = 2_500;
	const perDay = 20;
	const played = Array.from({ length: SERIES }, (_, i) =>
		i % 2
			? series(Math.floor(i / perDay), "c", "d")
			: series(Math.floor(i / perDay)),
	);
	const facts = [career, season, ...played].map((fact, position) => ({
		...fact,
		position,
	}));
	const path = join(dir(), "career.sqlite");
	const reached = SERIES / perDay + 7;
	const store = createCareer(path, {
		meta,
		content,
		record: { ...record(facts), reached },
	});
	const whole = peek(path, readProjections);
	store.close();
	// The day reached closes a week that no series after it does.
	const unreached = projectFacts(null, facts).rows.rankingWeeks;
	expect(whole.rankingWeeks.length).toBeGreaterThan(unreached.length);

	const db = new DatabaseSync(path);
	db.exec("UPDATE projections_meta SET version = 0");
	db.close();
	const read: number[] = [];
	const { all } = StatementSync.prototype;
	const spy = vi
		.spyOn(StatementSync.prototype, "all")
		.mockImplementation(function (
			this: StatementSync,
			...args: Parameters<typeof all>
		) {
			const rows = all.apply(this, args);
			if (this.sourceSQL.includes("LIMIT ?")) read.push(rows.length);
			return rows;
		});
	const reopened = openCareer(path);
	spy.mockRestore();
	try {
		expect(read).toEqual([1_000, 1_000, SERIES + 2 - 2_000]);
		expect(peek(path, readProjections)).toEqual(whole);
	} finally {
		reopened.close();
	}
});
