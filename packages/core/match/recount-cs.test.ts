import { describe, expect, it } from "vitest";
import { SIM_VERSION } from "../version";
import { matchSetup } from "./fixtures/setup";
import { playGame } from "./play";
import { recountCs } from "./recount-cs";

/** A game with junglers who farm the same: the facts do not have it (#2247). */
const evenFarm = (seed: number) => {
	const setup = matchSetup({ seed });
	return {
		...setup,
		match: {
			...setup.match,
			players: setup.match.players.map((player) => ({
				...player,
				attributes: { ...player.attributes, farming: 60 },
			})),
		},
	};
};

describe("recountCs (#1174)", () => {
	it.each([1, 2, 3, 7, 11, 42, 99, 123])(
		"counts from the facts the CS every snapshot of the game has, seed %i",
		(seed) => {
			const setup = evenFarm(seed);
			const { facts, snapshots } = playGame(setup);
			const legacy = snapshots.map((snapshot) => ({
				...snapshot,
				players: snapshot.players.map((p) => ({ ...p, cs: 0 })),
			}));
			expect(recountCs(facts, legacy, setup.match.rules, SIM_VERSION)).toEqual(
				snapshots,
			);
		},
	);

	it("gives a game of an older simulation the CS it was played with (#1869)", () => {
		const setup = matchSetup({ seed: 7 });
		const { facts, snapshots } = playGame(setup);
		const last = (sim: number) =>
			recountCs(facts, snapshots, setup.match.rules, sim).at(-1)?.players ?? [];
		const [older, now] = [last(76), last(SIM_VERSION)];
		expect(older).toHaveLength(10);
		for (const [i, { cs }] of now.entries())
			expect(older[i]?.cs).toBeLessThan(cs);
	});

	it("has nothing to count without snapshots", () => {
		expect(recountCs([], [], matchSetup().match.rules, SIM_VERSION)).toEqual(
			[],
		);
	});
});
