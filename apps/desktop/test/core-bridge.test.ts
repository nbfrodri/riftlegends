import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type CoreProcess,
	createCoreBridge,
	quitAfterClosing,
} from "../src/main/core-bridge";

class FakeCore extends EventEmitter implements CoreProcess {
	readonly posted: {
		id: number;
		op: string;
		body?: string;
		module?: string;
		sessionId?: number;
	}[] = [];
	killed = false;
	postMessage(message: {
		id: number;
		op: string;
		body?: string;
		module?: string;
		sessionId?: number;
	}) {
		this.posted.push(message);
	}
	kill() {
		this.killed = true;
		this.emit("exit", 9);
		return true;
	}
	reply(index: number, result: unknown) {
		const request = this.posted[index];
		if (!request) throw new Error(`no request ${index}`);
		this.emit("message", { id: request.id, result });
	}
}

const ok = (facts: unknown[]) => ({ ok: true, position: facts.length, facts });

function setup(timeoutMs = 1000) {
	const cores: FakeCore[] = [];
	const bridge = createCoreBridge({
		spawn: () => {
			const core = new FakeCore();
			cores.push(core);
			return core;
		},
		timeoutMs,
	});
	const current = () => {
		const core = cores.at(-1);
		if (!core) throw new Error("no core");
		return core;
	};
	return { bridge, cores, current };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("start (P1)", () => {
	it("holds requests until the process has spawned", async () => {
		const { bridge, current } = setup();
		const answer = bridge.send("{}");
		expect(current().posted).toEqual([]);
		current().emit("spawn");
		expect(current().posted).toEqual([{ id: 1, op: "send", body: "{}" }]);
		current().reply(0, ok([]));
		await expect(answer).resolves.toEqual(ok([]));
	});
});

describe("career library (plan 28)", () => {
	it("posts a library request as its text and answers with the core's reply", async () => {
		const { bridge, current } = setup();
		current().emit("spawn");
		const answer = bridge.library('{"action":"list"}');
		expect(current().posted).toEqual([
			{ id: 1, op: "library", body: '{"action":"list"}' },
		]);
		current().reply(0, { ok: true, careers: [] });
		await expect(answer).resolves.toEqual({ ok: true, careers: [] });
	});
});

describe("ending a session (plan 14, M5)", () => {
	it("posts the session's id and answers with the core's reply", async () => {
		const { bridge, current } = setup();
		current().emit("spawn");
		const answer = bridge.end(4);
		expect(current().posted).toEqual([{ id: 1, op: "end", sessionId: 4 }]);
		current().reply(0, { ok: true });
		await expect(answer).resolves.toEqual({ ok: true });
	});
});

describe("career files (plan 28, #810)", () => {
	it("posts the path main chose for an export and an import", async () => {
		const { bridge, current } = setup();
		current().emit("spawn");
		const exported = bridge.exportCareer("c1", "/home/ana/c1.rlcareer");
		const imported = bridge.importCareer("/home/ana/c1.rlcareer");
		expect(current().posted).toEqual([
			{ id: 1, op: "export", career: "c1", path: "/home/ana/c1.rlcareer" },
			{ id: 2, op: "import", path: "/home/ana/c1.rlcareer" },
		]);
		current().reply(0, { ok: true });
		current().reply(1, { ok: true, id: "n1" });
		await expect(exported).resolves.toEqual({ ok: true });
		await expect(imported).resolves.toEqual({ ok: true, id: "n1" });
	});

	it("gives a file more time than a command before it restarts the core", async () => {
		const { bridge, current } = setup(1000);
		current().emit("spawn");
		const imported = bridge.importCareer("/home/ana/big.rlcareer");
		await vi.advanceTimersByTimeAsync(30_000);
		expect(current().killed).toBe(false);
		current().reply(0, { ok: true, id: "n1" });
		await expect(imported).resolves.toEqual({ ok: true, id: "n1" });
	});
});

// A check of a career the disk has not read yet took 16 s (#1948).
describe("requests that read or write a whole career (#1948)", () => {
	const send = (kind: string, payload = {}) =>
		JSON.stringify({ v: 1, kind, sessionId: 1, expectedPosition: 0, payload });
	type Bridge = ReturnType<typeof createCoreBridge>;

	it.each<[string, (bridge: Bridge) => Promise<unknown>]>([
		["check", (bridge) => bridge.library('{"action":"check","id":"c1"}')],
		["backups", (bridge) => bridge.library('{"action":"backups","id":"c1"}')],
		[
			"restore",
			(bridge) =>
				bridge.library('{"action":"restore","id":"c1","copy":"safety"}'),
		],
		// It waits for a copy of the career still being packed (#1452).
		["remove", (bridge) => bridge.library('{"action":"remove","id":"c1"}')],
		["career.load", (bridge) => bridge.send(send("career.load", { id: "c1" }))],
	])("a slow %s does not restart the core", async (_kind, ask) => {
		const { bridge, cores, current } = setup(1000);
		current().emit("spawn");
		const answer = ask(bridge);
		await vi.advanceTimersByTimeAsync(59_000);
		expect(cores).toHaveLength(1);
		current().reply(0, { ok: true });
		await expect(answer).resolves.toEqual({ ok: true });
	});

	it("still restarts a core that never answers one", async () => {
		const { bridge, cores, current } = setup(1000);
		current().emit("spawn");
		const answer = bridge.library('{"action":"check","id":"c1"}');
		await vi.advanceTimersByTimeAsync(60_000);
		await expect(answer).resolves.toMatchObject({
			error: { code: "core-timeout" },
		});
		expect(cores).toHaveLength(2);
	});

	it.each<[string, (bridge: Bridge) => Promise<unknown>]>([
		["the list", (bridge) => bridge.library('{"action":"list"}')],
		[
			"a command that only names one",
			(bridge) =>
				bridge.send(send("career.create", { name: '"kind":"career.load"' })),
		],
	])("keeps the short limit for %s", async (_kind, ask) => {
		const { bridge, cores, current } = setup(1000);
		current().emit("spawn");
		const answer = ask(bridge);
		await vi.advanceTimersByTimeAsync(1000);
		await expect(answer).resolves.toMatchObject({
			error: { code: "core-timeout" },
		});
		expect(cores).toHaveLength(2);
	});
});

describe("restart (P4)", () => {
	it("fails pending requests with core-restarted and starts a new process", async () => {
		const { bridge, cores, current } = setup();
		current().emit("spawn");
		const pending = bridge.send("{}");
		current().emit("exit", 9);
		await expect(pending).resolves.toEqual({
			ok: false,
			error: { code: "core-restarted", params: {} },
		});
		expect(cores).toHaveLength(2);
		current().emit("spawn");
		const next = bridge.open("quick");
		expect(current().posted).toEqual([{ id: 2, op: "open", module: "quick" }]);
		current().reply(0, { ok: true, sessionId: 1 });
		await expect(next).resolves.toEqual({ ok: true, sessionId: 1 });
	});

	it("does not restart after close", async () => {
		const { bridge, cores, current } = setup();
		current().emit("spawn");
		const closed = bridge.close();
		current().reply(0, { ok: true });
		await closed;
		expect(current().killed).toBe(true);
		expect(cores).toHaveLength(1);
	});
});

// Plan 28, G3 (#811): quitting waits for the command in progress, then the
// core closes its careers before main kills it.
describe("close (G3)", () => {
	it("asks the core to close after the requests before it, and kills it once it answers", async () => {
		const { bridge, cores, current } = setup();
		current().emit("spawn");
		const command = bridge.send("{}");
		const closed = bridge.close();
		expect(current().posted).toEqual([
			{ id: 1, op: "send", body: "{}" },
			{ id: 2, op: "close" },
		]);
		current().reply(0, ok([]));
		await expect(command).resolves.toEqual(ok([]));
		expect(current().killed).toBe(false);

		current().reply(1, { ok: true });
		await closed;
		expect(current().killed).toBe(true);
		expect(cores).toHaveLength(1);
	});

	it("kills a core that does not answer in time, without starting another", async () => {
		const { bridge, cores, current } = setup(500);
		current().emit("spawn");
		const closed = bridge.close();
		vi.advanceTimersByTime(500);
		await closed;
		expect(current().killed).toBe(true);
		expect(cores).toHaveLength(1);
	});
});

describe("quitting the app (G3)", () => {
	class FakeApp extends EventEmitter {
		quits = 0;
		quit() {
			this.quits++;
			const event = { defaultPrevented: false, preventDefault() {} };
			event.preventDefault = () => {
				event.defaultPrevented = true;
			};
			this.emit("before-quit", event);
			this.lastQuit = event;
		}
		lastQuit?: { defaultPrevented: boolean };
	}

	it("holds the quit until the core has closed, then quits once", async () => {
		const app = new FakeApp();
		let close = () => {};
		const core = {
			close: vi.fn(
				() =>
					new Promise<void>((resolve) => {
						close = resolve;
					}),
			),
		};
		quitAfterClosing(app, core);

		app.quit();
		expect(app.lastQuit?.defaultPrevented).toBe(true);
		app.quit();
		expect(core.close).toHaveBeenCalledTimes(1);

		close();
		await vi.waitFor(() => expect(app.quits).toBe(3));
		expect(app.lastQuit?.defaultPrevented).toBe(false);
	});
});

describe("facts (P5)", () => {
	it("reach every subscriber once and in order", async () => {
		const { bridge, current } = setup();
		current().emit("spawn");
		const first: unknown[] = [];
		const second: unknown[] = [];
		bridge.subscribe((facts) => first.push(...facts));
		const stop = bridge.subscribe((facts) => second.push(...facts));

		const a = bridge.send("a");
		const b = bridge.send("b");
		current().reply(0, ok([{ position: 0 }]));
		await a;
		stop();
		current().reply(1, ok([{ position: 1 }, { position: 2 }]));
		await b;

		expect(first).toEqual([{ position: 0 }, { position: 1 }, { position: 2 }]);
		expect(second).toEqual([{ position: 0 }]);
	});

	it("are not sent for rejected commands", async () => {
		const { bridge, current } = setup();
		current().emit("spawn");
		const seen = vi.fn();
		bridge.subscribe(seen);
		const answer = bridge.send("x");
		current().reply(0, {
			ok: false,
			error: { code: "invalid-command", params: {} },
		});
		await answer;
		expect(seen).not.toHaveBeenCalled();
	});
});

describe("timeout (P6)", () => {
	it("lets an open wait behind a 15-second export without restarting the core", async () => {
		const { bridge, cores, current } = setup(10_000);
		const core = current();
		core.emit("spawn");
		const exported = bridge.exportCareer("c1", "/home/ana/c1.rlcareer");
		const opened = bridge.open("quick");

		await vi.advanceTimersByTimeAsync(15_000);
		expect(core.killed).toBe(false);
		core.reply(0, { ok: true });
		await expect(exported).resolves.toEqual({ ok: true });

		await vi.advanceTimersByTimeAsync(9_999);
		expect(core.killed).toBe(false);
		core.reply(1, { ok: true, sessionId: 1 });
		await expect(opened).resolves.toEqual({ ok: true, sessionId: 1 });
		expect(cores).toHaveLength(1);
	});

	it("lets a close wait behind a 15-second export and stops the core after its reply", async () => {
		const { bridge, cores, current } = setup(10_000);
		const core = current();
		core.emit("spawn");
		const exported = bridge.exportCareer("c1", "/home/ana/c1.rlcareer");
		const closed = bridge.close();

		await vi.advanceTimersByTimeAsync(15_000);
		expect(core.killed).toBe(false);
		core.reply(0, { ok: true });
		await expect(exported).resolves.toEqual({ ok: true });
		expect(core.killed).toBe(false);

		core.reply(1, { ok: true });
		await closed;
		expect(core.killed).toBe(true);
		expect(cores).toHaveLength(1);
	});

	it("fails a request with core-timeout and restarts the stuck process", async () => {
		const { bridge, cores, current } = setup(500);
		current().emit("spawn");
		const stuck = bridge.send("loop");
		vi.advanceTimersByTime(500);
		await expect(stuck).resolves.toEqual({
			ok: false,
			error: { code: "core-timeout", params: {} },
		});
		expect(cores[0]?.killed).toBe(true);
		expect(cores).toHaveLength(2);
	});

	it("ignores a late reply after the timeout", async () => {
		const { bridge, cores } = setup(500);
		const first = cores[0] as FakeCore;
		first.emit("spawn");
		const stuck = bridge.send("loop");
		vi.advanceTimersByTime(500);
		await stuck;
		expect(() => first.reply(0, ok([{ position: 0 }]))).not.toThrow();
	});
});
