import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { loadRealContent, packagedDraftContent } from "@rift-legends/core";
import { describe, expect, it } from "vitest";
import { createCoreHost, MAX_MESSAGE_BYTES } from "../src/core-host/host";

const tick = (sessionId: number, expectedPosition: number) =>
	JSON.stringify({
		v: CONTRACT_VERSION,
		kind: "debug.tick",
		sessionId,
		expectedPosition,
		payload: {},
	});

const open = (host: ReturnType<typeof createCoreHost>, module = "debug") => {
	const reply = host.receive({ id: 1, op: "open", module });
	if (!reply.result.ok || !("sessionId" in reply.result)) {
		throw new Error("could not open a session");
	}
	return reply.result.sessionId;
};

describe("core host", () => {
	it("opens a session and applies commands in order", () => {
		const host = createCoreHost();
		const sessionId = open(host);
		expect(
			host.receive({ id: 2, op: "send", body: tick(sessionId, 0) }),
		).toEqual({
			id: 2,
			result: {
				ok: true,
				position: 1,
				facts: [{ type: "debug.ticked", position: 0, count: 1 }],
			},
		});
		const second = host.receive({
			id: 3,
			op: "send",
			body: tick(sessionId, 1),
		});
		expect(second.result).toMatchObject({ ok: true, position: 2 });
	});

	it("answers queries", () => {
		const host = createCoreHost();
		const sessionId = open(host);
		const body = JSON.stringify({
			v: CONTRACT_VERSION,
			kind: "debug.count",
			sessionId,
			params: {},
		});
		expect(host.receive({ id: 4, op: "query", body })).toEqual({
			id: 4,
			result: { ok: true, view: { count: 0 } },
		});
	});

	it("rejects a session it does not know", () => {
		const reply = createCoreHost().receive({
			id: 5,
			op: "send",
			body: tick(99, 0),
		});
		expect(reply.result).toEqual({
			ok: false,
			error: { code: "unknown-session", params: { sessionId: 99 } },
		});
	});
});

const draftMessage = (
	kind: string,
	sessionId: number,
	expectedPosition: number,
	payload: object,
) => ({
	id: 10,
	op: "send" as const,
	body: JSON.stringify({
		v: CONTRACT_VERSION,
		kind,
		sessionId,
		expectedPosition,
		payload,
	}),
});

const quick = (host: ReturnType<typeof createCoreHost>) => open(host, "quick");

describe("draft sessions (plan 09, Q1)", () => {
	const POOL = packagedDraftContent.champions.map((c) => c.id);
	const start = {
		teams: ["forge", "shoal"],
		format: "bo1",
		fearless: "off",
		timer: false,
		pool: POOL,
		seed: 5,
		ai: [null, "coach"],
	};

	it("leaves no accessible quick sessions after ten opens and ends", () => {
		const host = createCoreHost();
		const ended = Array.from({ length: 10 }, () => {
			const sessionId = quick(host);
			expect(host.receive({ id: 2, op: "end", sessionId }).result).toEqual({
				ok: true,
			});
			return sessionId;
		});

		for (const sessionId of ended) {
			expect(
				host.receive(draftMessage("series.start", sessionId, 0, start)).result,
			).toEqual({
				ok: false,
				error: { code: "unknown-session", params: { sessionId } },
			});
		}
	});

	it("keeps a late end from closing another session after a core restart", () => {
		const oldSession = quick(createCoreHost());
		const host = createCoreHost();
		const opened = host.receive({ id: 2, op: "open", module: "quick" }).result;
		if (!opened.ok || !("sessionId" in opened)) {
			throw new Error("could not open a session");
		}

		expect(
			host.receive({ id: 3, op: "end", sessionId: oldSession }).result,
		).toMatchObject({ ok: false, error: { code: "unknown-session" } });
		expect(
			host.receive(draftMessage("series.start", opened.sessionId, 0, start))
				.result,
		).toMatchObject({ ok: true });
	});

	it("starts a series with the packaged content and bans a champion", () => {
		const host = createCoreHost();
		const sessionId = quick(host);
		// With seed 3 the coin gives the choice of side to the user's team.
		const seeded = { ...start, seed: 3 };
		expect(
			host.receive(draftMessage("series.start", sessionId, 0, seeded)).result,
		).toMatchObject({ ok: true, position: 1 });
		const chosen = host.receive(
			draftMessage("side.choose", sessionId, 1, {
				team: "forge",
				choice: "first",
			}),
		);
		expect(chosen.result).toMatchObject({ ok: true, position: 2 });
		expect(
			host.receive(draftMessage("draft.ai", sessionId, 2, {})).result,
		).toMatchObject({ ok: true, position: 5 });
		const banned = host.receive(
			draftMessage("draft.ban", sessionId, 5, {
				team: "forge",
				champion: POOL[0],
			}),
		);
		expect(banned.result).toMatchObject({
			ok: true,
			facts: [{ type: "draft.banned", champion: POOL[0] }],
		});
		// The AI team reads its coach from the packaged content.
		const ai = host.receive(draftMessage("draft.ai", sessionId, 6, {}));
		expect(ai.result).toMatchObject({
			ok: true,
			facts: [{ type: "ai.decided", team: "shoal" }, { type: "draft.banned" }],
		});
	});

	it("offers and starts a series with the real content (plan 11)", () => {
		const host = createCoreHost();
		const sessionId = quick(host);
		const options = host.receive({
			id: 12,
			op: "query",
			body: JSON.stringify({
				v: CONTRACT_VERSION,
				kind: "series.options",
				sessionId,
				params: { content: "real" },
			}),
		}).result as {
			ok: true;
			view: { teams: { id: string }[]; pool: string[] };
		};
		expect(options.view.teams.map(({ id }) => id)).toEqual(
			loadRealContent().match.teams.map(({ id }) => id),
		);
		const [a, b] = options.view.teams;
		expect(
			host.receive(
				draftMessage("series.start", sessionId, 0, {
					...start,
					teams: [a?.id, b?.id],
					pool: options.view.pool,
					content: "real",
				}),
			).result,
		).toMatchObject({
			ok: true,
			facts: [{ type: "series.started", content: "real" }],
		});
	});

	it("answers draft.view and match.view", () => {
		const host = createCoreHost();
		const sessionId = quick(host);
		host.receive(draftMessage("series.start", sessionId, 0, start));
		const query = (kind: string, params: object) =>
			host.receive({
				id: 11,
				op: "query",
				body: JSON.stringify({ v: CONTRACT_VERSION, kind, sessionId, params }),
			}).result;
		expect(query("draft.view", {})).toMatchObject({
			ok: true,
			view: { game: 1, phase: "side" },
		});
		expect(query("match.view", { game: 1 })).toMatchObject({
			ok: false,
			error: { code: "game-not-played" },
		});
	});

	it("rejects an invalid command and one for another session", () => {
		const host = createCoreHost();
		const sessionId = quick(host);
		host.receive(draftMessage("series.start", sessionId, 0, start));
		expect(
			host.receive(draftMessage("draft.ban", sessionId, 1, { team: "forge" }))
				.result,
		).toMatchObject({ ok: false, error: { code: "invalid-command" } });
		expect(
			host.receive(draftMessage("series.start", 99, 0, start)).result,
		).toMatchObject({ ok: false, error: { code: "unknown-session" } });
		// A well-formed ban in the wrong phase is the domain's to reject.
		expect(
			host.receive(
				draftMessage("draft.ban", sessionId, 1, {
					team: "forge",
					champion: POOL[0],
				}),
			).result,
		).toMatchObject({ ok: false, error: { code: "wrong-action" } });
	});
});

describe("malformed messages (P2)", () => {
	const invalid = { ok: false, error: { code: "invalid-command" } };

	it.each([
		["a body that is not JSON", { id: 6, op: "send", body: "{" }],
		["a binary body", { id: 6, op: "send", body: new Uint8Array([1, 2]) }],
		["an unknown operation", { id: 6, op: "drop" }],
		[
			"a body over the size limit",
			{ id: 6, op: "send", body: `"${"x".repeat(MAX_MESSAGE_BYTES)}"` },
		],
		["a command with the wrong shape", { id: 6, op: "send", body: '{"v":1}' }],
	])("rejects %s without reaching the domain", (_, message) => {
		const host = createCoreHost();
		open(host);
		expect(host.receive(message).result).toMatchObject(invalid);
	});

	it("answers a message without id with id null", () => {
		const reply = createCoreHost().receive("ping");
		expect(reply).toMatchObject({ id: null, result: invalid });
	});
});

describe("sessions of one module (plan 13, E1, E2, E6)", () => {
	const invalidAt = (path: string) => ({
		ok: false,
		error: { code: "invalid-command", params: { path } },
	});

	it.each([
		["without a module", { id: 1, op: "open" }],
		["with an unknown module", { id: 1, op: "open", module: "career2" }],
		["with a module that is not text", { id: 1, op: "open", module: 1 }],
	])("E1: rejects opening a session %s", (_, message) => {
		expect(createCoreHost().receive(message).result).toEqual(
			invalidAt("module"),
		);
	});

	it.each(["quick", "season", "debug"])("E1: opens a %s session", (module) => {
		const reply = createCoreHost().receive({ id: 1, op: "open", module });
		expect(reply.result).toEqual({ ok: true, sessionId: 1 });
	});

	it.each([
		["debug", "series.start", {}],
		["season", "debug.tick", {}],
		["season", "series.start", {}],
		["quick", "season.create", {}],
		["quick", "debug.tick", {}],
	])(
		"E2: a %s session rejects %s without changing anything",
		(module, kind) => {
			const host = createCoreHost();
			const sessionId = open(host, module);
			expect(host.receive(draftMessage(kind, sessionId, 0, {})).result).toEqual(
				invalidAt("kind"),
			);
			const query = (kind: string) =>
				host.receive({
					id: 3,
					op: "query",
					body: JSON.stringify({
						v: CONTRACT_VERSION,
						kind,
						sessionId,
						params: {},
					}),
				}).result;
			expect(
				query(module === "debug" ? "season.overview" : "debug.count"),
			).toEqual(invalidAt("kind"));
			if (module === "debug") {
				expect(query("debug.count")).toEqual({ ok: true, view: { count: 0 } });
			}
		},
	);

	it("E2: two sessions of different modules keep apart", () => {
		const host = createCoreHost();
		const debug = open(host, "debug");
		const draft = quick(host);
		expect(
			host.receive({ id: 2, op: "send", body: tick(draft, 0) }).result,
		).toEqual(invalidAt("kind"));
		expect(
			host.receive({ id: 3, op: "send", body: tick(debug, 0) }).result,
		).toMatchObject({ ok: true, position: 1 });
	});
});

// #1160: every request gets one answer. A handler that throws or rejects
// answers `internal-error` with the request's id, logs the request's kind,
// and the next request is handled as usual.
describe("a request whose handler fails (#1160)", () => {
	const internalError = {
		ok: false,
		error: { code: "internal-error", params: {} },
	};

	/** A host without a careers folder, whose career requests fail. */
	const failing = () => {
		const logged: { kind: string; error: unknown }[] = [];
		const host = createCoreHost({
			report: (kind, error) => logged.push({ kind, error }),
		});
		return { host, logged };
	};

	it("answers a handler that throws, and the session stays usable", async () => {
		const { host, logged } = failing();
		const opened = (await host.handle({ id: 1, op: "open", module: "career" }))
			.result;
		if (!opened.ok || !("sessionId" in opened)) throw new Error("no session");
		const { sessionId } = opened;
		const command = (id: number, kind: string, payload: object) =>
			host.handle({
				id,
				op: "send",
				body: JSON.stringify({
					v: CONTRACT_VERSION,
					kind,
					sessionId,
					expectedPosition: 0,
					payload,
				}),
			});

		const load = await command(2, "career.load", {
			id: "00000000-0000-4000-8000-000000000000",
		});
		expect(load).toEqual({ id: 2, result: internalError });
		expect(logged).toEqual([
			{ kind: "send career.load", error: expect.any(Error) },
		]);

		const view = await host.handle({
			id: 3,
			op: "query",
			body: JSON.stringify({
				v: CONTRACT_VERSION,
				kind: "season.overview",
				sessionId,
				params: {},
			}),
		});
		expect(view).toMatchObject({ id: 3, result: { ok: true } });
	});

	it("answers a handler that rejects, and the next request is handled", async () => {
		const { host, logged } = failing();
		const list = host.handle({
			id: 1,
			op: "library",
			body: JSON.stringify({ action: "list" }),
		});
		const next = host.handle({ id: 2, op: "open", module: "debug" });

		expect(await list).toEqual({ id: 1, result: internalError });
		expect(logged).toEqual([
			{ kind: "library list", error: expect.any(Error) },
		]);
		const opened = (await next).result;
		if (!opened.ok || !("sessionId" in opened)) throw new Error("no session");
		expect(
			await host.handle({ id: 3, op: "send", body: tick(opened.sessionId, 0) }),
		).toMatchObject({ id: 3, result: { ok: true, position: 1 } });
	});
});
