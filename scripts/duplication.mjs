// Duplicated-lines ratchet (#1746). Runs jscpd with .jscpd.json and compares
// its duplicated lines with `duplicatedLines` in quality-ratchets.json. Above
// the ceiling it fails; below it, it fails too and asks to lower the ceiling,
// so the number only goes down. Raising it is the user's call.
// Usage: node scripts/duplication.mjs [--report <jscpd-report.json>]
// --report judges an existing JSON report instead of running jscpd.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runJscpd } from "jscpd";
import ratchets from "../quality-ratchets.json" with { type: "json" };

const root = join(import.meta.dirname, "..");

/** Runs jscpd from the repo root and returns its JSON report. */
function scan() {
	const output = mkdtempSync(join(tmpdir(), "rift-jscpd-"));
	try {
		const result = runJscpd(["--reporters", "json", "--output", output], {
			cwd: root,
			stdio: "inherit",
		});
		if (result.error) throw result.error;
		if (result.status !== 0) process.exit(result.status ?? 1);
		return JSON.parse(readFileSync(join(output, "jscpd-report.json"), "utf8"));
	} finally {
		rmSync(output, { recursive: true, force: true });
	}
}

const [flag, path] = process.argv.slice(2);
const report =
	flag === "--report" && path ? JSON.parse(readFileSync(path, "utf8")) : scan();
const lines = report.statistics?.total?.duplicatedLines;
if (!Number.isInteger(lines)) {
	console.error("duplication: the jscpd report has no duplicated-lines total");
	process.exit(2);
}

const ceiling = ratchets.duplicatedLines;
if (lines > ceiling) {
	console.error(
		`duplication: ${lines} duplicated lines, ceiling ${ceiling} (quality-ratchets.json). List the clones with \`pnpm exec jscpd\`; remove the new copy, or ask the user to raise the ceiling`,
	);
	process.exit(1);
}
if (lines < ceiling) {
	console.error(
		`duplication: ${lines} duplicated lines: lower duplicatedLines in quality-ratchets.json to ${lines}`,
	);
	process.exit(1);
}
console.log(`duplication: ${lines} duplicated lines, at the ceiling`);
