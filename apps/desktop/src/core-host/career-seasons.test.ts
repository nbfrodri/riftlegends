import { join } from "node:path";
import { openCareer } from "@rift-legends/persistence";
import { describe, expect, it } from "vitest";
import { careerFolder, type Point, playCareer } from "./career.fixtures";

// #1429 (plan 14, P3; plan 13, «Ids de serie sin año»): a career plays its
// first season, passes the final stop and plays the second, in a real SQLite
// file. The second season repeats the first one's series ids, so its rows
// must not replace the first's; and closing it in the preseason or halfway
// through gives what playing on without closing gives.

const hosts = careerFolder();
/** Where the reference goes on from the first season of the career that closes. */
const forks = careerFolder();

const never = () => false;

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
	it("keeps every series of the first season as it was played", () => {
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
			close: never,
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
					type === "competition.stageFinished" ||
					type === "competition.qualified",
			),
			both.facts.find(
				({ type, year }) => type === "season.created" && year === 2027,
			),
		]);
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
		expect(reopened.facts).toEqual(reference.facts);
		expect(reopened.saved()).toEqual(reference.saved());
	});
});
