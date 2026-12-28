import { expect, test } from "vitest";
import { coherenceProblems, GOLDENS_DIR } from "./golden";
import { yearsGoldenCase } from "./player-years-golden";
import { proCrossingsGoldenCase } from "./pro-golden";
import { seasonGoldenCase, yearGoldenCases } from "./season-golden";

// Apart from `golden.test.ts`: the versions of the real goldens need the whole
// real content parsed, so this runs in the slow group (#1950).
test("committed goldens are coherent with SIM_VERSION and CONTENT_VERSION (D3)", () => {
	expect(
		coherenceProblems(GOLDENS_DIR, undefined, [
			seasonGoldenCase,
			...yearGoldenCases(),
			proCrossingsGoldenCase,
			yearsGoldenCase,
		]),
	).toEqual([]);
});
