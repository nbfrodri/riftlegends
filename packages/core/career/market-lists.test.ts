import { MARKET_VALUE } from "@rift-legends/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { staffMarketValue } from "../market/staff-value";
import { playerValueAtPeak } from "../market/value";
import { roleMedianAges } from "../players/age";
import { careerCore } from "./career.fixtures";
import {
	careerOf,
	change,
	contractIn,
	type MarketGame,
	marketCareer,
	marketOf,
	sign,
} from "./market.fixtures";
import { termsOf } from "./market-answers";
import { leagueOf, playerIn } from "./market-people";
import { valueIn } from "./market-value";
import {
	playerRow,
	playersOf,
	staffOf,
	staffRow,
} from "./market-views.fixtures";
import { STAFF, staffContractIn, staffMarket } from "./staff-market.fixtures";

// Plan 17, market screen, Q4 and Q5, and R5 of plan 30 (#1881): everybody's
// state, contract and range, and how many times each one is valued.

vi.mock(import("../market/value"), async (original) => {
	const real = await original();
	return { ...real, playerValueAtPeak: vi.fn(real.playerValueAtPeak) };
});
vi.mock(import("../market/staff-value"), async (original) => {
	const real = await original();
	return { ...real, staffMarketValue: vi.fn(real.staffMarketValue) };
});
vi.mock(import("../players/age"), async (original) => {
	const real = await original();
	return { ...real, roleMedianAges: vi.fn(real.roleMedianAges) };
});

const SUB = "shoal-sub";
let game: MarketGame;
beforeEach(() => {
	game = marketCareer({ free: true });
});
const inMarket = (id: string) => {
	const state = marketOf(game);
	const player = playerIn(state, id as never);
	if (!player) throw new Error(`no ${id}`);
	return { state, player };
};

describe("market.players (Q4)", () => {
	it("lists every player in the order of the database", () => {
		const database = game.query("content.database", {}).players as {
			id: string;
		}[];
		expect(playersOf(game).map(({ player }) => player)).toEqual(
			database.map(({ id }) => id),
		);
	});

	it("shows the contract as it was signed and what is estimated", () => {
		const { player: _, ...signed } = contractIn(game, "shoal-mid") ?? {};
		expect(playerRow(game, "shoal-mid")).toMatchObject({
			status: "club",
			contract: signed,
			personality: "balanced",
		});
	});

	it("has no contract nor price for a free agent", () => {
		expect(playerRow(game, SUB)).toMatchObject({
			status: "free",
			contract: null,
			price: null,
		});
	});

	it("shows who is for sale", () => {
		const listed = ["forge-mid"] as never;
		change(game, { market: { ...careerOf(game).market, listed } });
		expect(playerRow(game, "forge-mid")?.status).toBe("listed");
		expect(playerRow(game, "forge-sub")?.status).toBe("club");
	});

	it("has no price for someone whose contract ended", () => {
		sign(game, "shoal-mid", { untilSeason: 2025 });
		expect(playerRow(game, "shoal-mid")).toMatchObject({ price: null });
	});

	it("gives a range around the value and the price, never either", () => {
		for (const row of playersOf(game)) {
			const { state, player } = inMarket(row.player);
			if (!player.team) continue;
			const value = valueIn(state, player, leagueOf(state, player.team));
			expect(row.value.min).toBeLessThan(value);
			expect(row.value.max).toBeGreaterThan(value);
			const { price } = termsOf(state, player);
			expect(row.price?.min).toBeLessThanOrEqual(price ?? 0);
			expect(row.price?.max).toBeGreaterThanOrEqual(price ?? 0);
		}
	});

	it("never asks for more than the clause", () => {
		sign(game, "shoal-mid", { buyout: MARKET_VALUE.limits.min });
		const clause = MARKET_VALUE.limits.min;
		expect(playerRow(game, "shoal-mid")?.price).toEqual({
			min: clause,
			max: clause,
		});
	});

	it("still lists them for a user without a club, and none before", () => {
		change(game, { sacked: { season: 2026, reason: "trust" as never } });
		expect(playersOf(game)).toHaveLength(careerPlayers());
		expect(playersOf(careerCore())).toEqual([]);
		expect(staffOf(careerCore())).toEqual([]);
	});
});

const careerPlayers = () => {
	const { season } = marketOf(game);
	return (
		game.query("content.database", {}).players as { team: string }[]
	).filter(({ team }) => team === null || season.graph.teams.has(team)).length;
};

describe("market.staff (Q4)", () => {
	it("shows state, contract and range, without a price", () => {
		const staffed = staffMarket();
		expect(staffOf(staffed).map(({ staff }) => staff)).toEqual(
			STAFF.map(({ id }) => id),
		);
		const { staff: _, ...signed } = staffContractIn(staffed, "gus") ?? {};
		expect(staffRow(staffed, "gus")).toMatchObject({
			status: "club",
			contract: signed,
		});
		expect(staffRow(staffed, "kit")).toMatchObject({
			status: "free",
			contract: null,
		});
		for (const { staff, value } of staffOf(staffed)) {
			const member = STAFF.find(({ id }) => id === staff);
			// Max covers the head coach that left.
			if (!member || staff === "max") continue;
			const { value: exact } = staffMarketValue({
				member,
				position: null,
				league: leagueOf(marketOf(staffed), "forge"),
				titles: { league: 0, international: 0 },
			});
			expect(value.min).toBeLessThan(exact);
			expect(value.max).toBeGreaterThan(exact);
		}
	});

	it("values someone by the post they hold", () => {
		const staffed = staffMarket();
		const before = staffRow(staffed, "cy")?.value;
		staffed.send("staff.assign", {
			team: "forge",
			post: { role: "headCoach" },
			person: "cy",
		});
		expect(staffRow(staffed, "cy")?.value.min).toBeGreaterThan(
			before?.max ?? 0,
		);
	});
});

describe("the valuations (Q5)", () => {
	it("values each person once per state of the career", () => {
		const staffed = staffMarket();
		const players = playersOf(staffed).length;
		const people = staffOf(staffed).length;
		// Another state with the same people.
		change(staffed, { team: careerOf(staffed).team });
		const counts = () =>
			[playerValueAtPeak, staffMarketValue].map(
				(value) => vi.mocked(value).mock.calls.length,
			);
		vi.clearAllMocks();
		staffed.query("market.players", {});
		staffed.query("market.staff", {});
		expect(counts()).toEqual([players, people]);
		staffed.query("market.players", {});
		staffed.query("market.staff", {});
		expect(counts()).toEqual([players, people]);
		change(staffed, { team: careerOf(staffed).team });
		staffed.query("market.players", {});
		expect(counts()).toEqual([2 * players, people]);
	});

	it("works out the ages of the roles once per career and year", () => {
		vi.clearAllMocks();
		const fresh = marketCareer({ seed: 1881 });
		vi.clearAllMocks();
		fresh.query("market.players", {});
		change(fresh, { team: "forge" });
		fresh.query("market.players", {});
		expect(vi.mocked(roleMedianAges)).toHaveBeenCalledTimes(1);
	});
});

it("a club without its analyst sees wider ranges (R1)", () => {
	const staffed = staffMarket();
	const width = () => {
		const { min = 0, max = 0 } = playerRow(staffed, SUB)?.value ?? {};
		return max - min;
	};
	const before = width();
	staffed.send("staff.release", { staff: "cy" });
	expect(width()).toBeGreaterThan(before);
});
