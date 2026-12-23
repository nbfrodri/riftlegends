import { vi } from "vitest";
import * as estimates from "../../../packages/core/odds/estimate";

/**
 * Every sampled series is won at once, so a screen gets its final chance
 * without the seconds a real estimate takes; what it asks the core is real.
 */
export function quickOdds() {
	vi.spyOn(estimates, "seriesOdds").mockImplementation(function* () {
		for (let n = 1; n <= 120; n++)
			yield { samples: n, games: n, series: [n, n], game: [n, n] };
	});
}
