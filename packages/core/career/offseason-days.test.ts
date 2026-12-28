import { careerFacts, careerViews, encodeFact } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
	careerCore,
	type Fact,
	forgeAt,
	playToTheEnd,
	reread,
} from "./career.fixtures";
import { clubFansView } from "./club-fans-view";
import { pressContinue } from "./continue.fixtures";
import { dayReached } from "./day-reached";
import { askableBase } from "./finances";
import { managerTrajectory } from "./manager-history";
import { managerNews } from "./manager-news";
import {
	careerOf,
	change,
	type MarketGame,
	marketCareer,
	marketContent,
	marketOf,
	onDay,
} from "./market.fixtures";
import { seasonWindows } from "./market-calendar";
import { projectFacts } from "./projections";
import { isPreseason, lastDayOf, nextDay } from "./season-days";
import { trajectory } from "./trajectory";
import { dayOf } from "./waiting";
import { mondayOf, weekOf } from "./weeks";

// The days of a season without series (plan 17, W6 and W7; #1741): the next one
// opens in November, on negative days, and «Continuar» goes to each day of the
// market.

const OPENS = -45;

const overview = (game: Pick<MarketGame, "query">) =>
	game.query("season.overview", {}) as {
		year: number;
		day: number | null;
		today?: number;
	};
const sessionOf = (game: MarketGame) => careerOf(game).season;

let closed: { session: ReturnType<MarketGame["session"]>; facts: Fact[] };
/** Forge's first season played to the end, and the next one just opened. */
function offseason() {
	const game = careerCore({ fictional: marketContent() });
	if (closed) game.restore(closed.session);
	else {
		const facts = game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 7,
		});
		facts.push(...playToTheEnd(game, "forge", () => 100));
		closed = { session: game.session(), facts };
	}
	const facts = game.send("career.nextSeason", {});
	return { game, facts };
}

const reached = (facts: readonly Fact[]) =>
	facts.flatMap(({ type, day }) => (type === "career.dayReached" ? [day] : []));

describe("the offseason before 1 January (W7)", () => {
	it("opens on the day of its window, and says so", () => {
		const { game, facts } = offseason();
		expect(seasonWindows(marketOf(game).season)[0]?.openDay).toBe(OPENS);
		expect(reached(facts)).toEqual([OPENS]);
		for (const fact of facts)
			if (fact.type === "career.dayReached") careerFacts.schema.parse(fact);
		expect(dayOf(sessionOf(game))).toBe(OPENS);
		expect(dayReached(game.session().state)).toBe(OPENS);
		expect(overview(game)).toMatchObject({ day: OPENS + 7, today: OPENS });
		expect(game.query("career.overview", {}).day).toBe(OPENS);
	});

	it("works the windows out once for the season's formats and year", () => {
		const { season } = marketOf(offseason().game);
		const windows = seasonWindows(season);
		expect(seasonWindows({ ...season })).toBe(windows);
		expect(seasonWindows({ ...season, year: 2028 })).not.toEqual(windows);
		const formats = [...season.formats];
		expect(seasonWindows({ ...season, formats })).toEqual(windows);
	});

	it("the market is open from the first day", () => {
		const { game } = offseason();
		expect(game.query("market.overview", {}).window).toEqual({
			status: "open",
			closes: 4,
		});
	});

	it("starts the first season on the eve of 1 January, with nothing reached", () => {
		const game = marketCareer();
		expect(lastDayOf(sessionOf(game))).toBeUndefined();
		expect(dayOf(sessionOf(game))).toBe(-1);
		expect(overview(game)).toMatchObject({ day: 4, today: 0 });
	});
});

describe("the market's days without series (W6)", () => {
	it("rests on each of them, in order, until the first series", () => {
		const { game } = offseason();
		const days: number[] = [];
		while (overview(game).day !== 7) {
			const { day } = overview(game);
			const facts = game.send("season.playDay", { day: day as number });
			expect(reached(facts)).toEqual([day]);
			expect(overview(game).today).toBe(day);
			days.push(day as number);
		}
		expect(days).toEqual([-38, -31, -24, -17, -10, -3, 4]);
		const facts = game.send("season.playDay", { day: 7 });
		expect(reached(facts)).toEqual([]);
		expect(overview(game)).not.toHaveProperty("today");
	});

	it("moves the date with every command, never ahead of what it has done", () => {
		const { game } = offseason();
		const date = () => overview(game).today ?? overview(game).day;
		for (let last = date(); overview(game).day !== null; ) {
			const idle = overview(game).today !== undefined;
			const day = overview(game).day as number;
			game.send("season.playDay", { day });
			const { pending } = sessionOf(game).season ?? {};
			if (pending) game.send("season.simulateSeries", { series: pending });
			if (overview(game).day === null) return;
			// From a day without series, the next one shows once it is reached.
			if (idle) expect(date()).toBeGreaterThanOrEqual(day);
			else expect(date()).toBeGreaterThanOrEqual(last as number);
			expect(date()).toBeLessThanOrEqual(overview(game).day as number);
			last = date();
		}
	});

	it("takes no other day", () => {
		const { game } = offseason();
		for (const day of [OPENS, -37, 7])
			expect(game.attempt("season.playDay", { day })).toMatchObject({
				ok: false,
				error: { code: "wrong-action", params: { expected: OPENS + 7 } },
			});
	});

	it("takes none once the season is over", () => {
		const { game } = offseason();
		game.restore(closed.session);
		expect(overview(game).day).toBeNull();
		for (const day of [1, 366])
			expect(game.attempt("season.playDay", { day })).toMatchObject({
				ok: false,
				error: { code: "wrong-action" },
			});
	});

	it("goes on with a day half played, and with the user's series", () => {
		const { game } = offseason();
		while (overview(game).day !== 7)
			game.send("season.playDay", { day: overview(game).day as number });
		game.send("season.playDay", { day: 7, maxSeries: 1 });
		const { season, dayLog } = sessionOf(game);
		expect(season?.pending !== undefined || dayLog !== undefined).toBe(true);
		expect(overview(game).day).toBe(7);
		expect(overview(game)).not.toHaveProperty("today");
	});

	it("gives the same facts whatever the size of the batches", () => {
		const play = (size: () => number) => {
			const { game } = offseason();
			// The offseason and two weeks of series after it.
			const over = () => (overview(game).day as number) > 21;
			return playToTheEnd(game, "forge", size, over).map(encodeFact);
		};
		const whole = play(() => 100);
		return fc.assert(
			fc.property(fc.array(fc.integer({ min: 1, max: 4 })), (sizes) => {
				let i = 0;
				expect(play(() => sizes[i++ % sizes.length] ?? 1)).toEqual(whole);
			}),
			{ numRuns: 5 },
		);
	});

	it("goes on the same after closing the career on any of them", () => {
		const { game } = offseason();
		const { game: again, facts: opened } = offseason();
		const facts = [...closed.facts, ...opened];
		for (let days = 0; days < 9; days++) {
			const { setup } = again.session().state;
			const state = { ...reread(again.session().state, facts), setup };
			again.restore({ ...again.session(), state });
			expect(overview(again)).toEqual(overview(game));
			const day = overview(game).day as number;
			const told = game.send("season.playDay", { day });
			const pending = sessionOf(game).season?.pending;
			if (pending)
				told.push(...game.send("season.simulateSeries", { series: pending }));
			const same = again.send("season.playDay", { day });
			if (pending)
				same.push(...again.send("season.simulateSeries", { series: pending }));
			expect(same).toEqual(told);
			facts.push(...told);
		}
	});
});

describe("a season with nothing played yet", () => {
	/** A season on `day`, with a series played on it or none at all. */
	const on = (day: number, played: boolean) => {
		const { game } = offseason();
		const { season } = sessionOf(game);
		if (!season) throw new Error("no season");
		if (played) onDay(game, day);
		else
			change(game, {
				season: { ...sessionOf(game), season: { ...season, reached: day } },
			});
		return game;
	};

	it.each([-45, -1, 0, 4])(
		"is still its preseason resting on day %i",
		(day) => {
			const game = on(day, false);
			expect(lastDayOf(sessionOf(game))).toBe(day);
			expect(isPreseason(sessionOf(game))).toBe(true);
			expect(askableBase(careerOf(game))).not.toBeNull();
			expect(
				clubFansView(game.session().state, { team: "forge" })?.preseason,
			).toBe(true);
		},
	);

	it.each([-1, 0, 7])("is not once a series is played on day %i", (day) => {
		const game = on(day, true);
		expect(lastDayOf(sessionOf(game))).toBe(day);
		expect(isPreseason(sessionOf(game))).toBe(false);
		expect(askableBase(careerOf(game))).toBeNull();
		expect(
			clubFansView(game.session().state, { team: "forge" })?.preseason,
		).toBe(false);
	});

	it("is not before the career has a season", () => {
		expect(isPreseason({})).toBe(false);
	});
});

describe("weeks, ranking and projections before 1 January", () => {
	it("keeps every day of the offseason in the opening week", () => {
		for (const year of [2026, 2027, 2028, 2029])
			for (let day = -60; day < 0; day++) expect(weekOf(year, day)).toBe(0);
		expect(mondayOf(2027, 0)).toBeLessThanOrEqual(0);
	});

	it("dates what happens on them, and closes no week", () => {
		const { game, facts } = offseason();
		const all = [...closed.facts, ...facts];
		while ((overview(game).day as number) < 0)
			all.push(
				...game.send("season.playDay", { day: overview(game).day as number }),
			);
		const { weeks, context } = {
			weeks: projectFacts(null, all as never).rows.weeks,
			context: projectFacts(null, all as never).context,
		};
		expect(context?.day).toBe(overview(game).today);
		expect(weeks.filter(({ year }) => year === 2027)).toEqual([
			expect.objectContaining({ week: 0 }),
		]);
		const day = dayReached(game.session().state);
		const { rankingWeeks } = projectFacts(null, all as never, [], day).rows;
		expect(rankingWeeks.filter(({ year }) => year === 2027)).toEqual([]);
	});
});

describe("a change of club as the season opens (Y1)", () => {
	it("ends one stretch and starts the other on its November day", () => {
		const { game, facts } = offseason();
		const offer = { offerId: "o1", team: "shoal", expires: 0 };
		change(game, { offers: [{ ...offer, kind: "preseason" } as never] });
		facts.push(...game.send("career.acceptOffer", { offerId: "o1" }));
		const { rows } = projectFacts(null, [...closed.facts, ...facts] as never);
		const told = careerViews.trajectory.parse(trajectory(rows));
		expect(told.stints).toMatchObject([
			{ year: 2026, team: "forge", from: null, to: null },
			{ year: 2027, team: "forge", from: null, to: OPENS },
			{ year: 2027, team: "shoal", from: OPENS, to: null },
		]);
		// Whoever takes the club the user left starts there that same day.
		const career = careerOf(game);
		const next = career.managers.find(({ team }) => team === "forge");
		if (!next) throw new Error("nobody took over");
		const ai = managerTrajectory(next, career.managers, rows);
		expect(careerViews.trajectory.parse(ai).stints.at(-1)).toMatchObject({
			year: 2027,
			team: "forge",
			from: OPENS,
			to: null,
		});
		expect(managerNews(career, rows.managers, ["forge"])).toMatchObject([
			{ team: "forge", former: true, hired: { id: next.id } },
		]);
	});
});

describe("a manager without a club", () => {
	it("goes through the market's days with no stops", () => {
		const { game } = offseason();
		change(game, {
			offers: [],
			sacked: { season: 2027, reason: "grave" },
			waitingSince: 0,
		});
		expect(overview(game)).not.toHaveProperty("stops");
		const { facts, stops } = pressContinue(game);
		expect(reached(facts).length).toBeGreaterThan(5);
		expect(stops).toEqual([]);
	});
});

describe("the first season of a content with no window", () => {
	it("plays from series to series", () => {
		const game = careerCore({ fictional: forgeAt() });
		game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 7,
		});
		const { season } = sessionOf(game);
		if (!season) throw new Error("no season");
		const formats = season.formats.map((format) => ({
			...format,
			kind: "international" as const,
		}));
		expect(
			nextDay({ ...sessionOf(game), season: { ...season, formats } }),
		).toBe(7);
	});
});
