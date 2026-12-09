import type { MatchEvent, Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { PITS, pitCounts, sideEdge } from "./sides";

type Taken = Pick<MatchEvent, "kind" | "side" | "grubs">;
const take = (
	kind: MatchEvent["kind"],
	side: Side,
	grubs?: Record<Side, number>,
): Taken => ({ kind, side, ...(grubs ? { grubs } : {}) });

describe("objectives by side (#363, K47)", () => {
	it("counts each pit's objectives by the side that took them, the grubs one by one", () => {
		const counts = pitCounts([
			take("grub", "blue", { blue: 2, red: 1 }),
			take("dragon", "red"),
			take("dragon", "red"),
			take("dragon", "blue"),
			take("herald", "blue"),
			take("baron", "red"),
			take("elder", "red"),
			take("tower", "blue"),
		]);
		expect(counts).toEqual({
			grub: { blue: 2, red: 1 },
			dragon: { blue: 1, red: 2 },
			herald: { blue: 1, red: 0 },
			baron: { blue: 0, red: 1 },
		});
	});

	it("measures blue's edge as half the gap of the winner's share when blue wins and when red wins", () => {
		const none = { blue: 0, red: 0 };
		const games = [
			// Blue wins taking 3 of 4 dragons; red wins taking 1 of 2.
			{
				winner: "blue" as const,
				pits: {
					grub: none,
					herald: none,
					baron: none,
					dragon: { blue: 3, red: 1 },
				},
			},
			{
				winner: "red" as const,
				pits: {
					grub: none,
					herald: none,
					baron: none,
					dragon: { blue: 1, red: 1 },
				},
			},
		];
		const edge = sideEdge(games);
		expect(edge.dragon).toBeCloseTo((75 - 50) / 2, 6);
		for (const pit of PITS.filter((p) => p !== "dragon")) {
			expect(edge[pit]).toBe(0);
		}
	});

	it("is even when each side wins with the same share of a pit", () => {
		const share = (winner: Side) => ({
			winner,
			pits: {
				grub: {
					blue: winner === "blue" ? 2 : 1,
					red: winner === "red" ? 2 : 1,
				},
				dragon: { blue: 0, red: 0 },
				herald: { blue: 0, red: 0 },
				baron: { blue: 0, red: 0 },
			},
		});
		expect(sideEdge([share("blue"), share("red")]).grub).toBeCloseTo(0, 6);
	});
});
