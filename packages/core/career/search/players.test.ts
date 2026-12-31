import * as fc from "fast-check";
import { afterEach, expect, it, vi } from "vitest";
import { rankOptions } from "../../club-ai/decide";
import * as windows from "../../market/windows";
import { max, min } from "../../math/int";
import { marketCareer, marketOf, sign } from "../market.fixtures";
import { clubAppraiser } from "../market-appraisal";
import { leagueValuing } from "../market-people";
import { setLevels } from "../market-players.fixtures";
import { purseFor, pursuerFor } from "../market-pursuit";
import { squadsOf } from "../market-squads";
import { optionsFor } from "../market-talks";
import * as values from "../market-value";
import { playerRow } from "../market-views.fixtures";
import { type PlayerNeed, searchPlayers } from "./players";
import { edge, league, need, others, target } from "./search.fixtures";

afterEach(() => vi.restoreAllMocks());

it("L1: every limit is inclusive, including a buyout at the budget", async () => {
	const game = league();
	const state = marketOf(game);
	const [first] = searchPlayers(state, need, 80).candidates;
	expect(first).toMatchObject({ player: target, fee: 50_000 });
	if (!first) throw new Error("no top");
	expect(first.price).toEqual(playerRow(game, target)?.price);
	const delta = fc.integer({ min: -1, max: 1 });
	await fc.assert(
		fc.property(delta, delta, delta, delta, (age, level, budget, salary) => {
			const asked = {
				...need,
				maxAge: 23 + age,
				minLevel: 80 + level,
				transfers: first.fee + budget,
				wages: first.salary + salary,
			};
			const found = searchPlayers(state, asked, 80).candidates;
			const fits = age >= 0 && level <= 0 && budget >= 0 && salary >= 0;
			expect(found.map((c) => c.player)).toEqual(fits ? [target] : []);
		}),
	);
});

it("L2: exact values, thresholds, treatment and own peaks cannot change the report", async () => {
	const game = league();
	setLevels(game, { "sunspoke-top": 80, "breakwater-top": 80 });
	sign(game, target, { buyout: 500_000 });
	const { career, season, day } = marketOf(game);
	const value = vi.spyOn(values, "valueIn");
	function report(seed: number, treatment: number, high: boolean, eye: number) {
		const market = { ...career.market, treatment: { [target]: treatment } };
		const state = {
			day,
			career: { ...career, market },
			season: { ...season, seed },
		};
		value.mockImplementation((_, { id }) => {
			const exact = edge(state, id, id === target ? high : !high);
			expect(clubAppraiser(state, "forge")(id, exact)).toEqual({
				min: 70_000,
				max: 130_000,
			});
			return exact;
		});
		const result = searchPlayers(state, need, eye);
		expect(result.candidates).toHaveLength(3);
		return result;
	}
	await fc.assert(
		fc.property(fc.nat(9999), fc.integer({ min: 0, max: 100 }), (seed, eye) => {
			expect(report(seed, -3, false, eye)).toEqual(
				report(seed + 1, 3, true, eye),
			);
		}),
	);
});

it.each(["winNow", "youth", "saver"] as const)(
	"L3: ranks like a %s manager and breaks ties by player id",
	(profile) => {
		const game = league(84);
		vi.spyOn(values, "ageOf").mockImplementation((_, player) =>
			player.id === "sunspoke-top" ? 19 : 23,
		);
		setLevels(game, Object.fromEntries(others.map((id) => [id, 79])));
		const state = marketOf(game);
		const squads = squadsOf(state);
		const squad = squads.clubs.get("forge");
		const purse = purseFor(state, "forge", 0);
		if (!squad || !purse) throw new Error("no club");
		const pursuit = pursuerFor(state, squad, new Map());
		const options = (squads.byRole.get("top") ?? [])
			.filter(({ id }) => id === target || others.includes(id))
			.flatMap((p) => optionsFor(pursuit(p, "weakness", 70), purse));
		const ids = rankOptions(options, profile).map((o) => o.id.split("/")[0]);
		const result = searchPlayers(state, { ...need, profile }, 100);
		expect(result.candidates.map((c) => c.player)).toEqual(
			[...new Set(ids)].slice(0, 5),
		);
	},
);

it("L4: a free player can come, difficult players only fill up to three", () => {
	const game = league(80, true);
	for (const id of [target, ...others]) sign(game, id, { salary: 10_000_000 });
	setLevels(game, {
		...Object.fromEntries(others.map((id) => [id, 79])),
		"forge-sub": 99,
	});
	const found = searchPlayers(marketOf(game), need, 100).candidates;
	expect(found).toHaveLength(3);
	expect(found[0]).toMatchObject({
		player: "shoal-sub",
		interest: "willing",
		fee: 0,
		price: null,
	});
	expect(found.slice(1).map((c) => c.interest)).toEqual([
		"difficult",
		"difficult",
	]);
	const none = league();
	sign(none, target, { salary: 10_000_000 });
	expect(searchPlayers(marketOf(none), need, 100).candidates[0]?.interest).toBe(
		"persuadable",
	);
	setLevels(none, { "forge-sub": 99 });
	const only = searchPlayers(marketOf(none), need, 100).candidates;
	expect(only.map((c) => c.interest)).toEqual(["difficult"]);
});

it("L5: reports public figures and omits a player with nothing in his favour", () => {
	const game = league();
	const first = searchPlayers(marketOf(game), need, 30).candidates[0];
	expect(first?.reasons).toEqual([
		{ kind: "upgrade", value: 10 },
		{ kind: "expiring", value: 2026 },
	]);
	for (const id of [target, ...others]) sign(game, id, { untilSeason: 2028 });
	setLevels(game, { [target]: 70 });
	expect(searchPlayers(marketOf(game), need, 30)).toMatchObject({
		candidates: [],
		limit: "noMatch",
	});
});

it("L6: gives the least sufficient change, even if money cannot help", () => {
	const state = marketOf(league());
	const limit = (patch: Partial<PlayerNeed>) =>
		searchPlayers(state, { ...need, ...patch }, 70).limit;
	expect(limit({ transfers: 0 })).toEqual({ transfers: 50_000 });
	expect(limit({ wages: 0 })).toEqual({
		wages: searchPlayers(state, need, 70).candidates[0]?.salary,
	});
	expect(limit({ minLevel: 90 })).toEqual({ minLevel: 80 });
	expect(limit({ maxAge: 18 })).toEqual({ maxAge: 23 });
});

it("L7: a better eye never costs time or names, including both extremes", async () => {
	const game = league();
	setLevels(game, Object.fromEntries(others.map((id) => [id, 80])));
	const state = marketOf(game);
	const search = (eye: number) => searchPlayers(state, need, eye);
	expect(search(0)).toMatchObject({ days: 14, confidence: "unsure" });
	expect(search(100)).toMatchObject({ days: 5, confidence: "sure" });
	expect([50, 51, 75, 76].map((eye) => search(eye).candidates.length)).toEqual([
		3, 4, 4, 5,
	]);
	const rating = fc.integer({ min: 0, max: 100 });
	await fc.assert(
		fc.property(rating, rating, (a, b) => {
			const low = search(min(a, b));
			const high = search(max(a, b));
			expect(low.days).toBeGreaterThanOrEqual(high.days);
			expect(low.candidates.length).toBeLessThanOrEqual(high.candidates.length);
		}),
	);
});

it("L7: the first recommendation buys at least as much real value per dollar over 200 searches", () => {
	const game = marketCareer({ free: true });
	setLevels(game, {
		"forge-top": 60,
		"forge-sub": 60,
		[target]: 74,
		...Object.fromEntries(others.map((id, i) => [id, 70 + i])),
	});
	const state = marketOf(game);
	const byRole = squadsOf(state).byRole.get("top") ?? [];
	const worth = new Map(
		byRole
			.filter(({ id }) => id === target || others.includes(id))
			.map((p) => [
				p.id,
				values.valueIn(state, p, leagueValuing(state, p, "forge")),
			]),
	);
	function total(eye: number) {
		let sum = 0;
		for (let seed = 0; seed < 200; seed++) {
			const season = { ...state.season, seed };
			const [best] = searchPlayers(
				{ ...state, season },
				{ ...need, profile: "saver" },
				eye,
			).candidates;
			if (!best) throw new Error("empty search");
			sum += (worth.get(best.player) ?? 0) / (best.fee + best.salary);
		}
		return sum;
	}
	expect(total(90)).toBeGreaterThanOrEqual(total(30));
});

it("L8: one valuation per eligible player in a pool of 1,800", () => {
	const state = marketOf(league(80, true));
	const { content } = state.season;
	const roster = content.roster;
	const free = roster?.players?.find(({ team }) => team === null);
	if (!free || !roster) throw new Error("no free agent");
	let visits = 0;
	const players = Array.from({ length: 1800 }, (_, i) => ({
		...free,
		get team() {
			visits++;
			return i % 2 === 0 ? null : "shoal";
		},
		id: `agent-${i}`,
		role: i % 5 === 0 ? ("top" as const) : ("mid" as const),
		level: 80,
	}));
	const season = {
		...state.season,
		content: { ...content, roster: { ...roster, players } },
	};
	const valued = vi.spyOn(values, "valueIn").mockReturnValue(200_000);
	const result = searchPlayers({ ...state, season }, need, 100);
	expect(result.candidates).toHaveLength(5);
	const ids = valued.mock.calls.map(([, p]) => p.id);
	expect(ids).toHaveLength(360);
	expect(new Set(ids).size).toBe(360);
	expect(visits).toBe(players.length);
});

/** The list with the market of `closed` shut, and the user's if `open`. */
function listedWith(
	game: ReturnType<typeof league>,
	closed: readonly string[],
	{
		eye = 100,
		open = true,
		only,
	}: { eye?: number; open?: boolean; only?: string } = {},
) {
	const shut = open ? closed : [...closed, "forge"];
	vi.spyOn(windows, "marketPermission").mockImplementation((_, { team }) =>
		shut.includes(team) ? { ok: false, code: "window-closed" } : { ok: true },
	);
	return searchPlayers(
		marketOf(game),
		{ ...need, minLevel: 71 },
		eye,
		(id) => only === undefined || id === only,
	).candidates;
}
const ids = (found: ReturnType<typeof listedWith>) =>
	found.map(({ player }): string => player);

it("L10: whoever can be signed that day goes first, and the rest fill up", () => {
	const game = league(80);
	setLevels(game, { "sunspoke-top": 78, "breakwater-top": 76 });
	const all = [target, "sunspoke-top", "breakwater-top"];
	expect(ids(listedWith(game, []))).toEqual(all);
	expect(ids(listedWith(game, ["shoal"]))).toEqual([
		"sunspoke-top",
		"breakwater-top",
		target,
	]);
	// With the user's market closed nobody can be signed: the order stays.
	expect(ids(listedWith(game, ["shoal"], { open: false }))).toEqual(all);
});

it("L10: nobody who cannot be signed takes the place of who can, and fits", async () => {
	const game = league();
	const level = fc.integer({ min: 66, max: 84 });
	const pool = [target, ...others];
	await fc.assert(
		fc.property(
			fc.tuple(level, level, level, level, level, level),
			fc.subarray(["shoal", "sunspoke", "breakwater"]),
			fc.constantFrom(30, 60, 100),
			(levels, clubs, eye) => {
				setLevels(
					game,
					Object.fromEntries(pool.map((id, i) => [id, levels[i] ?? 70])),
				);
				const listed = listedWith(game, clubs, { eye });
				const canSign = (id: string) =>
					!clubs.some((club) => id.startsWith(club));
				// Alone in the market, he is in his list only if he fits.
				const alone = (id: string) =>
					listedWith(game, clubs, { eye, only: id })[0];
				for (const id of ids(listed)) expect(alone(id)).toBeDefined();
				const order = ids(listed).map(canSign);
				expect(order).toEqual([...order].sort((a, b) => +b - +a));
				if (order.every(Boolean)) return;
				// Difícil only fills up to three names, as before (L4).
				const left = pool.filter((id) => {
					const own = alone(id);
					return own && own.interest !== "difficult" && canSign(id);
				});
				expect(ids(listed)).toEqual(expect.arrayContaining(left));
			},
		),
	);
});
