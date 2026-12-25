import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { leagueFinances } from "../content/league-finances";
import type { Fixed } from "../math/fixed";
import { SCALE } from "../math/fixed";
import { abs, idiv, max } from "../math/int";
import { type FansClub, yearlyFans } from "./fans";

// Plan 30, fans and prestige (#2013): once a year each club of a league gains
// or loses a little of its fans, told in dollars of the fans' income, and the
// league as a whole never does.

const LCK = leagueFinances("LCK").bySeed.map(({ fans }) => fans);
const first = LCK[0] ?? 0;
const last = LCK.at(-1) ?? 0;
const points = (n: number) => (n * SCALE) as Fixed;
/** Hundredths of the first club's opening fans. */
const hundredths = (n: number) => idiv(first * n, 100);

/** Every club finishes where its seed is, without titles. */
const quiet = (): FansClub[] =>
	LCK.map((fans, index) => ({
		team: `t${index}`,
		fans,
		placement: index + 1,
		honours: points(0),
		squad: points(20),
	}));
const changed = (index: number, change: Partial<FansClub>, clubs = quiet()) =>
	clubs.map((club, n) => (n === index ? { ...club, ...change } : club));

const change = (clubs: readonly FansClub[], team: string) => {
	const at = clubs.findIndex((club) => club.team === team);
	const own = yearlyFans(LCK, clubs)[at];
	const before = clubs[at];
	if (!own || !before) throw new Error(team);
	return { ...own, by: own.fans - before.fans };
};
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/** Any league after any years: shares inside the bounds and any results. */
const anyLeague = fc
	.integer({ min: 2, max: 14 })
	.chain((size) =>
		fc.record({
			tariffs: fc.record({
				first: fc.integer({ min: 100_000, max: 20_000_000 }),
				lastShare: fc.integer({ min: 30, max: 95 }),
			}),
			clubs: fc.array(
				fc.record({
					share: fc.integer({ min: 400, max: 1499 }),
					placement: fc.integer({ min: 1, max: size }),
					honours: fc.integer({ min: 0, max: 23 * SCALE }),
					squad: fc.integer({ min: 0, max: 40 * SCALE }),
				}),
				{ minLength: size, maxLength: size },
			),
		}),
	)
	.map(({ tariffs: { first, lastShare }, clubs }) => ({
		tariffs: clubs.map((_, index) =>
			idiv(
				first * (100 * (clubs.length - 1) - (100 - lastShare) * index),
				100 * (clubs.length - 1),
			),
		),
		clubs: clubs.map(
			({ share, placement, honours, squad }, index): FansClub => ({
				team: `t${index}`,
				// Rounded towards the inside of the bounds.
				fans: idiv(first * share + 999, 1000),
				placement,
				honours: honours as Fixed,
				squad: squad as Fixed,
			}),
		),
	}));

describe("the fans of a league after a year (A2 to A6)", () => {
	it("A4: finishing where the fans expect, with nothing won, changes nothing", () => {
		const clubs = quiet();
		expect(yearlyFans(LCK, clubs)).toEqual(
			clubs.map(({ team, fans }) => ({
				team,
				fans,
				parts: { result: 0, titles: 0, rivals: 0, squad: 0, balance: 0 },
			})),
		);
	});

	it("A2: the league's total never changes, whatever the rounding", () => {
		fc.assert(
			fc.property(anyLeague, ({ tariffs, clubs }) => {
				expect(sum(yearlyFans(tariffs, clubs).map(({ fans }) => fans))).toBe(
					sum(clubs.map(({ fans }) => fans)),
				);
			}),
			{ numRuns: 1000 },
		);
	});

	it("A2: the total holds for thirty years in a row, at the cap and the bounds", () => {
		let clubs = quiet();
		for (let year = 0; year < 30; year++) {
			// The last club always wins everything and the first finishes last.
			const played = clubs.map((club, index) => ({
				...club,
				placement: clubs.length - index,
				honours: points(index === clubs.length - 1 ? 23 : 0),
			}));
			clubs = yearlyFans(LCK, played).map(({ fans }, index) => ({
				...(clubs[index] as FansClub),
				fans,
			}));
			expect(sum(clubs.map(({ fans }) => fans))).toBe(sum(LCK));
		}
		expect(clubs.at(-1)?.fans).toBeGreaterThan(first);
		expect(clubs[0]?.fans).toBeLessThan(hundredths(60));
	});

	it("A5: nobody moves over the yearly cap nor leaves the bounds", () => {
		fc.assert(
			fc.property(anyLeague, ({ tariffs, clubs }) => {
				const [most = 0] = tariffs;
				const moved = yearlyFans(tariffs, clubs);
				expect(moved).toHaveLength(clubs.length);
				moved.forEach(({ fans }, index) => {
					expect(
						abs(fans - (clubs[index]?.fans ?? 0)) * 100,
					).toBeLessThanOrEqual(most * 8);
					expect(fans * 100).toBeGreaterThanOrEqual(most * 40);
					expect(fans * 100).toBeLessThanOrEqual(most * 150);
				});
			}),
			{ numRuns: 1000 },
		);
	});

	it("A9: whoever wins the league never loses fans, and the total holds (#2059)", () => {
		fc.assert(
			fc.property(anyLeague, fc.nat(), ({ tariffs, clubs }, pick) => {
				const winner = pick % clubs.length;
				const played = clubs.map((club, index) => ({
					...club,
					placement: index === winner ? 1 : max(2, club.placement),
				}));
				const moved = yearlyFans(tariffs, played).map(({ fans }) => fans);
				expect(moved[winner]).toBeGreaterThanOrEqual(
					clubs[winner]?.fans ?? Number.NaN,
				);
				expect(sum(moved)).toBe(sum(clubs.map(({ fans }) => fans)));
			}),
			{ numRuns: 2000 },
		);
	});

	it("A9: the reasons of a champion with more fans than a first place has say why it keeps them", () => {
		// 130 % of the opening ones: the place alone would take 4.5 % away, and
		// the title gives 0.9 %. The eighth club won Worlds.
		const rich = changed(0, { fans: hundredths(130), honours: points(3) });
		const clubs = changed(7, { honours: points(10) }, rich);
		const { by, parts } = change(clubs, "t0");
		expect(by).toBe(0);
		const { result, titles, rivals, balance } = parts;
		expect(titles).toBe(idiv(first * 9, 1000));
		expect(rivals).toBe(-idiv(first * 3, 900));
		// Its place takes back what the year gave it and nothing else.
		expect(result).toBe(-titles - rivals);
		expect(balance).toBe(0);
		// The rest of the league makes room for it.
		expect(change(clubs, "t5").parts.balance).toBeLessThan(0);
	});

	it("A9: the same club loses fans if it does not win", () => {
		const rich = changed(0, { fans: hundredths(130) });
		const second = changed(0, { placement: 2 }, rich);
		expect(change(changed(1, { placement: 1 }, second), "t0").by).toBeLessThan(
			0,
		);
	});

	it("A5: the tenth that wins everything gains exactly the cap", () => {
		const clubs = changed(9, { placement: 1, honours: points(23) });
		expect(change(clubs, "t9").by).toBe(hundredths(8));
	});

	it("A6: the reasons add up to the change", () => {
		fc.assert(
			fc.property(anyLeague, ({ tariffs, clubs }) => {
				const moved = yearlyFans(tariffs, clubs);
				expect(moved).toHaveLength(clubs.length);
				moved.forEach(({ fans, parts }, index) => {
					expect(sum(Object.values(parts))).toBe(
						fans - (clubs[index]?.fans ?? 0),
					);
				});
			}),
		);
	});

	it("A3: a better place, more titles or a better known squad never lose fans", () => {
		fc.assert(
			fc.property(
				anyLeague,
				fc.nat(),
				fc.record({
					placement: fc.nat(13),
					honours: fc.nat(10 * SCALE),
					squad: fc.nat(20 * SCALE),
				}),
				({ tariffs, clubs }, pick, more) => {
					const at = pick % clubs.length;
					const own = clubs[at] as FansClub;
					const after = (league: readonly FansClub[]) =>
						yearlyFans(tariffs, league)[at]?.fans ?? Number.NaN;
					const better = changed(
						at,
						{
							placement: max(1, own.placement - more.placement),
							honours: (own.honours + more.honours) as Fixed,
							squad: (own.squad + more.squad) as Fixed,
						},
						clubs,
					);
					expect(after(better)).toBeGreaterThanOrEqual(after(clubs));
				},
			),
			{ numRuns: 1000 },
		);
	});
});

describe("how much each reason weighs (medium pace, D2)", () => {
	it("the place moves 15 % of the way to what that place has", () => {
		const { parts } = change(changed(9, { placement: 1 }), "t9");
		expect(parts.result).toBe(idiv((first - last) * 15, 100));
	});

	it("each point of honours gives 0.3, and comes off the rivals in equal parts (#2059)", () => {
		const clubs = changed(4, { honours: points(15) });
		const each = idiv(first * 45, 1000);
		// Nobody else won anything: its own titles take nothing from it.
		expect(change(clubs, "t4").parts).toMatchObject({
			titles: each,
			rivals: 0,
		});
		expect(change(clubs, "t5").parts).toMatchObject({
			titles: 0,
			rivals: -idiv(each, 9),
		});
	});

	it("each point the squad is known over the league's mean gives 0.05", () => {
		// The mean goes from 20 to 21: this club has 9 over it, the others lose 1.
		const clubs = changed(4, { squad: points(30) });
		expect(change(clubs, "t4").parts.squad).toBe(idiv(first * 45, 10_000));
		expect(change(clubs, "t5").parts.squad).toBe(-idiv(first * 5, 10_000));
	});

	it("a place past the tariffs is the last one, as in an older content copy", () => {
		const { parts } = change(changed(9, { placement: 12 }), "t9");
		expect(parts.result).toBe(0);
	});
});

it("A8: a league that pays every club the same does not move", () => {
	const flat = leagueFinances("LFL").bySeed.map(({ fans }) => fans);
	const clubs = flat.map((fans, index) => ({
		team: `t${index}`,
		fans,
		placement: flat.length - index,
		honours: points(index),
		squad: points(index),
	}));
	expect(yearlyFans(flat, clubs).map(({ fans }) => fans)).toEqual(flat);
});
