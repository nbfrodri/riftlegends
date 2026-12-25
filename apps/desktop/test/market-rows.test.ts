import type { MarketPlayers } from "@rift-legends/contracts";
import { describe, expect, test } from "vitest";
import type { DatabasePlayer } from "../src/renderer/database/database-filters";
import {
	type MarketTerms,
	marketRows,
	valueCentre,
} from "../src/renderer/market-rows";

// What the market adds to each player of the content (plan 17, J1).

const player = (id: string) => ({ id, handle: id }) as DatabasePlayer;
const terms = (id: string, patch: Partial<MarketTerms> = {}) =>
	({
		player: id,
		status: "club",
		contract: null,
		value: { min: 100_000, max: 200_000 },
		price: null,
		personality: "balanced",
		residency: { status: "local" },
		...patch,
	}) as MarketPlayers[number];

describe("marketRows", () => {
	test("gives each player their terms, in the order of the content", () => {
		const rows = marketRows(
			[player("ana"), player("bo")],
			[terms("bo", { status: "free" }), terms("ana")],
		);
		expect(rows.map(({ id, market }) => [id, market?.status])).toEqual([
			["ana", "club"],
			["bo", "free"],
		]);
	});

	test("keeps whoever the market does not know, without terms", () => {
		const [row] = marketRows([player("ana")], []);
		expect(row).toEqual(player("ana"));
	});
});

test("U7: the value sorts by the centre of its range, not by an end", () => {
	const wide = { min: 1_000_000, max: 2_200_000 };
	const narrow = { min: 1_300_000, max: 1_700_000 };
	expect(valueCentre(wide)).toBeGreaterThan(valueCentre(narrow));
	expect(valueCentre({ min: 22_000, max: 29_000 })).toBe(25_500);
});
