import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { careerLibrary } from "@rift-legends/persistence";
import { afterEach, expect, test } from "vitest";
import { careerModule } from "./career";
import {
	careerFolder,
	careerId,
	client,
	forge,
	playFirstDay,
} from "./career.fixtures";
import { addClosedSeasons } from "./closed-seasons.fixtures";
import { percentile } from "./save-p95.fixtures";
import { measureCareer } from "./season-size.fixtures";

// #1966: what opening a career costs as its closed seasons add up. The file
// is still read whole (`quick_check`, plan 28 L6), but a closed season is
// checked once, which careers.test counts: here, opening again a career of ten
// seasons must fit its budget, set before measuring the change. What a closed
// season adds is only logged: it is a ratio of two short times, and before the
// change it was about 90 %. Run it with
//   RIFT_BENCH=1 pnpm exec vitest run --project desktop long-career.bench --maxWorkers=1 --silent=false

const SEASONS = 10;
/** Opening again a career of ten real seasons, its file already in memory. */
const OPEN_BUDGET_MS = 5_000;
const ROUNDS = 5;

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

/** Opens the career at `file`, as `career.load` does, and tells how long it took. */
function opener(file: string, dir: string) {
	const folder = mkdtempSync(join(dir, "careers-"));
	copyFileSync(file, join(folder, "bench.sqlite"));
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
	return () => {
		const started = performance.now();
		library.open("bench", (store) => readable("bench", store)).close();
		return performance.now() - started;
	};
}

test.skipIf(!process.env.RIFT_BENCH)(
	"a career of ten seasons opens within its budget",
	() => {
		const dir = mkdtempSync(join(tmpdir(), "rift-long-"));
		dirs.push(dir);
		measureCareer("T1", 9, dir);
		const file = join(dir, "career.sqlite");
		const openShort = opener(file, dir);
		addClosedSeasons(file, SEASONS - 1);
		const openLong = opener(file, dir);
		openShort();
		const first = openLong();
		// In turns, so what else the machine does weighs on both.
		const rounds = Array.from({ length: ROUNDS }, () => ({
			short: openShort(),
			long: openLong(),
		}));
		const short = percentile(
			rounds.map((round) => round.short),
			0.5,
		);
		const long = percentile(
			rounds.map((round) => round.long),
			0.5,
		);
		const share = (long / short - 1) / (SEASONS - 1);
		console.log(
			`open: one season ${short.toFixed(0)} ms, ${SEASONS} seasons ${long.toFixed(0)} ms (the first time ${first.toFixed(0)} ms), budget ${OPEN_BUDGET_MS} ms; a closed season adds ${(100 * share).toFixed(0)} % of the one in play`,
		);
		expect(long).toBeLessThan(OPEN_BUDGET_MS);
	},
	3_600_000,
);
