import { describe, expect, it } from "vitest";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	drafting,
	type Fact,
	forge,
	player,
} from "./career.fixtures";

// Plan 14, #816: what the pre-series reads and sends in a career saved on
// disk. The head-to-head comes from the projection of #731 (S1); the series
// in play and its facts come back after reopening (S2); a retry of the
// coach's series plays it once (S3).

const { host } = careerFolder();

function newCareer() {
	const core = host();
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	return { game, id };
}

/** Restarts the core and loads the career again. */
function reopen(id: string) {
	const game = client(host({ packaged: false }));
	game.send("career.load", { id });
	return game;
}

/** Plays days until the user's series is pending; returns its id and rival. */
function toPending(game: Client) {
	for (let guard = 0; guard < 200; guard++) {
		const { day } = game.query("season.overview", {}) as { day: number };
		const pending = game
			.send("season.playDay", { day, maxSeries: 2 })
			.find(({ type }) => type === "competition.seriesPending");
		if (pending) {
			const teams = pending.teams as string[];
			return {
				series: pending.series as string,
				rival: teams.find((team) => team !== forge.team) as string,
			};
		}
	}
	throw new Error("no series of the user");
}

const headToHead = (game: Client, opponent: string) =>
	game.ask("career.headToHead", { opponent });

describe("career.headToHead (S1)", () => {
	it("is empty before the first meeting of the season", () => {
		const { game } = newCareer();
		const { rival } = toPending(game);
		const { year } = game.query("season.overview", {}) as { year: number };
		expect(headToHead(game, rival)).toEqual({
			ok: true,
			view: { year, series: [0, 0], games: [0, 0] },
		});
	});

	it("counts the season's series and games against the rival, the user's first, also after reopening", () => {
		const { game, id } = newCareer();
		const { series, rival } = toPending(game);
		const recorded = game
			.send("season.simulateSeries", { series })
			.find(({ type }) => type === "competition.seriesRecorded") as Fact;
		const teams = recorded.teams as string[];
		const score = recorded.score as number[];
		const mine = teams.indexOf(forge.team);
		const games = [score[mine], score[1 - mine]];
		const won = recorded.winner === forge.team;
		const { year } = game.query("season.overview", {}) as { year: number };
		const view = {
			year,
			series: won ? [1, 0] : [0, 1],
			games,
		};
		expect(headToHead(game, rival)).toEqual({ ok: true, view });
		expect(headToHead(reopen(id), rival)).toEqual({ ok: true, view });
	});

	it("is null before the career exists and rejects a bad team id", () => {
		const game = client(host());
		expect(headToHead(game, "shoal")).toEqual({ ok: true, view: null });
		expect(headToHead(game, "")).toMatchObject({
			ok: false,
			error: { code: "invalid-command" },
		});
	});
});

describe("the series in play after reopening (S2)", () => {
	it("gives the same series and facts, so the draft goes on at the same step", () => {
		const { game, id } = newCareer();
		const play = player(forge.team);
		for (let guard = 0; guard < 300 && !drafting(game); guard++)
			play.step(game);
		for (let turn = 0; turn < 6; turn++) play.step(game);
		const views = (current: Client) => [
			current.ask("season.seriesInPlay", {}),
			current.ask("draft.view", {}),
		];
		const before = views(game);
		const inPlay = before[0] as { view: { facts: { type: string }[] } };
		expect(inPlay.view.facts[0]?.type).toBe("series.started");
		expect(views(reopen(id))).toEqual(before);
	});
});

describe("the coach's series (S3)", () => {
	it("a retry with the same expectedPosition answers the first time and plays nothing again", () => {
		const { game, id } = newCareer();
		const { series } = toPending(game);
		const at = game.position();
		const first = game.attempt("season.simulateSeries", { series }, at);
		expect(first).toMatchObject({ ok: true });
		const after = game.position();
		expect(game.attempt("season.simulateSeries", { series }, at)).toEqual(
			first,
		);
		expect(game.position()).toBe(after);
		// Also after reopening: the saved career keeps the first answer (P3).
		const again = client(host({ packaged: false }));
		again.send("career.load", { id });
		expect(again.attempt("season.simulateSeries", { series }, at)).toEqual(
			first,
		);
		const schedule = again.query("competition.schedule", {
			team: forge.team,
		}) as unknown as { id: string; status: string }[];
		expect(schedule.filter(({ id: slot }) => slot === series)).toMatchObject([
			{ status: "played" },
		]);
		expect(again.position()).toBe(after);
	});
});
