import { describe, expect, it } from "vitest";
import {
	CONTRACT_VERSION,
	decodeFact,
	draftCommands,
	draftFacts,
	draftQueries,
	encodeFact,
	LOW_RELEVANCE,
	MAP_ZONES,
	MATCH_EVENTS,
	matchContent,
	matchPlan,
	matchView,
	PLAYER_ATTRIBUTES,
	parseCommand,
	parseQuery,
	STAFF_ATTRIBUTES,
	seriesSummary,
} from "../index";

const command = (kind: string, payload: unknown) => ({
	v: CONTRACT_VERSION,
	kind,
	sessionId: 1,
	expectedPosition: 0,
	payload,
});

const roundTrips = (fact: object) =>
	expect(decodeFact(draftFacts, encodeFact(fact))).toEqual(fact);
const rejects = (fact: object) =>
	expect(() => decodeFact(draftFacts, encodeFact(fact))).toThrow();

describe("match.play", () => {
	it("accepts an empty payload and rejects a supplied winner", () => {
		expect(parseCommand(draftCommands, command("match.play", {})).ok).toBe(
			true,
		);
		expect(
			parseCommand(draftCommands, command("match.play", { winner: "t1" })).ok,
		).toBe(false);
	});

	it("accepts a full strategy", () => {
		const strategy = { tempo: "fast", objectives: "dragon", risk: "risky" };
		expect(
			parseCommand(draftCommands, command("match.play", { strategy })).ok,
		).toBe(true);
	});

	it.each([
		null,
		{ tempo: "fast" },
		{ tempo: "quick", objectives: "dragon", risk: "safe" },
		{ tempo: "fast", objectives: "herald", risk: "safe" },
		{ tempo: "fast", objectives: "dragon", risk: "high" },
		{ tempo: "fast", objectives: "dragon", risk: "safe", team: "t1" },
	])("rejects an invalid strategy (%j)", (strategy) => {
		expect(
			parseCommand(draftCommands, command("match.play", { strategy })).ok,
		).toBe(false);
	});
});

describe("match.plan", () => {
	it("queries the current game without accepting a game parameter", () => {
		const query = { v: CONTRACT_VERSION, kind: "match.plan", sessionId: 1 };
		expect(parseQuery(draftQueries, { ...query, params: {} }).ok).toBe(true);
		expect(parseQuery(draftQueries, { ...query, params: { game: 2 } }).ok).toBe(
			false,
		);
	});

	it("validates the suggested strategy and signed integer causes", () => {
		const view = {
			game: 1,
			team: "t1",
			strategy: { tempo: "slow", objectives: "baron", risk: "safe" },
			causes: [{ key: "tempo.own.late", points: -20000 }],
			compositions: {
				own: {
					identities: ["collapse", "ambush"],
					plays: [{ play: "engage", when: "from14", percent: 47 }],
				},
				rival: { identities: [], plays: [] },
			},
		};
		expect(matchPlan.parse(view)).toEqual(view);
		expect(
			matchPlan.safeParse({
				...view,
				causes: [{ key: "tempo.own.late", points: -0.5 }],
			}).success,
		).toBe(false);
	});
});

describe("match.started", () => {
	const profile = {
		phases: { early: 52000, mid: 48000, late: 61000 },
		contests: {
			lane: 50000,
			jungle: 47000,
			fight: 55000,
			objective: 51000,
			siege: 49000,
		},
	};
	const fact = {
		type: "match.started",
		position: 30,
		game: 1,
		blue: "t1",
		red: "geng",
		profiles: { blue: profile, red: profile },
	};

	it("round-trips with a profile per side", () => roundTrips(fact));

	it("round-trips with the Farming of the junglers (#2247)", () =>
		roundTrips({
			...fact,
			jungle: { farming: { blue: 80, red: 60 }, edge: 250 },
		}));

	it("rejects a profile without a phase", () => {
		const { late: _, ...phases } = profile.phases;
		rejects({
			...fact,
			profiles: { blue: { ...profile, phases }, red: profile },
		});
	});
});

const conversion = {
	cost: {
		tower: 11,
		inhibitor: 9,
		nexus: 9,
		dragon: 11,
		herald: 9,
		baron: 14,
		elder: 14,
	},
	commit: [6000, 9000, 10_000, 10_000, 10_000],
	closeWithUp: 2,
	nexusFrom: 21,
};

/** Death timer of the wiki (issue #528): BRW in tenths of a second, TIF in thousandths of a point. */
const deathTimer = {
	brw: [
		100, 100, 120, 120, 140, 160, 200, 250, 280, 325, 350, 375, 400, 425, 450,
		475, 500, 525,
	],
	step: 30,
	tif: [
		{ from: 900, base: 0, perStep: 425 },
		{ from: 1800, base: 12_750, perStep: 300 },
		{ from: 2700, base: 21_750, perStep: 1450 },
	],
	cap: 50_000,
};
/** Presence per role, per 10,000, of every contest (issue #529). */
const presence = {
	lane: {
		top: { top: 10_000, jungle: 0, mid: 0, bot: 0, support: 0 },
		mid: { top: 0, jungle: 0, mid: 10_000, bot: 0, support: 0 },
		bot: { top: 0, jungle: 0, mid: 0, bot: 6000, support: 4000 },
	},
	jungle: { top: 1500, jungle: 4000, mid: 1500, bot: 1000, support: 2000 },
	fight: { top: 2000, jungle: 2000, mid: 2000, bot: 2200, support: 1800 },
	objective: { top: 1500, jungle: 3000, mid: 2000, bot: 2000, support: 1500 },
	siege: { top: 2000, jungle: 1500, mid: 2000, bot: 2500, support: 2000 },
};
/** Experience of a game (#338): the table of levels 2 to 18 and its sources. */
const experience = {
	levels: [
		280, 660, 1140, 1720, 2400, 3180, 4060, 5040, 6120, 7300, 8580, 9960, 11440,
		13020, 14700, 16480, 18360,
	],
	farm: { top: 500, jungle: 420, mid: 500, bot: 400, support: 260 },
	kill: 55,
	assist: 25,
	objectives: { grub: 25, dragon: 100, herald: 100, baron: 300, elder: 200 },
};
const item = (cost: number, haste = 0) => ({ cost, haste });
/** The generic items of #338, with their price and ability haste. */
const items = {
	boots: item(1100),
	crit: item(3100),
	fighter: item(3100, 15),
	mage: item(3000, 15),
	tank: item(2800, 10),
	utility: item(2300, 20),
	armor: item(2700),
	magicResist: item(2800, 10),
	antiHeal: item(2900),
};

describe("match.event", () => {
	const fact = {
		type: "match.event",
		position: 31,
		game: 1,
		minute: 6,
		second: 42,
		kind: "kill",
		side: "blue",
		zone: "lane-bot",
		kills: [
			{ killer: "gumayusi", victim: "ruler", assists: ["keria", "oner"] },
		],
		gold: { blue: 400, red: 0 },
		chance: 5600,
		causes: [
			{ key: "lanes", points: 4000 },
			{ key: "matchup", points: -1500 },
		],
	};

	it("round-trips with its second, zone, kills and causes", () =>
		roundTrips(fact));

	it("stores the second a victim comes back, and still reads logs without it", () => {
		const [kill] = fact.kills;
		roundTrips({ ...fact, kills: [{ ...kill, respawnAt: 412 }] });
		roundTrips(fact);
	});

	it("lists the roles that were down, and still reads logs without them", () => {
		roundTrips({
			...fact,
			down: { blue: ["jungle"], red: [] },
		});
		roundTrips(fact);
		rejects({ ...fact, down: { blue: ["coach"], red: [] } });
		rejects({ ...fact, down: { blue: [], red: [] } });
	});

	it("lists who struggled with their mental, by side, and still reads logs without it (#767)", () => {
		roundTrips({
			...fact,
			struggled: {
				blue: [{ role: "mid", cause: "composure" }],
				red: [
					{ role: "top", cause: "resilience" },
					{ role: "bot", cause: "focus" },
					{ role: "support", cause: "experience" },
				],
			},
		});
		roundTrips(fact);
		rejects({ ...fact, struggled: { blue: [], red: [] } });
		rejects({
			...fact,
			struggled: { blue: [{ role: "mid", cause: "lanes" }], red: [] },
		});
		rejects({
			...fact,
			struggled: { blue: [{ role: "coach", cause: "focus" }], red: [] },
		});
		const six = Array.from({ length: 6 }, () => ({
			role: "mid" as const,
			cause: "focus" as const,
		}));
		rejects({ ...fact, struggled: { blue: six, red: [] } });
	});

	it("lists who coordinated a play poorly as a struggle with communication (#768)", () => {
		roundTrips({
			...fact,
			struggled: {
				blue: [{ role: "support", cause: "communication" }],
				red: [],
			},
		});
	});

	it("records the ultimates spent and the ones on cooldown, and still reads logs without them (#339)", () => {
		roundTrips({
			...fact,
			spent: {
				blue: [{ role: "jungle", resource: "ult", readyAt: 512 }],
				red: [],
			},
			onCooldown: { blue: [], red: [{ role: "mid", resource: "ult" }] },
		});
		roundTrips(fact);
		rejects({ ...fact, spent: { blue: [], red: [] } });
		rejects({ ...fact, onCooldown: { blue: [], red: [] } });
		rejects({
			...fact,
			spent: {
				blue: [{ role: "mid", resource: "dance", readyAt: 1 }],
				red: [],
			},
		});
		rejects({
			...fact,
			spent: { blue: [{ role: "mid", resource: "ult", readyAt: -1 }], red: [] },
		});
	});

	it("records summoner spells spent and on cooldown as resources too (#374)", () => {
		const spells = ["flash", "teleport", "ignite", "heal"] as const;
		roundTrips({
			...fact,
			spent: {
				blue: [
					{ role: "mid", resource: "ult", readyAt: 700 },
					...spells.map((resource) => ({
						role: "mid" as const,
						resource,
						readyAt: 900,
					})),
				],
				red: [{ role: "top", resource: "flash", readyAt: 880 }],
			},
			onCooldown: { blue: [], red: [{ role: "jungle", resource: "flash" }] },
		});
		// Five players with an ultimate and two spells each.
		const full = Array.from({ length: 15 }, () => ({
			role: "mid" as const,
			resource: "flash" as const,
		}));
		roundTrips({ ...fact, onCooldown: { blue: full, red: [] } });
		rejects({
			...fact,
			onCooldown: { blue: [...full, full[0]], red: [] },
		});
	});

	it("carries a structure tier for towers", () =>
		roundTrips({
			...fact,
			kind: "tower",
			zone: "lane-top",
			kills: [],
			tier: 1,
		}));

	it("carries who started a dive and the tower it went under (plan 45, E4)", () =>
		roundTrips({
			...fact,
			kind: "dive",
			zone: "lane-bot",
			tier: 2,
			initiator: "red",
		}));

	it("carries an invade into the rival's jungle (plan 45, E5)", () =>
		roundTrips({
			...fact,
			kind: "invade",
			zone: "jungle-red-top",
		}));

	it("carries a roam and the role that left its lane (plan 45, E6)", () => {
		roundTrips({
			...fact,
			kind: "roam",
			zone: "lane-bot",
			roamer: "mid",
		});
		// A log from before E6 has no roamer (V21).
		roundTrips({ ...fact, kind: "roam", zone: "lane-top" });
		rejects({ ...fact, kind: "roam", zone: "lane-top", roamer: "coach" });
	});

	it("types a dragon by its element, and still reads logs without it (#910)", () => {
		const dragon = { ...fact, kind: "dragon", zone: "dragon-pit", kills: [] };
		for (const drake of [
			"infernal",
			"mountain",
			"ocean",
			"cloud",
			"hextech",
			"chemtech",
		])
			roundTrips({ ...dragon, drake });
		// A log of SIM_VERSION 28 has no element (O14).
		roundTrips(dragon);
		rejects({ ...dragon, drake: "elder" });
	});

	it("covers every kind of event and zone the minimap needs", () => {
		for (const kind of ["kill", "fight", "tower", "inhibitor", "nexus"]) {
			expect(MATCH_EVENTS).toContain(kind);
		}
		for (const kind of ["grub", "dragon", "herald", "baron", "elder"]) {
			expect(MATCH_EVENTS).toContain(kind);
		}
		for (const zone of ["lane-top", "dragon-pit", "baron-pit", "base-red"]) {
			expect(MAP_ZONES).toContain(zone);
		}
		expect(MAP_ZONES.filter((z) => z.startsWith("jungle-"))).toHaveLength(4);
	});

	it.each([
		["a second past 59", { second: 60 }],
		["an unknown zone", { zone: "fountain" }],
		["an unknown kind", { kind: "pentakill" }],
		["an unknown initiator", { initiator: "green" }],
		["a chance above 10,000", { chance: 10001 }],
		["a tower tier above 4", { kind: "tower", tier: 5 }],
		["a negative minute", { minute: -1 }],
	])("rejects %s", (_, change) => rejects({ ...fact, ...change }));
});

describe("match.ended", () => {
	const line = {
		player: "faker",
		team: "t1",
		champion: "azir",
		kills: 4,
		deaths: 1,
		assists: 9,
		gold: 14200,
		damage: 28500,
		participation: 8125,
		vision: 40,
		rating: 84,
	};
	const fact = {
		type: "match.ended",
		position: 90,
		game: 1,
		winner: "t1",
		duration: 1934,
		players: [line],
		decisive: [
			{ event: 61, swing: 1800 },
			{ event: 44, swing: 1200 },
		],
	};

	it("round-trips with player stats and the decisive contests", () =>
		roundTrips(fact));

	it("round-trips with and without the marks of plan 42 (C1, #1332, #1374)", () => {
		roundTrips({
			...fact,
			players: [
				{
					...line,
					cs: 301,
					gold10: 3900,
					cs10: 92,
					xp10: 4800,
					gold15: 6100,
					cs15: 141,
					xp15: 8200,
					damageTaken: 21400,
					soloKills: 1,
					firstBlood: "kill",
					wardsPlaced: 12,
					wardsCleared: 5,
					controlWards: 4,
				},
				// A game that ended before 10:00 has no marks.
				{ ...line, cs: 60, damageTaken: 900, firstBlood: "assist" },
			],
			firsts: { tower: "blue", dragon: "red", herald: null, baron: null },
			dragons: { blue: 3, red: 1 },
		});
	});

	it.each([
		["a first blood that is neither kill nor assist", { firstBlood: "death" }],
		["no solo kill written as 0", { soloKills: 0 }],
		["a CS that is not whole", { cs: 10.5 }],
	])("rejects %s", (_, change) =>
		rejects({ ...fact, players: [{ ...line, ...change }] }),
	);

	it("rejects firsts without every objective", () =>
		rejects({ ...fact, firsts: { tower: "blue" } }));

	it("stores each player's final level and items, and reads logs without them (#338)", () => {
		roundTrips({
			...fact,
			players: [{ ...line, level: 16, items: ["mage", "boots", "mage"] }],
		});
		roundTrips(fact);
	});

	it.each([
		[
			"a participation above 100 %",
			{ players: [{ ...line, participation: 10001 }] },
		],
		["a rating above 100", { players: [{ ...line, rating: 101 }] }],
		["a level above 18 (#338)", { players: [{ ...line, level: 19 }] }],
		["a level below 1 (#338)", { players: [{ ...line, level: 0 }] }],
		[
			"more than six items (#338)",
			{
				players: [{ ...line, items: Array.from({ length: 7 }, () => "mage") }],
			},
		],
		[
			"an item out of the list (#338)",
			{ players: [{ ...line, items: ["trinity"] }] },
		],
		[
			"more than three decisive contests",
			{ decisive: Array.from({ length: 4 }, () => fact.decisive[0]) },
		],
	])("rejects %s", (_, change) => rejects({ ...fact, ...change }));
});

/** Points by contest: lane, jungle, fight, objective and siege. */
const byContest = (
	lane: number,
	jungle: number,
	fight: number,
	objective: number,
	siege: number,
) => ({ lane, jungle, fight, objective, siege });

/**
 * The effects of each drake type (#911, #912): every type is worth the same
 * in all, hextech's haste included, and so is every soul.
 */
const drakes = {
	dragon: {
		infernal: byContest(0, 0, 40_000, 30_000, 30_000),
		mountain: byContest(0, 0, 50_000, 0, 50_000),
		ocean: byContest(40_000, 30_000, 0, 0, 30_000),
		cloud: byContest(0, 40_000, 20_000, 40_000, 0),
		hextech: byContest(0, 0, 25_000, 25_000, 40_000),
		chemtech: byContest(0, 0, 60_000, 0, 40_000),
	},
	soul: {
		infernal: byContest(0, 0, 120_000, 90_000, 90_000),
		mountain: byContest(0, 0, 150_000, 0, 150_000),
		ocean: byContest(0, 0, 100_000, 100_000, 100_000),
		cloud: byContest(0, 0, 90_000, 120_000, 90_000),
		hextech: byContest(0, 0, 150_000, 75_000, 75_000),
		chemtech: byContest(0, 0, 200_000, 0, 100_000),
	},
	hextechHaste: 5,
	hasteWorth: byContest(0, 0, 1000, 1000, 0),
	vengeance: 15_000,
};

describe("MatchContent", () => {
	const attributes = {
		lanes: 80,
		teamfight: 85,
		macro: 90,
		mechanics: 88,
		composure: 95,
		resilience: 90,
		experience: 100,
		consistency: 85,
		shotcalling: 70,
		farming: 85,
		waves: 90,
		roaming: 95,
		vision: 80,
		anticipation: 92,
		objectiveControl: 75,
		positioning: 90,
		aggression: 60,
		focus: 95,
		communication: 90,
		versatility: 98,
		lanePressure: 85,
		matchupKnowledge: 93,
		skirmishing: 80,
		workEthic: 99,
		teamwork: 90,
	};
	const coach = { name: "Kuro", personality: "meta", rating: 35 };
	const content = {
		players: [
			{
				id: "faker",
				attributes,
				leader: true,
				mastery: [{ champion: "azir", value: 95 }],
			},
		],
		teams: [
			{
				id: "t1",
				name: "Team One",
				seed: 1,
				coach,
				chemistry: [{ a: "faker", b: "keria", value: 80 }],
				strategy: { tempo: "fast", objectives: "dragon", risk: "balanced" },
				adaptation: 70,
			},
		],
		champions: [
			{
				id: "azir",
				cc: 4,
				mobility: 3,
				frontline: 1,
				melee: false,
				spells: { mid: ["flash", "teleport"] },
			},
		],
		spellCooldowns: {
			barrier: 180,
			cleanse: 240,
			exhaust: 240,
			flash: 300,
			ghost: 240,
			heal: 240,
			ignite: 180,
			smite: 15,
			teleport: 300,
		},
		rules: {
			objectives: {
				grub: { first: 480, despawn: 885 },
				dragon: { first: 300, respawn: 300 },
				herald: { first: 900, despawn: 1185 },
				baron: { first: 1200, respawn: 360 },
				elder: { respawn: 360 },
			},
			inhibitorRespawn: 300,
			nexusTowerRespawn: 180,
			deathTimer,
			conversion,
			presence,
			experience,
			items,
			spikes: { level: 100, item: 200 },
			cooldowns: {
				ult: {
					points: 200,
					keyPoints: 300,
					cap: 600,
					team: 3,
					local: 1,
					window: 15,
					windowCap: 45,
				},
				spells: {
					flash: 200,
					teleport: 200,
					ignite: 200,
					exhaust: 200,
					heal: 100,
					barrier: 100,
					cleanse: 100,
					boost: 150,
				},
			},
			summoners: {
				top: ["flash", "teleport"],
				jungle: ["flash", "smite"],
				mid: ["flash", "teleport"],
				bot: ["barrier", "flash"],
				support: ["flash", "heal"],
			},
			economy: {
				passive: 1200,
				kill: 300,
				assist: 150,
				killLevel: { after: 6, gold: 10 },
				tower: [850, 125, 125, 250],
				inhibitor: 50,
				firstTower: 300,
				grub: { killer: 30, each: 0 },
				dragon: { killer: 75, each: 0 },
				herald: { killer: 100, each: 0 },
				baron: { killer: 100, each: 150 },
				elder: { killer: 100, each: 150 },
			},
			fullBuildGold: 17000,
			goldOverflow: 1000,
			goldLeadPoints: {
				lane: 3_400_000,
				jungle: 3_400_000,
				fight: 9_000_000,
				objective: 9_000_000,
				siege: 9_000_000,
			},
			goldMaxPoints: {
				lane: 250_000,
				jungle: 250_000,
				fight: 700_000,
				objective: 700_000,
				siege: 700_000,
			},
			earlyConvertLead: 500,
			earlyFadeFrom: 20,
			earlyFadeTo: 30,
			earlyFadePoints: 5000,
			plays: {
				dragon: { first: 2500, later: 5600 },
				grub: { contest: 5000, split: 2400 },
				gank: {
					chance: 1100,
					skirmishing: 50,
					lanePressure: 50,
					tempo: { slow: -1000, balanced: 0, fast: 1000 },
				},
				soloKill: 1300,
				roam: 8700,
				diveTurret: 3_800_000,
				siege: { pitPriority: 1_500_000, lanePressure: 1500 },
			},
			drakes,
			blueSide: 300,
		},
	};

	it("rates twenty-five attributes, five per area, in the order of plan 34 (N1)", () => {
		expect(PLAYER_ATTRIBUTES).toEqual([
			// Lane
			"lanes",
			"farming",
			"waves",
			"lanePressure",
			"matchupKnowledge",
			// Map
			"macro",
			"roaming",
			"vision",
			"anticipation",
			"objectiveControl",
			// Fight
			"teamfight",
			"mechanics",
			"positioning",
			"aggression",
			"skirmishing",
			// Mental
			"composure",
			"resilience",
			"experience",
			"consistency",
			"focus",
			// Team
			"shotcalling",
			"communication",
			"versatility",
			"workEthic",
			"teamwork",
		]);
		expect(new Set(PLAYER_ATTRIBUTES).size).toBe(25);
		expect(Object.keys(attributes).sort()).toEqual(
			[...PLAYER_ATTRIBUTES].sort(),
		);
	});

	it("dims lane pressure and matchup knowledge for junglers only (N4)", () => {
		expect(LOW_RELEVANCE.jungle).toEqual(
			expect.arrayContaining(["lanePressure", "matchupKnowledge"]),
		);
		for (const [role, minor] of Object.entries(LOW_RELEVANCE)) {
			if (role !== "jungle") {
				expect(minor, role).not.toContain("lanePressure");
				expect(minor, role).not.toContain("matchupKnowledge");
			}
			for (const key of ["skirmishing", "workEthic", "teamwork"] as const)
				expect(minor, role).not.toContain(key);
		}
	});

	it("accepts what the simulation reads", () => {
		expect(matchContent.parse(content)).toEqual(content);
	});

	describe("staff (plan 29, C3, #1437)", () => {
		const member = {
			id: "kkOma",
			team: "t1",
			name: "kkOma",
			knownRole: { role: "headCoach" },
			attributes: Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, 70])),
			estimated: [...STAFF_ATTRIBUTES],
			nationality: "KR",
			languages: ["ko"],
		};

		it("carries the staff of the teams, or none", () => {
			const staffed = { ...content, staff: [member] };
			expect(matchContent.parse(staffed)).toEqual(staffed);
			expect(matchContent.parse(content)).not.toHaveProperty("staff");
		});

		it("rejects a person twice or on a team the content lacks", () => {
			expect(
				matchContent.safeParse({ ...content, staff: [member, member] }).success,
			).toBe(false);
			expect(
				matchContent.safeParse({
					...content,
					staff: [{ ...member, team: "nobody" }],
				}).success,
			).toBe(false);
		});
	});

	it("gives the herald a despawn and no respawn: it comes once (#904)", () => {
		const herald = (timer: object) => ({
			...content,
			rules: {
				...content.rules,
				objectives: { ...content.rules.objectives, herald: timer },
			},
		});
		expect(
			matchContent.safeParse(herald({ first: 900, respawn: 360 })).success,
		).toBe(false);
		expect(
			matchContent.safeParse(herald({ first: 900, despawn: 1185 })).success,
		).toBe(true);
	});

	it("gives the elder a respawn and no time of its own: it follows the soul (#905)", () => {
		const elder = (timer: object) => ({
			...content,
			rules: {
				...content.rules,
				objectives: { ...content.rules.objectives, elder: timer },
			},
		});
		expect(
			matchContent.safeParse(elder({ first: 2100, respawn: 360 })).success,
		).toBe(false);
		expect(matchContent.safeParse(elder({ respawn: 360 })).success).toBe(true);
	});

	it.each([
		[
			"an attribute above 100",
			{
				...content,
				players: [
					{ ...content.players[0], attributes: { ...attributes, macro: 101 } },
				],
			},
		],
		[
			"a player without an attribute",
			{
				...content,
				players: [
					{
						...content.players[0],
						attributes: { ...attributes, shotcalling: undefined },
					},
				],
			},
		],
		[
			"a player without one of the five attributes of plan 34",
			{
				...content,
				players: [
					{
						...content.players[0],
						attributes: { ...attributes, teamwork: undefined },
					},
				],
			},
		],
		[
			"a new attribute below 0",
			{
				...content,
				players: [
					{
						...content.players[0],
						attributes: { ...attributes, lanePressure: -1 },
					},
				],
			},
		],
		[
			"an unknown risk style",
			{
				...content,
				teams: [
					{
						...content.teams[0],
						strategy: { ...content.teams[0]?.strategy, risk: "yolo" },
					},
				],
			},
		],
		[
			"a champion stat above 10",
			{ ...content, champions: [{ ...content.champions[0], cc: 11 }] },
		],
		[
			"a gold overflow above 100 %",
			{
				...content,
				rules: { ...content.rules, goldOverflow: 10001 },
			},
		],
		[
			"a death timer with no BRW for level 18",
			{
				...content,
				rules: {
					...content.rules,
					deathTimer: { ...deathTimer, brw: deathTimer.brw.slice(0, 17) },
				},
			},
		],
		[
			"a conversion window with no commit chance for a lead of five",
			{
				...content,
				rules: {
					...content.rules,
					conversion: { ...conversion, commit: conversion.commit.slice(0, 4) },
				},
			},
		],
		[
			"a presence table that does not add up to 10,000",
			{
				...content,
				rules: {
					...content.rules,
					presence: {
						...presence,
						fight: { ...presence.fight, top: 2001 },
					},
				},
			},
		],
		[
			"an early fade that ends as it starts (#354)",
			{ ...content, rules: { ...content.rules, earlyFadeTo: 20 } },
		],
		[
			"a conversion lead above the whole gold (#354)",
			{ ...content, rules: { ...content.rules, earlyConvertLead: 10_001 } },
		],
		[
			"an early fade too large for exact arithmetic (#354)",
			{ ...content, rules: { ...content.rules, earlyFadePoints: 1e15 } },
		],
		[
			"rules without the points of the early fade (#354)",
			{
				...content,
				rules: (({ earlyFadePoints: _, ...rest }) => rest)(content.rules),
			},
		],
		[
			"rules without a presence table",
			{
				...content,
				rules: (({ presence: _, ...rest }) => rest)(content.rules),
			},
		],
		[
			"a level table without the seventeen levels from 2 to 18 (#338)",
			{
				...content,
				rules: {
					...content.rules,
					experience: { ...experience, levels: experience.levels.slice(1) },
				},
			},
		],
		[
			"a level table that does not grow (#338)",
			{
				...content,
				rules: {
					...content.rules,
					experience: {
						...experience,
						levels: [280, 280, ...experience.levels.slice(2)],
					},
				},
			},
		],
		[
			"rules without the generic items (#338)",
			{
				...content,
				rules: (({ items: _, ...rest }) => rest)(content.rules),
			},
		],
		[
			"a free item (#338)",
			{
				...content,
				rules: { ...content.rules, items: { ...items, boots: item(0) } },
			},
		],
		[
			"the level curve of the pro timelines, which levels no longer use (#338)",
			{
				...content,
				rules: { ...content.rules, levelCurve: { top: [10] } },
			},
		],
		[
			"rules without the ultimate cooldowns",
			{
				...content,
				rules: (({ cooldowns: _, ...rest }) => rest)(content.rules),
			},
		],
		[
			"the haste curve that items replace (#338)",
			{ ...content, rules: { ...content.rules, ultHaste: [0, 10] } },
		],
		[
			"more ultimates per side than players",
			{
				...content,
				rules: {
					...content.rules,
					cooldowns: {
						ult: { ...content.rules.cooldowns.ult, team: 6 },
					},
				},
			},
		],
		[
			"rules without the summoner spells of each role",
			{
				...content,
				rules: (({ summoners: _, ...rest }) => rest)(content.rules),
			},
		],
		[
			"the same spell twice in a role (#374)",
			{
				...content,
				rules: {
					...content.rules,
					summoners: {
						...content.rules.summoners,
						top: ["flash", "flash"],
					},
				},
			},
		],
		[
			"Smite out of the jungle",
			{
				...content,
				rules: {
					...content.rules,
					summoners: {
						...content.rules.summoners,
						mid: ["flash", "smite"],
					},
				},
			},
		],
		[
			"a jungler without Smite",
			{
				...content,
				rules: {
					...content.rules,
					summoners: {
						...content.rules.summoners,
						jungle: ["flash", "ignite"],
					},
				},
			},
		],
		[
			"a champion's pair with the same spell twice",
			{
				...content,
				champions: [
					{ ...content.champions[0], spells: { mid: ["ignite", "ignite"] } },
				],
			},
		],
		[
			"a spell without its cooldown",
			{
				...content,
				spellCooldowns: (({ flash: _, ...rest }) => rest)(
					content.spellCooldowns,
				),
			},
		],
		[
			"a spell without a cooldown of at least a second",
			{ ...content, spellCooldowns: { ...content.spellCooldowns, flash: 0 } },
		],
		[
			"a zero full build",
			{ ...content, rules: { ...content.rules, fullBuildGold: 0 } },
		],
		[
			"rules without the chances of the plays (#1347)",
			{
				...content,
				rules: (({ plays: _, ...rest }) => rest)(content.rules),
			},
		],
	])("rejects %s", (_, bad) => {
		expect(matchContent.safeParse(bad).success).toBe(false);
	});

	it.each([
		["a chance above 10,000", { dragon: { first: 10_001, later: 5600 } }],
		["a negative chance", { soloKill: -1 }],
		["a dragon without its later chance", { dragon: { first: 2500 } }],
		// The simulation reads it from the pros' counts (#2005).
		["how often the baron is taken", { baron: { first: [1, 2, 3] } }],
		["an unknown play", { elder: 2500 }],
		["points too large for exact arithmetic", { diveTurret: 1e15 }],
	])("rejects plays with %s (#1347)", (_, change) => {
		const plays = { ...content.rules.plays, ...change };
		expect(
			matchContent.safeParse({
				...content,
				rules: { ...content.rules, plays },
			}).success,
		).toBe(false);
	});

	it("takes the drake effects of the rules (#911, #912)", () => {
		expect(matchContent.safeParse(content).success).toBe(true);
	});

	it.each([
		["no drake effects", undefined],
		[
			"an unknown drake type",
			{
				...drakes,
				dragon: { ...drakes.dragon, ice: byContest(0, 0, 0, 0, 100_000) },
			},
		],
		[
			"a drake type missing",
			{ ...drakes, soul: (({ ocean: _, ...rest }) => rest)(drakes.soul) },
		],
		[
			"an unknown contest",
			{
				...drakes,
				dragon: {
					...drakes.dragon,
					ocean: { ...drakes.dragon.ocean, gank: 0 },
				},
			},
		],
		[
			"negative points",
			{
				...drakes,
				dragon: {
					...drakes.dragon,
					cloud: byContest(0, 50_000, -10_000, 60_000, 0),
				},
			},
		],
		["points too large for exact arithmetic", { ...drakes, vengeance: 1e15 }],
		["a negative vengeance", { ...drakes, vengeance: -1 }],
		["a haste above the patch's 20 per drake", { ...drakes, hextechHaste: 21 }],
		[
			"a type worth more than the rest",
			{
				...drakes,
				dragon: {
					...drakes.dragon,
					mountain: byContest(0, 0, 50_000, 10_000, 50_000),
				},
			},
		],
		[
			"a soul worth less than the rest",
			{
				...drakes,
				soul: {
					...drakes.soul,
					ocean: byContest(0, 0, 100_000, 100_000, 90_000),
				},
			},
		],
		[
			"hextech worth more once its haste counts",
			{ ...drakes, hasteWorth: byContest(0, 0, 2000, 1000, 0) },
		],
	])("rejects drake effects with %s (#911, #912)", (_, change) => {
		const { drakes: __, ...rest } = content.rules;
		expect(
			matchContent.safeParse({
				...content,
				rules: change === undefined ? rest : { ...rest, drakes: change },
			}).success,
		).toBe(false);
	});

	it.each([
		[{ seed: 0 }, ["seed"]],
		[{ coach: { ...coach, personality: "chaos" } }, ["coach", "personality"]],
		[{ coach: { ...coach, rating: 51 } }, ["coach", "rating"]],
		[{ coach: { name: "Kuro", personality: "meta" } }, ["coach", "rating"]],
	])("validates the team's seed and coach (%j)", (change, path) => {
		const result = matchContent.safeParse({
			...content,
			teams: content.teams.map((team) => ({ ...team, ...change })),
		});
		expect(result.error?.issues).toContainEqual(
			expect.objectContaining({ path: ["teams", 0, ...path] }),
		);
	});
});

const side = {
	gold: 500,
	kills: 0,
	towers: { top: 0, mid: 0, bot: 0 },
	nexusTowers: 0,
	nexusRespawns: [],
	inhibitors: { top: null, mid: null, bot: null },
	dragons: 0,
	soul: false,
	grubs: 0,
	heralds: 0,
	barons: 0,
	elders: 0,
	buffs: { herald: null, baron: null, elder: null },
};
const player = {
	player: "p1",
	kills: 0,
	deaths: 0,
	assists: 0,
	gold: 100,
	cs: 8,
};
const snapshot = { minute: 1, blue: side, red: side, players: [player] };
const withRespawn = {
	...snapshot,
	players: [
		{
			...player,
			respawnAt: 95,
			ultReadyAt: 640,
			spells: [
				{ id: "flash", readyAt: 300 },
				{ id: "teleport", readyAt: 0 },
			],
		},
	],
};

describe("match.view", () => {
	const query = (params: unknown) =>
		parseQuery(draftQueries, {
			v: CONTRACT_VERSION,
			kind: "match.view",
			sessionId: 1,
			params,
		});

	it("asks for one game", () => {
		expect(query({ game: 1 }).ok).toBe(true);
		expect(query({}).ok).toBe(false);
	});

	it("answers with the game and its match facts, without positions", () => {
		const view = {
			game: 1,
			facts: [
				{
					type: "match.ended",
					game: 1,
					winner: "t1",
					duration: 1800,
					players: [],
					decisive: [],
				},
			],
			snapshots: [snapshot],
		};
		expect(matchView.parse(view)).toEqual(view);
		expect(
			matchView.safeParse({
				game: 1,
				facts: [{ type: "game.finished" }],
				snapshots: [],
			}).success,
		).toBe(false);
		expect(
			matchView.safeParse({ ...view, snapshots: [{ ...snapshot, minute: -1 }] })
				.success,
		).toBe(false);
	});

	it("stores each side's dragons by element and its soul's, and reads snapshots without them (#910)", () => {
		const typed = {
			...snapshot,
			blue: {
				...side,
				dragons: 4,
				drakes: ["cloud", "ocean", "ocean", "ocean"],
				soul: true,
				soulType: "ocean",
			},
			red: { ...side, dragons: 1, drakes: ["infernal"] },
		};
		const view = { game: 1, facts: [], snapshots: [typed, snapshot] };
		expect(matchView.parse(view)).toEqual(view);
		const withBlue = (blue: object) => ({
			game: 1,
			facts: [],
			snapshots: [{ ...snapshot, blue: { ...side, ...blue } }],
		});
		for (const bad of [{ drakes: ["elder"] }, { soulType: "elder" }])
			expect(matchView.safeParse(withBlue(bad)).success).toBe(false);
	});

	it("stores when each player comes back, and reads snapshots without it", () => {
		const view = { game: 1, facts: [], snapshots: [withRespawn, snapshot] };
		expect(matchView.parse(view)).toEqual(view);
		expect(
			matchView.safeParse({
				game: 1,
				facts: [],
				snapshots: [{ ...snapshot, players: [{ ...player, respawnAt: -1 }] }],
			}).success,
		).toBe(false);
	});

	it("stores each player's level and items, and reads snapshots without them (#338)", () => {
		const leveled = {
			...snapshot,
			players: [{ ...player, level: 7, items: ["crit", "boots"] }],
		};
		expect(
			matchView.parse({ game: 1, facts: [], snapshots: [leveled, snapshot] }),
		).toEqual({ game: 1, facts: [], snapshots: [leveled, snapshot] });
		for (const bad of [
			{ ...player, level: 19 },
			{ ...player, items: ["crit", "dagger"] },
		]) {
			expect(
				matchView.safeParse({
					game: 1,
					facts: [],
					snapshots: [{ ...snapshot, players: [bad] }],
				}).success,
			).toBe(false);
		}
	});

	it("stores the two summoner spells of each player and rejects a third (#374)", () => {
		const [withSpells] = withRespawn.players;
		const spells = withSpells?.spells ?? [];
		for (const bad of [
			[spells[0]],
			[...spells, { id: "heal", readyAt: 0 }],
			[spells[0], { id: "dance", readyAt: 0 }],
			[spells[0], { id: "heal", readyAt: -1 }],
		]) {
			expect(
				matchView.safeParse({
					game: 1,
					facts: [],
					snapshots: [{ ...snapshot, players: [{ ...player, spells: bad }] }],
				}).success,
			).toBe(false);
		}
	});

	it("requires player stats with nonnegative integer counters in each snapshot", () => {
		const invalid = [
			{ minute: 1, blue: side, red: side },
			{ ...snapshot, players: [{ ...player, cs: -1 }] },
			{ ...snapshot, players: [{ ...player, gold: 0.5 }] },
		];
		for (const entry of invalid) {
			expect(
				matchView.safeParse({ game: 1, facts: [], snapshots: [entry] }).success,
			).toBe(false);
		}
	});
});

describe("series.summary", () => {
	it("asks for nothing and answers MVP and lane gaps", () => {
		const ask = parseQuery(draftQueries, {
			v: CONTRACT_VERSION,
			kind: "series.summary",
			sessionId: 1,
			params: {},
		});
		expect(ask.ok).toBe(true);
		const empty = { mvp: null, lanes: [] };
		expect(seriesSummary.parse(empty)).toEqual(empty);
		expect(seriesSummary.safeParse({ mvp: null }).success).toBe(false);
	});
});
