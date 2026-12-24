import { encodeFact, marketFacts } from "@rift-legends/contracts";
import { describe, expect, it, vi } from "vitest";
import { leagueFinances } from "../content/league-finances";
import { limitsLeft } from "../finance/limits";
import { playerValueAtPeak } from "../market/value";
import { min } from "../math/int";
import type { Fact } from "./career.fixtures";
import {
	careerOf,
	change,
	type MarketGame,
	marketOf,
	onDay,
} from "./market.fixtures";
import { clubFinances } from "./market-budget";
import { seasonWindows } from "./market-calendar";
import { everyone, importsIn, leagueOf } from "./market-people";
import { playMarket } from "./market-rounds";
import { squadsOf } from "./market-squads";
import {
	playYear,
	realMarket,
	shortClubs,
	USER,
} from "./market-years.fixtures";
import { reopened } from "./staff-market.fixtures";

// The AI clubs' market over whole years with the real content (plan 17, M2, M3
// and W5; plan 52, F3; #1619, #1742).

vi.mock(import("../market/value"), async (original) => {
	const actual = await original();
	return { ...actual, playerValueAtPeak: vi.fn(actual.playerValueAtPeak) };
});

function expectWithinLimits(game: MarketGame) {
	const market = marketOf(game);
	for (const team of market.season.graph.teams.keys()) {
		const club = clubFinances(market, team);
		if (!club) throw new Error(`${team} has no budget`);
		const { transfers, wages, leagueWages, rosterSpots } = limitsLeft(club);
		const { importSlots } = leagueFinances(leagueOf(market, team));
		expect([team, importsIn(market, team) <= importSlots]).toEqual([
			team,
			true,
		]);
		for (const left of [transfers, wages, leagueWages ?? 0, rosterSpots])
			expect([team, left >= 0]).toEqual([team, true]);
	}
}

const toUser = (facts: readonly Fact[]) =>
	facts.filter(({ type, to }) => type === "market.offerMade" && to === USER);

describe("four years of market", () => {
	it.each([7, 11, 23])(
		"M2: every club that plays has a full squad, within its limits (%i)",
		{ timeout: 180_000 },
		(seed) => {
			const game = realMarket(seed);
			let moves = 0;
			let offered = 0;
			for (let year = 2026; year < 2030; year++) {
				const facts = playYear(game, ({ day, playing, facts: told }) => {
					const short = shortClubs(game).filter((team) => playing.has(team));
					expect([year, day, short]).toEqual([year, day, []]);
					// The user can still answer whatever the round brought.
					for (const offer of toUser(told)) {
						offered++;
						expect(careerOf(game).market.negotiations).toContainEqual(
							expect.objectContaining({
								offerId: offer.offerId,
								status: "received",
							}),
						);
					}
				});
				for (const fact of facts)
					if (/^market|^contract/.test(fact.type))
						marketFacts.schema.parse({ ...fact, position: 0 });
				const deals = facts.filter(({ type }) => type === "market.transferred");
				moves += deals.length;
				// Nobody changes club twice in a season.
				const moved = deals.map(({ player }) => player);
				expect(new Set(moved).size).toBe(moved.length);
				// A deal of AI clubs says why the one that signs wanted him.
				for (const { player, to } of deals)
					if (to !== USER)
						expect(facts).toContainEqual(
							expect.objectContaining({
								type: "market.offerMade",
								player,
								from: to,
								decision: expect.any(Object),
							}),
						);
				expect(shortClubs(game)).toEqual([]);
				expectWithinLimits(game);
				game.send("career.nextSeason", {});
			}
			expect(moves).toBeGreaterThan(40);
			expect(offered).toBeGreaterThan(0);
			// Everyone who plays for a club has a contract with it, and nobody
			// else does; whoever is in one as staff has theirs apart.
			const { season } = marketOf(game);
			const signed = new Map(
				careerOf(game).contracts.map((contract) => [
					String("player" in contract ? contract.player : contract.staff),
					"player" in contract,
				]),
			);
			for (const { id, team } of everyone(season))
				if (signed.get(id) !== false)
					expect([id, signed.has(id)]).toEqual([id, team !== null]);
		},
	);
});

/** The first days of 2026, played for real, with `freed` out of their clubs. */
function openingDays(freed: readonly Fact[], reopen: boolean) {
	const game = realMarket(7);
	const told: Fact[] = [];
	const tell = (facts: readonly Fact[]) => told.push(...facts);
	tell(game.created);
	const { position } = game.session();
	game.move(...freed);
	tell(freed.map((fact, i) => ({ ...fact, position: position + i })));
	for (let last = -1; ; ) {
		const day = game.query("season.overview", {}).day as number;
		if (day > 12) break;
		if (reopen && day !== last) {
			const session = game.session();
			const { setup } = session.state;
			const state = { ...reopened({ ...game, told }), setup };
			game.restore({ ...session, state });
		}
		last = day;
		tell(game.send("season.playDay", { day }));
		const pending = game.season()?.season?.pending;
		if (pending) tell(game.send("season.simulateSeries", { series: pending }));
	}
	return told;
}

it("M3, W4: the same market when the career is closed every day of it", {
	timeout: 120_000,
}, () => {
	// Thirty starters without a club, so free agents choose as well.
	const freed = marketOf(realMarket(7))
		.season.content.content.players.filter(
			({ sub, team }) => !sub && team !== USER,
		)
		.filter((_, i) => i % 9 === 0)
		.map(({ id, team }) => ({ type: "contract.released", player: id, team }));
	const whole = openingDays(freed, false);
	const deals = whole.filter(({ type }) => type === "market.transferred");
	expect(deals.some(({ from }) => from === null)).toBe(true);
	expect(deals.some(({ from }) => from !== null)).toBe(true);
	expect(openingDays(freed, true).map(encodeFact)).toEqual(
		whole.map(encodeFact),
	);
});

it("W4: between two splits only the clubs without a position sign", () => {
	const game = realMarket(7);
	const windows = seasonWindows(marketOf(game).season);
	const spring = windows.filter(({ kind }) => kind === "between-splits");
	const from = spring.map(({ openDay }) => openDay).reduce(min);
	const squads = squadsOf(marketOf(game));
	const freed = ["Fnatic", "T1", "Cloud9"].flatMap((team) => {
		const player = squads.clubs.get(team)?.starters.get("mid");
		return player && !squads.matesOf(player).length
			? [{ type: "contract.released", player: player.id, team }]
			: [];
	});
	expect(freed.length).toBeGreaterThan(0);
	game.move(...freed);
	onDay(game, from);
	const { career, facts } = playMarket(careerOf(game), from + 60, true);
	change(game, career);
	const buyers = facts
		.filter(({ type }) => type === "market.transferred")
		.map(({ to }) => to);
	expect(shortClubs(game)).toEqual([]);
	// Whoever sells a starter to one of them also needs another.
	expect(buyers).toEqual(expect.arrayContaining(freed.map(({ team }) => team)));
	const sellers = facts.map(({ from: seller }) => seller);
	for (const club of buyers)
		expect([...freed.map(({ team }) => team), ...sellers]).toContain(club);
});

it("values each player a few times in an offseason, not once per club", () => {
	const game = realMarket(7);
	const valued = vi.mocked(playerValueAtPeak);
	valued.mockClear();
	// Its rounds of days -1, 4, 6, 11 and 13, and the last one of day 18.
	playMarket(careerOf(game), 19, true);
	const people = everyone(marketOf(game).season).length;
	// 58 clubs that each valued everybody would be 58 times the players.
	expect(valued.mock.calls.length).toBeGreaterThan(0);
	expect(valued.mock.calls.length).toBeLessThan(6 * people);
});

it("M1: a weak starter is replaced by another club's spare player though nobody is free", () => {
	const game = realMarket(7);
	expect(everyone(marketOf(game).season).every(({ team }) => team)).toBe(true);
	const { facts } = playMarket(careerOf(game), 19, true);
	const deals = facts.filter(({ type }) => type === "market.transferred");
	expect(deals.length).toBeGreaterThan(0);
	expect(deals.every(({ from }) => from !== null)).toBe(true);
});
