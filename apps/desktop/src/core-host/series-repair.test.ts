import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { CONTENT_VERSION, careerContent } from "@rift-legends/core";
import {
	createCareer,
	MIGRATIONS,
	openCareer,
	persistCommand,
	recordOf,
} from "@rift-legends/persistence";
import { expect, it } from "vitest";
import { careerCore } from "../../../../packages/core/career/career.fixtures";
import {
	fullDiskError,
	label,
	meta,
	storedFacts,
} from "../../../../packages/persistence/test/toy";
import { careerSnapshot } from "./career";
import { careerFolder, client, forge } from "./career.fixtures";

const { folder, host } = careerFolder();

// Before #1845 the failed batch mutated the previous session's day log.
// The retry skipped that series and saved its row when it closed the day.
function playDay(id: string, fail: boolean, partial = false) {
	const path = join(folder(), `${id}.sqlite`);
	const game = careerCore();
	const { team, seed, content } = forge;
	game.send("career.create", { team, seed, content });
	const store = createCareer(path, {
		meta: { ...meta, contentVersion: CONTENT_VERSION },
		label: {
			...label,
			team,
			contentLabel: content,
			lastOpened: "2026-01-01T00:00:00.000Z",
		},
		content: careerContent(game.session().state),
		record: recordOf(game.session(), careerSnapshot),
	});
	const send = (kind: string, payload: object) => {
		const previous = game.session();
		game.send(kind, payload);
		store.save(recordOf(game.session(), careerSnapshot, previous.state));
	};
	try {
		const { day } = game.query("season.overview", {});
		send("season.playDay", { day });
		send("season.simulateSeries", { series: game.season()?.season?.pending });
		const batch = { day, maxSeries: 1 };
		send("season.playDay", batch);
		const before = game.session();
		const log = game.season()?.dayLog?.log;
		if (!log) throw new Error("expected a partial day");
		const response = game.attempt("season.playDay", batch);
		if (!response.ok) throw new Error(response.error.code);
		const failed = game.season()?.dayLog?.log;
		if (!failed) throw new Error("expected another batch");
		const missing = [...failed.records.keys()].at(-1);
		if (!missing) throw new Error("expected a series");
		if (fail) {
			const played = game.session();
			const failure = persistCommand(
				{
					...store,
					save: () => {
						throw fullDiskError(folder());
					},
				},
				() => ({ session: played, response }),
				before,
				batch,
				careerSnapshot,
			);
			expect(failure.response).toMatchObject({
				ok: false,
				error: { code: "save-failed", params: { reason: "disk-full" } },
			});
			Object.assign(log, failed);
			game.restore(failure.session);
			send("season.playDay", batch);
		} else store.save(recordOf(game.session(), careerSnapshot, before.state));
		if (game.season()?.dayLog) send("season.playDay", { day });
		if (partial) {
			const next = { day: game.query("season.overview", {}).day, maxSeries: 1 };
			send("season.playDay", next);
			if (!game.season()?.dayLog) {
				send("season.simulateSeries", {
					series: game.season()?.season?.pending,
				});
				send("season.playDay", next);
			}
			expect(game.season()?.dayLog).toBeDefined();
		}
		return { path, missing, projections: store.projections() };
	} finally {
		store.close();
	}
}

function reopen(id: string) {
	const core = host({ packaged: false });
	const game = client(core);
	const loaded = game.attempt("career.load", { id });
	return { core, game, loaded };
}

const recorded = (path: string) =>
	storedFacts(path).filter(({ type }) => type === "competition.seriesRecorded")
		.length;

it("repairs a lost batch exactly once on career.load (#1849)", () => {
	const clean = playDay("clean", false);
	const broken = playDay("broken", true);
	const { path } = broken;
	expect(broken.missing).toBe(clean.missing);
	const before = storedFacts(path);
	expect(recorded(path)).toBe(recorded(clean.path) - 1);
	expect(broken.projections.headToHead.length).toBe(
		clean.projections.headToHead.length - 1,
	);
	const first = reopen("broken");
	first.core.close();
	expect(first.loaded.ok).toBe(true);
	expect(recorded(path)).toBe(recorded(clean.path));
	const store = openCareer(path);
	try {
		expect(store.projections()).toEqual(clean.projections);
	} finally {
		store.close();
	}
	const facts = storedFacts(path);
	expect(facts.slice(0, before.length)).toEqual(before);
	const repaired = facts
		.slice(before.length)
		.map(({ fact }) => JSON.parse(fact));
	expect(repaired.every((fact) => fact.repair)).toBe(true);
	const all = storedFacts(clean.path);
	const start = before.findIndex((row, index) => row.fact !== all[index]?.fact);
	expect(start).toBeGreaterThan(0);
	expect(
		repaired.map(({ repair: _, position: __, ...fact }, index) => ({
			...fact,
			position: start + index,
		})),
	).toEqual(
		all
			.slice(start, start + repaired.length)
			.map(({ fact }) => JSON.parse(fact)),
	);
	const db = new DatabaseSync(path);
	db.exec("UPDATE projections_meta SET version=0");
	db.close();
	const second = reopen("broken");
	second.core.close();
	expect(storedFacts(path)).toEqual(facts);
	const rebuilt = openCareer(path);
	try {
		expect(rebuilt.projections()).toEqual(clean.projections);
	} finally {
		rebuilt.close();
	}
	const { game } = reopen("broken");
	const { day } = game.query("season.overview", {});
	expect(game.attempt("season.playDay", { day, maxSeries: 1 })).toMatchObject({
		ok: true,
	});
});

it("finds the gap even with a later day still in progress", () => {
	const clean = playDay("complete", false, true);
	const { path } = playDay("partial", true, true);
	const store = openCareer(path);
	try {
		expect(recorded(path)).toBe(recorded(clean.path));
		expect(store.projections()).toEqual(clean.projections);
	} finally {
		store.close();
	}
});

it.each(["sim", "content"])(
	"reports missing stats without writing for another %s version",
	(version) => {
		const { path, missing } = playDay("old", true);
		const db = new DatabaseSync(path);
		db.prepare(
			"UPDATE series SET record=json_remove(json_set(record, ?, 0), '$.fixture') WHERE id=?",
		).run(`$.versions.${version}`, missing);
		db.close();
		const before = readFileSync(path);
		const store = openCareer(path);
		store.close();
		expect(readFileSync(path).equals(before)).toBe(true);
		const { game } = reopen("old");
		expect(game.query("career.overview", {})).toMatchObject({
			missingSeries: 1,
		});
		expect(
			game.ask("season.matchView", { series: missing, game: 1 }),
		).toMatchObject({
			ok: false,
			error: {
				code: "replay-unavailable",
				params: { series: missing, missingStats: 1 },
			},
		});
	},
);

it("rolls back the repair and any pending migration when a write fails", () => {
	const { path } = playDay("abort", true);
	const db = new DatabaseSync(path);
	db.exec(
		"CREATE TRIGGER fail BEFORE UPDATE ON state BEGIN SELECT RAISE(ABORT, 'write failed'); END",
	);
	db.close();
	const before = readFileSync(path);
	expect(() => openCareer(path, [...MIGRATIONS, {}]).close()).toThrow(
		"write failed",
	);
	expect(readFileSync(path).equals(before)).toBe(true);
});

it("does not rewrite a healthy career", () => {
	const { path } = playDay("healthy", false);
	const before = readFileSync(path);
	openCareer(path).close();
	expect(readFileSync(path).equals(before)).toBe(true);
});
