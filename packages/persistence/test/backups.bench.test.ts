import {
	existsSync,
	readdirSync,
	readFileSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import type { Session } from "@rift-legends/core";
import { expect, test, vi } from "vitest";
import { type CareerFile, careerLibrary, persistCommand } from "../index";
import { diskProbe, judgeTime, percentile } from "./disk-probe";
import { add, emit, firstCareer, label, type Toy, tempDir, toy } from "./toy";

// Plan 28, V2 (#808): the monthly copy of a career does not hold the next
// command back more than 100 ms: a worker takes the snapshot and it is
// written compressed, each part synced (#1200, #1452). V3 (#1417): the copy and
// the export hold the whole snapshot in memory, about 1x the file; the user
// accepted that on 16-12 and this bench watches it, for a year and for 5
// seasons (52 MB each, #982). It writes about 1 GB, so it is skipped by
// default:
//   RIFT_BENCH=1 pnpm exec vitest run --project persistence backups.bench --silent=false

const MB = 1024 * 1024;
const DELAY_BUDGET_MS = 100;
/** Writes that tell how the disk is before the copy (#2050). */
const PROBE_WRITES = 200;
/** V3: the extra memory of a copy, with margin over its 1x (#1417). */
const copyBudget = (fileBytes: number) => 1.25 * fileBytes + 32 * MB;
/**
 * The export also gzips the snapshot through a stream, whose chunks wait for
 * the garbage collector: up to about 64 MB more measured on a 65 MB career.
 */
const exportBudget = (fileBytes: number) => copyBudget(fileBytes) + 64 * MB;

/** A career at the end of a real year, with room to spare (plan 13). */
const YEAR_BYTES = 64 * MB;
/** A career of 5 real seasons (plan 13, §7, #982). */
const SEASONS_BYTES = 262 * MB;
/** The facts that one command adds while the career grows. */
const GROWTH_BYTES = 8 * MB;

const dir = tempDir({ disk: true });

/** Collects the garbage, so it does not count as the copy's memory. */
setFlagsFromString("--expose-gc");
const gc: () => void = runInNewContext("gc");

/** One command that saves `gameDate`, and how long it took. */
const timed = (
	store: CareerFile,
	session: Session<Toy>,
	gameDate: string,
	command = add(session, 1),
) => {
	const started = performance.now();
	const { session: next } = persistCommand(
		store,
		toy.handle,
		session,
		command,
		(state) => ({ state: JSON.stringify(state), gameDate }),
	);
	return { next, ms: performance.now() - started };
};

const median = (values: readonly number[]) =>
	[...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** Text that gzip folds about as much as a career's: names and figures. */
const figures = (() => {
	let seed = 1;
	const next = (below: number) => {
		seed = (seed * 48_271) % 2_147_483_647;
		return seed % below;
	};
	return () => {
		let text = "";
		while (text.length < 10_000)
			text += `{"player":"p${next(400)}","gold":${next(20_000)},"kills":${next(12)},"minute":${next(45)}},`;
		return text;
	};
})();
const facts = (bytes: number) =>
	Array.from({ length: Math.ceil(bytes / 10_000) }, () => ({
		type: "toy.x",
		text: figures(),
	}));

/** The process's peak memory so far: Linux keeps it in `VmHWM`. */
const highWaterMark = () => {
	const kb = /^VmHWM:\s+(\d+) kB$/m.exec(
		readFileSync("/proc/self/status", "utf8"),
	)?.[1];
	return kb === undefined ? undefined : Number(kb) * 1024;
};

/**
 * How far the process's memory rose above where it was while `work` ran.
 * On Linux the kernel's own peak is reset first, so no short peak is missed;
 * elsewhere the memory is sampled every 5 ms.
 */
async function peakAbove(work: () => Promise<unknown>) {
	gc();
	const kernel = existsSync("/proc/self/clear_refs");
	if (kernel) writeFileSync("/proc/self/clear_refs", "5");
	const base = process.memoryUsage().rss;
	let peak = base;
	const sample = setInterval(() => {
		peak = Math.max(peak, process.memoryUsage().rss);
	}, 5);
	try {
		await work();
	} finally {
		clearInterval(sample);
	}
	peak = Math.max(peak, process.memoryUsage().rss);
	return (kernel ? (highWaterMark() ?? peak) : peak) - base;
}

const mb = (bytes: number) => `${(bytes / MB).toFixed(0)} MB`;

test.skipIf(!process.env.RIFT_BENCH).for([
	{ career: "a year", bytes: YEAR_BYTES },
	{ career: "5 seasons", bytes: SEASONS_BYTES },
])(
	"a monthly copy of $career holds no command back more than 100 ms and its memory stays within budget",
	{ timeout: 600_000 },
	async ({ bytes }, { skip }) => {
		const folder = join(dir(), "careers");
		const library = careerLibrary(folder);
		const { session: created, career } = firstCareer();
		const store = library.create("c1", { ...career, label });
		const file = join(folder, "c1.sqlite");
		let session = created;
		while (statSync(file).size < bytes) {
			const more = emit(session, facts(GROWTH_BYTES));
			session = timed(store, session, "2026-01-20", more).next;
		}
		const fileBytes = statSync(file).size;
		expect(fileBytes).toBeGreaterThanOrEqual(bytes);

		// Exported first: the copy after it measures its own memory.
		const exportMemory = await peakAbove(() =>
			library.export("c1", join(dir(), "c1.rlcareer")),
		);

		const probe = diskProbe(dir());
		for (let n = 0; n < PROBE_WRITES; n++) probe.write();
		probe.close();
		const disk = percentile(probe.times, 0.95);

		// Commands with no copy, one per turn of the event loop, as the host
		// gets them.
		const alone: number[] = [];
		for (let n = 0; n < 20; n++) {
			const { next, ms } = timed(store, session, "2026-01-20");
			session = next;
			alone.push(ms);
			await wait(5);
		}

		// The command that reaches February starts the copy; the next ones
		// come while it runs.
		let copyMs = 0;
		let firstSaveMs = 0;
		let pinWait = 0;
		const during: number[] = [];
		const copyMemory = await peakAbove(async () => {
			const started = performance.now();
			session = timed(store, session, "2026-02-01").next;
			let copying = true;
			const copied = store.backedUp().then(() => {
				copying = false;
			});
			// Send the first save immediately to include any wait for the pin.
			const waitForPin = Atomics.wait;
			const firstAfterCrossing = (() => {
				using _spy = vi.spyOn(Atomics, "wait").mockImplementation((...args) => {
					const started = performance.now();
					try {
						return waitForPin(...args);
					} finally {
						pinWait += performance.now() - started;
					}
				});
				return timed(store, session, "2026-02-02");
			})();
			session = firstAfterCrossing.next;
			firstSaveMs = firstAfterCrossing.ms;
			during.push(firstAfterCrossing.ms);
			while (copying) {
				await wait(5);
				if (!copying) break;
				const { next, ms } = timed(store, session, "2026-02-02");
				session = next;
				during.push(ms);
			}
			await copied;
			copyMs = performance.now() - started;
		});
		store.close();

		const copy = join(folder, "backups", "c1", "month-2026-02.sqlite");
		const copyBytes = statSync(copy).size;
		const base = median(alone);
		const worst = Math.max(...during);
		console.log(
			`${mb(fileBytes)} career: compressed copy ${mb(copyBytes)}, ` +
				`written and checked in ${copyMs.toFixed(0)} ms; ` +
				`command alone ${base.toFixed(1)} ms, ` +
				`first save after crossing ${firstSaveMs.toFixed(1)} ms ` +
				`(pin wait ${pinWait.toFixed(1)} ms), ` +
				`worst during the copy ${worst.toFixed(1)} ms over ${during.length}; ` +
				`disk alone p95 ${disk.toFixed(1)} ms; ` +
				`memory: copy +${mb(copyMemory)}, export +${mb(exportMemory)} ` +
				`(budgets ${mb(copyBudget(fileBytes))} and ${mb(exportBudget(fileBytes))})`,
		);
		expect(readdirSync(join(folder, "backups", "c1"))).toEqual([
			"month-2026-02.sqlite",
		]);
		expect(during.length).toBeGreaterThan(1);
		expect(copyBytes).toBeLessThan(fileBytes / 2);
		expect(copyMemory).toBeLessThan(copyBudget(fileBytes));
		expect(exportMemory).toBeLessThan(exportBudget(fileBytes));
		const delay = worst - base;
		judgeTime({
			label: `delay of a command during the copy of ${mb(fileBytes)}: ${delay.toFixed(1)} ms, budget ${DELAY_BUDGET_MS} ms`,
			fits: delay < DELAY_BUDGET_MS,
			disk,
			skip,
		});
	},
);
