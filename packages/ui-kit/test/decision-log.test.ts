import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

// The decision log says what was decided and links to where the detail lives
// (#658): calibration figures, code constants and implementation detail belong
// in the plan or the code, so rows stay short and cannot go stale.
const root = fileURLToPath(new URL("../../../", import.meta.url));
const maxLength = 400;
const link = /\[([^\]]*)\]\([^)\s]+\)/g;
const constant = /\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/;

type Row = { file: string; line: number; text: string };

function rows(): Row[] {
	const files = globSync("docs/decisions/*.md", { cwd: root });
	return files.flatMap((file) =>
		readFileSync(join(root, file), "utf8")
			.split("\n")
			.map((text, index) => ({ file, line: index + 1, text }))
			.filter(({ text }) => /^\| \d{4}-\d{2}-\d{2} \|/.test(text)),
	);
}

const where = ({ file, line }: Row) => `${file}:${line}`;

test("the decision log has rows", () => {
	expect(rows().length).toBeGreaterThan(100);
});

test(`no decision row is longer than ${maxLength} characters without its URLs`, () => {
	const long = rows()
		.map((row) => ({ row, length: [...row.text.replace(link, "$1")].length }))
		.filter(({ length }) => length > maxLength)
		.map(({ row, length }) => `${where(row)} (${length})`);
	expect(long).toEqual([]);
});

test("every decision row links to its source", () => {
	const unlinked = rows()
		.filter(({ text }) => !/\]\([^)\s]+\)/.test(text))
		.map(where);
	expect(unlinked).toEqual([]);
});

test("no decision row repeats a code constant", () => {
	const found = rows()
		.filter(({ text }) => constant.test(text.replace(/\]\([^)]*\)/g, "]")))
		.map((row) => `${where(row)}: ${row.text.match(constant)?.[0]}`);
	expect(found).toEqual([]);
});

test("no decision row is repeated", () => {
	const seen = new Map<string, string>();
	const repeated: string[] = [];
	for (const row of rows()) {
		const [date, decision = ""] = row.text.slice(2).split(" | ");
		const title =
			decision.match(/\*\*([^*]+)\*\*/)?.[1] ?? decision.slice(0, 60);
		const key = `${date} ${title}`;
		const first = seen.get(key);
		if (first) repeated.push(`${where(row)} repeats ${first}`);
		else seen.set(key, where(row));
	}
	expect(repeated).toEqual([]);
});
