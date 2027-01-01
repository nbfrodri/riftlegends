import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { formatPaceReport } from "../match/calibration/report";
import { sample } from "../match/calibration/scenarios";

// Every band of the pool tests of `calibration.test.ts` has a verdict row in
// the report of `pnpm calibrate:match`, so the three-block diff of a `sim:` PR
// shows it (#1373). A band without a row needs its reason here.
const NOT_REPORTED: Readonly<Record<number, string>> = {
	1: "its own sample of boosted games: a row a pool with the K9 pairs",
	4: "judged on the blocks together, from the counts of each (user, 01-01-2027)",
	12: "a probe of fights on its own fixed sample",
	13: "a probe of fights on its own fixed sample",
	28: "a probe of ganks on its own fixed sample",
	29: "a probe of spell uses on its own fixed sample",
	36: "10,000 control games: a block of 4,000 has too few souls of each type",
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

// Independent counts of distinct verdicts, including multi-row bands.
const common = {
	K2: 3,
	K3: 1,
	K5: 1,
	K6: 17,
	K7: 18,
	K8: 6,
	K16: 5,
	K17: 5,
	K18: 2,
	K19: 6,
	K20: 4,
	K21: 2,
	K22: 1,
	K23: 3,
	K24: 1,
	K25: 2,
	K26: 2,
	K27: 2,
	K41: 30,
	K42: 14,
	K43: 4,
	K60: 5,
	K62: 6,
	K63: 4,
	K64: 5,
	K67: 3,
	K71: 2,
};
const champions = { ...common, K47: 5 };
const real = {
	...champions,
	K11: 2,
	K19: 8,
	K35: 11,
	K39: 1,
	K40: 1,
	K61: 5,
	K65: 1,
	K66: 4,
	K68: 2,
	K69: 2,
	K70: 1,
	K72: 1,
	K73: 5,
	K74: 2,
	K75: 1,
};
const expected = {
	control: common,
	packaged: common,
	"real-champions": champions,
	real,
};

function verdictCounts(report: string) {
	const labels = new Set(
		[...report.matchAll(/^\| (K\d+ [^|]+) \| .*\| (?:yes|NO) \|$/gm)].map(
			(m) => m[1],
		),
	);
	const counts: Record<string, number> = {};
	for (const label of labels) {
		const id = label?.split(" ")[0];
		if (id) counts[id] = (counts[id] ?? 0) + 1;
	}
	return counts;
}

test("every tested K has an expected verdict or an explicit exemption", () => {
	const tested = poolBandIds();
	for (const id of Object.keys(NOT_REPORTED).map(Number)) {
		expect(tested).toContain(id);
		expect(real).not.toHaveProperty(`K${id}`);
	}
	expect(
		[...tested].filter(
			(id) =>
				!Object.hasOwn(NOT_REPORTED, id) && !Object.hasOwn(real, `K${id}`),
		),
	).toEqual([]);
});

test("the block of the calibration reports K1 in every pool", () => {
	const script = readFileSync(
		join(import.meta.dirname, "calibrate-match.script.ts"),
		"utf8",
	);
	expect(script).toContain("favouriteRow(pool, sample(GAMES, 10, pool, FROM))");
});

test("the block of the calibration reports K31, on pairs no other block plays", () => {
	const script = readFileSync(
		join(import.meta.dirname, "calibrate-match.script.ts"),
		"utf8",
	);
	expect(script).toContain(
		"lanePressureRow(pairsOf(3 * FROM, 3 * (FROM + GAMES)))",
	);
});

for (const pool of Object.keys(expected) as (keyof typeof expected)[]) {
	test(`every band row has a verdict in ${pool}`, () => {
		const report = formatPaceReport(pool, sample(6, 0, pool));
		expect(verdictCounts(report)).toEqual(expected[pool]);
		if (pool === "real") {
			const partial = report
				.split("\n")
				.filter((l) => !l.includes("K35 first baron P90"))
				.join("\n");
			expect(verdictCounts(partial).K35).toBe(real.K35 - 1);
		}
	});
}
