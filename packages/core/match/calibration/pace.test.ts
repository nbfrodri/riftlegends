import type { MatchEvent } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { matchSetup } from "../fixtures/setup";
import { createMatch } from "../state";
import { type PaceGame, paceAggregate, paceOf } from "./pace";
import { fightOutcomes } from "./takes";

// Diagnostics of the pace of structures and gold against the pro (plan 38,
// #1114): they only read the facts of a game, never change them.
const state = { ...createMatch(matchSetup()), winner: "blue" as const };

const event = (
	kind: MatchEvent["kind"],
	minute: number,
	second: number,
	side: "blue" | "red",
	tier?: number,
): MatchEvent => ({
	game: 1,
	minute,
	second,
	kind,
	side,
	...(tier === undefined ? {} : { tier }),
	zone: "base-red",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
});

const snapshot = (minute: number, blue: number, red: number) => ({
	minute,
	blue: { gold: blue },
	red: { gold: red },
});

describe("paceOf", () => {
	const events = [
		event("tower", 12, 30, "blue", 1),
		event("tower", 14, 5, "red", 1),
		event("inhibitor", 22, 0, "blue"),
		event("tower", 23, 10, "blue", 4),
		event("nexus", 24, 0, "blue"),
	];
	const game = paceOf(state, events, [
		snapshot(0, 2500, 2500),
		snapshot(5, 8500, 8400),
		snapshot(7, 11000, 10800),
		snapshot(10, 17000, 16500),
	]);

	it("the winner and the second the nexus falls", () => {
		expect(game.winner).toBe("blue");
		expect(game.end).toBe(23 * 60);
	});

	it("keeps the second, taker and tier of every tower, and the inhibitors", () => {
		expect(game.towers).toEqual([
			{ second: 11 * 60 + 30, side: "blue", nexus: false },
			{ second: 13 * 60 + 5, side: "red", nexus: false },
			{ second: 22 * 60 + 10, side: "blue", nexus: true },
		]);
		expect(game.inhibitors).toEqual([{ second: 21 * 60, side: "blue" }]);
	});

	it("takes the team gold only at the 5-minute marks", () => {
		expect(game.gold).toEqual([
			{ minute: 5, blue: 8500, red: 8400 },
			{ minute: 10, blue: 17000, red: 16500 },
		]);
	});
});

describe("paceAggregate", () => {
	const game = (over: Partial<PaceGame>): PaceGame => ({
		winner: "blue",
		end: 1800,
		towers: [],
		inhibitors: [],
		gold: [],
		...over,
	});
	const games: PaceGame[] = [
		game({
			end: 1500,
			towers: [
				{ second: 12 * 60, side: "blue", nexus: false },
				{ second: 16 * 60, side: "red", nexus: false },
				{ second: 24 * 60, side: "blue", nexus: true },
			],
			inhibitors: [{ second: 1400, side: "blue" }],
			gold: [{ minute: 5, blue: 9000, red: 8000 }],
		}),
		game({
			winner: "red",
			end: 2400,
			towers: [{ second: 36 * 60, side: "red", nexus: false }],
			inhibitors: [
				{ second: 2000, side: "red" },
				{ second: 2100, side: "blue" },
			],
			gold: [{ minute: 5, blue: 8200, red: 9100 }],
		}),
	];
	const pace = paceAggregate(games);

	it("counts towers and inhibitors per 100 games in 5-minute spans, the last one open", () => {
		expect(
			pace.spans.map((s) => [s.from, s.towers100, s.inhibitors100]),
		).toEqual([
			[0, 0, 0],
			[5, 0, 0],
			[10, 50, 0],
			[15, 50, 0],
			[20, 50, 50],
			[25, 0, 0],
			[30, 0, 50],
			[35, 50, 50],
		]);
	});

	it("splits towers by winner and loser, and reports nexus towers per game", () => {
		expect(pace.towers).toMatchObject({
			games: 2,
			winner100: 150,
			loser100: 50,
			nexusPer100: 50,
		});
	});

	it("reads the first tower, the first inhibitor and the winner's close from the facts", () => {
		expect(pace.firstTower).toMatchObject({ games: 2, p50: 720 });
		expect(pace.firstInhibitor).toMatchObject({ games: 2, p50: 1400 });
		// Winner's first inhibitor to the end: 100 s and 400 s.
		expect(pace.winnerInhibitorToEnd).toMatchObject({ games: 2, p50: 100 });
	});

	it("gold per team at each mark that has games", () => {
		expect(pace.gold).toEqual([
			{ minute: 5, games: 2, p10: 8000, p50: 8200, p90: 9100 },
		]);
	});

	it("is empty-safe", () => {
		expect(paceAggregate([]).towers.games).toBe(0);
	});
});

it("K20 · every fight keeps the second its window opens, to read the margin by span", () => {
	const s = createMatch(matchSetup());
	const kill = (victim: string) => ({ killer: "x", victim, assists: [] });
	const fight: MatchEvent = {
		...event("fight", 13, 0, "blue"),
		kills: [kill(s.context.red.players.top), kill(s.context.red.players.mid)],
	};
	const { fights } = fightOutcomes({ ...s, winner: "blue" }, [fight]);
	expect(fights).toEqual([expect.objectContaining({ margin: 2, at: 12 * 60 })]);
});
