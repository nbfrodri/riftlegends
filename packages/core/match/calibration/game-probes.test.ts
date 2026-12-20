import { ROLES } from "@rift-legends/contracts/roles";
import { describe, expect, it } from "vitest";
import { CROSSING_ROWS } from "../composition/crossings";
import { fictionalMatchContent } from "../fixtures/content";
import { TEMPLATES } from "../fixtures/identities";
import { matchSetup } from "../fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "../loop";
import { comebacks } from "./comebacks";
import { crossingGain, K9_ROWS } from "./crossings";
import { flashProbes, usesPer30 } from "./spells";
import { ultimateProbes } from "./ultimates";

// What the K bands read from whole games, on a handful of seeds: the counts
// add up and each probe compares the same state with and without one thing.

describe("comebacks (F13, K4)", () => {
	const SEEDS = 12;
	const all = () => comebacks(fictionalMatchContent, SEEDS);

	it("counts leads on the minute 20 scoreboard, including farm lost while dead", () => {
		const games = 60;
		let trailed = 0;
		for (let seed = 0; seed < games; seed++) {
			const setup = matchSetup({ seed, match: fictionalMatchContent });
			const mark = playMatch(setup, MATCH_CONTESTS).snapshots[20];
			if (!mark) throw new Error("Missing minute 20");
			const gap = mark.blue.gold - mark.red.gold;
			if (gap >= 3000 || gap <= -3000) trailed++;
		}
		expect(comebacks(fictionalMatchContent, games).trailed).toBe(trailed);
	});

	it("counts each decided game once for the trailing side and once for the leader", () => {
		const { trailed, led, comebacks: won, throws } = all();
		expect(trailed).toBe(led);
		expect(won).toBe(throws);
		expect(trailed).toBeGreaterThan(0);
		expect(trailed).toBeLessThanOrEqual(SEEDS);
		expect(won).toBeLessThanOrEqual(trailed);
	});

	it("splits the same games by side: blue's and red's add up to all of them", () => {
		const blue = comebacks(fictionalMatchContent, SEEDS, "blue");
		const red = comebacks(fictionalMatchContent, SEEDS, "red");
		const { trailed, led, comebacks: won, throws } = all();
		expect(blue.trailed + red.trailed).toBe(trailed);
		expect(blue.led + red.led).toBe(led);
		expect(blue.comebacks + red.comebacks).toBe(won);
		expect(blue.throws + red.throws).toBe(throws);
		// A game blue trails is a game red leads.
		expect(blue.trailed).toBe(red.led);
		expect(blue.comebacks).toBe(red.throws);
	});

	it("counts nothing without games", () => {
		expect(comebacks(fictionalMatchContent, 0)).toEqual({
			trailed: 0,
			led: 0,
			comebacks: 0,
			throws: 0,
		});
	});
});

describe("K9_ROWS", () => {
	it("names each probe once, on a row of the crossing table, with a sound band", () => {
		const names = K9_ROWS.map((entry) => entry.name);
		expect(new Set(names).size).toBe(names.length);
		for (const { row, favoured, rival, band } of K9_ROWS) {
			expect(CROSSING_ROWS).toContain(row);
			expect(favoured).not.toBe(rival);
			if (band) expect(band.min).toBeLessThanOrEqual(band.max);
		}
		expect(K9_ROWS.filter((entry) => entry.band === null)).toHaveLength(2);
	});
});

describe("crossingGain (K9)", () => {
	const entry = K9_ROWS[0] as (typeof K9_ROWS)[number];

	it("finds no gain when neither team fills the row it zeroes", () => {
		const blind = {
			...entry,
			favoured: TEMPLATES.none,
			rival: TEMPLATES.none,
		};
		expect(crossingGain(blind, 2)).toBe(0);
	});

	it("is the mean over its seeds: two seeds are the mean of each alone", () => {
		const both = crossingGain(entry, 2);
		const first = crossingGain(entry, 1);
		const second = crossingGain(entry, 1, 1);
		expect(both).toBeCloseTo((first + second) / 2, 9);
		// Each seed plays both sides: a gain is a whole number of games in 2.
		for (const gain of [first, second]) {
			expect([-100, -50, 0, 50, 100]).toContain(gain);
		}
	});
});

describe("flashProbes (K28)", () => {
	const gains = () => flashProbes(2);

	it("probes some ganks and none without games", () => {
		expect(gains().length).toBeGreaterThan(0);
		expect(flashProbes(0)).toEqual([]);
	});

	it("gives a gank to the rival at least as often when the laner has no Flash", () => {
		for (const gain of gains()) {
			expect(gain).toBeGreaterThanOrEqual(0);
			expect(gain).toBeLessThanOrEqual(100);
		}
		expect(gains().some((gain) => gain > 0)).toBe(true);
	});
});

describe("usesPer30 (K29)", () => {
	it("gives every role one rate per side and game, never negative", () => {
		const uses = usesPer30(2);
		expect(Object.keys(uses).sort()).toEqual([...ROLES].sort());
		for (const role of ROLES) {
			expect(uses[role].flash).toHaveLength(4);
			expect(uses[role].ult).toHaveLength(4);
			for (const rate of [...uses[role].flash, ...uses[role].ult]) {
				expect(rate).toBeGreaterThanOrEqual(0);
			}
		}
		const total = ROLES.flatMap((role) => [
			...uses[role].flash,
			...uses[role].ult,
		]).reduce((sum, rate) => sum + rate, 0);
		expect(total).toBeGreaterThan(0);
	});
});

describe("ultimateProbes (K12, K13)", () => {
	const probes = () => ultimateProbes(2);

	it("probes ready ultimates from the mid game on, and nothing without games", () => {
		const { plain, key, fights, pits } = probes();
		expect(plain.length + key.length).toBeGreaterThan(0);
		// K13 only reads the probes where both sides are level.
		expect(fights).toHaveLength(pits.length);
		expect(fights.length).toBeLessThanOrEqual(plain.length + key.length);
		expect(ultimateProbes(0)).toEqual({
			plain: [],
			key: [],
			fights: [],
			pits: [],
		});
	});

	it("never makes a side weaker in a fight for having its ultimate ready", () => {
		const { plain, key } = probes();
		for (const gain of [...plain, ...key]) {
			expect(gain).toBeGreaterThanOrEqual(0);
		}
		expect([...plain, ...key].some((gain) => gain > 0)).toBe(true);
	});
});
