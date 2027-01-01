import { type MatchEvent, ROLES } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { idiv } from "../math/int";
import { creepScore } from "./creep-score";
import { AMBIENT_GOLD, activeFarm, deadThrough } from "./dead-passive";
import { earnPassive, farmed } from "./economy";
import { earlyMarks } from "./ended-marks";
import { matchSetup } from "./fixtures/setup";
import { epicCs, jungleFarm } from "./jungle-farm";
import { MATCH_CONTESTS, matchDuration, playEvents } from "./loop";
import { playGameFacts } from "./play";
import { applyEvents, createMatch, type MatchSetup, minuteOf } from "./state";
import { trackPlayerStats } from "./stats";

// FJ1–FJ5 of plan 42 §10 (#2247): why a jungler farms more than his rival.

const JUNGLE = ROLES.indexOf("jungle");
const MID = ROLES.indexOf("mid");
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

describe("FJ1 · the jungler with more Farming farms more, his rival less", () => {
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
		for (const key of ["cs15", "gold15"]) {
			const gained = (i: number) =>
				(better[i]?.[key] ?? 0) - (even[i]?.[key] ?? 0);
			expect(gained(JUNGLE), key).toBeGreaterThan(0);
			expect(gained(JUNGLE + ROLES.length), key).toBeLessThan(0);
			expect(gained(ROLES.indexOf("mid")), key).toBe(0);
		}
	});
});

describe("FJ6 · the facts say why a jungler farms faster", () => {
	it("keeps the Farming of both and what it is worth to the pace", () => {
		const [started] = playGameFacts(farming(80, 60)).facts;
		expect(started).toMatchObject({
			type: "match.started",
			jungle: { farming: { blue: 80, red: 60 }, edge: 250 },
		});
	});
});

describe("FJ2 · the state and the facts pay the same", () => {
	/** The gold of the ten players by the state and by the facts, as the game ends. */
	const goldOf = (setup: MatchSetup) => {
		const { state, events } = playEvents(setup, MATCH_CONTESTS);
		const stats = trackPlayerStats(state.context, state.context.rules);
		for (const played of events) stats.record(played);
		const seconds = matchDuration(events.at(-1));
		return {
			seconds,
			state: [...state.blue.paid, ...state.red.paid],
			facts: stats.at(minuteOf(seconds), (_slot, _line, paid) => paid, seconds),
		};
	};

	it.each([
		[90, 40, 3],
		[40, 90, 11],
		[63, 66, 42],
	])("with junglers of %i and %i, seed %i", (blue, red, seed) => {
		const gold = goldOf({ ...farming(blue, red), seed });
		expect(gold.facts).toEqual(gold.state);
	});

	it("when the nexus falls as a minute begins, which pays nobody", () => {
		const gold = goldOf({ ...matchSetup({ seed: 7 }), seed: 95 });
		expect(gold.seconds % 60).toBe(0);
		expect(gold.facts).toEqual(gold.state);
	});
});

describe("FJ3 · an epic monster counts for who finishes it", () => {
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

describe("FJ4 · a game of an older simulation keeps its CS", () => {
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

describe("FJ5 · a dead jungler walks back to his camps", () => {
	const falls = (
		role: "jungle" | "mid",
		second: number,
		respawnAt: number | undefined,
		{ minute = 8, fightSecond = 0 } = {},
	) => {
		const { context } = createMatch(matchSetup());
		return event({
			minute,
			second,
			kills: [
				{
					killer: context.red.players.mid,
					victim: context.blue.players[role],
					assists: [],
					...(fightSecond > 0 && { fightSecond }),
					...(respawnAt !== undefined && { respawnAt }),
				},
			],
		});
	};
	/** What the blue jungler and mid miss of `minutes`, by the state and by the facts. */
	const missed = (deaths: readonly MatchEvent[], minutes = 10) => {
		let state = createMatch(matchSetup());
		const { farm, slots, rules } = state.context;
		const stats = trackPlayerStats(state.context, rules);
		for (let minute = 1; minute <= minutes; minute++) {
			state = { ...state, blue: earnPassive(state, "blue", minute) };
			const now = deaths.filter((death) => death.minute === minute);
			state = applyEvents(state, now);
			for (const death of now) stats.record(death);
			const facts = stats
				.at(minute, (_slot, _line, gold) => gold)
				.slice(0, ROLES.length);
			expect(state.blue.paid).toEqual(facts);
		}
		expect(state.blue.paid).toEqual(
			farm.blue.map(
				(gold, i) =>
					gold * minutes -
					(deadThrough(deaths, slots, activeFarm(farm), minutes).blue[
						i
					] as number),
			),
		);
		const own = farm.blue[JUNGLE] as number;
		return {
			// The ambient gold he keeps (#2186).
			perMinute: own - AMBIENT_GOLD,
			jungle: own * minutes - (state.blue.paid[JUNGLE] as number),
			mid:
				(farm.blue[MID] as number) * minutes - (state.blue.paid[MID] as number),
		};
	};

	it("7 seconds more than he is down, in the minutes they fall in", () => {
		// Down from 7:10 to 7:30, and back at his camps at 7:37.
		const { jungle, perMinute } = missed([falls("jungle", 10, 450)]);
		expect(jungle).toBe(idiv(perMinute * 27, 60));
		// Down to 7:58: five of the seven are of the next minute.
		const late = missed([falls("jungle", 38, 478)]);
		expect(late.jungle).toBe(
			idiv(perMinute * 22, 60) + idiv(perMinute * 5, 60),
		);
	});

	it("nothing for another role, nor for a death without its timer", () => {
		const { mid, jungle } = missed([falls("mid", 10, 450)]);
		const setup = createMatch(matchSetup()).context.farm.blue;
		expect(mid).toBe(idiv(((setup[MID] as number) - AMBIENT_GOLD) * 20, 60));
		expect(jungle).toBe(0);
		expect(missed([falls("jungle", 10, undefined)]).jungle).toBe(0);
	});

	it("a death on his way back does not count the same seconds twice", () => {
		// Up at 7:30, down again at 7:33 until 7:50.
		const { jungle, perMinute } = missed([
			falls("jungle", 10, 450),
			falls("jungle", 33, 470),
		]);
		expect(jungle).toBe(idiv(perMinute * 47, 60));
		// Up at 7:55, down again at 8:01: he farms nothing in between.
		const across = missed([
			falls("jungle", 30, 475),
			falls("jungle", 1, 500, { minute: 9 }),
		]);
		expect(across.jungle).toBe(
			idiv(perMinute * 30, 60) + idiv(perMinute * 27, 60),
		);
	});

	it("the end of his walk still counts if he dies again in a fight that goes past it", () => {
		// At his camps at 8:02, and down again at 8:06 in a fight of 7:56.
		const { jungle, perMinute } = missed([
			falls("jungle", 30, 475),
			falls("jungle", 56, 520, { fightSecond: 10 }),
		]);
		expect(jungle).toBe(
			idiv(perMinute * 30, 60) +
				idiv(perMinute * 2, 60) +
				idiv(perMinute * 41, 60),
		);
	});

	it("never takes more than he farms, whenever he dies", async () => {
		await fc.assert(
			fc.property(
				fc.array(
					fc.record({
						gap: fc.integer({ min: 0, max: 40 }),
						fightSecond: fc.integer({ min: 0, max: 25 }),
						down: fc.integer({ min: 10, max: 75 }),
					}),
					{ maxLength: 8 },
				),
				(lives) => {
					let at = 60;
					const deaths = lives.map(({ gap, fightSecond, down }) => {
						const start = at + gap;
						at = start + fightSecond + down;
						return falls("jungle", start % 60, at, {
							minute: idiv(start, 60) + 1,
							fightSecond,
						});
					});
					const { jungle, perMinute } = missed(deaths, 20);
					expect(jungle).toBeGreaterThanOrEqual(0);
					expect(jungle).toBeLessThanOrEqual(perMinute * 20);
				},
			),
		);
	});
});
