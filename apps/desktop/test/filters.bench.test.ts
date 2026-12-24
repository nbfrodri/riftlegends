import { threadCpuUsage } from "node:process";
import { expect, test } from "vitest";
import {
	type DatabasePlayer,
	databasePlayers,
	EMPTY_DATABASE_FILTERS,
	filterDatabasePlayers,
} from "../src/renderer/database/database-filters";
import { EMPTY_FILTERS, filterPlayers } from "../src/renderer/market-filters";
import { realDatabase } from "./real-database";

// Filtering and sorting the players fits in a frame (spike S2). A time budget
// fails on a busy machine, so the PR tests count the work (#1206) and these
// time it, in the weekly bench (bench.yml):
//   RIFT_BENCH=1 pnpm exec vitest run --project desktop filters.bench --silent=false

/**
 * Mean CPU time of `run` in ms. The CPU time of this thread, not the wall
 * clock (#852); its clock counts in ticks of 1 to 16 ms, so it times a batch.
 */
function cpuMs(run: () => unknown) {
	run();
	const runs = 21;
	const before = threadCpuUsage();
	for (let index = 0; index < runs; index++) run();
	const { user, system } = threadCpuUsage(before);
	return (user + system) / 1000 / runs;
}

test.skipIf(!process.env.RIFT_BENCH)(
	"the database filters and sorts every real player within a frame",
	() => {
		const all = databasePlayers(realDatabase());
		const ms = cpuMs(() =>
			[
				...filterDatabasePlayers(all, {
					...EMPTY_DATABASE_FILTERS,
					roles: ["mid", "top"],
					rating: { min: 60 },
				}),
			].sort((a, b) => b.level - a.level),
		);
		console.log(`database filters: ${ms.toFixed(2)} ms`);
		expect(ms).toBeLessThan(16.7);
	},
);

test.skipIf(!process.env.RIFT_BENCH)(
	"the market filters and sorts 5,000 players well inside a frame",
	() => {
		const all = databasePlayers(realDatabase());
		const many: DatabasePlayer[] = Array.from({ length: 5000 }, (_, index) => ({
			...(all[index % all.length] as DatabasePlayer),
			id: `p${index}`,
		}));
		const ms = cpuMs(() =>
			[
				...filterPlayers(many, {
					...EMPTY_FILTERS,
					roles: ["mid", "jungle"],
					secondaryRoles: true,
					age: { min: 18, max: 30 },
					league: "LCK",
					rating: { min: 60 },
					team: "T1",
				}),
			].sort((a, b) => a.level - b.level),
		);
		console.log(`market filters: ${ms.toFixed(2)} ms`);
		expect(ms).toBeLessThan(16);
	},
);
