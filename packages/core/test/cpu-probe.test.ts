import { expect, test } from "vitest";
import { judgeSeason, NORMAL_CPU_MS, referenceWork } from "./cpu-probe";

const normal = NORMAL_CPU_MS;
const slow = normal * 1.7;
const budget = 60_000;

test("the same season on the two runners of #2178 fits the raw budget", () => {
	expect(judgeSeason(35_700, budget, normal, normal)).toBe("fits");
	expect(judgeSeason(58_900, budget, slow, slow)).toBe("fits");
});

test("only sustained CPU slowdown can leave an overrun unjudged", () => {
	expect(judgeSeason(61_000, budget, slow, slow)).toBe("not judged");
	expect(judgeSeason(61_000, budget, normal, slow)).toBe("fails");
	expect(judgeSeason(61_000, budget, slow, normal)).toBe("fails");
	expect(judgeSeason(60_001, budget, normal, normal)).toBe("fails");
	expect(judgeSeason(61_000, budget, 1.25 * normal, slow)).toBe("fails");
	expect(judgeSeason(80_000, budget, 1.3 * normal, slow)).toBe("fails");
});

test("a season 1.7 times slower on the same runner fails", () => {
	expect(judgeSeason(35_700 * 1.7, budget, normal, normal)).toBe("fails");
	expect(judgeSeason(61_000 * 1.7, budget, slow, slow)).toBe("fails");
});

test("the reference starts afresh and repeats the same work", () => {
	expect(referenceWork(10)).toBe(referenceWork(10));
	expect(referenceWork(10)).not.toBe(referenceWork(11));
});
