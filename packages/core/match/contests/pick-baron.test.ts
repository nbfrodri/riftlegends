import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import pros from "../../content/real/pro-leads.json";
import { SCALE } from "../../math";
import { createRng } from "../../rng/streams";
import { lazy } from "../../test/lazy";
import { gap } from "../calibration/band-math";
import { withChoices } from "../choices";
import type { ConversionWindow } from "../conversion-window";
import { matchSetup } from "../fixtures/setup";
import { MATCH_CONTESTS, playMinute } from "../loop";
import { gameSecond } from "../player-state";
import { createMatch, type MatchState } from "../state";
import { UNGUARDED } from "./baron-marks";
import type { Contest, ContestEvent } from "./contest";
import { stepWindow } from "./conversion";
import { PICK_GOT, pickBaron, pickChance } from "./pick-baron";

// One choice of the baron per lone kill (#2073).

const picks = pros.baronAfterPick;
const created = lazy(() => createMatch(matchSetup()));
const five = (gold: number) => [gold, gold, gold, gold, gold];
const died = gameSecond(28, 10);

/** Side, role, second of the death and of the return. */
type Death = readonly [Side, Role, number, number];
const top: Death = ["red", "top", died, died + 40];

interface Given {
	minute?: number;
	taken?: number;
	percent?: number;
	deaths?: readonly Death[];
	over?: Partial<MatchState>;
}

/** A minute with a baron up, `taken` before it, blue `percent` ahead of the gold of both and red's top just picked off. */
function given({
	minute = 28,
	taken = 0,
	percent = 0,
	deaths = [top],
	over,
}: Given = {}): MatchState {
	const state = created();
	const ahead = Number((100 * percent).toFixed());
	const golds = { blue: five(10_000 + ahead), red: five(10_000 - ahead) };
	const side = (team: Side) => {
		const players = { ...state[team].players };
		for (const [of, role, diedAt, respawnAt] of deaths)
			if (of === team) players[role] = { ...players[role], diedAt, respawnAt };
		return { ...state[team], paid: golds[team], players };
	};
	return {
		...state,
		minute,
		blue: { ...side("blue"), barons: taken },
		red: side("red"),
		goldMark: golds,
		objectives: { ...state.objectives, baron: 0 },
		...over,
	};
}
const seeded = (state: MatchState, seed: number): MatchState => ({
	...state,
	context: { ...state.context, seed },
});

/** The kill that has just been told, `seconds` after 28:10. */
const kill = (state: MatchState, seconds = 0, side: Side = "blue") => {
	const { players } = state.context[side];
	const victim = state.context[side === "blue" ? "red" : "blue"].players.top;
	return {
		kind: "kill",
		minute: 28,
		second: 10 + seconds,
		side,
		kills: [{ killer: players.mid, victim, assists: [] }],
	} as unknown as MatchEvent;
};
const chooses = (state: MatchState, seed: number, events = [kill(state)]) =>
	pickBaron(withChoices(seeded(state, seed), events), events);
const seeds = (n: number) => Array.from({ length: n }, (_, seed) => seed);

/** The odds of a share, or of a chance once what the simulation gets of it is out. */
const oddsOf = (share: number) => share / (1 - share);
const odds = (given: Given & { at?: number }, side: Side = "blue") => {
	const { at = died, ...rest } = given;
	const state = { taken: 0, ...rest };
	const got = PICK_GOT[state.taken ? "later" : "first"];
	return oddsOf(
		((pickChance(givenState(state), side, at) / SCALE) * got) / SCALE,
	);
};
const givenState = (from: Given) => given(from);

describe("whether the side that picks off a rival goes for the baron (#2073)", () => {
	it("with level gold and his jungler up, as often as the pros in that span, over what the simulation gets", () => {
		for (const [order, taken, starts] of [
			["first", 0, [20, 21, 24, 25, 30]],
			["later", 1, [28, 30]],
		] as const) {
			const level = picks.gold[order].levelBp / SCALE;
			for (const [span, from] of starts.entries()) {
				const [n = 0, kills = 1] = picks[order][span] ?? [];
				const share = odds({ taken, at: from * 60, deaths: [] });
				expect(share, `${order} ${span}`).toBeCloseTo(
					level * oddsOf(n / kills),
					2,
				);
			}
		}
	});

	it("each 1 % of gold multiplies its odds as with the pros, whichever side it is", () => {
		for (const [order, taken] of [
			["first", 0],
			["later", 1],
		] as const) {
			const four = (picks.gold[order].perPercentBp / SCALE) ** 4;
			const level = odds({ taken });
			expect(odds({ taken, percent: 4 }) / level).toBeCloseTo(four, 1);
			expect(level / odds({ taken, percent: -4 })).toBeCloseTo(four, 1);
			expect(odds({ taken, percent: -4 }, "red")).toBeCloseTo(
				odds({ taken, percent: 4 }),
				5,
			);
		}
	});

	it("reads the gold of the last five-minute mark, as the pros' is counted: what came since changes nothing (#1301)", () => {
		const level = given();
		const richer = { ...level.blue, paid: five(12_000) };
		expect(pickChance({ ...level, blue: richer }, "blue", died)).toBe(
			pickChance(level, "blue", died),
		);
	});

	it("the mark is the gold of both at the last minute that is a multiple of five (#1301)", () => {
		let state = created();
		let mark = state.goldMark;
		expect(mark).toEqual({ blue: five(0), red: five(0) });
		for (let minute = 1; minute <= 16; minute++) {
			state = playMinute(state, MATCH_CONTESTS).state;
			if (minute % 5 === 0)
				mark = { blue: state.blue.paid, red: state.red.paid };
			expect(state.goldMark).toEqual(mark);
		}
	});

	it("three times the odds with the rival's jungler dead, and its own dead changes nothing", () => {
		const jungler = (side: Side): Death => [side, "jungle", died, died + 40];
		for (const taken of [0, 1]) {
			const level = odds({ taken });
			const times = odds({ taken, deaths: [jungler("red")] }) / level;
			expect(times).toBeCloseTo(picks.junglerBp / SCALE, 0);
			expect(odds({ taken, deaths: [jungler("blue")] })).toBe(level);
		}
	});

	it("is still a chance with all the gold on one side", () => {
		for (const percent of [-100, 100]) {
			const chance = pickChance(given({ percent, taken: 1 }), "blue", died);
			expect(chance).toBeGreaterThanOrEqual(0);
			expect(chance).toBeLessThanOrEqual(SCALE);
		}
	});
});

describe("the choice of the baron after a lone kill (#2073)", () => {
	const rich = { percent: 6, taken: 1 };

	it("is made as he falls, with that chance, and the side is at the pit when the pros take it", () => {
		const state = given(rich);
		const windows = seeds(4000).flatMap((seed) => chooses(state, seed) ?? []);
		expect(
			gap(windows.length / 4000, pickChance(state, "blue", died) / SCALE),
		).toBeLessThan(0.03);
		expect(windows[0]).toMatchObject({
			side: "blue",
			pit: true,
			started: true,
			picked: true,
		});
		const all = picks.seconds.reduce((sum, n) => sum + n, 0);
		for (const [part, n] of picks.seconds.entries()) {
			const own = windows.filter(
				({ at }) => at > died + 10 * part && at <= died + 10 * (part + 1),
			);
			expect(gap(own.length / windows.length, n / all)).toBeLessThan(0.04);
		}
	});

	it("is one for each kill: the same whatever else the minute holds", () => {
		const state = given(rich);
		const answers = seeds(200).map((seed) => chooses(state, seed));
		expect(new Set(answers.map(Boolean))).toEqual(new Set([true, false]));
		const last = { ...state, minute: 29 };
		expect(seeds(200).map((seed) => chooses(last, seed))).toEqual(answers);
	});

	const goes = (state: MatchState, events?: MatchEvent[]) =>
		seeds(300).some((seed) => chooses(state, seed, events));

	it("nobody goes without a baron, with nobody more up or after two deaths", () => {
		expect(goes(given(rich))).toBe(true);
		const { objectives } = created();
		const none = { objectives: { ...objectives, baron: died + 1 } };
		expect(goes(given({ ...rich, over: none }))).toBe(false);
		const own: Death = ["blue", "mid", died - 30, died + 20];
		expect(goes(given({ ...rich, deaths: [own, top] }))).toBe(false);
		const mid: Death = ["red", "mid", died - 5, died + 40];
		expect(goes(given({ ...rich, deaths: [mid, top] }))).toBe(false);
		expect(goes(given(rich), [])).toBe(false);
	});

	it("in the minute after a team fight its winner has already chosen", () => {
		const after = (seconds: number, over: Partial<MatchState> = {}) => {
			const fought = died - seconds;
			const choices = [{ side: "red" as const, at: fought, team: true }];
			return goes(given({ ...rich, over: { fought, choices, ...over } }));
		};
		expect(after(60)).toBe(false);
		expect(after(61)).toBe(true);
		// A fight nobody won, or that left nobody more up, chose nothing.
		expect(after(55, { choices: [] })).toBe(true);
	});

	it("the last kill is the one that chooses: the window of the one before it is over, whether they go again or not", () => {
		const first = { side: "blue" as const, at: died - 54, team: false };
		const window: ConversionWindow = {
			side: "blue",
			at: died + 2,
			until: died + 2,
			lead: 1,
			started: true,
			pit: true,
			picked: true,
			baron: { goes: true, why: [UNGUARDED] },
		};
		const over = { choices: [first], window };
		const answers = seeds(300).map((seed) =>
			chooses(given({ ...rich, over }), seed),
		);
		expect(answers.some((each) => each === null)).toBe(true);
		const again = answers.flatMap((each) => each ?? []);
		expect(again.length).toBeGreaterThan(0);
		for (const { at, baron } of again) {
			expect(at).toBeGreaterThan(died);
			expect(baron?.why.map(({ key }) => key)).toEqual([
				"afterPick",
				"pickGold",
			]);
		}
		// The rival killing one back, level then, changes nothing.
		const back: Death = ["blue", "mid", died + 30, died + 60];
		const state = given({ ...rich, deaths: [top, back], over });
		const level = seeds(100).map((seed) =>
			chooses(state, seed, [kill(state, 30, "red")]),
		);
		for (const each of level) expect(each).toEqual(window);
	});

	it("who went for it turns back if the kill ends in a fight nobody wins: nobody chose then", () => {
		const choices = [{ side: "blue" as const, at: died, team: false }];
		const window: ConversionWindow = {
			side: "blue",
			at: died + 30,
			until: died + 30,
			lead: 1,
			started: true,
			pit: true,
			picked: true,
			baron: { goes: true, why: [] },
		};
		const after = (seconds: number) => {
			const back: Death = ["blue", "mid", died + seconds, died + 60];
			const over = { choices, window };
			const state = given({ ...rich, deaths: [top, back], over });
			return chooses(state, 1, [kill(state, seconds, "red")]);
		};
		expect(after(10)).toBeNull();
		// 16 s later it is another kill, which leaves them level: the choice stands.
		expect(after(16)).toEqual(window);
	});

	it("a siege that ends the game goes on, and a fight's window over a minute old leaves the baron if they do not go", () => {
		const own = { side: "blue" as const, at: died + 4, until: died + 40 };
		const started = { ...own, lead: 1, started: true };
		const after = (window: ConversionWindow) =>
			seeds(100).map((seed) =>
				chooses(given({ ...rich, over: { window } }), seed),
			);
		const through = { ...started, through: true };
		for (const each of after(through)) expect(each).toEqual(through);
		const stays = after(started).filter((each) => !each?.picked);
		expect(stays.length).toBeGreaterThan(0);
		for (const each of stays)
			expect(each).toEqual({ ...started, baron: { goes: false, why: [] } });
	});
});

describe("the baron they go for after a lone kill (#2073)", () => {
	const at = died + 30;
	const going = (from: Given = {}) =>
		given({
			...from,
			over: {
				window: {
					side: "blue",
					at,
					until: at,
					lead: 1,
					started: true,
					pit: true,
					picked: true,
				},
				...from.over,
			},
		});
	const falls = (state: MatchState, n = 300) =>
		seeds(n).flatMap((seed) => {
			const { events, window } = stepWindow(
				seeded(state, seed),
				createRng(seed),
			);
			expect(window).toBeNull();
			return events;
		});

	it("falls at that second, to them more often than to the rival, level again by then or not", () => {
		const back: Death = ["red", "top", died, died + 5];
		for (const deaths of [[top], [back]]) {
			const events = falls(going({ deaths }));
			expect(events).toHaveLength(300);
			for (const { kind, second } of events)
				expect([kind, second]).toEqual(["baron", 40]);
			const theirs = events.filter(({ side }) => side === "blue").length;
			expect(theirs).toBeLessThan(300);
			if (deaths[0] === top) expect(theirs).toBeGreaterThan(150);
		}
	});

	it("is nobody's if it is already gone", () => {
		const { objectives } = created();
		const over = { objectives: { ...objectives, baron: at + 1 } };
		expect(falls(going({ over }), 5)).toEqual([]);
	});

	it("says why they went, with marks of no points, only for them and as it was when they chose", () => {
		const jungler: Death = ["red", "jungle", died, died + 5];
		const told = (from: Given) => {
			const state = given(from);
			const events = seeds(1500).flatMap((seed) => {
				const window = chooses(state, seed);
				if (!window) return [];
				// By then the gold has turned and the dead are back.
				const later = given({ percent: -(from.percent ?? 0), deaths: [] });
				return stepWindow(seeded({ ...later, window }, seed), createRng(seed))
					.events;
			});
			const keys = (own: ContestEvent[]) => [
				...new Set(
					own.flatMap(({ causes }) =>
						causes
							.filter(({ points }) => points === 0)
							.map(({ key }) => key)
							.filter((key) =>
								["afterPick", "pickGold", "junglerDown"].includes(key),
							),
					),
				),
			];
			const theirs = ({ side, steal }: ContestEvent) =>
				side === "blue" && !steal;
			const own = events.filter(theirs);
			expect(own.length).toBeGreaterThan(20);
			expect(keys(events.filter((e) => !theirs(e)))).toEqual([]);
			return keys(own).sort();
		};
		expect(told({ percent: -3 })).toEqual(["afterPick"]);
		expect(told({ percent: 3 })).toEqual(["afterPick", "pickGold"]);
		expect(told({ percent: -3, deaths: [jungler] })).toEqual([
			"afterPick",
			"junglerDown",
		]);
	});

	it("comes after the kill of a game, in its minute or in the next one", () => {
		// The jungler falls at 28:40, and nothing else happens.
		const pick: Contest = {
			id: 1,
			due: ({ minute }) => minute === 28,
			window: () => [40, 41],
			resolve: (state) => [
				{
					kind: "kill",
					side: "blue",
					zone: "river",
					second: 40,
					kills: [
						{
							killer: state.context.blue.players.mid,
							victim: state.context.red.players.jungle,
							assists: [],
							respawnAt: gameSecond(29, 30),
						},
					],
					gold: { blue: 300, red: 0 },
					chance: 5000,
					causes: [],
				} as unknown as ContestEvent,
			],
		};
		const barons = seeds(150).flatMap((seed) => {
			const start = seeded(given({ minute: 27, deaths: [] }), seed);
			const first = playMinute(start, [pick]);
			const next = playMinute(first.state, [pick]);
			const third = playMinute(next.state, [pick]);
			expect(third.events).toEqual([]);
			return [...first.events, ...next.events]
				.filter(({ kind }) => kind === "baron")
				.map((e) => gameSecond(e.minute, e.second) - gameSecond(28, 40));
		});
		expect(barons.length).toBeGreaterThan(30);
		expect(barons.length).toBeLessThan(150);
		for (const after of barons) {
			expect(after).toBeGreaterThan(0);
			expect(after).toBeLessThanOrEqual(60);
		}
		expect(barons.some((after) => after < 20)).toBe(true);
	});
});
