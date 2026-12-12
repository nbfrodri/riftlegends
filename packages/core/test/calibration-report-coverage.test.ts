import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { formatPaceReport } from "../match/calibration/report";
import { sample } from "../match/calibration/scenarios";

// Every band of the pool tests of `calibration.test.ts` has a verdict row in
// the report of `pnpm calibrate:match`, so the three-block diff of a `sim:` PR
// shows it (#1373). A band without a row needs its reason here.
const NOT_REPORTED: Readonly<Record<number, string>> = {
	1: "its own sample of boosted games, not the block's",
	10: "a test.todo, no band yet (#355)",
	12: "a probe of fights on its own fixed sample",
	13: "a probe of fights on its own fixed sample",
	15: "a test.todo, no band yet (#354)",
	28: "a probe of ganks on its own fixed sample",
	29: "a probe of spell uses on its own fixed sample",
};

/** The K ids the `describe.each(POOLS)` block of the calibration tests names. */
function poolBandIds() {
	const source = readFileSync(
		join(import.meta.dirname, "../match/calibration/calibration.test.ts"),
		"utf8",
	);
	const block = source.slice(source.indexOf("describe.each(POOLS)("));
	return new Set([...block.matchAll(/\bK(\d+)\b/g)].map((m) => Number(m[1])));
}

/** The K ids of the report's rows with a verdict. */
function reportedIds(text: string) {
	return new Set(
		text
			.split("\n")
			.filter((line) => /\| (yes|NO) \|$/.test(line))
			.flatMap((line) => /^\| K(\d+)/.exec(line)?.[1] ?? [])
			.map(Number),
	);
}

test("the report has a verdict row for every band of the pool tests", () => {
	const tested = poolBandIds();
	const reported = reportedIds(formatPaceReport("real", sample(6, 0, "real")));
	for (const id of Object.keys(NOT_REPORTED).map(Number)) {
		expect(tested, `K${id} is still in the pool tests`).toContain(id);
		expect(reported, `K${id} is not reported`).not.toContain(id);
	}
	const missing = [...tested].filter(
		(id) => !Object.hasOwn(NOT_REPORTED, id) && !reported.has(id),
	);
	expect(missing.map((id) => `K${id}`)).toEqual([]);
});
