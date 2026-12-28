import { describe, expect, it } from "vitest";
import { SCALE } from "../../math";
import { createRng } from "../../rng/streams";
import { matchSetup } from "../fixtures/setup";
import { gameSecond } from "../player-state";
import { createMatch, type MatchState } from "../state";
import { aimsBaron, baronAlone } from "./baron-choice";
import { LATER_GOLD } from "./baron-gold";
import { stepWindow } from "./conversion";
import { edge } from "./edge";
import { goldLead } from "./gold";
import { type Objective, objectiveBonuses } from "./objectives";

const at = gameSecond(28, 20);
const five = (gold: number) => [gold, gold, gold, gold, gold];

/** Minute 28 with a baron up, `taken` before it and blue `percent` ahead of the gold of both. */
function up(
	percent: number,
	{ taken = 0 }: { taken?: number } = {},
): MatchState {
	const state = createMatch(matchSetup());
	const ahead = Number((100 * percent).toFixed());
	const side = (team: "blue" | "red", gold: number) => ({
		...state[team],
		paid: five(gold),
	});
	return {
		...state,
		minute: 28,
		blue: { ...side("blue", 10_000 + ahead), barons: taken },
		red: side("red", 10_000 - ahead),
		objectives: { ...state.objectives, baron: 0 },
	};
}

it("nobody picked off, the gold does not change how often a baron is contested (#2069)", () => {
	for (const taken of [0, 1])
		expect(baronAlone(up(8, { taken }), at)).toBe(
			baronAlone(up(0, { taken }), at),
		);
});

describe("going for the baron after a won fight, by the gold (#2073)", () => {
	const fought = gameSecond(28, 0);
	/** Blue has won a fight at 27:00 that left red's top and jungler down, `percent` ahead. */
	const won = (percent: number, taken = 0, side: "blue" | "red" = "blue") => {
		const rival = side === "blue" ? "red" : "blue";
		const state = up(side === "blue" ? percent : -percent, { taken });
		const dead = { diedAt: fought, respawnAt: fought + 60 };
		const { players } = state[rival];
		return {
			...state,
			fought,
			[rival]: {
				...state[rival],
				players: {
					...players,
					top: { ...players.top, ...dead },
					jungle: { ...players.jungle, ...dead },
				},
			},
		};
	};
	const goes = (state: MatchState, side: "blue" | "red" = "blue") =>
		Array.from({ length: 4000 }, (_, seed) =>
			aimsBaron({ ...state, context: { ...state.context, seed } }, side, at),
		).filter(Boolean).length / 4000;

	it("the richer its winner, the more often he goes for the first one", () => {
		const shares = [-6, 0, 6].map((percent) => goes(won(percent)));
		const [behind = 0, level = 0, ahead = 0] = shares;
		expect(level).toBeGreaterThan(behind + 0.05);
		expect(ahead).toBeGreaterThan(level + 0.05);
		expect(ahead).toBeLessThan(1);
		// It is the winner's gold, not blue's.
		expect(goes(won(6, 0, "red"), "red")).toBeCloseTo(ahead, 1);
	});

	/** Blue, two up, in the window of the fight it won. */
	const pressing = (state: MatchState, over = {}): MatchState => ({
		...state,
		window: {
			side: "blue",
			at,
			until: at + 40,
			lead: 2,
			started: true,
			...over,
		},
	});
	const step = (state: MatchState, seed: number) =>
		stepWindow(
			{ ...state, context: { ...state.context, seed } },
			createRng(seed),
		);

	it("says that their gold invited them, with a mark of no points, only with the first one and when they were ahead as they chose", () => {
		/** The marks of the barons blue goes for `percent` ahead, and `later` so as they fall. */
		const told = (percent: number, later: number, taken = 0) => {
			const chosen = pressing(won(percent, taken));
			const falls = won(later, taken);
			const barons = Array.from({ length: 400 }, (_, seed) => {
				const { window } = step(chosen, seed);
				if (!window?.pit) return [];
				return step({ ...falls, window }, seed).events;
			})
				.flat()
				.filter(({ kind, side, steal }) => {
					expect(kind).toBe("baron");
					return side === "blue" && !steal;
				});
			expect(barons.length).toBeGreaterThan(10);
			const marks = barons.map(({ causes }) =>
				causes.find(({ key }) => key === "fightGold"),
			);
			for (const mark of marks) expect(mark?.points ?? 0).toBe(0);
			return marks.filter(Boolean).length / marks.length;
		};
		expect(told(6, -6)).toBe(1);
		expect(told(-6, 6)).toBe(0);
		expect(told(6, 6, 1)).toBe(0);
	});

	it("who leaves it at first does not come back for it, whatever gold he makes on the way", () => {
		let left = 0;
		const chosen = pressing(won(-10));
		const richer = won(10);
		for (let seed = 0; seed < 600; seed++) {
			const { window } = step(chosen, seed);
			if (!window || window.pit) continue;
			left++;
			const next = { ...richer, window: { ...window, at: at + 2 } };
			expect(step(next, seed).window?.pit).toBeUndefined();
		}
		expect(left).toBeGreaterThan(50);
	});

	it("a later one is taken by whoever won, rich or not", () => {
		expect(goes(won(10, 1))).toBe(goes(won(-10, 1)));
	});
});

describe("the gold in the contest of a later baron (#2069)", () => {
	const contest = (kind: Objective, state: MatchState) =>
		edge(state, "objective", objectiveBonuses(state, kind, at), undefined, at);
	const goldOf = (kind: Objective, state: MatchState) =>
		contest(kind, state)
			.causes.filter(({ key }) => key === "gold")
			.map(({ points }) => points);

	it("weighs what the pros' slope asks for, told as one cause, and in the rest what any objective does", () => {
		for (const percent of [-6, 3]) {
			const usual = (state: MatchState) =>
				goldLead(
					state.blue.paid,
					state.red.paid,
					state.context.rules,
					"objective",
				);
			const first = up(percent);
			const later = up(percent, { taken: 1 });
			expect(goldOf("baron", first)).toEqual([usual(first)]);
			expect(goldOf("dragon", later)).toEqual([usual(later)]);
			expect(goldOf("elder", later)).toEqual([usual(later)]);
			const [points = 0, ...others] = goldOf("baron", later);
			expect(others).toEqual([]);
			expect(points / usual(later)).toBeCloseTo(LATER_GOLD / SCALE, 3);
		}
		expect(LATER_GOLD).toBeGreaterThan(SCALE);
	});

	it("5 % ahead of an equal rival, who takes seven of ten first ones takes nearly every later one", () => {
		const takes = (taken: number) =>
			contest("baron", up(5, { taken })).blue / SCALE;
		expect(takes(0)).toBeCloseTo(0.7, 1);
		expect(takes(1)).toBeGreaterThan(0.95);
	});

	it("makes the richer side take it more often, alike for both sides", () => {
		const blue = (percent: number, taken: number) =>
			contest("baron", up(percent, { taken })).blue;
		expect(blue(5, 1)).toBeGreaterThan(blue(5, 0));
		expect(blue(-5, 1)).toBeLessThan(blue(-5, 0));
		expect(blue(0, 1)).toBe(blue(0, 0));
	});
});
