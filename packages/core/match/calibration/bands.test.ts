import { ROLES, type Role } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { lazy } from "../../test/lazy";
import {
	type BandRow,
	bandRows,
	favouriteRow,
	type Game,
	k20Spans,
} from "./bands";
import { gameBandRows } from "./game-bands";
import { sample } from "./scenarios";

// bandRows on games built by hand: each band reads only its fields, so the
// rest of a game is a played one and never decides a row.
const played = lazy(() => sample(1, 0, "control")[0] as Game);

type Line = Game["teams"][number]["line"][Role];
type Team = Game["teams"][number];

const line = (over: Partial<Line> = {}): Line => ({
	kills: 0,
	deaths: 0,
	assists: 0,
	laneWins: 0,
	goldShare: 0,
	damageShare: 0,
	dpm: 0,
	rating: 0,
	vision: 0,
	csPerMinute: 0,
	...over,
});

const team = (
	kills: number,
	lines: Partial<Record<Role, Partial<Line>>> = {},
): Team => ({
	...(played().teams[0] as Team),
	kills,
	line: Object.fromEntries(
		ROLES.map((role) => [role, line(lines[role])]),
	) as Team["line"],
});

const game = (over: Partial<Game> = {}): Game => ({
	...played(),
	minutes: 31,
	goldAt20: { blue: 0, red: 0 },
	finalGold: { blue: 0, red: 0 },
	winner: "blue",
	towers: 10,
	takes: [],
	fights: [],
	deadAtEnd: 0,
	objectives: {
		firstDragon: null,
		firstBaron: null,
		barons: 0,
		sameTeamBaron: null,
		soul: false,
		elder: false,
	},
	levels: {},
	teams: [team(0), team(0)],
	...over,
});

const rowsOf = (games: readonly Game[], prefix: string): BandRow[] =>
	bandRows(games).filter((row) => row.band.startsWith(prefix));

const rowOf = (games: readonly Game[], prefix: string): BandRow => {
	const [row, ...more] = rowsOf(games, prefix);
	expect(more, prefix).toEqual([]);
	if (!row) throw new Error(`No row ${prefix}`);
	return row;
};

const minutes = (...values: number[]) =>
	values.map((value) => game({ minutes: value }));

describe("K2: game length", () => {
	it("reads the median, P5 and P95 of the minutes, by position in the sorted list", () => {
		// 20 games of 1..20 minutes, shuffled: P5 is the 2nd, the median the 11th, P95 the 20th.
		const games = minutes(
			7,
			3,
			20,
			1,
			15,
			9,
			11,
			2,
			19,
			4,
			13,
			6,
			17,
			5,
			12,
			8,
			18,
			10,
			16,
			14,
		);
		expect(rowOf(games, "K2 median").measured).toBe("11.0");
		expect(rowOf(games, "K2 P5").measured).toBe("2.0");
		expect(rowOf(games, "K2 P95").measured).toBe("20.0");
	});

	it.each([
		[27, false, true, true],
		[28, true, true, true],
		[34, true, true, true],
		[35, false, true, true],
	])("holds at %i minutes: median %s, P5 %s, P95 %s", (m, median, p5, p95) => {
		const games = minutes(m, m, m);
		expect(rowOf(games, "K2 median").holds).toBe(median);
		expect(rowOf(games, "K2 P5").holds).toBe(p5);
		expect(rowOf(games, "K2 P95").holds).toBe(p95);
	});

	it("puts P5 at 22 minutes and P95 at 45", () => {
		expect(rowOf(minutes(21), "K2 P5").holds).toBe(false);
		expect(rowOf(minutes(22), "K2 P5").holds).toBe(true);
		expect(rowOf(minutes(45), "K2 P95").holds).toBe(true);
		expect(rowOf(minutes(46), "K2 P95").holds).toBe(false);
	});

	it("gives 0 with no games", () => {
		expect(rowOf([], "K2 median").measured).toBe("0.0");
	});
});

describe("K4: comebacks", () => {
	// Blue 3,000 behind at 20: a comeback when blue wins.
	const behind = (winner: "blue" | "red", by = 3000) =>
		game({ goldAt20: { blue: 10_000, red: 10_000 + by }, winner });
	const ahead = (winner: "blue" | "red") =>
		game({ goldAt20: { blue: 13_000, red: 10_000 }, winner });

	it("counts the games 3,000 or more apart at 20 and how often the trailing side won", () => {
		const games = [
			behind("blue"),
			ahead("red"),
			behind("red"),
			ahead("blue"),
			behind("red", 2999),
			behind("blue", 2999),
		];
		const row = rowOf(games, "K4 ");
		expect(row.band).toBe(
			"K4 comebacks from 3,000 down at 20 min, % of 4 games",
		);
		expect(row.measured).toBe("50.0");
		expect(row.limit).toBe("7 to 15");
		expect(row.holds).toBe(false);
	});

	it("holds from 7 % to 15 % (pro 10.1)", () => {
		const share = (won: number, of: number) =>
			rowOf(
				Array.from({ length: of }, (_, i) => behind(i < won ? "blue" : "red")),
				"K4 ",
			);
		expect(share(7, 100).holds).toBe(true);
		expect(share(15, 100).holds).toBe(true);
		expect(share(6, 100).holds).toBe(false);
		expect(share(16, 100).holds).toBe(false);
		expect(rowOf([], "K4 ").measured).toBe("0.0");
	});
});

describe("K6: kill share and participation", () => {
	it("compares each role's share of its team's kills with the pro mean, P10 and P90", () => {
		// The top has 2 of 10 kills (20 %) and 3 assists (50 % participation) in every team.
		const games = [
			game({
				teams: [
					team(10, { top: { kills: 2, assists: 3 } }),
					team(10, { top: { kills: 2, assists: 3 } }),
				],
			}),
		];
		const share = rowOf(games, "K6 top kill share");
		expect(share.band).toBe("K6 top kill share gap (mean, P10, P90), pp");
		// Pro: 18.27, 0 and 35.71.
		expect(share.measured).toBe("1.7 / 20.0 / 15.7");
		expect(share.limit).toBe("at most 3.5 / 6.5 / 6.5");
		expect(share.holds).toBe(false);
		const part = rowOf(games, "K6 top participation");
		// Pro: 51.84, 27.27 and 75.
		expect(part.measured).toBe("1.8 / 22.7 / 25.0");
		expect(part.limit).toBe("at most 6 / 9 / 9");
		expect(rowOf(games, "K6 jungle kill share").limit).toBe(
			"at most 3.5 / 7.5 / 7.5",
		);
	});

	it("compares the control pool's top, all carries, with the pro carry tops (#1255, #1811)", () => {
		const games = [
			game({
				teams: [
					team(10, { top: { kills: 2, assists: 3 } }),
					team(10, { top: { kills: 2, assists: 3 } }),
				],
			}),
		];
		const control = (prefix: string) =>
			bandRows(games, "control").find((row) => row.band.startsWith(prefix));
		// Pro carry tops: 23.77, 5 and 41.67; 53.63, 30 and 76.92.
		const share = control("K6 top kill share");
		expect(share?.measured).toBe("3.8 / 15.0 / 21.7");
		expect(share?.limit).toBe("at most 3.5 / 6.5 / 6.5");
		expect(control("K6 top participation")?.measured).toBe("3.6 / 20.0 / 26.9");
		// The other roles, and the top of the other pools, keep the whole role.
		for (const pool of ["packaged", "real-champions", "real"])
			expect(
				bandRows(games, pool).filter((row) => row.band.startsWith("K6 ")),
			).toEqual(bandRows(games).filter((row) => row.band.startsWith("K6 ")));
		expect(control("K6 mid kill share")).toEqual(
			rowOf(games, "K6 mid kill share"),
		);
	});

	it("holds when every gap is within its limit, and leaves teams without kills out", () => {
		// 18 of 100 kills: 18 % against the pro 18.27, 0 and 35.71.
		const lines = (kills: number) => team(100, { top: { kills, assists: 34 } });
		const spread = [
			game({ teams: [lines(18), lines(18)] }),
			game({ teams: [lines(0), lines(36)] }),
			game({ teams: [team(0, { top: { kills: 50 } }), lines(18)] }),
		];
		const share = rowOf(spread, "K6 top kill share");
		expect(share.measured).toBe("0.3 / 0.0 / 0.3");
		expect(share.holds).toBe(true);
	});

	it("reads the assists per kill over every team, with two decimals", () => {
		const assisted = (assists: number) =>
			game({
				teams: [
					team(10, { mid: { kills: 10, assists } }),
					team(10, { mid: { kills: 10, assists } }),
				],
			});
		const row = (assists: number) =>
			rowOf([assisted(assists)], "K6 assists per kill");
		expect(row(20).measured).toBe("2.00");
		expect(row(20).holds).toBe(true);
		expect(row(26).holds).toBe(true);
		expect(row(19).holds).toBe(false);
		expect(row(27).holds).toBe(false);
		expect(row(25).limit).toBe("2.0 to 2.6");
		expect(rowOf([game()], "K6 assists per kill").measured).toBe("0.00");
	});
});

describe("K11: towers", () => {
	it.each([
		[7, false],
		[8, true],
		[15, true],
		[16, false],
	])("holds with a median of %i towers: %s", (towers, holds) => {
		const row = rowOf(
			[game({ towers: 1 }), game({ towers }), game({ towers: 30 })],
			"K11",
		);
		expect(row.measured).toBe(`${towers}.0`);
		expect(row.holds).toBe(holds);
	});
});

describe("K16: gold at the end", () => {
	const ended = (minutes: number, blue: number, red: number, winner = "blue") =>
		game({
			minutes,
			finalGold: { blue, red },
			winner: winner as "blue" | "red",
		});

	it("reads the total and the winner's lead of the games of 30 to 34 minutes", () => {
		const games = [
			ended(29, 100_000, 0),
			ended(30, 65_000, 55_000),
			ended(34, 66_000, 56_000, "blue"),
			ended(32, 54_000, 66_000, "red"),
			ended(35, 0, 100_000),
		];
		const total = rowOf(games, "K16 total gold");
		expect(total.band).toBe(
			"K16 total gold at 30 to 34 min, median of 3 games",
		);
		expect(total.measured).toBe("120000");
		// 90 % and 110 % of the pro median, 123,359.
		expect(total.limit).toBe("111023 to 135695");
		expect(total.holds).toBe(true);
		expect(rowOf(games, "K16 winner's lead, median").measured).toBe("10000");
		expect(rowOf(games, "K16 winner's lead, median").holds).toBe(true);
		expect(rowOf(games, "K16 winner's lead, P90").measured).toBe("12000");
		expect(rowOf(games, "K16 winner's lead, P10").measured).toBe("10000");
		// One game of five, at 35 min, ends with the winner behind.
		const behind = rowOf(games, "K16 winners behind");
		expect(behind.measured).toBe("20.0");
		expect(behind.holds).toBe(false);
	});

	it("holds inside the pro's total and the lead's limits", () => {
		const lead = (by: number) => [ended(31, 61_000 + by, 61_000)];
		expect(rowOf(lead(7500), "K16 winner's lead, median").holds).toBe(true);
		expect(rowOf(lead(13_000), "K16 winner's lead, median").holds).toBe(true);
		expect(rowOf(lead(7499), "K16 winner's lead, median").holds).toBe(false);
		expect(rowOf(lead(13_001), "K16 winner's lead, median").holds).toBe(false);
		expect(rowOf(lead(20_000), "K16 winner's lead, P90").holds).toBe(true);
		expect(rowOf(lead(20_001), "K16 winner's lead, P90").holds).toBe(false);
		expect(rowOf(lead(2000), "K16 winner's lead, P10").holds).toBe(true);
		expect(rowOf(lead(1999), "K16 winner's lead, P10").holds).toBe(false);
		const total = (gold: number) =>
			rowOf([ended(31, gold, 0)], "K16 total gold").holds;
		expect(total(111_024)).toBe(true);
		expect(total(111_022)).toBe(false);
		expect(total(135_694)).toBe(true);
		expect(total(135_696)).toBe(false);
	});

	it("holds with at most 5 % of winners behind", () => {
		const games = Array.from({ length: 20 }, (_, i) =>
			ended(31, i === 0 ? 0 : 70_000, 60_000),
		);
		expect(rowOf(games, "K16 winners behind").holds).toBe(true);
		games[1] = ended(31, 0, 60_000);
		expect(rowOf(games, "K16 winners behind").holds).toBe(false);
	});
});

describe("K19: structures by players up", () => {
	const take = (kind: string, ours: number, theirs: number) => ({
		kind,
		side: "blue" as const,
		second: 1500,
		ours,
		theirs,
	});

	it("reads how often each kind falls with fewer and with more players up", () => {
		const games = [
			game({
				takes: [
					take("baron", 4, 5),
					take("baron", 5, 4),
					take("baron", 5, 5),
					take("baron", 5, 3),
					take("tower", 5, 5),
				],
			}),
		];
		const [fewer, more] = rowsOf(games, "K19 baron") as [BandRow, BandRow];
		expect(fewer).toEqual({
			band: "K19 baron: taken with fewer up, %",
			measured: "25.0",
			limit: "at most 10",
			holds: false,
		});
		// Pro: 61.78 %.
		expect(more).toEqual({
			band: "K19 baron: taken with more up, % (pro 61.8)",
			measured: "50.0",
			limit: "pro within 10 pp",
			holds: false,
		});
		const tower = rowsOf(games, "K19 tower") as [BandRow, BandRow];
		expect(tower.map((row) => row.measured)).toEqual(["0.0", "0.0"]);
		expect(tower[0].holds).toBe(true);
		expect(rowsOf(games, "K19 inhibitor")[0]?.measured).toBe("0.0");
	});

	it("holds with at most 10 % taken with fewer and within 10 pp of the pro with more", () => {
		const takes = (fewer: number, more: number) =>
			rowsOf(
				[
					game({
						takes: Array.from({ length: 10 }, (_, i) =>
							take(
								"inhibitor",
								i < fewer ? 4 : i < fewer + more ? 5 : 5,
								i < fewer ? 5 : i < fewer + more ? 4 : 5,
							),
						),
					}),
				],
				"K19 inhibitor",
			) as [BandRow, BandRow];
		// Pro with more up: 67.67 %.
		expect(takes(1, 6)[0].holds).toBe(true);
		expect(takes(1, 6)[1].holds).toBe(true);
		expect(takes(2, 6)[0].holds).toBe(false);
		expect(takes(0, 5)[1].holds).toBe(false);
		expect(takes(0, 8)[1].holds).toBe(false);
		expect(takes(0, 7)[1].holds).toBe(true);
	});
});

describe("K19: base towers per game (#1848)", () => {
	/** Games with those base towers each, and an inner one more. */
	const withTowers = (counts: readonly number[]) =>
		counts.map((count) =>
			game({
				takes: [2, ...Array.from({ length: count }, () => 3)].map((tier) => ({
					kind: "tower",
					tier,
					side: "blue" as const,
					second: 1500,
					ours: 5,
					theirs: 5,
				})),
			}),
		);
	const row = (counts: readonly number[], pool?: string) =>
		bandRows(withTowers(counts), pool).filter((r) =>
			r.band.startsWith("K19 base towers"),
		);

	it("counts those of both sides, next to the pros' within four standard errors", () => {
		// The pros': 1.76 a game.
		expect(row([1, 2, 2, 2])).toEqual([
			{
				band: "K19 base towers per game (pro 1.76)",
				measured: "1.75",
				limit: "pro within 4 standard errors (4 games)",
				holds: true,
			},
		]);
		const many = (low: number) =>
			Array.from({ length: 4000 }, (_, i) => (i % 100 < low ? 1 : 2));
		expect(row(many(25))[0]?.holds).toBe(true);
		expect(row(many(50))[0]?.holds).toBe(false);
		expect(row(many(0))[0]?.holds).toBe(false);
	});

	it("is a row of the real pool", () => {
		expect(row([1, 2], "real")).toHaveLength(1);
		expect(row([1, 2], "control")).toEqual([]);
	});
});

describe("K20 and K21: fights", () => {
	const fight = (
		margin: 1 | 2 | 3,
		converted: boolean,
		over: Partial<Game["fights"][number]> = {},
	) => ({ margin, at: 900, converted, late: false, closed: false, ...over });

	it("converts each margin apart, against the pro's", () => {
		const games = [
			game({
				fights: [
					fight(1, true),
					fight(1, false),
					fight(1, false),
					fight(1, false),
					fight(2, true),
					fight(3, true),
				],
			}),
		];
		const rows = rowsOf(games, "K20 margin");
		expect(rows).toEqual([
			{
				band: "K20 margin 1, % of 4 fights (pro 38.8)",
				measured: "25.0",
				limit: "pro within 10 pp",
				holds: false,
			},
			{
				band: "K20 margin 2, % of 1 fights (pro 58.4)",
				measured: "100.0",
				limit: "pro within 10 pp",
				holds: false,
			},
			{
				band: "K20 margin 3+, % of 1 fights (pro 81.2)",
				measured: "100.0",
				limit: "pro within 10 pp",
				holds: false,
			},
		]);
	});

	it("holds within 10 pp of the pro", () => {
		const margin1 = (converted: number) =>
			rowsOf(
				[
					game({
						fights: Array.from({ length: 10 }, (_, i) =>
							fight(1, i < converted),
						),
					}),
				],
				"K20 margin 1",
			)[0]?.holds;
		// Pro: 38.78 %.
		expect(margin1(3)).toBe(true);
		expect(margin1(4)).toBe(true);
		expect(margin1(2)).toBe(false);
		expect(margin1(5)).toBe(false);
	});

	it("K21 reads the late fights that close the game and the dead losers at the end", () => {
		const games = [
			game({
				fights: [
					fight(3, true, { late: true, closed: true }),
					fight(3, true, { late: true, closed: false }),
					fight(3, true, { late: false, closed: false }),
				],
				deadAtEnd: 3,
			}),
			game({ deadAtEnd: 2 }),
		];
		const [late, dead] = rowsOf(games, "K21") as [BandRow, BandRow];
		expect(late).toEqual({
			band: "K21 closing after a late ace, % of 2 fights (pro 61.8)",
			measured: "50.0",
			limit: "pro within 12 pp",
			holds: true,
		});
		expect(dead).toEqual({
			band: "K21 loser with 3+ dead at the end, % (pro 79.1)",
			measured: "50.0",
			limit: "pro within 10 pp",
			holds: false,
		});
	});

	it("K21 holds within 12 pp for late fights and 10 pp for dead losers", () => {
		const closing = (closed: number) =>
			rowsOf(
				[
					game({
						fights: Array.from({ length: 100 }, (_, i) =>
							fight(3, true, { late: true, closed: i < closed }),
						),
					}),
				],
				"K21 closing",
			)[0]?.holds;
		// Pro: 61.77 %.
		expect(closing(50)).toBe(true);
		expect(closing(49)).toBe(false);
		expect(closing(73)).toBe(true);
		expect(closing(74)).toBe(false);
		const dead = (games: number) =>
			rowsOf(
				Array.from({ length: 100 }, (_, i) =>
					game({ deadAtEnd: i < games ? 3 : 0 }),
				),
				"K21 loser",
			)[0]?.holds;
		// Pro: 79.08 %.
		expect(dead(70)).toBe(true);
		expect(dead(69)).toBe(false);
		expect(dead(89)).toBe(true);
		expect(dead(90)).toBe(false);
	});

	it("k20Spans splits the margin-2 fights by the minute they end, from 10 minutes", () => {
		const games = [
			game({
				fights: [
					fight(2, true, { at: 600 }),
					fight(2, false, { at: 600 }),
					fight(2, true, { at: 5000 }),
					fight(1, true, { at: 600 }),
					fight(2, true, { at: 599 }),
				],
			}),
		];
		const spans = k20Spans(games);
		const first = spans[0];
		expect(first?.from).toBe(10);
		expect(first?.fights).toBe(2);
		expect(first?.converted).toBe(50);
		expect(spans.at(-1)).toMatchObject({ fights: 1, converted: 100 });
		expect(spans.reduce((sum, span) => sum + span.fights, 0)).toBe(3);
	});
});

describe("K35: soul and elder", () => {
	it("reads the games with a soul and with an elder, against the pro", () => {
		const objectives = (soul: boolean, elder: boolean) =>
			game({
				objectives: {
					firstDragon: null,
					firstBaron: null,
					barons: 0,
					sameTeamBaron: null,
					soul,
					elder,
				},
			});
		const games = [objectives(true, false), objectives(false, false)];
		const [soul, elder] = rowsOf(games, "K35") as [BandRow, BandRow];
		expect(soul).toEqual({
			band: "K35 games with a soul, % (pro 47.8)",
			measured: "50.0",
			limit: "pro within 8 pp",
			holds: true,
		});
		expect(elder).toEqual({
			band: "K35 games with an elder, % (pro 9.1)",
			measured: "0.0",
			limit: "pro within 8 pp",
			holds: false,
		});
		const elders = Array.from({ length: 100 }, (_, i) =>
			objectives(false, i < 17),
		);
		expect(rowsOf(elders, "K35")[1]?.holds).toBe(true);
		elders[17] = objectives(false, true);
		expect(rowsOf(elders, "K35")[1]?.holds).toBe(false);
	});
});

describe("K35: barons per game (#1254)", () => {
	const games = (...barons: number[]) =>
		barons.map((count) =>
			game({ objectives: { ...game().objectives, barons: count } }),
		);
	const rows = (...barons: number[]) =>
		gameBandRows("real", games(...barons)).filter(({ band }) =>
			/^K35 .*barons/.test(band),
		);

	it("reads the mean and the games with two or more against the pro, on the real pool", () => {
		// 100 games with 139 barons, 36 of them with two or more.
		const held = [
			...Array(3).fill(3),
			...Array(33).fill(2),
			...Array(64).fill(1),
		];
		expect(rows(...held)).toEqual([
			{
				band: "K35 barons per game (pro 1.40)",
				measured: "1.39",
				limit: "pro within 0.15",
				holds: true,
			},
			{
				band: "K35 games with 2 or more barons, % (pro 36.1)",
				measured: "36.0",
				limit: "pro within 5 pp",
				holds: true,
			},
		]);
		expect(rows(2, 2, 2).map(({ holds }) => holds)).toEqual([false, false]);
		expect(gameBandRows("control", games(1))).not.toContainEqual(
			expect.objectContaining({ band: "K35 barons per game (pro 1.40)" }),
		);
	});
});

describe("K35: the second baron (#2069)", () => {
	const row = (same: number, other: number) =>
		gameBandRows(
			"real",
			[
				...Array(same).fill(true),
				...Array(other).fill(false),
				...Array(50).fill(null),
			].map((sameTeamBaron) =>
				game({ objectives: { ...game().objectives, sameTeamBaron } }),
			),
		).find(({ band }) => band.startsWith("K35 second baron"));

	it("goes to the team of the first within four standard errors of the pros, of the games with a second", () => {
		expect(row(70, 30)).toEqual({
			band: "K35 second baron for the team of the first, % (pro 73.1)",
			measured: "70.0",
			limit: "pro within 7.1 pp",
			holds: true,
		});
		expect(row(65, 35)?.holds).toBe(false);
		expect(row(82, 18)?.holds).toBe(false);
	});
});

describe("K42: CS per minute", () => {
	const cs = (...values: number[]) =>
		values.map((value) =>
			game({
				teams: [
					team(0, { top: { csPerMinute: value } }),
					team(0, { top: { csPerMinute: value } }),
				],
			}),
		);

	it("reads each role's mean, P10 and P90 against the pro", () => {
		const row = rowOf(cs(8, 9, 8.5, 8.6, 8.4), "K42 top");
		expect(row.band).toBe("K42 top CS per minute (mean, P10, P90; pro 8.53)");
		expect(row.measured).toBe("8.50 / 8.00 / 9.00");
		expect(row.limit).toBe("mean within 5 %, 7.29 to 9.74");
		expect(row.holds).toBe(true);
	});

	it("holds with the mean within 5 % and the tails inside the pro P10 and P90", () => {
		expect(rowOf(cs(8.53), "K42 top").holds).toBe(true);
		expect(rowOf(cs(8.11), "K42 top").holds).toBe(true);
		expect(rowOf(cs(8.0), "K42 top").holds).toBe(false);
		expect(rowOf(cs(8.95), "K42 top").holds).toBe(true);
		expect(rowOf(cs(9.0), "K42 top").holds).toBe(false);
		// A mean near 8.5, but one tail outside the pro P10 or P90.
		expect(rowOf(cs(7.2, 7.2, ...Array(8).fill(8.85)), "K42 top").holds).toBe(
			false,
		);
		expect(rowOf(cs(9.8, 9.8, ...Array(8).fill(8.35)), "K42 top").holds).toBe(
			false,
		);
		expect(rowOf([], "K42 top").measured).toBe("0.00 / 0.00 / 0.00");
	});
});

describe("K41: levels", () => {
	it("reads the median level of each role at each minute against the pro", () => {
		const levels = (top: number) => ({
			5: [top, 1, 1, 1, 1, top, 1, 1, 1, 1],
		});
		const rows = rowsOf(
			[game({ levels: levels(5) }), game({ levels: levels(7) })],
			"K41 top level at 5 min",
		);
		expect(rows).toHaveLength(1);
		expect(rows[0]?.band).toMatch(/^K41 top level at 5 min \(pro \d+\)$/);
		expect(rows[0]?.measured).toBe("7");
		expect(rows[0]?.limit).toBe("pro within 1");
	});
});

describe("K1: the side with an edge", () => {
	const won = (blue: number, games: number) =>
		Array.from({ length: games }, (_, i) =>
			game({ winner: i < blue ? "blue" : "red" }),
		);

	it("reads the share of games of the favourite, which is blue", () => {
		expect(favouriteRow("control", won(7, 10))).toEqual({
			band: "K1 the side with +10 in control, % of games won",
			measured: "70.0",
			limit: "60 to 78",
			holds: true,
		});
	});

	it.each([
		["control", 59, false],
		["control", 60, true],
		["packaged", 78, true],
		["real-champions", 79, false],
		["real", 75, true],
		["real", 76, false],
	])("in %s, with %i % of the games, holds: %s", (pool, blue, holds) => {
		expect(favouriteRow(pool, won(blue, 100)).holds).toBe(holds);
	});
});
