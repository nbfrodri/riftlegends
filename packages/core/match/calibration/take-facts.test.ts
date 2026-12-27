import type { MatchEvent, Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { matchSetup } from "../fixtures/setup";
import { createMatch } from "../state";
import {
	buffedFirstInhibitors,
	evenBuffedInhibitors,
} from "./buffed-inhibitors";
import {
	deathTimes,
	fightOutcomes,
	objectiveTimes,
	structureTakes,
} from "./takes";

// What K19–K22 and K35 read from the facts of a game, on facts built by hand.
const base = createMatch(matchSetup());
const { blue, red } = base.context;

type Kill = MatchEvent["kills"][number];

const kill = (victim: string, over: Partial<Kill> = {}): Kill => ({
	killer: "x",
	victim,
	assists: [],
	...over,
});

const event = (
	kind: MatchEvent["kind"],
	minute: number,
	second: number,
	side: "blue" | "red",
	kills: readonly Kill[] = [],
): MatchEvent => ({
	game: 1,
	minute,
	second,
	kind,
	...(kind === "tower" ? { tier: 1 } : {}),
	side,
	zone: "lane-mid",
	kills: [...kills],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
});

describe("objectiveTimes (K35)", () => {
	it("gives the second of the first dragon and baron, counting minutes from 1", () => {
		const times = objectiveTimes(base, [
			event("tower", 3, 0, "blue"),
			event("dragon", 6, 30, "red"),
			event("dragon", 9, 0, "blue"),
			event("baron", 21, 15, "blue"),
			event("baron", 29, 0, "red"),
		]);
		expect(times).toEqual({
			firstDragon: 330,
			firstBaron: 1215,
			barons: 2,
			sameTeamBaron: false,
			soul: false,
			elder: false,
		});
	});

	it("tells whether the second baron went to the team of the first, whoever takes the third (#2069)", () => {
		const same = (...sides: Side[]) =>
			objectiveTimes(
				base,
				sides.map((side, i) => event("baron", 21 + 7 * i, 0, side)),
			).sameTeamBaron;
		expect(same("red")).toBeNull();
		expect(same("red", "red")).toBe(true);
		expect(same("red", "blue", "red")).toBe(false);
	});

	it("gives null when none fell, and reads soul and elder", () => {
		expect(objectiveTimes(base, [])).toEqual({
			firstDragon: null,
			firstBaron: null,
			barons: 0,
			sameTeamBaron: null,
			soul: false,
			elder: false,
		});
		const drakes = (count: number) =>
			Array.from({ length: count }, () => "ocean" as const);
		const souls = (blueDragons: number, redDragons: number) =>
			objectiveTimes(
				{
					...base,
					blue: { ...base.blue, drakes: drakes(blueDragons) },
					red: { ...base.red, drakes: drakes(redDragons) },
				},
				[],
			).soul;
		expect(souls(4, 0)).toBe(true);
		expect(souls(0, 4)).toBe(true);
		expect(souls(3, 3)).toBe(false);
		expect(objectiveTimes(base, [event("elder", 35, 0, "red")]).elder).toBe(
			true,
		);
	});
});

describe("structureTakes (K19)", () => {
	it("counts the players up on each side when a baron, inhibitor or tower falls", () => {
		const takes = structureTakes(base, [
			// Fight at 20:00 (second 1,200): the red top is back at 1,240, the
			// red mid at 1,260 and the blue bot at 1,230.
			event("fight", 21, 0, "blue", [
				kill(red.players.top, { respawnAt: 1240 }),
				kill(red.players.mid, { respawnAt: 1260 }),
				kill(blue.players.bot, { respawnAt: 1230 }),
			]),
			event("baron", 21, 30, "blue"),
			event("dragon", 21, 35, "blue"),
			event("tower", 21, 40, "red"),
			event("inhibitor", 22, 0, "blue"),
		]);
		expect(takes).toEqual([
			// At 1,230 the blue bot is back, on its own second.
			{ kind: "baron", side: "blue", second: 1230, ours: 5, theirs: 3 },
			{ kind: "tower", tier: 1, side: "red", second: 1240, ours: 4, theirs: 5 },
			{ kind: "inhibitor", side: "blue", second: 1260, ours: 5, theirs: 5 },
		]);
	});

	it("counts a kill only from its own fact on", () => {
		const takes = structureTakes(base, [
			event("tower", 10, 0, "red"),
			event("fight", 10, 0, "blue", [
				kill(red.players.top, { respawnAt: 700 }),
			]),
			event("tower", 10, 1, "blue"),
			event("fight", 10, 2, "red", [kill(blue.players.top)]),
			event("tower", 10, 3, "blue"),
		]);
		expect(takes).toEqual([
			{ kind: "tower", tier: 1, side: "red", second: 540, ours: 5, theirs: 5 },
			{ kind: "tower", tier: 1, side: "blue", second: 541, ours: 5, theirs: 4 },
			// A kill without a respawn second leaves nobody down.
			{ kind: "tower", tier: 1, side: "blue", second: 543, ours: 5, theirs: 4 },
		]);
	});
});

describe("buffedFirstInhibitors (K19, #1951)", () => {
	const take = (
		kind: string,
		side: "blue" | "red",
		second: number,
		ours = 5,
		theirs = 5,
	) => ({ kind, side, second, ours, theirs });

	it("keeps each side's first inhibitor when it falls less than 180 s after its own baron (#1896)", () => {
		expect(
			buffedFirstInhibitors([
				take("baron", "blue", 1500),
				take("inhibitor", "blue", 1679, 5, 3),
				take("inhibitor", "blue", 1690, 5, 5),
				take("baron", "red", 2000),
				take("inhibitor", "red", 2100, 4, 5),
			]),
		).toEqual([2, -1]);
	});

	it("leaves out the rival's baron, one that fell later or too long before, and a side without inhibitors", () => {
		expect(
			buffedFirstInhibitors([
				take("baron", "red", 1500),
				take("inhibitor", "blue", 1600),
				take("baron", "blue", 1610),
				take("inhibitor", "blue", 1650),
			]),
		).toEqual([]);
		expect(
			buffedFirstInhibitors([
				take("baron", "blue", 1500),
				take("inhibitor", "blue", 1680),
			]),
		).toEqual([]);
	});

	it("measures the share at even numbers and how far it is from the pros', in squared standard errors", () => {
		const even = [take("baron", "blue", 1500), take("inhibitor", "blue", 1600)];
		const ahead = [
			take("baron", "blue", 1500),
			take("inhibitor", "blue", 1600, 5, 4),
		];
		// The pros': 362 of 1,065 (34.0 %).
		const near = evenBuffedInhibitors([
			...Array.from({ length: 34 }, () => ({ takes: even })),
			...Array.from({ length: 66 }, () => ({ takes: ahead })),
		]);
		expect(near.count).toBe(100);
		expect(near.share).toBeCloseTo(0.34);
		expect(near.pro).toBeCloseTo(362 / 1065);
		expect(near.squaredErrors).toBeLessThan(0.01);
		const far = evenBuffedInhibitors(
			Array.from({ length: 100 }, () => ({ takes: even })),
		);
		expect(far.squaredErrors).toBeGreaterThan(16);
	});
});

describe("fightOutcomes (K20, K21)", () => {
	const won = { ...base, winner: "blue" as const };

	it("groups deaths at most 15 s apart into one fight, won by the side that lost fewer", () => {
		const { fights } = fightOutcomes(won, [
			event("fight", 15, 0, "blue", [
				kill(red.players.top),
				kill(red.players.mid, { fightSecond: 15 }),
				kill(blue.players.top, { fightSecond: 10 }),
			]),
			// 15 s after the last death: the same fight.
			event("fight", 15, 30, "red", [kill(red.players.bot)]),
			event("fight", 16, 0, "red", [kill(blue.players.mid)]),
		]);
		expect(fights).toEqual([
			{ margin: 2, at: 870, converted: false, late: false, closed: false },
			// 30 s later: another fight, won by red.
			{ margin: 1, at: 900, converted: false, late: false, closed: false },
		]);
	});

	it("caps the margin at 3, and skips draws and kills of nobody's player", () => {
		const { fights } = fightOutcomes(won, [
			event(
				"fight",
				12,
				0,
				"blue",
				[
					red.players.top,
					red.players.jungle,
					red.players.mid,
					red.players.bot,
				].map((victim) => kill(victim)),
			),
			event("fight", 14, 0, "blue", [
				kill(red.players.top),
				kill(blue.players.top),
			]),
			event("fight", 16, 0, "blue", [kill("nobody"), kill("nobody")]),
			event("fight", 18, 0, "red", [
				kill(blue.players.top),
				kill(blue.players.mid),
			]),
		]);
		expect(fights.map((f) => [f.margin, f.at])).toEqual([
			[3, 660],
			[2, 1020],
		]);
	});

	it("converts a fight when its winner takes an objective within the next 60 s", () => {
		const fight = event("fight", 15, 0, "blue", [kill(red.players.top)]);
		const converted = (
			kind: MatchEvent["kind"],
			second: number,
			side = "blue",
		) =>
			fightOutcomes(won, [
				fight,
				event(kind, 15, second, side as "blue" | "red"),
			]).fights[0]?.converted;
		for (const kind of [
			"baron",
			"dragon",
			"elder",
			"herald",
			"tower",
			"inhibitor",
		] as const) {
			expect(converted(kind, 60), kind).toBe(true);
		}
		expect(converted("nexus", 30)).toBe(false);
		expect(converted("tower", 61)).toBe(false);
		expect(converted("tower", 0)).toBe(false);
		expect(converted("tower", 30, "red")).toBe(false);
	});

	it("marks a late fight from 25:00 with four or more dead, closed when its winner ends the game within 60 s", () => {
		const four = [
			red.players.top,
			red.players.jungle,
			red.players.mid,
			red.players.bot,
		].map((victim) => kill(victim));
		const late = (minute: number, kills: readonly Kill[], end: number) =>
			fightOutcomes(won, [
				event("fight", minute, 0, "blue", kills),
				event("nexus", minute, end, "blue"),
			]).fights[0];
		expect(late(26, four, 60)).toMatchObject({ late: true, closed: true });
		expect(late(26, four, 59 + 1)).toMatchObject({ closed: true });
		expect(late(26, four, 0)).toMatchObject({ late: true, closed: true });
		expect(late(25, four, 0)).toMatchObject({ late: false, closed: false });
		expect(late(26, four.slice(1), 0)).toMatchObject({
			late: false,
			closed: false,
		});
		const after = fightOutcomes(won, [
			event("fight", 26, 0, "blue", four),
			event("tower", 27, 1, "blue"),
		]).fights[0];
		expect(after).toMatchObject({ late: true, closed: false });
		const lost = fightOutcomes({ ...base, winner: "red" }, [
			event("fight", 26, 0, "blue", four),
		]).fights[0];
		expect(lost).toMatchObject({ late: true, closed: false });
	});

	it("counts the losers still down when the nexus falls", () => {
		const { deadAtEnd } = fightOutcomes(won, [
			event("fight", 30, 0, "blue", [
				kill(red.players.top, { respawnAt: 1800 }),
				kill(red.players.mid, { respawnAt: 1790 }),
				kill(red.players.mid, { respawnAt: 1830 }),
				kill(blue.players.top, { respawnAt: 1900 }),
				kill(red.players.bot),
			]),
			event("nexus", 31, 0, "blue"),
		]);
		// The nexus falls at 1,800: the mid is still down, the top just back.
		expect(deadAtEnd).toBe(1);
		expect(fightOutcomes(won, []).deadAtEnd).toBe(0);
	});
});

describe("deathTimes (K22)", () => {
	it("gives the seconds each victim stays down, from its own second in the fight", () => {
		expect(
			deathTimes([
				event("fight", 10, 20, "blue", [
					kill(red.players.top, { respawnAt: 600 }),
					kill(red.players.mid, { respawnAt: 640, fightSecond: 10 }),
					kill(red.players.bot),
				]),
			]),
		).toEqual([40, 70]);
	});
});
