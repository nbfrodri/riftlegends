import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const pools = ["control", "packaged", "real-champions", "real"];
const defaultBlocks = "0,4000,8000";

function checkRanges(offsets) {
	const sorted = [...offsets].sort((a, b) => a - b);
	if (sorted.some((start, i) => i > 0 && start - sorted[i - 1] < 4000))
		throw new Error("Seed blocks overlap");
	return sorted;
}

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
	const blocks = checkRanges(entries.map(Number));
	if (blocks.length > 256) throw new Error("At most 256 blocks are supported");
	return blocks;
}

// Bands judged on the blocks together: each block prints its counts under
// `### <title> (counts)`, one column per field, and the sum has the verdict. A
// band with its own `pool` prints them once, out of the pool sections.
const JOINT = [
	// K18 (plan 08): who scores the pentakills. About 70 pentakills per pool in
	// 4,000 games leave the ADC's share ±6 pp (#1378).
	{
		key: "pentakills",
		title: "K18 pentakills by role",
		fields: ["total", "bot", "support"],
		rows: [
			{
				band: "K18 share of the pentakills by the ADC",
				part: "bot",
				of: "total",
				show: (share) => share.toFixed(3),
				holds: (share) => share >= 0.5 && share <= 0.9,
				limit: "0.5 to 0.9",
			},
			{
				band: "K18 share of the pentakills by the support",
				part: "support",
				of: "total",
				show: (share) => share.toFixed(3),
				holds: (share) => share <= 0.05,
				limit: "at most 0.05",
			},
		],
	},
	// K4 (plan 08): some 1,750 games per pool in 4,000 leave the rate ±0.85 pp
	// (user, 01-01-2027). Same limits as `COMEBACKS` in the core.
	{
		key: "comebacks",
		title: "K4 comebacks from 3,000 down at 20 min",
		fields: ["games", "comebacks"],
		rows: [
			{
				band: "K4 comebacks, %",
				part: "comebacks",
				of: "games",
				show: (share) => (share * 100).toFixed(2),
				holds: (share) => share >= 0.07 && share <= 0.15,
				limit: "7 to 15",
			},
		],
	},
	// What drafting well is worth (#2256). A block's 13,340 games per duel leave
	// ±0.43 pp; the three together, 40,020 games, ±0.25.
	{
		key: "duels",
		title: "Coach duels",
		pool: "real",
		fields: ["games", "strong", "advised"],
		rows: [
			{
				band: "Strong coach against an average one, % of games won",
				part: "strong",
				of: "games",
				show: (share) => (share * 100).toFixed(2),
				holds: (share) => share >= 0.53 && share <= 0.55,
				limit: "53 to 55",
			},
			{
				band: "Good first advice against an average coach, % of games won",
				part: "advised",
				of: "games",
				show: (share) => (share * 100).toFixed(2),
				holds: (share) => share >= 0.52,
				limit: "at least 52",
			},
		],
	},
];

/** The counts of a table row, by field, or null if the row is not theirs. */
function countsOf(line, fields) {
	const cells = line
		.slice(1, -1)
		.split("|")
		.map((cell) => cell.trim());
	if (cells.length !== fields.length || !cells.every((c) => /^\d+$/.test(c)))
		return null;
	return Object.fromEntries(
		fields.map((field, i) => [field, Number(cells[i])]),
	);
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
function parseReport(report, sha, block) {
	const bands = Object.fromEntries(pools.map((pool) => [pool, []]));
	const crossings = [];
	const joint = Object.fromEntries(JOINT.map(({ key }) => [key, {}]));
	let rows;
	let current;
	let counting;
	for (const line of report.split(/\r?\n/)) {
		if (line.startsWith("#")) {
			const pool = /^## Pool (\S+) \(4000 games\)$/.exec(line)?.[1];
			if (pool) current = pools.includes(pool) ? pool : undefined;
			rows = pools.includes(pool) ? bands[pool] : undefined;
			if (line === "## K9 identity crossings (300 pairs per side)") {
				rows = crossings;
				current = undefined;
			}
			counting = JOINT.find(
				(j) => (j.pool ?? current) && line === `### ${j.title} (counts)`,
			);
		}
		const counts = counting && countsOf(line, counting.fields);
		if (counts) {
			joint[counting.key][counting.pool ?? current] = counts;
			counting = undefined;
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
		...Object.fromEntries(
			Object.entries(joint).filter(([, counts]) => Object.keys(counts).length),
		),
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

const poolsOf = ({ pool }) => (pool ? [pool] : pools);

/** The joint rows of a count in a pool, or null if a block has no counts. */
function jointRows({ key, rows }, blocks, pool) {
	const counts = blocks.map((block) => block[key]?.[pool]);
	if (counts.some((count) => count === undefined)) return null;
	const sum = (field) =>
		counts.reduce((total, count) => total + count[field], 0);
	return rows.map(({ band, part, of, show, holds, limit }) => {
		const total = sum(of);
		const share = total === 0 ? 0 : sum(part) / total;
		return {
			band,
			measured: `${show(share)} of ${total}`,
			limit,
			holds: total > 0 && holds(share),
		};
	});
}

const jointTitle = ({ title }, blocks) =>
	`## ${title}, blocks ${blocks.map((block) => block.block).join(", ")}`;

function renderJoint(joint, blocks) {
	checkRanges(blocks.map((b) => b.block));
	const rows = poolsOf(joint).flatMap((pool) =>
		(jointRows(joint, blocks, pool) ?? []).map((row) => [
			pool,
			row.band,
			row.measured,
			row.limit,
			verdict(row),
		]),
	);
	if (!rows.length) return [];
	return [
		`${jointTitle(joint, blocks)}\n\n${table(["Pool", "Band", "Measured", "Limit", "Holds"], rows)}`,
	];
}

function compareJoint(joint, base, head) {
	for (const blocks of [base, head]) checkRanges(blocks.map((b) => b.block));
	const value = (row) => (row ? `${row.measured} (${verdict(row)})` : "—");
	const rows = poolsOf(joint).flatMap((pool) => {
		const [previous, next] = [base, head].map((blocks) =>
			jointRows(joint, blocks, pool),
		);
		return joint.rows.map(({ band }, i) => [
			pool,
			band,
			value(previous?.[i]),
			value(next?.[i]),
		]);
	});
	return `${jointTitle(joint, head)}\n\n${table(["Pool", "Band", "Base", "Branch"], rows)}`;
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
	case "render": {
		const blocks = process.argv.slice(3).map(data);
		output = [
			...blocks.map(render),
			...JOINT.flatMap((joint) => renderJoint(joint, blocks)),
		].join("\n\n");
		break;
	}
	case "together": {
		const [base, head] = [first, second].map((files) =>
			files.split(",").map(data),
		);
		output = JOINT.map((joint) => compareJoint(joint, base, head)).join("\n\n");
		break;
	}
	case "diff":
		output = compare(data(first), data(second));
		break;
	default:
		throw new Error(
			"Expected blocks, artifact, parse, render, diff or together",
		);
}
writeFileSync(1, `${output}\n`);
