import { copyFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { careerLibrary } from "../index";
import { emit, firstCareer, label, tempDir } from "./toy";

// Plan 28, V1 (#804): listing 20 careers of a real year takes under 500 ms,
// because the list reads only their meta. It writes 20 files of 58 MB (a
// real year with compact facts, plan 13), so it is skipped by default:
//   RIFT_BENCH=1 pnpm exec vitest run --project persistence library.bench --silent=false

const CAREERS = 20;
/** A real year with compact facts (plan 13, #720). */
const YEAR_BYTES = 58 * 1024 * 1024;
const LIST_BUDGET_MS = 500;

const dir = tempDir({ disk: true });

test.skipIf(!process.env.RIFT_BENCH)(
	"lists 20 careers of a year in under 500 ms",
	() => {
		const folder = join(dir(), "careers");
		const fact = { type: "toy.x", text: "x".repeat(10_000) };
		const { career } = firstCareer((session) =>
			emit(
				session,
				Array.from({ length: Math.ceil(YEAR_BYTES / 10_000) }, () => fact),
			),
		);
		const careers = careerLibrary(folder);
		careers.create("c0", { ...career, label }).close();
		const first = join(folder, "c0.sqlite");
		expect(statSync(first).size).toBeGreaterThanOrEqual(YEAR_BYTES);
		for (let n = 1; n < CAREERS; n++)
			copyFileSync(first, join(folder, `c${n}.sqlite`));

		const started = performance.now();
		const listed = careers.list();
		const elapsed = performance.now() - started;

		console.log(`careers.list: ${CAREERS} careers in ${elapsed.toFixed(1)} ms`);
		expect(listed.filter(({ status }) => status === "ok")).toHaveLength(
			CAREERS,
		);
		expect(elapsed).toBeLessThan(LIST_BUDGET_MS);
	},
	120_000,
);
