import { ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import timelines from "../../content/real/timelines.json";
import { lazy } from "../../test/lazy";
import { earlyMarks } from "../ended-marks";
import { MATCH_CONTESTS, playEvents } from "../loop";
import { goldAhead, goldAt15Rows } from "./gold-at-15";
import { scenario } from "./scenarios";

// K61 and G1 of plan 42 §10 (#1301): how far ahead of its rival at 15:00 each
// role is, against the pros of 2026 (`timelines.json`, `roles`). With 4,000
// games a P90 moves about 1.5 %.

const GAMES = 4_000;

const lines = (gold: readonly number[]) => gold.map((gold15) => ({ gold15 }));

describe("the gold ahead at 15:00 of each role (#1301)", () => {
	it("is each player's gold less his rival's, blue's in role order and then red's", () => {
		const game = lines([
			5100, 5200, 5300, 5400, 3500, 5000, 5250, 5000, 6000, 3500,
		]);
		expect(goldAhead(game)).toEqual({
			top: 100,
			jungle: -50,
			mid: 300,
			bot: -600,
			support: 0,
		});
	});

	it("a game that ends before 15:00 has none and does not count (G1)", () => {
		expect(goldAhead([])).toBeNull();
		expect(
			goldAhead(Array.from({ length: 10 }, () => ({ gold10: 3000 }))),
		).toBeNull();
		const ahead = {
			top: 1133,
			jungle: 964,
			mid: 1024,
			bot: 1309,
			support: 552,
		};
		const reached = Array.from({ length: 10 }, () => ({ goldAhead: ahead }));
		const early = Array.from({ length: 90 }, () => ({ goldAhead: null }));
		expect(goldAt15Rows("real", [...reached, ...early])).toEqual(
			goldAt15Rows("real", reached),
		);
	});

	it("only the real pool has the band: the others do not play with pros", () => {
		expect(goldAt15Rows("control", [])).toEqual([]);
	});

	it.each([
		["19 % over", 1.19, true],
		["19 % under", 0.81, true],
		["21 % over", 1.21, false],
		["21 % under", 0.79, false],
	])("a P90 %s the pros' holds: %s", (_, times, holds) => {
		const ahead = Object.fromEntries(
			ROLES.map((role) => [role, timelines.roles[role].gd15.p90 * times]),
		) as Record<(typeof ROLES)[number], number>;
		const rows = goldAt15Rows("real", [{ goldAhead: ahead }]);
		expect(rows).toHaveLength(ROLES.length);
		expect(rows.every((row) => row.holds === holds)).toBe(true);
	});
});

const rows = lazy(() =>
	goldAt15Rows(
		"real",
		Array.from({ length: GAMES }, (_, seed) => {
			const { state, events, marked } = playEvents(
				scenario(0, seed, "real"),
				MATCH_CONTESTS,
			);
			return {
				goldAhead: goldAhead(earlyMarks(events, marked, state.context.rules)),
			};
		}),
	),
);

describe("K61 · the lanes at 15:00 are as far apart as the pros' (#1301)", () => {
	it.each(ROLES.map((role, i) => ({ role, i })))(
		"the P90 of the $role is within a fifth of the pros'",
		({ i }) => {
			const row = rows()[i];
			expect(row?.holds, `${row?.measured}, ${row?.limit}`).toBe(true);
		},
		600_000,
	);
});
