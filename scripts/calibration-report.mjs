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

/** Games won in each duel between coaches (#2256), or nothing if not played. */
function parseDuels(report) {
	const rows = report.matchAll(/^\| (strong|advised) \| (\d+) \| (\d+) \|$/gm);
	return Object.fromEntries(
		[...rows].map(([, duel, won, total]) => [
			duel,
			{ won: Number(won), total: Number(total) },
		]),
	);
}

const PENTAKILLS = "### K18 pentakills by role (counts)";

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
function parseReport(report, sha, block) {
	const bands = Object.fromEntries(pools.map((pool) => [pool, []]));
	const crossings = [];
	const pentakills = {};
	const duels = parseDuels(report);
	let rows;
	let current;
	let counting = false;
	for (const line of report.split(/\r?\n/)) {
		if (line.startsWith("#")) {
			const pool = /^## Pool (\S+) \(4000 games\)$/.exec(line)?.[1];
			if (pool) current = pools.includes(pool) ? pool : undefined;
			rows = pools.includes(pool) ? bands[pool] : undefined;
			if (line === "## K9 identity crossings (300 pairs per side)") {
				rows = crossings;
				current = undefined;
			}
			counting = line === PENTAKILLS && current !== undefined;
		}
		const counts = /^\| (\d+) \| (\d+) \| (\d+) \|$/.exec(line);
		if (counting && counts) {
			const [total, bot, support] = counts.slice(1).map(Number);
			pentakills[current] = { total, bot, support };
			counting = false;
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
		...(Object.keys(pentakills).length ? { pentakills } : {}),
		...(Object.keys(duels).length ? { duels } : {}),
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

// K18 (plan 08): who scores the pentakills, on the blocks together. About 70
// pentakills per pool in 4,000 games leave the ADC's share ±6 pp, so the
// limits are judged on the sum of the three blocks, 12,000 games (#1378).
const K18 = [
	["ADC", "bot", (share) => share >= 0.5 && share <= 0.9, "0.5 to 0.9"],
	["support", "support", (share) => share <= 0.05, "at most 0.05"],
];

// What drafting well is worth (#2256). A block's 13,340 games per duel leave
// ±0.43 pp; the three together, 40,020 games, ±0.25.
const DUELS = [
	[
		"strong",
		"Strong coach against an average one, % of games won",
		(won) => won >= 53 && won <= 55,
		"53 to 55",
	],
	[
		"advised",
		"Good first advice against an average coach, % of games won",
		(won) => won >= 52,
		"at least 52",
	],
];

/** The sum of `key` and of the totals, or null if a block has no counts. */
function tally(counts, key) {
	if (counts.some((count) => count === undefined)) return null;
	const sum = (k) => counts.reduce((total, count) => total + count[k], 0);
	return { part: sum(key), total: sum("total") };
}

/** A row judged on `counted`: its share times `scale`, or null without it. */
function judge(counted, scale, digits, holds, limit) {
	if (!counted) return null;
	const { part, total } = counted;
	const share = total === 0 ? 0 : (scale * part) / total;
	return {
		measured: `${share.toFixed(digits)} of ${total}`,
		limit,
		holds: total > 0 && holds(share),
	};
}

/** What is judged on every block together, by section. */
const TOGETHER = [
	{
		title: "K18 pentakills by role",
		rows: (blocks) =>
			pools.flatMap((pool) =>
				K18.map(([name, key, holds, limit]) => {
					const counts = blocks.map((block) => block.pentakills?.[pool]);
					return {
						pool,
						band: `K18 share of the pentakills by the ${name}`,
						judged: judge(tally(counts, key), 1, 3, holds, limit),
					};
				}),
			),
	},
	{
		title: "Coach duels",
		rows: (blocks) =>
			DUELS.map(([duel, band, holds, limit]) => {
				const counts = blocks.map((block) => block.duels?.[duel]);
				return {
					pool: "real",
					band,
					judged: judge(tally(counts, "won"), 100, 2, holds, limit),
				};
			}),
	},
];

const titled = (title, blocks, columns, rows) =>
	`## ${title}, blocks ${blocks.map((block) => block.block).join(", ")}\n\n${table(columns, rows)}`;

function renderTogether(blocks) {
	checkRanges(blocks.map((b) => b.block));
	return TOGETHER.flatMap(({ title, rows }) => {
		const judged = rows(blocks)
			.filter((row) => row.judged)
			.map(({ pool, band, judged: row }) => [
				pool,
				band,
				row.measured,
				row.limit,
				verdict(row),
			]);
		const columns = ["Pool", "Band", "Measured", "Limit", "Holds"];
		return judged.length ? [titled(title, blocks, columns, judged)] : [];
	});
}

function compareTogether(base, head) {
	for (const blocks of [base, head]) checkRanges(blocks.map((b) => b.block));
	const value = (row) => (row ? `${row.measured} (${verdict(row)})` : "—");
	return TOGETHER.map(({ title, rows }) => {
		const previous = rows(base);
		const compared = rows(head).map(({ pool, band, judged }, i) => [
			pool,
			band,
			value(previous[i].judged),
			value(judged),
		]);
		return titled(title, head, ["Pool", "Band", "Base", "Branch"], compared);
	}).join("\n\n");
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
		output = [...blocks.map(render), ...renderTogether(blocks)].join("\n\n");
		break;
	}
	case "together":
		output = compareTogether(
			first.split(",").map(data),
			second.split(",").map(data),
		);
		break;
	case "diff":
		output = compare(data(first), data(second));
		break;
	default:
		throw new Error(
			"Expected blocks, artifact, parse, render, diff or together",
		);
}
writeFileSync(1, `${output}\n`);
