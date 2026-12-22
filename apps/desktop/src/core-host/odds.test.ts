import { setImmediate as nextTurn } from "node:timers/promises";
import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { packagedDraftContent } from "@rift-legends/core";
import { afterEach, expect, test, vi } from "vitest";
import * as estimates from "../../../../packages/core/odds/estimate";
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
const preview = { screen: "quick", ...setup };

function start() {
	const host = createCoreHost();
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
	expect(query(preview)).toEqual({ ok: true, view: null });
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
	expect(query(preview)).toEqual({ ok: true, view: null });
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
