import { test } from "vitest";
import { writeGoldens } from "./golden";
import { goldenCases } from "./golden-cases";
import { yearsGoldenCase } from "./player-years-golden";
import { proCrossingsGoldenCase } from "./pro-golden";
import { writeScheduleToday } from "./schedule-today-golden";
import { seasonGoldenCase, yearGoldenCases } from "./season-golden";

// Run only by `pnpm goldens:update` (config/vitest.goldens.config.ts). Its name does
// not match `*.test.ts`, so `pnpm test` never regenerates anything.
test("regenerate goldens", () => {
	writeGoldens([
		...goldenCases,
		seasonGoldenCase,
		...yearGoldenCases(),
		proCrossingsGoldenCase,
		yearsGoldenCase,
	]);
	writeScheduleToday();
	// Playing the whole year takes about a minute (#429).
}, 600_000);
