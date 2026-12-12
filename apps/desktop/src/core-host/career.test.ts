import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	drafting,
	type Fact,
	forge,
	playCareer,
	player,
} from "./career.fixtures";

// Plan 13, #729: the host saves a career in `careers/<id>.sqlite` and reopens
// it with `career.load`, also after the core restarts. Real SQLite files.

const hosts = careerFolder();
const { folder, host } = hosts;

/** A new career on its own host, and the id that names its file. */
function newCareer() {
	const core = host();
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	return { core, game, id };
}

/** Restarts the core: a new host on the same folder, with no packaged content. */
function reopen(id: string) {
	const game = client(host({ packaged: false }));
	const loaded = game.attempt("career.load", { id });
	return { game, loaded };
}

/** Plays until `stop` holds after a command; returns the facts. */
function playUntil(
	game: Client,
	play: ReturnType<typeof player>,
	stop: (game: Client) => boolean,
) {
	const facts: Fact[] = [];
	for (let guard = 0; guard < 500; guard++) {
		const step = play.step(game);
		if (!step) throw new Error("the season ended first");
		facts.push(...step);
		if (stop(game)) return facts;
	}
	throw new Error("never stopped");
}

const at = (kind: string, params: object) => (game: Client) =>
	game.ask(kind, params);

describe("career.create saves the career (#729)", () => {
	it("writes the file named by the id of career.created", () => {
		const { id } = newCareer();
		expect(id).toMatch(/^[0-9a-f-]{36}$/);
		// An open career keeps its WAL beside it (G3).
		expect(readdirSync(folder()).sort()).toEqual([
			`${id}.sqlite`,
			`${id}.sqlite-shm`,
			`${id}.sqlite-wal`,
		]);
	});

	it("gives each career its own id and file", () => {
		const first = newCareer();
		const second = newCareer();
		expect(second.id).not.toBe(first.id);
		expect(existsSync(join(folder(), `${second.id}.sqlite`))).toBe(true);
	});

	it("writes nothing for a rejected command or a command before the career", () => {
		const game = client(host());
		expect(game.attempt("season.playDay", { day: 0 })).toMatchObject({
			ok: false,
			error: { code: "wrong-action" },
		});
		expect(
			game.attempt("career.create", { ...forge, team: "T1" }),
		).toMatchObject({ ok: false, error: { code: "invalid-format" } });
		expect(readdirSync(folder())).toEqual([]);
	});
});

describe("career.load (P2, P6, P9)", () => {
	it("reopens the career after a restart, at its position and with its views", () => {
		const { game, id } = newCareer();
		const play = player(forge.team);
		playUntil(game, play, () => game.position() > 60);
		const views = [
			at("season.overview", {}),
			at("competition.schedule", {}),
			at("series.options", {}),
		];
		const before = views.map((view) => view(game));

		const { game: reopened, loaded } = reopen(id);
		expect(loaded).toEqual({ ok: true, position: game.position(), facts: [] });
		expect(views.map((view) => view(reopened))).toEqual(before);
	});

	it("goes on as if it had never closed, mid-day and in the user's series (P2)", () => {
		// Up to the end of the day of the user's first series, drafted command
		// by command; it opens the day, so the rest plays after it (#1035).
		let seriesDay: number | null | undefined;
		const done = (game: Client) => {
			const { day } = game.query("season.overview", {}) as {
				day: number | null;
			};
			if (drafting(game)) seriesDay ??= day;
			return seriesDay !== undefined && !drafting(game) && day !== seriesDay;
		};
		const reference = playCareer(hosts, {
			seed: forge.seed,
			done,
			close: () => false,
		});
		seriesDay = undefined;
		const closed = playCareer(hosts, {
			seed: forge.seed,
			done,
			close: () => true,
		});
		expect(closed.closes.midDay).toBeGreaterThan(0);
		expect(closed.closes.midSeries).toBeGreaterThan(0);
		expect(closed.facts).toEqual(reference.facts);
		expect(closed.saved()).toEqual(reference.saved());
	});

	it("answers a retry of the last command with its facts, without applying it again (P3)", () => {
		const { game, id } = newCareer();
		const { day } = game.query("season.overview", {}) as { day: number };
		const at = game.position();
		const facts = game.send("season.playDay", { day, maxSeries: 2 });

		const { game: reopened } = reopen(id);
		const retry = reopened.attempt("season.playDay", { day, maxSeries: 2 }, at);
		expect(retry).toEqual({ ok: true, position: game.position(), facts });
		expect(reopened.position()).toBe(game.position());
	});

	it("rejects an id that is not a career's, without touching the folder (P9)", () => {
		newCareer();
		const files = readdirSync(folder());
		const game = client(host());
		const id = "0b0e7c1e-2f43-4d3a-9a51-6f0e8f1c2d3b";
		expect(game.attempt("career.load", { id })).toEqual({
			ok: false,
			error: { code: "unknown-career", params: { id } },
		});
		for (const bad of ["../escape", "careers/x", "careers\\x", ".."])
			expect(game.attempt("career.load", { id: bad })).toEqual({
				ok: false,
				error: { code: "invalid-command", params: { path: "payload.id" } },
			});
		expect(readdirSync(folder())).toEqual(files);
		expect(game.position()).toBe(0);
	});

	it("loads only into a session without a career", () => {
		const first = newCareer();
		const { id } = newCareer();
		expect(first.game.attempt("career.load", { id })).toMatchObject({
			ok: false,
			error: { code: "wrong-action" },
		});
		const { game } = reopen(id);
		expect(game.attempt("career.load", { id: first.id })).toMatchObject({
			ok: false,
			error: { code: "wrong-action" },
		});
	});

	it("moves the career to the last session that loads it", () => {
		const { core, game, id } = newCareer();
		const other = client(core);
		expect(other.attempt("career.load", { id })).toMatchObject({ ok: true });
		const { day } = other.query("season.overview", {}) as { day: number };
		expect(game.attempt("season.playDay", { day })).toEqual({
			ok: false,
			error: { code: "unknown-session", params: { sessionId: game.sessionId } },
		});
		other.send("season.playDay", { day });
		const { game: reopened, loaded } = reopen(id);
		expect(loaded).toMatchObject({ position: other.position() });
		expect(reopened.query("season.overview", {})).toEqual(
			other.query("season.overview", {}),
		);
	});
});

describe("the user's series after reopening (D2)", () => {
	it("reads as it was played, in play and once recorded", () => {
		const { game, id } = newCareer();
		const play = player(forge.team);
		const series = playUntil(game, play, drafting).find(
			({ type }) => type === "competition.seriesPending",
		)?.series as string;
		expect(series).toBeDefined();
		for (let turn = 0; turn < 6; turn++) play.step(game);
		const inPlay = [at("draft.view", {}), at("match.plan", {})];
		const before = inPlay.map((view) => view(game));
		expect(reopenViews(id, inPlay)).toEqual(before);

		const recorded = playUntil(game, play, (current) => !drafting(current));
		expect(recorded.map(({ type }) => type)).toContain(
			"competition.seriesRecorded",
		);
		const played = [
			at("series.summary", {}),
			at("match.view", { game: 1 }),
			at("season.seriesSummary", { series }),
			at("season.matchView", { series, game: 1 }),
		];
		const after = played.map((view) => view(game));
		for (const view of after) expect(view).toMatchObject({ ok: true });
		expect(reopenViews(id, played)).toEqual(after);
	});
});

function reopenViews(
	id: string,
	views: readonly ((game: Client) => unknown)[],
) {
	const { game } = reopen(id);
	return views.map((view) => view(game));
}

describe("ending a career's session (plan 14, M5)", () => {
	const end = (core: ReturnType<typeof host>, sessionId: number) =>
		core.receive({ id: 900, op: "end", sessionId }).result;

	it("closes its file: the career can be deleted and nothing else is left open", async () => {
		const { core, game, id } = newCareer();
		const { day } = game.query("season.overview", {}) as { day: number };
		game.send("season.playDay", { day, maxSeries: 2 });
		expect(end(core, game.sessionId)).toEqual({ ok: true });
		expect(readdirSync(folder())).toEqual([`${id}.sqlite`]);
		expect(game.attempt("season.playDay", { day })).toEqual({
			ok: false,
			error: { code: "unknown-session", params: { sessionId: game.sessionId } },
		});
		expect(await game.library({ action: "remove", id })).toEqual({ ok: true });
		expect(existsSync(join(folder(), `${id}.sqlite`))).toBe(false);
	});

	it("reopens in the same core at the same step of the user's draft", () => {
		const { core, game, id } = newCareer();
		const play = player(forge.team);
		playUntil(game, play, drafting);
		for (let turn = 0; turn < 6; turn++) play.step(game);
		const views = [at("draft.view", {}), at("season.overview", {})];
		const before = views.map((view) => view(game));
		expect(end(core, game.sessionId)).toEqual({ ok: true });

		const again = client(core);
		expect(again.attempt("career.load", { id })).toEqual({
			ok: true,
			position: game.position(),
			facts: [],
		});
		expect(views.map((view) => view(again))).toEqual(before);
	});

	it("answers unknown-session for a session the core does not have", () => {
		const core = host();
		expect(end(core, 42)).toEqual({
			ok: false,
			error: { code: "unknown-session", params: { sessionId: 42 } },
		});
		expect(core.receive({ id: 901, op: "end", sessionId: "1" }).result).toEqual(
			{
				ok: false,
				error: { code: "invalid-command", params: { path: "sessionId" } },
			},
		);
	});
});

/** Every game of each of Home's latest series, as the series screen asks it (#1302). */
function latestSeriesGames(game: Client) {
	const { recent } = game.query("career.overview", {}) as {
		recent: { series: string; score: [number, number] }[];
	};
	return recent.map(({ series, score }) => {
		const summary = game.ask("season.seriesSummary", { series });
		const lanes =
			summary.ok && "view" in summary
				? (summary.view as { lanes: unknown[] }).lanes.length
				: 0;
		const games = Array.from({ length: lanes }, (_, i) => {
			const view = game.ask("season.matchView", { series, game: i + 1 });
			if (!view.ok || !("view" in view)) return view;
			const types = (view.view as { facts: { type: string }[] }).facts.map(
				({ type }) => type,
			);
			return types.includes("match.started") && types.includes("match.ended")
				? "whole"
				: types;
		});
		return { series, played: score[0] + score[1], lanes, games };
	});
}

// A guard, not #1302's regression: with the app's own versions every series
// replays. A series from another version is in competition-schedule.test.
describe("Home's latest series (#1302)", () => {
	it("each opens every game it played, before and after reopening", () => {
		const { game, id } = newCareer();
		const play = player(forge.team);
		const recent = (current: Client) =>
			(current.query("career.overview", {}) as { recent: unknown[] }).recent;
		playUntil(
			game,
			play,
			(current) => !drafting(current) && recent(current).length >= 4,
		);
		const expected = (games: ReturnType<typeof latestSeriesGames>) =>
			games.map(({ series, played }) => ({
				series,
				played,
				lanes: played,
				games: Array.from({ length: played }, () => "whole"),
			}));
		const before = latestSeriesGames(game);
		expect(before).toEqual(expected(before));
		const after = latestSeriesGames(reopen(id).game);
		expect(after).toEqual(expected(after));
	});
});
