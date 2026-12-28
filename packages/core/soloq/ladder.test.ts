import {
	careerQueries,
	careerSoloq,
	parseQuery,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { careerCore } from "../career/career.fixtures";
import { soloqRegion } from "../career/soloq";
import { abs } from "../math/int";
import { SCOPES } from "../rng/scopes";
import { ladder } from "./ladder";

const pro = { id: "p", handle: "P", kind: "pro" as const, level: 80 };
const people = Array.from({ length: 300 }, (_, i) => ({
	...pro,
	id: String(i),
	level: 50 + (i % 50),
}));
const params = { region: "KR" as const, week: 0 };
const at = (seed: number, week: number) => ({ ...params, seed, week });

test("Q1: the draw follows each id, independent of input order and previous calls", async () => {
	await fc.assert(
		fc.property(fc.nat(), fc.integer({ min: 0, max: 52 }), (seed, week) => {
			const rows = ladder(at(seed, week), people);
			expect(rows).toHaveLength(300);
			expect(ladder(at(seed + 1, week), people)).not.toEqual(rows);
			expect(ladder(at(seed, week), [...people].reverse())).toEqual(rows);
		}),
		{ numRuns: 10 },
	);
});

function scores(seed: number, week: number) {
	const points = new Map<string, number>();
	for (const row of ladder(at(seed, week), people)) {
		if (row.kind === "pro") points.set(row.player, row.lp);
	}
	return points;
}

test("Q2: many accounts climb or fall by over 60 LP in eight weeks", () => {
	const climbs = new Set<string>();
	const falls = new Set<string>();
	let previous = scores(9, 0);
	for (let week = 8; week <= 52; week += 8) {
		const current = scores(9, week);
		for (const [id, lp] of current) {
			const change = lp - Number(previous.get(id));
			if (change > 60) climbs.add(id);
			if (change < -60) falls.add(id);
		}
		previous = current;
	}
	expect(climbs.size).toBeGreaterThan(100);
	expect(falls.size).toBeGreaterThan(100);
});

test("Q2: unchanged players move at most 50 LP per week, even across anchors", async () => {
	await fc.assert(
		fc.property(
			fc.integer({ min: 0, max: 0xffffffff }),
			fc.integer({ min: 0, max: 52 }),
			(seed, week) => {
				const previous = scores(seed, week);
				for (const [id, lp] of scores(seed, week + 1)) {
					// At most 120 / 4 from the streak and 20 from weekly noise.
					if (abs(lp - Number(previous.get(id))) > 50) return false;
				}
				return previous.size === people.length;
			},
		),
	);
});

test("Q2: weekly movement stays close, and level and form add to the same draw", () => {
	expect(SCOPES.soloq).toBe(22);
	const ids = (week: number) =>
		ladder(at(9, week), people).map((row) =>
			row.kind === "pro" ? row.player : null,
		);
	const rows = ids(20);
	const next = ids(21);
	expect(next).not.toEqual(rows);
	for (const [i, id] of next.entries()) {
		expect(abs(i - rows.indexOf(id))).toBeLessThan(30);
	}
	const score = (level: number, form = 0) =>
		ladder(at(9, 20), [{ ...pro, level, form }]).find(
			(row) => row.kind === "pro",
		)?.lp ?? -1;
	expect(score(80)).toBeGreaterThan(score(70));
	expect(score(80, 1)).toBeGreaterThan(score(80));
});

test("Q3: fixed quotas from the top, even in an empty or crowded region", () => {
	const crowded = [...people, { ...pro, level: 0 }];
	for (const pool of [[], people, crowded]) {
		const rows = ladder(at(4, 0), pool);
		expect(rows).toHaveLength(300);
		for (const [i, row] of rows.entries()) {
			expect(row.rank).toBe(
				i < 30 ? "challenger" : i < 100 ? "grandmaster" : "master",
			);
			expect(row.lp).toBeLessThanOrEqual(rows[i - 1]?.lp ?? Infinity);
		}
		expect(rows.filter((row) => row.kind === "unknown")).toHaveLength(
			pool.length ? 0 : 300,
		);
	}
});

test("Q4: asking for a ladder leaves the next day's facts unchanged", () => {
	function play(read: boolean) {
		const game = careerCore();
		game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 9,
		});
		if (read) game.query("career.soloq", params);
		return game.send("season.playDay", {
			day: game.query("season.overview", {}).day,
		});
	}
	expect(play(true)).toEqual(play(false));
});

test("Q5: discovery reveals the player without changing the standing", () => {
	const hidden = ladder(at(4, 0), [{ ...pro, kind: "unknown", level: 100 }]);
	const seen = ladder(at(4, 0), [{ ...pro, kind: "discovered", level: 100 }]);
	expect(seen[0]).toMatchObject({ player: pro.id, handle: pro.handle });
	expect(hidden[0]).toEqual({
		kind: "unknown",
		rank: seen[0]?.rank,
		lp: seen[0]?.lp,
	});
	expect(hidden.slice(1)).toEqual(seen.slice(1));
});

test("Q5: domestic divisions and free agents use a single region", () => {
	expect(soloqRegion("LCK CL", "US")).toBe("KR");
	expect(soloqRegion("TCL", "KR")).toBe("EUW");
	expect(soloqRegion("LRN")).toBe("NA");
	expect(soloqRegion("LRS")).toBe("BR");
	expect(soloqRegion(undefined, "VN")).toBe("LCP");
	expect(soloqRegion(undefined, "CN")).toBe("CN");
});

test("career.soloq validates the query and keeps a released pro in his region", () => {
	const valid = (params: object) =>
		parseQuery(careerQueries, {
			v: 1,
			sessionId: 1,
			kind: "career.soloq",
			params,
		}).ok;
	expect(valid(params)).toBe(true);
	expect(valid({ ...params, region: "LCK" })).toBe(false);
	expect(valid({ ...params, week: -1 })).toBe(false);
	const game = careerCore();
	expect(game.query("career.soloq", params)).toBeNull();
	game.send("career.create", { team: "T1", seed: 9 });
	const read = () => careerSoloq.parse(game.query("career.soloq", params));
	const view = read();
	expect(view).toMatchObject(params);
	expect(view.entries).toContainEqual(
		expect.objectContaining({ kind: "pro", player: "Kiin" }),
	);
	game.move({ type: "contract.expired", player: "Kiin", team: "Gen.G" });
	expect(read()).toEqual(view);
});
