import { describe, expect, it } from "vitest";
import type { Game } from "./bands";
import { snowball } from "./snowball";

// K74: what a gold lead of minute 20 becomes, on games built by hand.

type Read = Pick<Game, "goldAt20" | "goldAt25" | "winner">;
const game = (
	at20: readonly [number, number],
	at25: readonly [number, number] | null,
	winner: "blue" | "red",
): Read => ({
	goldAt20: { blue: at20[0], red: at20[1] },
	goldAt25: at25 && { blue: at25[0], red: at25[1] },
	winner,
});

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
			game([33_000, 30_000], null, "blue"),
			game([33_000, 30_000], [43_000, 38_000], "red"),
		];
		expect(snowball(games)).toEqual({ leads: 2, win: 0.5, added: 2000 });
	});
});
