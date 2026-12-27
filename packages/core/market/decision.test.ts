import {
	DECISION_FACTORS,
	PLAYER_PERSONALITIES,
	PLAYER_PERSONALITY_IDS,
	playerContract,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { LEAGUE_RULES } from "../content/league-rules";
import { max, min } from "../math/int";
import { deriveSeed, idWords } from "../rng/seeds";
import {
	decidePlayerOffer,
	type PlayerOffer,
	type PlayerSituation,
} from "./decision";
import { chooseFreeAgentOffer } from "./free-agent";

function league(id: string) {
	const rules = LEAGUE_RULES.find((row) => row.league === id);
	if (!rules) throw Error(id);
	// A low minimum of its own, so real figures leave room under each offer.
	return { ...rules, minimumSalary: 20_000 };
}

const rules = league("LEC");
const capped = league("LCK");
const club = {
	team: "a",
	teamLevel: 70,
	titleContender: false,
	internationalContender: false,
	rivalLevel: 60,
	sameRegion: true,
	speaksLanguage: true,
	residency: "local" as const,
};

const contract = (player: string) =>
	playerContract(2027).parse({
		player,
		salary: 100_000,
		untilSeason: 2027,
		estimated: [],
	});
const signed = contract("p");
const player = {
	player: signed.player,
	seed: 42,
	season: 2027,
	window: 0,
	level: 70,
	age: 28,
	personality: "balanced",
	fairSalary: 100_000,
	baseThreshold: 0,
	current: {
		...club,
		...signed,
		yearsAtClub: 0,
		requestsMet: 0,
	},
} satisfies PlayerSituation;
const offer: PlayerOffer = {
	...club,
	id: "renewal",
	salary: 100_000,
	years: 1,
	rules,
	payroll: 200_000,
	rosterSize: 5,
};

function legal(p: PlayerSituation, o: PlayerOffer) {
	const result = decidePlayerOffer(p, o);
	if (result.answer === "league-rule") throw Error("Expected a legal offer");
	return result;
}

const seed = fc.integer({ min: 0, max: 0xffff_ffff });
const salary = fc.integer({ min: rules.minimumSalary, max: 500_000 });
const situation = fc.record({
	seed,
	personality: fc.constantFrom(...PLAYER_PERSONALITY_IDS),
	fairSalary: fc.integer({ min: 20_000, max: 500_000 }),
	age: fc.integer({ min: 16, max: 40 }),
	baseThreshold: fc.integer({ min: -20, max: 20 }),
	window: fc.integer({ min: 0, max: 5 }),
});

test("P1: raising a legal salary never loses an acceptance", async () => {
	await fc.assert(
		fc.property(situation, salary, salary, (input, a, b) => {
			const p = { ...player, ...input };
			const low = legal(p, { ...offer, salary: min(a, b) });
			const high = legal(p, { ...offer, salary: max(a, b) });
			expect(high.utility).toBeGreaterThanOrEqual(low.utility);
			if (low.answer === "accept") expect(high.answer).toBe("accept");
		}),
	);
});

test("P2: better prospects, starting, home, language and residency help", async () => {
	await fc.assert(
		fc.property(situation, salary, (input, salary) => {
			const p = { ...player, ...input };
			const away = {
				...offer,
				team: "b",
				salary,
				sameRegion: false,
				speaksLanguage: false,
				residency: "import" as const,
				rivalLevel: 85,
			};
			const before = legal(p, away);
			for (const improvement of [
				{ teamLevel: 80 },
				{ titleContender: true },
				{ internationalContender: true },
				{ rivalLevel: 60 },
				{ sameRegion: true },
				{ speaksLanguage: true },
				{ residency: "resident" as const },
			]) {
				const after = legal(p, { ...away, ...improvement });
				expect(after.utility).toBeGreaterThan(before.utility);
				if (before.answer === "accept") expect(after.answer).toBe("accept");
			}
		}),
	);
});

test("P2: veterans want longer contracts and young players prefer short ones", async () => {
	await fc.assert(
		fc.property(
			situation,
			salary,
			fc.integer({ min: 1, max: 2 }),
			(input, salary, years) => {
				const score = (age: number, years: number) =>
					legal({ ...player, ...input, age }, { ...offer, salary, years })
						.utility;
				expect(score(30, years + 1)).toBeGreaterThan(score(30, years));
				expect(score(18, years + 1)).toBeLessThan(score(18, years));
			},
		),
	);
});

test("P3: even an eager player never sees an illegal offer", async () => {
	await fc.assert(
		fc.property(situation, salary, (input, salary) => {
			const p = { ...player, ...input, baseThreshold: -1000 };
			const valid = {
				...offer,
				salary,
				rules: capped,
				payroll: (capped.salaryCap ?? 0) - salary,
				rosterSize: capped.maxRosterSize - 1,
			};
			// Import slots limit the starters, not the squad (decision D6).
			for (const residency of ["local", "resident", "import"] as const)
				expect(legal(p, { ...valid, residency }).answer).toBe("accept");
			for (const invalid of [
				{ salary: capped.minimumSalary - 1 },
				{ salary: salary + 1 },
				{ years: 0 },
				{ years: 1.5 },
				{ years: 4 },
				{ salary: salary - 0.5 },
				{ years: 2 ** 52 },
				{ rosterSize: capped.maxRosterSize },
			]) {
				expect(decidePlayerOffer(p, { ...valid, ...invalid })).toEqual({
					answer: "league-rule",
				});
			}
		}),
	);
});

test("P4: replaying or improving the offer keeps the same window threshold", async () => {
	await fc.assert(
		fc.property(situation, salary, (input, salary) => {
			const p = { ...player, ...input };
			const first = legal(p, offer);
			expect(
				legal(p, { ...offer, id: "again", salary, years: 3 }).threshold,
			).toBe(first.threshold);
			expect(legal(structuredClone(p), structuredClone(offer))).toEqual(first);
		}),
	);
});

test("P4: the margin varies by seed, season, window, player and club", () => {
	const variants = Array.from({ length: 24 }, (_, i) => i);
	const free = { ...player, current: null };
	const threshold = (changes: Partial<PlayerSituation>, team = "a") =>
		legal({ ...free, ...changes }, { ...offer, team }).threshold;
	for (const thresholds of [
		variants.map((seed) => threshold({ seed })),
		variants.map((i) => threshold({ season: 2027 + i })),
		variants.map((window) => threshold({ window })),
		variants.map((i) => threshold({ player: contract(`p${i}`).player })),
		variants.map((i) => threshold({}, `t${i}`)),
	])
		expect(new Set(thresholds).size).toBeGreaterThan(1);
});

test("P5: a neutral renewal scores zero, and equality is enough", () => {
	const neutral = legal(player, offer);
	expect(neutral.components.map((c) => c.factor)).toEqual(DECISION_FACTORS);
	expect(neutral.components.every((c) => c.points === 0)).toBe(true);
	const atThreshold = legal(
		{ ...player, baseThreshold: -neutral.threshold },
		offer,
	);
	expect(atThreshold).toMatchObject({
		utility: 0,
		threshold: 0,
		answer: "accept",
	});
});

test("P5: a counter is the first whole dollar that reaches the threshold", async () => {
	await fc.assert(
		fc.property(
			situation,
			fc.integer({ min: -8, max: 14 }),
			(input, baseThreshold) => {
				const p = { ...player, ...input, baseThreshold };
				const low = { ...offer, salary: rules.minimumSalary };
				const result = legal(p, low);
				if (result.answer !== "counter")
					throw Error("Expected a reachable counter");
				expect(result.ask).toBeGreaterThan(low.salary);
				expect(legal(p, { ...low, salary: result.ask }).answer).toBe("accept");
				expect(legal(p, { ...low, salary: result.ask - 1 }).answer).not.toBe(
					"accept",
				);
				const payroll = (capped.salaryCap ?? 0) - result.ask;
				expect(legal(p, { ...low, rules: capped, payroll })).toMatchObject({
					answer: "counter",
					ask: result.ask,
				});
				expect(
					legal(p, { ...low, rules: capped, payroll: payroll + 1 }).answer,
				).toBe("reject");
			},
		),
	);
});

test("P5: no salary can bridge an insurmountable gap", () => {
	expect(legal({ ...player, baseThreshold: 1000 }, offer).answer).toBe(
		"reject",
	);
});

test("P5: a better current or fair salary makes the same offer less attractive", () => {
	const baseline = legal(player, offer).utility;
	const raise = { ...player.current, salary: 150_000 };
	expect(legal({ ...player, current: raise }, offer).utility).toBeLessThan(
		baseline,
	);
	expect(legal({ ...player, fairSalary: 150_000 }, offer).utility).toBeLessThan(
		baseline,
	);
});

test("P5: raising what he earns or deserves never makes an offer more attractive", async () => {
	await fc.assert(
		fc.property(
			salary,
			fc.integer({ min: 0, max: 500_000 }),
			fc.integer({ min: 0, max: 500_000 }),
			fc.integer({ min: 1, max: 60 }),
			(salary, fairSalary, current, raise) => {
				const utility = (fair: number, paid: number) =>
					legal(
						{
							...player,
							fairSalary: fair,
							current: { ...player.current, salary: paid },
						},
						{ ...offer, salary },
					).utility;
				const before = utility(fairSalary, current);
				expect(utility(fairSalary + raise, current)).toBeLessThanOrEqual(
					before,
				);
				expect(utility(fairSalary, current + raise)).toBeLessThanOrEqual(
					before,
				);
			},
		),
		// Both midpoints round to the same step of 5%.
		{ examples: [[89_999, 100_000, 100_000, 2]] },
	);
});

test("P5: a player with nothing to compare with takes any salary as good", () => {
	const free = { ...player, current: null, fairSalary: 0 };
	expect(legal(free, offer).answer).toBe("accept");
});

test("P5: each request the club met weighs against leaving it", () => {
	const loyalty = (requestsMet: number) =>
		legal(
			{ ...player, current: { ...player.current, requestsMet } },
			{ ...offer, team: "b" },
		).components.find((c) => c.factor === "loyalty")?.points;
	expect(loyalty(3)).toBeLessThan(loyalty(0) as number);
});

test("P5: a free agent's breakdown survives a round trip through JSON", () => {
	const result = legal({ ...player, age: 18, current: null }, offer);
	expect(JSON.parse(JSON.stringify(result))).toStrictEqual(result);
});

test("P5-P6: only the catalog weights change, and their points explain the answer", () => {
	const away = {
		...offer,
		team: "b",
		teamLevel: 90,
		rivalLevel: 85,
		sameRegion: false,
		salary: 130_000,
		years: 3,
	};
	const p = {
		...player,
		current: { ...player.current, yearsAtClub: 4, requestsMet: 2 },
	};
	const balanced = legal(p, away);
	for (const personality of PLAYER_PERSONALITY_IDS) {
		const result = legal({ ...p, personality }, away);
		expect(result.threshold).toBe(balanced.threshold);
		expect(result.components).toEqual(
			balanced.components.map(({ factor, points }) => {
				const weight = PLAYER_PERSONALITIES[personality].weights[factor];
				return { factor, weight, points: points * weight };
			}),
		);
		expect(result.utility).toBe(
			result.components.reduce((sum, c) => sum + c.points, 0),
		);
		expect(result.answer === "accept").toBe(result.utility >= result.threshold);
	}
	expect(
		balanced.components.find((c) => c.factor === "loyalty")?.points,
	).toBeLessThan(0);
	expect(legal(p, offer).utility).toBeGreaterThan(0);
});

test("P7: free agents compare utility, then salary, then home region", () => {
	const free = { ...player, current: null, baseThreshold: -100 };
	const home = { ...offer, id: "home", speaksLanguage: false };
	const away = {
		...offer,
		id: "away",
		team: "b",
		sameRegion: false,
	};
	const richer = { ...away, salary: away.salary + 1 };
	const better = { ...home, teamLevel: 95 };
	const illegal = { ...better, id: "illegal", salary: rules.minimumSalary - 1 };
	const choose = (...offers: PlayerOffer[]) =>
		chooseFreeAgentOffer(free, offers).choice;
	expect(legal(free, home).utility).toBe(legal(free, richer).utility);
	expect(choose(away, home)).toBe(home.id);
	const tied = { ...home, id: "another" };
	expect(choose(home, tied)).toBe(choose(tied, home));
	expect(choose(home, richer)).toBe(richer.id);
	expect(choose(illegal, richer, better)).toBe(better.id);
	expect(choose(better, richer, illegal)).toBe(better.id);
	expect(choose(illegal)).toBeNull();
	expect(choose()).toBeNull();
});

test("P7: a free agent can decline the only offer with a breakdown", () => {
	const free = { ...player, current: null, baseThreshold: 1000 };
	expect(chooseFreeAgentOffer(free, [offer])).toEqual({
		choice: null,
		decisions: [{ id: offer.id, ...legal(free, offer) }],
	});
});

test("staff R4: the players' answers stay the same byte for byte", () => {
	const pick = <T>(options: readonly T[], index: number) =>
		options[index % options.length] as T;
	const answers = Array.from({ length: 600 }, (_, i) => {
		const p: PlayerSituation = {
			...player,
			player: contract(`p${i % 7}`).player,
			seed: i,
			window: i % 5,
			level: 50 + (i % 41),
			age: 17 + (i % 17),
			personality: pick(PLAYER_PERSONALITY_IDS, i),
			fairSalary: 40_000 + (i % 13) * 25_000,
			baseThreshold: (i % 9) * 3 - 12,
			current:
				i % 4 === 0
					? null
					: {
							...player.current,
							salary: 30_000 + (i % 11) * 30_000,
							teamLevel: 60 + (i % 19),
							rivalLevel: i % 3 === 0 ? null : 70,
							yearsAtClub: i % 6,
							requestsMet: i % 3,
						},
		};
		return decidePlayerOffer(p, {
			...offer,
			team: pick(["a", "b", "c"], i),
			salary: 15_000 + (i % 23) * 20_000,
			years: 1 + (i % 3),
			teamLevel: 55 + (i % 31),
			titleContender: i % 5 === 0,
			internationalContender: i % 2 === 0,
			rivalLevel: 60 + (i % 29),
			sameRegion: i % 3 !== 0,
			speaksLanguage: i % 7 !== 0,
			residency: pick(["local", "resident", "import"] as const, i),
			rules: i % 2 ? rules : capped,
		});
	});
	const count = (answer: string) =>
		answers.filter((a) => a.answer === answer).length;
	// The sweep reaches every answer.
	for (const answer of ["accept", "counter", "reject", "league-rule"])
		expect(count(answer), answer).toBeGreaterThan(20);
	const digest = answers.reduce(
		(hash, answer) => deriveSeed(hash, 0, ...idWords(JSON.stringify(answer))),
		0,
	);
	expect(digest).toBe(2244604487);
});
