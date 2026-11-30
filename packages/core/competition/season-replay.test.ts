import { expect, test } from "vitest";
import {
	assertSeasonGolden,
	SEASON_DAYS,
	SEASON_SEED,
} from "../test/season-golden";
import { realSeason, replaySeason } from "./season-replay.fixtures";

// Speed work on the season (#584) must not change a single fact: the log of a
// fixed seed matches its golden, `season/9.golden` (#656). `pnpm
// goldens:update` regenerates it; a simulation change needs a SIM_VERSION
// bump, while a data update only moves its content version.

test("the first match days of the real season keep their fact log", () => {
	const { played, log } = replaySeason(realSeason(SEASON_SEED), SEASON_DAYS);
	expect(played).toBe(SEASON_DAYS);
	assertSeasonGolden(log);
}, 120_000);

test("playing the days in batches of series keeps the same fact log", () => {
	const { played, log } = replaySeason(realSeason(SEASON_SEED), SEASON_DAYS, {
		batch: 2,
	});
	expect(played).toBe(SEASON_DAYS);
	assertSeasonGolden(log);
}, 120_000);
