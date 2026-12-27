import { describe, expect, it } from "vitest";
import pros from "../../content/real/pro-barons.json";
import pro from "../../content/real/pro-leads.json";
import { SCALE } from "../../math";
import { CONTEST_IDS } from "../../rng/scopes";
import { createRng } from "../../rng/streams";
import { matchSetup } from "../fixtures/setup";
import { gameSecond } from "../player-state";
import { VARIABLE } from "../schedule";
import { createMatch, type MatchState } from "../state";
import { aimsBaron, baronAlone } from "./baron-choice";
import { LATER_GOLD, PICK_SLOPE_GOT } from "./baron-gold";
import { stepWindow } from "./conversion";
import { edge } from "./edge";
import { goldLead } from "./gold";
import {
	type Objective,
	objectiveBonuses,
	objectiveContests,
} from "./objectives";

const at = gameSecond(28, 20);
const five = (gold: number) => [gold, gold, gold, gold, gold];

/** Minute 28 with a baron up, `taken` before it and blue `percent` ahead of the gold of both; `down` lost his top 20 s ago. */
function up(
	percent: number,
	{ taken = 0, down }: { taken?: number; down?: "blue" | "red" } = {},
): MatchState {
	const state = createMatch(matchSetup());
	const died = gameSecond(28, 0);
	const ahead = Number((100 * percent).toFixed());
	const side = (team: "blue" | "red", gold: number) => ({
		...state[team],
		paid: five(gold),
		players:
			team === down
				? {
						...state[team].players,
						top: {
							...state[team].players.top,
							diedAt: died,
							respawnAt: died + 40,
						},
					}
				: state[team].players,
	});
	return {
		...state,
		minute: 28,
		blue: { ...side("blue", 10_000 + ahead), barons: taken },
		red: side("red", 10_000 - ahead),
		objectives: { ...state.objectives, baron: 0 },
	};
}

describe("going for the baron after picking off a rival, by the gold (#2069)", () => {
	/** The chance after blue picks off red's top, blue `percent` ahead. */
	const goes = (percent: number, taken = 0) =>
		baronAlone(up(percent, { taken, down: "red" }), at);

	it.each([
		["first", 0],
		["later", 1],
	] as const)(
		"with the %s baron, each 1 %% ahead multiplies it as with the pros",
		(order, taken) => {
			const { perPercentBp } = pros.gold.picked[order];
			// The lead that counts as 4 points once what the simulation gets is out.
			const four = (4 * PICK_SLOPE_GOT[order]) / SCALE;
			const ratio = goes(four, taken) / goes(0, taken);
			expect(ratio).toBeCloseTo((perPercentBp / SCALE) ** 4, 2);
			expect(goes(-four, taken) * ratio).toBeCloseTo(goes(0, taken), -1);
		},
	);

	it("4 % ahead when they go, it is nearly twice as often with the first one and a seventh more with a later one", () => {
		// More than the pros' 1.7 with the first: theirs is the gold of the last
		// five-minute mark, and the simulation's of the moment.
		const more = (taken: number) => goes(4, taken) / goes(0, taken);
		expect(more(0)).toBeGreaterThan(1.8);
		expect(more(0)).toBeLessThan(2);
		expect(more(1)).toBeGreaterThan(1.11);
		expect(more(1)).toBeLessThan(1.17);
	});

	it("the first one depends on the gold much more than a later one", () => {
		const ratio = (taken: number) => goes(5, taken) / goes(-5, taken);
		expect(ratio(0)).toBeGreaterThan(2 * ratio(1));
	});

	it("is the gold of who picked him off that counts, not blue's", () => {
		const red = (percent: number) =>
			baronAlone(up(percent, { down: "blue" }), at);
		expect(red(-5)).toBe(goes(5));
		expect(red(5)).toBe(goes(-5));
	});

	it("is still a chance with all the gold on one side", () => {
		// The most there is, but that it was not the jungler who fell (#2073).
		expect(goes(100)).toBe(pro.baronAfterPick.restBp);
		expect(goes(-100)).toBeGreaterThanOrEqual(0);
		expect(goes(-100)).toBeLessThan(goes(-5));
	});

	it("nobody picked off, the gold does not change how often it is contested", () => {
		for (const taken of [0, 1])
			expect(baronAlone(up(8, { taken }), at)).toBe(
				baronAlone(up(0, { taken }), at),
			);
	});

	it("says that their gold invited them, with a mark of no points, only when they were ahead", () => {
		const barons = (percent: number, down?: "blue" | "red") =>
			Array.from({ length: 300 }, (_, seed) => {
				const state = up(percent, down ? { down } : {});
				return objectiveContests(VARIABLE)
					.filter(({ id }) => id === CONTEST_IDS.baron)
					.flatMap((contest) =>
						contest.resolve(
							{ ...state, context: { ...state.context, seed } },
							createRng(seed),
							20,
						),
					);
			}).flat();
		const marks = (events: ReturnType<typeof barons>) =>
			events.map(({ side, steal, causes }) => {
				const mark = causes.find(({ key }) => key === "pickGold");
				expect(mark?.points ?? 0).toBe(0);
				return { own: side === "blue" && !steal, told: mark !== undefined };
			});
		const ahead = marks(barons(6, "red"));
		expect(ahead.length).toBeGreaterThan(100);
		expect(ahead.every(({ own, told }) => told === own)).toBe(true);
		expect(marks(barons(-6, "red")).some(({ told }) => told)).toBe(false);
		expect(marks(barons(6)).some(({ told }) => told)).toBe(false);
	});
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

	it("says that their gold invited them, with a mark of no points, only with the first one and when they were ahead", () => {
		/** The marks of the barons that blue, already at the pit, takes. */
		const told = (percent: number, taken = 0) => {
			const window = {
				side: "blue" as const,
				at,
				until: at + 30,
				lead: 2,
				started: true,
				pit: true,
			};
			const state = { ...won(percent, taken), window };
			const barons = Array.from({ length: 40 }, (_, seed) =>
				stepWindow(state, createRng(seed)),
			)
				.flatMap(({ events }) => events)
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
		expect(told(6)).toBe(1);
		expect(told(-6)).toBe(0);
		expect(told(6, 1)).toBe(0);
	});

	it("a later one is taken by whoever won, rich or not", () => {
		expect(goes(won(10, 1))).toBe(goes(won(-10, 1)));
	});
});

describe("going for the baron after picking off the jungler (#2073)", () => {
	/** The chance 20 s after blue picks off that player of red with level gold. */
	const goes = (role: "top" | "jungle", taken = 0) => {
		const died = gameSecond(28, 0);
		const state = up(0, { taken });
		const { players } = state.red;
		const dead = { ...players[role], diedAt: died, respawnAt: died + 40 };
		const red = { ...state.red, players: { ...players, [role]: dead } };
		return baronAlone({ ...state, red }, at);
	};

	it("is as much more often as with the pros, with the first one and a later one", () => {
		const { restBp, junglerBp } = pro.baronAfterPick;
		for (const taken of [0, 1])
			expect(goes("jungle", taken) / goes("top", taken)).toBeCloseTo(
				junglerBp / SCALE,
				1,
			);
		// The rate of any pick holds: less often after the others.
		expect(restBp).toBeLessThan(SCALE);
	});

	it("says so with a mark of no points, and not after picking off another", () => {
		const told = (role: "top" | "jungle") => {
			const died = gameSecond(28, 0);
			const state = up(0);
			const { players } = state.red;
			const dead = { ...players[role], diedAt: died, respawnAt: died + 40 };
			const red = { ...state.red, players: { ...players, [role]: dead } };
			const [baron] = objectiveContests(VARIABLE).filter(
				({ id }) => id === CONTEST_IDS.baron,
			);
			const taken = Array.from({ length: 300 }, (_, seed) =>
				baron?.resolve({ ...state, red }, createRng(seed), 20),
			)
				.flatMap((events) => events ?? [])
				.filter(({ side, steal }) => side === "blue" && !steal);
			expect(taken.length).toBeGreaterThan(20);
			const marked = taken.filter(({ causes }) =>
				causes.some(({ key, points }) => key === "junglerDown" && points === 0),
			);
			return marked.length / taken.length;
		};
		expect(told("jungle")).toBe(1);
		expect(told("top")).toBe(0);
	});

	it("the picker's own jungler down changes nothing", () => {
		const state = up(0, { down: "red" });
		const { players } = state.blue;
		const jungle = { ...players.jungle, diedAt: 900, respawnAt: at + 20 };
		const blue = { ...state.blue, players: { ...players, jungle } };
		const back = { ...state, blue };
		const top = { ...players.top, diedAt: 900, respawnAt: at + 20 };
		const other = { ...state.blue, players: { ...players, top } };
		expect(baronAlone(back, at)).toBe(
			baronAlone({ ...state, blue: other }, at),
		);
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
