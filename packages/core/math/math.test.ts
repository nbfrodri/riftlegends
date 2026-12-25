import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { add, div, type Fixed, fromInt, mul, SCALE, sub, toInt } from "./fixed";
import { abs, ceilDiv, clamp, idiv, max, min, roundHalfEven } from "./int";

const MAX = Number.MAX_SAFE_INTEGER;
const fx = (n: number) => n as Fixed;
const safeInt = fc.integer({ min: -MAX, max: MAX });
const mid = fc.integer({ min: -1_000_000_000, max: 1_000_000_000 });

describe("A1 fixed point", () => {
	test("uses scale 10000", () => {
		expect(SCALE).toBe(10_000);
		expect(fromInt(3)).toBe(30_000);
		expect(toInt(fx(30_000))).toBe(3);
	});

	test("add and sub are exact", async () => {
		await fc.assert(
			fc.property(mid, mid, (a, b) => {
				expect(add(fx(a), fx(b))).toBe(a + b);
				expect(sub(fx(a), fx(b))).toBe(a - b);
			}),
		);
	});

	test("mul rounds half to even", () => {
		// 0.0001 * 0.5 = 0.00005: tie between 0 and 1, so 0
		expect(mul(fx(1), fx(5_000))).toBe(0);
		// 0.0003 * 0.5 = 0.00015: tie between 1 and 2, so 2
		expect(mul(fx(3), fx(5_000))).toBe(2);
		expect(mul(fx(5), fx(5_000))).toBe(2);
		expect(mul(fx(7), fx(5_000))).toBe(4);
		// Not ties
		expect(mul(fx(1), fx(4_999))).toBe(0);
		expect(mul(fx(1), fx(5_001))).toBe(1);
	});

	test("mul matches the exact BigInt rounding, also around the exact halves", async () => {
		const exact = (a: number, b: number) => {
			const n = BigInt(a) * BigInt(b);
			const d = BigInt(SCALE);
			const q = n / d;
			const twice = 2n * (n % d);
			const abs2 = twice < 0n ? -twice : twice;
			if (abs2 < d || (abs2 === d && q % 2n === 0n)) return Number(q);
			return Number(n < 0n ? q - 1n : q + 1n);
		};
		await fc.assert(
			fc.property(
				fc.integer({ min: -3_000_000, max: 3_000_000 }),
				fc.oneof(
					fc.integer({ min: -3_000_000, max: 3_000_000 }),
					fc.integer({ min: -600, max: 600 }).map((k) => k * 5_000),
				),
				(a, b) => {
					expect(mul(fx(a), fx(b))).toBe(exact(a, b) || 0);
				},
			),
			{ numRuns: 5_000 },
		);
	});

	test("mul rounds negatives half to even, symmetric around zero", () => {
		expect(mul(fx(-1), fx(5_000))).toBe(0);
		expect(mul(fx(-3), fx(5_000))).toBe(-2);
		expect(mul(fx(3), fx(-5_000))).toBe(-2);
		expect(mul(fx(-3), fx(-5_000))).toBe(2);
		expect(mul(fx(-1), fx(5_001))).toBe(-1);
	});

	test("div rounds half to even", () => {
		expect(div(fx(1), fromInt(2))).toBe(0);
		expect(div(fx(3), fromInt(2))).toBe(2);
		expect(div(fx(5), fromInt(2))).toBe(2);
		expect(div(fx(-3), fromInt(2))).toBe(-2);
		expect(div(fx(3), fromInt(-2))).toBe(-2);
		expect(div(fx(-3), fromInt(-2))).toBe(2);
		expect(div(fromInt(1), fromInt(3))).toBe(3_333);
		expect(div(fromInt(2), fromInt(3))).toBe(6_667);
	});

	test("mul and div by one are identities", async () => {
		await fc.assert(
			fc.property(safeInt, (a) => {
				expect(mul(fx(a), fromInt(1))).toBe(a);
				expect(div(fx(a), fromInt(1))).toBe(a);
			}),
		);
	});

	test("mul is within half a unit of the exact product", async () => {
		await fc.assert(
			fc.property(mid, mid, (a, b) => {
				const r = mul(fx(a), fx(b));
				const error = BigInt(a) * BigInt(b) - BigInt(r) * 10_000n;
				const magnitude = error < 0n ? -error : error;
				expect(magnitude <= 5_000n).toBe(true);
			}),
		);
	});

	test("div is within half a unit of the exact quotient", async () => {
		await fc.assert(
			fc.property(
				mid,
				mid.filter((b) => b !== 0),
				(a, b) => {
					const r = div(fx(a), fx(b));
					const error = 2n * (BigInt(a) * 10_000n - BigInt(r) * BigInt(b));
					const bound = BigInt(b) < 0n ? -BigInt(b) : BigInt(b);
					const magnitude = error < 0n ? -error : error;
					expect(magnitude <= bound).toBe(true);
				},
			),
		);
	});

	test("div by zero throws", () => {
		expect(() => div(fromInt(1), fx(0))).toThrow(RangeError);
	});

	test("overflow beyond MAX_SAFE_INTEGER throws instead of losing precision", () => {
		expect(() => add(fx(MAX), fx(1))).toThrow(RangeError);
		expect(() => sub(fx(-MAX), fx(1))).toThrow(RangeError);
		expect(() => mul(fx(MAX), fromInt(2))).toThrow(RangeError);
		expect(() => div(fx(MAX), fx(1))).toThrow(RangeError);
		expect(() => fromInt(MAX)).toThrow(RangeError);
		expect(add(fx(MAX - 1), fx(1))).toBe(MAX);
		// The intermediate product exceeds 2^53 but the result fits
		expect(mul(fx(MAX), fromInt(1))).toBe(MAX);
	});

	test("rejects non-safe-integer inputs", () => {
		expect(() => add(fx(0.5), fx(1))).toThrow(RangeError);
		expect(() => mul(fx(Number.NaN), fx(1))).toThrow(RangeError);
		expect(() => fromInt(1.5)).toThrow(RangeError);
	});

	test("toInt rounds half to even", () => {
		expect(toInt(fx(5_000))).toBe(0);
		expect(toInt(fx(15_000))).toBe(2);
		expect(toInt(fx(25_000))).toBe(2);
		expect(toInt(fx(-5_000))).toBe(0);
		expect(toInt(fx(-15_000))).toBe(-2);
		expect(toInt(fx(4_999))).toBe(0);
		expect(toInt(fx(-5_001))).toBe(-1);
	});
});

describe("A2 integer helpers", () => {
	test("min and max", () => {
		expect(min(2, 3)).toBe(2);
		expect(max(2, 3)).toBe(3);
		expect(min(-2, -3)).toBe(-3);
		expect(max(-2, -3)).toBe(-2);
		expect(min(-MAX, MAX)).toBe(-MAX);
		expect(max(-MAX, MAX)).toBe(MAX);
	});

	test("abs", () => {
		expect(abs(-5)).toBe(5);
		expect(abs(5)).toBe(5);
		expect(Object.is(abs(0), 0)).toBe(true);
		expect(Object.is(abs(-0), 0)).toBe(true);
		expect(abs(-MAX)).toBe(MAX);
	});

	test("clamp is inclusive and handles negative limits", () => {
		expect(clamp(5, 0, 10)).toBe(5);
		expect(clamp(-1, 0, 10)).toBe(0);
		expect(clamp(11, 0, 10)).toBe(10);
		expect(clamp(0, 0, 10)).toBe(0);
		expect(clamp(10, 0, 10)).toBe(10);
		expect(clamp(-7, -10, -5)).toBe(-7);
		expect(clamp(-20, -10, -5)).toBe(-10);
		expect(clamp(0, -10, -5)).toBe(-5);
		expect(clamp(3, 3, 3)).toBe(3);
	});

	test("clamp rejects an inverted range", () => {
		expect(() => clamp(1, 10, 0)).toThrow(RangeError);
	});

	test("properties", async () => {
		await fc.assert(
			fc.property(safeInt, safeInt, safeInt, (x, a, b) => {
				const lo = min(a, b);
				const hi = max(a, b);
				const c = clamp(x, lo, hi);
				expect(c).toBeGreaterThanOrEqual(lo);
				expect(c).toBeLessThanOrEqual(hi);
				expect(clamp(c, lo, hi)).toBe(c);
				expect(abs(x)).toBeGreaterThanOrEqual(0);
				expect(abs(abs(x))).toBe(abs(x));
			}),
		);
	});

	test("rejects non-safe-integer inputs", () => {
		expect(() => abs(1.5)).toThrow(RangeError);
		expect(() => min(1, Number.NaN)).toThrow(RangeError);
		expect(() => clamp(Number.POSITIVE_INFINITY, 0, 1)).toThrow(RangeError);
	});
});

describe("A3 integer division", () => {
	const big = (n: number) => BigInt(n);
	// Independent references with BigInt, whose `/` truncates toward zero.
	const truncated = (n: number, d: number) => Number(big(n) / big(d));
	const ceiling = (n: number, d: number) => {
		const q = big(n) / big(d);
		const exact = q * big(d) === big(n);
		return Number(!exact && n > 0 === d > 0 ? q + 1n : q);
	};
	const halfEven = (n: number, d: number) => {
		const q = big(n) / big(d);
		const twice = 2n * (big(n) % big(d));
		const twiceAbs = twice < 0n ? -twice : twice;
		const dAbs = d < 0 ? -big(d) : big(d);
		if (twiceAbs < dAbs || (twiceAbs === dAbs && q % 2n === 0n))
			return Number(q);
		return Number(n < 0 !== d < 0 ? q - 1n : q + 1n);
	};
	const divisor = fc.oneof(
		fc.integer({ min: 1, max: 1_000 }),
		fc.integer({ min: -1_000, max: -1 }),
		fc.integer({ min: 1, max: MAX }),
		fc.integer({ min: -MAX, max: -1 }),
	);
	const same = (a: number, b: number) =>
		expect(Object.is(a, b || 0)).toBe(true);

	test("idiv truncates toward zero", () => {
		expect(idiv(7, 2)).toBe(3);
		expect(idiv(-7, 2)).toBe(-3);
		expect(idiv(7, -2)).toBe(-3);
		expect(idiv(-7, -2)).toBe(3);
		expect(idiv(6, 3)).toBe(2);
		expect(Object.is(idiv(0, -3), 0)).toBe(true);
		expect(Object.is(idiv(-1, 3), 0)).toBe(true);
	});

	test("ceilDiv rounds up", () => {
		expect(ceilDiv(7, 2)).toBe(4);
		expect(ceilDiv(6, 2)).toBe(3);
		expect(ceilDiv(-7, 2)).toBe(-3);
		expect(ceilDiv(7, -2)).toBe(-3);
		expect(ceilDiv(-7, -2)).toBe(4);
		expect(Object.is(ceilDiv(0, 5), 0)).toBe(true);
		expect(Object.is(ceilDiv(-1, 3), 0)).toBe(true);
	});

	test("roundHalfEven sends ties to the even neighbour", () => {
		expect(roundHalfEven(5, 2)).toBe(2);
		expect(roundHalfEven(7, 2)).toBe(4);
		expect(roundHalfEven(-5, 2)).toBe(-2);
		expect(roundHalfEven(-7, 2)).toBe(-4);
		expect(roundHalfEven(7, -2)).toBe(-4);
		expect(roundHalfEven(4, 3)).toBe(1);
		expect(roundHalfEven(5, 3)).toBe(2);
		expect(roundHalfEven(-5, 3)).toBe(-2);
		expect(Object.is(roundHalfEven(-1, 4), 0)).toBe(true);
	});

	test("the limits of the safe integers are exact", () => {
		expect(idiv(MAX, 1)).toBe(MAX);
		expect(idiv(-MAX, 1)).toBe(-MAX);
		expect(idiv(MAX, -1)).toBe(-MAX);
		expect(idiv(MAX, MAX)).toBe(1);
		expect(idiv(MAX - 1, MAX)).toBe(0);
		expect(idiv(MAX, 2)).toBe(4_503_599_627_370_495);
		expect(ceilDiv(MAX, 2)).toBe(4_503_599_627_370_496);
		expect(ceilDiv(-MAX, 2)).toBe(-4_503_599_627_370_495);
		expect(ceilDiv(MAX, MAX)).toBe(1);
		expect(roundHalfEven(MAX, 2)).toBe(4_503_599_627_370_496);
		expect(roundHalfEven(-MAX, 2)).toBe(-4_503_599_627_370_496);
		expect(roundHalfEven(MAX - 1, MAX)).toBe(1);
	});

	test("match the BigInt references", async () => {
		await fc.assert(
			fc.property(safeInt, divisor, (n, d) => {
				same(idiv(n, d), truncated(n, d));
				same(ceilDiv(n, d), ceiling(n, d));
				same(roundHalfEven(n, d), halfEven(n, d));
			}),
			{ numRuns: 5_000 },
		);
	});

	test("reject division by zero and non-safe-integer inputs", () => {
		for (const f of [idiv, ceilDiv, roundHalfEven]) {
			expect(() => f(1, 0)).toThrow(RangeError);
			expect(() => f(1.5, 2)).toThrow(RangeError);
			expect(() => f(1, 2.5)).toThrow(RangeError);
			expect(() => f(MAX + 1, 2)).toThrow(RangeError);
			expect(() => f(1, Number.NaN)).toThrow(RangeError);
		}
	});
});
