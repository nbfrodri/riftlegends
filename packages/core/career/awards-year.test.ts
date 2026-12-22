import { expect, test } from "vitest";
import { assertGolden } from "../test/golden";
import { yearGoldenCases } from "../test/season-golden";
import { SIM_VERSION } from "../version";

test("A8: awards of a real year match the fixed-seed golden", () => {
	const awards = yearGoldenCases().find((c) => c.module === "awards");
	if (!awards?.content) throw Error("missing real awards case");
	const facts = awards.facts();
	// Six leagues and three internationals, plus the six sets of ideal teams.
	expect(facts).toHaveLength(15);
	assertGolden(awards.module, awards.seed, facts, undefined, {
		sim: SIM_VERSION,
		content: awards.content(),
	});
}, 300_000);
