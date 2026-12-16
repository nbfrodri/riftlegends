import {
	type MatchContent,
	type PlayerAttribute,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { lazy } from "../test/lazy";
import { compositionTable } from "./composition/table";
import { type Edge, edge } from "./contests/edge";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { type MentalEdge, mentalEdge, type SeriesContext } from "./mental";
import { createMatch, type MatchState } from "./state";

/** Blue's composition against itself. */
const mirrored = lazy(() => {
	const setup = matchSetup();
	return compositionTable({ ...setup, red: setup.blue });
});

// Per-player mental of plan 08 (#762, #767): P1–P6, P8 and P9.

type Player = MatchContent["players"][number];
type Values = Partial<Record<PlayerAttribute, number>>;

const MINUTE = 20;
const AT = (MINUTE - 1) * 60;

/** Every player's mental at the point where it adds nothing: composure and focus 50, the rest 100. */
const calm: MatchContent = {
	...fictionalMatchContent,
	players: fictionalMatchContent.players.map((p) => ({
		...p,
		attributes: {
			...p.attributes,
			composure: 50,
			focus: 50,
			experience: 100,
			resilience: 100,
		},
	})),
};

/** `base` with the attributes of the players `pick` chooses set to `values`. */
const tuned = (
	values: Values,
	pick: (p: Player) => boolean,
	base: MatchContent = calm,
): MatchContent => ({
	...base,
	players: base.players.map((p) =>
		pick(p) ? { ...p, attributes: { ...p.attributes, ...values } } : p,
	),
});
const forgeMid = (p: Player) => p.id === "forge-mid";
const forge = (p: Player) => p.id.startsWith("forge-");

const opening: SeriesContext = {
	game: 1,
	decisive: false,
	stage: "regular",
	results: [],
};

/** The setup of forge (blue) against shoal (red) with each side's series context. */
function setupOf(
	match: MatchContent,
	blue: Partial<SeriesContext>,
	red: Partial<SeriesContext> = blue,
) {
	const setup = matchSetup({ match });
	return {
		...setup,
		mental: {
			blue: mentalEdge(setup.draft, match, setup.blue, "blue", {
				...opening,
				...blue,
			}),
			red: mentalEdge(setup.draft, match, setup.red, "red", {
				...opening,
				...red,
			}),
		},
	};
}

/** A fixed state at minute 20 of that setup. */
const stateOf = (...args: Parameters<typeof setupOf>): MatchState => ({
	...createMatch(setupOf(...args)),
	minute: MINUTE,
});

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
const points = (result: Edge, key: string) =>
	result.causes.find((c) => c.key === key)?.points ?? 0;

const decisive = { decisive: true } as const;
const events = (setup: ReturnType<typeof setupOf>) =>
	JSON.stringify(playMatch(setup, MATCH_CONTESTS).events);

describe("P1 · composure per player", () => {
	const low = lazy(() => stateOf(tuned({ composure: 30 }, forgeMid), decisive));
	const high = lazy(() =>
		stateOf(tuned({ composure: 60 }, forgeMid), decisive),
	);

	it("changes the mid lane of a decisive game and not the top lane", () => {
		expect(contestOf(low(), "top").blue).toBe(contestOf(high(), "top").blue);
		expect(contestOf(low(), "mid").blue).toBeLessThan(
			contestOf(high(), "mid").blue,
		);
		// 30 counts as 10 (weak link): (10 − 50) × 60 % against (60 − 50) × 60 %.
		expect(
			points(contestOf(low(), "mid"), "composure") -
				points(contestOf(high(), "mid"), "composure"),
		).toBe(-300_000);
	});

	it("changes a fight in proportion to the mid's weight (2,000 of 10,000)", () => {
		expect(
			points(contestOf(low(), "fight"), "composure") -
				points(contestOf(high(), "fight"), "composure"),
		).toBe(-60_000);
	});

	it("changes nothing, byte for byte, in game 1 of a regular series", () => {
		expect(events(setupOf(tuned({ composure: 30 }, forgeMid), {}))).toBe(
			events(setupOf(tuned({ composure: 60 }, forgeMid), {})),
		);
	});

	it("changes the game when it is decisive, and the mid lane in playoffs", () => {
		expect(
			events(setupOf(tuned({ composure: 30 }, forgeMid), decisive)),
		).not.toBe(events(setupOf(tuned({ composure: 60 }, forgeMid), decisive)));
		const playoffs = { stage: "playoffs" } as const;
		expect(
			contestOf(stateOf(tuned({ composure: 30 }, forgeMid), playoffs), "mid")
				.blue,
		).toBeLessThan(
			contestOf(stateOf(tuned({ composure: 60 }, forgeMid), playoffs), "mid")
				.blue,
		);
	});
});

describe("P2 · experience per player", () => {
	const final = { stage: "final" } as const;

	it("a rookie loses more of his own lane in a final", () => {
		const rookie = stateOf(tuned({ experience: 20 }, forgeMid), final);
		const veteran = stateOf(tuned({ experience: 100 }, forgeMid), final);
		expect(points(contestOf(rookie, "mid"), "experience")).toBe(-32_000);
		expect(points(contestOf(veteran, "mid"), "experience")).toBe(0);
		expect(contestOf(rookie, "top").blue).toBe(contestOf(veteran, "top").blue);
	});

	it("veterans with 100 add nothing at any stage", () => {
		for (const stage of ["playoffs", "final", "international"] as const) {
			const state = stateOf(calm, { stage });
			for (const name of NAMES) {
				expect(points(contestOf(state, name), "experience")).toBe(0);
			}
		}
	});

	it("does nothing in the regular stage, decisive or not", () => {
		const rookie = stateOf(tuned({ experience: 0 }, forgeMid), decisive);
		const veteran = stateOf(tuned({ experience: 100 }, forgeMid), decisive);
		expect(contestOf(rookie, "mid").blue).toBe(contestOf(veteran, "mid").blue);
	});
});

describe("P3 · resilience per player", () => {
	const slump = { game: 3, results: ["loss", "loss"] } as const;
	const won = { game: 3, results: ["loss", "win"] } as const;

	it("after two losses, the mid's resilience weighs in his lane and not in the top's", () => {
		const fragile = stateOf(tuned({ resilience: 0 }, forgeMid), slump, won);
		const tough = stateOf(tuned({ resilience: 100 }, forgeMid), slump, won);
		expect(points(contestOf(fragile, "mid"), "resilience")).toBe(-30_000);
		expect(points(contestOf(tough, "mid"), "resilience")).toBe(0);
		expect(contestOf(fragile, "top").blue).toBe(contestOf(tough, "top").blue);
	});

	it("is its own cause, apart from the confidence of the team that won", () => {
		const state = stateOf(tuned({ resilience: 40 }, forge), slump, won);
		for (const name of NAMES) {
			const result = contestOf(state, name);
			expect(points(result, "resilience")).toBe(-18_000);
			// The winner's confidence is the team's: the same in every contest.
			expect(points(result, "momentum")).toBe(-8000);
		}
	});
});

describe("P4 · focus per player", () => {
	const at = (game: number, focus: number) =>
		contestOf(stateOf(tuned({ focus }, forgeMid), { game }), "mid");

	it("counts from game 4 on, in the player's own lane", () => {
		expect(at(4, 20).blue).toBeLessThan(at(4, 80).blue);
		expect(at(5, 20).blue).toBeLessThan(at(5, 80).blue);
		expect(points(at(4, 20), "focus")).toBe(-60_000);
	});

	it("does nothing in game 3", () => {
		expect(at(3, 20).blue).toBe(at(3, 80).blue);
	});
});

describe("P5 · equivalence with the team average", () => {
	// Forge plays a game 5 of a final after two losses; shoal adds nothing.
	const forgeSide = {
		game: 5,
		decisive: true,
		stage: "final",
		results: ["win", "win", "loss", "loss"],
	} as const;
	const shoalSide = {
		...forgeSide,
		results: ["loss", "loss", "win", "win"],
	} as const;

	it("five equal values give the old team causes in every contest", () => {
		for (const value of [0, 50, 100]) {
			const state = stateOf(
				tuned(
					{
						composure: value,
						experience: value,
						resilience: value,
						focus: value,
					},
					forge,
				),
				forgeSide,
				shoalSide,
			);
			for (const name of NAMES) {
				const result = contestOf(state, name);
				const message = `${name} with ${value}`;
				expect(points(result, "composure"), message).toBe((value - 50) * 6000);
				expect(points(result, "focus"), message).toBe((value - 50) * 2000);
				expect(points(result, "experience"), message).toBe((value - 100) * 400);
				expect(points(result, "resilience"), message).toBe((value - 100) * 300);
			}
		}
	});
});

describe("P6 · monotonicity with mental values (D5)", () => {
	const KEYS = ["composure", "experience", "resilience", "focus"] as const;
	const base = lazy(() => ({ ...createMatch(matchSetup()), minute: MINUTE }));
	const mind = (values: readonly number[]): MentalEdge => ({
		general: { total: 0, causes: [] },
		byContest: {},
		variance: Object.fromEntries(ROLES.map((role) => [role, 10_000])) as Record<
			Role,
			number
		>,
		players: {
			terms: [
				{ key: "composure", share: 6000, centre: 50 },
				{ key: "experience", share: 400, centre: 100 },
				{ key: "resilience", share: 300, centre: 100 },
				{ key: "focus", share: 2000, centre: 50 },
			],
			values: Object.fromEntries(
				ROLES.map((role, r) => [
					role,
					Object.fromEntries(
						KEYS.map((key, k) => [key, values[r * KEYS.length + k] ?? 0]),
					),
				]),
			) as NonNullable<MentalEdge["players"]>["values"],
		},
	});
	const withMinds = (
		state: MatchState,
		blue: MentalEdge,
		red: MentalEdge,
	): MatchState => ({
		...state,
		context: {
			...state.context,
			blue: { ...state.context.blue, mental: blue },
			red: { ...state.context.red, mental: red },
		},
	});
	const values = fc.array(fc.constantFrom(0, 1, 49, 50, 99, 100), {
		minLength: 20,
		maxLength: 20,
	});
	const roles = fc.subarray([...ROLES]);
	const name = fc.constantFrom(...NAMES);

	it("one more player up never lowers his side's chance, whatever his mental", () => {
		fc.assert(
			fc.property(
				values,
				values,
				roles,
				roles,
				fc.constantFrom(...ROLES),
				name,
				fc.boolean(),
				// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
				(blueValues, redValues, downBlue, downRed, extra, contest, forBlue) => {
					const minds = withMinds(base(), mind(blueValues), mind(redValues));
					const state = without(
						without(minds, "blue", downBlue),
						"red",
						downRed,
					);
					const side = forBlue ? "blue" : "red";
					const down = side === "blue" ? downBlue : downRed;
					const back = without(
						minds,
						side,
						down.filter((r) => r !== extra),
					);
					const returned = without(
						back,
						side === "blue" ? "red" : "blue",
						side === "blue" ? downRed : downBlue,
					);
					const before = contestOf(state, contest).blue;
					const after = contestOf(returned, contest).blue;
					if (forBlue) expect(after).toBeGreaterThanOrEqual(before);
					else expect(after).toBeLessThanOrEqual(before);
				},
			),
			{ numRuns: 300 },
		);
	});

	it("inverting the sides inverts the chance", () => {
		const twins = lazy(
			(): MatchState => ({
				...base(),
				red: { ...base().blue },
				context: {
					...base().context,
					red: base().context.blue,
					// The same composition on both sides is worth nothing (#351).
					composition: mirrored(),
				},
			}),
		);
		fc.assert(
			fc.property(values, roles, name, (mental, down, contest) => {
				const state = withMinds(twins(), mind(mental), mind(mental));
				const blue = contestOf(without(state, "blue", down), contest).blue;
				const red = contestOf(without(state, "red", down), contest).blue;
				expect(blue + red).toBe(10_000);
			}),
			{ numRuns: 200 },
		);
	});
});

describe("P8 · shotcalling stays the team's", () => {
	it("the leader calls the fight even while he is down", () => {
		// Forge's leader is its mid; shoal's calls at 50, so it adds nothing.
		const callers = tuned(
			{ shotcalling: 50 },
			(p) => p.id === "shoal-jungle",
			tuned({ shotcalling: 90 }, forgeMid),
		);
		const state = stateOf(callers, {});
		const up = points(contestOf(state, "fight"), "shotcalling");
		expect(up).toBeGreaterThan(0);
		const down = without(state, "blue", ["mid"]);
		expect(points(contestOf(down, "fight"), "shotcalling")).toBe(up);
	});
});

describe("P9 · who struggled, in the event", () => {
	const final = { decisive: true, stage: "final" } as const;

	it("lists the living player whose own mental takes more than the threshold, by side", () => {
		const state = stateOf(tuned({ composure: 45 }, forgeMid), decisive);
		expect(contestOf(state, "mid").struggled).toEqual({
			blue: [{ role: "mid", cause: "composure" }],
			red: [],
		});
		// In a fight he weighs a fifth: (40 − 50) × 60 % × 2,000 is under the threshold.
		expect(contestOf(state, "fight").struggled).toBeUndefined();
	});

	it("has no field when nobody is under the threshold", () => {
		const state = stateOf(calm, final);
		for (const name of NAMES) {
			expect(contestOf(state, name)).not.toHaveProperty("struggled");
		}
	});

	it("does not list a player exactly at the threshold", () => {
		// Focus (0 − 50) × 20 % with the mid's 2,000 of a fight is exactly 20,000.
		const state = stateOf(tuned({ focus: 0 }, forgeMid), { game: 4 });
		expect(contestOf(state, "fight").struggled).toBeUndefined();
		expect(contestOf(state, "mid").struggled?.blue).toEqual([
			{ role: "mid", cause: "focus" },
		]);
	});

	it("gives a player with two causes only the one that takes the most", () => {
		const composure = stateOf(
			tuned({ composure: 30, experience: 0 }, forgeMid),
			final,
		);
		expect(contestOf(composure, "mid").struggled?.blue).toEqual([
			{ role: "mid", cause: "composure" },
		]);
		const experience = stateOf(
			tuned({ composure: 48, experience: 0 }, forgeMid),
			final,
		);
		expect(contestOf(experience, "mid").struggled?.blue).toEqual([
			{ role: "mid", cause: "experience" },
		]);
	});

	it("never lists a player who is down", () => {
		const state = stateOf(
			tuned({ composure: 0 }, (p) => p.id === "shoal-jungle"),
			decisive,
		);
		expect(contestOf(state, "jungle").struggled).toEqual({
			blue: [],
			red: [{ role: "jungle", cause: "composure" }],
		});
		expect(
			contestOf(without(state, "red", ["jungle"]), "jungle"),
		).not.toHaveProperty("struggled");
	});

	it("reaches the events of a game, for living players only", () => {
		const { events: played } = playMatch(
			setupOf(tuned({ composure: 0 }, forgeMid), decisive),
			MATCH_CONTESTS,
		);
		const listed = played.filter((e) => e.struggled);
		expect(listed.length).toBeGreaterThan(0);
		expect(
			listed.some((e) =>
				e.struggled?.blue.some(
					(s) => s.role === "mid" && s.cause === "composure",
				),
			),
		).toBe(true);
		for (const event of listed) {
			for (const side of ["blue", "red"] as const) {
				for (const { role } of event.struggled?.[side] ?? []) {
					expect(event.down?.[side] ?? []).not.toContain(role);
				}
			}
		}
	});
});
