import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import config from "../../../config/stryker.config.json" with { type: "json" };
import shards from "../../../config/stryker.core-shards.json" with {
	type: "json",
};

const root = join(import.meta.dirname, "..", "..", "..");

const include = config.mutate.filter((glob) => !glob.startsWith("!"));
const exclude = config.mutate
	.filter((glob) => glob.startsWith("!"))
	.map((glob) => glob.slice(1));

function mutated(patterns: readonly string[]): string[] {
	return globSync([...patterns], { cwd: root, exclude })
		.map((path) => path.replaceAll("\\", "/"))
		.sort();
}

test("mutation covers calendar scheduling and excludes test fixtures", () => {
	const files = mutated(include);
	expect(files).toContain("packages/core/competition/calendar-fixtures.ts");
	expect(files.filter((path) => path.endsWith(".fixtures.ts"))).toEqual([]);
});

const linesOf = (path: string) =>
	readFileSync(join(root, path), "utf8").split("\n").length - 1;

/** A pattern without its lines (`file.ts:1-90`), and the lines, if it has any. */
function withLines(pattern: string) {
	const [, glob = pattern, from, to] =
		pattern.match(/^(.*):(\d+)-(\d+)$/) ?? [];
	return { glob, lines: from ? [Number(from), Number(to)] : null };
}

test("every line of the mutated core belongs to exactly one mutation shard", () => {
	expect(config.mutate).toContain("!packages/core/test/**");
	const all = mutated(include);
	const owned = new Map<string, (readonly number[])[]>();
	for (const { glob, lines } of Object.values(shards).flat().map(withLines)) {
		for (const path of mutated([glob])) {
			const part = lines ?? [1, linesOf(path)];
			owned.set(path, [...(owned.get(path) ?? []), part]);
		}
	}
	// Each part starts after the one before, and the last ends with the file.
	const broken = all.filter((path) => {
		const parts = [...(owned.get(path) ?? [])].sort(
			([a = 0], [b = 0]) => a - b,
		);
		const end = parts.reduce(
			(last, [from, to = 0]) => (from === last + 1 ? to : Number.NaN),
			0,
		);
		return end !== linesOf(path);
	});
	expect(broken).toEqual([]);
	expect([...owned.keys()].sort()).toEqual(all);
});
