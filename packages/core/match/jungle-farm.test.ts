import { type MatchEvent, ROLES } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { creepScore } from "./creep-score";
import { farmed } from "./economy";
import { earlyMarks } from "./ended-marks";
import { matchSetup } from "./fixtures/setup";
import { epicCs, jungleFarm, walkLoss } from "./jungle-farm";
import { MATCH_CONTESTS, playEvents } from "./loop";
import { createMatch, type MatchState } from "./state";
import { trackPlayerStats } from "./stats";

// J1–J5 of plan 42 §10 (#2247): why a jungler farms more than his rival.

const JUNGLE = ROLES.indexOf("jungle");
const PASSIVE = 1520;
const attribute = fc.integer({ min: 0, max: 100 });
const sum = (gold: readonly number[]) => gold.reduce((a, b) => a + b, 0);

/** The setup of the tests with `blue` and `red` farming in the jungle. */
const farming = (blue: number, red: number) => {
	const setup = matchSetup({ seed: 7 });
	const rosters = createMatch(setup).context;
	const junglers = new Map([
		[rosters.blue.players.jungle, blue],
		[rosters.red.players.jungle, red],
	]);
	return {
		...setup,
		match: {
			...setup.match,
			players: setup.match.players.map((player) => ({
				...player,
				attributes: {
					...player.attributes,
					farming: junglers.get(player.id) ?? player.attributes.farming,
				},
			})),
		},
	};
};

const event = (change: Partial<MatchEvent>): MatchEvent => ({
	game: 1,
	minute: 8,
	second: 10,
	kind: "gank",
	side: "blue",
	zone: "lane-mid",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
	...change,
});

describe("J1 · the jungler with more Farming farms more, his rival less", () => {
	it("equal junglers farm what their role does", () => {
		const farm = jungleFarm(PASSIVE, { blue: 70, red: 70 });
		expect(farm.gold).toEqual({ blue: farmed(PASSIVE), red: farmed(PASSIVE) });
		expect(farm.pace).toEqual({ blue: 10_000, red: 10_000 });
	});

	it("20 points more are 5 % of the camps between the two, and their gold", () => {
		const farm = jungleFarm(PASSIVE, { blue: 80, red: 60 });
		expect(farm.pace).toEqual({ blue: 10_250, red: 9750 });
		// 327 a minute less the 122 everybody is paid: 205 of camps, 2.5 % is 5.
		const role = farmed(PASSIVE)[JUNGLE] as number;
		expect(farm.gold.blue[JUNGLE]).toBe(role + 5);
		expect(farm.gold.red[JUNGLE]).toBe(role - 5);
	});

	it("never changes what both farm together, nor another role", async () => {
		await fc.assert(
			fc.property(attribute, attribute, (blue, red) => {
				const { gold, pace } = jungleFarm(PASSIVE, { blue, red });
				expect(pace.blue + pace.red).toBe(20_000);
				expect(sum(gold.blue) + sum(gold.red)).toBe(2 * PASSIVE);
				for (const [i, own] of farmed(PASSIVE).entries())
					if (i !== JUNGLE) {
						expect(gold.blue[i]).toBe(own);
						expect(gold.red[i]).toBe(own);
					}
				expect(pace.blue > pace.red).toBe(blue > red);
				expect(pace.blue < pace.red).toBe(blue < red);
			}),
		);
	});

	it("in a game, more CS and more gold at 15:00 with the same plays", () => {
		const { events, marked } = playEvents(farming(70, 70), MATCH_CONTESTS);
		const marks = (blue: number, red: number) => {
			const { context } = createMatch(farming(blue, red));
			const states = marked.map((state) => ({ ...state, context }));
			return earlyMarks(events, states, context.rules);
		};
		const [even, better] = [marks(70, 70), marks(90, 50)];
		const red = JUNGLE + ROLES.length;
		for (const key of ["cs15", "gold15"]) {
			const gained = (i: number) =>
				(better[i]?.[key] ?? 0) - (even[i]?.[key] ?? 0);
			expect(gained(JUNGLE), key).toBeGreaterThan(0);
			// Each one's CS is rounded.
			expect([-1, 0, 1], key).toContain(gained(JUNGLE) + gained(red));
			expect(gained(ROLES.indexOf("mid")), key).toBe(0);
		}
	});
});

describe("J2 · the state and the facts pay the same", () => {
	it.each([
		[90, 40, 3],
		[40, 90, 11],
		[63, 66, 42],
	])("with junglers of %i and %i, seed %i", (blue, red, seed) => {
		const { state, events } = playEvents(
			{ ...farming(blue, red), seed },
			MATCH_CONTESTS,
		);
		const stats = trackPlayerStats(state.context, state.context.rules);
		for (const played of events) stats.record(played);
		const gold = stats.at(state.minute, (_slot, _line, paid) => paid);
		expect(gold).toEqual([...state.blue.paid, ...state.red.paid]);
	});
});

describe("J3 · an epic monster counts for who finishes it", () => {
	const finishers = { blue: { role: "jungle", gold: 100 } } as const;
	it.each(["dragon", "herald", "baron", "elder"] as const)(
		"3 CS for a %s",
		(kind) => {
			expect(epicCs(event({ kind, finishers }))).toEqual([
				{ side: "blue", role: "jungle", cs: 3 },
			]);
		},
	);

	it("1 for each grub, on both sides if they split them", () => {
		expect(
			epicCs(
				event({
					kind: "grub",
					grubs: { blue: 2, red: 1 },
					finishers: { ...finishers, red: { role: "top", gold: 20 } },
				}),
			),
		).toEqual([
			{ side: "blue", role: "jungle", cs: 2 },
			{ side: "red", role: "top", cs: 1 },
		]);
	});

	it("none without a finisher, nor for a tower", () => {
		expect(epicCs(event({ kind: "dragon" }))).toEqual([]);
		expect(epicCs(event({ kind: "tower" }))).toEqual([]);
	});

	it("adds the CS and no gold", () => {
		const { context } = createMatch(matchSetup());
		const at = (played: MatchEvent) => {
			const stats = trackPlayerStats(context, context.rules);
			stats.record(played);
			return stats.at(10, ({ role, side }, _line, gold, _damage, cs) =>
				role === "jungle" && side === "blue" ? { gold, cs } : null,
			)[JUNGLE];
		};
		const dragon = event({ kind: "dragon", gold: { blue: 100, red: 0 } });
		const alone = at({ ...dragon, finishers });
		const nobody = at({ ...dragon, gold: { blue: 0, red: 0 } });
		expect(alone?.cs).toBe((nobody?.cs ?? 0) + 3);
		expect(alone?.gold).toBe((nobody?.gold ?? 0) + 100);
	});
});

describe("J4 · a game of an older simulation keeps its CS", () => {
	it("counts its camps as before, with no epics nor walks", () => {
		expect(creepScore("jungle", 30_000, 300, { sim: 89 })).toBe(746);
		expect(creepScore("jungle", 30_000, 300)).toBe(716);
		const { context } = createMatch(farming(90, 50));
		const stats = trackPlayerStats(context, context.rules, 89);
		stats.record(
			event({
				kind: "dragon",
				finishers: { blue: { role: "jungle", gold: 100 } },
				kills: [
					{
						killer: context.blue.players.mid,
						victim: context.red.players.jungle,
						assists: [],
						respawnAt: 430,
					},
				],
			}),
		);
		const cs = stats.at(10, (_slot, _line, _gold, _damage, own) => own);
		expect(cs[JUNGLE]).toBe(75);
		// Back at once, so he misses nothing but the walk he did not make.
		expect(cs[JUNGLE + ROLES.length]).toBe(75);
	});
});

describe("J5 · a dead jungler walks back to his camps", () => {
	const { context }: MatchState = createMatch(matchSetup());
	const death = (role: "jungle" | "mid", respawnAt?: number) =>
		event({
			kills: [
				{
					killer: context.red.players.mid,
					victim: context.blue.players[role],
					assists: [],
					...(respawnAt !== undefined && { respawnAt }),
				},
			],
		});
	const perMinute = { blue: 205, red: 199 };

	it("7 seconds of camps for each death", () => {
		expect(walkLoss(death("jungle", 450), context.slots, perMinute)).toEqual({
			blue: 23,
			red: 0,
		});
	});

	it("nothing for another role, nor for a death without its timer", () => {
		const none = { blue: 0, red: 0 };
		expect(walkLoss(death("mid", 450), context.slots, perMinute)).toEqual(none);
		expect(walkLoss(death("jungle"), context.slots, perMinute)).toEqual(none);
	});
});
