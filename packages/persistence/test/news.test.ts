import { join } from "node:path";
import type { Fact } from "@rift-legends/core";
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	fileOf,
	game,
	inPositions,
	moved,
	opening,
	series,
	YEAR,
} from "../../core/career/news/news.fixtures";
import { type CareerStore, createCareer } from "../index";
import { meta, tempDir } from "./toy";

// Plan 22 (#2081): what the news read of earlier weeks, only the rows they
// ask for, as the fold of every fact gives it.

const dir = tempDir();
const CLUBS = ["forge", "shoal", "breakwater"] as const;
const pairs = [
	[CLUBS[0], CLUBS[1]],
	[CLUBS[1], CLUBS[2]],
	[CLUBS[2], CLUBS[0]],
] as const;
/** A signing and a series each week, and a player who is left without a club. */
const facts: Fact[] = inPositions([
	...opening,
	...[4, 11, 18, 25].flatMap((day, index) => {
		const [a, b] = pairs[index % pairs.length] ?? pairs[0];
		return [
			moved(`signed-${day}`, { day, to: a }),
			{ type: "contract.expired", day, player: `left-${day}`, team: b },
			game([a, b]),
			series([a, b], [1, 0], day),
		];
	}),
] as never);
const folded = fileOf(facts);

describe("the earlier facts the news read", () => {
	let store: CareerStore;
	beforeEach(() => {
		store = createCareer(join(dir(), "news.sqlite"), {
			meta,
			content: "{}",
			record: {
				position: facts.length,
				state: "{}",
				gameDate: `${YEAR}-01-01`,
				last: { expectedPosition: 0, key: "", facts },
			},
		});
	});
	// `tempDir` clears the folder after each test: Windows needs it closed first.
	afterEach(() => store.close());
	const before = fc.integer({ min: 0, max: facts.length });

	it("are the signings since a week, and nothing else", async () => {
		await fc.assert(
			fc.property(fc.integer({ min: 0, max: 6 }), before, (week, end) => {
				const read = store.newsTransfers(YEAR, week, end);
				expect(read).toEqual(folded.newsTransfers(YEAR, week, end));
			}),
		);
		expect(store.newsTransfers(YEAR, 0, facts.length)).toHaveLength(4);
	});

	it("are every series of a season, its winner first (#2234)", () => {
		const read = store.newsSeries(YEAR);
		expect(read).toHaveLength(4);
		expect(folded.newsSeries(YEAR)).toEqual(
			read.map((row) => expect.objectContaining(row)),
		);
		expect(store.newsSeries(YEAR + 1)).toEqual([]);
	});

	it("are the last series of a club, or of it against another", async () => {
		await fc.assert(
			fc.property(
				fc.constantFrom(...CLUBS),
				before,
				fc.option(fc.constantFrom(...CLUBS), { nil: undefined }),
				(club, end, rival) => {
					const read = store.newsLastSeries(club, end, rival);
					expect(read).toEqual(folded.newsLastSeries(club, end, rival));
				},
			),
		);
		expect(store.newsLastSeries("forge", facts.length)).toMatchObject({
			...{ year: YEAR, day: 25 },
		});
	});
});
