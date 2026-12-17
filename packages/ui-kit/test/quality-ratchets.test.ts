import { globSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

// #1746: Biome's noExcessiveCognitiveComplexity is an error, and the functions
// that were already above it carry a suppression that cites #1748. Their
// number only goes down: it must match `complexitySuppressions` in
// quality-ratchets.json. Simplifying a function lowers it; raising it is the
// user's call. A suppression of the whole `complexity` group or of every lint
// rule also hides the rule, so it counts too.
const root = fileURLToPath(new URL("../../../", import.meta.url));
const ownPath = "packages/ui-kit/test/quality-ratchets.test.ts";
const ratchetsPath = "quality-ratchets.json";

const suppression =
	/biome-ignore(?:-all|-start)? lint(?:\/complexity(?:\/noExcessiveCognitiveComplexity)?)?(?:\([^)]*\))?\s*:([^\n]*)/g;

/** The explanations of the suppressions that hide the rule in one source. */
function suppressions(source: string) {
	return [...source.matchAll(suppression)].map(([, why = ""]) => why.trim());
}

function sources() {
	const files = globSync(["**/*.{ts,tsx,js,jsx,mjs,cjs}"], {
		cwd: root,
		exclude: [
			"**/node_modules/**",
			"**/dist/**",
			"**/out/**",
			".stryker-tmp/**",
			"coverage/**",
			".claude/**",
		],
	});
	expect(files.length).toBeGreaterThan(500);
	return (
		files
			.map((file) => file.replaceAll("\\", "/"))
			// Playwright keeps its screenshots in folders named like the spec.
			.filter((file) => file !== ownPath && statSync(join(root, file)).isFile())
			.sort()
	);
}

function counted() {
	return sources().flatMap((file) =>
		suppressions(readFileSync(join(root, file), "utf8")).map((why) => ({
			file,
			why,
		})),
	);
}

const ceiling = (): number =>
	JSON.parse(readFileSync(join(root, ratchetsPath), "utf8"))
		.complexitySuppressions;

test("the guard counts the suppressions that hide the complexity rule", () => {
	const source = `
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
		{/* biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748 */}
		// biome-ignore lint/complexity: #12
		// biome-ignore lint: everything
		// biome-ignore-all lint/complexity/noExcessiveCognitiveComplexity: #34
		// biome-ignore lint/complexity/noForEach: another rule
		// biome-ignore lint/suspicious/noDebugger: another group
		// biome-ignore format: not a lint rule
	`;
	expect(suppressions(source)).toEqual([
		"#1748",
		"#1748 */}",
		"#12",
		"everything",
		"#34",
	]);
});

test("the ceiling is a whole number", () => {
	expect(Number.isInteger(ceiling())).toBe(true);
});

test("every complexity suppression cites an issue", () => {
	const bare = counted()
		.filter(({ why }) => !/#\d{2,5}\b/.test(why))
		.map(({ file, why }) => `${file}: ${why}`);
	expect(bare).toEqual([]);
});

test("the complexity suppressions match the ceiling, which only goes down", () => {
	const now = counted().length;
	const limit = ceiling();
	expect(
		now,
		now > limit
			? `${now} complexity suppressions, ceiling ${limit} (${ratchetsPath}). Simplify the function, or ask the user to raise the ceiling`
			: `${now} complexity suppressions: lower complexitySuppressions in ${ratchetsPath} to ${now}`,
	).toBe(limit);
});
