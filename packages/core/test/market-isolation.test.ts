import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const core = join(import.meta.dirname, "..");

// V10 (plan 30 §8): the value is read on request and nothing the match, the
// season or the career folds reads it, so adding it changes no fact, no
// golden and no `SIM_VERSION`.
test("V10: no core module outside market imports it", () => {
	const importers = readdirSync(core, { recursive: true, encoding: "utf8" })
		.filter(
			(file) =>
				file.endsWith(".ts") &&
				!file.includes("node_modules") &&
				!file.replaceAll("\\", "/").startsWith("market/"),
		)
		.filter((file) =>
			/from\s+["'][./]*\/?market\//.test(
				readFileSync(join(core, file), "utf8"),
			),
		);
	expect(importers).toEqual([]);
});
