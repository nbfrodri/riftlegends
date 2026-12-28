import {
	CONTRACT_VERSION,
	type MatchView,
	matchView,
	ROLES,
} from "@rift-legends/contracts";
import { draftDispatcher } from "@rift-legends/core";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { playSeriesSession } from "../../../packages/core/test/play-series";
import { readGame } from "../src/renderer/draft/result-data";
import { winsOf } from "../src/renderer/draft/session-facts";

// Plan 44: what the series header and the result screen read from the core
// is what the core's facts say, whatever the format, the sides and the order
// in which the series lists the teams.

const POOL = Array.from({ length: 64 }, (_, i) => `c${i}`);
const TEAMS = ["blue-team", "red-team"] as const;
const options = fc.record({
	seed: fc.integer({ min: 0, max: 2 ** 32 - 1 }),
	format: fc.constantFrom("bo1" as const, "bo3" as const, "bo5" as const),
	fearless: fc.constantFrom("hard" as const, "soft" as const, "off" as const),
	reversed: fc.boolean(),
});

type Fact = { type: string; [key: string]: unknown };
type Ended = Extract<MatchView["facts"][number], { type: "match.ended" }>;
type Event = Extract<MatchView["facts"][number], { type: "match.event" }>;

const won = (facts: readonly Fact[], team: string) =>
	facts.filter((f) => f.type === "game.finished" && f.winner === team).length;

/** R2: the result of a game is its `match.ended`, its events and its last map. */
function checkGame(view: MatchView, winner: unknown) {
	const game = readGame(view);
	if (!game) throw new Error(`game ${view.game} unreadable`);
	const started = view.facts.find((f) => f.type === "match.started");
	const ended = view.facts.find((f) => f.type === "match.ended") as Ended;
	expect(game).toMatchObject({
		winner,
		blue: started?.type === "match.started" && started.blue,
		red: started?.type === "match.started" && started.red,
		duration: ended.duration,
	});
	const last = view.snapshots.at(-1);
	game.lines.forEach((line, i) => {
		const side = i < ROLES.length ? "blue" : "red";
		expect(line).toMatchObject({
			...ended.players[i],
			side,
			team: game[side],
			role: ROLES[i % ROLES.length],
			cs: last?.players.find((p) => p.player === line.player)?.cs,
		});
		// The columns of the map are what the season adds up (plan 42, S2, G2).
		const own = ended.players[i];
		const rival = ended.players[(i + ROLES.length) % (2 * ROLES.length)];
		expect(line.soloKills).toBe(own?.soloKills ?? 0);
		expect(line.gd15).toBe(
			own?.gold15 === undefined || rival?.gold15 === undefined
				? undefined
				: own.gold15 - rival.gold15,
		);
	});
	const sum = (side: "blue" | "red", key: "kills" | "deaths") =>
		game.lines.filter((l) => l.side === side).reduce((n, l) => n + l[key], 0);
	if (ended.duration >= 15 * 60)
		expect(ended.players.every((line) => line.gold15 !== undefined)).toBe(true);
	expect(game.kills).toEqual({
		blue: sum("blue", "kills"),
		red: sum("red", "kills"),
	});
	expect(game.kills).toEqual({
		blue: sum("red", "deaths"),
		red: sum("blue", "deaths"),
	});
	// The objectives each side took are the events it won.
	const events = view.facts.filter((f): f is Event => f.type === "match.event");
	const taken = (side: "blue" | "red", kind: Event["kind"]) =>
		events.filter((e) => e.kind === kind && e.side === side).length;
	for (const side of ["blue", "red"] as const) {
		expect(
			{
				dragons: game.objectives?.[side].dragons,
				barons: game.objectives?.[side].barons,
			},
			`game ${view.game} ${side}`,
		).toEqual({ dragons: taken(side, "dragon"), barons: taken(side, "baron") });
	}
}

describe("the series header and the result screen read the core's facts (plan 44)", () => {
	it("S3, R1, R2 for any format, sides and team order", async () => {
		await fc.assert(
			fc.property(options, ({ reversed, ...o }) => {
				const teams = reversed ? ([TEAMS[1], TEAMS[0]] as const) : TEAMS;
				const { facts, session } = playSeriesSession({
					...o,
					teams,
					pool: POOL,
					// S3: each lane of the header fills the wins of its own team.
					probe: (_session, view, so) => {
						for (const team of TEAMS)
							expect(winsOf(view.wins, { teams }, team), team).toBe(
								won(so, team),
							);
					},
				});
				const finished = facts.filter((f) => f.type === "game.finished");
				for (const done of finished) {
					const answer = draftDispatcher.query(session, {
						v: CONTRACT_VERSION,
						sessionId: 1,
						kind: "match.view",
						params: { game: done.game },
					} as never);
					if (!answer.ok) throw new Error("match.view failed");
					checkGame(matchView.parse(answer.view), done.winner);
				}
			}),
			{ numRuns: 20 },
		);
		// Twenty whole series, each game simulated (plan 08).
	}, 60_000);
});
