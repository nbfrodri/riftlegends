import { DatabaseSync } from "node:sqlite";
import { marketLogStart } from "@rift-legends/core";
import { describe, expect, it, vi } from "vitest";
import { marketCareer, onDay } from "../../core/career/market.fixtures";
import * as calendar from "../../core/career/market-calendar";
import { readFactOfYear, readFactsSince } from "../market-log";
import { createProjections } from "../projections";

// Plan 17, G1 and V1 (#1887): the market's log reads only the facts since the
// window opened, so its cost does not grow with the career.

const TYPES = ["season.created", "market.offerMade"];
/** The facts of a career by season: `week` tells a series, the rest are its types. */
const SEASONS = [
	{ year: 2026, facts: ["season.created", "market.offerMade", 3, 8] },
	{
		year: 2027,
		facts: [
			"market.x",
			"season.created",
			"players.developed",
			"market.offerMade",
			2,
			"market.offerMade",
			9,
			"market.offerMade",
		],
	},
] as const;

function career(
	seasons: readonly {
		year: number;
		facts: readonly (string | number)[];
	}[] = SEASONS,
) {
	const db = new DatabaseSync(":memory:");
	db.exec(
		"CREATE TABLE facts (position INTEGER PRIMARY KEY, type TEXT, fact TEXT)",
	);
	createProjections(db);
	const fact = db.prepare("INSERT INTO facts VALUES (?, ?, ?)");
	const series = db.prepare(
		`INSERT INTO projections_ranking_series
		VALUES (?, ?, 'a', ?, 'b', 'c', 's', 1, 0, 0, 0, 0, 0, 0)`,
	);
	let position = 0;
	for (const { year, facts } of seasons)
		for (const entry of facts) {
			const type =
				typeof entry === "number" ? "competition.seriesRecorded" : entry;
			if (typeof entry === "number") series.run(year, position, entry);
			fact.run(position, type, JSON.stringify({ type, position }));
			position++;
		}
	const since = (year: number, week: number) =>
		readFactsSince(db, { year, week }, TYPES).map((own) => own.position);
	return { db, since };
}

describe("the facts since a week", () => {
	it("reads only offers since the earliest current window, including preseason", () => {
		const game = marketCareer();
		onDay(game, 200);
		const facts = Array.from({ length: 30 }, (_, week) => [
			"market.offerMade",
			week,
		]).flat();
		const { db, since } = career([{ year: 2026, facts }]);
		const windows = vi.spyOn(calendar, "seasonWindows");
		try {
			const offers = (days: number[]) => {
				windows.mockReturnValue(
					days.map((openDay, i) => ({
						league: String(i),
						kind: "between-splits",
						openDay,
						closeDay: 210,
					})),
				);
				const start = marketLogStart(game.session().state);
				if (!start) throw new Error("Missing market");
				return since(start.year, start.week).length;
			};
			expect(offers([160, -10])).toBe(30);
			expect(offers([])).toBe(30);
			expect(offers([160, 137])).toBe(10);
		} finally {
			windows.mockRestore();
			db.close();
		}
	});

	it("start after the last series before it", () => {
		const { since } = career();
		expect(since(2027, 9)).toEqual([9, 11]);
		expect(since(2027, 3)).toEqual([9, 11]);
		expect(since(2027, 10)).toEqual([11]);
	});

	it("reach the end of the season before when nothing was played", () => {
		const { since } = career();
		expect(since(2027, -7)).toEqual([5, 7, 9, 11]);
		expect(since(2026, -7)).toEqual([0, 1, 5, 7, 9, 11]);
	});

	it("read no older fact, even if it cannot be read", () => {
		const { db, since } = career();
		db.exec("UPDATE facts SET fact = 'damaged' WHERE position < 8");
		expect(since(2027, 9)).toEqual([9, 11]);
		expect(() => since(2026, -7)).toThrow();
	});
});

describe("the fact of a type in a year", () => {
	const told = (year: number, change = "") => {
		const { db } = career();
		db.exec(change);
		return readFactOfYear(db, year, "players.developed")?.position;
	};

	it("is found in the season in play and in a closed one", () => {
		expect(told(2027)).toBe(6);
		expect(
			told(2027, "DELETE FROM projections_ranking_series WHERE year = 2027"),
		).toBe(6);
	});

	it("is never that of the next year", () => {
		expect(told(2026)).toBeUndefined();
	});

	it("reads nothing after it, even if it cannot be read", () => {
		expect(
			told(2027, "UPDATE facts SET fact = 'damaged' WHERE position > 6"),
		).toBe(6);
	});
});
