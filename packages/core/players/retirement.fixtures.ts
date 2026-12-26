import {
	HONOUR_EVENTS,
	PLAYER_PERSONALITY_IDS,
	ROLES,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { type Fixed, fromInt, SCALE } from "../math/fixed";
import type { HonourEvent } from "./popularity";
import { type RetirementInput, retirementChance } from "./retirement";
import type { CareerHonour } from "./retirement-honours";

export const SEASON = 2030;

/** A balanced 25-year-old whose contract ends, every factor at ×1. */
export const player: RetirementInput = {
	role: "mid",
	age: 25,
	peak: 0,
	level: 76,
	leagueLevel: 76,
	workEthic: 70,
	personality: "balanced",
	season: SEASON,
	untilSeason: SEASON,
	yearsFree: 0,
	titles: [],
	lostFinals: [],
	popularity: 0 as Fixed,
};
export const won = (
	event: HonourEvent,
	over: Partial<CareerHonour> = {},
): CareerHonour => ({ event, year: 2025, withClub: false, ...over });

export function chanceOf(over: Partial<RetirementInput>) {
	const found = retirementChance({ ...player, ...over });
	if (!found) throw new Error("The player is not looked at");
	return found;
}
export const lineOf = (over: Partial<RetirementInput>, factor: string) =>
	chanceOf(over).lines.find((line) => line.factor === factor);
/** The multiplier of a line; a neutral one is not told. */
export function multiplierOf(over: Partial<RetirementInput>, factor: string) {
	const line = lineOf(over, factor);
	return line && "multiplier" in line ? line.multiplier : SCALE;
}

export const honour = fc.record({
	event: fc.constantFrom(...HONOUR_EVENTS),
	year: fc.integer({ min: SEASON - 8, max: SEASON }),
	withClub: fc.boolean(),
});
const honours = fc.array(honour, { maxLength: 6 });
const status = fc.oneof(
	fc.constant({ untilSeason: SEASON, yearsFree: 0 }),
	fc.record({
		untilSeason: fc.constant(null),
		yearsFree: fc.integer({ min: 0, max: 8 }),
	}),
);
export const players: fc.Arbitrary<RetirementInput> = fc
	.record({
		role: fc.constantFrom(...ROLES),
		age: fc.integer({ min: 16, max: 40 }),
		peak: fc.integer({ min: -2, max: 2 }),
		level: fc.integer({ min: 0, max: 100 }),
		leagueLevel: fc.integer({ min: 50, max: 90 }),
		workEthic: fc.integer({ min: 0, max: 100 }),
		personality: fc.constantFrom(...PLAYER_PERSONALITY_IDS),
		season: fc.constant(SEASON),
		titles: honours,
		lostFinals: honours,
		popularity: fc.integer({ min: 0, max: 100 }).map(fromInt),
		status,
	})
	.map(({ status, ...rest }) => ({ ...rest, ...status }));
