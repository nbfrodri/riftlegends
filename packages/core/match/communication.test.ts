import {
	type MatchContent,
	type PlayerAttribute,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Fixed, SCALE } from "../math";
import { lazy } from "../test/lazy";
import { type Edge, edge } from "./contests/edge";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { mentalEdge, type SeriesContext } from "./mental";
import type { PlayerFactors } from "./profile/factors";
import { createMatch, type MatchState } from "./state";

// Communication per participant of plan 08 (#762, #768): P7, P6 and P9.

type Player = MatchContent["players"][number];
type Values = Partial<Record<PlayerAttribute, number>>;

/** Minute 20 is the mid game: no phase weighs communication, only the contest. */
const MINUTE = 20;
const AT = (MINUTE - 1) * 60;

const tuned = (
	values: Values,
	pick: (p: Player) => boolean,
	base: MatchContent = fictionalMatchContent,
): MatchContent => ({
	...base,
	players: base.players.map((p) =>
		pick(p) ? { ...p, attributes: { ...p.attributes, ...values } } : p,
	),
});
const forgeSupport = (p: Player) => p.id === "forge-support";
const forgeMid = (p: Player) => p.id === "forge-mid";
const forge = (p: Player) => p.id.startsWith("forge-");
const shoal = (p: Player) => p.id.startsWith("shoal-");
/** The support of forge (blue) with `communication`, against the content as it is. */
const support = (communication: number) =>
	tuned({ communication }, forgeSupport);

const opening: SeriesContext = {
	game: 1,
	decisive: false,
	stage: "regular",
	results: [],
};

function setupOf(match: MatchContent, context: Partial<SeriesContext> = {}) {
	const setup = matchSetup({ match });
	const series = { ...opening, ...context };
	return {
		...setup,
		mental: {
			blue: mentalEdge(setup.draft, match, setup.blue, "blue", series),
			red: mentalEdge(setup.draft, match, setup.red, "red", series),
		},
	};
}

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
/** How much more communication blue gets in `name` with `low` than with `high`. */
const gap = (low: MatchState, high: MatchState, name: Name) =>
	points(contestOf(low, name), "communication") -
	points(contestOf(high, name), "communication");

describe("P7 · communication per participant", () => {
	const poor = lazy(() => stateOf(support(30)));
	const good = lazy(() => stateOf(support(60)));

	it("a support with poor communication worsens the fights, objectives and ganks he is up for", () => {
		for (const name of ["fight", "objective", "jungle"] as const) {
			expect(contestOf(poor(), name).blue, name).toBeLessThan(
				contestOf(good(), name).blue,
			);
		}
		// 30 counts as 10: (10 − 60) × his weight × the contest's share.
		expect(gap(poor(), good(), "fight")).toBe(-50 * 1800 * 0.5);
		expect(gap(poor(), good(), "objective")).toBe(-50 * 1500 * 0.3);
		expect(gap(poor(), good(), "jungle")).toBe(-50 * 2000 * 0.2);
	});

	it("does not change the other lanes nor a siege of the mid game", () => {
		for (const name of ["top", "mid", "siege"] as const) {
			expect(contestOf(poor(), name), name).toEqual(contestOf(good(), name));
		}
	});

	it("does not change the plays he is down for", () => {
		for (const name of ["fight", "objective", "jungle"] as const) {
			expect(
				contestOf(without(poor(), "blue", ["support"]), name).blue,
				name,
			).toBe(contestOf(without(good(), "blue", ["support"]), name).blue);
		}
	});

	it("is linear from 50 on, as before", () => {
		const fair = stateOf(support(50));
		const great = stateOf(support(80));
		expect(gap(fair, great, "fight")).toBe(-30 * 1800 * 0.5);
		expect(gap(fair, great, "objective")).toBe(-30 * 1500 * 0.3);
		expect(gap(good(), fair, "fight")).toBe(10 * 1800 * 0.5);
	});

	it("counts twice what it lacks below 50, and never below 0", () => {
		const fair = stateOf(support(50));
		expect(gap(poor(), fair, "fight")).toBe(-40 * 1800 * 0.5);
		// 20 and 0 both count as 0.
		expect(contestOf(stateOf(support(20)), "fight")).toEqual(
			contestOf(stateOf(support(0)), "fight"),
		);
	});

	it("five equal values give the team cause of each contest", () => {
		for (const [value, counted] of [
			[100, 100],
			[50, 50],
			[30, 10],
			[0, 0],
		] as const) {
			const state = stateOf(
				tuned(
					{ communication: 50 },
					shoal,
					tuned({ communication: value }, forge),
				),
			);
			const message = `communication ${value}`;
			const share = (name: Name, percent: number) =>
				expect(points(contestOf(state, name), "communication"), message).toBe(
					(counted - 50) * percent * 100,
				);
			share("fight", 50);
			share("objective", 30);
			share("jungle", 20);
			expect(points(contestOf(state, "siege"), "communication")).toBe(0);
		}
	});
});

describe("P6 · monotonicity with communication values (D5)", () => {
	const base = lazy(() => ({ ...createMatch(matchSetup()), minute: MINUTE }));
	/** `state` with each side's communication, as `playerFactors` leaves it (never negative). */
	const talking = (
		state: MatchState,
		blue: readonly number[],
		red: readonly number[],
	): MatchState => {
		const side = (s: Side, values: readonly number[]) => {
			const { profile } = state.context[s];
			return {
				...state.context[s],
				profile: {
					...profile,
					players: Object.fromEntries(
						ROLES.map((role, i): [Role, PlayerFactors] => [
							role,
							{
								...profile.players[role],
								communication: ((values[i] ?? 0) * SCALE) as Fixed,
							},
						]),
					) as Record<Role, PlayerFactors>,
				},
			};
		};
		return {
			...state,
			context: {
				...state.context,
				blue: side("blue", blue),
				red: side("red", red),
			},
		};
	};
	const values = fc.array(fc.constantFrom(0, 1, 10, 49, 50, 100), {
		minLength: 5,
		maxLength: 5,
	});
	const roles = fc.subarray([...ROLES]);
	const name = fc.constantFrom(...NAMES);

	it("one more player up never lowers his side's chance, whatever his communication", async () => {
		await fc.assert(
			fc.property(
				values,
				values,
				roles,
				fc.constantFrom(...ROLES),
				name,
				fc.boolean(),
				(blueValues, redValues, down, extra, contest, forBlue) => {
					const state = talking(base(), blueValues, redValues);
					const side = forBlue ? "blue" : "red";
					const before = contestOf(without(state, side, down), contest).blue;
					const after = contestOf(
						without(
							state,
							side,
							down.filter((r) => r !== extra),
						),
						contest,
					).blue;
					if (forBlue) expect(after).toBeGreaterThanOrEqual(before);
					else expect(after).toBeLessThanOrEqual(before);
				},
			),
			{ numRuns: 300 },
		);
	});
});

describe("P9 · who coordinated the play poorly, in the event", () => {
	it("lists a living player whose own communication takes more than the threshold", () => {
		const state = stateOf(support(30));
		// (10 − 50) × 1,800 × 50 % is 36,000 in a fight; × 1,500 × 30 % is 18,000 in an objective.
		expect(contestOf(state, "fight").struggled).toEqual({
			blue: [{ role: "support", cause: "communication" }],
			red: [],
		});
		expect(contestOf(state, "objective").struggled).toBeUndefined();
		const jungler = stateOf(
			tuned({ communication: 30 }, (p) => p.id === "shoal-jungle"),
		);
		expect(contestOf(jungler, "objective").struggled).toEqual({
			blue: [],
			red: [{ role: "jungle", cause: "communication" }],
		});
	});

	it("has no field with communication 45 nor for a player who is down", () => {
		expect(contestOf(stateOf(support(45)), "fight")).not.toHaveProperty(
			"struggled",
		);
		expect(
			contestOf(without(stateOf(support(30)), "blue", ["support"]), "fight"),
		).not.toHaveProperty("struggled");
	});

	it("gives a player with poor mental and communication only the cause that takes the most", () => {
		const decisive = { decisive: true } as const;
		// Composure 40 counts as 30: (30 − 50) × 2,000 × 60 % is 24,000; communication 40,000.
		const talks = stateOf(
			tuned({ composure: 40, communication: 30 }, forgeMid),
			decisive,
		);
		expect(contestOf(talks, "fight").struggled?.blue).toEqual([
			{ role: "mid", cause: "communication" },
		]);
		// Composure 0: (0 − 50) × 2,000 × 60 % is 60,000.
		const nerves = stateOf(
			tuned({ composure: 0, communication: 30 }, forgeMid),
			decisive,
		);
		expect(contestOf(nerves, "fight").struggled?.blue).toEqual([
			{ role: "mid", cause: "composure" },
		]);
	});

	it("reaches the events of a game, for living players only", () => {
		const { events } = playMatch(setupOf(support(0)), MATCH_CONTESTS);
		const listed = events.filter((e) =>
			e.struggled?.blue.some(
				(s) => s.role === "support" && s.cause === "communication",
			),
		);
		expect(listed.length).toBeGreaterThan(0);
		for (const event of listed) {
			expect(event.down?.blue ?? []).not.toContain("support");
		}
	});
});
