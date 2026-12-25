import {
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
} from "@rift-legends/contracts";
import { expect, test, vi } from "vitest";
import { playerMarketValue } from "./value";

// V8 with a factor other than 1: the role factor is data, so a calibration
// that sets one must reach the value.
vi.mock(import("@rift-legends/contracts"), async (importOriginal) => {
	const original = await importOriginal();
	const { MARKET_VALUE } = original;
	return {
		...original,
		MARKET_VALUE: {
			...MARKET_VALUE,
			role: { ...MARKET_VALUE.role, top: 15_000 },
		},
	};
});

const flat = Object.fromEntries(
	PLAYER_ATTRIBUTES.map((key) => [key, 0]),
) as Record<PlayerAttribute, number>;

test("V8: a role factor of 1.5 adds half the value before form and titles", () => {
	const player = {
		id: "p1",
		age: 40,
		attributes: flat,
		remainders: {},
		level: 85,
		league: "LCK",
		form: null,
		titles: { league: 0, international: 0 },
		awards: { leagueMvp: 0, allPro1: 0 },
	};
	const top = playerMarketValue({ ...player, role: "top" }, 1);
	expect(top.parts.role).toBe(825_000);
	expect(top.value).toBe(2_475_000);
	expect(playerMarketValue({ ...player, role: "mid" }, 1).value).toBe(
		1_650_000,
	);
});
