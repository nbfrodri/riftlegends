import { describe, expect, it } from "vitest";
import siege from "../content/real/pro-base.json";
import leads from "../content/real/pro-leads.json";
import { createRng } from "../rng/streams";
import { lazy } from "../test/lazy";
import { stepWindow } from "./contests/conversion";
import { reach } from "./contests/reach";
import { STRUCTURE_CONTESTS, takeChance } from "./contests/structures";
import { withBaron } from "./fixtures/baron";
import { defended } from "./fixtures/defended";
import { matchSetup } from "./fixtures/setup";
import { gameSecond } from "./player-state";
import { createMatch, type MatchState } from "./state";

// #1951: the pros go back to their base after the baron and siege with its
// buff later, at a pace that depends on the lanes they have open. The
// simulation took the baron as a won fight: 54 % of the next structures fell
// within 30 s of it, against 15 %.

const MINUTE = 30;
/** Blue's buff started at the start of minute 28: three minutes from then. */
const EXPIRES = 31;
const LANES_OPEN = [
	{ top: 2, mid: 1, bot: 1 },
	{ top: 2, mid: 2, bot: 1 },
	{ top: 2, mid: 2, bot: 2 },
] as const;
const RUNS = 3000;
const [push] = STRUCTURE_CONTESTS as [(typeof STRUCTURE_CONTESTS)[number]];

const base = lazy(() => createMatch(matchSetup()));

/** Red with `open` lanes open and `alive` players up against blue's five, in the match of `seed`. */
const sieged = (seed: number, open: number, alive = 5): MatchState => {
	const state = base();
	return defended(
		{
			...state,
			context: { ...state.context, seed },
			minute: MINUTE,
			red: { ...state.red, towers: LANES_OPEN[open - 1] as never },
		},
		alive,
		gameSecond(MINUTE + 1, 0),
	);
};

const AT = gameSecond(MINUTE, 20);
/** The share of the matches in which blue presses at `AT` for its first inhibitor. */
const presses = (of: (seed: number) => MatchState) =>
	Array.from({ length: RUNS }, (_, seed) =>
		reach(of(seed + 1), "blue", AT),
	).filter(({ pressing }) => pressing).length / RUNS;

describe("#1951 · the siege with the baron's buff", () => {
	it("starts 30 s after the baron: until then the team is back at its base", () => {
		const taken = gameSecond(EXPIRES - 3, 0);
		const buffed = (at: number) => {
			const state = withBaron({ ...sieged(1, 3), minute: 28 }, EXPIRES);
			return Array.from({ length: 40 }, (_, seed) =>
				reach(
					{ ...state, context: { ...state.context, seed } },
					"blue",
					taken + at,
				),
			).some(({ pressing }) => pressing);
		};
		expect(buffed(0)).toBe(false);
		expect(buffed(29)).toBe(false);
		expect(buffed(30)).toBe(true);
		// Neither do its pushes take more until then.
		const state = withBaron({ ...sieged(1, 3), minute: 28 }, EXPIRES);
		const plain = { ...sieged(1, 3), minute: 28 };
		expect(takeChance(state, "blue", taken + 29)).toBe(
			takeChance(plain, "blue", taken + 29),
		);
		expect(takeChance(state, "blue", taken + 30)).toBeGreaterThan(
			takeChance(plain, "blue", taken + 30),
		);
	});

	it("helps the pushes to the end of the buff, to the second it was taken (#2073)", () => {
		// Taken at 25:45: it ends at 28:45, in minute 29.
		const taken = gameSecond(26, 45);
		const state = withBaron({ ...sieged(1, 3), minute: 29 }, 29);
		const { respawn } = state.context.rules.objectives.baron;
		const late = {
			...state,
			objectives: { ...state.objectives, baron: taken + respawn },
		};
		const plain = { ...sieged(1, 3), minute: 29 };
		const helps = (at: number) =>
			takeChance(late, "blue", at) - takeChance(plain, "blue", at);
		expect(helps(taken + 145)).toBeGreaterThan(0);
		expect(helps(taken + 179)).toBe(helps(taken + 60));
		expect(helps(taken + 180)).toBe(0);
	});

	it("against defenders who are up, goes for the first inhibitor more often with more lanes open, as the pros", () => {
		const shares = [1, 2, 3].map((open) =>
			presses((seed) => withBaron(sieged(seed, open), EXPIRES)),
		);
		const [one = 0, two = 0, three = 0] = shares;
		// The pros': 0.07, 0.23 and 0.50 a minute.
		const pro = siege.baronSieges.even.map(
			([taken = 0, seconds = 1]) => (taken * 60) / seconds,
		);
		expect(one).toBeLessThan(two);
		expect(two).toBeLessThan(three);
		expect(three).toBeLessThan(1);
		// A try is not a take: each needs its push to be won.
		shares.forEach((share, i) => {
			expect(share).toBeGreaterThan(pro[i] as number);
		});
		// The buff alone gives less than the numbers without it.
		const alone = leads.firstInhibitors.map(
			([taken = 0, seconds = 1]) => (taken * 60) / seconds,
		);
		expect(pro[0]).toBeLessThan(alone[0] as number);
	});

	it("with the numbers, goes for it more often than without the buff, and always with two lanes open", () => {
		const with3 = (open: number, buff: boolean) =>
			presses((seed) => {
				const state = sieged(seed, open, 3);
				return buff ? withBaron(state, EXPIRES) : state;
			});
		expect(with3(1, false)).toBeLessThan(with3(1, true));
		expect(with3(1, true)).toBeLessThan(1);
		expect(with3(2, true)).toBe(1);
		expect(with3(3, true)).toBe(1);
	});

	it("a push that takes something of the base with it says so, and only against defenders who are up", () => {
		const taken = (of: (seed: number) => MatchState) =>
			Array.from({ length: 400 }, (_, seed) =>
				push.resolve(of(seed + 1), createRng(seed), 20),
			)
				.flat()
				.filter(
					(e) =>
						e.side === "blue" &&
						(e.kind === "inhibitor" || (e.kind === "tower" && e.tier === 3)),
				);
		const marked = (e: { causes: readonly { key: string }[] }) =>
			e.causes.some(({ key }) => key === "baronSiege");
		const even = taken((seed) => withBaron(sieged(seed, 3), EXPIRES));
		expect(even.length).toBeGreaterThan(50);
		expect(even.every(marked)).toBe(true);
		const ahead = taken((seed) => withBaron(sieged(seed, 3, 1), EXPIRES));
		expect(ahead.length).toBeGreaterThan(50);
		expect(ahead.some(marked)).toBe(false);
	});

	it("taking a baron ends the window of the fight: the team goes back to its base", () => {
		const windows = Array.from({ length: 300 }, (_, seed) => {
			const state = sieged(seed, 1, 1);
			const now = gameSecond(MINUTE, 5);
			const up = {
				...state,
				objectives: { ...state.objectives, baron: 0 },
			};
			const window = {
				side: "blue",
				at: now,
				until: now + 200,
				lead: 4,
				started: true,
			} as const;
			// It goes for the baron, which falls at the end of its time (#2005).
			const going = stepWindow({ ...up, window }, createRng(seed)).window;
			return stepWindow({ ...up, window: going }, createRng(seed));
		}).filter(({ events }) => events[0]?.kind === "baron");
		expect(windows.length).toBeGreaterThan(5);
		for (const { window } of windows) expect(window).toBeNull();
	});
});
