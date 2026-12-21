import { SCALE } from "../math/fixed";
import { idiv } from "../math/int";

/**
 * The chance, per 10,000, that something with `chance` in a whole minute
 * happens in `seconds` of it (0 to 60), at a constant rate:
 * `1 - (1 - chance)^(seconds / 60)`, to the closest basis point (#1347).
 *
 * In integers: the chance that it does not is the 60th root of `target`, and
 * the search finds the basis point whose upper half passes it. No tie can
 * happen: `target` carries `2^60`, and an odd number to the 60th is odd.
 */
export function chanceWithin(chance: number, seconds: number): number {
	const part = BigInt(seconds);
	const target =
		2n ** 60n * BigInt(SCALE - chance) ** part * BigInt(SCALE) ** (60n - part);
	let low = 0;
	let high = SCALE;
	while (low < high) {
		const middle = idiv(low + high, 2);
		if (BigInt(2 * middle + 1) ** 60n >= target) high = middle;
		else low = middle + 1;
	}
	return SCALE - low;
}
