import {
	DECISION_FACTORS,
	STAFF_ATTRIBUTES,
	STAFF_ROLES,
	type StaffAttribute,
	type StaffRole,
	staffId,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { max, min } from "../math/int";
import {
	decideStaffOffer,
	type StaffOffer,
	type StaffSituation,
} from "./staff-decision";

const club = {
	team: "a",
	teamLevel: 70,
	titleContender: false,
	internationalContender: false,
	sameRegion: true,
	speaksLanguage: true,
};
const situation = {
	member: {
		id: staffId.parse("s"),
		attributes: Object.fromEntries(
			STAFF_ATTRIBUTES.map((key) => [key, 78]),
		) as Record<StaffAttribute, number>,
		knownRole: { role: "assistantCoach" },
	},
	league: "LEC",
	titles: { league: 0, international: 0 },
	seed: 42,
	season: 2027,
	window: 0,
	age: 28,
	baseThreshold: 0,
	current: {
		...club,
		post: "assistantCoach",
		postsHeld: [],
		salary: 79_000,
		untilSeason: 2027,
		yearsAtClub: 0,
	},
} satisfies StaffSituation;
const offer: StaffOffer = {
	...club,
	post: "assistantCoach",
	salary: 79_000,
	years: 1,
	rules: {},
	payroll: 0,
};

function legal(s: StaffSituation, o: StaffOffer) {
	const result = decideStaffOffer(s, o);
	if (result.answer === "league-rule") throw Error("Expected a legal offer");
	return result;
}
function pointsOf(
	{ components }: ReturnType<typeof legal>,
	factor: (typeof DECISION_FACTORS)[number],
) {
	const found = components.find((c) => c.factor === factor);
	if (!found) throw Error(factor);
	return found.points;
}

const salary = fc.integer({ min: 0, max: 300_000 });
const post = fc.constantFrom(...STAFF_ROLES);
const situations = fc
	.record({
		seed: fc.integer({ min: 0, max: 0xffff_ffff }),
		window: fc.integer({ min: 0, max: 5 }),
		age: fc.integer({ min: 20, max: 65 }),
		baseThreshold: fc.integer({ min: -20, max: 20 }),
		role: fc.constantFrom("headCoach", "assistantCoach", "analyst"),
		held: fc.option(post),
		postsHeld: fc.array(post, { maxLength: 2 }),
		paid: salary,
		free: fc.boolean(),
		// Lower ones are worth so little that every wage scores the most.
		attributes: fc.record(
			Object.fromEntries(
				STAFF_ATTRIBUTES.map((key) => [key, fc.integer({ min: 55, max: 100 })]),
			) as Record<StaffAttribute, fc.Arbitrary<number>>,
		),
	})
	.map(
		({
			role,
			held,
			postsHeld,
			paid,
			free,
			attributes,
			...rest
		}): StaffSituation => ({
			...situation,
			...rest,
			member: { ...situation.member, attributes, knownRole: { role } },
			current: free
				? null
				: { ...situation.current, post: held, postsHeld, salary: paid },
		}),
	);

/** Rank by the value factors of plan 30, independent of display order. */
const rank = (role: StaffRole) =>
	["assistantCoach", "sportingDirector", "headCoach"].indexOf(role);

describe("R1 more wage or a better post", () => {
	test("raising the wage never loses an acceptance", async () => {
		await fc.assert(
			fc.property(situations, post, salary, salary, (s, post, a, b) => {
				const low = legal(s, { ...offer, post, salary: min(a, b) });
				const high = legal(s, { ...offer, post, salary: max(a, b) });
				expect(high.utility).toBeGreaterThanOrEqual(low.utility);
				if (low.answer === "accept") expect(high.answer).toBe("accept");
			}),
		);
	});

	test("with the same money points, a better post never lowers the chance", async () => {
		await fc.assert(
			fc.property(situations, post, post, salary, (s, a, b, salary) => {
				const [worse, better] = rank(a) <= rank(b) ? [a, b] : [b, a];
				const low = legal(s, { ...offer, post: worse, salary });
				const high = legal(s, { ...offer, post: better, salary });
				const equallyPaid =
					high.utility - pointsOf(high, "money") + pointsOf(low, "money");
				expect(equallyPaid).toBeGreaterThanOrEqual(low.utility);
				expect(high.threshold).toBe(low.threshold);
			}),
		);
	});

	test.each<[StaffRole | null, StaffRole, number]>([
		["assistantCoach", "headCoach", 1],
		["assistantCoach", "assistantCoach", 0],
		["assistantCoach", "analyst", -1],
		// Worth the same.
		["analyst", "psychologist", 0],
		// Without a post, the known role counts: here, assistant.
		[null, "headCoach", 1],
		[null, "assistantCoach", 0],
		[null, "positionalCoach", -1],
	])("from %s to %s, the post counts %i", (held, post, sign) => {
		const signOf = (current: StaffSituation["current"]) => {
			const answer = legal({ ...situation, current }, { ...offer, post });
			const points = pointsOf(answer, "minutes");
			return points === 0 ? 0 : points > 0 ? 1 : -1;
		};
		expect(signOf({ ...situation.current, post: held })).toBe(sign);
		if (held === null) expect(signOf(null)).toBe(sign);
	});
});

describe("R2 the fair wage of the post offered", () => {
	test("an assistant asks more to be the head coach than to stay", () => {
		// Free, a club of level 70 near home already adds 28 points.
		for (const who of [
			{ current: situation.current },
			{ current: null, baseThreshold: 28 },
		])
			for (let seed = 0; seed < 50; seed++) {
				const ask = (post: StaffRole) => {
					const s = { ...situation, ...who, seed };
					const result = legal(s, { ...offer, post, salary: 0 });
					if (result.answer !== "counter") throw Error("Expected a counter");
					return result.ask;
				};
				expect(ask("headCoach")).toBeGreaterThan(ask("assistantCoach"));
			}
	});

	test("the fair wage is the value in that post times the league's share", () => {
		const money = (post: StaffRole, salary: number) =>
			pointsOf(
				legal({ ...situation, current: null }, { ...offer, post, salary }),
				"money",
			);
		// A 78 is worth about $376,000 as head coach in the LEC (plan 29).
		expect(money("headCoach", 131_000)).toBeLessThan(0);
		expect(money("headCoach", 132_000)).toBe(0);
		expect(money("assistantCoach", 78_000)).toBeLessThan(0);
		expect(money("assistantCoach", 80_000)).toBe(0);
	});
});

describe("the best of their own posts sets the least they ask", () => {
	const known = {
		...situation,
		member: { ...situation.member, knownRole: { role: "headCoach" as const } },
	};
	const askOf = (s: StaffSituation, post: StaffRole) => {
		const result = legal(s, { ...offer, post, salary: 0 });
		if (result.answer !== "counter") throw Error("Expected a counter");
		return result.ask;
	};

	test("a free head coach is no cheaper as an analyst", () => {
		const free = { ...known, current: null, baseThreshold: 28, seed: 8 };
		expect(askOf(free, "headCoach")).toBe(131_670);
		// Their wage as head coach, and 20% more for the worse post.
		expect(askOf(free, "analyst")).toBe(158_004);
	});

	test("a known head coach who works as an analyst still asks as one", () => {
		const current = { ...situation.current, post: "analyst" as const };
		const analyst = {
			...situation,
			member: {
				...situation.member,
				knownRole: { role: "analyst" as const },
			},
			current,
		};
		expect(askOf({ ...known, current }, "analyst")).toBeGreaterThan(
			askOf(analyst, "analyst"),
		);
	});

	test("a promoted assistant is no cheaper after a demotion", () => {
		const { current } = situation;
		const promoted = { ...current, post: "headCoach" as const };
		const demoted = { ...current, postsHeld: ["headCoach" as const] };
		const ask = (current: StaffSituation["current"]) =>
			askOf({ ...situation, current }, "assistantCoach");
		expect(ask(demoted)).toBeGreaterThan(ask(current));
		// The promotion made the assistant's post a worse one: 4 points more.
		expect(ask(promoted)).toBeGreaterThan(ask(demoted));
	});

	test("no post that is not better wins them more easily than their best", async () => {
		await fc.assert(
			fc.property(situations, post, salary, (s, post, salary) => {
				const { current, member } = s;
				const own = [member.knownRole.role, ...(current?.postsHeld ?? [])];
				if (current?.post) own.push(current.post);
				const best = own.reduce((a, b) => (rank(b) > rank(a) ? b : a));
				fc.pre(rank(post) <= rank(best));
				const other = legal(s, { ...offer, post, salary });
				const asBest = legal(s, { ...offer, post: best, salary });
				expect(other.utility).toBeLessThanOrEqual(asBest.utility);
				expect(other.threshold).toBe(asBest.threshold);
			}),
		);
	});
});

describe("R3 no other chance than the hidden bar", () => {
	test("the same state and offer give the same answer", async () => {
		await fc.assert(
			fc.property(situations, post, salary, (s, post, salary) => {
				const made = { ...offer, post, salary };
				const first = legal(s, made);
				expect(legal(structuredClone(s), structuredClone(made))).toEqual(first);
				// Another round with the same window index: the same bar.
				const later = legal(s, { ...made, salary: salary + 1000, years: 3 });
				expect(later.threshold).toBe(first.threshold);
				const other = legal({ ...s, seed: s.seed === 0 ? 1 : 0 }, made);
				expect(other.components).toEqual(first.components);
			}),
		);
	});

	test("the bar moves with the seed, the window, the person and the club", () => {
		const variants = Array.from({ length: 24 }, (_, i) => i);
		const bar = (changes: Partial<StaffSituation>, team = "a") =>
			legal({ ...situation, ...changes }, { ...offer, team }).threshold;
		const named = (id: string) => ({
			member: { ...situation.member, id: staffId.parse(id) },
		});
		for (const bars of [
			variants.map((seed) => bar({ seed })),
			variants.map((i) => bar({ season: 2027 + i })),
			variants.map((window) => bar({ window })),
			variants.map((i) => bar(named(`s${i}`))),
			variants.map((i) => bar({}, `t${i}`)),
		])
			expect(new Set(bars).size).toBeGreaterThan(1);
	});
});

test("the breakdown adds up, with every factor at the same weight", async () => {
	await fc.assert(
		fc.property(situations, post, salary, (s, post, salary) => {
			const result = legal(s, { ...offer, post, salary });
			const { components, utility, threshold } = result;
			expect(components.map((c) => c.factor)).toEqual(DECISION_FACTORS);
			expect(components.every((c) => c.weight === 1)).toBe(true);
			expect(utility).toBe(components.reduce((sum, c) => sum + c.points, 0));
			expect(result.answer === "accept").toBe(utility >= threshold);
			if (result.answer !== "counter") return;
			const raised = legal(s, { ...offer, post, salary: result.ask });
			expect(raised.answer).toBe("accept");
		}),
	);
});

test("each factor gives its exact points, employed or free", () => {
	// Twice the reference wage already scores the most, 20.
	const made = { ...offer, salary: 600_000, years: 2 };
	const points = (s: StaffSituation, o: StaffOffer) =>
		Object.fromEntries(
			legal(s, o).components.map(({ factor, points }) => [factor, points]),
		);
	const employed = {
		...situation,
		current: { ...situation.current, yearsAtClub: 3 },
	};
	const promotion = {
		...made,
		team: "b",
		teamLevel: 80,
		speaksLanguage: false,
		post: "headCoach" as const,
	};
	expect(points(employed, promotion)).toEqual({
		money: 21,
		ambition: 10,
		minutes: 4,
		home: -4,
		loyalty: -3,
		stability: 4,
	});
	const free = { ...situation, current: null };
	expect(points(free, { ...made, post: "analyst" })).toEqual({
		money: 21,
		ambition: 20,
		minutes: -4,
		home: 8,
		loyalty: 0,
		stability: 4,
	});
});

test("the years at the club weigh for staying and against leaving", () => {
	const s = { ...situation, current: { ...situation.current, yearsAtClub: 4 } };
	expect(pointsOf(legal(s, offer), "loyalty")).toBe(4);
	expect(pointsOf(legal(s, { ...offer, team: "b" }), "loyalty")).toBe(-4);
});

test("only the years and the league's cap make an offer illegal", () => {
	const eager = { ...situation, baseThreshold: -1000 };
	const capped = { ...offer, rules: { salaryCap: 500_000 }, payroll: 400_000 };
	for (const salary of [0, 100_000])
		expect(legal(eager, { ...capped, salary }).answer).toBe("accept");
	for (const illegal of [
		{ salary: 100_001 },
		{ salary: -1 },
		{ salary: 0.5 },
		{ years: 0 },
		{ years: 4 },
	])
		expect(decideStaffOffer(eager, { ...capped, ...illegal })).toEqual({
			answer: "league-rule",
		});
});
