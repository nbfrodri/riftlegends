import { globSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import config from "../../../stryker.config.json" with { type: "json" };
import shards from "../../../stryker.core-shards.json" with { type: "json" };

const root = join(import.meta.dirname, "..", "..", "..");

// The files Stryker mutates in `stryker.config.json`: its positive globs minus
// the negated ones (tests, `test/` and fixtures), written out here.
function mutated(patterns: readonly string[]): string[] {
	return globSync([...patterns], { cwd: root })
		.map((path) => path.replaceAll("\\", "/"))
		.filter(
			(path) =>
				!path.endsWith(".test.ts") &&
				!path.startsWith("packages/core/test/") &&
				!path.includes("/fixtures/"),
		)
		.sort();
}

test("every mutated core file belongs to exactly one mutation shard", () => {
	expect(config.mutate).toContain("!packages/core/test/**");
	const all = mutated(config.mutate.filter((glob) => !glob.startsWith("!")));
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
