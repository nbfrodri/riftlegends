import { type MatchEvent, ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { rules } from "../../content/data";
import siege from "../../content/real/pro-base.json";
import { createRng } from "../../rng/streams";
import { lazy } from "../../test/lazy";
import type { ConversionWindow } from "../conversion-window";
import { withBaron } from "../fixtures/baron";
import { defended, outnumbered } from "../fixtures/defended";
import { matchSetup } from "../fixtures/setup";
import { playMinute } from "../loop";
import { gameSecond } from "../player-state";
import { applyEvents, createMatch, type MatchState } from "../state";
import type { Contest } from "./contest";
import { stepWindow } from "./conversion";
import { edge } from "./edge";
import { baseFightChance, quietEndChance } from "./nexus-chances";
import { baseFight, followSiege, withNexusSiege } from "./nexus-siege";
import { STRUCTURE_CONTESTS } from "./structures";

// #1951: with an inhibitor down the pros siege the nexus against defenders who
// are up now and then, more with the baron and with fewer of them. It ends in
// a fight at the base, in the nexus or in nothing. The simulation took a nexus
// tower in any push down an open lane, however many defended.

const MINUTE = 32;
const AT = gameSecond(MINUTE, 20);
const DOWN = gameSecond(MINUTE + 3, 0);
const [push] = STRUCTURE_CONTESTS as [Contest];
/** No objective is up. */
const NEVER = {
	grub: 99_999,
	dragon: 99_999,
	herald: 99_999,
	baron: 99_999,
	elder: 99_999,
};
const TOWER = { kind: "tower", tier: 4 } as const;

const base = lazy(() => createMatch(matchSetup()));

/** Red with its base open, `alive` of its players up against five, or three against four, and its nexus towers as given, in the match of `seed`. */
const opened = (
	seed: number,
	alive: number,
	{ baron = false, minute = MINUTE, towers = [0, 0] as [number, number] } = {},
): MatchState => {
	const state = base();
	const open = defended(
		{
			...state,
			context: { ...state.context, seed },
			minute,
			objectives: NEVER,
			red: {
				...state.red,
				towers: { top: 3, mid: 3, bot: 3 },
				inhibitors: { top: DOWN, mid: 0, bot: 0 },
				nexusTowers: towers,
			},
		},
		alive,
		gameSecond(minute + 2, 0),
	);
	// Five against three is the numbers.
	const fair =
		alive === 3 ? outnumbered(open, 1, gameSecond(minute + 2, 0)) : open;
	return baron ? withBaron(fair, minute + 2) : fair;
};

const seeds = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

/** Expects `count` of `total` to be the share `pro`, within 4 standard errors. */
function expectShare(count: number, total: number, pro: number) {
	const share = count / total;
	expect((share - pro) ** 2, `${share} against ${pro}`).toBeLessThanOrEqual(
		(16 * pro * (1 - pro)) / total,
	);
}

/** The sieges `state` of each seed starts, before its pushes. */
const started = (count: number, of: (seed: number) => MatchState) =>
	seeds(count).flatMap((seed) =>
		withNexusSiege({ ...push, resolve: () => [] }).resolve(
			of(seed),
			createRng(seed),
			AT % 60,
		),
	);

describe("#1951 · a siege of the nexus against defenders who are up", () => {
	it("starts more often with fewer defenders and with the baron, as the pros", () => {
		const runs = 600;
		const rate = (alive: number, baron: boolean) =>
			started(runs, (seed) => opened(seed, alive, { baron })).filter(
				({ side }) => side === "blue",
			).length / runs;
		const { alone, buffed } = siege.nexusSieges.starts;
		for (const [counts, baron] of [
			[alone, false],
			[buffed, true],
		] as const) {
			const mine = [3, 4, 5].map((alive) => rate(alive, baron));
			const pro = counts.map(([n = 0, seconds = 1]) => (n * 60) / seconds);
			expect(mine[0]).toBeGreaterThan(mine[1] as number);
			expect(mine[1]).toBeGreaterThan(mine[2] as number);
			// Of the pros' order: a side that has the base open wins its pushes,
			// and windows after a fight start some of theirs too.
			expect(mine[2]).toBeGreaterThan(0);
			expect(mine[2]).toBeLessThan((pro[2] as number) * 2);
		}
		expect(rate(5, true)).toBeGreaterThan(3 * rate(5, false));
	});

	it("starts more often for the side that wins its pushes", () => {
		const ahead = (seed: number): MatchState => {
			const state = opened(seed, 5, { baron: true });
			return {
				...state,
				blue: { ...state.blue, paid: state.blue.paid.map((g) => g + 3000) },
			};
		};
		const [even, more] = [
			(seed: number) => opened(seed, 5, { baron: true }),
			ahead,
		].map((of) => started(1500, of).length) as [number, number];
		expect(edge(ahead(1), "siege").blue).toBeGreaterThan(
			edge(opened(1, 5, { baron: true }), "siege").blue,
		);
		expect(more).toBeGreaterThan(even);
	});

	it("takes a nexus tower and says why; with both down, the nexus", () => {
		const towers = started(1500, (seed) => opened(seed, 5));
		expect(towers.length).toBeGreaterThan(20);
		for (const event of towers) {
			expect(event).toMatchObject({ ...TOWER, side: "blue", zone: "base-red" });
			expect(event.causes).toContainEqual({ key: "nexusSiege", points: 0 });
		}
		const nexus = started(1500, (seed) =>
			opened(seed, 3, { baron: true, towers: [DOWN, DOWN] }),
		);
		expect(nexus.length).toBeGreaterThan(20);
		for (const event of nexus) expect(event.kind).toBe("nexus");
		// Not every one ends the game.
		expect(nexus.length).toBeLessThan(
			started(1500, (seed) => opened(seed, 3, { baron: true })).length,
		);
	});

	it("needs an inhibitor down, defenders up and the minute the nexus can fall from", () => {
		const closed = (seed: number): MatchState => {
			const state = opened(seed, 3, { baron: true });
			return {
				...state,
				red: { ...state.red, inhibitors: { top: 0, mid: 0, bot: 0 } },
			};
		};
		expect(started(500, closed)).toEqual([]);
		// With the numbers its pushes and windows take them.
		expect(started(500, (seed) => opened(seed, 2, { baron: true }))).toEqual(
			[],
		);
		// And somebody up to siege it.
		const alone = (seed: number) =>
			outnumbered(opened(seed, 5, { baron: true }), 5, DOWN);
		expect(started(3000, alone).filter((e) => e.side === "blue")).toEqual([]);
		const { nexusFrom } = rules.conversion;
		const from = (minute: number) =>
			started(300, (seed) => opened(seed, 3, { baron: true, minute })).length;
		expect(from(nexusFrom - 1)).toBe(0);
		expect(from(nexusFrom)).toBeGreaterThan(0);
	});

	it("takes its tower before the lanes are pushed on, from the next second", () => {
		const minutes = seeds(1500).map((seed) =>
			withNexusSiege(push).resolve(
				opened(seed, 3, { baron: true }),
				createRng(seed),
				AT % 60,
			),
		);
		const sieged = minutes.filter(([first]) =>
			first?.causes.some(({ key }) => key === "nexusSiege"),
		);
		expect(sieged.some((events) => events.length > 1)).toBe(true);
		for (const [first, ...rest] of sieged) {
			expect(first?.second).toBe(AT % 60);
			for (const event of rest)
				expect(event.second).toBeGreaterThan(first?.second as number);
		}
	});

	it("comes with the minute's pushes: not in the minute that opens the base", () => {
		// Red's inhibitors stand with no tower left before them.
		const shut = (seed: number): MatchState => {
			const state = opened(seed, 5, { baron: true, minute: MINUTE - 1 });
			return {
				...state,
				red: { ...state.red, inhibitors: { top: 0, mid: 0, bot: 0 } },
			};
		};
		const minutes = seeds(1500).map(
			(seed) => playMinute(shut(seed), [withNexusSiege(push)]).events,
		);
		const opens = minutes.filter((events) =>
			events.some(({ kind, side }) => kind === "inhibitor" && side === "blue"),
		);
		expect(opens.length).toBeGreaterThan(200);
		expect(
			opens
				.flat()
				.filter(({ causes }) => causes.some(({ key }) => key === "nexusSiege")),
		).toEqual([]);
	});

	it("neither a push nor a window takes a nexus tower from them on its own", () => {
		const taken = (alive: number) =>
			seeds(300).flatMap((seed) =>
				playMinute(
					opened(seed, alive, { minute: MINUTE - 1 }),
					STRUCTURE_CONTESTS,
				).events.filter((e) => e.kind === "tower" && e.tier === 4),
			);
		expect(taken(5)).toEqual([]);
		expect(taken(2).length).toBeGreaterThan(0);
	});

	it("a window leaves the nexus if the defenders are back before it would fall", () => {
		// Two up now, and two more 10 s later: the pros take 14 s from the
		// first nexus tower to the nexus.
		const state = opened(1, 2);
		const back = (seconds: number): MatchState => ({
			...state,
			window: {
				side: "blue",
				at: AT,
				until: AT + 200,
				lead: 3,
				started: true,
			},
			red: {
				...state.red,
				players: {
					...state.red.players,
					mid: { ...state.red.players.mid, respawnAt: AT + seconds },
					bot: { ...state.red.players.bot, respawnAt: AT + seconds },
				},
			},
		});
		const kinds = (seconds: number) =>
			seeds(40)
				.flatMap((seed) => stepWindow(back(seconds), createRng(seed)).events)
				.map(({ kind, tier }) => `${kind}${tier ?? ""}`);
		expect(kinds(10)).not.toContain("tower4");
		expect(kinds(20)).toContain("tower4");
	});
});

describe("#1951 · what a siege of the nexus ends in", () => {
	const FELL: MatchEvent = {
		game: 1,
		minute: MINUTE,
		second: AT % 60,
		...TOWER,
		side: "blue",
		zone: "base-red",
		kills: [],
		gold: { blue: 0, red: 0 },
		chance: 5000,
		causes: [],
	} as const;
	/** What follows the fall of red's first nexus tower in each of 3,000 matches. */
	const ends = (of: (seed: number) => MatchState) =>
		seeds(3000).map((seed) =>
			followSiege(applyEvents(of(seed), [FELL]), [FELL]),
		);
	const through = (window: ConversionWindow | null) => window?.through === true;

	it("with the numbers, in the nexus nearly always if they last, less often if not", () => {
		const { long, short } = siege.nexusSieges.numbers;
		const lasting = ends((seed) => opened(seed, 2));
		expect(lasting.some(({ fight }) => fight !== undefined)).toBe(false);
		expectShare(
			lasting.filter(({ window }) => through(window)).length,
			lasting.length,
			(long[0] as number) / (long[1] as number),
		);
		const brief = ends((seed) => {
			const state = opened(seed, 2);
			const players = { ...state.red.players };
			for (const role of ROLES.slice(2))
				players[role] = { ...players[role], respawnAt: AT + 10 };
			return { ...state, red: { ...state.red, players } };
		});
		expectShare(
			brief.filter(({ window }) => through(window)).length,
			brief.length,
			(short[0] as number) / (short[1] as number),
		);
	});

	it.each([
		["without the baron", false],
		["with the baron", true],
	] as const)(
		"against defenders who are up, in a fight 5 s later, in the nexus or in nothing, %s",
		(_, baron) => {
			const all = ends((seed) => opened(seed, 5, { baron }));
			const fights = all.filter(({ fight }) => fight !== undefined);
			for (const { fight, window } of fights) {
				expect(fight?.second).toBe((AT % 60) + 5);
				expect(window).toBeNull();
			}
			const quiet = all.filter(({ fight }) => fight === undefined);
			const won = quiet.filter(({ window }) => through(window));
			expect(fights.length).toBeGreaterThan(all.length / 3);
			expect(won.length).toBeGreaterThan(0);
			expect(won.length).toBeLessThan(quiet.length);
			// The tower falls and 4 s later the next one.
			expect(won[0]?.window).toMatchObject({ side: "blue", at: AT + 4 });
		},
	);

	/** The seconds of what the window `state` has takes, in its minute and the next. */
	const takenIn = (state: MatchState) => {
		const taken: { kind: string; at: number }[] = [];
		let now = state;
		while (now.window) {
			const { events, window } = stepWindow(now, createRng(1));
			const minute = now.minute;
			const told = events.map((event) => ({ ...event, game: 1, minute }));
			for (const { kind, second } of told)
				taken.push({ kind, at: gameSecond(minute, second) });
			now = { ...applyEvents(now, told), window };
			if (window && window.at >= gameSecond(minute + 1, 0))
				now = { ...now, minute: minute + 1 };
		}
		return taken;
	};

	it.each([4, 25])(
		"takes the nexus 10 s after the last tower, when one push takes both %i s apart",
		(gap) => {
			const both = [FELL, { ...FELL, second: FELL.second + gap }];
			const ended = seeds(200).flatMap((seed) => {
				const state = applyEvents(opened(seed, 1), both);
				const { window } = followSiege(state, both);
				return through(window) ? [takenIn({ ...state, window })] : [];
			});
			expect(ended.length).toBeGreaterThan(150);
			for (const taken of ended)
				expect(taken).toEqual([{ kind: "nexus", at: AT + gap + 10 }]);
		},
	);

	it("takes it 10 s after the last tower too, when a push takes that one on the way", () => {
		// The window takes the first at 20 s and goes on; a push, the second at 23 s.
		const window = {
			side: "blue",
			at: AT + 4,
			until: AT + 64,
			lead: 1,
			started: true,
			through: true,
		} as const;
		const state = applyEvents({ ...opened(1, 5), window }, [
			FELL,
			{ ...FELL, second: FELL.second + 3 },
		]);
		expect(takenIn(state)).toEqual([{ kind: "nexus", at: AT + 13 }]);
	});

	it.each([
		["without the baron", false],
		["with the baron", true],
	] as const)(
		"is played in its minute: the fight, the nexus or nothing, as often as its chances, %s",
		(_, baron) => {
			// A push that takes a nexus tower and nothing else.
			const siege: Contest = {
				...push,
				window: () => [0, 30],
				resolve: (_state, _rng, second) => {
					const { game: _g, minute: _m, ...tower } = FELL;
					return [{ ...tower, second }];
				},
			};
			const minutes = seeds(2000).map((seed) => {
				const { state, events } = playMinute(
					opened(seed, 5, { baron, minute: MINUTE - 1 }),
					[siege],
				);
				const [tower, next] = events;
				const fight = next?.kind === "fight" ? next : undefined;
				if (fight) {
					expect(fight.zone).toBe("base-red");
					expect(fight.second).toBe((tower?.second as number) + 5);
				}
				return {
					fought: fight !== undefined,
					ended: state.winner === "blue" || through(state.window),
				};
			});
			const quiet = minutes.filter(({ fought }) => !fought);
			expectShare(
				minutes.length - quiet.length,
				minutes.length,
				baseFightChance(baron) / 10_000,
			);
			expectShare(
				quiet.filter(({ ended }) => ended).length,
				quiet.length,
				quietEndChance(baron) / 10_000,
			);
		},
	);

	it("ends the besieger's own window, not the rival's", () => {
		const own = { at: AT + 4, until: AT + 90, lead: 1, started: true };
		const stopped = (side: "blue" | "red") =>
			ends((seed) => ({
				...opened(seed, 5),
				window: { ...own, side },
			})).filter(({ window }) => !through(window));
		for (const { window } of stopped("blue")) expect(window).toBeNull();
		for (const { window } of stopped("red"))
			expect(window).toEqual({ ...own, side: "red" });
	});

	it("leaves the window of a siege that goes through as it is", () => {
		const window = {
			side: "blue",
			at: AT + 4,
			until: AT + 60,
			lead: 1,
			started: true,
			through: true,
		} as const;
		for (const end of ends((seed) => ({ ...opened(seed, 5), window })))
			expect(end).toEqual({ window });
	});
});

describe("#1951 · the fight at the base", () => {
	const fought = (baron: boolean) =>
		seeds(600).flatMap((seed) => {
			const state = opened(seed, 5, { baron });
			return baseFight("blue")
				.resolve(state, createRng(seed), AT % 60)
				.map((event) => ({
					state,
					event: { ...event, game: 1, minute: MINUTE },
				}));
		});
	const alone = lazy(() => fought(false));

	it("is always fought, at the base that is sieged, and says why", () => {
		expect(alone()).toHaveLength(600);
		for (const { event } of alone()) {
			expect(event).toMatchObject({ kind: "fight", zone: "base-red" });
			expect(event.kills.length).toBeGreaterThan(0);
			expect(event.causes).toContainEqual({ key: "baseFight", points: 0 });
		}
		const winners = new Set(alone().map(({ event }) => event.side));
		expect(winners).toEqual(new Set(["blue", "red"]));
	});

	it.each([
		["without the baron", "alone"],
		["with the baron", "buffed"],
	] as const)(
		"won by the besieger with fewer deaths, ends in the nexus as often as the pros'; never if not, %s",
		(_, buff) => {
			const [won = 0, all = 1] = siege.nexusSieges.won[buff];
			const ends = (buff === "alone" ? alone() : fought(true)).map(
				({ state, event }) => {
					const red = Object.values(state.context.red.players);
					const lost = event.kills.filter(({ victim }) => red.includes(victim));
					return {
						ahead:
							event.side === "blue" && 2 * lost.length > event.kills.length,
						through: followSiege(state, [event]).window?.through === true,
					};
				},
			);
			const ahead = ends.filter((end) => end.ahead);
			expect(ahead.length).toBeGreaterThan(100);
			expectShare(
				ahead.filter((end) => end.through).length,
				ahead.length,
				won / all,
			);
			expect(ends.some((end) => end.through && !end.ahead)).toBe(false);
		},
	);
});

describe("#1951 · a siege that goes through", () => {
	it("takes the towers left and the nexus, 10 s apart, whoever is up", () => {
		const taken: { kind: string; at: number }[] = [];
		let state: MatchState = {
			...opened(3, 5, { towers: [DOWN, 0] }),
			window: {
				side: "blue",
				at: AT + 4,
				until: AT + 64,
				lead: 1,
				started: true,
				through: true,
			},
		};
		while (state.window) {
			const { events, window } = stepWindow(state, createRng(1));
			for (const event of events) {
				taken.push({
					kind: event.kind,
					at: gameSecond(MINUTE, event.second),
				});
				expect(event.causes).toContainEqual({ key: "siegeThrough", points: 0 });
			}
			state = {
				...applyEvents(
					state,
					events.map((event) => ({ ...event, game: 1, minute: MINUTE })),
				),
				window,
			};
		}
		expect(taken).toEqual([
			{ kind: "tower", at: AT + 4 },
			{ kind: "nexus", at: AT + 14 },
		]);
	});

	// `scenario(0, 20229, "real")`: red took the towers with one player up, he
	// died and the nexus fell to nobody.
	it.each([
		["a siege that goes through", true],
		["any other window", false],
	])("ends with none of its side up: %s", (_, through) => {
		const after = (alone: boolean) => {
			const state = opened(3, 0, { towers: [DOWN, DOWN] });
			const back = gameSecond(MINUTE + 2, 0);
			return seeds(40).map((seed) =>
				stepWindow(
					{
						...outnumbered(state, alone ? 5 : 4, back),
						window: {
							side: "blue",
							at: AT,
							until: AT + 60,
							lead: 1,
							started: true,
							through,
						},
					},
					createRng(seed),
				),
			);
		};
		expect(after(false).some(({ events }) => events.length > 0)).toBe(true);
		for (const end of after(true))
			expect(end).toEqual({ events: [], window: null });
	});

	it("ends if the inhibitor is back", () => {
		const state = opened(3, 5);
		const { events, window } = stepWindow(
			{
				...state,
				red: { ...state.red, inhibitors: { top: 0, mid: 0, bot: 0 } },
				window: {
					side: "blue",
					at: AT,
					until: AT + 60,
					lead: 1,
					started: true,
					through: true,
				},
			},
			createRng(1),
		);
		expect({ events, window }).toEqual({ events: [], window: null });
	});
});
