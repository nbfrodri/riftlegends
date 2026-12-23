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
// checked once: opening again a career of ten seasons must fit its budget and
// not grow in proportion to them. The budgets were set before measuring the
// change; before it, a closed season added about 90 % of the one in play. Run
// it with
//   RIFT_BENCH=1 pnpm exec vitest run --project desktop long-career.bench --maxWorkers=1 --silent=false

const SEASONS = 10;
/** Opening again a career of ten real seasons, its file already in memory. */
const OPEN_BUDGET_MS = 5_000;
/** The most a closed season adds, over opening a career that has none. */
const CLOSED_SEASON_SHARE = 1 / 3;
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

/** The median of opening again the career at `file`, as `career.load` does. */
function measureOpen(file: string, dir: string) {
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
	});
	const open = () => {
		const started = performance.now();
		library.open("bench", (store) => readable("bench", store)).close();
		return performance.now() - started;
	};
	const first = open();
	return {
		first,
		again: percentile(Array.from({ length: ROUNDS }, open), 0.5),
	};
}

test.skipIf(!process.env.RIFT_BENCH)(
	"a career of ten seasons opens within its budget",
	() => {
		const dir = mkdtempSync(join(tmpdir(), "rift-long-"));
		dirs.push(dir);
		measureCareer("T1", 9, dir);
		const file = join(dir, "career.sqlite");
		const short = measureOpen(file, dir);
		addClosedSeasons(file, SEASONS - 1);
		const long = measureOpen(file, dir);
		const share = (long.again / short.again - 1) / (SEASONS - 1);
		console.log(
			`open: one season ${short.again.toFixed(0)} ms, ${SEASONS} seasons ${long.again.toFixed(0)} ms (the first time ${long.first.toFixed(0)} ms), budget ${OPEN_BUDGET_MS} ms; a closed season adds ${(100 * share).toFixed(0)} % of the one in play, budget ${(100 * CLOSED_SEASON_SHARE).toFixed(0)} %`,
		);
		expect(long.again).toBeLessThan(OPEN_BUDGET_MS);
		expect(share).toBeLessThan(CLOSED_SEASON_SHARE);
	},
	3_600_000,
);
