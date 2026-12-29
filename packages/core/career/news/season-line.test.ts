import { newsSeasonView } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { careerNewsSeason } from "./index";
import {
	careerAt,
	closing,
	fileOf,
	inPositions,
	moved,
	newsOf,
	opening,
	over,
	series,
	YEAR,
} from "./news.fixtures";
import type { NewsFile } from "./read";

// Plan 22 (#2043): the weeks that are over and the line of a season.

describe("the line of a season", () => {
	it("weighs each week that is over by what it told", () => {
		const facts = inPositions([
			...opening,
			moved("shoal-top", { fee: 1 }),
			moved("shoal-mid", {}),
			series(["shoal", "breakwater"], [2, 0], 25),
		] as never);
		const file = fileOf(facts);
		const season = newsSeasonView.parse(careerNewsSeason(over, file));
		expect(season).toEqual({
			year: YEAR,
			weeks: [
				{ week: 0, monday: -3, weight: 0 },
				{ week: 1, monday: 4, weight: 0 },
				{ week: 2, monday: 11, weight: 3 },
				{ week: 3, monday: 18, weight: 0 },
				{ week: 4, monday: 25, weight: 0 },
			],
		});
		expect(careerNewsSeason(over, file, YEAR + 5)).toBeNull();
	});

	it("reads again only the last week, the one that may still grow", () => {
		const read: number[] = [];
		let records = 0;
		const file = fileOf(
			inPositions([
				...opening,
				moved("shoal-top", {}),
				moved("shoal-mid", { day: 18 }),
			] as never),
		);
		const counted: NewsFile = {
			...file,
			trajectoryRows: () => {
				records++;
				return file.trajectoryRows();
			},
			newsRows: (week, ...rest) => {
				read.push(week.week);
				return file.newsRows(week, ...rest);
			},
		};
		const first = careerNewsSeason(over, counted);
		expect(read).toEqual([0, 2, 3]);
		expect(records).toBe(1);
		expect(careerNewsSeason(over, counted)).toEqual(first);
		expect(read).toEqual([0, 2, 3, 3]);
		expect(records).toBe(2);
	});

	it("has only the weeks of its year, up to its last one", () => {
		const next = { ...closing, year: YEAR + 1 };
		const file = fileOf(
			inPositions([
				...opening,
				moved("shoal-top", {}),
				next,
				moved("shoal-mid", { day: 2 }),
			] as never),
		);
		const weeksOf = (year: number) =>
			careerNewsSeason(over, file, year)?.weeks.map(({ week, weight }) => [
				week,
				weight,
			]);
		expect(weeksOf(YEAR)).toEqual([
			[0, 0],
			[1, 0],
			[2, 1],
		]);
		expect(weeksOf(YEAR + 1)).toEqual([[0, 1]]);
	});
});

describe("the weeks that are over", () => {
	const mine = moved("shoal-top", { to: "forge" });
	const refs = (...weeks: number[]) =>
		weeks.map((week) => ({ year: YEAR, week }));
	const fileWith = (...told: object[]) =>
		fileOf(inPositions([...opening, ...told] as never));

	it("are those before the one the career is in, with facts or without", () => {
		const file = fileWith(mine);
		// Sunday 17, Monday 18 and two weeks later.
		for (const [day, over] of [
			[17, [0, 1]],
			[18, [0, 1, 2]],
			[34, [0, 1, 2, 3, 4]],
		] as const) {
			const career = careerAt(day);
			const known = refs(...over);
			expect(newsOf(career, file)?.weeks).toEqual(known);
			expect(newsOf(career, file)).toMatchObject(known.at(-1) ?? {});
			const line = careerNewsSeason(career, file)?.weeks;
			expect(line?.map(({ week }) => week)).toEqual(over);
		}
	});

	it("leave out the one in play even once it has facts", () => {
		const file = fileWith(mine, moved("shoal-mid", { day: 18 }));
		expect(newsOf(careerAt(18), file)?.weeks).toEqual(refs(0, 1, 2));
		expect(careerNewsSeason(careerAt(18), file)?.weeks).toHaveLength(3);
		expect(careerNewsSeason(careerAt(25), file)?.weeks).toHaveLength(4);
	});

	it("make an old notice give way in a quiet week", () => {
		const file = fileWith(mine);
		expect(newsOf(careerAt(18), file)?.notice).not.toBeNull();
		expect(newsOf(careerAt(25), file)).toMatchObject({
			...{ week: 3, monday: 18, items: [], notice: null },
		});
		// The older one still tells its own.
		const past = newsOf(careerAt(25), file, { year: YEAR, week: 2 });
		expect(past?.items).toHaveLength(1);
	});

	it("weigh what is still saved in them, though already read", () => {
		const file = fileWith(mine);
		let known = file;
		const growing: NewsFile = {
			...file,
			newsWeeks: () => known.newsWeeks(),
			newsRows: (...args) => known.newsRows(...args),
		};
		const weights = () =>
			careerNewsSeason(careerAt(25), growing)?.weeks.map(
				({ weight }) => weight,
			);
		expect(weights()).toEqual([0, 0, 1, 0]);
		known = fileWith(mine, moved("shoal-mid", { fee: 5 }));
		expect(weights()).toEqual([0, 0, 3, 0]);
	});
});
