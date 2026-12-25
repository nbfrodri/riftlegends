import {
	CONTRACT_VERSION,
	type DraftView,
	type MatchView,
	matchView,
	ROLES,
	seriesSummary,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Fact } from "../server/dispatcher";
import { playSeriesSession } from "../test/play-series";
import { draftDispatcher } from "./index";

// Plan 44: the series' facts, its board (`draft.view`) and its results
// (`match.view`, `series.summary`) tell the same story, whatever the format,
// the fearless mode, the sides taken and the order of the teams.

const POOL = Array.from({ length: 64 }, (_, i) => `c${i}`);
const TEAMS = ["blue-team", "red-team"] as const;
const options = fc.record({
	seed: fc.integer({ min: 0, max: 2 ** 32 - 1 }),
	format: fc.constantFrom("bo1" as const, "bo3" as const, "bo5" as const),
	fearless: fc.constantFrom("hard" as const, "soft" as const, "off" as const),
	reversed: fc.boolean(),
});

type Side = DraftView["blue"];
type Ended = Extract<MatchView["facts"][number], { type: "match.ended" }>;
type Event = Extract<MatchView["facts"][number], { type: "match.event" }>;

const ofType = (facts: readonly Fact[], type: string, game?: number) =>
	facts.filter(
		(f) => f.type === type && (game === undefined || f.game === game),
	);

/** S1: the wins of a view are the games each team of the series has won. */
const winsSoFar = (facts: readonly Fact[], teams: readonly string[]) =>
	teams.map(
		(team) =>
			ofType(facts, "game.finished").filter((f) => f.winner === team).length,
	);

/** D1: the board of a game holds the bans, picks and roles its facts logged. */
function checkBoard(facts: readonly Fact[], game: number, side: Side) {
	const own = (type: string) =>
		ofType(facts, type, game).filter((f) => f.team === side.team);
	expect(side.bans, `game ${game} ${side.team} bans`).toEqual(
		own("draft.banned").map((f) => f.champion),
	);
	expect(side.picks, `game ${game} ${side.team} picks`).toEqual(
		own("draft.picked").map((f) => f.champion),
	);
	expect(side.roles, `game ${game} ${side.team} roles`).toEqual(
		own("draft.rolesAssigned")[0]?.roles,
	);
}

/** D2 and T1: the game's result names the board's teams, champions and roles. */
function checkResult(
	view: MatchView,
	board: { blue: Side; red: Side },
	winner: unknown,
) {
	const started = view.facts.find((f) => f.type === "match.started");
	const ended = view.facts.find((f) => f.type === "match.ended") as Ended;
	expect(started).toMatchObject({ blue: board.blue.team, red: board.red.team });
	expect(ended.winner).toBe(winner);
	const lines = ended.players;
	expect(lines).toHaveLength(2 * ROLES.length);
	(["blue", "red"] as const).forEach((key, s) => {
		const side = board[key];
		ROLES.forEach((role, r) => {
			const line = lines[s * ROLES.length + r];
			expect(line?.team, `${key} ${role}`).toBe(side.team);
			expect(line?.champion, `${key} ${role}`).toBe(side.roles?.[role]);
		});
	});
	// T1: K/D/A of each line are the kills the events credit.
	const kills = view.facts
		.filter((f): f is Event => f.type === "match.event")
		.flatMap((event) => event.kills);
	for (const line of lines) {
		expect(
			{ kills: line.kills, deaths: line.deaths, assists: line.assists },
			line.player,
		).toEqual({
			kills: kills.filter((k) => k.killer === line.player).length,
			deaths: kills.filter((k) => k.victim === line.player).length,
			assists: kills.filter((k) => k.assists.includes(line.player)).length,
		});
	}
}

/** T2: each lane of the summary is blue's line minus red's, from `match.ended`. */
function checkLanes(
	lanes: { role: string; rating: number; gold: number }[],
	ended: Ended,
) {
	expect(lanes.map((l) => l.role)).toEqual([...ROLES]);
	lanes.forEach((lane, r) => {
		const blue = ended.players[r];
		const red = ended.players[r + ROLES.length];
		expect(lane.rating, lane.role).toBe(
			(blue?.rating ?? 0) - (red?.rating ?? 0),
		);
		expect(lane.gold, lane.role).toBe((blue?.gold ?? 0) - (red?.gold ?? 0));
	});
}

describe("a series' facts, board and results agree (plan 44)", () => {
	it("S1, S2, D1, D2, T1, T2 for any format, fearless mode, sides and team order", async () => {
		await fc.assert(
			fc.property(options, ({ reversed, ...o }) => {
				const teams = reversed ? ([TEAMS[1], TEAMS[0]] as const) : TEAMS;
				const boards = new Map<number, { blue: Side; red: Side }>();
				const { facts, session } = playSeriesSession({
					...o,
					teams,
					pool: POOL,
					probe: (_session, view, so) => {
						expect(view.wins, `game ${view.game}`).toEqual(
							winsSoFar(so, teams),
						);
						if (view.phase === "result")
							boards.set(view.game, { blue: view.blue, red: view.red });
					},
				});
				const query = (kind: string, params: object) => {
					const answer = draftDispatcher.query(session, {
						v: CONTRACT_VERSION,
						sessionId: 1,
						kind,
						params,
					} as never);
					if (!answer.ok) throw new Error(`${kind} failed`);
					return answer.view;
				};

				// S2: the series ends with the wins of its games, in the series' order.
				const finished = ofType(facts, "game.finished");
				const end = facts.at(-1);
				const [first = 0, second = 0] = winsSoFar(facts, teams);
				expect(end).toMatchObject({
					type: "series.finished",
					wins: [first, second],
				});
				expect(end?.winner).toBe(teams[first > second ? 0 : 1]);
				expect(boards.size).toBe(finished.length);

				const summary = seriesSummary.parse(query("series.summary", {}));
				expect(summary.lanes.map((l) => l.game)).toEqual(
					finished.map((f) => f.game),
				);
				for (const done of finished) {
					const game = done.game as number;
					const board = boards.get(game);
					if (!board) throw new Error(`no board for game ${game}`);
					checkBoard(facts, game, board.blue);
					checkBoard(facts, game, board.red);
					const view = matchView.parse(query("match.view", { game }));
					checkResult(view, board, done.winner);
					const ended = view.facts.find((f) => f.type === "match.ended");
					const lanes = summary.lanes.find((l) => l.game === game);
					checkLanes(lanes?.lines ?? [], ended as Ended);
				}
			}),
			{ numRuns: 30 },
		);
		// Thirty whole series, each game simulated (plan 08).
	}, 60_000);
});
