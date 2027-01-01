import type { CoreError, CoreModule } from "@rift-legends/contracts";
import type { HostReply, HostRequest, HostResult } from "../core-host/host";

/** The parts of Electron's UtilityProcess the bridge uses. */
export interface CoreProcess {
	postMessage(message: HostRequest): void;
	on(event: "spawn", listener: () => void): unknown;
	on(event: "exit", listener: (code: number) => void): unknown;
	on(event: "message", listener: (message: HostReply) => void): unknown;
	kill(): boolean;
}

type Fact = { position: number };
type Listener = (facts: readonly Fact[]) => void;

interface Pending {
	resolve(result: HostResult): void;
	timeoutMs: number;
	timer?: ReturnType<typeof setTimeout>;
}

const failure = (code: CoreError["code"]): HostResult => ({
	ok: false,
	error: { code, params: {} },
});

/**
 * Whether a request's text asks the core to read a whole career file (#1948),
 * or to wait for a copy of one, as a delete does (#1452).
 * A value of the text cannot match: JSON escapes its quotes. It only sets how
 * long main waits.
 */
const readsCareer = (body: string) =>
	/"kind":"career\.load"|"action":"(?:backups|check|remove|restore)"/.test(
		body,
	);

/**
 * Main's side of the core: starts the process, pairs each request with its
 * reply, restarts the process when it dies or hangs, and hands the facts of
 * every accepted command to the subscribers. Requests never reject: failures
 * come back as `{ ok: false, error }`, like the core's own.
 */
export const createCoreBridge = (options: {
	spawn: () => CoreProcess;
	timeoutMs: number;
	/** For what reads or writes a whole career file (#810, #1948). */
	fileTimeoutMs?: number;
}) => {
	const { fileTimeoutMs = 60_000 } = options;
	const pending = new Map<number, Pending>();
	const listeners = new Set<Listener>();
	let nextId = 1;
	let disposed = false;
	let core: CoreProcess;
	let ready = false;
	let queue: HostRequest[] = [];

	const settle = (id: number, result: HostResult) => {
		const entry = pending.get(id);
		if (!entry) return;
		pending.delete(id);
		clearTimeout(entry.timer);
		entry.resolve(result);
	};

	// The host handles requests in send order. Only the head has a deadline,
	// including while waiting for the process to spawn.
	const watchHead = () => {
		const head = pending.entries().next().value;
		if (!head) return;
		const [id, entry] = head;
		entry.timer = setTimeout(() => {
			settle(id, failure("core-timeout"));
			// A stuck core blocks every session: replace it.
			core.kill();
		}, entry.timeoutMs);
	};

	const timeoutOf = (body: string) =>
		readsCareer(body) ? fileTimeoutMs : options.timeoutMs;

	const start = () => {
		const current = options.spawn();
		core = current;
		ready = false;
		current.on("spawn", () => {
			if (core !== current) return;
			ready = true;
			for (const request of queue) current.postMessage(request);
			queue = [];
		});
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
		current.on("message", ({ id, result }) => {
			if (core !== current || id === null) return;
			const entry = pending.get(id);
			if (!entry) return;
			settle(id, result);
			if (entry.timer !== undefined) watchHead();
			if (result.ok && "facts" in result && result.facts.length > 0) {
				for (const listener of [...listeners]) listener(result.facts);
			}
		});
		current.on("exit", () => {
			if (core !== current) return;
			for (const id of [...pending.keys()])
				settle(id, failure("core-restarted"));
			queue = [];
			if (!disposed) start();
		});
	};

	const request = (message: HostRequest, timeoutMs = options.timeoutMs) =>
		new Promise<HostResult>((resolve) => {
			pending.set(message.id, { resolve, timeoutMs });
			if (pending.size === 1) watchHead();
			if (ready) core.postMessage(message);
			else queue.push(message);
		});

	start();

	return {
		open: (module: CoreModule) => request({ id: nextId++, op: "open", module }),
		send: (body: string) =>
			request({ id: nextId++, op: "send", body }, timeoutOf(body)),
		query: (body: string) => request({ id: nextId++, op: "query", body }),
		/** Ends a session; the core checks the id (plan 14, M5). */
		end: (sessionId: number) => request({ id: nextId++, op: "end", sessionId }),
		/** A request of the career library (plan 28), as the renderer's text. */
		library: (body: string) =>
			request({ id: nextId++, op: "library", body }, timeoutOf(body)),
		/** Exports the career `career` to `path`, from main's save dialog. */
		exportCareer: (career: string, path: string) =>
			request({ id: nextId++, op: "export", career, path }, fileTimeoutMs),
		/** Imports the file at `path`, from main's open dialog. */
		importCareer: (path: string) =>
			request({ id: nextId++, op: "import", path }, fileTimeoutMs),
		subscribe(listener: Listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		/**
		 * Asks the core to close its careers after the requests sent before,
		 * then stops it for good (plan 28, G3). A core that does not answer in
		 * time is killed: each saved command is already on disk.
		 */
		async close() {
			disposed = true;
			await request({ id: nextId++, op: "close" });
			core.kill();
		},
	};
};

export type CoreBridge = ReturnType<typeof createCoreBridge>;

/** The `before-quit` event, which `preventDefault` holds back. */
interface QuitEvent {
	preventDefault(): void;
}

/**
 * Holds the app's first quit until the core has closed, then quits again
 * (plan 28, G3). Later quits while it closes wait for the same close.
 */
export function quitAfterClosing(
	app: {
		on(event: "before-quit", listener: (event: QuitEvent) => void): unknown;
		quit(): void;
	},
	core: Pick<CoreBridge, "close">,
) {
	let state: "open" | "closing" | "closed" = "open";
	app.on("before-quit", (event) => {
		if (state === "closed") return;
		event.preventDefault();
		if (state === "closing") return;
		state = "closing";
		void core.close().finally(() => {
			state = "closed";
			app.quit();
		});
	});
}
