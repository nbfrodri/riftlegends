import type { DirectorLimits } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { beforeAll, expect, it } from "vitest";
import { max, min } from "../math/int";
import {
	delegate,
	directorGame,
	instruct,
	offersIn,
	setDirectorLevel,
} from "./director.fixtures";
import { careerOf, enrich, limitsOf, spend } from "./market.fixtures";
import type { StaffGame } from "./staff-market.fixtures";

// Whatever the instructions, the money and the level (plan 30, D1 and D2;
// #1621), the director keeps to them, and a better one never pays more.

type Target = { readonly [K in "player" | "staff"]?: string } & {
	readonly post?: object;
};
const BACKUP: Target = { player: "breakwater-sub" };
const TARGETS: readonly Target[] = [
	BACKUP,
	{ player: "shoal-mid" },
	{ player: "forge-mid" },
	{ staff: "cy" },
	{ staff: "kit", post: { role: "psychologist" } },
	{ staff: "gus", post: { role: "assistantCoach" } },
];
const target = fc.constantFrom(...TARGETS);
const money = fc.integer({ min: 0, max: 3_000_000 });
const limits = fc.record(
	{
		maxSalary: money,
		maxFee: money,
		years: fc.integer({ min: 1, max: 3 }),
	},
	{ requiredKeys: [] },
) as fc.Arbitrary<DirectorLimits>;
const level = fc.integer({ min: 0, max: 100 });
/** What the board's wage cap leaves, if it leaves less than there is. */
const room = fc.option(fc.integer({ min: 0, max: 1_500_000 }), { nil: null });

let game: StaffGame;
let start: ReturnType<StaffGame["session"]>;
beforeAll(() => {
	game = directorGame();
	enrich(game, "forge");
	start = game.session();
});

interface Case {
	readonly target: Target;
	readonly limits: DirectorLimits;
	readonly level: number;
	readonly room: number | null;
}

/** The same career, with this director under these instructions. */
function negotiate({ target, limits, level, room }: Case) {
	game.restore(start);
	game.told.length = 0;
	setDirectorLevel(game, level);
	if (Object.keys(limits).length) instruct(game, limits);
	const { wages } = limitsOf(game, "forge");
	if (room !== null) spend(game, "forge", max(0, wages - room));
	const before = limitsOf(game, "forge");
	const answer = delegate(game, target);
	const person = Object.values(target)[0] as string;
	const deal = careerOf(game).market.negotiations.find(
		(offer) => ("player" in offer ? offer.player : offer.staff) === person,
	);
	return { answer, before, deal };
}

it("D1: every round and every deal is within the instructions and the limits", async () => {
	const ends = new Set<string>();
	await fc.assert(
		fc.property(fc.record({ target, limits, level, room }), (input) => {
			const { answer, before, deal } = negotiate(input);
			const { maxSalary, maxFee, years } = input.limits;
			const offers = offersIn(game.told);
			if (!answer.ok) {
				expect(offers).toEqual([]);
				expect(deal).toBeUndefined();
				ends.add("refused");
				return;
			}
			expect(offers.length).toBeGreaterThan(0);
			for (const { salary, fee, years: length } of offers) {
				expect(salary).toBeLessThanOrEqual(maxSalary ?? Infinity);
				expect(fee).toBeLessThanOrEqual(maxFee ?? Infinity);
				expect(fee).toBeLessThanOrEqual(before.transfers);
				if (years !== undefined) expect(length).toBe(years);
			}
			const { transfers, wages, leagueWages } = limitsOf(game, "forge");
			expect(transfers).toBeGreaterThanOrEqual(0);
			expect(wages).toBeGreaterThanOrEqual(0);
			expect(leagueWages ?? 0).toBeGreaterThanOrEqual(0);
			ends.add(deal?.signed ? "signed" : (deal?.status ?? "none"));
		}),
		{ numRuns: 300 },
	);
	// The property says nothing if the talks always end the same way.
	expect([...ends]).toEqual(
		expect.arrayContaining(["refused", "signed", "open", "interested"]),
	);
});

it("D2: with the rest equal, a better director never pays more", async () => {
	let cheaper = 0;
	await fc.assert(
		fc.property(
			fc.record({ target, limits, room }),
			level,
			level,
			(input, a, b) => {
				const worse = negotiate({ ...input, level: min(a, b) });
				const better = negotiate({ ...input, level: max(a, b) });
				// Neither does the level decide whether there is a deal.
				expect(better.answer.ok).toBe(worse.answer.ok);
				expect(better.deal?.signed).toBe(worse.deal?.signed);
				if (!better.deal || !worse.deal) return;
				expect(better.deal.salary).toBeLessThanOrEqual(worse.deal.salary);
				expect(better.deal.fee).toBeLessThanOrEqual(worse.deal.fee);
				if (better.deal.salary < worse.deal.salary) cheaper++;
			},
		),
		{
			numRuns: 200,
			examples: [[{ target: BACKUP, limits: {}, room: null }, 0, 100]],
		},
	);
	expect(cheaper).toBeGreaterThan(20);
});
