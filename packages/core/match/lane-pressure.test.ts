import {
	type MatchContent,
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { min } from "../math";
import { createRng } from "../rng/streams";
import { paid } from "./contests/contest";
import { edge } from "./contests/edge";
import { LANE_CONTESTS } from "./contests/lane";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { playGame } from "./play";
import { gameSecond } from "./player-state";
import { applyEvents, createMatch, type MatchState } from "./state";

// Lane pressure of plan 34 (#907): N8, N9, N15 and N16. Forge plays blue and
// shoal red on the fictional content.

type Lane = "top" | "mid" | "bot";
type Contest = "lane" | "jungle" | "fight" | "objective" | "siege";

/** Minute 6 has a lane contest in every lane. */
const MINUTE = 6;
const LANES = ["top", "mid", "bot"] as const;
const LANE_INDEX: Record<Lane, number> = { top: 0, mid: 1, bot: 2 };

/** The content with each listed player's lane pressure. */
const pressing = (
	values: Readonly<Record<string, number>>,
	base: MatchContent = fictionalMatchContent,
): MatchContent => ({
	...base,
	players: base.players.map((p) =>
		p.id in values
			? {
					...p,
					attributes: { ...p.attributes, lanePressure: values[p.id] ?? 0 },
				}
			: p,
	),
});
/** Every player of both teams with the same pressure. */
const everyone = (value: number) =>
	Object.fromEntries(
		["forge", "shoal"].flatMap((team) =>
			ROLES.map((role) => [`${team}-${role}`, value]),
		),
	);

const stateOf = (match: MatchContent, minute = MINUTE): MatchState => ({
	...createMatch(matchSetup({ match })),
	minute,
});

/** `state` after `side` won a contest of `lane` without a kill. */
const won = (state: MatchState, side: Side, lane: Lane): MatchState =>
	applyEvents(state, [
		{
			game: 1,
			minute: state.minute,
			kind: "lane",
			side,
			zone: `lane-${lane}`,
			second: 0,
			kills: [],
			gold: paid(side, 0),
			chance: 5000,
			causes: [],
		} satisfies MatchEvent,
	]);

/** `state` with `roles` of `side` down for the whole minute. */
const without = (
	state: MatchState,
	side: Side,
	roles: readonly Role[],
): MatchState => {
	const at = gameSecond(state.minute, 0);
	return {
		...state,
		[side]: {
			...state[side],
			players: {
				...state[side].players,
				...Object.fromEntries(
					roles.map((role) => [
						role,
						{ respawnAt: at + 1000, diedAt: at - 5, busyUntil: at - 5 },
					]),
				),
			},
		},
	};
};

const at = (state: MatchState) => gameSecond(state.minute, 10);
const chanceIn = (state: MatchState, contest: Contest, lane?: Lane) =>
	edge(state, contest, {}, lane, at(state)).blue;
const pointsIn = (state: MatchState, contest: Contest, lane?: Lane) =>
	edge(state, contest, {}, lane, at(state)).causes.find(
		(c) => c.key === "lanePressure",
	)?.points ?? 0;

/** The event of a lane contest over `state`, with the same draws each time. */
const contestOf = (state: MatchState, lane: Lane, seed = 7) => {
	const contest = LANE_CONTESTS[LANE_INDEX[lane]];
	if (!contest) throw new Error(`No contest for ${lane}`);
	const [event] = contest.resolve(state, createRng(seed), 20);
	if (!event) throw new Error(`No ${lane} event`);
	return event;
};
/** Gold of a lane contest's winner that no kill paid. */
const laneGold = (state: MatchState, lane: Lane, seed = 7) => {
	const event = contestOf(state, lane, seed);
	const { economy } = state.context.rules;
	const kills =
		event.kills.length * (economy.kill + (lane === "bot" ? economy.assist : 0));
	return event.gold[event.side] - kills;
};

describe("N8 · a won lane pays gold by the winner's pressure", () => {
	const mid = (value: number, seed = 7) =>
		laneGold(stateOf(pressing(everyone(value))), "mid", seed);

	it("pays more the more pressure the winner has, a fixed amount per point", () => {
		for (const seed of [1, 7, 42]) {
			expect(mid(80, seed)).toBeGreaterThan(mid(50, seed));
			expect(mid(50, seed)).toBeGreaterThan(mid(20, seed));
			expect(mid(80, seed) - mid(50, seed)).toBe(
				3 * (mid(60, seed) - mid(50, seed)),
			);
		}
	});

	it("never pays less than nothing", () => {
		expect(mid(0)).toBeGreaterThanOrEqual(0);
		expect(mid(0)).toBeLessThanOrEqual(mid(10));
	});

	it("reads the winner's laner, not the loser's", () => {
		const state = (forge: number, shoal: number) =>
			stateOf(pressing({ "forge-mid": forge, "shoal-mid": shoal }));
		const { side } = contestOf(state(60, 60), "mid");
		const winner = side === "blue" ? "forge" : "shoal";
		const loser = side === "blue" ? "shoal" : "forge";
		const gold = (values: Record<string, number>) =>
			laneGold(stateOf(pressing(values)), "mid");
		expect(gold({ [`${winner}-mid`]: 60, [`${loser}-mid`]: 0 })).toBe(
			gold({ [`${winner}-mid`]: 60, [`${loser}-mid`]: 100 }),
		);
		expect(
			gold({ [`${winner}-mid`]: 90, [`${loser}-mid`]: 60 }),
		).toBeGreaterThan(gold({ [`${winner}-mid`]: 30, [`${loser}-mid`]: 60 }));
	});

	it("weighs bot and support in the bot lane by their weights (6,000 and 4,000)", () => {
		const bot = (values: Record<string, number>) =>
			laneGold(stateOf(pressing(values)), "bot");
		const all = (bot: number, support: number) => ({
			"forge-bot": bot,
			"shoal-bot": bot,
			"forge-support": support,
			"shoal-support": support,
		});
		const even = bot(all(50, 50));
		const byBot = bot(all(100, 50)) - even;
		const bySupport = bot(all(50, 100)) - even;
		expect(byBot).toBeGreaterThan(0);
		expect(byBot * 2).toBe(bySupport * 3);
	});

	it("does not change who wins the lane", () => {
		for (const lane of LANES) {
			const low = stateOf(pressing(everyone(0)));
			const high = stateOf(pressing({ ...everyone(100), "shoal-mid": 0 }));
			expect(chanceIn(high, "lane", lane)).toBe(chanceIn(low, "lane", lane));
			expect(contestOf(high, lane).side).toBe(contestOf(low, lane).side);
			expect(contestOf(high, lane).chance).toBe(contestOf(low, lane).chance);
		}
	});
});

describe("N9 · the winner of a lane's last contest has its priority", () => {
	const base = (values: Record<string, number> = everyone(70), minute = 8) =>
		stateOf(pressing(values), minute);

	it("nobody has it before the lane is contested", () => {
		for (const contest of ["jungle", "objective"] as const) {
			expect(pointsIn(base(), contest)).toBe(0);
		}
	});

	it("counts the pressure of the laner who has it in ganks and objectives before minute 14", () => {
		for (const contest of ["jungle", "objective"] as const) {
			const mid = won(base(), "blue", "mid");
			expect(pointsIn(mid, contest)).toBeGreaterThan(0);
			expect(chanceIn(mid, contest)).toBeGreaterThan(chanceIn(base(), contest));
			expect(pointsIn(won(base(), "red", "mid"), contest)).toBeLessThan(0);
		}
	});

	it("goes to the winner of the next contest", () => {
		const taken = won(won(base(), "blue", "mid"), "red", "mid");
		expect(pointsIn(taken, "jungle")).toBe(
			pointsIn(won(base(), "red", "mid"), "jungle"),
		);
	});

	it("grows with the pressure of who has it and nobody else's", () => {
		const blue = (values: Record<string, number>) =>
			won(base({ ...everyone(60), ...values }), "blue", "mid");
		expect(chanceIn(blue({ "forge-mid": 90 }), "jungle")).toBeGreaterThan(
			chanceIn(blue({ "forge-mid": 30 }), "jungle"),
		);
		// Top was never contested: its pressure counts for nobody.
		expect(chanceIn(blue({ "forge-top": 90 }), "jungle")).toBe(
			chanceIn(blue({ "forge-top": 30 }), "jungle"),
		);
	});

	it("a laner who is down gives none", () => {
		const mid = won(base(), "blue", "mid");
		expect(pointsIn(without(mid, "blue", ["mid"]), "jungle")).toBe(0);
		expect(pointsIn(without(mid, "blue", ["top"]), "jungle")).toBe(
			pointsIn(mid, "jungle"),
		);
	});

	it("gives nothing from 14:00 on", () => {
		const at = (minute: number) =>
			won(base(everyone(70), minute), "blue", "mid");
		// Minute 14 is played from 13:00 to 14:00 (#1905).
		expect(pointsIn(at(14), "jungle")).toBeGreaterThan(0);
		for (const minute of [15, 16, 20]) {
			for (const contest of ["jungle", "objective"] as const) {
				expect(pointsIn(at(minute), contest)).toBe(0);
			}
		}
	});

	it("does not count in lanes, fights or sieges", () => {
		const all = LANES.reduce<MatchState>(
			(state, lane) => won(state, "blue", lane),
			base(),
		);
		expect(pointsIn(all, "fight")).toBe(0);
		expect(pointsIn(all, "siege")).toBe(0);
		for (const lane of LANES) expect(pointsIn(all, "lane", lane)).toBe(0);
	});

	it("weighs each laner by his weight in the contest", () => {
		// Ganks weigh the ADC 1,000 and the support 2,000; objectives, 2,000
		// and 1,500.
		const bot = (values: Record<string, number>) =>
			won(base({ ...everyone(0), ...values }), "blue", "bot");
		const adc = bot({ "forge-bot": 100 });
		const support = bot({ "forge-support": 100 });
		expect(pointsIn(adc, "jungle") * 2).toBe(pointsIn(support, "jungle"));
		expect(pointsIn(adc, "objective") * 3).toBe(
			pointsIn(support, "objective") * 4,
		);
	});

	it("counts no pressure of 0", () => {
		const mid = won(base(everyone(0)), "blue", "mid");
		expect(pointsIn(mid, "jungle")).toBe(0);
	});
});

describe("N15 · monotonicity and symmetry (D5)", () => {
	const value = fc.integer({ min: 0, max: 100 });
	const holder = fc.constantFrom<Side | null>("blue", "red", null);
	const contest = fc.constantFrom<Contest>(
		"lane",
		"jungle",
		"fight",
		"objective",
		"siege",
	);

	it("more pressure for a living player never lowers his side's chance", async () => {
		await fc.assert(
			fc.property(
				fc.array(value, { minLength: 5, maxLength: 5 }),
				fc.constantFrom(...ROLES),
				fc.integer({ min: 1, max: 100 }),
				fc.subarray([...ROLES]),
				fc.tuple(holder, holder, holder),
				fc.integer({ min: 1, max: 20 }),
				contest,
				fc.constantFrom(...LANES),
				fc.boolean(),
				(values, role, more, down, holders, minute, name, lane, forBlue) => {
					const team = forBlue ? "forge" : "shoal";
					const side = forBlue ? "blue" : "red";
					const pressure = (extra: number) =>
						Object.fromEntries(
							ROLES.map((r, i) => [
								`${team}-${r}`,
								min(100, (values[i] ?? 0) + (r === role ? extra : 0)),
							]),
						);
					const living = down.filter((r) => r !== role);
					const chance = (extra: number) => {
						let state = stateOf(pressing(pressure(extra)), minute);
						LANES.forEach((l, i) => {
							const who = holders[i];
							if (who) state = won(state, who, l);
						});
						return chanceIn(without(state, side, living), name, lane);
					};
					if (forBlue) expect(chance(more)).toBeGreaterThanOrEqual(chance(0));
					else expect(chance(more)).toBeLessThanOrEqual(chance(0));
				},
			),
			{ numRuns: 120 },
		);
	});

	it("the same priority on the other side turns the cause around", async () => {
		await fc.assert(
			fc.property(
				value,
				fc.constantFrom(...LANES),
				fc.constantFrom<Contest>("jungle", "objective"),
				(pressure, lane, name) => {
					const values = { ...everyone(pressure) };
					const blue = won(stateOf(pressing(values), 8), "blue", lane);
					const red = won(stateOf(pressing(values), 8), "red", lane);
					expect(pointsIn(blue, name) + pointsIn(red, name)).toBe(0);
				},
			),
			{ numRuns: 60 },
		);
	});
});

describe("N16 · the breakdown names it", () => {
	it("gives ganks and objectives before minute 14 the cause lanePressure", () => {
		const { events } = playGame(matchSetup({ match: pressing(everyone(90)) }));
		const early = events.filter(
			(e) =>
				(e.kind === "gank" || e.kind === "dragon" || e.kind === "grub") &&
				e.minute < 14,
		);
		expect(
			early.some((e) => e.causes.some((c) => c.key === "lanePressure")),
		).toBe(true);
		// From 14:00 only a siege and the pit next to its lane count it (plan
		// 45, E3).
		const sieges = new Set(["siege", "dragon", "elder", "herald", "baron"]);
		for (const event of events.filter(
			(e) => e.kind === "lane" || (e.minute >= 14 && !sieges.has(e.kind)),
		)) {
			expect(event.causes.map((c) => c.key)).not.toContain("lanePressure");
		}
	});
});
