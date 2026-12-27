import type { MatchEvent, Role } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import pros from "../../content/real/pro-leads.json";
import { SCALE } from "../../math";
import { createRng } from "../../rng/streams";
import { lazy } from "../../test/lazy";
import { gap } from "../calibration/band-math";
import type { ConversionWindow } from "../conversion-window";
import { matchSetup } from "../fixtures/setup";
import { fellInhibitor, type Lane } from "../map-state";
import { gameSecond, minuteOfSecond } from "../player-state";
import { applyEvents, createMatch, type MatchState } from "../state";
import { CLOSED, closeGame, closingChance } from "./closing";
import { stepWindow } from "./conversion";
import { windowReach } from "./reach";

// #2073: the pros end the game in the minute after most of the big fights they
// win late, the base still shut. The simulation rolled a siege for each
// structure on the way and stopped short of the nexus.

const created = lazy(() => createMatch(matchSetup()));
const RED: readonly Role[] = ["top", "jungle", "mid", "bot", "support"];
const ENDED = gameSecond(31, 10);

/** Minute 31: blue won a fight that ended at 30:10 and left `lead` of red down for `back` seconds; red has those towers down. */
const won = (
	lead: number,
	towers: Record<Lane, number>,
	{ seed = 1, fought = ENDED, minute = 31, back = 40 } = {},
): MatchState => {
	const state = created();
	const players = { ...state.red.players };
	for (const role of RED.slice(0, lead))
		players[role] = {
			...players[role],
			diedAt: fought,
			respawnAt: fought + back,
		};
	const seconds = (down: number) =>
		Array.from({ length: down }, (_, i) => 900 + 10 * i);
	return {
		...state,
		context: { ...state.context, seed },
		minute,
		fought,
		red: {
			...state.red,
			players,
			towers,
			towerSeconds: {
				top: seconds(towers.top),
				mid: seconds(towers.mid),
				bot: seconds(towers.bot),
			},
		},
	};
};
const OUTERS = { top: 1, mid: 1, bot: 1 };
const THREE = { top: 2, mid: 2, bot: 2 };
/** What ended at `last` with two deaths of red. */
const fightOf = (
	state: MatchState,
	last = state.fought,
	kind: "fight" | "kill" = "fight",
): MatchEvent => {
	const { red, blue } = state.context;
	const minute = minuteOfSecond(last);
	return {
		game: 1,
		minute,
		second: last - gameSecond(minute, 0),
		kind,
		side: "blue",
		zone: "mid",
		chance: 5000,
		causes: [],
		gold: { blue: 600, red: 0 },
		kills: (["top", "jungle"] as const).map((role) => ({
			killer: blue.players.mid,
			victim: red.players[role],
			assists: [],
		})),
	} as unknown as MatchEvent;
};
const seeds = Array.from({ length: 2000 }, (_, i) => i + 1);
const closed = (state: MatchState) => closeGame(state, [fightOf(state)]);
/** The share of the matches in which blue goes for the nexus. */
const goes = (lead: number, towers = THREE, over = {}) =>
	seeds.filter((seed) => closed(won(lead, towers, { seed, ...over }))).length /
	seeds.length;

describe("whether the winner of a fight ends the game with the base shut (#2073)", () => {
	it("goes for it as often as the pros end it, over what the simulation ends of those that go and of the rest", () => {
		for (const [span, at] of [gameSecond(27, 0), gameSecond(33, 0)].entries())
			for (const [i, lead] of [2, 3, 4].entries())
				for (const open of [0, 1, 2, 3]) {
					const share = pros.closings.shares[span]?.[i]?.[open] ?? 0;
					const chance = closingChance(open, lead, at);
					const ends =
						CLOSED.rest + (chance * (CLOSED.goes - CLOSED.rest)) / SCALE;
					if (chance > 0 && chance < SCALE)
						expect(gap(ends, share), `${lead} up, ${open}`).toBeLessThan(2);
				}
		expect(closingChance(3, 5, ENDED)).toBe(closingChance(3, 4, ENDED));
	});

	it("more often with more lanes open, more players up and from 30:00", () => {
		const late = [0, 1, 2, 3].map((open) => closingChance(open, 3, ENDED));
		expect([...late].sort((a, b) => a - b)).toEqual(late);
		expect(new Set(late).size).toBe(4);
		for (const open of [1, 2, 3]) {
			const by = [2, 3, 4].map((lead) => closingChance(open, lead, ENDED));
			expect(by[0]).toBeLessThan(by[1] as number);
			expect(by[1]).toBeLessThan(by[2] as number);
			expect(closingChance(open, 3, gameSecond(28, 0))).toBeLessThan(
				closingChance(open, 3, ENDED),
			);
		}
	});

	it("more often the longer the third latest of the dead has left, by the pros' odds a second", () => {
		const odds = (share: number) => share / (SCALE - share);
		const [, late] = pros.closings.shares;
		const share = late?.[1]?.[3] ?? 0;
		for (const over of [-15, -4, 6, 20]) {
			const chance = closingChance(3, 3, ENDED, over);
			const ends = CLOSED.rest + (chance * (CLOSED.goes - CLOSED.rest)) / SCALE;
			const times = (pros.closings.perSecondBp / SCALE) ** over;
			expect(gap(odds(ends) / odds(share), times)).toBeLessThan(0.02 * times);
		}
		const some = seeds.slice(0, 600);
		const count = (over: object) =>
			some.filter((seed) => closed(won(3, THREE, { seed, ...over }))).length;
		expect(count({ back: 25 })).toBeLessThan(count({}));
		expect(count({ back: 55 })).toBeGreaterThan(count({}));
		// Two dead say nothing: the pros end as many whatever they have left.
		const two = (back: number) =>
			some.map((seed) => !!closed(won(2, THREE, { seed, back })));
		expect(two(25)).toEqual(two(55));
	});

	it("chooses once a fight, and another fight is another choice", () => {
		const some = seeds.slice(0, 300);
		const chosen = (over: object) =>
			some.map((seed) => !!closed(won(3, THREE, { seed, ...over })));
		expect(chosen({ minute: 32 })).toEqual(chosen({}));
		expect(chosen({ fought: ENDED + 1 })).not.toEqual(chosen({}));
		expect(gap(goes(3), closingChance(3, 3, ENDED) / SCALE)).toBeLessThan(0.05);
	});

	it("is any run of deaths, a pick of two too, and a chase that leaves more up may turn it into a yes, never into a no", () => {
		const some = seeds.slice(0, 600);
		const yes = (seed: number, kind: "fight" | "kill") => {
			const state = { ...won(3, THREE, { seed }), fought: 0 };
			return !!closeGame(state, [fightOf(state, ENDED, kind)]);
		};
		expect(some.map((seed) => yes(seed, "kill"))).toEqual(
			some.map((seed) => yes(seed, "fight")),
		);
		// A fourth falls 8 s later: the same draw against a higher chance.
		const chased = (seed: number) => {
			const state = won(3, THREE, { seed });
			const mine = { ...state.red.players.bot, diedAt: ENDED + 8 };
			const bot = { ...mine, respawnAt: ENDED + 60 };
			const red = { ...state.red, players: { ...state.red.players, bot } };
			const after = { ...state, red };
			return closeGame(after, [fightOf(after, ENDED + 8, "kill")]);
		};
		const before = some.filter((seed) => yes(seed, "fight"));
		const after = some.filter((seed) => chased(seed));
		expect(after).toEqual(expect.arrayContaining(before));
		expect(after.length).toBeGreaterThan(before.length);
		expect(chased(after[0] ?? 0)?.at).toBe(ENDED + 8 + 15);
	});

	it("never one player up, before 25:00, with an inhibitor down, with every outer tower up or without a fight", () => {
		expect(goes(1)).toBe(0);
		expect(goes(4, THREE, { fought: gameSecond(26, 59) - 60 })).toBe(0);
		expect(goes(4, { top: 0, mid: 0, bot: 0 })).toBe(0);
		expect(goes(4, OUTERS)).toBeGreaterThan(0);
		for (const seed of seeds.slice(0, 200)) {
			const state = won(4, THREE, { seed });
			expect(closeGame(state, [])).toBeUndefined();
			const down = fellInhibitor(state.red, "mid", ENDED - 60, ENDED + 240);
			const opened = { ...state, red: { ...state.red, ...down } };
			expect(closed(opened)).toBeUndefined();
		}
	});
});

/** The first match in which blue goes for the nexus, or in which it does not. */
const first = (going: boolean, lead: number, towers: Record<Lane, number>) => {
	const seed = seeds.find(
		(each) => !!closed(won(lead, towers, { seed: each })) === going,
	);
	return won(lead, towers, { seed: seed ?? 0 });
};

describe("the way of the winner who ends the game (#2073)", () => {
	/** What he takes from the fight on, with every second it falls after its last death. */
	const way = (
		towers: Record<Lane, number>,
		over: Partial<MatchState> = {},
	) => {
		let state = { ...first(true, 3, towers), ...over };
		state = { ...state, window: closed(state) ?? null };
		const taken: [string, number | string | undefined, number][] = [];
		while (state.window) {
			const { events, window } = stepWindow(state, createRng(1));
			for (const event of events) {
				if (event.kind === "kill") continue;
				const at = gameSecond(state.minute, event.second);
				taken.push([event.kind, event.tier, at - ENDED]);
				expect(event.side).toBe("blue");
				expect(event.causes).toContainEqual({ key: "siegeThrough", points: 0 });
			}
			const { minute } = state;
			state = applyEvents(
				state,
				events.map((event) => ({ ...event, game: 1, minute })),
			);
			const start = gameSecond(minute + 1, 0);
			state = { ...state, window };
			if (window && window.at >= start)
				state = { ...state, minute: minute + 1 };
		}
		return { taken, state };
	};

	it("takes the lane furthest on and the nexus at the pros' seconds, though red is back in 40 s", () => {
		const { taken, state } = way({ top: 1, mid: 2, bot: 2 });
		expect(taken).toEqual([
			["tower", 3, 15],
			["inhibitor", undefined, 18],
			["tower", 4, 27],
			["tower", 4, 31],
			["nexus", undefined, 41],
		]);
		expect(state.winner).toBe("blue");
		expect(state.red.towers).toEqual({ top: 1, mid: 3, bot: 2 });
	});

	it("starts sooner at an inner tower and later at an inhibitor left alone", () => {
		expect(way(OUTERS).taken.map(([, , at]) => at)).toEqual([
			10, 22, 25, 34, 38, 48,
		]);
		const alone = way({ top: 2, mid: 2, bot: 3 }).taken;
		expect(alone[0]).toEqual(["inhibitor", undefined, 18]);
	});

	it("leaves a baron that is up", () => {
		const { objectives } = created();
		const { taken } = way(THREE, { objectives: { ...objectives, baron: 0 } });
		expect(taken.map(([kind]) => kind)).not.toContain("baron");
		expect(taken.at(-1)?.[0]).toBe("nexus");
	});
});

describe("the winner who does not go for the nexus (#2073)", () => {
	const window: ConversionWindow = {
		side: "blue",
		at: ENDED + 5,
		until: ENDED + 40,
		lead: 4,
		started: true,
	};
	const stays = lazy(() => ({ ...first(false, 4, THREE), window }));
	const at = ENDED + 5;

	it("does not end it in that window, not even once the inhibitor falls, but may take the base", () => {
		expect(windowReach(stays(), "blue", at)).toMatchObject({ closing: false });
		const { red } = stays();
		const fell = fellInhibitor(red, "mid", at, at + 300);
		const opened = { ...stays(), red: { ...red, ...fell } };
		expect(windowReach(opened, "blue", at + 1).closing).toBe(false);
		// One up neither: the pros' share of those is none.
		const one = { ...won(1, THREE), window: { ...window, lead: 1 } };
		expect(windowReach(one, "blue", at).closing).toBe(false);
	});

	it("after a fight before 25:00 or with an inhibitor down already, closes as it did", () => {
		const early = gameSecond(24, 10);
		const before = won(4, THREE, { fought: early, minute: 24 });
		expect(windowReach(before, "blue", early + 5).closing).toBe(true);
		const { red } = stays();
		const fell = fellInhibitor(red, "mid", ENDED - 60, ENDED + 240);
		const opened = { ...stays(), red: { ...red, ...fell } };
		expect(windowReach(opened, "blue", at).closing).toBe(true);
	});
});
