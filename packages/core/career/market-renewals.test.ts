import { type PlayerContract, ROLES } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { max, min } from "../math/int";
import {
	careerOf,
	change,
	contractIn,
	limitsOf,
	type MarketGame,
	marketCareer,
	marketOf,
	setLevels,
	sign,
} from "./market.fixtures";
import { clubFinances } from "./market-budget";
import type { MarketState } from "./market-people";
import { purseFor } from "./market-pursuit";
import { renewSquads } from "./market-renewals";

// Whom the AI clubs renew as the contracts of 2026 end (plan 17, R5; plan 52,
// K1; #1763), in a league of four whose clubs have two tops each.

const SHOAL = ["top", "sub", "jungle", "mid", "bot", "support"].map(
	(role) => `shoal-${role}`,
);
let game: MarketGame;
let opened: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game = marketCareer();
	change(game, {
		contracts: careerOf(game).contracts.map((contract) => ({
			...contract,
			untilSeason: 2028,
		})),
	});
	opened = game.session();
});
beforeEach(() => game.restore(opened));

/** 2027 as it opens, with the contracts of `ended` over. */
function opening(ended: readonly string[]): MarketState {
	for (const id of ended) sign(game, id, { untilSeason: 2026 });
	const state = marketOf(game);
	return { ...state, season: { ...state.season, year: 2027 } };
}

/** Which of Shoal's have a contract in 2027, and what it leaves the club. */
function renewed(ended: readonly string[]) {
	const start = opening(ended);
	const { career, letGo } = renewSquads(start);
	change(game, { contracts: career.contracts });
	const signed = SHOAL.filter(
		(id) => (contractIn(game, id)?.untilSeason ?? 0) >= 2027,
	);
	const state = { ...start, career };
	return { start, state, letGo, signed };
}

const wagesOf = (state: MarketState) => purseFor(state, "shoal", 0)?.wages ?? 0;

/** What the positions of Shoal without anyone cost at least. */
function vacant(state: MarketState, signed: readonly string[]) {
	const open = ROLES.filter(
		(role) =>
			!signed.includes(`shoal-${role}`) &&
			!(role === "top" && signed.includes("shoal-sub")),
	);
	const club = clubFinances(state, "shoal");
	return open.length * (club?.rules.minimumSalary ?? 0);
}

describe("what a club keeps for the positions it leaves empty (R5, M2)", () => {
	it("does not spend on a substitute what a vacancy needs", () => {
		const keeps = (level: number) => {
			game.restore(opened);
			setLevels(game, (id) =>
				id === "shoal-mid" ? 40 : id === "shoal-sub" ? level : null,
			);
			const { state, signed } = renewed(["shoal-mid", "shoal-sub"]);
			expect(signed).not.toContain("shoal-mid");
			expect(wagesOf(state)).toBeGreaterThanOrEqual(vacant(state, signed));
			return signed.includes("shoal-sub");
		};
		expect(keeps(88)).toBe(true);
		// He costs all it has but 680 $: nobody else could come.
		expect(keeps(92)).toBe(false);
	});

	it("keeps a place in the squad for each one too", () => {
		const state = marketOf(game);
		const spots = (others: number) =>
			purseFor(state, "shoal", others)?.rosterSpots;
		expect(spots(2)).toBe(limitsOf(game, "shoal").rosterSpots - 2);
	});

	it("whoever ends, whatever they are worth and the club can pay", async () => {
		const others = SHOAL.filter((id) => id !== "shoal-bot");
		await fc.assert(
			fc.property(
				fc.subarray(others),
				fc.array(fc.integer({ min: 40, max: 95 }), {
					minLength: SHOAL.length,
					maxLength: SHOAL.length,
				}),
				fc.integer({ min: 0, max: 100_000 }),
				(ended, levels, left) => {
					const after = (spending = 0) => {
						game.restore(opened);
						setLevels(game, (id) => levels[SHOAL.indexOf(id)] ?? null);
						const { salary = 0 } = contractIn(game, "shoal-bot") ?? {};
						sign(game, "shoal-bot", { salary: salary + spending });
						return renewed(ended);
					};
					// With `left` over what it would spend if it had plenty.
					const spare = max(0, wagesOf(after().state) - left);
					const { start, state, signed } = after(spare);
					expect(wagesOf(state)).toBeGreaterThanOrEqual(
						min(wagesOf(start), vacant(state, signed)),
					);
				},
			),
			{ numRuns: 100 },
		);
	});
});

describe("a substitute whose starter leaves", () => {
	const levels = (id: string) =>
		id === "shoal-top" ? 55 : id === "shoal-sub" ? 76 : 80;
	const ended = ["shoal-top", "shoal-sub"];

	it("is weighed as the one who would play", () => {
		setLevels(game, levels);
		const { signed, letGo } = renewed(ended);
		expect([...letGo.keys()]).toEqual(["shoal-top"]);
		expect(signed).toContain("shoal-sub");
	});

	it("is still a substitute while someone plays his position", () => {
		setLevels(game, (id) => (id === "shoal-top" ? 80 : levels(id)));
		const { letGo } = renewed(ended);
		const own = letGo.get("shoal-sub" as PlayerContract["player"]);
		expect(own?.points.need).toBeUndefined();
		expect([...letGo.keys()]).toEqual(["shoal-sub"]);
	});
});
