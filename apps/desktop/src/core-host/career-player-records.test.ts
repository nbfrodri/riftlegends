import { describe, expect, it } from "vitest";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	type Fact,
	forge,
} from "./career.fixtures";

// #764: the record of each player with each champion in the whole career,
// from the player projection of #731.

const { host } = careerFolder();

function newCareer() {
	const game = client(host());
	const id = careerId(game.send("career.create", forge));
	return { game, id };
}

/** Plays days until the user's series is pending and simulates it. */
function simulateFirstSeries(game: Client) {
	for (let guard = 0; guard < 200; guard++) {
		const { day } = game.query("season.overview", {}) as { day: number };
		const pending = game
			.send("season.playDay", { day, maxSeries: 2 })
			.find(({ type }) => type === "competition.seriesPending");
		if (pending)
			return game.send("season.simulateSeries", {
				series: pending.series as string,
			});
	}
	throw new Error("no series of the user");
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
