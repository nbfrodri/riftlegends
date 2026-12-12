// Scores the core mutation campaign as one scope across its shards (#1252).
// The shards only split the work to fit GitHub's 6 h job limit; the break of
// stryker.config.json applies to the whole core, like persistence and the host.
// Usage: node scripts/mutation-score.mjs <reports-dir> <shard,shard,...> [--report-only]
// Reads <reports-dir>/core-<shard>.json (Stryker's JSON reporter) and prints a
// Markdown table. --report-only: a partial run, so the break is not enforced.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import config from "../stryker.config.json" with { type: "json" };

const [dir, list, flag] = process.argv.slice(2);
if (!dir || !list) {
	console.error(
		"Usage: mutation-score.mjs <reports-dir> <shard,...> [--report-only]",
	);
	process.exit(2);
}
const partial = flag === "--report-only";
const breakAt = config.thresholds.break;

// Stryker's score: detected (killed or timed out) over valid mutants
// (detected, survived or not covered); runtime and compile errors do not count.
function count(mutants) {
	const totals = { detected: 0, survived: 0, noCoverage: 0 };
	for (const { status } of mutants) {
		if (status === "Killed" || status === "Timeout") totals.detected++;
		else if (status === "Survived") totals.survived++;
		else if (status === "NoCoverage") totals.noCoverage++;
	}
	return totals;
}

function score({ detected, survived, noCoverage }) {
	const valid = detected + survived + noCoverage;
	return valid === 0 ? 100 : (100 * detected) / valid;
}

const row = (name, totals, bold = false) => {
	const b = bold ? "**" : "";
	return `| ${b}${name}${b} | ${b}${score(totals).toFixed(2)} %${b} | ${totals.detected} | ${totals.survived} | ${totals.noCoverage} |`;
};

const missing = [];
const rows = [];
const all = { detected: 0, survived: 0, noCoverage: 0 };
for (const shard of list.split(",")) {
	const path = join(dir, `core-${shard}.json`);
	if (!existsSync(path)) {
		missing.push(shard);
		continue;
	}
	const report = JSON.parse(readFileSync(path, "utf8"));
	const totals = count(Object.values(report.files).flatMap((f) => f.mutants));
	for (const key of Object.keys(all)) all[key] += totals[key];
	rows.push(row(`core-${shard}`, totals));
}

console.log(
	[
		partial
			? "Core mutation score (partial run: some shards only)"
			: "Core mutation score",
		"",
		"| Shard | Score | Detected | Survived | No coverage |",
		"| --- | ---: | ---: | ---: | ---: |",
		...rows,
		row("core", all, true),
	].join("\n"),
);

let failed = false;
for (const shard of missing) {
	console.error(`Error: no report for core-${shard}`);
	failed = true;
}
const total = score(all);
if (!partial && total < breakAt) {
	console.error(
		`Error: the core score ${total.toFixed(2)} % is under the break of ${breakAt} %`,
	);
	failed = true;
}
process.exit(failed ? 1 : 0);
