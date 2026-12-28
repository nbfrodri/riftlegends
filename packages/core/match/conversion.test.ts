import {
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { rules as content } from "../content/data";
import { createRng } from "../rng/streams";
import { stepWindow } from "./contests/conversion";
import { NEXUS_LINE } from "./contests/reach";
import { STRUCTURE_CONTESTS } from "./contests/structures";
import type { ConversionWindow } from "./conversion-window";

const { cost: COST } = content.conversion;

import plays from "../content/real/pro-plays.json";
import towers from "../content/real/pro-towers.json";
import { lazy } from "../test/lazy";
import { conversionDelay } from "./conversion-delay";
import { respawnTime } from "./death-timer";
import { fictionalMatchContent } from "./fixtures/content";
import { proLevel } from "./fixtures/pro-level";
import { matchSetup } from "./fixtures/setup";
import { type Contest, MATCH_CONTESTS, playMinute } from "./loop";
import { fellInhibitor } from "./map-state";
import { gameSecond, startPlayers } from "./player-state";
import { applyEvents, createMatch, type MatchState, other } from "./state";
import { effectiveHealth, siegeSeconds, structureSeconds } from "./turrets";

const base = lazy(() => createMatch(matchSetup()));
const { rules } = fictionalMatchContent;
/** Second of the game each objective is up: never, in these tests (#904). */
const NEVER = {
	grub: 99_999,
	dragon: 99_999,
	herald: 99_999,
	baron: 99_999,
	elder: 99_999,
};

/** A fight won by `side`; each kill of the loser is `[role, fightSecond, respawnAt]`. */
function fight(
	state: MatchState,
	side: Side,
	minute: number,
	second: number,
	lost: Record<Side, [Role, number, number][]>,
): MatchEvent {
	const kills = (["blue", "red"] as const).flatMap((victimSide) =>
		lost[victimSide].map(([role, fightSecond, respawnAt]) => ({
			killer: state.context[other(victimSide)].players[ROLES[0] as Role],
			victim: state.context[victimSide].players[role],
			assists: [],
			fightSecond,
			respawnAt,
		})),
	);
	return {
		game: 1,
		minute,
		second,
		kind: "fight",
		side,
		zone: "dragon-pit",
		kills,
		gold: { blue: 0, red: 0 },
		chance: 5000,
		causes: [],
	};
}

const at = (minute: number, second: number) => gameSecond(minute, second);

/** Seconds the siege of a tower of `tier` takes at second `now` of the game (plan 38). */
const seconds = (tier: 1 | 2 | 3 | 4, now: number, rebuilt = false) =>
	siegeSeconds(COST.tower, effectiveHealth(tier, now, rebuilt), now);

/** The state with the rival of the window down until it ends, as a won fight leaves it. */
const dead = (state: MatchState): MatchState => {
	const { window } = state;
	if (!window) return state;
	const loser = other(window.side);
	return {
		...state,
		[loser]: {
			...state[loser],
			players: Object.fromEntries(
				ROLES.map((role) => [
					role,
					{ respawnAt: window.until, diedAt: 0, busyUntil: 0 },
				]),
			) as typeof state.red.players,
		},
	};
};

/** The window a fight leaves, through the state that applies it. */
const windowOf = (event: MatchEvent, state = base()) =>
	applyEvents({ ...state, minute: event.minute - 1 }, [event]).window;

describe("D7 · the window after a fight won in numbers (#530)", () => {
	it("opens 1 to 60 s after the last kill and lasts until the rival has as many up", () => {
		const start = at(20, 20);
		const event = fight(base(), "blue", 20, 20, {
			blue: [],
			red: [
				["top", 0, start + 90],
				["mid", 5, start + 95],
				["bot", 9, start + 99],
			],
		});
		const window = windowOf(event) as ConversionWindow;
		expect(window).toMatchObject({
			side: "blue",
			until: start + 99,
			lead: 3,
			started: false,
		});
		expect(window.at - (start + 9)).toBeGreaterThanOrEqual(1);
		expect(window.at - (start + 9)).toBeLessThanOrEqual(60);
		expect(windowOf(event)).toEqual(window);
	});

	it("waits as long as the pros took to the first objective after a fight won by that margin (#1396)", () => {
		// `pro-plays.json`, `conversionDelays` by margin: of the converted pro fights (K20), the seconds
		// from the last death to the first objective (index 0 is 1 s). In six
		// spans of 10 s, the delays drawn match them within four standard errors.
		for (const [margin, delays] of plays.conversionDelays.entries()) {
			const drawn = Array.from({ length: 6 }, () => 0);
			let total = 0;
			for (let minute = 15; minute < 45; minute++)
				for (let second = 0; second < 60; second++) {
					const start = at(minute, second);
					const event = fight(base(), "blue", minute, second, {
						blue: [],
						red: ROLES.slice(0, margin + 1).map(
							(role, i) => [role, i, start + 300] as [Role, number, number],
						),
					});
					const window = windowOf(event) as ConversionWindow;
					const delay = window.at - (start + margin);
					const span = (delay - 1 - ((delay - 1) % 10)) / 10;
					drawn[span] = (drawn[span] ?? 0) + 1;
					total++;
				}
			const pro = delays.reduce((sum, n) => sum + n, 0);
			drawn.forEach((n, span) => {
				const inSpan = delays
					.slice(span * 10, span * 10 + 10)
					.reduce((sum, k) => sum + k, 0);
				const want = (inSpan * 100) / pro;
				const share = (n * 100) / total;
				const variance = (want * (100 - want)) / total;
				expect(
					(share - want) ** 2,
					`margin ${margin + 1}, ${span * 10 + 1}–${span * 10 + 10} s`,
				).toBeLessThanOrEqual(16 * variance);
			});
		}
	});

	it("does not open when the winner is not up more players than the loser", () => {
		const start = at(20, 20);
		const even = fight(base(), "blue", 20, 20, {
			blue: [["top", 0, start + 60]],
			red: [["mid", 3, start + 60]],
		});
		expect(windowOf(even)).toBeNull();
		const behind = fight(base(), "blue", 20, 20, {
			blue: [
				["top", 0, start + 60],
				["mid", 1, start + 60],
			],
			red: [["bot", 3, start + 60]],
		});
		expect(windowOf(behind)).toBeNull();
	});

	it("counts the winner's own dead: the lead is what is left over", () => {
		const start = at(30, 10);
		const event = fight(base(), "red", 30, 10, {
			red: [["jungle", 0, start + 70]],
			blue: [
				["top", 2, start + 80],
				["mid", 4, start + 84],
			],
		});
		expect(windowOf(event)).toMatchObject({ side: "red", lead: 1 });
	});

	it("ends when a rival comes back and the sides are level, even if a winner is still down", () => {
		const start = at(30, 10);
		const event = fight(base(), "blue", 30, 10, {
			blue: [["top", 0, start + 200]],
			red: [
				["mid", 2, start + 40],
				["bot", 4, start + 50],
			],
		});
		// Blue 4 against red 3; at +40 red is 4 against 4.
		expect(windowOf(event)?.until).toBe(start + 40);
	});

	it("keeps the lead of a winner whose dead come back before the rival's", () => {
		const start = at(30, 10);
		const event = fight(base(), "blue", 30, 10, {
			blue: [["top", 0, start + 30]],
			red: [
				["mid", 2, start + 80],
				["bot", 4, start + 90],
			],
		});
		// Blue is 5 against 3 from +30; level only at +90.
		expect(windowOf(event)?.until).toBe(start + 90);
	});

	it("takes the first objective or structure of the winner and spends its time", () => {
		const open: ConversionWindow = {
			side: "blue",
			at: at(30, 5),
			until: at(30, 5) + 400,
			lead: 5,
			started: false,
		};
		const state: MatchState = {
			...base(),
			minute: 30,
			objectives: NEVER,
			window: open,
		};
		const { events, window } = stepWindow(dead(state), createRng(1));
		expect(events).toHaveLength(1);
		expect(events[0]).toMatchObject({
			kind: "tower",
			tier: 1,
			side: "blue",
			second: 5,
		});
		expect(window).toMatchObject({
			at: open.at + seconds(1, open.at),
			started: true,
		});
	});

	describe("with a baron up (#1254, #2005)", () => {
		const start = at(30, 5);
		const seeds = Array.from({ length: 300 }, (_, seed) => seed);
		/** Minute 30 with a baron up and a window of blue's, whose rival has two down until it ends. */
		const baronUp = (
			seed: number,
			window: Partial<ConversionWindow> = {},
		): MatchState => {
			const { context, red } = base();
			const state = dead({
				...base(),
				context: { ...context, seed },
				fought: start - 5,
				minute: 30,
				objectives: { ...NEVER, baron: at(21, 0) },
				window: {
					side: "blue",
					at: start,
					until: start + 400,
					lead: 5,
					started: true,
					...window,
				},
			});
			const { top, mid, support } = red.players;
			const players = { ...state.red.players, top, mid, support };
			return { ...state, red: { ...state.red, players } };
		};
		const step = (state: MatchState, seed = 1) =>
			stepWindow(state, createRng(seed));
		/** The matches in which the winner goes to the pit, and the rest. */
		const [toPit, away] = [true, false].map((pit) =>
			seeds.filter(
				(seed) => (step(baronUp(seed)).window?.pit ?? false) === pit,
			),
		) as [number[], number[]];

		// After a won fight the pros take the baron only sometimes, and the sim
		// almost always did.
		it("sometimes goes for it and sometimes for the next structure", () => {
			expect(toPit.length).toBeGreaterThan(30);
			expect(away.length).toBeGreaterThan(30);
			const taken = away.flatMap((seed) => step(baronUp(seed)).events);
			expect(new Set(taken.map((e) => e.kind))).toEqual(new Set(["tower"]));
		});

		it("the baron falls once its time is spent, not as the winner reaches the pit (#2005)", () => {
			const [seed = 0] = toPit;
			const state = dead(baronUp(seed));
			const { events, window } = step(state);
			expect(events).toEqual([]);
			expect(window).toMatchObject({ at: start + COST.baron, pit: true });
			const next = step({ ...state, window });
			expect(next.events).toMatchObject([
				{ kind: "baron", side: "blue", second: 5 + COST.baron },
			]);
			// Back to its base after it (#1951).
			expect(next.window).toBeNull();
		});

		it("falls though the rival is level again by then: he had started it (#2005)", () => {
			for (const seed of toPit.slice(0, 20)) {
				const state = baronUp(seed, { until: start + 5 });
				const { window } = step(state);
				expect(window?.pit).toBe(true);
				const back = {
					...state,
					window,
					red: base().red,
				};
				const taken = seeds
					.slice(0, 50)
					.flatMap((draw) => step(back, draw).events);
				expect(taken.length).toBeGreaterThan(0);
				expect(new Set(taken.map((e) => e.kind))).toEqual(new Set(["baron"]));
			}
		});

		it("someone else took it meanwhile: there is none left", () => {
			const [seed = 0] = toPit;
			const state = baronUp(seed);
			const gone = {
				...state,
				window: step(state).window,
				objectives: NEVER,
			};
			expect(step(gone)).toEqual({ events: [], window: null });
		});

		// The pros take nothing after 30 % of the fights won by two with the first
		// baron up: a winner that leaves the baron does not go back to it for want
		// of anything else.
		it("leaving the baron, takes nothing when nothing else can be taken in time", () => {
			const left = seeds
				.map((seed) => step(baronUp(seed, { until: start + 5 })))
				.filter(({ window }) => !window?.pit);
			expect(left.length).toBeGreaterThan(30);
			for (const attempt of left)
				expect(attempt).toEqual({ events: [], window: null });
		});
	});

	// Finding of the E23 review (#911): an attempt due before a fact already told
	// is played after it, and its effects counted from its old second.
	it("waits its turn when a fact already told delays it", () => {
		const state: MatchState = {
			...base(),
			minute: 15,
			objectives: { ...NEVER, dragon: 0 },
			window: {
				side: "blue",
				at: at(16, 12),
				until: at(16, 12) + 300,
				lead: 5,
				started: true,
			},
		};
		const push: Contest = {
			id: 97,
			due: () => true,
			window: () => [10, 11],
			resolve: () => [
				{
					kind: "tower",
					side: "blue",
					zone: "lane-top",
					tier: 1,
					second: 16,
					kills: [],
					gold: { blue: 0, red: 0 },
					chance: 10_000,
					causes: [],
				},
			],
		};
		const seen: number[] = [];
		const watch: Contest = {
			id: 98,
			due: () => true,
			window: () => [14, 15],
			resolve: (now) => {
				seen.push(now.blue.drakes.length);
				return [];
			},
		};
		const { events } = playMinute(dead(state), [push, watch]);
		expect(events.find((e) => e.kind === "dragon")?.second).toBe(16);
		expect(seen).toEqual([0]);
	});

	it("ends with no events when the game is over", () => {
		const state: MatchState = {
			...base(),
			minute: 30,
			winner: "blue",
			window: {
				side: "blue",
				at: at(30, 5),
				until: at(30, 5) + 400,
				lead: 5,
				started: false,
			},
		};
		expect(stepWindow(dead(state), createRng(1))).toEqual({
			events: [],
			window: null,
		});
	});

	// Two outer towers: a standing one goes before an inner one (#1848).
	it("crosses the minute: what does not fit continues in the next one", () => {
		const open: ConversionWindow = {
			side: "blue",
			at: at(31, 10),
			until: at(31, 10) + 2 * seconds(1, at(31, 10)) + 1,
			lead: 5,
			started: false,
		};
		const state: MatchState = {
			...base(),
			minute: 30,
			objectives: NEVER,
			window: open,
		};
		const next = playMinute(dead(state), []);
		expect(next.events.map((e) => [e.minute, e.kind, e.second])).toEqual([
			[31, "tower", 10],
			[31, "tower", 10 + seconds(1, at(31, 10))],
		]);
		expect(next.state.window).toBeNull();
	});

	it("keeps the rest of a window that runs past the end of the minute", () => {
		const open: ConversionWindow = {
			side: "blue",
			at: at(31, 50),
			until: at(31, 50) + 100,
			lead: 5,
			started: false,
		};
		const state: MatchState = {
			...base(),
			minute: 30,
			objectives: NEVER,
			window: open,
		};
		const first = playMinute(dead(state), []);
		expect(first.events).toHaveLength(1);
		expect(first.state.window?.at).toBeGreaterThanOrEqual(at(32, 0));
		const second = playMinute(first.state, []);
		expect(second.events[0]?.minute).toBe(32);
		expect(second.events[0]?.second).toBe(
			(first.state.window?.at ?? 0) - at(32, 0),
		);
	});

	it("uses its own stream: the other contests of the minute draw the same", () => {
		let state = createMatch(matchSetup({ seed: 7 }));
		for (let minute = 1; minute <= 18; minute++) {
			state = playMinute(state, MATCH_CONTESTS).state;
		}
		const open: ConversionWindow = {
			side: "red",
			at: at(19, 40),
			until: at(19, 40) + 80,
			lead: 3,
			started: false,
		};
		const without = playMinute({ ...state, window: null }, MATCH_CONTESTS);
		const withWindow = playMinute({ ...state, window: open }, MATCH_CONTESTS);
		const kept = (events: MatchEvent[]) =>
			events.filter((e) => e.kind === "fight");
		expect(kept(withWindow.events)).toEqual(kept(without.events));
	});
});

/** Red has lost every tower and an inhibitor: its base is open. */
const openBase = (state: MatchState, minute: number): MatchState => ({
	...state,
	minute,
	objectives: NEVER,
	red: {
		...state.red,
		towers: { top: 3, mid: 3, bot: 3 },
		inhibitors: { top: at(minute + 4, 0), mid: 0, bot: 0 },
	},
});

/** Plays the window out, minute by minute, and lists what it took. */
function chain(state: MatchState) {
	let current = dead(state);
	const kinds: string[] = [];
	for (let i = 0; i < 4 && current.window && current.winner === null; i++) {
		const next = playMinute(current, []);
		kinds.push(...next.events.map((e) => e.kind));
		current = next.state;
	}
	return { kinds, state: current };
}

describe("D8 · closing the game after an ace (#530)", () => {
	const ace = (minute: number, seconds = [0, 3, 6, 9, 12]) => {
		const second = 20;
		const lost = ROLES.map((role, i) => {
			const died = gameSecond(minute, second) + (seconds[i] as number);
			const level = proLevel(role, died);
			return [role, seconds[i], respawnTime(rules.deathTimer, level, died)] as [
				Role,
				number,
				number,
			];
		});
		return fight(base(), "blue", minute, second, { blue: [], red: lost });
	};

	it("takes the nexus towers and the nexus in the same window when the base is open", () => {
		const state = openBase(base(), 29);
		const long: ConversionWindow = {
			side: "blue",
			at: at(30, 0),
			until: at(30, 0) + 300,
			lead: 5,
			started: false,
		};
		const { kinds, state: end } = chain({ ...state, window: long });
		expect(kinds).toEqual(["tower", "tower", "nexus"]);
		expect(end.winner).toBe("blue");
	});

	// #1474: the pros take 0.10 barons a game with the base open; going for
	// the baron first, the sim took 0.26 and left the base open longer.
	it("with the base open, goes for the nexus towers before a baron that is up (#1474)", () => {
		const state: MatchState = {
			...openBase(base(), 30),
			objectives: { ...NEVER, baron: at(21, 0) },
			window: {
				side: "blue",
				at: at(30, 0),
				until: at(30, 0) + 300,
				lead: 5,
				started: false,
			},
		};
		const { events } = stepWindow(dead(state), createRng(1));
		expect(events[0]).toMatchObject({ kind: "tower", tier: 4, side: "blue" });
	});

	it("cannot take the nexus while no inhibitor is down", () => {
		const closed = {
			...openBase(base(), 29),
			red: {
				...openBase(base(), 29).red,
				inhibitors: { top: 0, mid: 0, bot: 0 },
			},
		};
		const long: ConversionWindow = {
			side: "blue",
			at: at(30, 0),
			until: at(30, 0) + 300,
			lead: 5,
			started: false,
		};
		// The inhibitor falls in the minutes blue goes for it (#2073).
		const goes = Array.from({ length: 40 }, (_, seed) =>
			chain({
				...closed,
				context: { ...closed.context, seed },
				window: long,
			}),
		).find((each) => each.kinds.includes("inhibitor"));
		const { kinds = [], state: end } = goes ?? {};
		expect(kinds).toContain("inhibitor");
		expect(kinds.indexOf("inhibitor")).toBeLessThan(kinds.indexOf("nexus"));
		expect(end?.winner).toBe("blue");
		const short = chain({
			...closed,
			context: end?.context ?? closed.context,
			window: {
				...long,
				until: at(30, 0) + structureSeconds(COST.inhibitor, at(30, 0)) + 1,
			},
		});
		expect(short.kinds).toEqual(["inhibitor"]);
	});

	it("needs time: it leaves the nexus if the rival is back before it would fall (#1951)", () => {
		const open = openBase(base(), 29);
		const kinds = (length: number) =>
			chain({
				...open,
				window: {
					side: "blue",
					at: at(30, 0),
					until: at(30, 0) + length,
					lead: 5,
					started: false,
				},
			}).kinds;
		expect(kinds(NEXUS_LINE)).not.toContain("tower");
		expect(kinds(NEXUS_LINE + 1)).toEqual(["tower", "tower", "nexus"]);
	});

	it("an ace at minute 15 leaves a shorter window than one at minute 40", () => {
		// Of a seed whose attempt at 15 comes before a rival is back.
		const own = createMatch(matchSetup({ seed: 10 }));
		const early = windowOf(ace(15), own) as ConversionWindow;
		const late = windowOf(ace(40), own) as ConversionWindow;
		// The attempt waits as the pros did (#1396): a rival may be back by then.
		expect(early.lead).toBeGreaterThan(0);
		expect(late.until - late.at).toBeGreaterThan(early.until - early.at);
		const run = (minute: number, window: ConversionWindow) =>
			chain({ ...openBase(base(), minute - 1), window }).kinds;
		// Before the nexus can fall nobody enters the base (E8).
		expect(run(15, early)).toEqual([]);
		expect(run(40, late)).toContain("nexus");
	});

	it("the nexus falls only in a window: a won push never takes it", () => {
		const state: MatchState = {
			...openBase(base(), 29),
			red: {
				...openBase(base(), 29).red,
				nexusTowers: [at(40, 0), at(40, 0)],
			},
		};
		let took = 0;
		for (let seed = 1; seed <= 60; seed++) {
			const s = createMatch(matchSetup({ seed }));
			const open: MatchState = {
				...state,
				context: s.context,
				blue: {
					...state.blue,
					players: startPlayers(s.context.rules.summoners),
				},
			};
			const { events } = playMinute(open, STRUCTURE_CONTESTS);
			took += events.filter((e) => e.kind === "nexus").length;
		}
		expect(took).toBe(0);
	});

	it("a rebuilt nexus tower falls in 40 % of the time and pays the nexus turret bounty (#904)", () => {
		// It comes back at 40 % of its health (wiki, V26.01).
		const open = openBase(base(), 29);
		const window: ConversionWindow = {
			side: "blue",
			at: at(30, 5),
			until: at(30, 5) + 400,
			lead: 5,
			started: true,
		};
		const take = (nexusTowers: readonly [number, number]) =>
			stepWindow(
				dead({
					...open,
					minute: 30,
					red: { ...open.red, nexusTowers },
					window,
				}),
				createRng(1),
			);
		const fresh = take([0, 0]);
		expect(fresh.events[0]).toMatchObject({ kind: "tower", tier: 4 });
		expect(fresh.events[0]?.gold.blue).toBe(rules.economy.tower);
		expect(fresh.window?.at).toBe(window.at + seconds(4, window.at));
		const rebuilt = take([at(25, 0), 0]);
		expect(rebuilt.events[0]).toMatchObject({ kind: "tower", tier: 4 });
		expect(rebuilt.events[0]?.gold.blue).toBe(rules.economy.rebuiltNexusTower);
		expect(rules.economy.rebuiltNexusTower).toBe(250);
		// 40 % of the health, so about 40 % of the seconds.
		expect(rebuilt.window?.at).toBe(window.at + seconds(4, window.at, true));
		expect(seconds(4, window.at, true)).toBeLessThan(seconds(4, window.at));
	});
});

// #1848: with the loser's base open, the pros convert a won fight much
// sooner: half their first objectives come within 7 s, against 20–26 s with
// it closed (`pro-towers.json`, `openBaseDelays`).
describe("#1848 · the window of a fight won with the rival's base open", () => {
	const spans = towers.openBaseDelays;
	const total = spans.reduce((sum, n) => sum + n, 0);

	it("draws its delay from the pros' delays with the base open, by 5-second span", () => {
		const delays = Array.from({ length: 40 }, (_, i) =>
			Array.from({ length: 60 }, (_, second) =>
				conversionDelay(
					base().context,
					fight(base(), "blue", 25 + i, second, { blue: [], red: [] }),
					new Set(),
					true,
				),
			),
		).flat();
		for (const delay of delays) {
			expect(delay).toBeGreaterThanOrEqual(1);
			expect(delay).toBeLessThanOrEqual(60);
		}
		spans.forEach((count, span) => {
			const p = count / total;
			const share =
				delays.filter((d) => (d - 1 - ((d - 1) % 5)) / 5 === span).length /
				delays.length;
			// Within 4 standard deviations of the pros' share.
			expect((share - p) ** 2).toBeLessThanOrEqual(
				(16 * p * (1 - p)) / delays.length + 1e-12,
			);
		});
	});

	it("opens after that delay when the loser has an inhibitor down at the last kill", () => {
		const start = at(30, 20);
		const event = fight(base(), "blue", 30, 20, {
			blue: [],
			red: [
				["top", 0, start + 90],
				["mid", 5, start + 95],
				["bot", 9, start + 99],
			],
		});
		const state = { ...base(), minute: 29 };
		const opened = {
			...state,
			red: fellInhibitor(state.red, "mid", at(29, 0), at(34, 0)),
		};
		const winners = new Set(Object.values(state.context.blue.players));
		const last = start + 9;
		expect(applyEvents(opened, [event]).window?.at).toBe(
			last + conversionDelay(state.context, event, winners, true),
		);
		expect(applyEvents(state, [event]).window?.at).toBe(
			last + conversionDelay(state.context, event, winners, false),
		);
	});
});
