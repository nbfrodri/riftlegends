import { describe, expect, it } from "vitest";
import { realProTowersSchema } from "../draft/real-pro-towers";

const spans = (falls: number) =>
	[0, 1, 2, 3, 4].map((i) => [falls + i, 60_000 + i]);

const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	laneTowers: { outer: spans(400), inner: spans(80) },
	bigFights: { fights: [600, 500, 400], inhibitors: [180, 300, 320] },
	baseTurretChain: { followed: 2000, turrets: 3000 },
	inhibitorFights: { fights: 700, seconds: 60_000 },
	openBaseDelays: [500, 200, 120, 100, 100, 50, 40, 25, 15, 10, 10, 5],
	finalPush: { fell: 260, standing: 630 },
};

describe("realProTowersSchema", () => {
	it("accepts the outer and inner towers' falls and exposed seconds by span (#1478)", () => {
		expect(realProTowersSchema.parse(file)).toEqual(file);
	});
	it("keeps five spans of a fall count and its seconds", () => {
		for (const bad of [
			{ outer: spans(1).slice(0, 4), inner: spans(1) },
			{ outer: spans(1), inner: spans(1).map(([falls]) => [falls]) },
			{ outer: spans(1), inner: spans(-3) },
		])
			expect(() =>
				realProTowersSchema.parse({ ...file, laneTowers: bad }),
			).toThrow();
	});
	it("rejects a span the inner tower chance cannot divide by: no outer falls or no inner seconds", () => {
		const zero = (i: number, [falls, seconds]: number[], which: 0 | 1) =>
			which === 0
				? [i === 2 ? 0 : falls, seconds]
				: [falls, i === 2 ? 0 : seconds];
		for (const bad of [
			{ outer: spans(400).map((s, i) => zero(i, s, 0)), inner: spans(80) },
			{ outer: spans(400), inner: spans(80).map((s, i) => zero(i, s, 1)) },
		])
			expect(() =>
				realProTowersSchema.parse({ ...file, laneTowers: bad }),
			).toThrow();
		// No inner falls or no outer seconds only make the chance zero.
		const fine = {
			outer: spans(400).map((s, i) => zero(i, s, 1)),
			inner: spans(80).map((s, i) => zero(i, s, 0)),
		};
		expect(() =>
			realProTowersSchema.parse({ ...file, laneTowers: fine }),
		).not.toThrow();
	});
	it("keeps the big fights and the first inhibitors after them by one, two and three open lanes (#1848)", () => {
		for (const bad of [
			{ fights: [1, 2], inhibitors: [1, 2, 3] },
			{ fights: [1, 2, 3], inhibitors: [1, 2, -3] },
			// No more inhibitors than fights.
			{ fights: [1, 2, 3], inhibitors: [1, 3, 3] },
			// The core divides by every count's fights and by the inhibitors
			// with three open.
			{ fights: [0, 2, 3], inhibitors: [0, 2, 3] },
			{ fights: [1, 2, 3], inhibitors: [1, 2, 0] },
		])
			expect(() =>
				realProTowersSchema.parse({ ...file, bigFights: bad }),
			).toThrow();
	});
	it("keeps the base turrets followed by an inhibitor, no more than all of them and some (#1848)", () => {
		for (const bad of [
			{ followed: 4, turrets: 3 },
			{ followed: 0, turrets: 0 },
			{ followed: -1, turrets: 3 },
		])
			expect(() =>
				realProTowersSchema.parse({ ...file, baseTurretChain: bad }),
			).toThrow();
	});
	it("keeps the fights after an inhibitor with the seconds they were looked for in (#1848)", () => {
		for (const bad of [
			{ fights: 10, seconds: 0 },
			{ fights: 0, seconds: 100 },
			{ fights: -1, seconds: 100 },
		])
			expect(() =>
				realProTowersSchema.parse({ ...file, inhibitorFights: bad }),
			).toThrow();
	});
	it("keeps twelve 5-second spans of delays with the base open, some of them counted (#1848)", () => {
		for (const bad of [
			file.openBaseDelays.slice(0, 11),
			file.openBaseDelays.map(() => 0),
			file.openBaseDelays.map((n, i) => (i === 3 ? -n : n)),
		])
			expect(() =>
				realProTowersSchema.parse({ ...file, openBaseDelays: bad }),
			).toThrow();
	});
	it("keeps the base turrets standing before the final push and those that fell in it (#1848)", () => {
		for (const bad of [
			{ fell: 10, standing: 0 },
			{ fell: 11, standing: 10 },
		])
			expect(() =>
				realProTowersSchema.parse({ ...file, finalPush: bad }),
			).toThrow();
	});
});
