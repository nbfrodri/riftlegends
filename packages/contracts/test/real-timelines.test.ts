import { describe, expect, it } from "vitest";
import { realTimelinesSchema } from "../draft/real-timelines";

const band = { taken: 4, more: 2, fewer: 1, moreBp: 5000, fewerBp: 2500 };
const perGame = { games: 3, per100: 133, p10: 0, p50: 1, p90: 3 };
const role = {
	games: 40,
	wardsPlacedBp: 4_200,
	wardsClearedBp: 1_100,
	controlWardsBp: 900,
	gd15: { games: 40, p10: -1_800, p50: 0, p90: 1_800 },
};
const roles = { top: role, jungle: role, mid: role, bot: role, support: role };
const baronSpans = (taken: number) =>
	[0, taken, 0].map((n) => ({ taken: n, upSeconds: 60 * n, perMinuteBp: 0 }));
const choice = { barons: 1, takes: 2, bp: 5_000 };
const choices = [choice, choice, choice];
const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	bands: {
		k19: { baron: band, inhibitor: band, tower: band },
		k20: [
			{ margin: "1", fights: 2, converted: 1, bp: 5000 },
			{ margin: "2", fights: 2, converted: 1, bp: 5000 },
			{ margin: "3+", fights: 2, converted: 2, bp: 10000 },
		],
		k21: {
			lateFights: { fights: 2, closed: 1, bp: 5000 },
			nexus: { games: 2, threeOrMore: 1, bp: 5000 },
		},
		k22: { deaths: 10, p10: 12, p50: 30, p90: 50 },
		k10: {
			leagues: { LCK: { fights: 9, squares: 29 } },
			zones: { fights: 12, jungle: 3, bp: 2500 },
		},
		k26: {
			chases: {
				two: { fights: 4, more: 1, bp: 2500 },
				three: { fights: 2, more: 2, bp: 10000 },
			},
		},
		k35: {
			firstDragon: { games: 3, p10: 330, p50: 420, p90: 600 },
			firstBaron: { games: 2, p10: 1250, p50: 1300, p90: 1700 },
			soul: { games: 1, bp: 3333 },
			elder: { games: 0, bp: 0 },
			baron: {
				perGame: [0, 1, 2, 0, 0, 0],
				alone: {
					first: baronSpans(3),
					later: baronSpans(1),
				},
				afterPick: {
					first: baronSpans(2),
					later: baronSpans(1),
				},
				won: {
					lone: { fights: 4, barons: 1, bp: 2500 },
					more: { fights: 2, barons: 1, bp: 5000 },
				},
				afterFight: {
					first: [choices, choices, choices],
					later: [choices, choices, choices],
					open: choices,
				},
			},
			dragonWait: {
				first: {
					taken: 3,
					converted: 1,
					upSeconds: 400,
					censored: { taken: 1, seconds: 60 },
					perMinuteBp: 3624,
				},
				later: {
					taken: 6,
					converted: 2,
					upSeconds: 300,
					censored: { taken: 3, seconds: 90 },
					perMinuteBp: 6988,
				},
			},
		},
		k38: {
			games: 3,
			fewer: { games: 1, bp: 3333 },
			fewWinners: { games: 0, bp: 0 },
			untouchedLosers: { games: 1, bp: 3333 },
		},
		k44: [
			{
				from: 14,
				fights: 8,
				per100Minutes: 46,
				cleanBp: 7500,
				tradeBp: 1250,
				evenBp: 1250,
				fourPlusBp: 1250,
				fiveBp: 0,
			},
			{
				from: 25,
				fights: 6,
				per100Minutes: 52,
				cleanBp: 6667,
				tradeBp: 3333,
				evenBp: 0,
				fourPlusBp: 3333,
				fiveBp: 1667,
			},
		],
		k45: {
			all: { games: 3, p10: 17, p50: 25, p90: 96 },
			byDuration: [
				{ from: 0, games: 1, p10: 28, p50: 28, p90: 28 },
				{ from: 25, games: 1, p10: 25, p50: 25, p90: 25 },
				{ from: 30, games: 1, p10: 24, p50: 24, p90: 24 },
				{ from: 35, games: 0, p10: 0, p50: 0, p90: 0 },
				{ from: 40, games: 0, p10: 0, p50: 0, p90: 0 },
			],
		},
		k46: {
			games: 3,
			loserDead: [
				{ games: 0, bp: 0 },
				{ games: 1, bp: 3333 },
				{ games: 0, bp: 0 },
				{ games: 1, bp: 3333 },
				{ games: 0, bp: 0 },
				{ games: 1, bp: 3333 },
			],
		},
	},
	pace: {
		gold: {
			minutes: [
				{
					minute: 5,
					games: 3,
					team: { p10: 2400, p50: 2500, p90: 2600 },
					winner: { p10: 2500, p50: 2550, p90: 2600 },
					loser: { p10: 2400, p50: 2450, p90: 2500 },
				},
			],
			end: {
				games: 3,
				team: { p10: 50000, p50: 60000, p90: 70000 },
				winner: { p10: 60000, p50: 65000, p90: 70000 },
				loser: { p10: 50000, p50: 55000, p90: 60000 },
			},
		},
		spans: [
			{ from: 0, towers100: 5, inhibitors100: 0 },
			{ from: 5, towers100: 50, inhibitors100: 0 },
		],
		towers: {
			games: 3,
			perGame: { games: 3, p10: 9, p50: 12, p90: 15 },
			winner100: 910,
			loser100: 270,
		},
		firstTower: { games: 3, p10: 770, p50: 946, p90: 1100 },
		firstInhibitor: { games: 3, p10: 1480, p50: 1819, p90: 2200 },
		winnerInhibitorToEnd: { games: 3, p10: 0, p50: 42, p90: 306 },
		comebacks: { games: 3, won: 1, wonBp: 3333 },
	},
	base: {
		laneTowers: {
			minutes: Array.from({ length: 12 }, (_, index) => ({
				minute: 14 + index,
				games: 3,
				towers100: 30,
				winner100: 20,
			})),
			winner: [20, 22, 25].map((minute) => ({
				minute,
				games: 3,
				p25: 1,
				p50: 2,
				p75: 3,
			})),
		},
		baron: {
			barons: 4,
			per100Games: 133,
			inhibitor: 2,
			inhibitorBp: 5000,
			win: 1,
			winBp: 2500,
		},
		nexusLine: {
			toFirstTower: { games: 2, p10: 5, p50: 9, p90: 20 },
			toSecondTower: { games: 2, p10: 2, p50: 4, p90: 8 },
			toNexus: { games: 2, p10: 6, p50: 10, p90: 30 },
		},
		firstInhibitor: {
			games: 3,
			byAlive: [
				{ games: 1, bp: 3333, end30Bp: 10000, end60Bp: 10000 },
				{ games: 0, bp: 0, end30Bp: 0, end60Bp: 0 },
				{ games: 0, bp: 0, end30Bp: 0, end60Bp: 0 },
				{ games: 1, bp: 3333, end30Bp: 0, end60Bp: 10000 },
				{ games: 0, bp: 0, end30Bp: 0, end60Bp: 0 },
				{ games: 1, bp: 3333, end30Bp: 0, end60Bp: 0 },
			],
		},
	},
	variety: {
		moments: { all: perGame, before14: perGame },
		single: {
			before14: perGame,
			from14: perGame,
			from14Roles: { top: 3, jungle: 2, mid: 2, bot: 1, support: 2 },
			from14Zones: {
				"lane-top": 3,
				"lane-mid": 1,
				"lane-bot": 1,
				"own-jungle": 2,
				"enemy-jungle": 1,
				river: 1,
				pit: 0,
				base: 1,
			},
		},
		ganks: perGame,
		plates: { perGame, spans: [{ from: 0, plates100: 300 }] },
		grubs: {
			games: 3,
			takenPer100: 200,
			sweepBp: 6667,
			splitBp: 3333,
			noneBp: 0,
		},
		dives: {
			kills: perGame,
			killsBefore14: perGame,
			diverDeaths: perGame,
			successBp: 5000,
		},
		invades: { kills: perGame, level1: { deaths: 1, gamesWith: 1, bp: 3333 } },
		roams: perGame,
		loneGanks: { kills: 4, lone: 2, bp: 5000 },
	},
	kills: {
		unassisted: { games: 100, per100: 108, p10: 0, p50: 1, p90: 3 },
		shutdowns: {
			games: 100,
			per100: 175,
			p10: 0,
			p50: 1,
			p90: 4,
			withBp: 7838,
		},
		aces: { games: 100, total: 91, withBp: 6543 },
		streaks: { games: 100, fiveBp: 8024, sevenBp: 3911 },
		weights: {
			kills: [1000, 1200, 1300, 1500, 1600, 1700, 1900, 2200],
			shares: { top: 1800, jungle: 2200, mid: 2500, bot: 3000, support: 500 },
		},
	},
	levelCurve: {
		top: [10, 20],
		jungle: [10, 20],
		mid: [10, 20],
		bot: [10, 20],
		support: [10, 20],
	},
	roles,
};

describe("realTimelinesSchema", () => {
	it("accepts aggregates", () => {
		expect(realTimelinesSchema.parse(file)).toEqual(file);
	});
	it("requires the ward split and GD@15 spread per role (plan 42, D10)", () => {
		const { roles: _, ...withoutRoles } = file;
		expect(() => realTimelinesSchema.parse(withoutRoles)).toThrow();
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				roles: { ...roles, mid: { ...role, wardsPlacedBp: -1 } },
			}),
		).toThrow();
		expect(() =>
			realTimelinesSchema.parse({ ...file, roles: { top: role } }),
		).toThrow();
	});
	it.each([
		{ p10: 1800, p50: 0, p90: -1800 },
		{ p10: 1800, p50: 0, p90: 1800 },
		{ p10: -1800, p50: 0, p90: -1800 },
	])("rejects unordered GD@15 percentiles (D10): %j", (percentiles) => {
		const gd15 = { ...role.gd15, ...percentiles };
		expect(
			realTimelinesSchema.safeParse({
				...file,
				roles: { ...roles, mid: { ...role, gd15 } },
			}).success,
		).toBe(false);
	});
	it("accepts equal GD@15 percentiles (D10)", () => {
		const gd15 = { games: 1, p10: -100, p50: -100, p90: -100 };
		expect(
			realTimelinesSchema.safeParse({
				...file,
				roles: { ...roles, mid: { ...role, gd15 } },
			}).success,
		).toBe(true);
	});
	it("requires the same number of minutes for every role", () => {
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				levelCurve: { ...file.levelCurve, top: [10] },
			}),
		).toThrow();
	});
	it("rejects levels outside 1 to 20 and basis points above 10000", () => {
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				levelCurve: { ...file.levelCurve, top: [10, 210] },
			}),
		).toThrow();
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				bands: { ...file.bands, k22: { ...file.bands.k22, p50: -1 } },
			}),
		).toThrow();
	});
	it("keeps the pro plays out: they have their own file (#1396)", () => {
		const fightKillers = { top: 1, jungle: 0, mid: 0, bot: 0, support: 0 };
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				variety: { ...file.variety, fightKillers },
			}),
		).toThrow();
	});
	it("requires the kinds of play per game (#1394), with every pick zone", () => {
		const { variety, ...older } = file;
		expect(() => realTimelinesSchema.parse(older)).toThrow();
		const { river: _, ...zones } = variety.single.from14Zones;
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				variety: {
					...variety,
					single: { ...variety.single, from14Zones: zones },
				},
			}),
		).toThrow();
	});
	it("requires K35 and rejects a share above 100 %", () => {
		const { k35, ...older } = file.bands;
		expect(() =>
			realTimelinesSchema.parse({ ...file, bands: older }),
		).toThrow();
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				bands: {
					...file.bands,
					k35: { ...k35, soul: { games: 1, bp: 10_001 } },
				},
			}),
		).toThrow();
	});
	it("requires K38 and rejects a share above 100 %", () => {
		const { k38, ...older } = file.bands;
		expect(() =>
			realTimelinesSchema.parse({ ...file, bands: older }),
		).toThrow();
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				bands: {
					...file.bands,
					k38: { ...k38, fewer: { games: 1, bp: 10_001 } },
				},
			}),
		).toThrow();
	});
	it("requires K44 to K46 with their fixed lengths", () => {
		for (const band of ["k44", "k45", "k46"] as const) {
			const { [band]: _, ...older } = file.bands;
			expect(() =>
				realTimelinesSchema.parse({ ...file, bands: older }),
			).toThrow();
		}
		const { k44, k45, k46 } = file.bands;
		// Two spans of fights, five duration buckets, zero to five dead.
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				bands: { ...file.bands, k44: [k44[0]] },
			}),
		).toThrow();
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				bands: {
					...file.bands,
					k45: { ...k45, byDuration: k45.byDuration.slice(1) },
				},
			}),
		).toThrow();
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				bands: {
					...file.bands,
					k46: { ...k46, loserDead: [...k46.loserDead, { games: 0, bp: 0 }] },
				},
			}),
		).toThrow();
	});
	it("rejects a K44 share above 100 %", () => {
		const [early, late] = file.bands.k44;
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				bands: {
					...file.bands,
					k44: [{ ...early, cleanBp: 10_001 }, late],
				},
			}),
		).toThrow();
	});
	it("requires the pace aggregates and rejects per-game gold", () => {
		const { pace, ...older } = file;
		expect(() => realTimelinesSchema.parse(older)).toThrow();
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				pace: { ...pace, gold: { ...pace.gold, perGame: [[1, 2]] } },
			}),
		).toThrow();
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				pace: { ...pace, firstTower: { ...pace.firstTower, p50: -1 } },
			}),
		).toThrow();
	});
	it("requires the base aggregates with their fixed lengths", () => {
		const { base, ...older } = file;
		expect(() => realTimelinesSchema.parse(older)).toThrow();
		const broken = [
			// One lane-tower minute short of 14 to 25.
			{
				...base,
				laneTowers: {
					...base.laneTowers,
					minutes: base.laneTowers.minutes.slice(1),
				},
			},
			// Minutes 20, 22 and 25 for the winner's towers.
			{
				...base,
				laneTowers: {
					...base.laneTowers,
					winner: base.laneTowers.winner.slice(1),
				},
			},
			// Zero to five defenders alive.
			{
				...base,
				firstInhibitor: {
					...base.firstInhibitor,
					byAlive: base.firstInhibitor.byAlive.slice(1),
				},
			},
			{ ...base, baron: { ...base.baron, inhibitorBp: 10_001 } },
			{
				...base,
				nexusLine: {
					...base.nexusLine,
					toNexus: { ...base.nexusLine.toNexus, p50: -1 },
				},
			},
		];
		for (const candidate of broken)
			expect(() =>
				realTimelinesSchema.parse({ ...file, base: candidate }),
			).toThrow();
	});
	it("rejects per-game data in the base aggregates", () => {
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				base: { ...file.base, baron: { ...file.base.baron, seconds: [1500] } },
			}),
		).toThrow();
	});
	it("rejects LPL, which has no timelines", () => {
		expect(() =>
			realTimelinesSchema.parse({ ...file, games: { LPL: 3 } }),
		).toThrow();
	});
});
