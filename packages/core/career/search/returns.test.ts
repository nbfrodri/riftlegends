import {
	careerFacts,
	marketSearches,
	playerId,
	type SavedSearches,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import type { Fact } from "../career.fixtures";
import { pressContinue } from "../continue.fixtures";
import { appoint, delegate } from "../director.fixtures";
import {
	careerOf,
	change,
	enrich,
	type MarketGame,
	marketOf,
	playDay,
	sign,
} from "../market.fixtures";
import { seasonWindows } from "../market-calendar";
import { playerIn } from "../market-people";
import { setLevels } from "../market-players.fixtures";
import { usualSalary } from "../market-seen";
import { playYear } from "../market-years.fixtures";
import { reopened, staffMarket } from "../staff-market.fixtures";
import { searchPlayers } from "./players";
import { lastDay, need, others, rest, target } from "./search.fixtures";
import { foldSearch } from "./state";

const searches = (game: MarketGame) =>
	marketSearches.parse(game.query("market.searches", {}));

function levels(game: MarketGame, level: number) {
	enrich(game, "forge");
	game.move({
		type: "contract.released",
		player: "sunspoke-mid",
		team: "sunspoke",
	});
	setLevels(game, {
		"forge-top": 50,
		[target]: level,
		...Object.fromEntries(others.map((id) => [id, 60])),
	});
	sign(game, target, { buyout: 50_000 });
}

function dueOn(day: number, seed = 7) {
	const game = staffMarket({ seed });
	rest(game, day - 10);
	game.send("search.start", { person: "cy", need });
	rest(game, day - 1);
	return game;
}

const finish = (facts: readonly Fact[]) =>
	careerFacts.schema.parse(facts.find((f) => f.type === "search.finished"));

it("E3: only the return day's candidates are kept, without prices or wages", () => {
	const game = dueOn(-10);
	levels(game, 100);
	const ranked = () => searchPlayers(marketOf(game), need, 66).candidates;
	expect(ranked().some((c) => c.player === target)).toBe(true);
	const { market } = careerOf(game);
	change(game, {
		market: { ...market, joined: { [playerId.parse(target)]: 2026 } },
	});
	setLevels(game, { "sunspoke-top": 80 });
	const facts = game.send("season.playDay", { day: -10 });
	const candidates = ranked()
		.filter(({ player }) => player !== target)
		.map(({ player, reasons, interest }) => ({ player, reasons, interest }));
	expect(candidates.length).toBeGreaterThan(0);
	const found = { candidates };
	expect(finish(facts)).toMatchObject({ person: "cy", found });
	expect(careerOf(game).searches?.lists).toEqual([
		{ person: "cy", day: -20, until: -10, need, year: 2026, found },
	]);
	expect(game.query("market.appraisal", { player: target }).by).toBe("cy");
});

it("E3: an empty list keeps the limit that would admit a candidate", () => {
	const game = dueOn(-10);
	levels(game, 69);
	game.send("season.playDay", { day: -10 });
	expect(searches(game).lists[0]?.found).toEqual({ limit: { minLevel: 69 } });
});

it("E4: the offseason closes any unfinished order", () => {
	const game = staffMarket();
	rest(game, lastDay(game) - 10);
	game.send("search.start", { person: "cy", need });
	const { running } = searches(game);
	// A last series brought forward would leave it unfinished.
	playYear(game);
	expect(searches(game).available.map(({ inTime }) => inTime)).toEqual([false]);
	expect(running).toHaveLength(1);
	const facts = game.send("career.nextSeason", {});
	expect(finish(facts)).toMatchObject({ found: { closed: "seasonEnded" } });
	expect(searches(game)).toMatchObject({ running: [], lists: [] });
});

it("U1: a list says today's wage of each one and who has signed since", () => {
	const game = dueOn(-10);
	levels(game, 100);
	game.send("season.playDay", { day: -10 });
	const people = () => {
		const [list] = searches(game).lists;
		if (!list || !("candidates" in list.found)) throw new Error("no list");
		return list.found.candidates;
	};
	const [first] = people();
	if (!first) throw new Error("nobody");
	const { min, max } = usualSalary(
		marketOf(game),
		playerIn(marketOf(game), first.player) as never,
	);
	expect(first).toMatchObject({ salary: { min, max }, signed: false });
	const { market } = careerOf(game);
	change(game, { market: { ...market, joined: { [first.player]: 2026 } } });
	expect(people()[0]).toMatchObject({ player: first.player, signed: true });
	expect(careerOf(game).searches?.lists[0]?.found).not.toHaveProperty(
		"candidates.0.salary",
	);
});

it("U1: a list says whose club cannot sell while the user can buy", () => {
	const game = dueOn(-10);
	levels(game, 100);
	game.send("season.playDay", { day: -10 });
	const clubClosed = () => {
		const [list] = searches(game).lists;
		if (!list || !("candidates" in list.found)) throw new Error("no list");
		return list.found.candidates.find(({ player }) => player === target)
			?.clubClosed;
	};
	expect(clubClosed()).toBe(false);
	// His league has no window open; the user's does.
	const { career, season } = marketOf(game);
	const { graph } = season;
	const abroad = [...graph.teams].map(
		([id, team]) =>
			[id, id === "shoal" ? { ...team, competition: "LCK" } : team] as const,
	);
	const moved = { ...season, graph: { ...graph, teams: new Map(abroad) } };
	change(game, {
		season: { ...career.season, season: moved as typeof season },
	});
	expect(clubClosed()).toBe(true);
	// With the user's closed too, the header of the Market says it for all.
	rest(game, 60);
	expect(clubClosed()).toBe(false);
});

it.each(["between rounds", "last day"])(
	"E5: Continue stops on delivery, %s",
	(when) => {
		const [window] = seasonWindows(marketOf(staffMarket()).season);
		if (!window) throw new Error("no market");
		const day = when === "last day" ? window.closeDay : -10;
		const game = dueOn(day);
		const { facts, stops } = pressContinue(game);
		expect(stops).toContainEqual({ kind: "search", id: `2026/${day}/cy` });
		expect(marketOf(game).day).toBe(day);
		expect(finish(facts)).toMatchObject({ person: "cy" });
	},
);

it("E3: whom the director is in talks with comes in the list, once signed no more", () => {
	const listed = (signs: boolean) => {
		const game = dueOn(-10);
		levels(game, 100);
		appoint(game);
		const instructions = signs ? {} : { maxFee: 0 };
		expect(delegate(game, { player: target, instructions }).ok).toBe(true);
		expect(target in careerOf(game).market.joined).toBe(signs);
		const found = finish(game.send("season.playDay", { day: -10 }));
		return JSON.stringify(found).includes(target);
	};
	expect(listed(false)).toBe(true);
	expect(listed(true)).toBe(false);
});

it("E5: a closed window brings the list without stopping", () => {
	const game = dueOn(5);
	const { facts, stops } = pressContinue(game);
	expect(finish(facts)).toMatchObject({ person: "cy" });
	expect(stops.some(({ kind }) => kind === "search")).toBe(false);
	expect(game.season()?.season?.pending).toBeDefined();
	expect(game.query("season.overview", {}).day).toBeGreaterThan(5);
});

it("E6: reopening and replaying the facts preserve the same searches", async () => {
	await fc.assert(
		fc.property(
			fc.nat(9999),
			fc.integer({ min: -20, max: -2 }),
			(seed, day) => {
				const game = dueOn(day, seed);
				const session = game.session();
				const loaded = reopened(game);
				const play = () => game.send("season.playDay", { day });
				const start = game.told.length;
				const facts = play();
				const saved = reopened(game).career?.searches;
				expect(saved?.lists).toHaveLength(1);
				game.restore({ ...session, state: loaded });
				game.told.length = start;
				expect(play()).toEqual(facts);
				expect(careerOf(game).searches).toEqual(saved);
				let rebuilt: SavedSearches | undefined;
				for (const row of game.told) {
					const fact =
						row.type.startsWith("search.") && careerFacts.schema.parse(row);
					if (
						fact &&
						(fact.type === "search.started" || fact.type === "search.finished")
					)
						rebuilt = foldSearch(rebuilt, fact, 2026);
				}
				expect(rebuilt).toEqual(saved);
			},
		),
		{ numRuns: 10 },
	);
});

it("E6: only the last five lists survive, newest first", () => {
	const game = staffMarket();
	const days = [-46, -36, -26, -16, -6, 4];
	for (const day of days) {
		rest(game, day - 10);
		game.send("search.start", { person: "cy", need });
		rest(game, day - 1);
		game.send("season.playDay", { day });
	}
	expect(searches(game).lists.map((list) => list.until)).toEqual(
		days.slice(1).reverse(),
	);
});

it("E7: a search during a series leaves its facts unchanged", () => {
	const series = (away: boolean) => {
		const game = staffMarket();
		if (away) game.send("search.start", { person: "cy", need });
		const first = playDay(game);
		expect(searches(game).running).toHaveLength(away ? 1 : 0);
		const facts = [...first];
		while (marketOf(game).day < 9) facts.push(...playDay(game));
		if (away) expect(searches(game).lists).toHaveLength(1);
		return facts
			.filter(({ type }) => /^(competition|draft|match|series)\./.test(type))
			.map(({ position: _, ...fact }) => fact);
	};
	const played = series(true);
	expect(played.some(({ type }) => type === "competition.seriesRecorded")).toBe(
		true,
	);
	expect(played).toEqual(series(false));
});
