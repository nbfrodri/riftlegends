import {
	type MatchContent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Edge, edge } from "./contests/edge";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { mentalEdge, type SeriesContext } from "./mental";
import { createMatch, type MatchState } from "./state";

// Per-player consistency in the form of the day (plan 08, #762 decision 5, #770).

const MINUTE = 20;
const AT = (MINUTE - 1) * 60;
const SEEDS = Array.from({ length: 200 }, (_, seed) => seed);

const opening: SeriesContext = {
	game: 1,
	decisive: false,
	stage: "regular",
	results: [],
};

/** The fictional content with the consistency of each forge role `values` sets. */
const consistent = (
	values: Partial<Record<Role, number>>,
	base: MatchContent = fictionalMatchContent,
): MatchContent => ({
	...base,
	players: base.players.map((p) => {
		const role = ROLES.find((r) => p.id === `forge-${r}`);
		const value = role === undefined ? undefined : values[role];
		return value === undefined
			? p
			: { ...p, attributes: { ...p.attributes, consistency: value } };
	}),
});

/** Minute 20 of forge (blue) against shoal (red), game 1 of the regular stage. */
function stateOf(match: MatchContent, seed: number): MatchState {
	const setup = matchSetup({ match, seed });
	return {
		...createMatch({
			...setup,
			mental: {
				blue: mentalEdge(setup.draft, match, setup.blue, "blue", opening),
				red: mentalEdge(setup.draft, match, setup.red, "red", opening),
			},
		}),
		minute: MINUTE,
	};
}

/** `state` with `roles` of `side` down for the whole minute. */
const without = (
	state: MatchState,
	side: Side,
	roles: readonly Role[],
): MatchState => ({
	...state,
	[side]: {
		...state[side],
		players: {
			...state[side].players,
			...Object.fromEntries(
				roles.map((role) => [
					role,
					{
						...state[side].players[role],
						respawnAt: AT + 1000,
						diedAt: AT - 5,
						busyUntil: AT - 5,
					},
				]),
			),
		},
	},
});

type Name = "top" | "mid" | "bot" | "jungle" | "fight" | "objective" | "siege";
const NAMES: readonly Name[] = [
	"top",
	"mid",
	"bot",
	"jungle",
	"fight",
	"objective",
	"siege",
];
const contestOf = (state: MatchState, name: Name): Edge =>
	name === "top" || name === "mid" || name === "bot"
		? edge(state, "lane", {}, name, AT)
		: edge(state, name, {}, "top", AT);
const form = (result: Edge) =>
	result.causes.find((c) => c.key === "form")?.points ?? 0;

const states = new Map<MatchContent, readonly MatchState[]>();
/** The match of every seed on `match`, built once for the whole file. */
function statesOf(match: MatchContent) {
	const built = states.get(match) ?? SEEDS.map((seed) => stateOf(match, seed));
	states.set(match, built);
	return built;
}

/** The form of blue over red in a contest, seed by seed. */
const forms = (match: MatchContent, name: Name, down: readonly Role[] = []) =>
	statesOf(match).map((state) =>
		form(contestOf(without(state, "blue", down), name)),
	);

/** Spread of a sample: its mean squared deviation from the mean. */
const spread = (values: readonly number[]) => {
	const mean = values.reduce((a, b) => a + b, 0) / values.length;
	return values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
};

describe("the form of the day per player (#770)", () => {
	const steady = consistent({ mid: 90 });
	const erratic = consistent({ mid: 10 });

	it("a less consistent mid has more variance in his lane", () => {
		expect(spread(forms(erratic, "mid"))).toBeGreaterThan(
			spread(forms(steady, "mid")) * 1.2,
		);
	});

	it("the lanes of his mates do not change at all", () => {
		for (const lane of ["top", "bot"] as const) {
			expect(forms(erratic, lane)).toEqual(forms(steady, lane));
		}
	});

	it("weighs in a fight by his presence: more spread with him up, none from him when down", () => {
		expect(spread(forms(erratic, "fight"))).toBeGreaterThan(
			spread(forms(steady, "fight")),
		);
		expect(forms(erratic, "fight", ["mid"])).toEqual(
			forms(steady, "fight", ["mid"]),
		);
	});

	it("two lanes of the same team share the team's roll", () => {
		// Equal players: the top and mid lanes differ only by each laner's own roll,
		// so they move together across seeds through the team's.
		const top = forms(fictionalMatchContent, "top");
		const mid = forms(fictionalMatchContent, "mid");
		const mean = (v: readonly number[]) =>
			v.reduce((a, b) => a + b, 0) / v.length;
		const [mt, mm] = [mean(top), mean(mid)];
		const covariance =
			top.reduce((sum, t, i) => sum + (t - mt) * ((mid[i] ?? 0) - mm), 0) /
			top.length;
		expect(covariance).toBeGreaterThan(0);
		expect(top).not.toEqual(mid);
	});

	it("without a series a player's consistency changes nothing", () => {
		const lone = (match: MatchContent) =>
			form(contestOf(createMatch(matchSetup({ match })), "mid"));
		expect(lone(erratic)).toBe(lone(steady));
	});
});

describe("monotonicity with extreme consistency (D5)", () => {
	const extremes = fc.array(fc.constantFrom(0, 100), {
		minLength: 5,
		maxLength: 5,
	});
	const roles = fc.subarray([...ROLES]);
	const name = fc.constantFrom(...NAMES);

	it("one more player up never lowers his side's chance, whatever his form", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 0, max: 10_000 }),
				extremes,
				roles,
				fc.constantFrom(...ROLES),
				name,
				(seed, values, down, extra, contest) => {
					const match = consistent(
						Object.fromEntries(ROLES.map((r, i) => [r, values[i] ?? 50])),
					);
					const state = stateOf(match, seed);
					const before = contestOf(without(state, "blue", down), contest);
					const after = contestOf(
						without(
							state,
							"blue",
							down.filter((r) => r !== extra),
						),
						contest,
					);
					expect(after.blue).toBeGreaterThanOrEqual(before.blue);
				},
			),
			{ numRuns: 200 },
		);
	});
});
