import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const pools = ["control", "packaged", "real-champions", "real"];
const defaultBlocks = "0,4000,8000";

function parseBlocks(input) {
	const entries = input.split(",").map((entry) => entry.trim());
	if (
		entries.some(
			(entry) =>
				!/^\d+$/.test(entry) || !Number.isSafeInteger(Number(entry) + 3999),
		)
	) {
		throw new Error(
			"Blocks must be comma-separated, non-negative seed offsets",
		);
	}
	const blocks = [...new Set(entries.map(Number))].sort((a, b) => a - b);
	if (blocks.length > 256) throw new Error("At most 256 blocks are supported");
	return blocks;
}

function parseReport(report, sha, block) {
	const bands = Object.fromEntries(pools.map((pool) => [pool, []]));
	const crossings = [];
	let rows;
	for (const line of report.split(/\r?\n/)) {
		if (line.startsWith("#")) {
			const pool = /^## Pool (\S+) \(4000 games\)$/.exec(line)?.[1];
			rows = pools.includes(pool) ? bands[pool] : undefined;
			if (line === "## K9 identity crossings (300 pairs per side)") {
				rows = crossings;
			}
		}
		if (!rows || !line.startsWith("| ")) continue;
		const [band, measured, limit, verdict] = line
			.slice(1, -1)
			.split("|")
			.map((cell) => cell.trim());
		if (verdict === "yes" || verdict === "NO") {
			rows.push({ band, measured, limit, holds: verdict === "yes" });
		}
	}
	for (const pool of pools) {
		if (!bands[pool].length)
			throw new Error(`Missing band rows for pool ${pool}`);
	}
	if (process.env.CALIBRATION_K9 === "1" && !crossings.length) {
		throw new Error("Missing band rows for K9 identity crossings");
	}
	return {
		sha,
		block,
		pools: bands,
		...(crossings.length ? { crossings } : {}),
	};
}

function table(columns, rows) {
	return [columns, columns.map(() => "---"), ...rows]
		.map((cells) => `| ${cells.join(" | ")} |`)
		.join("\n");
}

const verdict = (row) => (row.holds ? "yes" : "NO");
const data = (file) => JSON.parse(readFileSync(file, "utf8"));
const groups = [...pools, "crossings"];
const rowsFor = (block, group) =>
	group === "crossings" ? (block.crossings ?? []) : block.pools[group];

function render(block) {
	const rows = groups.flatMap((pool) =>
		rowsFor(block, pool).map((row) => [
			pool,
			row.band,
			row.measured,
			row.limit,
			verdict(row),
		]),
	);
	return `## Block ${block.block}\n\n${table(["Pool", "Band", "Measured", "Limit", "Holds"], rows)}`;
}

function compare(base, head) {
	if (base.block !== head.block)
		throw new Error("Cannot compare different seed blocks");
	const value = (row) => (row ? `${row.measured} (${verdict(row)})` : "—");
	const index = (rows) =>
		new Map(
			rows.map((row) => [
				row.band.replace(/ of \d+ (?:games|fights)\b/g, ""),
				row,
			]),
		);
	const rows = groups.flatMap((pool) => {
		const previous = index(rowsFor(base, pool));
		const next = index(rowsFor(head, pool));
		return [...new Set([...previous.keys(), ...next.keys()])].map((band) => [
			pool,
			band,
			value(previous.get(band)),
			value(next.get(band)),
		]);
	});
	return `## Block ${base.block}\n\n${table(["Pool", "Band", "Base", "Branch"], rows)}`;
}

const [command, first, second, third] = process.argv.slice(2);
let output;
switch (command) {
	case "blocks":
		output = JSON.stringify(parseBlocks(first ?? defaultBlocks));
		break;
	case "artifact": {
		const blocks = parseBlocks(second ?? defaultBlocks).join(",");
		const suffix =
			blocks === defaultBlocks
				? ""
				: `-blocks-${createHash("sha256").update(blocks).digest("hex")}`;
		output = `calibration-${first}${suffix}`;
		break;
	}
	case "parse":
		output = JSON.stringify(
			parseReport(readFileSync(third, "utf8"), first, Number(second)),
			null,
			2,
		);
		break;
	case "render":
		output = process.argv.slice(3).map(data).map(render).join("\n\n");
		break;
	case "diff":
		output = compare(data(first), data(second));
		break;
	default:
		throw new Error("Expected blocks, artifact, parse, render or diff");
}
writeFileSync(1, `${output}\n`);
