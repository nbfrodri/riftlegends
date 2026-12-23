import type { MatchContent, MatchEvent } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import timelines from "../content/real/timelines.json";
import { diveOdds } from "./contests/dive";
import { dragonChance, objectiveBonuses } from "./contests/objectives";
import { roamChance } from "./contests/roam";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, matchContests, playMatch } from "./loop";
import { gameSecond } from "./player-state";
import { gankLane, grubChance, TODAY } from "./schedule";
import { applyEvents, createMatch, type MatchState } from "./state";

// #1347: how often each play happens comes from the rules of the content, so a
// career keeps the ones it was saved with.

const { rules } = fictionalMatchContent;
type Plays = MatchContent["rules"]["plays"];

const setupWith = (change: Partial<Plays>, seed = 42) =>
	matchSetup({
		seed,
		match: {
			...fictionalMatchContent,
			rules: { ...rules, plays: { ...rules.plays, ...change } },
		},
	});
const stateWith = (
	change: Partial<Plays>,
	minute: number,
	seed = 42,
): MatchState => ({ ...createMatch(setupWith(change, seed)), minute });

const SEEDS = Array.from({ length: 12 }, (_, seed) => seed);
const played = (
	change: Partial<Plays>,
	contests = MATCH_CONTESTS,
	seeds = SEEDS,
) =>
	seeds.flatMap((seed) => playMatch(setupWith(change, seed), contests).events);
const soloKills = (events: readonly MatchEvent[]) =>
	events.filter((e) => e.kind === "lane" && e.kills.length > 0);
const splits = (events: readonly MatchEvent[]) =>
	events.filter((e) => e.grubs && e.grubs.blue > 0 && e.grubs.red > 0);

describe("the chances of the plays are rules of the content (#1347)", () => {
	it("O18 · the dragon's are the pro ones, the first apart from the rest", () => {
		const { dragonWait } = timelines.bands.k35;
		expect(rules.plays.dragon).toEqual({
			first: dragonWait.first.perMinuteBp,
			later: dragonWait.later.perMinuteBp,
		});
	});

	it("the dragon reads its own for the first and for the rest", () => {
		const dragon = { first: 1111, later: 2222 };
		const first = stateWith({ dragon }, 6);
		expect(dragonChance(first, gameSecond(6, 0))).toBe(1111);
		const later: MatchState = {
			...first,
			minute: 12,
			blue: { ...first.blue, drakes: ["infernal"] },
		};
		expect(dragonChance(later, gameSecond(12, 0))).toBe(2222);
	});

	it("the grubs read how often they are contested", () => {
		const { grub } = rules.plays;
		expect(grubChance(stateWith({ grub: { ...grub, contest: 777 } }, 9))).toBe(
			777,
		);
	});

	it.each(SEEDS)(
		"grubs always contested are split once or never, as their chance says (seed %i)",
		(seed) => {
			const splitAt = (split: number) =>
				splits(played({ grub: { contest: 10_000, split } }, undefined, [seed]));
			expect(splitAt(10_000)).toHaveLength(1);
			expect(splitAt(0)).toHaveLength(0);
		},
	);

	it("the ganks read their chance and what the junglers and the tempo add", () => {
		const { gank } = rules.plays;
		const ganked = (change: Partial<Plays["gank"]>) =>
			SEEDS.filter(
				(seed) =>
					gankLane(stateWith({ gank: { ...gank, ...change } }, 5, seed)) !==
					null,
			).length;
		expect(ganked({ chance: 0 })).toBe(0);
		expect(ganked({ chance: 10_000 })).toBe(SEEDS.length);
		const none = { slow: -10_000, balanced: -10_000, fast: -10_000 };
		expect(
			ganked({ chance: 10_000, skirmishing: 0, lanePressure: 0, tempo: none }),
		).toBe(0);
	});

	it("the lanes read how often a won duel ends in a kill", () => {
		expect(soloKills(played({ soloKill: 10_000 })).length).toBeGreaterThan(0);
	});

	it("no won duel ends in a kill when the lanes read a chance of zero", () => {
		expect(soloKills(played({ soloKill: 0 }))).toHaveLength(0);
	});

	it("the calendar before E1 keeps its own, whatever the rules say", () => {
		const today = matchContests(TODAY);
		expect(soloKills(played({ soloKill: 0 }, today)).length).toBeGreaterThan(0);
		const split = { contest: 10_000, split: 10_000 };
		expect(splits(played({ grub: split }, today)).length).toBeLessThan(
			SEEDS.length,
		);
	});

	it("the roams read their scale", () => {
		const chance = (roam: number) =>
			roamChance(stateWith({ roam }, 8), "blue", "bot", "mid");
		// No roam is impossible: the least is one in 10,000.
		expect(chance(0)).toBe(1);
		expect(chance(10_000)).toBeGreaterThan(chance(5000));
	});

	it("the dives read what the tower is worth", () => {
		const turret = (diveTurret: number) =>
			diveOdds(
				stateWith({ diveTurret }, 9),
				"blue",
				"top",
				gameSecond(9, 30),
			).causes.find((c) => c.key === "turret")?.points;
		// The attacker's causes have the defender's points against him.
		expect(turret(1_234_567)).toBe(-1_234_567);
	});

	it("the sieges read what they are worth at the pit and the lane pressure in them", () => {
		const siege = (change: Partial<Plays["siege"]>) => ({
			siege: { ...rules.plays.siege, ...change },
		});
		const after = applyEvents(stateWith(siege({ pitPriority: 4321 }), 20), [
			{
				kind: "siege",
				game: 1,
				side: "blue",
				zone: "lane-bot",
				tier: 2,
				second: 20,
				minute: 20,
				kills: [],
				plates: { blue: 1, red: 0 },
				gold: { blue: 120, red: 0 },
				chance: 5000,
				causes: [],
			},
		]);
		expect(
			objectiveBonuses(
				{ ...after, minute: 21 },
				"dragon",
				gameSecond(21, 10),
			).blue.find((c) => c.key === "lanePressure")?.points,
		).toBe(4321);

		const pressures = (lanePressure: number) =>
			played(siege({ lanePressure }))
				.filter((e) => e.kind === "siege")
				.flatMap((e) => e.causes)
				.filter((c) => c.key === "lanePressure" && c.points !== 0);
		expect(pressures(0)).toHaveLength(0);
		expect(pressures(1500).length).toBeGreaterThan(0);
	});
});
