import type { MatchEvent } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { lazy } from "../../test/lazy";
import { TEMPLATES } from "../fixtures/identities";
import { COUNTS, playMix } from "./play-mix";

// K10 (plan 08, #355): the composition decides the mix of plays. 600 games
// per identity, 300 on each side, against the same balanced rival.

const PER_SIDE = 300;
const mixes = Object.fromEntries(
	(Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[]).map((id) => [
		id,
		lazy(() => playMix(id, PER_SIDE)),
	]),
) as Record<keyof typeof TEMPLATES, () => ReturnType<typeof playMix>>;

const between = (value: number, min: number, max: number) => {
	expect(value).toBeGreaterThanOrEqual(min);
	expect(value).toBeLessThanOrEqual(max);
};

it("counts full teams in the pits from 14:00 but in the jungle only from 20:00", () => {
	const fight: MatchEvent = {
		game: 1,
		kind: "fight",
		side: "red",
		initiator: "blue",
		minute: 20,
		second: 59,
		zone: "jungle-blue-top",
		kills: [],
		causes: [],
		chance: 5000,
		gold: { blue: 0, red: 0 },
	};
	expect(COUNTS.fiveOnFive(fight, "blue")).toBe(false);
	expect(COUNTS.fiveOnFive({ ...fight, minute: 21, second: 0 }, "blue")).toBe(
		true,
	);
	expect(
		COUNTS.fiveOnFive(
			{ ...fight, zone: "dragon-pit", minute: 15, second: 0 },
			"blue",
		),
	).toBe(true);
});

describe("K10 · play mix by composition", () => {
	it("poke starts 2 to 5 sieges, at least one more than engage", () => {
		const { sieges } = mixes.siege();
		between(sieges, 2, 5);
		expect(sieges - mixes.collapse().sieges).toBeGreaterThanOrEqual(1);
	}, 600_000);

	it("engage starts at least one more fight of five than poke", () => {
		expect(
			mixes.collapse().fiveOnFive - mixes.siege().fiveOnFive,
		).toBeGreaterThanOrEqual(1);
	}, 600_000);

	// It starts 2 without the small jungle fights: expected to miss until
	// #1898 (user, 21-12).
	it.fails("engage starts 3 to 7 fights of five", () => {
		between(mixes.collapse().fiveOnFive, 3, 7);
	}, 600_000);

	it("split takes 1 to 3 more side turrets than front-to-back", () => {
		between(mixes.sidelanes().sideTowers - mixes.backline().sideTowers, 1, 3);
	}, 600_000);

	it("tempo takes 1 to 2 more early objectives than scaling", () => {
		between(
			mixes.earlyTempo().earlyObjectives - mixes.lateScaling().earlyObjectives,
			1,
			2,
		);
	}, 600_000);
});
