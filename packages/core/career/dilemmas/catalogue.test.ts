import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { movedBy } from "./caps";
import { DILEMMAS } from "./catalogue";
import { beatIt, club, input, row, split } from "./dilemmas.fixtures";
import type { OfferedOption } from "./offer";
import { type DilemmaInput, pickDilemma } from "./pick";
import type { Situation } from "./shape";

// The rows of the catalogue (plan 55 §3 and X3; #2084). A new row adds here a
// club that gets all its options.

const overCap = club({ wages: 5_100_000 });
const CASES: Record<string, Partial<DilemmaInput>> = {
	"board-challenge": { events: [beatIt()] },
	"last-chance": { events: [{ kind: "objectiveMissed", day: 1000 }] },
	"wages-over-cap": {
		club: overCap,
		events: [{ kind: "preseason", day: 1000 }],
	},
};

const offeredBy = (
	situation: Situation,
	changes: Partial<DilemmaInput> | undefined,
) => pickDilemma([situation], input(changes))?.options ?? [];

/** What an option is worth in each system, at its worst and at its best. */
function worthOf(option: OfferedOption): number[] {
	const { this: now, next } = movedBy(option);
	const harder = option.effects.reduce(
		(sum, effect) =>
			effect.kind === "target" ? sum + (effect.harder ? 1 : -1) : sum,
		0,
	);
	const pledge = option.later?.on.kind;
	return [
		...[now, next].flatMap(({ transfers, wageCap }) => [
			transfers.low,
			transfers.high,
			wageCap.low,
			wageCap.high,
		]),
		-harder,
		// To be told a place is no cost; to give up something possible today is.
		...(
			["noSignings", "signStarter", "wagesUnderCap", "offerRenewal"] as const
		).map((kind) => (pledge === kind ? -1 : 0)),
	];
}

const SILENCE: OfferedOption = { id: "silence", effects: [] };

/** Pairs where the first is as good as the second or better in everything. */
function betterInAll(options: readonly OfferedOption[]) {
	const all = [...options, SILENCE].map((option) => ({
		id: option.id,
		worth: worthOf(option),
	}));
	return all.flatMap((one) =>
		all
			.filter(
				(other) =>
					other !== one &&
					one.worth.every((worth, n) => worth >= (other.worth[n] ?? 0)),
			)
			.map((other) => `${one.id} over ${other.id}`),
	);
}

describe("every row (X3)", () => {
	it("has its own id and two or three options", () => {
		const ids = DILEMMAS.map(({ id }) => id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const { options } of DILEMMAS) {
			expect([2, 3]).toContain(options.length);
			expect(new Set(options.map(({ id }) => id)).size).toBe(options.length);
		}
	});

	it.each(DILEMMAS.map((row) => [row.id, row] as const))(
		"%s: every option costs something and none beats another",
		(id, situation) => {
			const options = offeredBy(situation, CASES[id]);
			expect(options.map((option) => option.id)).toEqual(
				situation.options.map((option) => option.id),
			);
			expect(betterInAll(options)).toEqual([]);
		},
	);

	it("leaves only money pending, and of next year if it can outlast this one", () => {
		// A window can close in the next season, and that is where it is paid.
		const outlasts = new Set(["noSignings", "signStarter", "offerRenewal"]);
		for (const { options } of DILEMMAS)
			for (const { later } of options) {
				if (!later || "bet" in later) continue;
				for (const effect of [...(later.kept ?? []), ...(later.broken ?? [])]) {
					expect(["transfers", "wageCap"]).toContain(effect.kind);
					if (outlasts.has(later.promise.kind))
						expect(effect).toMatchObject({ season: "next" });
				}
			}
	});

	it("P6: whatever bets on the next series closes as it starts", () => {
		for (const { options, until } of DILEMMAS)
			for (const { later } of options)
				if (later && "bet" in later && later.bet === "nextSeries")
					expect(until).toBe("nextSeries");
	});

	it("finds a free option, a better one and one worse than silence", () => {
		const free = row("a", {
			options: [
				{ id: "gift", effects: [{ kind: "transfers", share: 400 }] },
				{ id: "less", effects: [{ kind: "transfers", share: 200 }] },
				{ id: "loss", effects: [{ kind: "wageCap", share: -300 }] },
			],
		});
		const found = betterInAll(
			offeredBy(free, { events: [{ kind: "preseason", day: 1000 }] }),
		);
		expect(found).toContain("gift over silence");
		expect(found).toContain("gift over less");
		expect(found).toContain("silence over loss");
	});
});

describe("board dilemmas", () => {
	it("D1, D2 and D5: the board asks", () => {
		const asker = Object.fromEntries(
			DILEMMAS.map((row) => [row.id, row.asker]),
		);
		expect(asker).toMatchObject({
			"board-challenge": "board",
			"last-chance": "board",
			"wages-over-cap": "board",
		});
	});

	const figures = (id: string, changes = CASES[id]) => {
		const situation = DILEMMAS.find((row) => row.id === id);
		if (!situation) throw new Error(id);
		return offeredBy(situation, changes);
	};

	it("D1: money next year for reaching the next step, or less if not", () => {
		expect(figures("board-challenge")[1]?.later).toEqual({
			on: { kind: "place", target: "top4" },
			kept: [
				{ kind: "transfers", season: "next", share: 1000, amount: 400_000 },
			],
			broken: [
				{ kind: "transfers", season: "next", share: -600, amount: -240_000 },
			],
		});
	});

	it("D2: only with the job in danger", () => {
		const last = CASES["last-chance"];
		const safe = { ...last, club: club({ inDanger: false }) };
		expect(figures("last-chance", safe)).toEqual([]);
		// Asked for the final, there is nothing higher to stake.
		const top = { ...last, club: club({ nextSplit: split("final") }) };
		expect(figures("last-chance", top).map(({ id }) => id)).toEqual([
			"need-time",
			"same-squad",
		]);
	});

	it("D5: moves two dollars of transfers for each one of wages", () => {
		expect(figures("wages-over-cap")[0]?.effects).toEqual([
			{ kind: "wageCap", season: "this", amount: 100_000, share: 200 },
			{ kind: "transfers", season: "this", amount: -200_000, share: -500 },
		]);
	});

	it("D5: never moves more than the excess, 4 % of the cap or 12 % of transfers", async () => {
		const money = fc.integer({ min: 100_000, max: 20_000_000 });
		await fc.assert(
			fc.property(
				money,
				money,
				fc.integer({ min: 1, max: 5_000_000 }),
				(transferBudget, wageCap, excess) => {
					const now = club({
						transferBudget,
						transfersLeft: transferBudget,
						wageCap,
						wages: wageCap + excess,
					});
					const [move] = figures("wages-over-cap", {
						...CASES["wages-over-cap"],
						club: now,
					});
					const [cap, cost] = move?.effects ?? [];
					if (cap?.kind !== "wageCap" || cost?.kind !== "transfers")
						throw new Error("not offered");
					expect(cap.amount).toBeGreaterThan(0);
					expect(cap.amount).toBeLessThanOrEqual(excess);
					expect(cap.amount * 25).toBeLessThanOrEqual(wageCap);
					expect(cost.amount).toBe(-2 * cap.amount);
					expect(-cost.amount * 100).toBeLessThanOrEqual(12 * transferBudget);
					expect(cap.share).toBeLessThanOrEqual(400);
					expect(cost.share).toBeGreaterThanOrEqual(-1200);
				},
			),
		);
	});
});
