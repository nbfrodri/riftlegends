import { describe, expect, it } from "vitest";
import { realProPlaysSchema } from "../draft/real-pro-plays";

/** 60 counts with one converted fight at `second`. */
const delays60 = (second: number) =>
	Array.from({ length: 60 }, (_, i) => (i + 1 === second ? 1 : 0));
const none16 = Array.from({ length: 16 }, () => 0);
/** 16 counts with `n` kills at `index`. */
const one = (index: number, n: number) =>
	none16.map((zero, i) => (i === index ? n : zero));
const noSets = {
	top: none16,
	jungle: none16,
	mid: none16,
	bot: none16,
	support: none16,
};
const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	killers: {
		hunt: { top: 2, jungle: 3, mid: 2, bot: 2, support: 1 },
		fight: { top: 3, jungle: 3, mid: 4, bot: 5, support: 1 },
		gank: {
			"lane-top": { top: 1, jungle: 2, mid: 0, bot: 0, support: 0 },
			"lane-mid": { top: 0, jungle: 1, mid: 1, bot: 0, support: 0 },
			"lane-bot": { top: 0, jungle: 1, mid: 0, bot: 1, support: 1 },
		},
	},
	assistSets: {
		hunt: { ...noSets, mid: one(10, 2) },
		fight: { ...noSets, bot: one(11, 3) },
		gank: {
			"lane-top": { ...noSets, jungle: one(1, 1) },
			"lane-mid": noSets,
			"lane-bot": { ...noSets, bot: one(10, 2) },
		},
	},
	conversionDelays: [delays60(30), delays60(20), delays60(15)],
	trades: [
		[90, 10],
		[60, 30, 7],
		[48, 34, 15, 4],
		[44, 34, 16, 5, 2],
		[39, 37, 18, 5, 1, 0],
	],
	deathOrder: [
		[367, 368, 186],
		[233, 652, 89],
		[223, 1153, 35],
	],
	deathGaps: [
		1878, 3582, 3245, 2742, 2195, 1716, 1347, 1139, 849, 677, 555, 400, 352,
		301, 273, 237,
	],
	fightRate: [
		[2438, 843, 1239120],
		[4111, 1007, 1130339],
		[4318, 1643, 801982],
	],
	firstInhibitors: { baron: [678, 362, 25], other: [665, 66, 22] },
	earlyTrades: [
		[0, 380],
		[330, 260, 60],
		[120, 90, 40, 10],
		[30, 25, 12, 5, 2],
		[10, 8, 4, 2, 1, 0],
	],
	firstInhibitorMinutes: {
		taken: [1, 10, 31, 70, 88, 122, 105, 124, 131, 134],
		seconds: [
			102000, 101000, 100000, 99000, 98000, 96000, 93000, 90000, 86000, 82000,
		],
	},
	inhibitors: { all: [0, 940, 490, 200], later: [980, 470, 200] },
	baseTurrets: { all: [0, 800, 580, 300], before25: 360 },
	openBase: { inhibitors: 200, seconds: 105_000 },
	sieges: {
		rate: [
			[10375, 3716654],
			[5109, 3040275],
			[3404, 2449529],
			[1663, 1306833],
			[715, 627212],
		],
		plates: [12054, 4924, 2152, 2136],
		pokes: [6373, 3889],
	},
	dives: {
		rate: [
			[696, 7744085],
			[394, 9714914],
		],
		outcomes: [929, 49, 112],
		under: {
			gank: [1632, 3088],
			lane: [277, 3261],
			earlyFight: [188, 3458],
			hunt: [625, 5966],
			fight: [1507, 20941],
		},
	},
	laneKills: [402, 224, 1081],
	killerWeights: {
		kills: [1000, 1200, 1300, 1500, 1600, 1700, 1900, 2200],
		roles: { top: 1010, jungle: 1000, mid: 990, bot: 970, support: 1100 },
	},
	invades: {
		minutes: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
		victims: { top: 1, jungle: 2, mid: 3, bot: 4, support: 5 },
		killers: { top: 5, jungle: 4, mid: 3, bot: 2, support: 1 },
		level1: {
			victims: { top: 12, jungle: 15, mid: 17, bot: 23, support: 31 },
			games: 77,
		},
	},
	roams: {
		situations: [500, 400, 600],
		plays: [120, 90, 160],
		roamers: [80, 40],
		killers: { top: 30, jungle: 0, mid: 200, bot: 40, support: 50 },
		victims: {
			"lane-top": { top: 60, jungle: 26, mid: 11, bot: 13, support: 18 },
			"lane-mid": { top: 2, jungle: 4, mid: 37, bot: 7, support: 8 },
			"lane-bot": { top: 4, jungle: 23, mid: 20, bot: 74, support: 56 },
		},
		kinds: {
			mid: [100, 62, 105, 98, 110, 140],
			support: [90, 80, 100, 130, 105, 100],
		},
	},
};

describe("realProPlaysSchema (#1396)", () => {
	it("accepts the killers, the assistant sets and the conversion delays", () => {
		expect(realProPlaysSchema.parse(file)).toEqual(file);
	});
	it("gives each killer's role 16 assistant sets", () => {
		const withSets = (mid: number[]) => ({
			...file,
			assistSets: { ...file.assistSets, hunt: { ...noSets, mid } },
		});
		expect(() => realProPlaysSchema.parse(withSets(one(3, 1)))).not.toThrow();
		expect(() => realProPlaysSchema.parse(withSets([1, 2, 3]))).toThrow();
		expect(() => realProPlaysSchema.parse(withSets(one(3, -1)))).toThrow();
	});
	it("has 60 delays for each margin: 1, 2 and 3+", () => {
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				conversionDelays: [delays60(30), delays60(20)],
			}),
		).toThrow();
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				conversionDelays: [delays60(30), delays60(20), [1, 2]],
			}),
		).toThrow();
	});
	it("counts the winner's deaths from 0 to the loser's, for the loser losing 1 to 5", () => {
		const [one, two, three, four] = file.trades;
		expect(() =>
			realProPlaysSchema.parse({ ...file, trades: [one, two, three, four] }),
		).toThrow();
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				trades: [one, [60, 30], three, four, file.trades[4]],
			}),
		).toThrow();
	});
	it("orders the deaths for the loser losing 2, 3 and 4 or more, and spaces them 0 to 15 s (#1467)", () => {
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				deathOrder: file.deathOrder.slice(0, 2),
			}),
		).toThrow();
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				deathGaps: file.deathGaps.slice(0, 15),
			}),
		).toThrow();
	});
	it("counts the fights, those in a lane and the seconds of three phases, and first inhibitors by players up (#1465, K19)", () => {
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				fightRate: file.fightRate.slice(0, 2),
			}),
		).toThrow();
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				fightRate: [
					[1, 2],
					[1, 2],
					[1, 2],
				],
			}),
		).toThrow();
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				firstInhibitors: { baron: [1, 2], other: [1, 2, 3] },
			}),
		).toThrow();
	});
	it("counts the first inhibitors and the seconds played of ten minutes from 20:00 (K19)", () => {
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				firstInhibitorMinutes: {
					...file.firstInhibitorMinutes,
					taken: file.firstInhibitorMinutes.taken.slice(0, 9),
				},
			}),
		).toThrow();
	});
	it("counts the open-base inhibitors and seconds, never negative (#1474)", () => {
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				openBase: { inhibitors: -1, seconds: 0 },
			}),
		).toThrow();
	});
	it("counts the games by their base turrets, never empty (#1474)", () => {
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				baseTurrets: { all: [], before25: 0 },
			}),
		).toThrow();
	});
	it("counts the games by their inhibitors, never empty or negative (#1474)", () => {
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				inhibitors: { all: [], later: [1] },
			}),
		).toThrow();
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				inhibitors: { all: [1], later: [-1] },
			}),
		).toThrow();
	});
	it("keeps the early trades in five rows like the trades (K20)", () => {
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				earlyTrades: file.earlyTrades.slice(0, 4),
			}),
		).toThrow();
	});
	it("leaves the gank moments to their own file (#1535)", () => {
		expect(() =>
			realProPlaysSchema.parse({ ...file, gankTrades: {} }),
		).toThrow();
	});
	it("counts the sieges and seconds of five phases, the plates of each siege and the pokes (E3)", () => {
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				sieges: { ...file.sieges, rate: file.sieges.rate.slice(0, 4) },
			}),
		).toThrow();
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				sieges: { ...file.sieges, plates: [1, 2, 3] },
			}),
		).toThrow();
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				sieges: { ...file.sieges, pokes: [1, -1] },
			}),
		).toThrow();
	});
	it("counts the dive plays and seconds before and from 14:00, their outcomes and the kills under a tower by kind of play (E4)", () => {
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				dives: { ...file.dives, rate: file.dives.rate.slice(0, 1) },
			}),
		).toThrow();
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				dives: { ...file.dives, outcomes: [1, 2] },
			}),
		).toThrow();
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				dives: {
					...file.dives,
					under: { ...file.dives.under, fight: [1, 2, 3] },
				},
			}),
		).toThrow();
	});
	it("counts the lone kills in the victim's jungle by minute from 2:00 to 14:00, with their victims and killers, and the level-1 deaths (E5)", () => {
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				invades: { ...file.invades, minutes: file.invades.minutes.slice(1) },
			}),
		).toThrow();
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				invades: { ...file.invades, victims: { top: 1 } },
			}),
		).toThrow();
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				invades: {
					...file.invades,
					level1: { ...file.invades.level1, games: -1 },
				},
			}),
		).toThrow();
	});
	it("counts the roams by lane, with their situations, roamers, killers and victims (E6)", () => {
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				roams: { ...file.roams, plays: [1, 2] },
			}),
		).toThrow();
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				roams: { ...file.roams, roamers: [1, -1] },
			}),
		).toThrow();
		// One rate per champion kind, for the mid and the support.
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				roams: { ...file.roams, kinds: { ...file.roams.kinds, mid: [1, 2] } },
			}),
		).toThrow();
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				roams: { ...file.roams, kinds: { mid: file.roams.kinds.mid } },
			}),
		).toThrow();
		expect(() =>
			realProPlaysSchema.parse({
				...file,
				roams: {
					...file.roams,
					victims: { ...file.roams.victims, "lane-mid": { mid: 1 } },
				},
			}),
		).toThrow();
	});
	it("rejects per-game data and unknown fields", () => {
		expect(() =>
			realProPlaysSchema.parse({ ...file, games: [{ id: "x" }] }),
		).toThrow();
		expect(() => realProPlaysSchema.parse({ ...file, perGame: [] })).toThrow();
	});
});
