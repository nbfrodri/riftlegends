import type { CareerOverview, ScheduleView } from "@rift-legends/contracts";
import { describe, expect, test } from "vitest";
import {
	comeback,
	followsEvents,
	homeEvent,
} from "../src/renderer/careers/home/home-event";
import type { SeasonOverview } from "../src/renderer/competition/season";

// Which event the career's home shows while the user's team is out of it
// (#2241): the one in play, then its champion, and the team's own series as
// soon as it is less than a week away.

type Slot = ScheduleView[number];
type Stage = SeasonOverview["competitions"][number]["stages"][number];
type Next = NonNullable<CareerOverview["next"]>;

const ME = "me";
const leagues: Record<string, string> = {
	[ME]: "LEC",
	g2: "LEC",
	fnc: "LEC",
	t1: "LCK",
	gen: "LCK",
	blg: "LPL",
};

const stage = (
	id: string,
	play: Stage["play"],
	status: Stage["status"],
	split?: "winter" | "spring" | "summer",
): Stage => ({
	stage: id,
	play,
	status,
	...(split && { name: { split, stage: "playoffs" as const } }),
	startDay: 0,
	endDay: 0,
});

const competition = (id: string, stages: Stage[]) => ({
	id,
	status: "live" as const,
	stages,
	draws: [],
});

type Status = Stage["status"];
const season = ({
	winter = "finished",
	stand = "pending",
	spring = "pending",
	worlds = "pending",
}: Partial<
	Record<"winter" | "stand" | "spring" | "worlds", Status>
> = {}): SeasonOverview => ({
	year: 2026,
	day: 0,
	competitions: [
		competition("LEC", [
			stage("versus", "roundRobin", "finished", "winter"),
			stage("versus-playoffs", "doubleElim", winter, "winter"),
			stage("spring", "roundRobin", spring, "spring"),
		]),
		competition("LCK", [stage("cup", "singleElim", "live", "winter")]),
		competition("first-stand", [stage("knockout", "singleElim", stand)]),
		competition("worlds", [
			stage("swiss", "swiss", worlds),
			stage("knockout", "singleElim", "pending"),
		]),
	],
});

const slot = (
	competition: string,
	stage: string,
	day: number,
	teams: Slot["teams"],
	more: Partial<Slot> = {},
) =>
	({
		id: `${competition}-${stage}-${day}-${teams.join()}`,
		competition,
		stage,
		day,
		teams,
		status: "ready",
		order: { index: 1, count: 1 },
		...more,
	}) as Slot;
const played = (...args: Parameters<typeof slot>) =>
	slot(args[0], args[1], args[2], args[3], {
		status: "played",
		winner: args[3][0] as string,
		score: [2, 0],
		...args[4],
	});
const playoffs = (...args: [number, Slot["teams"], Partial<Slot>?]) =>
	slot("LEC", "versus-playoffs", ...args);

const next = (day: number, more: Partial<Next> = {}) =>
	({
		series: "mine",
		competition: "LEC",
		stage: "spring",
		day,
		fearless: "hard",
		opponent: "fnc",
		...more,
	}) as Next;

const shown = ({
	day = 50,
	next = null,
	recent = [],
	...more
}: {
	day?: number;
	next?: Next | null;
	recent?: { day: number }[];
	season?: SeasonOverview;
	slots: Slot[];
	ahead?: { competition: string; stage: string }[];
}) =>
	homeEvent({
		home: { team: ME, day, next, recent: recent as CareerOverview["recent"] },
		season: season({ winter: "live" }),
		league: "LEC",
		leagueOf: (team) => leagues[team],
		ahead: [],
		...more,
	});

describe("when the home looks for an event", () => {
	const home = (day: number | null, series: Next | null, sacked = false) => ({
		day,
		next: series,
		...(sacked && { sacked: { season: 2026, reason: "grave" as const } }),
	});

	test("not with a series of the team in less than a week", () => {
		expect(followsEvents(home(50, next(56)))).toBe(false);
		expect(followsEvents(home(50, next(57)))).toBe(true);
		expect(followsEvents(home(50, null))).toBe(true);
	});

	test("not once the season is over, nor without a club", () => {
		expect(followsEvents(home(null, null))).toBe(false);
		expect(followsEvents(home(50, null, true))).toBe(false);
	});
});

describe("the event in play", () => {
	test("is the league's playoffs, for a team knocked out or that never got in", () => {
		const slots = [
			played("LEC", "versus-playoffs", 45, ["g2", ME]),
			playoffs(52, ["g2", "fnc"]),
		];
		expect(shown({ slots, recent: [{ day: 45 }] })?.slot).toBe(slots[1]);
		const without = [
			played("LEC", "versus-playoffs", 45, ["g2", "fnc"]),
			playoffs(52, ["g2", "fnc"]),
		];
		expect(shown({ slots: without, next: next(90) })?.slot).toBe(without[1]);
	});

	test("is not one the team is still in, though it waits for a rival", () => {
		const slots = [playoffs(52, ["g2", "fnc"])];
		const ahead = [{ competition: "LEC", stage: "versus-playoffs" }];
		expect(shown({ slots, ahead, next: next(90) })).toBeUndefined();
	});

	test("counts another split of the league as another event", () => {
		const slots = [playoffs(52, ["g2", "fnc"])];
		const ahead = [{ competition: "LEC", stage: "spring" }];
		expect(shown({ slots, ahead, next: next(90) })?.slot).toBe(slots[0]);
	});

	test("leaves out the playoffs of the other leagues and the team's table", () => {
		const slots = [
			slot("LCK", "cup", 51, ["t1", "gen"]),
			slot("LEC", "spring", 51, ["g2", "fnc"]),
		];
		expect(shown({ slots })).toBeUndefined();
	});

	test("shows the series whose teams are not known yet", () => {
		const slots = [playoffs(52, [null, null], { status: "pending" })];
		expect(shown({ slots })?.slot).toBe(slots[0]);
	});

	test("waits until a week before its first series if the team plays again", () => {
		const slots = [playoffs(57, ["g2", "fnc"])];
		const pending = season({ winter: "pending" });
		expect(shown({ slots, season: pending, next: next(90) })).toBeUndefined();
		expect(
			shown({ slots, season: pending, next: next(90), day: 51 })?.slot,
		).toBe(slots[0]);
		// With nothing left to play, it is all there is to wait for.
		expect(shown({ slots, season: pending })?.slot).toBe(slots[0]);
	});

	test("the same day, puts the own league first and then its teams", () => {
		const live = season({ winter: "live", stand: "live" });
		const abroad = slot("first-stand", "knockout", 52, ["t1", "blg"]);
		const own = slot("first-stand", "knockout", 52, ["t1", "g2"]);
		const league = playoffs(52, ["g2", "fnc"]);
		expect(shown({ season: live, slots: [abroad, own, league] })?.slot).toBe(
			league,
		);
		expect(shown({ season: live, slots: [abroad, own] })?.slot).toBe(own);
		const sooner = slot("first-stand", "knockout", 51, ["t1", "blg"]);
		expect(shown({ season: live, slots: [league, sooner] })?.slot).toBe(sooner);
	});

	test("follows an international without teams of the league", () => {
		const slots = [slot("worlds", "swiss", 52, ["t1", "blg"])];
		const live = season({ worlds: "live" });
		expect(shown({ season: live, slots })).toMatchObject({
			competition: "worlds",
			over: false,
		});
	});
});

describe("an event that has ended", () => {
	const final = { round: { kind: "grandFinal" as const } };
	const over = [
		played("LEC", "versus-playoffs", 45, ["g2", "fnc"]),
		played("LEC", "versus-playoffs", 49, ["g2", "fnc"], final),
	];

	test("keeps its champion while the team's series is far away", () => {
		expect(
			shown({ season: season(), slots: over, next: next(90) }),
		).toMatchObject({ over: true, slot: over[1] });
	});

	test("gives way to the next event a week before it starts", () => {
		const first = (day: number) =>
			slot("first-stand", "knockout", day, ["t1", "blg"]);
		const at = (day: number) =>
			shown({ season: season(), slots: [...over, first(day)] })?.slot;
		expect(at(57)).toBe(over[1]);
		expect(at(56)).toEqual(first(56));
	});

	test("is forgotten once the team has played again", () => {
		expect(
			shown({
				season: season(),
				slots: over,
				next: next(90),
				recent: [{ day: 60 }],
				day: 61,
			}),
		).toBeUndefined();
	});

	test("is the team's own when it won it, and has no champion below", () => {
		const won = [played("LEC", "versus-playoffs", 49, [ME, "fnc"], final)];
		expect(shown({ season: season(), slots: won })).toBeUndefined();
		const road = [
			played("LEC", "versus-playoffs", 49, ["g2", "fnc"], {
				round: { kind: "lowerFinal" },
			}),
		];
		expect(shown({ season: season(), slots: road })).toBeUndefined();
	});

	test("nothing without any event", () => {
		expect(shown({ season: season(), slots: [], next: next(90) })).toBe(
			undefined,
		);
	});
});

describe("when the team plays again", () => {
	const base = {
		team: ME,
		league: "LEC",
		season: season({ winter: "live", spring: "finished" }),
		slots: [] as Slot[],
		ahead: [] as { competition: string; stage: string }[],
	};

	test("is its next series", () => {
		const series = next(90);
		expect(comeback({ ...base, next: series })).toEqual({
			kind: "series",
			next: series,
		});
	});

	test("is the event it is already in, before a later series", () => {
		const at = { competition: "worlds", stage: "knockout" };
		expect(comeback({ ...base, next: null, ahead: [at] })).toEqual({
			kind: "event",
			at,
		});
		const early = season({ winter: "live" });
		const worlds = early.competitions.find(({ id }) => id === "worlds");
		for (const row of worlds?.stages ?? []) row.startDay = 80;
		expect(
			comeback({ ...base, season: early, next: next(90), ahead: [at] }),
		).toEqual({ kind: "event", at });
		expect(
			comeback({ ...base, season: early, next: next(70), ahead: [at] }),
		).toMatchObject({ kind: "series" });
		// The stage of the next series is not a surprise before it.
		const spring = { competition: "LEC", stage: "spring" };
		expect(
			comeback({ ...base, season: early, next: next(90), ahead: [spring, at] }),
		).toEqual({ kind: "event", at });
		expect(
			comeback({ ...base, season: early, next: next(90), ahead: [spring] }),
		).toMatchObject({ kind: "series" });
	});

	test("is never when nothing can give it another series", () => {
		expect(comeback({ ...base, next: null })).toEqual({ kind: "never" });
	});

	test("is open with a split to come or a place in Worlds still to give", () => {
		expect(
			comeback({ ...base, next: null, season: season({ winter: "live" }) }),
		).toEqual({ kind: "open" });
		expect(
			comeback({
				...base,
				next: null,
				slots: [played("LEC", "versus-playoffs", 45, ["g2", ME])],
			}),
		).toEqual({ kind: "open" });
	});

	test("is never once out of the playoffs with no international to come", () => {
		const { competitions, ...rest } = base.season;
		expect(
			comeback({
				...base,
				next: null,
				season: {
					...rest,
					competitions: competitions.filter(({ id }) => id !== "worlds"),
				},
				slots: [played("LEC", "versus-playoffs", 45, ["g2", ME])],
			}),
		).toEqual({ kind: "never" });
	});
});
