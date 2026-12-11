// dedupe-decisions.mjs FILE... : drop the decision rows that a `merge=union`
// merge repeats, for ship.sh. A row repeats an earlier one, in any of the
// files, when it has the same date and title, the key that
// packages/ui-kit/test/decision-log.test.ts checks; the first copy stays.
// Prints each dropped row and rewrites only the files that change.
import { readFileSync, writeFileSync } from "node:fs";

const isRow = (line) => /^\| \d{4}-\d{2}-\d{2} \|/.test(line);

function key(row) {
	const [date, decision = ""] = row.slice(2).split(" | ");
	const title = decision.match(/\*\*([^*]+)\*\*/)?.[1] ?? decision.slice(0, 60);
	return `${date} ${title}`;
}

const seen = new Set();
for (const file of process.argv.slice(2)) {
	const lines = readFileSync(file, "utf8").split("\n");
	const kept = lines.filter((line) => {
		if (!isRow(line)) return true;
		const k = key(line);
		if (!seen.has(k)) {
			seen.add(k);
			return true;
		}
		console.log(`dropped from ${file}: ${line.slice(0, 70)}`);
		return false;
	});
	if (kept.length < lines.length) writeFileSync(file, kept.join("\n"));
}
