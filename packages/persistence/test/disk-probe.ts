import {
	appendFileSync,
	closeSync,
	fsyncSync,
	openSync,
	writeSync,
} from "node:fs";
import { join } from "node:path";

/**
 * The disk of the machine that runs a bench (#2050). A save waits for the
 * disk, and the runners of the CI have two kinds: with the bench running, the
 * p95 of a synced write of 512 KB was at most 1.1 ms in some and 3 to 70 ms in
 * the rest, with the same code. A time over its budget is only judged on the
 * first kind.
 */

/** The p95 of `diskProbe` up to which a disk is a normal one. */
export const NORMAL_DISK_MS = 2;
/** Commands per write of the probe: few, so that it does not load the disk. */
export const PROBE_EVERY = 4;
const PROBE_BYTES = 512 * 1024;

/** Nearest-rank percentile, as the benches have always read it. */
export function percentile(values: readonly number[], p: number): number {
	const sorted = [...values].sort((a, b) => a - b);
	return (
		sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0
	);
}

/** Times synced writes to a plain file in `dir`, with no SQLite nor game. */
export function diskProbe(dir: string) {
	const file = openSync(join(dir, "disk-probe"), "w");
	const data = Buffer.alloc(PROBE_BYTES, "x");
	const times: number[] = [];
	let commands = 0;
	const write = () => {
		const started = performance.now();
		writeSync(file, data);
		fsyncSync(file);
		times.push(performance.now() - started);
	};
	return {
		/** Milliseconds of each write so far. */
		times,
		write,
		/** After each command measured: the disk as that command found it. */
		command() {
			commands++;
			if (commands % PROBE_EVERY === 0) write();
		},
		close: () => closeSync(file),
	};
}

/**
 * Judges a time already compared with its budget. Over it, it fails on a
 * normal disk; on a slow one it is not judged: the test is skipped with the
 * figures, never passed, and `bench.yml` repeats the run on another runner.
 */
export function judgeTime({
	label,
	fits,
	disk,
	skip,
	notJudged = process.env.RIFT_BENCH_NOT_JUDGED,
}: {
	/** What was measured, with its figures. */
	readonly label: string;
	readonly fits: boolean;
	/** The p95 of the disk's own writes, in milliseconds. */
	readonly disk: number;
	/** Vitest's `skip` of the test. */
	readonly skip: (note: string) => unknown;
	/** The file where the workflow reads what was not judged. */
	readonly notJudged?: string | undefined;
}): void {
	if (fits) return;
	const figures = `disk alone: p95 ${disk.toFixed(1)} ms, normal up to ${NORMAL_DISK_MS} ms`;
	if (disk <= NORMAL_DISK_MS)
		throw new Error(`${label}: over its budget (${figures})`);
	const note = `${label}: not judged, the disk is slow (${figures})`;
	console.log(note);
	if (notJudged) appendFileSync(notJudged, `${note}\n`);
	skip(note);
}
