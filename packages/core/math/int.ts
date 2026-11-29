/** Throws unless `n` is a safe integer. Core arithmetic never silently loses precision. */
export function assertSafeInteger(n: number): void {
	if (!Number.isSafeInteger(n)) {
		throw new RangeError(`Expected a safe integer, got ${n}`);
	}
}

export function min(a: number, b: number): number {
	assertSafeInteger(a);
	assertSafeInteger(b);
	return a < b ? a : b;
}

export function max(a: number, b: number): number {
	assertSafeInteger(a);
	assertSafeInteger(b);
	return a > b ? a : b;
}

export function abs(n: number): number {
	assertSafeInteger(n);
	return n < 0 ? -n : n === 0 ? 0 : n;
}

/** Restricts `n` to the inclusive range `[lo, hi]`. */
export function clamp(n: number, lo: number, hi: number): number {
	assertSafeInteger(n);
	assertSafeInteger(lo);
	assertSafeInteger(hi);
	if (lo > hi) {
		throw new RangeError(`Invalid range: ${lo} > ${hi}`);
	}
	return n < lo ? lo : n > hi ? hi : n;
}

function checkDivision(n: number, d: number): void {
	assertSafeInteger(n);
	assertSafeInteger(d);
	if (d === 0) {
		throw new RangeError("Integer division by zero");
	}
}

/** `n / d` truncated toward zero, like integer division in C. */
export function idiv(n: number, d: number): number {
	checkDivision(n, d);
	// `n - n % d` is an exact multiple of `d`, so the division is exact.
	return (n - (n % d)) / d || 0;
}

/** `n / d` rounded up, toward positive infinity. */
export function ceilDiv(n: number, d: number): number {
	const q = idiv(n, d);
	return n % d !== 0 && n > 0 === d > 0 ? q + 1 : q;
}

/** `n / d` rounded to the nearest integer, ties to the even one. */
export function roundHalfEven(n: number, d: number): number {
	const q = idiv(n, d);
	const rest = n % d;
	const twice = 2 * (rest < 0 ? -rest : rest);
	const size = d < 0 ? -d : d;
	if (twice < size || (twice === size && q % 2 === 0)) return q;
	return q + (n < 0 !== d < 0 ? -1 : 1);
}
