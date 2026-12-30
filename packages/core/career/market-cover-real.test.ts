import { ROLES, type Role } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import { max } from "../math/int";
import {
	buy,
	careerOf,
	change,
	enrich,
	type MarketGame,
	marketOf,
	onDay,
} from "./market.fixtures";
import { seasonWindows, windowsOf } from "./market-calendar";
import { releaseFrom } from "./market-release";
import { playMarket } from "./market-rounds";
import { squadsOf } from "./market-squads";
import { playYear, realMarket, shortClubs } from "./market-years.fixtures";

// Plan 17, N2 and W5 (#1742), in the real leagues: whatever the user buys in
// the last days of a window, every club can go on playing.

/** The day after the last league closes its market of the preseason. */
const afterOffseason = (game: MarketGame) =>
	seasonWindows(marketOf(game).season)
		.filter(({ kind }) => kind === "offseason")
		.map(({ closeDay }) => closeDay)
		.reduce(max) + 1;

it("the last day of the LCS, both ADCs of a rival", { timeout: 60_000 }, () => {
	const game = realMarket(7, "Team Liquid");
	playYear(game, undefined, 20);
	expect(marketOf(game).day).toBe(20);
	enrich(game, "Team Liquid");
	const bots = squadsOf(marketOf(game)).byRole.get("bot") ?? [];
	const [first, second, ...others] = bots.filter(
		({ team }) => team === "Dignitas",
	);
	if (!first || !second || others.length) throw new Error("not two ADCs");
	expect(buy(game, first.id, "clause")).toBeNull();
	expect(buy(game, second.id, "clause")).toEqual({
		code: "roster-minimum",
		params: { role: "bot", team: "Dignitas" },
	});
	playYear(game, undefined, 23);
	expect(marketOf(game).day).toBe(23);
});

/** The market until `day`, as if nobody had played before it. */
function marketUntil(game: MarketGame, day: number) {
	change(game, playMarket(careerOf(game), day).career);
	onDay(game, day);
}

/** Everyone of a position in the rivals, club by club. */
const rivalsOf = (game: MarketGame, role: Role) =>
	[...(squadsOf(marketOf(game)).byRole.get(role) ?? [])]
		.filter(({ team }) => team !== careerOf(game).team)
		.sort((a, b) => ((a.team ?? "") < (b.team ?? "") ? -1 : 1));

// Without free agents, only the few players a league can spare replace anyone:
// the last one, or the only one a club can pay, has to be left for it.
it.each([
	{ seed: 7, day: 19, role: "top" },
	{ seed: 11, day: 11, role: "jungle" },
	{ seed: 42, day: 13, role: "top" },
	{ seed: 29, day: 1, role: "mid" },
	{ seed: 7, day: 1, role: "bot" },
	{ seed: 42, day: 11, role: "support" },
] as const)(
	"the user buys every $role they can from day $day, seed $seed",
	{
		timeout: 60_000,
	},
	({ seed, day, role }) => {
		const game = realMarket(seed, "Team Liquid");
		enrich(game, "Team Liquid");
		marketUntil(game, day);
		const end = afterOffseason(game);
		for (; marketOf(game).day < end; marketUntil(game, marketOf(game).day + 1))
			for (const { id } of rivalsOf(game, role)) buy(game, id, "clause");
		expect(shortClubs(game)).toEqual([]);
	},
);

/** Whether the user's club could release him. */
function letGo(game: MarketGame, id: string) {
	const { team } = careerOf(game);
	const player = id as Parameters<typeof releaseFrom>[1]["player"];
	const done = releaseFrom(marketOf(game), { team, player });
	if (done.ok) change(game, done.career);
	return done.ok;
}

// Released again, none of them can sign for anyone else this season, and LOUD
// was left without a top.
const RELEASED = [
	"Doran~73b6bb25f732b978",
	"Breathe",
	"Siwoo",
	"BrokenBlade",
	"HOYA",
	"PerfecT~b41c1200f21b87f0",
	"Clear~22ecf5dcffc78610",
	"Zika",
	"Casting",
	"TheShy",
	"Burdol",
	"Cube~ada4f730f8482807",
	"Hery",
	"DuDu~3c3627b36019af57",
	"Wenbo~efb5f41efbf2c991",
	"Flandre",
];

it("the user pays the clause of sixteen tops and releases them all", {
	timeout: 60_000,
}, () => {
	const game = realMarket(42, "Gen.G");
	enrich(game, "Gen.G");
	let released = 0;
	for (const id of RELEASED) {
		if (!buy(game, id, "clause") && letGo(game, id)) released++;
	}
	expect(released).toBeGreaterThan(10);
	marketUntil(game, afterOffseason(game));
	expect(shortClubs(game)).toEqual([]);
});

/** Purchases of one or two positions, clubs side by side, and days between. */
const purchases = fc.record({
	roles: fc.subarray([...ROLES], { minLength: 1, maxLength: 2 }),
	before: fc.integer({ min: 0, max: 7 }),
	steps: fc.array(
		fc.record({
			role: fc.nat({ max: 1 }),
			pick: fc.nat({ max: 200 }),
			how: fc.constantFrom("clause" as const, "price" as const),
			wait: fc.constantFrom(0, 0, 0, 1),
			keeps: fc.boolean(),
		}),
		{ minLength: 1, maxLength: 40 },
	),
});

describe.each([
	{ team: "Team Liquid", years: 0 },
	{ team: "Team Liquid", years: 1 },
	{ team: "G2 Esports", years: 1 },
	{ team: "Gen.G", years: 2 },
])("$team, after $years years", ({ team, years }) => {
	let game: MarketGame;
	let opened: ReturnType<MarketGame["session"]>;
	let closes: number;
	beforeAll(() => {
		game = realMarket(7, team);
		for (let year = 0; year < years; year++) {
			playYear(game);
			game.send("career.nextSeason", {});
		}
		enrich(game, team);
		opened = game.session();
		const { season } = marketOf(game);
		const [own] = windowsOf(seasonWindows(season), season, team);
		if (!own) throw new Error("no window");
		closes = own.closeDay;
	}, 120_000);

	it("N2, W5: no purchase leaves a club without a position", {
		timeout: 240_000,
	}, async () => {
		let bought = 0;
		await fc.assert(
			fc.property(purchases, ({ roles, before, steps }) => {
				game.restore(opened);
				marketUntil(game, max(marketOf(game).day, closes - before));
				for (const { role, pick, how, wait, keeps } of steps) {
					const { day } = marketOf(game);
					if (wait && day < closes) marketUntil(game, day + wait);
					const targets = rivalsOf(game, roles[role % roles.length] as Role);
					const target = targets[pick % targets.length];
					if (!target || buy(game, target.id, how)) continue;
					bought++;
					if (!keeps) letGo(game, target.id);
				}
				marketUntil(game, afterOffseason(game));
				expect(shortClubs(game)).toEqual([]);
			}),
			{ numRuns: 25 },
		);
		expect(bought).toBeGreaterThan(0);
	});
});
