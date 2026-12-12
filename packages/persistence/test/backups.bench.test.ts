import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import type { Session } from "@rift-legends/core";
import { expect, test, vi } from "vitest";
import { type CareerFile, careerLibrary, persistCommand } from "../index";
import { add, emit, firstCareer, label, type Toy, tempDir, toy } from "./toy";

// Plan 28, V2 (#808): the monthly copy of a 64 MB career does not hold the
// next command back more than 100 ms: a worker takes the snapshot and it is
// written 1 MB at a time, each part synced (#1200). It also prints how much
// memory the copy takes. It writes 128 MB, so it is skipped by default:
//   RIFT_BENCH=1 pnpm exec vitest run --project persistence backups.bench --silent=false

/** A career at the end of a real year, with room to spare (plan 13). */
const CAREER_BYTES = 64 * 1024 * 1024;
const DELAY_BUDGET_MS = 100;

const dir = tempDir({ disk: true });

/** One command that saves `gameDate`, and how long it took. */
const timed = (store: CareerFile, session: Session<Toy>, gameDate: string) => {
	const started = performance.now();
	const { session: next } = persistCommand(
		store,
		toy.handle,
		session,
		add(session, 1),
		(state) => ({ state: JSON.stringify(state), gameDate }),
	);
	return { next, ms: performance.now() - started };
};

const median = (values: readonly number[]) =>
	[...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

test.skipIf(!process.env.RIFT_BENCH)(
	"a monthly copy of a 64 MB career holds no command back more than 100 ms",
	async () => {
		const folder = join(dir(), "careers");
		const fact = { type: "toy.x", text: "x".repeat(10_000) };
		const { session: first, career } = firstCareer((session) =>
			emit(
				session,
				Array.from({ length: Math.ceil(CAREER_BYTES / 10_000) }, () => fact),
			),
		);
		const store = careerLibrary(folder).create("c1", { ...career, label });
		expect(statSync(join(folder, "c1.sqlite")).size).toBeGreaterThanOrEqual(
			CAREER_BYTES,
		);

		// Commands with no copy, one per turn of the event loop, as the host
		// gets them.
		let session = first;
		const alone: number[] = [];
		for (let n = 0; n < 20; n++) {
			const { next, ms } = timed(store, session, "2026-01-20");
			session = next;
			alone.push(ms);
			await wait(5);
		}

		// The command that reaches February starts the copy; the next ones
		// come while it runs.
		const rss = process.memoryUsage().rss;
		const started = performance.now();
		session = timed(store, session, "2026-02-01").next;
		let copying = true;
		const copied = store.backedUp().then(() => {
			copying = false;
		});
		// Send the first save immediately to include any wait for the pin.
		let pinWait = 0;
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
		const during = [firstAfterCrossing.ms];
		let peak = rss;
		while (copying) {
			peak = Math.max(peak, process.memoryUsage().rss);
			await wait(5);
			if (!copying) break;
			const { next, ms } = timed(store, session, "2026-02-02");
			session = next;
			during.push(ms);
		}
		await copied;
		const copyMs = performance.now() - started;
		store.close();

		const base = median(alone);
		const worst = Math.max(...during);
		console.log(
			`copy: ${copyMs.toFixed(0)} ms; command alone ${base.toFixed(1)} ms, ` +
				`first save after crossing ${firstAfterCrossing.ms.toFixed(1)} ms ` +
				`(pin wait ${pinWait.toFixed(1)} ms), ` +
				`worst during the copy ${worst.toFixed(1)} ms over ${during.length}; ` +
				`memory +${((peak - rss) / 1024 / 1024).toFixed(0)} MB`,
		);
		expect(readdirSync(join(folder, "backups", "c1"))).toEqual([
			"month-2026-02.sqlite",
		]);
		expect(during.length).toBeGreaterThan(1);
		expect(worst - base).toBeLessThan(DELAY_BUDGET_MS);
	},
	120_000,
);
