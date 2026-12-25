import { ROLES } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { rules as content } from "../content/data";
import towers from "../content/real/pro-towers.json";
import { int } from "../rng/helpers";
import { createRng } from "../rng/streams";
import { lazy } from "../test/lazy";
import { firstInhibitorChance } from "./contests/siege-chances";
import {
	pushChance,
	STRUCTURE_CONTESTS,
	takeChance,
} from "./contests/structures";
import { withBaron } from "./fixtures/baron";
import { defended, outnumbered } from "./fixtures/defended";
import { matchSetup } from "./fixtures/setup";
import { playMinute } from "./loop";
import { fellNexusTower } from "./map-state";
import { createMatch, type MatchState } from "./state";

// Plan 38, E4, E5 and C2 (#1115): the pushes of the minute start when the
// outer towers lose their plating, go for what is weakest and still close
// the game only through the old valve.

const base = lazy(() => createMatch(matchSetup()));
const matches = new Map<number, MatchState>();
/** The match of `seed` before it starts, created once for the whole file: it takes longer than the minute most tests play from it (#1950). */
const matchOf = (seed: number) => {
	const match = matches.get(seed) ?? createMatch(matchSetup({ seed }));
	matches.set(seed, match);
	return match;
};
const [push] = STRUCTURE_CONTESTS;
if (!push) throw new Error("The structure contests have no push");

/** Seconds of the game at `minute`:`second` on the clock. */
const at = (minute: number, second = 0) => minute * 60 + second;

describe("E4 · pushes start at 15:00", () => {
	it("is due from the 16th minute of the game, not before", () => {
		expect(push.due({ ...base(), minute: 15 })).toBe(false);
		expect(push.due({ ...base(), minute: 16 })).toBe(true);
	});

	it("takes no structure before then, whatever the seed (property)", async () => {
		await fc.assert(
			fc.property(fc.integer({ min: 1, max: 5000 }), (seed) => {
				const state = matchOf(seed);
				const { events } = playMinute(
					{ ...state, minute: 14 },
					STRUCTURE_CONTESTS,
				);
				expect(events).toEqual([]);
			}),
			{ numRuns: 60 },
		);
	});

	it("takes structures from the minute 16", () => {
		let taken = 0;
		for (let seed = 1; seed <= 80; seed++) {
			const state = matchOf(seed);
			const { events } = playMinute(
				{ ...state, minute: 15 },
				STRUCTURE_CONTESTS,
			);
			taken += events.length;
		}
		expect(taken).toBeGreaterThan(0);
	});
});

/** Red's base open, with its nexus towers back or down as `nexusTowers` says. */
const withBase = (nexusTowers: readonly [number, number]): MatchState => ({
	...base(),
	minute: 30,
	red: {
		...base().red,
		towers: { top: 3, mid: 3, bot: 3 },
		inhibitors: { top: at(40, 0), mid: 0, bot: 0 },
		nexusTowers,
	},
});

describe("E5 · the chance of a push goes down with the health of the tower", () => {
	const chance = (state: MatchState, tier: 1 | 2 | 3 | 4, second = at(20, 0)) =>
		pushChance(state, "blue", { kind: "tower", tier }, second);

	it("the inner tower falls as the outer one did before its own pace (#1478), and the inhibitor tower more", () => {
		const state = { ...base(), minute: 20 };
		// With the baron's buff the outer one has no pace of its own (#2005).
		const pushing = withBaron({ ...base(), minute: 26 }, 29);
		expect(chance(pushing, 2, at(26, 30))).toBe(chance(pushing, 1, at(26, 30)));
		expect(chance(state, 3)).toBeGreaterThan(chance(state, 2));
		expect(chance(state, 4)).toBeGreaterThan(chance(state, 3));
	});

	it("an inner tower's health is the reference: the inhibitor tower falls above the take chance of the side, the inner one below", () => {
		const state = { ...base(), minute: 20 };
		const take = takeChance(state, "blue", at(20, 0));
		expect(chance(state, 2)).toBeLessThan(take);
		expect(chance(state, 3)).toBeGreaterThan(take);
	});

	it("an outer tower falls more to a side without the numbers or the baron's buff, each time more, from 15:00, 20:00 and 25:00 (#2005)", () => {
		const state = { ...base(), minute: 16 };
		const share = (minute: number, second = 0) =>
			chance(state, 1, at(minute, second)) /
			chance(state, 2, at(minute, second));
		const spans = [16, 21, 26].map((minute) => share(minute));
		expect(spans[0]).toBeGreaterThan(1.1);
		expect(spans).toEqual([...spans].sort((a, b) => a - b));
		expect(new Set(spans).size).toBe(3);
		// Each one to its last second, and the last to the end.
		expect(share(19, 59)).toBeCloseTo(spans[0] as number, 2);
		expect(share(24, 59)).toBeCloseTo(spans[1] as number, 2);
		expect(share(40)).toBeCloseTo(spans[2] as number, 2);
	});

	it("with the rival nearly beaten in numbers, an outer tower falls as an inner one (#2005)", () => {
		const state = { ...base(), minute: 21 };
		const away = { diedAt: at(21, 0), respawnAt: at(22, 0), busyUntil: 0 };
		const { players } = state.red;
		const down = Object.fromEntries(
			ROLES.map((role) => [role, { ...players[role], ...away }]),
		) as typeof players;
		const beaten = { ...state, red: { ...state.red, players: down } };
		const now = at(21, 30);
		expect(chance(beaten, 1, now)).toBe(chance(beaten, 2, now));
		expect(chance(state, 1, now)).toBeGreaterThan(chance(state, 2, now));
	});

	it("with the baron's buff, a push won takes the structure ahead of it nearly always (#1254)", () => {
		const state = { ...base(), minute: 26 };
		// Back at its base for 30 s after it (#1951).
		const now = at(26, 30);
		const pushing = withBaron(state, 29);
		expect(takeChance(pushing, "blue", now)).toBeGreaterThan(9500);
		expect(takeChance(pushing, "red", now)).toBe(takeChance(state, "red", now));
	});

	it("the outer tower is easier to take as its plating decays, until 15:00", () => {
		const state = { ...base(), minute: 16 };
		expect(chance(state, 1, at(12, 0))).toBeLessThan(
			chance(state, 1, at(14, 0)),
		);
		// The plates are gone from 15:00: its pace is one for minutes.
		expect(chance(state, 1, at(16, 0))).toBe(chance(state, 1, at(19, 0)));
	});

	it("a rebuilt nexus tower falls more than a whole one", () => {
		const whole = chance(withBase([0, 0]), 4, at(30, 0));
		const rebuilt = chance(withBase([at(25, 0), 0]), 4, at(30, 0));
		expect(rebuilt).toBeGreaterThan(whole);
	});

	it("the second nexus tower of a push reads its own history, not the first's (#1597)", () => {
		const state = withBase([at(25, 0), 0]);
		// The push took the rebuilt first tower at 30:10; the whole one is next.
		const loser = fellNexusTower(state.red, at(30, 10), at(31, 0));
		expect(
			pushChance(state, "blue", { kind: "tower", tier: 4 }, at(30, 20), loser),
		).toBe(chance(withBase([0, 0]), 4, at(30, 20)));
	});

	it("says why it took an outer tower without the numbers: the push keeps its causes (#2005)", () => {
		const state = { ...base(), minute: 21 };
		const outers = Array.from({ length: 200 }, (_, seed) =>
			playMinute(
				{ ...state, context: { ...state.context, seed } },
				STRUCTURE_CONTESTS,
			),
		)
			.flatMap(({ events }) => events)
			.filter((e) => e.kind === "tower" && e.tier === 1);
		expect(outers.length).toBeGreaterThan(20);
		for (const { causes } of outers) expect(causes).not.toEqual([]);
	});

	it("never goes over 10,000, however many buffs the side has (property)", async () => {
		await fc.assert(
			fc.property(
				fc.constantFrom(1, 2, 3, 4) as fc.Arbitrary<1 | 2 | 3 | 4>,
				fc.integer({ min: at(16), max: at(60) }),
				(tier, second) => {
					const buffed: MatchState = {
						...withBase([at(25, 0), at(25, 0)]),
						blue: {
							...base().blue,
							grubs: 3,
							buffs: { herald: 99, baron: 99, elder: 99 },
						},
					};
					const value = pushChance(
						buffed,
						"blue",
						{ kind: "tower", tier },
						second,
					);
					expect(value).toBeLessThanOrEqual(10_000);
					expect(value).toBeGreaterThan(0);
				},
			),
		);
		const buffed: MatchState = {
			...withBase([at(25, 0), at(25, 0)]),
			blue: { ...base().blue, buffs: { herald: 99, baron: 99, elder: 99 } },
		};
		expect(
			pushChance(buffed, "blue", { kind: "tower", tier: 4 }, at(30, 0)),
		).toBe(10_000);
	});
});

describe("C2 · a push takes the nexus only through the valve", () => {
	const chance = (minute: number) =>
		pushChance(
			{ ...withBase([0, 0]), minute },
			"blue",
			{ kind: "nexus" },
			at(minute, 0),
		);

	it("is a small share of the take chance at minute 30 and grows after it", () => {
		const state = { ...withBase([0, 0]), minute: 30 };
		expect(chance(30)).toBe(takeChance(state, "blue", at(30, 0)) / 50);
		expect(chance(31)).toBeGreaterThan(chance(30));
		// The ramp is the same every minute.
		expect(chance(32) - chance(31)).toBe(chance(31) - chance(30));
	});
});

describe("E8 · a push takes the first inhibitor only when it nearly closes (#1115, #1133)", () => {
	const { closeWithUp, nexusFrom } = content.conversion;
	/** Red's three towers are down in every lane and its inhibitors stand. */
	const open = (
		seed: number,
		alive: number,
		minute: number,
		blueDown = 0,
	): MatchState => {
		const state = matchOf(seed);
		const sieged = defended(
			{
				...state,
				minute,
				red: {
					...state.red,
					towers: { top: 3, mid: 3, bot: 3 },
					inhibitors: { top: 0, mid: 0, bot: 0 },
				},
			},
			alive,
			at(minute + 1, 0),
		);
		return outnumbered(sieged, blueDown, at(minute + 1, 0));
	};
	/** Inhibitors blue takes from red in the push of the minute after `minute`, over many seeds. */
	const inhibitors = (alive: number, minute = 30, blueDown = 0) => {
		let taken = 0;
		for (let seed = 1; seed <= 150; seed++) {
			const { events } = playMinute(
				open(seed, alive, minute, blueDown),
				STRUCTURE_CONTESTS,
			);
			taken += events.filter(
				(e) => e.kind === "inhibitor" && e.side === "blue",
			).length;
		}
		return taken;
	};

	it("takes it against as many defenders as it closes with", () => {
		expect(inhibitors(closeWithUp)).toBeGreaterThan(0);
		expect(inhibitors(closeWithUp, 30, 1)).toBeGreaterThan(0);
	});

	it("takes it against one more only with a lead of two players: five against three", () => {
		expect(inhibitors(closeWithUp + 1)).toBeGreaterThan(0);
		expect(inhibitors(closeWithUp + 1, 30, 1)).toBe(0);
	});

	it("leaves it against two more", () => {
		expect(inhibitors(closeWithUp + 2)).toBe(0);
	});

	/** Inhibitors blue takes from red in the push of minute 31 with red's `fell` inhibitor of top down since `fell`. */
	const after = (alive: number, fell: number) => {
		const perSeed: number[] = [];
		for (let seed = 1; seed <= 150; seed++) {
			const state = open(seed, alive, 30);
			const { events } = playMinute(
				{
					...state,
					red: {
						...state.red,
						inhibitors: { ...state.red.inhibitors, top: fell + 300 },
						inhibitorFalls: {
							...state.red.inhibitorFalls,
							top: { second: fell, before: 0 },
						},
					},
				},
				STRUCTURE_CONTESTS,
			);
			perSeed.push(
				events.filter((e) => e.kind === "inhibitor" && e.side === "blue")
					.length,
			);
		}
		return perSeed;
	};
	const sum = (values: readonly number[]) =>
		values.reduce((all, n) => all + n, 0);

	it("takes the next one against any number of defenders once one is down", () => {
		expect(sum(after(ROLES.length, at(28, 0)))).toBeGreaterThan(0);
	});

	/** Blue's structures from red in the push of the minute after `minute`, with red's inner towers down. */
	const fromInner = (alive: number, minute: number) =>
		Array.from({ length: 150 }, (_, i) => {
			const state = open(i + 1, alive, minute);
			return playMinute(
				{
					...state,
					red: { ...state.red, towers: { top: 2, mid: 2, bot: 2 } },
				},
				STRUCTURE_CONTESTS,
			).events.filter((e) => e.side === "blue");
		});

	// #1474: the pros take a base turret on the way to its inhibitor (96 %
	// fall in the same push); the sim took them alone, early and often.
	it("takes a base turret only when it presses: none before the nexus can fall (#1474)", () => {
		const taken = fromInner(0, nexusFrom - 2)
			.flat()
			.filter((e) => e.kind === "tower" && e.tier === 3);
		expect(taken).toEqual([]);
		const later = fromInner(0, 30)
			.flat()
			.filter((e) => e.kind === "tower" && e.tier === 3);
		expect(later.length).toBeGreaterThan(0);
	});

	it("a push that takes a base turret goes on to its inhibitor in the same push (#1474)", () => {
		const pushes = fromInner(0, 30);
		const goesOn = pushes.filter((events) =>
			events.some(
				(e, i) =>
					e.kind === "tower" &&
					e.tier === 3 &&
					events[i + 1]?.kind === "inhibitor" &&
					events[i + 1]?.zone === e.zone &&
					events[i + 1]?.second === e.second,
			),
		);
		expect(goesOn.length).toBeGreaterThan(0);
	});

	// #1848: with no fight won in the 60 s before, the pros follow 59 % of
	// their base turrets with an inhibitor of their own within 15 s, of any
	// lane (the timelines give inhibitors no lane). The sim went on in every
	// push that could, and then drew the inhibitor's own chance on top.
	it.each([
		["with the baron's buff", 33],
		["without buffs", 0],
	])(
		"goes on from a base turret to its inhibitor as often as the pros follow one without a won fight, %s (#1848)",
		(_, until) => {
			let turrets = 0;
			let goesOn = 0;
			for (let seed = 1; seed <= 600; seed++) {
				const state = open(seed, 0, 30);
				const { events } = playMinute(
					withBaron(
						{
							...state,
							red: { ...state.red, towers: { top: 2, mid: 2, bot: 2 } },
						},
						until,
					),
					STRUCTURE_CONTESTS,
				);
				events.forEach((e, i) => {
					if (e.side !== "blue" || e.kind !== "tower" || e.tier !== 3) return;
					turrets++;
					const next = events[i + 1];
					if (next?.kind === "inhibitor" && next.zone === e.zone) goesOn++;
				});
			}
			const [followed, all] = towers.baseTurretChain.alone as [number, number];
			const pro = followed / all;
			expect(turrets).toBeGreaterThan(200);
			expect(
				(goesOn / turrets - pro) ** 2,
				`${goesOn / turrets} against ${pro}`,
			).toBeLessThanOrEqual((16 * pro * (1 - pro)) / turrets);
		},
	);

	// #1682: the inhibitor a push goes on to falls at its base turret's second
	// and is no push of its own: the next lane that takes a structure keeps
	// the next second of the minute, not one more or the 59 of no second left.
	it("a base turret and its inhibitor leave the next lane its own second (#1682)", () => {
		const first = 10;
		let chainedThenTaken = 0;
		for (let seed = 1; seed <= 150; seed++) {
			const state = open(seed, 0, 30);
			const pushed: MatchState = {
				...withBaron(state, 33),
				minute: 31,
				// Top reaches its base turret; mid and bot have their outer towers.
				red: { ...state.red, towers: { top: 2, mid: 0, bot: 0 } },
			};
			// The push draws the seconds of its other lanes first.
			const draws = createRng(seed);
			const seconds = [first, int(draws, first, 59), int(draws, first, 59)];
			seconds.sort((a, b) => a - b);
			const events = push.resolve(pushed, createRng(seed), first);
			// One group per lane that took a structure, in the order they fell.
			const lanes = [...new Set(events.map((e) => `${e.side}-${e.zone}`))];
			lanes.forEach((lane, k) => {
				for (const e of events.filter((e) => `${e.side}-${e.zone}` === lane))
					expect(e.second).toBe(seconds[k]);
			});
			if (
				lanes.length > 1 &&
				events.filter((e) => `${e.side}-${e.zone}` === lanes[0]).length > 1
			)
				chainedThenTaken++;
		}
		expect(chainedThenTaken).toBeGreaterThan(0);
	});

	it("presses one inhibitor a minute: never two in one push, and none after one fell earlier in the minute (#1474)", () => {
		// Nobody defends and blue has the baron's buff: every won push takes.
		const fresh = Array.from({ length: 150 }, (_, i) => {
			const state = open(i + 1, 0, 30);
			const { events } = playMinute(withBaron(state, 33), STRUCTURE_CONTESTS);
			return events.filter((e) => e.kind === "inhibitor" && e.side === "blue")
				.length;
		});
		expect(sum(fresh)).toBeGreaterThan(0);
		expect(fresh.filter((n) => n > 1)).toEqual([]);
		expect(sum(after(closeWithUp, at(30, 0)))).toBe(0);
	});

	it("with the baron's buff, takes it against any number of defenders: the pros take a third of their first inhibitors with the buff five against five (K19)", () => {
		let taken = 0;
		for (let seed = 1; seed <= 150; seed++) {
			const state = open(seed, ROLES.length, 30);
			const { events } = playMinute(withBaron(state, 33), STRUCTURE_CONTESTS);
			taken += events.filter(
				(e) => e.kind === "inhibitor" && e.side === "blue",
			).length;
		}
		expect(taken).toBeGreaterThan(0);
		expect(inhibitors(ROLES.length)).toBe(0);
	});

	// #1848: the pros go into the base after a big fight as often as they
	// have opened lanes; the minute no longer holds a side back.
	it("goes for a first inhibitor as often as the pros after a big fight with as many lanes open: never with none, always with three (#1848)", () => {
		const chances = [0, 1, 2, 3].map(firstInhibitorChance);
		const { fights, inhibitors } = towers.bigFights;
		const converts = (open: number) =>
			(inhibitors[open - 1] as number) / (fights[open - 1] as number);
		expect(chances[0]).toBe(0);
		expect(chances[3]).toBe(10_000);
		for (const open of [1, 2])
			expect((chances[open] as number) / 10_000).toBeCloseTo(
				converts(open) / converts(3),
				3,
			);
		expect(chances[1]).toBeLessThan(chances[2] as number);
	});

	it("takes none before the nexus can fall", () => {
		expect(inhibitors(0, nexusFrom - 2)).toBe(0);
		expect(inhibitors(0, nexusFrom - 1)).toBeGreaterThan(0);
	});
});

// Plan 38, E9 (#1133): an inhibitor down puts super minions at the walls of the
// base: the nexus towers and the nexus are open to a push with the numbers.
describe("E9 · super minions open the base to a push with an inhibitor down (#1133)", () => {
	const { closeWithUp } = content.conversion;
	const fell = at(60, 0);
	/** Red with all its towers down, its nexus towers standing and `down` inhibitors down. */
	const sieged = (
		seed: number,
		down: number,
		minute: number,
		alive: number = ROLES.length,
	): MatchState => {
		const state = matchOf(seed);
		return defended(
			{
				...state,
				minute,
				red: {
					...state.red,
					towers: { top: 3, mid: 3, bot: 3 },
					inhibitors: {
						top: down > 0 ? fell : 0,
						mid: down > 1 ? fell : 0,
						bot: down > 2 ? fell : 0,
					},
					nexusTowers: [0, 0],
				},
			},
			alive,
			at(minute + 1, 0),
		);
	};
	/** Nexus towers and nexus blue takes from red in the push of `minute`, over many seeds. */
	const baseTakes = (
		down: number,
		minute = 40,
		alive: number = ROLES.length,
	) => {
		let taken = 0;
		for (let seed = 1; seed <= 200; seed++) {
			const { events } = playMinute(
				sieged(seed, down, minute, alive),
				STRUCTURE_CONTESTS,
			);
			taken += events.filter(
				(e) =>
					e.side === "blue" &&
					(e.kind === "nexus" || (e.kind === "tower" && e.tier === 4)),
			).length;
		}
		return taken;
	};

	it("takes nexus towers and the nexus from a rival nearly beaten with one or more inhibitors down", () => {
		for (const down of [1, 2, 3])
			expect(baseTakes(down, 40, closeWithUp)).toBeGreaterThan(0);
	});

	it("does not with the defenders up: that takes a siege of the nexus (#1951)", () => {
		for (const down of [1, 2, 3]) expect(baseTakes(down)).toBe(0);
	});

	it("does not with the inhibitors up: five defenders hold the base", () => {
		expect(baseTakes(0)).toBe(0);
	});

	it("not before the nexus can fall", () => {
		const { nexusFrom } = content.conversion;
		expect(baseTakes(1, nexusFrom - 2, closeWithUp)).toBe(0);
		expect(baseTakes(1, nexusFrom - 1, closeWithUp)).toBeGreaterThan(0);
	});
});
