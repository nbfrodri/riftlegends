import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { careerFolder, careerId, client, forge } from "./career.fixtures";
import { createCoreHost } from "./host";

// How the host routes the messages of a career session (plan 13, P2, P9): its
// catalog, its sessions and the requests the host answers itself. Pins the
// routing before it is shared with the other modules (#948).

const { host } = careerFolder();

const invalidAt = (path: string) => ({
	ok: false,
	error: { code: "invalid-command", params: { path } },
});

const unknown = (sessionId: number) => ({
	ok: false,
	error: { code: "unknown-session", params: { sessionId } },
});

describe("the catalog of a career session (E1, E2)", () => {
	it("opens a career session", () => {
		const reply = createCoreHost().receive({
			id: 1,
			op: "open",
			module: "career",
		});
		expect(reply.result).toEqual({ ok: true, sessionId: 1 });
	});

	it.each(["season.create", "tournament.create", "debug.tick"])(
		"rejects the command %s without changing anything",
		(kind) => {
			const game = client(host());
			expect(game.attempt(kind, {})).toEqual(invalidAt("kind"));
			expect(game.position()).toBe(0);
			expect(game.ask("career.overview", {})).toEqual({ ok: true, view: null });
		},
	);

	it.each([
		"season.exhibition",
		"tournament.preset",
		"tournament.check",
		"debug.count",
	])("rejects the query %s", (kind) => {
		expect(client(host()).ask(kind, {})).toEqual(invalidAt("kind"));
	});

	it("checks the contract version of a known session", () => {
		const core = host();
		const game = client(core);
		const body = JSON.stringify({
			v: CONTRACT_VERSION + 1,
			kind: "career.overview",
			sessionId: game.sessionId,
			params: {},
		});
		expect(core.receive({ id: 50, op: "query", body }).result).toEqual({
			ok: false,
			error: {
				code: "contract-mismatch",
				params: { expected: CONTRACT_VERSION, received: CONTRACT_VERSION + 1 },
			},
		});
	});
});

describe("a session whose career the host let go", () => {
	it("answers unknown-session to queries once another session loads its career", () => {
		const core = host();
		const game = client(core);
		const id = careerId(game.send("career.create", forge));
		client(core).send("career.load", { id });
		for (const kind of ["career.overview", "career.trajectory"])
			expect(game.ask(kind, {})).toEqual(unknown(game.sessionId));
	});

	it("answers unknown-session to queries once the core closes", () => {
		const core = host();
		const game = client(core);
		game.send("career.create", forge);
		core.receive({ id: 100, op: "close" });
		expect(game.ask("career.overview", {})).toEqual(unknown(game.sessionId));
	});
});

describe("career.load", () => {
	it("refuses a position the session is not at", () => {
		const core = host();
		const id = careerId(client(core).send("career.create", forge));
		expect(client(core).attempt("career.load", { id }, 3)).toEqual({
			ok: false,
			error: { code: "stale-position", params: { expected: 0 } },
		});
	});
});

describe("a core without a careers folder", () => {
	const send = (kind: string, payload: object) => {
		// A failing handler is a bug the core logs; here it stays quiet.
		const core = createCoreHost({ report: () => {} });
		const { result } = core.receive({ id: 1, op: "open", module: "career" });
		if (!("sessionId" in result)) throw new Error("no session");
		const body = JSON.stringify({
			v: CONTRACT_VERSION,
			kind,
			sessionId: result.sessionId,
			expectedPosition: 0,
			payload,
		});
		return core.handle({ id: 2, op: "send", body });
	};

	it("answers internal-error to career.create and career.load", async () => {
		const internal = {
			ok: false,
			error: { code: "internal-error", params: {} },
		};
		expect((await send("career.create", forge)).result).toEqual(internal);
		expect((await send("career.load", { id: "abc" })).result).toEqual(internal);
	});
});
