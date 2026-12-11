// dedupe-decisions.mjs FILE... : drop the decision rows that a `merge=union`
// merge repeats, for ship.sh. Rows with the same date and title (the key that
// packages/ui-kit/test/decision-log.test.ts checks, in any of the files) are
// one decision: if their text is the same, but for spaces or a final full stop,
// the first copy stays and the others go. If their text differs, both sides
// edited the row: it changes nothing, names both rows and exits 1.
import { readFileSync, writeFileSync } from "node:fs";

const isRow = (line) => /^\| \d{4}-\d{2}-\d{2} \|/.test(line);

function key(row) {
	const [date, decision = ""] = row.slice(2).split(" | ");
	const title = decision.match(/\*\*([^*]+)\*\*/)?.[1] ?? decision.slice(0, 60);
	return `${date} ${title}`;
}

/** The row's text without spacing differences or a full stop ending a cell. */
const normalized = (row) =>
	row
		.replace(/\s+/g, " ")
		.replace(/\.\s*\|/g, " |")
		.trim();

const files = process.argv.slice(2).map((file) => ({
	file,
	lines: readFileSync(file, "utf8").split("\n"),
}));
const first = new Map();
const differ = [];
for (const { file, lines } of files) {
	lines.forEach((line, i) => {
		if (!isRow(line)) return;
		const where = `${file}:${i + 1}`;
		const seen = first.get(key(line));
		if (!seen) first.set(key(line), { line, where });
		else if (normalized(seen.line) !== normalized(line))
			differ.push(`${seen.where}\n  ${seen.line}\n${where}\n  ${line}`);
	});
}
if (differ.length > 0) {
	console.error(
		`Rows with the same date and title but different text; nothing changed, keep one by hand:\n${differ.join("\n")}`,
	);
	process.exit(1);
}
const keep = new Set([...first.values()].map(({ line }) => line));
for (const { file, lines } of files) {
	const kept = [];
	for (const line of lines) {
		if (isRow(line) && !keep.delete(line)) {
			console.log(`dropped from ${file}: ${line.slice(0, 70)}`);
		} else kept.push(line);
	}
	if (kept.length < lines.length) writeFileSync(file, kept.join("\n"));
}
