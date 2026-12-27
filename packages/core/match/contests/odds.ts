import { div, type Fixed, mul, SCALE } from "../../math";
import { idiv } from "../../math/int";

/** `level` with as many times `perPointBp` as `points`, or that many less if they are negative. */
export function scaled(level: Fixed, points: number, perPointBp: number) {
	const step = points < 0 ? div : mul;
	let odds = level;
	for (let i = points < 0 ? -points : points; i > 0; i--)
		odds = step(odds, perPointBp as Fixed);
	return odds;
}

/** The `share`, per 10,000, whose odds are `levelBp` times those of this one, `scaled` by `points`. */
export function shareScaled(
	share: number,
	points: number,
	perPointBp: number,
	levelBp: number = SCALE,
) {
	if (share >= SCALE) return share;
	const odds = div(share as Fixed, (SCALE - share) as Fixed);
	const mine = scaled(mul(odds, levelBp as Fixed), points, perPointBp);
	return idiv(mine * SCALE, SCALE + mine);
}
