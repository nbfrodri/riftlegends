import { globSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

// #1249: the test debt only goes down. Every expected failure and every skipped
// test is a site in the source, counted by reading it (nothing runs). The
// inventory in docs/audits/2026-12-09-fallos-esperados.md names, per file and
// per issue, how many there are, and holds the ceiling. Adding one without
// raising the ceiling, or without an issue in the inventory, fails here.
//
// What counts as a site:
//   - `test.fails` / `it.fails`, written out;
//   - `"misses"`, the status that turns a calibration limit into a `test.fails`
//     (a literal in a status map, band call or ternary; not the type, not the
//     `=== "misses"` that reads it);
//   - an unconditional `.skip(` (its first argument is a title), `.todo`-free,
//     and `xit`, `xtest` or `xdescribe`.
// What does not: `skipIf`, `runIf` and `test.skip(condition, reason)`, which
// depend on the machine (Windows, root, Xvfb, `RIFT_BENCH`) and run elsewhere.
const root = fileURLToPath(new URL("../../../", import.meta.url));
const ownPath = "packages/ui-kit/test/test-debt.test.ts";
const inventoryPath = "docs/audits/2026-12-09-fallos-esperados.md";

// Keeps strings whole and drops comments, so a quoted `//` stays code and a
// commented `test.fails` is not counted.
const stringOrComment =
	/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const withoutComments = (source: string) =>
	source.replace(stringOrComment, (_all, text?: string) => text ?? " ");
const typeDeclarations = /\btype\s+\w+\s*=[^;]+;/g;

const sites: [string, RegExp][] = [
	["fails", /\b(?:it|test)\.fails\b(?!\s*:)/g],
	["misses", /(?<!===\s*)"misses"/g],
	["skip", /\b(?:it|test|describe)\.skip\(\s*["'`]/g],
	["x", /\b(?:xit|xtest|xdescribe)\(/g],
];

/** The sites in one source file, by kind. */
function countSites(source: string) {
	// The two lines that turn `"misses"` into `test.fails` name both.
	const code = withoutComments(source).replace(typeDeclarations, " ");
	const found: Record<string, number> = {};
	for (const [kind, pattern] of sites) {
		let count = 0;
		for (const line of code.split("\n")) {
			if (kind === "fails" && /"misses"/.test(line)) continue;
			count += line.match(pattern)?.length ?? 0;
		}
		if (count > 0) found[kind] = count;
	}
	return found;
}

const total = (found: Record<string, number>) =>
	Object.values(found).reduce((sum, count) => sum + count, 0);

function counted() {
	const files = globSync(
		["{apps,packages,scripts,tools}/**/*.{test,spec}.{ts,tsx}"],
		{ cwd: root, exclude: ["**/node_modules/**", "**/dist/**"] },
	);
	expect(files.length).toBeGreaterThan(100);
	const byFile = new Map<string, number>();
	for (const file of files.map((f) => f.replaceAll("\\", "/")).sort()) {
		// Playwright keeps its screenshots in folders named like the spec.
		if (file === ownPath || statSync(join(root, file)).isDirectory()) continue;
		const count = total(countSites(readFileSync(join(root, file), "utf8")));
		if (count > 0) byFile.set(file, count);
	}
	return byFile;
}

type Entry = { file: string; issue: string; count: number; line: number };

function inventory() {
	const lines = readFileSync(join(root, inventoryPath), "utf8").split("\n");
	const ceiling = Number(
		lines.join("\n").match(/^\*\*Tope: (\d+)\*\*/m)?.[1] ?? Number.NaN,
	);
	const entries: Entry[] = lines.flatMap((text, index) => {
		const cells = text.split("|").map((cell) => cell.trim());
		const file = cells[1]?.match(/^`([^`]+)`$/)?.[1];
		if (!file) return [];
		return [
			{
				file,
				issue: cells[2] ?? "",
				count: Number(cells[3]),
				line: index + 1,
			},
		];
	});
	return { ceiling, entries };
}

test("the guard counts expected failures, skips and misses, and nothing else", () => {
	const source = `
		test.fails("a", () => {});
		it.fails.each(rows)("b", () => {});
		(status === "misses" ? test.fails : test)("c", () => {});
		const map: Record<string, Status> = { x: "misses", y: "holds" };
		type Status = "holds" | "misses";
		// test.fails("commented")
		const note = "// not a comment, test.fails";
		test.skip("d", () => {});
		describe.skip("e", () => {});
		xit("f", () => {});
		test.skipIf(!process.env.RIFT_BENCH)("g", () => {});
		it.runIf(process.platform === "linux")("h", () => {});
		test.skip(process.platform !== "linux", "Linux CI baseline");
		test.skip(true, "too small");
		test.todo("i");
	`;
	expect(countSites(source)).toEqual({
		fails: 3,
		misses: 1,
		skip: 2,
		x: 1,
	});
});

test("the inventory has a ceiling and entries", () => {
	const { ceiling, entries } = inventory();
	expect(Number.isInteger(ceiling)).toBe(true);
	expect(entries.length).toBeGreaterThan(0);
});

test("the test debt is not above the ceiling in the repo", () => {
	const { ceiling } = inventory();
	const now = [...counted().values()].reduce((sum, n) => sum + n, 0);
	expect(
		now,
		`${now} expected failures and skips, ceiling ${ceiling} (${inventoryPath}). Fix one, or ask for the ceiling to go up`,
	).toBeLessThanOrEqual(ceiling);
});

test("every inventory entry cites an issue and a count", () => {
	const bad = inventory()
		.entries.filter(
			({ issue, count }) =>
				!/#\d{2,5}\b/.test(issue) || !Number.isInteger(count) || count < 1,
		)
		.map(({ file, line }) => `${inventoryPath}:${line} ${file}`);
	expect(bad).toEqual([]);
});

test("the inventory lists every site, per file", () => {
	const listed = new Map<string, number>();
	for (const { file, count } of inventory().entries)
		listed.set(file, (listed.get(file) ?? 0) + count);
	const now = counted();
	const differences = [...new Set([...listed.keys(), ...now.keys()])]
		.filter((file) => listed.get(file) !== now.get(file))
		.map(
			(file) =>
				`${file}: inventory ${listed.get(file) ?? 0}, source ${now.get(file) ?? 0}`,
		);
	expect(differences).toEqual([]);
});

test("the ceiling is the number of sites listed", () => {
	const { ceiling, entries } = inventory();
	expect(entries.reduce((sum, { count }) => sum + count, 0)).toBe(ceiling);
});
