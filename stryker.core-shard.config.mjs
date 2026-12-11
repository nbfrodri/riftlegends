import core from "./stryker.config.json" with { type: "json" };
import shards from "./stryker.core-shards.json" with { type: "json" };

// One shard of the core campaign: the core config with `mutate` narrowed to the
// shard's globs (CORE_SHARD names it in stryker.core-shards.json). The core
// alone does not finish in one 6 h GitHub job (#1252). Without CORE_SHARD the
// config covers the whole core, like stryker.config.json (tools such as Knip
// load it without a shard). The break applies to the whole core, not to each
// shard: scripts/mutation-score.mjs adds the shards up and enforces it.
const shard = process.env.CORE_SHARD ?? "all";
const globs = shard === "all" ? Object.values(shards).flat() : shards[shard];
if (!globs) {
	throw new Error(
		`CORE_SHARD must be one of: ${Object.keys(shards).join(", ")} (got "${shard}")`,
	);
}

export default {
	...core,
	mutate: [...globs, ...core.mutate.filter((glob) => glob.startsWith("!"))],
	thresholds: { ...core.thresholds, break: null },
	reporters: [...core.reporters, "json"],
	htmlReporter: { fileName: `reports/mutation/core-${shard}.html` },
	jsonReporter: { fileName: `reports/mutation/core-${shard}.json` },
};
