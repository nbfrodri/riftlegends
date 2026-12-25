import { beforeEach, describe, expect, it } from "vitest";
import {
	careerOf,
	change,
	contractIn,
	type MarketGame,
	marketCareer,
	negotiationOf,
	sign,
} from "./market.fixtures";
import {
	clubOverview,
	openingOf,
	playerRow,
	quoteOf,
} from "./market-views.fixtures";

// Plan 17, market screen (#1886): the terms the form of an offer opens on.

const FREE = "shoal-sub";
const OTHER = "shoal-top";
const OWN = "forge-mid";

let game: MarketGame;
beforeEach(() => {
	game = marketCareer({ free: true });
});

function opened(player: string) {
	const opening = openingOf(game, player);
	if (!opening) throw new Error(`no offer for ${player}`);
	return opening;
}

describe("the first round", () => {
	it("starts on his salary and the middle of what his club asks", () => {
		const { min = 0, max = 0 } = playerRow(game, OTHER)?.price ?? {};
		const { kind, round, terms, minYears } = opened(OTHER);
		expect({ kind, round, minYears }).toEqual({
			kind: "transfer",
			round: 1,
			minYears: 1,
		});
		expect(terms.salary).toBe(contractIn(game, OTHER)?.salary);
		expect(terms.years).toBe(2);
		expect(terms.fee).toBeGreaterThanOrEqual(min);
		expect(terms.fee).toBeLessThanOrEqual(max);
	});

	it("of someone free starts on the least the league allows, with no fee", () => {
		const { minimumSalary } = clubOverview(game).limits;
		expect(opened(FREE)).toMatchObject({
			kind: "sign",
			terms: { fee: 0, salary: minimumSalary, years: 2 },
		});
	});

	it("never starts below the least of the league", () => {
		sign(game, OTHER, { salary: 1 });
		const { minimumSalary } = clubOverview(game).limits;
		expect(opened(OTHER).terms.salary).toBe(minimumSalary);
	});

	it("a renewal starts on as many years as it has to last", () => {
		sign(game, OWN, { untilSeason: 2026 });
		expect(opened(OWN)).toMatchObject({
			kind: "renew",
			minYears: 2,
			terms: { fee: 0, years: 2 },
		});
		sign(game, OWN, { untilSeason: 2028 });
		expect(opened(OWN)).toMatchObject({ minYears: 3, terms: { years: 3 } });
	});

	it("cannot renew whoever is already signed for longer", () => {
		sign(game, OWN, { untilSeason: 2029 });
		expect(openingOf(game, OWN)).toBeNull();
	});

	it("the terms it starts on are never too short nor illegal", () => {
		for (const player of [FREE, OTHER, OWN])
			expect(["over-budget", undefined]).toContain(
				quoteOf(game, { player, ...opened(player).terms }).refusal?.code,
			);
	});
});

it("what he usually earns comes from his value on screen", () => {
	const { min, max } = opened(OTHER).usualSalary;
	expect(min).toBeLessThan(max);
	// The same value, whatever he thinks of the club.
	change(game, {
		market: { ...careerOf(game).market, unsettled: [OTHER as never] },
	});
	expect(opened(OTHER).usualSalary).toEqual({ min, max });
});

describe("the next round", () => {
	it("starts on what he asked for", () => {
		const { usualSalary, terms } = opened(OWN);
		game.send("market.offer", { player: OWN, ...terms, salary: 20_000 });
		const { asks } = negotiationOf(game, OWN) ?? {};
		expect(asks).toMatchObject({ by: "player" });
		expect(opened(OWN)).toMatchObject({
			round: 2,
			usualSalary,
			terms: { fee: 0, salary: asks?.amount, years: terms.years },
		});
	});

	it("starts on what his club asked for", () => {
		game.send("market.offer", {
			player: OTHER,
			fee: 1_000,
			salary: 400_000,
			years: 3,
		});
		const { asks } = negotiationOf(game, OTHER) ?? {};
		expect(asks).toMatchObject({ by: "club" });
		expect(opened(OTHER)).toMatchObject({
			round: 2,
			terms: { fee: asks?.amount, salary: 400_000, years: 3 },
		});
	});

	it("is none after the last one", () => {
		const offer = { player: FREE, fee: 0, salary: 20_000, years: 1 };
		for (const round of [1, 2, 3]) {
			expect(opened(FREE).round).toBe(round);
			game.send("market.offer", offer);
		}
		expect(openingOf(game, FREE)).toBeNull();
	});
});

it("there is none without a club or without him", () => {
	expect(openingOf(game, "nobody")).toBeNull();
	change(game, { sacked: { season: 2026, reason: "trust" as never } });
	expect(openingOf(game, OTHER)).toBeNull();
});
