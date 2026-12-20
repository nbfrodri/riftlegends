import { MANAGER_PROFILES } from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
	DECISION_FACTORS,
	type DecisionOption,
	decide,
	LIMITS,
	rankOptions,
} from "./decide";

// Plan 52, F1 to F4 (#1758): a decision is the user's breakdown of each option
// weighed by the manager's profile. Nothing says which club is the user's.

const option = fc.record({
	lines: fc.array(
		fc.record({
			factor: fc.constantFrom(...DECISION_FACTORS),
			points: fc.integer({ min: -5000, max: 5000 }),
		}),
		{ maxLength: 6 },
	),
	blocked: fc.subarray([...LIMITS]),
});

/** Options with unique ids, some of them past a limit. */
const options = fc
	.uniqueArray(fc.string({ minLength: 1, maxLength: 6 }), { maxLength: 8 })
	.chain((ids) =>
		fc
			.array(option, { minLength: ids.length, maxLength: ids.length })
			.map((rows) => rows.map((row, n) => ({ id: ids[n] ?? "", ...row }))),
	);

const profiles = fc.constantFrom(...MANAGER_PROFILES);

const sum = ({ lines }: DecisionOption) =>
	lines.reduce((total, { points }) => total + points, 0);

const fits = ({ blocked }: DecisionOption) => blocked.length === 0;

/** What the user's breakdown puts first: most points, then by id. */
const usersFirst = (all: readonly DecisionOption[]) =>
	[...all.filter(fits)].sort(
		(a, b) => sum(b) - sum(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
	)[0];

const line = (factor: (typeof DECISION_FACTORS)[number], points: number) => ({
	factor,
	points,
});

describe("one decision function for the user and the AI (F1, F2)", () => {
	it("with the Steady profile, chooses what the user's breakdown puts first", () => {
		fc.assert(
			fc.property(options, (all) => {
				expect(decide(all, "steady")?.id).toBe(usersFirst(all)?.id);
			}),
		);
	});

	it("breaks a tie of points by id", () => {
		const tied = [
			{ id: "b", lines: [line("level", 10)], blocked: [] },
			{ id: "a", lines: [line("need", 10)], blocked: [] },
		];
		expect(decide(tied, "steady")?.id).toBe("a");
		expect(rankOptions(tied).map(({ id }) => id)).toEqual(["a", "b"]);
	});

	it("gives an AI club the breakdown the user sees for the same options", () => {
		fc.assert(
			fc.property(options, (all) => {
				const user = rankOptions(all);
				const chosen = decide(all, "steady");
				expect(chosen ? [chosen] : []).toEqual(user.filter(fits).slice(0, 1));
			}),
		);
	});
});

describe("the limits (F3)", () => {
	it("never chooses an option past a limit", () => {
		fc.assert(
			fc.property(options, profiles, (all, profile) => {
				const chosen = decide(all, profile);
				if (chosen) expect(chosen.blocked).toEqual([]);
				else expect(all.filter(fits)).toEqual([]);
			}),
		);
	});

	it("chooses nothing when every option is past a limit, as a club without budget", () => {
		const broke = [
			{ id: "sign", lines: [line("need", 900)], blocked: ["budget" as const] },
			{
				id: "director",
				lines: [line("need", 400)],
				blocked: ["budget" as const],
			},
		];
		for (const profile of MANAGER_PROFILES)
			expect(decide(broke, profile)).toBeNull();
	});
});

describe("the breakdown of a decision (F4)", () => {
	it("is the user's lines and the profile as one more line", () => {
		fc.assert(
			fc.property(options, profiles, (all, profile) => {
				for (const scored of rankOptions(all, profile)) {
					const source = all.find(({ id }) => id === scored.id);
					expect(scored.lines).toEqual(source?.lines);
					expect(scored.total).toBe(
						sum(scored) + (scored.profile?.points ?? 0),
					);
					if (scored.profile)
						expect(scored.profile).toEqual({
							profile,
							points: expect.any(Number),
						});
				}
			}),
		);
	});

	it("has no profile line with the Steady profile", () => {
		fc.assert(
			fc.property(options, (all) => {
				for (const scored of rankOptions(all, "steady"))
					expect(scored.profile).toBeUndefined();
			}),
		);
	});

	it("lets the profile change the choice: a Buyer pays, a Saver does not", () => {
		const choices = [
			{
				id: "star",
				lines: [line("level", 900), line("cost", -800)],
				blocked: [],
			},
			{ id: "keep", lines: [line("level", 300)], blocked: [] },
		];
		expect(decide(choices, "steady")?.id).toBe("keep");
		expect(decide(choices, "buyer")).toMatchObject({
			id: "star",
			profile: { profile: "buyer" },
		});
		expect(decide(choices, "saver")?.id).toBe("keep");
	});
});
