import { globSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import config from "../../../stryker.config.json" with { type: "json" };
import shards from "../../../stryker.core-shards.json" with { type: "json" };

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

test("every mutated core file belongs to exactly one mutation shard", () => {
	expect(config.mutate).toContain("!packages/core/test/**");
	const all = mutated(include);
	const owners = new Map<string, string[]>();
	for (const [name, globs] of Object.entries(shards)) {
		for (const path of mutated(globs)) {
			owners.set(path, [...(owners.get(path) ?? []), name]);
		}
	}
	const unowned = all.filter((path) => !owners.has(path));
	const shared = [...owners].filter(([, names]) => names.length > 1);
	expect({ unowned, shared }).toEqual({ unowned: [], shared: [] });
	expect([...owners.keys()].sort()).toEqual(all);
});
