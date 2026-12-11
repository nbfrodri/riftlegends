import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { type CargoRow, Client } from "./client.ts";
import { normalizeGames } from "./games.ts";
import { acquireScoreboard } from "./queries.ts";

// D9 of plan 42: each side's dragons from ScoreboardGames, LPL included.

const scoreboard = (fields: Record<string, string> = {}): CargoRow => ({
	GameId: "G1",
	OverviewPage: "LPL/2026 Season/Split 1",
	DateTime_UTC: "2026-03-01 10:00:00",
	Team1: "Alpha",
	Team2: "Beta",
	WinTeam: "Alpha",
	Gamelength: "31:20",
	...fields,
});
const lines = ["1", "2"].map(
	(side): CargoRow => ({
		GameId: "G1",
		GameRoleId: `G1_${side}`,
		Link: side === "1" ? "Ale" : "Bea",
		Team: side === "1" ? "Alpha" : "Beta",
		Side: side,
		Role: "Mid",
	}),
);
const normalize = (row: CargoRow) =>
	normalizeGames(
		{ games: [row], lines, drafts: [] },
		(name) => name,
		() => undefined,
	).games[0];

test("each side keeps the dragons it took, by side", () => {
	const game = normalize(
		scoreboard({
			Team1: "Beta",
			Team2: "Alpha",
			Team1Dragons: "1",
			Team2Dragons: "4",
		}),
	);
	// Alpha plays blue (its line says side 1) although it is Team2.
	expect(
		game?.teams.map(({ id, side, dragons }) => [id, side, dragons]),
	).toEqual([
		["Alpha", "blue", 4],
		["Beta", "red", 1],
	]);
});

test("a scoreboard without dragons leaves them out", () => {
	const game = normalize(scoreboard());
	expect(game?.teams.every((team) => !("dragons" in team))).toBe(true);
});

test("an invalid dragon count is rejected", () => {
	expect(() => normalize(scoreboard({ Team1Dragons: "x" }))).toThrow(
		/Team1Dragons/,
	);
});

test.each([true, false])(
	"the scoreboard query asks for each side's dragons (draft data: %s)",
	async (draft) => {
		const dir = await mkdtemp(join(tmpdir(), "rift-games-"));
		const fields: string[] = [];
		const client = new Client({
			cacheDir: dir,
			sleep: async () => {},
			fetch: async (input) => {
				const url = new URL(String(input));
				if (url.searchParams.get("tables") === "ScoreboardGames")
					fields.push(url.searchParams.get("fields") ?? "");
				return Response.json({ cargoquery: [] });
			},
		});
		try {
			await acquireScoreboard(client, "1=1", draft);
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
		expect(fields[0]?.split(",")).toEqual(
			expect.arrayContaining(["Team1Dragons", "Team2Dragons"]),
		);
	},
);
