import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { leagueFinances } from "../content/league-finances";
import { transferTerms } from "../market/transfer";
import { playerValueAtPeak } from "../market/value";
import { idiv } from "../math/int";
import {
	careerOf,
	change,
	contractIn,
	enrich,
	type MarketGame,
	marketCareer,
	marketOf,
	sign,
} from "./market.fixtures";
import { offersOf } from "./market-ai";
import { clubAppraiser } from "./market-appraisal";
import { seasonWindows } from "./market-calendar";
import { leagueOf, type MarketPlayer, playerIn } from "./market-people";
import { purseFor, pursuerFor } from "./market-pursuit";
import { openDay, type Round, shortlist } from "./market-shortlist";
import { squadsOf } from "./market-squads";
import { valueIn } from "./market-value";

// Whom an AI club goes for (plan 17, M1 and M2; plan 52, F3; #1619), in a
// league of four whose clubs have two tops and one of everything else.

vi.mock(import("../market/value"), async (original) => {
	const actual = await original();
	return { ...actual, playerValueAtPeak: vi.fn(actual.playerValueAtPeak) };
});

const CLUBS = ["forge", "shoal", "breakwater", "sunspoke"];
const LAST_DAY = 4;
let game: MarketGame;
let opened: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game = marketCareer({ answers: true });
	enrich(game, ...CLUBS);
	opened = game.session();
});
beforeEach(() => game.restore(opened));

const release = (...ids: string[]) =>
	game.move(
		...ids.map((player) => ({
			type: "contract.released",
			player,
			team: player.slice(0, player.indexOf("-")),
		})),
	);
const roundOf = (day: number, until: number): Round => ({
	windows: seasonWindows(marketOf(game).season),
	day,
	until,
});
function known(id: string): MarketPlayer {
	const player = playerIn(marketOf(game), id as MarketPlayer["id"]);
	if (!player) throw new Error(`no ${id}`);
	return player;
}

/** Changes the level of some players. */
function levels(changed: Readonly<Record<string, number>>) {
	const { season } = careerOf(game);
	const roster = season.season?.content.roster;
	if (!season.season || !roster) throw new Error("no roster");
	const players = (roster.players ?? []).map((player) => ({
		...player,
		level: changed[player.id] ?? player.level,
	}));
	const content = { ...season.season.content, roster: { ...roster, players } };
	change(game, {
		season: { ...season, season: { ...season.season, content } },
	});
}

/** Whom `team` would go for as its top, instead of `starter`. */
function topsFor(team: string, starter: MarketPlayer | null = null) {
	const state = marketOf(game);
	const squad = squadsOf(state).clubs.get(team);
	const purse = purseFor(state, team, 0);
	if (!squad || !purse) throw new Error(`no ${team}`);
	const day = openDay(state, roundOf(-1, LAST_DAY), "vacancy");
	return shortlist(state, day, squad, { role: "top", starter }, purse)
		.map(({ player }) => player.id)
		.sort();
}
/** Who made each offer of the last day's round, and for whom, in order. */
const offersToday = () =>
	offersOf(careerOf(game), roundOf(LAST_DAY, LAST_DAY + 1))
		.facts.filter(({ type }) => type === "market.offerMade")
		.map(({ from, player }) => ({ from, player }));

it("M1: values him by the middle of its analyst's range, not by his value", () => {
	const state = marketOf(game);
	const squad = squadsOf(state).clubs.get("shoal");
	if (!squad) throw new Error("no shoal");
	const player = known("breakwater-top");
	const exact = valueIn(state, player, leagueOf(state, "shoal"));
	const { min, max } = clubAppraiser(state, "shoal")(player.id, exact);
	const seen = idiv(min + max, 2);
	expect(seen).not.toBe(exact);
	const contract = contractIn(game, player.id) ?? null;
	const { price } = transferTerms(contract, state.season.year, seen);
	const pursuit = pursuerFor(state, squad, new Map())(player, "vacancy", 70);
	expect(pursuit.fee).toBe(price);
});

it("shares what each player is worth among the clubs of a round", () => {
	for (const club of CLUBS) release(`${club}-top`, `${club}-sub`);
	const valued = vi.mocked(playerValueAtPeak);
	valued.mockClear();
	offersToday();
	// Eight tops, and again whoever gets an offer; club by club, 24 or more.
	const tops = 2 * CLUBS.length;
	expect(valued.mock.calls.length).toBeLessThan(2 * tops);
});

describe("the user's only player in a position", () => {
	beforeEach(() => release("shoal-top", "shoal-sub", "forge-sub"));

	it("gets no offer that reaches his clause: it would leave without asking", () => {
		sign(game, "forge-top", { buyout: 1 });
		expect(topsFor("shoal")).not.toContain("forge-top");
	});

	it("gets one the user can refuse", () => {
		sign(game, "forge-top", { buyout: 200_000_000 });
		expect(topsFor("shoal")).toContain("forge-top");
	});
});

it("W3: a club about to run out of players does not wait for the user", () => {
	release("shoal-top", "shoal-sub");
	for (const id of ["forge-top", "forge-sub"])
		sign(game, id, { buyout: 200_000_000 });
	expect(topsFor("shoal")).toContain("forge-top");
	const { market } = careerOf(game);
	const joined = Object.fromEntries(
		CLUBS.slice(1)
			.flatMap((team) => [`${team}-top`, `${team}-sub`])
			.map((id) => [id, 2026]),
	);
	change(game, { market: { ...market, joined } });
	expect(topsFor("shoal")).toEqual([]);
	// Whoever has a top to play with can wait.
	const weak = { ...known("breakwater-sub"), level: 40 };
	expect(topsFor("breakwater", weak)).toContain("forge-top");
});

it("M2: replacing a starter takes no free agent a club without one needs", () => {
	const gone = (player: string) => ({
		type: "market.transferred",
		player,
		from: null,
		to: "nightjar",
		fee: 0,
	});
	release("shoal-top", "breakwater-top", "sunspoke-top", "sunspoke-sub");
	game.move(gone("sunspoke-top"), gone("sunspoke-sub"));
	const weak = { ...known("shoal-sub"), level: 40 };
	// One for Sunspoke, which has nobody, and another to spare.
	expect(topsFor("shoal", weak)).toContain("breakwater-top");
	game.move(gone("shoal-top"));
	expect(topsFor("shoal", weak)).not.toContain("breakwater-top");
	expect(topsFor("sunspoke")).toContain("breakwater-top");
});

it("P7: no more than two AI clubs go for the same free agent", () => {
	release(...CLUBS.slice(1).flatMap((team) => [`${team}-top`, `${team}-sub`]));
	const suitors = new Map<unknown, Set<unknown>>();
	for (const { from, player } of offersToday())
		suitors.set(player, (suitors.get(player) ?? new Set()).add(from));
	const counts = [...suitors.values()].map(({ size }) => size);
	expect(counts).toContain(2);
	expect(counts.filter((size) => size > 2)).toEqual([]);
});

describe("the most urgent club offers first (M1)", () => {
	const first = () => offersToday()[0]?.from;

	it("who lacks more positions", () => {
		release("breakwater-top", "breakwater-sub");
		release("sunspoke-top", "sunspoke-sub", "sunspoke-mid");
		expect(first()).toBe("sunspoke");
		game.restore(opened);
		release("breakwater-top", "breakwater-sub", "breakwater-mid");
		release("sunspoke-top", "sunspoke-sub");
		expect(first()).toBe("breakwater");
	});

	it("and then, whose weakest starter is further below the rest", () => {
		for (const [weakest, other] of [
			["breakwater", "sunspoke"],
			["sunspoke", "breakwater"],
		] as const) {
			game.restore(opened);
			release("forge-top", "shoal-top");
			levels({ [`${weakest}-top`]: 30, [`${other}-top`]: 40 });
			const clubs = offersToday().map(({ from }) => from);
			expect(clubs.filter((from) => from !== "shoal")[0]).toBe(weakest);
			expect(clubs).toContain(other);
		}
	});
});

it("L3: keeps the minimum wage of each position still to fill", () => {
	const state = marketOf(game);
	const { minimumSalary } = leagueFinances(leagueOf(state, "shoal"));
	const wages = (others: number) => purseFor(state, "shoal", others)?.wages;
	expect(wages(2)).toBe((wages(0) ?? 0) - 2 * minimumSalary);
});
