import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
	boardTrust,
	inDanger,
	type Judged,
	missRisk,
	nextMissSacks,
	type SeasonResult,
	sackingReason,
	TRUST_MAX,
} from "./sacking";

// Plan 14 §6.2, T1 to T3 and D10: the board's trust is a pure function of the
// verdicts, and it reaches zero only after a grave or a repeated failure.

type Kind = "far" | "near" | "met" | "title";
/** The verdicts by how near they were (#2236). */
const VERDICTS: Record<Kind, Pick<Judged, "met" | "grade">> = {
	far: { met: false },
	near: { met: false, grade: "onePlace" },
	met: { met: true },
	title: { met: true, grade: "champion" },
};

/** A season with `met` objectives met out of `total`. */
const season = (met: number, total: number, year = 1): SeasonResult => ({
	season: year,
	objectives: Array.from({ length: total }, (_, index) => ({
		id: `o${index}`,
		met: index < met,
	})),
});

/** A season in which the board could not sack (D10, or the option was off). */
const protectedSeason = (
	met: number,
	total: number,
	year = 1,
): SeasonResult => ({
	...season(met, total, year),
	protected: true,
});

/** `result` in play, with `pending` objectives still to come. */
const waiting = (result: SeasonResult, pending: number): SeasonResult => ({
	...result,
	pending,
});

/** Every number of met objectives of a season of 1 to 5 objectives. */
const shapes = fc.integer({ min: 1, max: 5 }).chain((total) =>
	fc.record({
		total: fc.constant(total),
		met: fc.integer({ min: 0, max: total }),
	}),
);

const grave = ({ objectives }: SeasonResult) =>
	objectives.length >= 2 && objectives.every(({ met }) => !met);
const mostlyMissed = ({ objectives }: SeasonResult) =>
	objectives.filter(({ met }) => !met).length * 2 > objectives.length;

describe("T1 board trust from the verdicts", () => {
	it("starts full, and a season without objectives changes nothing", () => {
		expect(boardTrust([]).trust).toBe(TRUST_MAX);
		expect(boardTrust([season(0, 0)]).trust).toBe(TRUST_MAX);
		const hurt = [season(1, 4, 1)];
		expect(boardTrust([...hurt, season(0, 0, 2)]).trust).toBe(
			boardTrust(hurt).trust,
		);
	});

	it("rises with each objective met and falls with each one missed", () => {
		for (const total of [2, 3, 4, 5]) {
			for (let met = 0; met < total; met++) {
				const worse = boardTrust([season(met, total)]).trust;
				const better = boardTrust([season(met + 1, total)]).trust;
				expect(better).toBeGreaterThanOrEqual(worse);
			}
		}
		// After a bad season, a good one repairs part of the damage.
		const bad = boardTrust([season(1, 3, 1)]).trust;
		expect(
			boardTrust([season(1, 3, 1), season(3, 3, 2)]).trust,
		).toBeGreaterThan(bad);
		expect(bad).toBeLessThan(TRUST_MAX);
	});

	it("explains each season of its window objective by objective", () => {
		const result = boardTrust([season(3, 3, 1), season(1, 3, 2)]);
		expect(result.steps.map(({ season: year }) => year)).toEqual([1, 2]);
		expect(result.steps[1]?.objectives).toEqual([
			// Full trust gives nothing back; two misses of three then cost it.
			{ id: "o0", met: true, moved: 0 },
			{ id: "o1", met: false, moved: -222 },
			{ id: "o2", met: false, moved: -6110 },
		]);
		expect(result.steps[1]?.delta).toBeLessThan(0);
		expect(result.trust).toBe(result.steps.at(-1)?.trust);
	});

	it("is the same value for the same verdicts (property)", async () => {
		await fc.assert(
			fc.property(fc.array(shapes, { maxLength: 4 }), (list) => {
				const seasons = list.map(({ met, total }, index) =>
					season(met, total, index + 1),
				);
				const once = boardTrust(seasons);
				expect(boardTrust(structuredClone(seasons))).toEqual(once);
				expect(once.trust).toBeGreaterThanOrEqual(0);
				expect(once.trust).toBeLessThanOrEqual(TRUST_MAX);
				expect(Number.isInteger(once.trust)).toBe(true);
			}),
		);
	});
});

describe("T2 calibration", () => {
	it("checks each prefix of the split verdicts, including a lone miss (D4)", async () => {
		const verdicts = fc.array(fc.boolean(), { minLength: 1, maxLength: 8 });
		await fc.assert(
			fc.property(verdicts, verdicts, (past, splits) => {
				const previous = season(past.filter(Boolean).length, past.length);
				fc.pre(!grave(previous));
				const current: { id: string; met: boolean }[] = [];
				for (const met of splits) {
					current.push({ id: String(current.length), met });
					const now = { season: 2, objectives: current };
					const repeated = mostlyMissed(previous) && mostlyMissed(now);
					const expected = grave(now) ? "grave" : repeated ? "repeated" : null;
					expect(sackingReason([previous, now])).toBe(expected);
					expect(sackingReason([now])).toBe(grave(now) ? "grave" : null);
					if (expected) break;
				}
			}),
		);
	});

	it("is zero only after a grave or a repeated failure, over every pair of seasons", async () => {
		await fc.assert(
			fc.property(shapes, shapes, (first, second) => {
				const a = season(first.met, first.total, 1);
				const b = season(second.met, second.total, 2);
				// An unprotected grave season sacked at its own end, so no second
				// season follows; a protected one is the next property.
				fc.pre(!grave(a));
				const one = boardTrust([b]).trust === 0;
				expect(one).toBe(grave(b));
				const two = boardTrust([a, b]).trust === 0;
				expect(two).toBe(grave(b) || (mostlyMissed(a) && mostlyMissed(b)));
			}),
			{ numRuns: 500 },
		);
	});

	it("a season the board could not sack never leaves the trust at zero for the next (D10, property)", async () => {
		await fc.assert(
			fc.property(shapes, shapes, (first, second) => {
				const a = protectedSeason(first.met, first.total, 1);
				const b = season(second.met, second.total, 2);
				// A grave first season stays unsacked; the next one sacks only if grave.
				expect(boardTrust([a, b]).trust === 0).toBe(grave(b));
				expect(sackingReason([a, b])).toBe(grave(b) ? "grave" : null);
			}),
			{ numRuns: 500 },
		);
	});

	it("a protected season with everything missed does not make half missed a repeat", () => {
		expect(boardTrust([protectedSeason(0, 3, 1), season(2, 4, 2)]).trust).toBe(
			boardTrust([season(2, 4, 2)]).trust,
		);
		expect(
			sackingReason([protectedSeason(0, 3, 1), season(2, 4, 2)]),
		).toBeNull();
		expect(
			sackingReason([protectedSeason(0, 3, 1), season(2, 5, 2)]),
		).toBeNull();
	});

	it("an isolated failure never sacks, and the threshold sits one miss apart", () => {
		// Four objectives: three missed twice running sack; two missed do not.
		expect(boardTrust([season(1, 4, 1), season(1, 4, 2)]).trust).toBe(0);
		expect(
			boardTrust([season(1, 4, 1), season(2, 4, 2)]).trust,
		).toBeGreaterThan(0);
		expect(
			boardTrust([season(2, 4, 1), season(1, 4, 2)]).trust,
		).toBeGreaterThan(0);
		// One miss short of all of a season: not grave.
		expect(boardTrust([season(1, 3)]).trust).toBeGreaterThan(0);
		expect(boardTrust([season(0, 3)]).trust).toBe(0);
	});

	it("names why: grave when the last season missed everything, else repeated", () => {
		expect(sackingReason([season(0, 2)])).toBe("grave");
		expect(sackingReason([season(1, 4, 1), season(1, 4, 2)])).toBe("repeated");
		expect(sackingReason([season(2, 2)])).toBeNull();
		expect(sackingReason([season(1, 4)])).toBeNull();
	});
});

describe("how near each verdict was (#2236)", () => {
	const graded = (year: number, ...kinds: readonly Kind[]): SeasonResult => ({
		season: year,
		objectives: kinds.map((kind, n) => ({ id: `${n}`, ...VERDICTS[kind] })),
	});
	const trustOf = (...kinds: readonly Kind[]) =>
		boardTrust([graded(1, ...kinds)]).trust;
	/** The seasons as the trust weighs them: how many halves they missed. */
	const halves = (kinds: readonly Kind[]) =>
		kinds.reduce(
			(sum, kind) => sum + { far: 2, near: 1, met: 0, title: 0 }[kind],
			0,
		);
	const kinds = fc.array(fc.constantFrom<Kind>("far", "near", "met", "title"), {
		minLength: 1,
		maxLength: 5,
	});

	it("weighs a near miss as half of a far one", () => {
		expect(trustOf("met", "near", "near", "met")).toBe(
			trustOf("met", "far", "met", "met"),
		);
		// Two near misses out of three are not more than half.
		expect(trustOf("near", "near", "met")).toBeGreaterThan(
			trustOf("far", "far", "met"),
		);
	});

	it("gives more for a title, once there is trust to repair", () => {
		const after = (kind: Kind) =>
			boardTrust([graded(1, "far", "far", "met"), graded(2, kind, "met")])
				.trust;
		expect(after("title")).toBeGreaterThan(after("met"));
		expect(after("met")).toBeGreaterThan(after("near"));
		expect(after("near")).toBeGreaterThan(after("far"));
	});

	it("is never grave with a near miss among them", () => {
		expect(sackingReason([graded(1, "far", "far")])).toBe("grave");
		expect(sackingReason([graded(1, "far", "near", "far")])).toBeNull();
	});

	it("sacks for two seasons running of more than half missed, in halves (property)", async () => {
		await fc.assert(
			fc.property(kinds, kinds, (first, second) => {
				const grave = (list: readonly Kind[]) =>
					list.length > 1 && list.every((kind) => kind === "far");
				const bad = (list: readonly Kind[]) => halves(list) > list.length;
				fc.pre(!grave(first));
				const reason = sackingReason([
					graded(1, ...first),
					graded(2, ...second),
				]);
				expect(reason).toBe(
					grave(second)
						? "grave"
						: bad(first) && bad(second)
							? "repeated"
							: null,
				);
			}),
			{ numRuns: 500 },
		);
	});

	it("explains what each verdict moved, which adds up to the season's (property)", async () => {
		await fc.assert(
			fc.property(kinds, kinds, (first, second) => {
				const { steps } = boardTrust([
					graded(1, ...first),
					graded(2, ...second),
				]);
				let trust = TRUST_MAX;
				for (const step of steps) {
					for (const { moved } of step.objectives) trust += moved;
					expect(trust).toBe(step.trust);
				}
			}),
		);
	});
});

describe("T3 a met season between two bad ones", () => {
	it("does not add them up as consecutive", () => {
		const bad = (year: number) => season(1, 3, year);
		expect(boardTrust([bad(1), bad(2)]).trust).toBe(0);
		expect(boardTrust([bad(1), season(3, 3, 2), bad(3)]).trust).toBeGreaterThan(
			0,
		);
	});

	it("also when it only met the season objective (half missed is not bad)", () => {
		// Two objectives, only the season one met: exactly half, not more than half.
		const middle: SeasonResult = {
			season: 2,
			objectives: [
				{ id: "split", met: false },
				{ id: "worlds", met: true },
			],
		};
		const bad = (year: number) => season(1, 3, year);
		expect(boardTrust([bad(1), middle, bad(3)]).trust).toBeGreaterThan(0);
		expect(sackingReason([bad(1), middle, bad(3)])).toBeNull();
	});
});

describe("the objectives still to come (#2236)", () => {
	const ending = fc.array(
		fc.constantFrom<Kind>("far", "near", "met", "title"),
		{ minLength: 1, maxLength: 5 },
	);
	const verdicts = (kinds: readonly Kind[]) =>
		kinds.map((kind, n) => ({ id: `${n}`, ...VERDICTS[kind] }));
	/** The season of `kinds` in play, once its first `given` are decided. */
	const inPlay = (kinds: readonly Kind[], given: number): SeasonResult => ({
		season: 2,
		objectives: verdicts(kinds.slice(0, given)),
		pending: kinds.length - given,
	});
	const before = (past: readonly Kind[]): SeasonResult[] =>
		past.length ? [{ season: 1, objectives: verdicts(past) }] : [];
	const pasts = fc.oneof(fc.constant<Kind[]>([]), ending);

	it("count as still possible: a first miss is not the whole season", () => {
		const first = boardTrust([inPlay(["far", "met", "met"], 1)]);
		expect(first.trust).toBeGreaterThan(TRUST_MAX * 0.9);
		// Two missed by far do not sack while a third can still be met.
		expect(sackingReason([inPlay(["far", "far", "far"], 2)])).toBeNull();
		expect(sackingReason([inPlay(["far", "far", "far"], 3)])).toBe("grave");
		// After a bad year, the season sacks once nothing can save it.
		const bad = before(["far", "far", "met"]);
		const again: Kind[] = ["far", "far", "met"];
		expect(sackingReason([...bad, inPlay(again, 1)])).toBeNull();
		expect(sackingReason([...bad, inPlay(again, 2)])).toBe("repeated");
	});

	it("a met one never lowers the trust and a missed one never raises it (property)", async () => {
		await fc.assert(
			fc.property(fc.array(ending, { maxLength: 3 }), ending, (past, kinds) => {
				const closed = past.map((given, n) => ({
					...{ season: n - 3, objectives: verdicts(given) },
				}));
				for (const [n] of closed.entries())
					fc.pre(sackingReason(closed.slice(0, n + 1)) === null);
				let last = boardTrust([...closed, inPlay(kinds, 0)]).trust;
				for (const [n, kind] of kinds.entries()) {
					const seasons = [...closed, inPlay(kinds, n + 1)];
					const { trust, steps } = boardTrust(seasons);
					const step = VERDICTS[kind].met ? trust - last : last - trust;
					expect(step).toBeGreaterThanOrEqual(0);
					// The meeting tells the same move as the meter shows.
					expect(steps.at(-1)?.objectives.at(-1)?.moved).toBe(trust - last);
					// Eighty points or more at once only sack, or judge the only one.
					if (last - trust >= TRUST_MAX * 0.8 && kinds.length > 1)
						expect(sackingReason(seasons)).not.toBeNull();
					last = trust;
				}
			}),
			{ numRuns: 1000 },
		);
	});

	it("never sack for a season that the rest could still save (property)", async () => {
		await fc.assert(
			fc.property(pasts, ending, fc.nat(4), (past, kinds, at) => {
				const closed = before(past);
				fc.pre(sackingReason(closed) === null);
				const given = at % kinds.length;
				const saved = kinds.map((kind, n): Kind => (n < given ? kind : "met"));
				const now = sackingReason([...closed, inPlay(kinds, given)]);
				if (now)
					expect(sackingReason([...closed, inPlay(saved, kinds.length)])).toBe(
						now,
					);
			}),
			{ numRuns: 500 },
		);
	});

	it("leave a finished season as its verdicts alone say (property)", async () => {
		await fc.assert(
			fc.property(pasts, ending, (past, kinds) => {
				const { pending: _, ...closed } = inPlay(kinds, kinds.length);
				expect(
					boardTrust([...before(past), inPlay(kinds, kinds.length)]).trust,
				).toBe(boardTrust([...before(past), closed]).trust);
			}),
		);
	});
});

describe("M2 a manager in danger (plan 52, part A)", () => {
	const none = season(0, 0, 9);

	it("is one whom any other bad season would sack (property)", async () => {
		await fc.assert(
			fc.property(fc.array(shapes, { maxLength: 3 }), shapes, (list, next) => {
				const past = list.map(({ met, total }, n) => season(met, total, n + 1));
				const bad = season(next.met, next.total, 9);
				// A grave season sacks whoever has it, so it tells nothing apart.
				fc.pre(mostlyMissed(bad) && !grave(bad));
				fc.pre(sackingReason(past) === null);
				expect(inDanger(past, waiting(none, next.total))).toBe(
					sackingReason([...past, bad]) !== null,
				);
			}),
			{ numRuns: 500 },
		);
	});

	it("starts one miss past half", () => {
		expect(inDanger([season(2, 4)], waiting(none, 4))).toBe(false);
		expect(inDanger([season(1, 4)], waiting(none, 4))).toBe(true);
	});

	it("ends once the season in play can no longer be bad", () => {
		const past = [season(1, 4, 1)];
		// Two of four met: at worst, half are missed.
		expect(inDanger(past, waiting(season(1, 1, 2), 3))).toBe(true);
		expect(inDanger(past, waiting(season(2, 2, 2), 2))).toBe(false);
	});

	it("starts in a season that goes badly, before it is over", () => {
		const past = [season(3, 3, 1)];
		expect(inDanger(past, waiting(none, 3))).toBe(false);
		// One miss of three can still end well; two can only end badly.
		expect(inDanger(past, waiting(season(0, 1, 2), 2))).toBe(false);
		expect(inDanger(past, waiting(season(0, 2, 2), 1))).toBe(true);
		expect(inDanger(past, waiting(season(1, 2, 2), 1))).toBe(false);
	});

	it("knows when the next miss alone sacks", () => {
		const bad = [season(1, 3)];
		// The last one of a season all missed, or what makes a bad year two.
		expect(nextMissSacks([], waiting(season(0, 1), 1))).toBe(true);
		expect(nextMissSacks(bad, waiting(season(0, 1), 2))).toBe(true);
		expect(nextMissSacks(bad, waiting(season(1, 2), 1))).toBe(true);
		// The rest can still make up for a first miss.
		expect(nextMissSacks(bad, waiting(none, 3))).toBe(false);
		expect(nextMissSacks([], waiting(season(0, 1), 2))).toBe(false);
		expect(nextMissSacks(bad, waiting(season(1, 1), 2))).toBe(false);
		expect(nextMissSacks([], waiting(none, 3))).toBe(false);
		// Nothing is left to miss.
		expect(nextMissSacks([], waiting(season(0, 1), 0))).toBe(false);
	});

	it("puts in danger everyone whom the next miss sacks (property)", async () => {
		await fc.assert(
			fc.property(
				fc.array(shapes, { maxLength: 3 }),
				fc.option(shapes, { nil: { met: 0, total: 0 } }),
				fc.integer({ min: 0, max: 4 }),
				(list, { met, total }, pending) => {
					const past = list.map((shape, n) =>
						season(shape.met, shape.total, n + 1),
					);
					const current = waiting(season(met, total, 9), pending);
					fc.pre(sackingReason(past) === null);
					fc.pre(sackingReason([...past, current]) === null);
					fc.pre(nextMissSacks(past, current));
					expect(inDanger(past, current)).toBe(true);
				},
			),
			{ numRuns: 500 },
		);
	});

	it("forgets a season in which the board could not sack", () => {
		expect(inDanger([protectedSeason(0, 3)], waiting(none, 3))).toBe(false);
	});
});

describe("what a miss can bring (plan 55, B3)", () => {
	const objectives = (mets: readonly boolean[]) =>
		mets.map((met, n) => ({ id: `${n}`, met }));
	const current = (
		mets: readonly boolean[],
		pending: number,
	): SeasonResult => ({ season: 2, objectives: objectives(mets), pending });
	const bad = season(1, 3);

	it.each([
		["with room to spare, takes no trust", [], [true, true], 1, "counts"],
		["with one met, takes some", [], [true], 1, "trust"],
		["below full trust, takes some", [bad], [true, true], 1, "trust"],
		["after another miss, can sack", [], [false], 1, "sacking"],
		["with the next one, repeats a bad year", [bad], [true], 2, "sacking"],
		["alone, does not repeat a bad year", [bad], [true], 1, "trust"],
	] as const)("%s", (_, closed, mets, pending, risk) => {
		expect(missRisk(closed, current(mets, pending))).toBe(risk);
	});

	/** Every way the `pending` objectives can end. */
	const endings = (pending: number): boolean[][] =>
		pending === 0
			? [[]]
			: endings(pending - 1).flatMap((end) => [
					[...end, true],
					[...end, false],
				]);

	it("says it can sack just when some ending with a miss does", async () => {
		await fc.assert(
			fc.property(
				fc.array(shapes, { maxLength: 2 }),
				fc.array(fc.boolean(), { maxLength: 3 }),
				fc.integer({ min: 1, max: 4 }),
				(list, mets, pending) => {
					const closed = list.map(({ met, total }) => season(met, total));
					const sacks = (more: readonly boolean[]) =>
						sackingReason([
							...closed,
							current([...mets, ...more], pending - more.length),
						]) !== null;
					fc.pre(!sacks([]));
					const can = endings(pending).some((end) =>
						end.some((met, n) => !met && sacks(end.slice(0, n + 1))),
					);
					expect(missRisk(closed, current(mets, pending)) === "sacking").toBe(
						can,
					);
				},
			),
		);
	});
});
