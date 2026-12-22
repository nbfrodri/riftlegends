import { expect, test } from "vitest";
import { loadRealContent } from "../content";
import { indexContent } from "../content/content-index";
import { assertGolden } from "../test/golden";
import {
	assertAwardsGolden,
	assertSeasonYearGolden,
	SEASON_SEED,
	yearRanking,
} from "../test/season-golden";
import { SIM_VERSION } from "../version";
import {
	realSeason,
	realSeasonContentVersion,
	replaySeason,
} from "./season-replay.fixtures";

// Plan 12, P1 (#429): a whole real year AI against AI with a fixed seed
// always leaves the same fact log. The golden keeps one line per match day
// (its fact count and a hash of its facts), so a diff names the first day
// that changed; the first days also have a golden of their own, line by line
// (`season-replay.test.ts`). The time budget (P5) is `season-year.bench`,
// which bench.yml runs every week. `pnpm goldens:update` regenerates it.

test.each([SEASON_SEED, 23])(
	"a real year keeps its fact log, awards (A8) and world ranking (P6/P7, seed %i)",
	(seed) => {
		const { played, log } = replaySeason(realSeason(seed));
		expect(played).toBeGreaterThan(100);
		if (seed === SEASON_SEED) {
			assertSeasonYearGolden(log);
			assertAwardsGolden(log);
		}
		const ranking = yearRanking(log);
		expect(ranking).toHaveLength(realSeason(seed).teams.length);
		// Spearman's rho against mean starter attributes. All clubs field five
		// players with the same attribute count, so totals give the same order.
		const { draft, match } = loadRealContent();
		const { rosters } = indexContent(draft);
		const levels = new Map(
			match.players.map((p) => [
				p.id,
				Object.values(p.attributes).reduce((a, b) => a + b, 0),
			]),
		);
		const strength = ranking
			.map(({ team, place }) => {
				const starters = [...(rosters.get(team)?.values() ?? [])];
				expect(starters).toHaveLength(5);
				return {
					place,
					total: starters.reduce((sum, p) => sum + Number(levels.get(p.id)), 0),
				};
			})
			.sort((a, b) => b.total - a.total);
		const n = strength.length;
		const squared = strength.reduce(
			(sum, { place }, i) => sum + (place - i - 1) ** 2,
			0,
		);
		const rho = 1 - (6 * squared) / (n * (n * n - 1));
		// A strong association still allows upsets and international runs.
		expect(rho).toBeGreaterThanOrEqual(0.75);
		expect(rho).toBeLessThanOrEqual(1);
		if (seed === SEASON_SEED)
			assertGolden("ranking", seed, ranking, undefined, {
				sim: SIM_VERSION,
				content: realSeasonContentVersion(seed),
			});
	},
	300_000,
);
