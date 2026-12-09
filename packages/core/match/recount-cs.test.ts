import { describe, expect, it } from "vitest";
import { matchSetup } from "./fixtures/setup";
import { playGame } from "./play";
import { recountCs } from "./recount-cs";

describe("recountCs (#1174)", () => {
	it("counts from the facts the CS every snapshot of the game has", () => {
		for (const seed of [1, 2, 3, 7, 11, 42, 99, 123]) {
			const setup = matchSetup({ seed });
			const { facts, snapshots } = playGame(setup);
			const legacy = snapshots.map((snapshot) => ({
				...snapshot,
				players: snapshot.players.map((p) => ({ ...p, cs: 0 })),
			}));
			expect(recountCs(facts, legacy, setup.match.rules)).toEqual(snapshots);
		}
	});

	it("has nothing to count without snapshots", () => {
		expect(recountCs([], [], matchSetup().match.rules)).toEqual([]);
	});
});
