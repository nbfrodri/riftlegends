import { join } from "node:path";
import { DatabaseSync, StatementSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	type Fact,
	forge,
	simulateFirstSeries,
} from "./career.fixtures";

// #764: the record of each player with each champion in the whole career,
// from the player projection of #731.

const { folder, host } = careerFolder();

function newCareer() {
	const game = client(host());
	const id = careerId(game.send("career.create", forge));
	return { game, id };
}

interface Line {
	team: string;
	player: string;
	champion: string;
}

/** What each player of the user's team played, by game, from `match.ended`. */
function gamesOf(facts: Fact[]) {
	return facts
		.filter(({ type }) => type === "match.ended")
		.map((fact) => {
			const players = fact.players as unknown as Line[];
			return {
				won: fact.winner === forge.team,
				lines: players.filter(({ team }) => team === forge.team),
			};
		});
}

const records = (game: Client, players: string[]) =>
	game.ask("career.playerRecords", { players });

describe("career.playerRecords (#764)", () => {
	it("adds up each player's wins and losses with each champion", () => {
		const { game } = newCareer();
		const facts = simulateFirstSeries(game);
		const games = gamesOf(facts);
		expect(games.length).toBeGreaterThan(0);
		const expected = new Map<string, { won: number; lost: number }>();
		for (const { won, lines } of games)
			for (const { player: id, champion } of lines) {
				const row = expected.get(`${id}|${champion}`) ?? { won: 0, lost: 0 };
				row[won ? "won" : "lost"] += 1;
				expected.set(`${id}|${champion}`, row);
			}
		const players = [
			...new Set(games.flatMap((g) => g.lines.map((l) => l.player))),
		];
		const answer = records(game, players);
		if (!answer.ok || !("view" in answer)) throw new Error("no view");
		const view = answer.view as {
			player: string;
			champion: string;
			won: number;
			lost: number;
		}[];
		expect(view).toHaveLength(expected.size);
		for (const { player, champion, won, lost } of view)
			expect({ won, lost }).toEqual(expected.get(`${player}|${champion}`));
	});

	it("reads one SQLite row per player and champion across ten seasons", () => {
		const { game, id } = newCareer();
		simulateFirstSeries(game);
		const players = ["forge-top", "forge-mid"];
		const db = new DatabaseSync(join(folder(), `${id}.sqlite`));
		const expected = [];
		try {
			// First appearances need not be in player order.
			db.exec(
				"UPDATE projections_players SET competition = '0' WHERE player = 'forge-top'",
			);
			const rows = db
				.prepare(`SELECT * FROM projections_players WHERE player IN (?, ?)
					ORDER BY year, competition, player, role, champion`)
				.all(...players);
			expect(rows.length).toBeGreaterThan(0);
			for (const row of rows) {
				const marks = Object.keys(row)
					.map(() => "?")
					.join(",");
				const insert = db.prepare(
					`INSERT INTO projections_players VALUES (${marks})`,
				);
				for (let offset = 1; offset < 10; offset++) {
					const copy = { ...row, year: Number(row.year) + offset };
					insert.run(...Object.values(copy));
				}
				expected.push({
					player: row.player,
					champion: row.champion,
					won: Number(row.wins) * 10,
					lost: (Number(row.games) - Number(row.wins)) * 10,
				});
			}
		} finally {
			db.close();
		}
		const all = vi.spyOn(StatementSync.prototype, "all");
		const view = game.query("career.playerRecords", { players });
		const counts = all.mock.results.map(({ value }) => value.length);
		all.mockRestore();
		expect(JSON.stringify(view)).toBe(JSON.stringify(expected));
		expect(counts).toEqual([expected.length]);
	});

	it("only answers for the players asked, and the same after reopening", () => {
		const { game, id } = newCareer();
		const games = gamesOf(simulateFirstSeries(game));
		const first = games[0]?.lines[0]?.player as string;
		const view = records(game, [first]);
		expect(view).toMatchObject({ ok: true });
		const rows = (view as { view: { player: string }[] }).view;
		expect(rows.length).toBeGreaterThan(0);
		expect(rows.every(({ player }) => player === first)).toBe(true);
		const reopened = client(host({ packaged: false }));
		reopened.send("career.load", { id });
		expect(records(reopened, [first])).toEqual(view);
	});

	it("is empty before any game, null before the career, and rejects bad ids", () => {
		const { game } = newCareer();
		expect(records(game, ["forge-top"])).toEqual({ ok: true, view: [] });
		expect(records(client(host()), ["forge-top"])).toEqual({
			ok: true,
			view: null,
		});
		expect(records(game, [""])).toMatchObject({
			ok: false,
			error: { code: "invalid-command" },
		});
	});
});
