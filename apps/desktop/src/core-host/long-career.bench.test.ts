import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type CareerStore, careerLibrary } from "@rift-legends/persistence";
import { afterEach, expect, test } from "vitest";
import { percentile } from "../../../../packages/persistence/test/disk-probe";
import { careerModule } from "./career";
import {
	careerFolder,
	careerId,
	client,
	forge,
	playFirstDay,
} from "./career.fixtures";
import { addClosedSeasons } from "./closed-seasons.fixtures";
import { measureCareer } from "./season-size.fixtures";

// #1966: what opening a career costs as its closed seasons add up. The file
// is still read whole (`quick_check`, plan 28 L6), but a closed season is
// checked once, which careers.test counts: here, opening again a career of ten
// seasons must fit its budget, set before measuring the change. What a closed
// season adds is only logged: it is a ratio of two short times, and before the
// change it was about 90 %. #1978: restoring a copy of it, which does read
// both files whole, must fit its own budget. Run it with
//   RIFT_BENCH=1 pnpm exec vitest run --project desktop long-career.bench --maxWorkers=1 --silent=false

const SEASONS = 10;
/** Opening again a career of ten real seasons, its file already in memory. */
const OPEN_BUDGET_MS = 5_000;
const ROUNDS = 5;
/**
 * Restoring a copy of it. A third of the 60 s main gives the core for a
 * restore (`fileTimeoutMs`) before it takes it for hung and replaces it, so a
 * machine three times slower than the bench's still restores.
 */
const RESTORE_BUDGET_MS = 20_000;
const RESTORE_ROUNDS = 3;

const { folder, host } = careerFolder();
const dirs: string[] = [];
afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
});

test("a career given closed seasons opens and goes on with its own", () => {
	const core = host();
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	playFirstDay(game);
	const before = game.query("season.overview", {});
	const position = game.position();
	core.close();
	addClosedSeasons(join(folder(), `${id}.sqlite`), 2);

	const reopened = client(host({ packaged: false }));
	reopened.send("career.load", { id });
	expect(reopened.position()).toBe(3 * position);
	expect(reopened.query("season.overview", {})).toEqual(before);
});

const median = (times: readonly number[]) => percentile(times, 0.5);

/**
 * The career at `file`: opens it as `career.load` does, or restores a
 * compressed copy of it, as those of each month are, and tells how long it
 * took.
 */
function timed(file: string, dir: string) {
	const folder = mkdtempSync(join(dir, "careers-"));
	const career = join(folder, "bench.sqlite");
	copyFileSync(file, career);
	const copies = join(folder, "backups", "bench");
	mkdirSync(copies, { recursive: true });
	const library = careerLibrary(folder);
	const packaged = () => {
		throw new Error("A saved career reads its own content");
	};
	const { readable } = careerModule({
		library,
		gameVersion: "bench",
		content: { fictional: packaged, real: packaged },
		report: (_, error) => {
			throw error;
		},
	});
	const accept = (store: CareerStore) => readable("bench", store);
	return {
		open: () => {
			const started = performance.now();
			library.open("bench", accept).close();
			return performance.now() - started;
		},
		restore: async () => {
			copyFileSync(career, join(copies, "month-2026-01.sqlite"));
			// The safety copy of a restore is compressed once it settles (#1452).
			await library.restore("bench", "month-2026-01", accept);
			await library.settled();
			const started = performance.now();
			await library.restore("bench", "safety", accept);
			const elapsed = performance.now() - started;
			await library.settled();
			return elapsed;
		},
	};
}

test.skipIf(!process.env.RIFT_BENCH)(
	"a career of ten seasons opens and restores a copy within its budgets",
	async () => {
		const dir = mkdtempSync(join(tmpdir(), "rift-long-"));
		dirs.push(dir);
		measureCareer("T1", 9, dir);
		const file = join(dir, "career.sqlite");
		const { open: openShort } = timed(file, dir);
		addClosedSeasons(file, SEASONS - 1);
		const { open: openLong, restore } = timed(file, dir);
		openShort();
		const first = openLong();
		// In turns, so what else the machine does weighs on both.
		const rounds = Array.from({ length: ROUNDS }, () => ({
			short: openShort(),
			long: openLong(),
		}));
		const short = median(rounds.map((round) => round.short));
		const long = median(rounds.map((round) => round.long));
		const share = (long / short - 1) / (SEASONS - 1);
		console.log(
			`open: one season ${short.toFixed(0)} ms, ${SEASONS} seasons ${long.toFixed(0)} ms (the first time ${first.toFixed(0)} ms), budget ${OPEN_BUDGET_MS} ms; a closed season adds ${(100 * share).toFixed(0)} % of the one in play`,
		);
		const restores: number[] = [];
		for (let round = 0; round < RESTORE_ROUNDS; round++)
			restores.push(await restore());
		const restored = median(restores);
		console.log(
			`restore: ${SEASONS} seasons ${restored.toFixed(0)} ms (${restores.map((ms) => ms.toFixed(0)).join(", ")}), budget ${RESTORE_BUDGET_MS} ms`,
		);
		expect(long).toBeLessThan(OPEN_BUDGET_MS);
		expect(restored).toBeLessThan(RESTORE_BUDGET_MS);
	},
	3_600_000,
);
