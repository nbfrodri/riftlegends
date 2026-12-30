import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { contentDatabase } from "@rift-legends/contracts";
import { careerLibrary, openCareer } from "@rift-legends/persistence";
import { describe, expect, it } from "vitest";
import { projections } from "../../../../packages/persistence/test/toy";
import {
	careerFolder,
	client,
	type Point,
	playCareer,
	saved,
} from "./career.fixtures";

// #1429 (plan 14, P3; plan 13, «Ids de serie sin año»): a career plays its
// first season, passes the final stop and plays the second, in a real SQLite
// file. The second season repeats the first one's series ids, so its rows
// must not replace the first's; and closing it in the preseason or halfway
// through gives what playing on without closing gives.

const hosts = careerFolder();
/** Where the reference goes on from the first season of the career that closes. */
const forks = careerFolder();

const never = () => false;

/** The years of the players as the career's file holds them (#1433). */
const yearsIn = ({ state }: ReturnType<typeof saved>): unknown[] =>
	JSON.parse(state[0].state).development;

/**
 * Shorter fictional leagues, so the seasons played in full stay quick: four
 * teams, or six with each day played one series at a time, so the career can
 * be closed halfway through a day.
 */
const league = 4;
const halfway = { league: 6, batch: 1 };

interface Row {
	readonly id: string;
	readonly record: string;
}

/** The series rows of a saved career whose key carries `year`. */
const rowsOf = (rows: readonly Row[], year: number) =>
	rows
		.filter(({ id }) => id.startsWith(`${year}:`))
		.map(({ id, record }) => ({ id: id.slice(`${year}:`.length), record }));

describe("a career that plays two seasons (#1429)", () => {
	it("keeps the first season through preseason, another year and export/import (P10)", async () => {
		const first = playCareer(hosts, {
			seed: 5,
			league,
			done: never,
			close: never,
		});
		const both = playCareer(hosts, {
			seed: 5,
			league,
			seasons: 2,
			done: never,
			close: (at) => at.preseason,
		});
		const firstRows: Row[] = first.saved().series;
		const series: Row[] = both.saved().series;
		expect(firstRows.length).toBeGreaterThan(0);
		expect(rowsOf(series, 2026)).toEqual(firstRows);
		// The second season's rows keep the plain ids: as many, none lost.
		const second = series.filter(({ id }) => !id.startsWith("2026:"));
		expect(second.map(({ id }) => id).sort()).toEqual(
			firstRows.map(({ id }) => id).sort(),
		);
		expect(second).not.toEqual(firstRows);
		const years = both.facts
			.filter(({ type }) => type === "season.created")
			.map(({ year }) => year);
		expect(years).toEqual([2026, 2027]);
		const store = openCareer(join(hosts.folder(), `${both.id}.sqlite`));
		const { boardFacts } = store.load();
		store.close();
		expect(boardFacts).toEqual([
			...first.facts.filter(
				({ type }) =>
					type === "season.created" ||
					type === "competition.stageFinished" ||
					type === "competition.qualified",
			),
			both.facts.find(
				({ type, year }) => type === "season.created" && year === 2027,
			),
		]);
		expect(both.closes.all).toBeGreaterThan(0);
		const read = (id: string) =>
			projections(join(hosts.folder(), `${id}.sqlite`));
		const before = read(first.id);
		const after = read(both.id);
		for (const key of ["honours", "placings", "rosters", "moves"] as const) {
			expect(after[key].filter((r) => r.year === 2026)).toEqual(before[key]);
			if (key !== "moves")
				expect(after[key].some((r) => r.year === 2027)).toBe(true);
		}
		const library = careerLibrary(hosts.folder());
		const file = join(forks.folder(), "history.rlcareer");
		await library.export(both.id, file);
		await library.import("rebuilt", file);
		expect(read("rebuilt")).toEqual(after);
		// Its players keep the years they have on them (#1433).
		const aged = yearsIn(both.saved());
		expect(aged.length).toBeGreaterThan(0);
		expect(yearsIn(saved(hosts.folder(), "rebuilt"))).toEqual(aged);
		const levels = (id: string) => {
			const core = hosts.host();
			const game = client(core);
			game.send("career.load", { id });
			const seen = game.query("content.database", {});
			core.receive({ id: 900, op: "end", sessionId: game.sessionId });
			return seen;
		};
		const restored = contentDatabase.parse(levels("rebuilt"));
		expect(restored).toEqual(levels(both.id));
		const changed = restored.players.filter((p) => p.development?.last);
		expect(changed.length).toBeGreaterThan(0);
		for (const player of changed) {
			const { peak, last } = player.development ?? {};
			for (const [key, change] of Object.entries(last?.changes ?? {}))
				expect(
					Math.sign(change[0] - (last?.before[key as "macro"] ?? change[0])),
				).toBe(Math.sign(change[1]));
			expect(peak?.min === peak?.max).toBe(player.team === "forge");
		}
		// #1835: without the closed season's rows it is not the career it was.
		const db = new DatabaseSync(join(hosts.folder(), "rebuilt.sqlite"));
		db.exec("DELETE FROM series WHERE id GLOB '2026:*'");
		db.close();
		expect(
			client(hosts.host()).attempt("career.load", { id: "rebuilt" }),
		).toMatchObject({ ok: false, error: { code: "career-damaged" } });
	});

	it("is saved with the date it rests on, before 1 January too (#1741)", () => {
		const rests: { day: number; date: string }[] = [];
		const { saved } = playCareer(hosts, {
			seed: 5,
			league,
			seasons: 2,
			close: never,
			done: (game) => {
				const { year, today } = game.query("season.overview", {}) as {
					year: number;
					today?: number;
				};
				if (year === 2027 && today !== undefined)
					rests.push({
						day: today,
						date: new Date(Date.UTC(2027, 0, 1 + today))
							.toISOString()
							.slice(0, 10),
					});
				return rests.length === 3;
			},
		});
		expect(rests[0]).toEqual({ day: -45, date: "2026-11-17" });
		expect(saved().meta).toMatchObject([{ game_date: rests.at(-1)?.date }]);
		expect(rests.at(-1)?.day).toBeLessThan(0);
	});

	it("closed in the preseason and halfway through the second season, plays as if it had never closed", () => {
		// Neither career closes in the first season, so it is played once (#1737).
		// The career that closes plays it in memory, rolls over and closes as
		// before; the reference goes on, never closing, from a copy of it taken
		// at the last command of that season.
		const closedAt: Point[] = [];
		const first = { preseason: true, midDay: true, midSeries: true };
		const reopened = playCareer(hosts, {
			seed: 5,
			...halfway,
			seasons: 2,
			done: never,
			fork: forks,
			close: (at) => {
				if (at.season !== 2) return false;
				const close =
					(at.preseason && first.preseason) ||
					(at.midDay && first.midDay) ||
					(at.midSeries && first.midSeries);
				if (at.preseason) first.preseason = false;
				if (at.midDay) first.midDay = false;
				if (at.midSeries) first.midSeries = false;
				if (close) closedAt.push(at);
				return close;
			},
		});
		const { forked } = reopened;
		if (!forked) throw new Error("The career never ended its first season");
		const reference = playCareer(forks, {
			seed: 5,
			...halfway,
			seasons: 2,
			done: never,
			close: never,
			from: forked,
		});
		expect(closedAt.some(({ preseason }) => preseason)).toBe(true);
		expect(closedAt.some(({ midDay }) => midDay)).toBe(true);
		expect(closedAt.some(({ midSeries }) => midSeries)).toBe(true);
		// It closed with its players a year older (#1433).
		expect(yearsIn(reopened.saved()).length).toBeGreaterThan(0);
		expect(reopened.facts).toEqual(reference.facts);
		expect(reopened.saved()).toEqual(reference.saved());
	});
});
