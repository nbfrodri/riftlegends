import { expect, test } from "vitest";
import { assertSeasonYearGolden, SEASON_SEED } from "../test/season-golden";
import { realSeason, replaySeason } from "./season-replay.fixtures";

// Plan 12, P1 (#429): a whole real year AI against AI with a fixed seed
// always leaves the same fact log. The golden keeps one line per match day
// (its fact count and a hash of its facts), so a diff names the first day
// that changed; the first days also have a golden of their own, line by line
// (`season-replay.test.ts`). The time budget (P5) is `season-year.bench`,
// which bench.yml runs every week. `pnpm goldens:update` regenerates it.

test("a whole real year keeps its fact log by day", () => {
	const { played, log } = replaySeason(realSeason(SEASON_SEED));
	expect(played).toBeGreaterThan(100);
	assertSeasonYearGolden(log);
}, 300_000);
