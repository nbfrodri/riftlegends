import { NEWS_MAX, type NewsClass, ROLES } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Career } from "../career";
import { foldClubMoves } from "../residency";
import {
	ended,
	game,
	LEAGUE,
	moved,
	opened,
	opening,
	series,
	week,
	withTitles,
	YEAR,
} from "./news.fixtures";

// Plan 22 (#2081), N1 to N3: what the games of a week tell of their players.

const of = (items: ReturnType<typeof week>["items"], wanted: NewsClass) =>
	items.filter((item) => item.class === wanted);

const joined = (person: string, from: string, to: string, change = {}) => ({
	...{ person, from, to, kind: "player" as const, post: null },
	...{ position: 1, year: YEAR, day: 0, ...change },
});
const withMoves = (...moves: ReturnType<typeof joined>[]): Career => ({
	...opened,
	clubMoves: foldClubMoves(new Map(), moves),
});

const FORGE = ["forge", "shoal"] as const;

describe("the team of the week", () => {
	const played = series([...FORGE], [2, 0]);

	it("is the best mean of each position in the user's league (N1)", () => {
		const { items, first } = week([
			game(FORGE, { "forge-top": 95, "shoal-top": 70, "forge-mid": 88 }),
			game(FORGE, { "forge-top": 27, "shoal-top": 70, "forge-mid": 87 }),
			played,
			// Of another league, so of no team of the week.
			game(["breakwater", "sunspoke"], { "breakwater-top": 99 }),
			{ ...series(["breakwater", "sunspoke"], [1, 0]), competition: "msi" },
		]);
		const [five, ...others] = of(items, "weekly");
		expect(others).toEqual([]);
		// Whoever ties goes in the order of their ids.
		const club = { top: "shoal", jungle: "forge", mid: "forge" };
		const players = ROLES.map((role) => ({
			player: `${{ forge: "forge", ...club }[role as "top"] ?? "forge"}-${role}`,
			club: club[role as "top"] ?? "forge",
			role,
			rating: role === "top" ? 70 : role === "mid" ? 88 : 60,
		}));
		expect(five).toMatchObject({
			id: `weekly:${first + 2}`,
			closeness: "league",
			importance: 1,
			values: {
				competition: LEAGUE,
				player: "forge-mid",
				rating: 88,
				players: players.map(({ player }) => player),
			},
			link: { to: "competition", competition: LEAGUE },
			figure: { kind: "lineup", players },
		});
	});

	it("is not told without a club, nor with a game missing", () => {
		const sacked = { type: "career.sacked", day: 11, reason: "trust" };
		const games = [game(FORGE), game(FORGE), played];
		expect(of(week([sacked, ...games]).items, "weekly")).toEqual([]);
		expect(of(week(games.slice(1)).items, "weekly")).toEqual([]);
	});

	it("goes after everything else, and leaves its place to it (N2)", () => {
		const games = [game(FORGE), game(FORGE), played];
		const free = (count: number) =>
			Array.from({ length: count }, (_, i) =>
				moved(`player-${i}`, { from: null, to: "forge" }),
			);
		const some = week([...games, ...free(2)]).items;
		expect(some.map((item) => item.class)).toEqual([
			...["transfer", "transfer", "weekly"],
		]);
		const { items } = week([...games, ...free(NEWS_MAX)]);
		expect(items).toHaveLength(NEWS_MAX);
		expect(of(items, "weekly")).toEqual([]);
	});
});

describe("a player against the club he left", () => {
	const played = series([...FORGE], [1, 0]);
	const reunions = (
		told: Parameters<typeof week>[0],
		...options: Parameters<typeof week>[1][]
	) => of(week(told, ...options).items, "reunion");

	it("is told the first time, if he plays, and he left lately (N1)", async () => {
		await fc.assert(
			fc.property(
				fc.record({
					ago: fc.integer({ min: -1, max: 3 }),
					plays: fc.boolean(),
					met: fc.boolean(),
				}),
				({ ago, plays, met }) => {
					const career = withMoves(
						joined("shoal-top", "shoal", "forge", { year: YEAR - ago }),
					);
					const five = plays ? { "forge-top": "shoal-top" } : {};
					const last = { ...five, "shoal-top": "another" };
					const before = met
						? [game(FORGE), series([...FORGE], [1, 0], 4)]
						: [];
					const told = reunions([game(FORGE, {}, last), played], {
						career,
						before,
					});
					const isTold = plays && !met && (ago === 0 || ago === 1);
					expect(told).toHaveLength(isTold ? 1 : 0);
				},
			),
		);
	});

	const career = withMoves(joined("shoal-top", "shoal", "forge"));
	const lines = { "forge-top": "shoal-top", "shoal-top": "another" };

	it("says who, against whom and how it ended", () => {
		const told = reunions([game(FORGE, {}, lines), played], { career });
		expect(told).toMatchObject([
			{
				template: "reunion",
				closeness: "own",
				values: {
					...{ player: "shoal-top", club: "forge", rival: "shoal" },
					...{ score: [1, 0], competition: LEAGUE },
				},
				figure: { kind: "move", from: "shoal", to: "forge", until: null },
				link: { to: "player", player: "shoal-top" },
			},
		]);
	});

	it("is of the club before, even after a while without one", () => {
		const free = withMoves(
			joined("shoal-top", "shoal", null as never),
			joined("shoal-top", null as never, "forge", { day: 3 }),
		);
		const told = reunions([game(FORGE, {}, lines), played], { career: free });
		expect(told).toHaveLength(1);
		// Who goes back to a club he had left faces nobody.
		const back = withMoves(
			joined("forge-top", "forge", null as never),
			joined("forge-top", null as never, "forge", { day: 3 }),
		);
		expect(reunions([game(FORGE), played], { career: back })).toEqual([]);
	});

	it("is one story of a series, and none of a final that gives a title (N3)", () => {
		const swap = withMoves(
			joined("shoal-top", "shoal", "forge"),
			joined("forge-top", "forge", "shoal"),
		);
		const both = { "forge-top": "shoal-top", "shoal-top": "forge-top" };
		const facts = [game(FORGE, {}, both), played];
		expect(reunions(facts, { career: swap })).toHaveLength(1);
		const file = withTitles([[opening.length + 2, "forge"]]);
		const { items } = week([...facts, ended], { career: swap, file });
		expect(items.map((item) => item.class)).toContain("title");
		expect(of(items, "reunion")).toEqual([]);
	});
});

describe("a youngster who wins the place", () => {
	const { content } = opened.content;
	const [top] = content.players.filter(({ id }) => id === "shoal-top");
	if (!top) throw new Error("no top");
	const reserve = (birthDate: string | undefined, team: string) => ({
		...{ ...top, id: "reserve", sub: true, team },
		birthDate: birthDate as string,
	});
	const withReserve = (
		birthDate: string | undefined,
		career: Career = opened,
		team = "shoal",
	): Career => ({
		...career,
		content: {
			...career.content,
			content: {
				...content,
				players: [...content.players, reserve(birthDate, team)],
			},
		},
	});
	const young = withReserve(String(YEAR - 19));
	const before = [game(FORGE), series([...FORGE], [1, 0], 4)];
	const now = { "shoal-top": "reserve" };
	const facts = [game(FORGE, {}, now), series([...FORGE], [1, 0])];
	const told = (career: Career, past: readonly object[] = before) =>
		of(week(facts, { career, before: past }).items, "youngster");

	it("is one who was in the club while another played (N1)", () => {
		expect(told(young)).toMatchObject([
			{
				template: "youngster",
				values: {
					...{ player: "reserve", club: "shoal", age: 19 },
					competition: LEAGUE,
				},
				link: { to: "player", player: "reserve" },
				figure: null,
			},
		]);
	});

	it("has the age of the day he played, as his card says", () => {
		const born = (day: string) => told(withReserve(`${YEAR - 19}-${day}`));
		expect(born("01-05")[0]?.values.age).toBe(19);
		expect(born("12-31")[0]?.values.age).toBe(18);
	});

	it("is nobody older, of unknown age, just signed or who played already", () => {
		expect(told(withReserve(String(YEAR - 21)))).toEqual([]);
		expect(told(withReserve(undefined))).toEqual([]);
		const signed = withMoves(
			joined("reserve", "breakwater", "shoal", { day: 6 }),
		);
		expect(told(withReserve(String(YEAR - 19), signed, "breakwater"))).toEqual(
			[],
		);
		expect(told(young, [game(FORGE, {}, now), ...before.slice(1)])).toEqual([]);
		// Without an earlier series, nothing says he was a substitute.
		expect(told(young, [])).toEqual([]);
	});

	it("is told once, though he plays on (N3)", () => {
		const { items } = week(
			[...facts, game(FORGE, {}, now), series([...FORGE], [1, 0], 12)],
			{ career: young, before },
		);
		expect(of(items, "youngster")).toHaveLength(1);
	});
});
