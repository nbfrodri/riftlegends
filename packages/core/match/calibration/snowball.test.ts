import { describe, expect, it } from "vitest";
import type { Game } from "./bands";
import { snowball } from "./snowball";

// K74: what a gold lead of minute 20 becomes, on games built by hand.

const game = (
	at20: readonly [number, number],
	at25: readonly [number, number],
	winner: Game["winner"],
	minutes = 31,
) => {
	const mark = (minute: number, [blue, red]: readonly [number, number]) => ({
		minute,
		blue,
		red,
	});
	return {
		goldAt20: { blue: at20[0], red: at20[1] },
		pace: { gold: [mark(20, at20), mark(25, at25)] },
		minutes,
		winner,
	};
};

describe("snowball", () => {
	it("reads the leads from 3,000 to under 5,000, of either side", () => {
		const games = [
			game([33_000, 30_000], [43_000, 38_000], "blue"),
			game([30_000, 34_999], [40_000, 45_999], "red"),
			game([30_000, 33_000], [41_000, 40_000], "blue"),
			game([32_999, 30_000], [60_000, 30_000], "blue"),
			game([35_000, 30_000], [60_000, 30_000], "blue"),
		];
		// +2,000, +1,000 and, for the one that turned around, -4,000.
		expect(snowball(games)).toEqual({ leads: 3, win: 2 / 3, added: -1000 / 3 });
	});

	it("leaves the games over by minute 25 out of the gold added, not of the wins", () => {
		const games = [
			game([33_000, 30_000], [60_000, 30_000], "blue", 25),
			game([33_000, 30_000], [43_000, 38_000], "red"),
		];
		expect(snowball(games)).toEqual({ leads: 2, win: 0.5, added: 2000 });
	});
});
