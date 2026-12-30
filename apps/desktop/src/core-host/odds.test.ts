import { setImmediate as nextTurn } from "node:timers/promises";
import { CONTRACT_VERSION } from "@rift-legends/contracts";
import {
	CONTENT_VERSION,
	packagedDraftContent,
	packagedMatchContent,
} from "@rift-legends/core";
import { afterEach, describe, expect, test, vi } from "vitest";
import { draftTurn } from "../../../../packages/core/career/career.fixtures";
import { staffPerson } from "../../../../packages/core/career/staff.fixtures";
import * as estimates from "../../../../packages/core/odds/estimate";
import * as analysts from "../../../../packages/core/staff/analyst";
import { type Client, careerFolder, client, forge } from "./career.fixtures";
import { createCoreHost } from "./host";

afterEach(() => {
	vi.restoreAllMocks();
});

const setup = {
	teams: ["forge", "shoal"],
	format: "bo5",
	fearless: "hard",
	content: "fictional",
};
const strategy = { tempo: "fast", risk: "safe", objectives: "baron" };
const preview = { screen: "quick", ...setup };

const nothingYet = { ok: true, view: { chance: null, name: null } };

function start(report?: Parameters<typeof createCoreHost>[0]) {
	const host = createCoreHost(report);
	host.receive({ op: "open", module: "quick", id: 1 });
	const body = (data: object) =>
		JSON.stringify({ v: CONTRACT_VERSION, sessionId: 1, ...data });
	const query = (params: object) =>
		host.receive({
			op: "query",
			id: 2,
			body: body({ kind: "odds.view", params }),
		}).result;
	const samples = vi.fn();
	vi.spyOn(estimates, "seriesOdds").mockImplementation(function* () {
		for (let n = 1; n <= 120; n++) {
			samples();
			yield { samples: n, games: n, game: [0, n], series: [n, 0] };
		}
	});
	return { host, body, query, samples };
}

test("U1: a command is answered between samples and starting stops the preview", async () => {
	const { host, body, query, samples } = start();
	expect(query(preview)).toEqual(nothingYet);
	expect(samples).not.toHaveBeenCalled();
	await nextTurn();
	expect(samples).toHaveBeenCalledTimes(1);
	const reply = await host.handle({
		op: "send",
		id: 3,
		body: body({
			kind: "series.start",
			expectedPosition: 0,
			payload: {
				...setup,
				seed: 1,
				ai: [null, "coach"],
				timer: false,
				pool: packagedDraftContent.champions.map((c) => c.id),
			},
		}),
	});
	expect(reply.result.ok).toBe(true);
	await nextTurn();
	expect(samples).toHaveBeenCalledTimes(1);
	expect(query(preview).ok).toBe(false);
});

test.each(["cancel", "end"])("U1: %s stops queued work", async (action) => {
	const { host, query, samples } = start();
	expect(query({ ...preview, team: "shoal" }).ok).toBe(false);
	expect(query(preview).ok).toBe(true);
	await nextTurn();
	if (action === "end") host.receive({ op: "end", sessionId: 1, id: 3 });
	else query({ screen: "cancel" });
	await nextTurn();
	expect(samples).toHaveBeenCalledTimes(1);
});

test("R5: a team without an analyst gets only its word and reopening uses the cached result", async () => {
	const { query, samples } = start();
	expect(query(preview)).toEqual(nothingYet);
	for (let i = 0; i < 120; i++) await nextTurn();
	const answer = {
		ok: true,
		view: {
			chance: { kind: "word", word: "favorite", provisional: false },
			name: null,
		},
	};
	expect(query(preview)).toEqual(answer);
	query({ screen: "cancel" });
	expect(query(preview)).toEqual(answer);
	await nextTurn();
	expect(samples).toHaveBeenCalledTimes(120);
});

test("a failing sample is logged with its request and stack, without the estimate (#1160)", async () => {
	const report = vi.fn();
	const { query } = start({ report });
	const bug = new RangeError("Broken sample");
	vi.spyOn(estimates, "seriesOdds").mockImplementation(function* () {
		yield { samples: 1, games: 1, game: [0, 1], series: [1, 0] };
		throw bug;
	});
	expect(query(preview).ok).toBe(true);
	for (let i = 0; i < 3; i++) await nextTurn();
	const failed = {
		ok: false,
		error: { code: "internal-error", params: {} },
	};
	expect(query(preview)).toEqual(failed);
	expect(report.mock.calls).toEqual([["query odds.view", bug]]);
});

test("only a missing series is wrong-action; a bug is logged and internal-error", async () => {
	const report = vi.fn();
	const { host, body } = start({ report });
	const ask = async (params: object) =>
		(
			await host.handle({
				op: "query",
				id: 9,
				body: body({ kind: "odds.view", params }),
			})
		).result;
	expect(
		await ask({ screen: "plan", strategy: { ...strategy } }),
	).toMatchObject({ error: { code: "wrong-action" } });
	expect(report).not.toHaveBeenCalled();
	const bug = new RangeError("Broken staff");
	vi.spyOn(analysts, "bestAnalyst").mockImplementation(() => {
		throw bug;
	});
	expect(await ask(preview)).toMatchObject({
		error: { code: "internal-error" },
	});
	expect(report.mock.calls).toEqual([["query odds.view", bug]]);
});

describe("the user's series of a career", () => {
	const { host } = careerFolder();
	const staff = [
		staffPerson("ana", "forge", { role: "headCoach" }),
		staffPerson("cy", "forge", { role: "analyst" }),
	];

	/** A career whose next series of the user is pending, and that series. */
	function pendingCareer() {
		const game = client(
			host({
				fictional: () => ({
					content: packagedDraftContent,
					match: { ...packagedMatchContent, staff },
					version: CONTENT_VERSION,
				}),
			}),
		);
		game.send("career.create", forge);
		for (;;) {
			const { day } = game.query("season.overview", {});
			const pending = game
				.send("season.playDay", { day, maxSeries: 2 })
				.find(({ type }) => type === "competition.seriesPending");
			if (pending) return { game, series: pending.series as string };
		}
	}
	const vacate = (game: Client) =>
		game.send("staff.assign", {
			team: "forge",
			post: { role: "analyst", slot: 0 },
			person: null,
			swap: false,
		});
	async function finished(game: Client, params: object) {
		for (let i = 0; i < 260; i++) {
			game.ask("odds.view", params);
			await nextTurn();
		}
		return game.query("odds.view", params);
	}
	function* samples(): Generator<estimates.Odds, void> {
		for (let n = 1; n <= 120; n++)
			yield { samples: n, games: n, game: [n, n], series: [n, n] };
	}

	test("the analyst of its first preview stays for the game plan, even once the post is empty", async () => {
		vi.spyOn(estimates, "seriesOdds").mockImplementation(samples);
		vi.spyOn(estimates, "gameOdds").mockImplementation(samples);
		const { game, series } = pendingCareer();
		const shown = { screen: "preview", series };
		const range = { kind: "range", analyst: "cy", provisional: false };
		expect(await finished(game, shown)).toMatchObject({
			chance: range,
			name: "cy",
		});
		vacate(game);
		expect(await finished(game, shown)).toMatchObject({ chance: range });
		game.send("season.playSeries", { series, timer: false });
		expect(game.ask("odds.view", shown)).toMatchObject({
			error: { code: "wrong-action" },
		});
		while (game.query("draft.view", {}).phase !== "result")
			draftTurn(game, "forge");
		expect(await finished(game, { screen: "plan", strategy })).toMatchObject({
			before: range,
			after: range,
		});
		// #2258: once the game is played, the same chances tell what the draft gave.
		const answer = game.query("odds.view", { screen: "plan", strategy });
		game.send("match.play", { strategy });
		expect(await finished(game, { screen: "result", game: 1 })).toEqual(answer);
	});

	test("a post empty before the first preview gives only the word", async () => {
		vi.spyOn(estimates, "seriesOdds").mockImplementation(samples);
		const { game, series } = pendingCareer();
		vacate(game);
		expect(await finished(game, { screen: "preview", series })).toMatchObject({
			chance: { kind: "word", provisional: false },
			name: null,
		});
	});
});
