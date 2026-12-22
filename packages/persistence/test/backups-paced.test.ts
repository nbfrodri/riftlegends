import { cpSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Session } from "@rift-legends/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type CareerFile, careerLibrary, persistCommand } from "../index";
import { LOCK_TIMEOUT } from "../snapshot";
import {
	add,
	emit,
	firstCareer,
	label,
	peek,
	storedFacts,
	type Toy,
	tempDir,
	toy,
} from "./toy";

// #1200: the monthly copy must not hold a command back while the disk writes
// it. A copy of a 64 MB career written in one go made the next command's sync
// wait half a second on a slow disk. The copy takes a snapshot off the core's
// thread and writes it 1 MB at a time, each part synced before the next, so a
// command's sync never queues behind the whole copy. Timing is the bench's
// job (`backups.bench`); here the disk is held still to see what goes on.

const deferred = () => {
	let resolve = () => {};
	let reject = (_error: Error) => {};
	const promise = new Promise<void>((done, fail) => {
		resolve = done;
		reject = fail;
	});
	return { promise, resolve, reject };
};

const disk = vi.hoisted(() => ({
	/** Every write and sync of a copy, in order: `write <bytes>` or `sync`. */
	calls: [] as string[],
	/** Set by a test: the writes from the `from`-th on wait on it. */
	gate: undefined as Promise<void> | undefined,
	from: 0,
	/** Called at the first write that meets the gate. */
	reached: () => {},
	/** Set by a test: the snapshot's worker fails with it instead of running. */
	snapshotFails: undefined as Error | undefined,
	snapshotRead: undefined as ReturnType<typeof deferred> | undefined,
	snapshotStarted: false,
	/** Set by a test: the snapshot's worker waits for `startWorker`. */
	holdWorker: false,
	startWorker: () => {},
	workerStarted: false,
	workerExit: Promise.resolve(),
	snapshotTaken: false,
	reader: new Int32Array(new SharedArrayBuffer(4)),
}));

vi.mock("node:worker_threads", async (importOriginal) => {
	const threads = await importOriginal<typeof import("node:worker_threads")>();
	const { EventEmitter } = await import("node:events");
	function Worker(...args: ConstructorParameters<typeof threads.Worker>) {
		const error = disk.snapshotFails;
		if (Atomics.load(disk.reader, 0) === 1 && typeof args[0] === "string") {
			const hold = `
				const gate = require("node:worker_threads").workerData.gate;
				const proto = require("node:sqlite").DatabaseSync.prototype;
				const serialize = proto.serialize;
				proto.serialize = function () {
					Atomics.store(gate, 0, 2);
					Atomics.notify(gate, 0);
					Atomics.wait(gate, 0, 2, ${HANG_GUARD});
					return serialize.call(this);
				};
			`;
			return new threads.Worker(hold + args[0], {
				...args[1],
				workerData: { ...args[1]?.workerData, gate: disk.reader },
			});
		}
		if (!error && disk.holdWorker) {
			const held = new EventEmitter();
			disk.startWorker = () => {
				if (disk.workerStarted) return;
				disk.workerStarted = true;
				const worker = new threads.Worker(...args);
				disk.workerExit = new Promise<void>((done) =>
					worker.once("exit", () => done()),
				);
				worker.on("message", (value: unknown) => {
					if (ArrayBuffer.isView(value)) disk.snapshotTaken = true;
				});
				for (const event of ["message", "error", "exit"])
					worker.on(event, (value: unknown) => held.emit(event, value));
			};
			return held;
		}
		if (!error) {
			const worker = new threads.Worker(...args);
			const read = disk.snapshotRead;
			if (read) {
				disk.snapshotStarted = true;
				worker.once("message", read.resolve);
				worker.once("exit", () =>
					read.reject(new Error("The worker exited without a snapshot")),
				);
			}
			return worker;
		}
		const failing = new EventEmitter();
		setImmediate(() => failing.emit("error", error));
		return failing;
	}
	return { ...threads, Worker };
});

vi.mock("node:fs/promises", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs/promises")>();
	return {
		...fs,
		open: async (...args: Parameters<typeof fs.open>) => {
			const file = await fs.open(...args);
			const write = file.write.bind(file);
			const datasync = file.datasync.bind(file);
			return Object.assign(file, {
				write: async (buffer: Uint8Array, ...rest: unknown[]) => {
					const nth = disk.calls.filter((c) => c.startsWith("write")).length;
					if (disk.gate && nth >= disk.from) {
						disk.reached();
						await disk.gate;
					}
					disk.calls.push(`write ${buffer.byteLength}`);
					return (write as (...a: unknown[]) => unknown)(buffer, ...rest);
				},
				datasync: async () => {
					disk.calls.push("sync");
					return datasync();
				},
			});
		},
	};
});

afterEach(() => {
	disk.calls = [];
	disk.gate = undefined;
	disk.from = 0;
	disk.snapshotFails = undefined;
	disk.snapshotRead = undefined;
	disk.snapshotStarted = false;
	disk.holdWorker = false;
	disk.startWorker = () => {};
	disk.workerStarted = false;
	disk.workerExit = Promise.resolve();
	disk.snapshotTaken = false;
	Atomics.store(disk.reader, 0, 0);
});

const MB = 1024 * 1024;
const root = tempDir();
const folder = () => join(root(), "careers");
const copyOf = (month: string) =>
	join(folder(), "backups", "c1", `month-${month}.sqlite`);

/** A career of a few MB, so its copy takes several writes. */
const bigCareer = (onCopyError?: (error: unknown) => void) => {
	const fact = { type: "toy.x", text: "x".repeat(10_000) };
	const { session, career } = firstCareer((first) =>
		emit(
			first,
			Array.from({ length: 350 }, () => fact),
		),
	);
	const careers = careerLibrary(folder(), undefined, onCopyError);
	const store = careers.create("c1", {
		...career,
		label,
	});
	return { careers, store, session };
};

/** Holds the copy's writes from the `from`-th (0 the first) until released. */
const holdTheDisk = (from: number) => {
	const gate = deferred();
	const reached = deferred();
	disk.from = from;
	disk.gate = gate.promise;
	disk.reached = reached.resolve;
	return { reached: reached.promise, release: gate.resolve };
};

/** Waits until the copy meets the held disk; fails if it never does. */
const untilHeld = (reached: Promise<void>, copying: Promise<void>) =>
	Promise.race([
		reached,
		copying.then(() => {
			throw new Error("The copy did not write through the disk");
		}),
	]);

/**
 * A hang guard, not a time budget: no normal run, however loaded, gets near
 * it. It only ends a wait that nothing will notify, as when the worker dies
 * before it can report, so the test fails instead of hanging the job.
 */
const HANG_GUARD = 60_000;

/**
 * Waits for the pin after `onWait`, with no time budget. The wait ends when
 * the worker pins the read, or when it fails: then it sets the flag and
 * notifies.
 */
const waitForPin = (onWait = () => {}) => {
	const wait = Atomics.wait;
	return vi.spyOn(Atomics, "wait").mockImplementation((array, index, value) => {
		onWait();
		return wait(array, index, value, HANG_GUARD);
	});
};

const save = (store: CareerFile, session: Session<Toy>, gameDate: string) =>
	persistCommand(store, toy.handle, session, add(session, 1), (state) => ({
		state: JSON.stringify(state),
		gameDate,
	})).session;

describe("the monthly copy on the disk (#1200)", () => {
	it("writes 1 MB at a time and syncs each part before the next", async () => {
		const { store, session } = bigCareer();
		save(store, session, "2026-02-01");
		await store.backedUp();
		store.close();

		const writes = disk.calls.filter((call) => call.startsWith("write"));
		expect(writes.length).toBeGreaterThan(2);
		expect(disk.calls).toEqual(writes.flatMap((write) => [write, "sync"]));
		const sizes = writes.map((write) => Number(write.split(" ")[1]));
		for (const size of sizes.slice(0, -1)) expect(size).toBe(MB);
		expect(sizes.reduce((sum, size) => sum + size, 0)).toBe(
			statSync(copyOf("2026-02")).size,
		);
	});

	it("lets the commands go on while the disk holds the copy", async () => {
		const { store, session } = bigCareer();
		const { reached, release } = holdTheDisk(0);
		const atFebruary = save(store, session, "2026-02-01");
		let copied = false;
		const copying = store.backedUp().then(() => {
			copied = true;
		});
		await untilHeld(reached, copying);

		// The copy waits for the disk; the commands do not wait for it.
		const later = save(
			store,
			save(store, atFebruary, "2026-02-02"),
			"2026-02-03",
		);
		expect(store.load().position).toBe(later.position);
		expect(copied).toBe(false);

		release();
		await copying;
		store.close();
		// The worker took its snapshot before the disk was held, and so before
		// the later saves: the copy is the career as the month's save left it.
		const position = peek(copyOf("2026-02"), (db) =>
			db.prepare("SELECT position FROM state").get(),
		);
		expect(position).toEqual({ position: atFebruary.position });
		expect(storedFacts(copyOf("2026-02"))).toHaveLength(atFebruary.position);
	});

	// #1477: day 2's save can begin before the worker has even started. It
	// waits for the pin, so the copy is the career as day 1 left it.
	it("pins day 1 before day 2 is saved, however late the worker starts", async () => {
		const { store, session } = bigCareer();
		disk.holdWorker = true;
		const february = save(store, session, "2026-02-01");
		expect(disk.workerStarted).toBe(false);
		try {
			using wait = waitForPin(() => disk.startWorker());
			save(store, february, "2026-02-02");
			expect(wait).toHaveBeenCalledOnce();
		} finally {
			// Without the wait, the worker starts only now, after day 2.
			disk.startWorker();
			await Promise.all([store.backedUp(), disk.workerExit]);
			store.close();
		}
		expect(storedFacts(copyOf("2026-02"))).toHaveLength(february.position);
	});

	it("releases a second month's WAL reader while the first copy still writes", async () => {
		const { store, session } = bigCareer();
		const { reached, release } = holdTheDisk(0);
		const february = save(store, session, "2026-02-01");
		await untilHeld(reached, store.backedUp());
		const snapshot = deferred();
		disk.snapshotRead = snapshot;
		const march = save(store, february, "2026-03-01");
		// Day 2 of March waits for its pin however loaded the CPU is.
		using _ = waitForPin();
		try {
			expect(disk.snapshotStarted).toBe(true);
			save(store, march, "2026-03-02");
			await snapshot.promise;
			const db = new DatabaseSync(join(folder(), "c1.sqlite"));
			try {
				expect(db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get()).toEqual(
					expect.objectContaining({ busy: 0 }),
				);
			} finally {
				db.close();
			}
			expect(existsSync(copyOf("2026-03"))).toBe(false);
		} finally {
			release();
			await store.backedUp();
			store.close();
		}
		expect(storedFacts(copyOf("2026-03"))).toHaveLength(march.position);
	});

	it("continues the next save and drops the copy when waiting for the pin times out", async () => {
		const errors: unknown[] = [];
		const { store, session } = bigCareer((error) => errors.push(error));
		disk.snapshotFails = new Error("worker exited without taking a snapshot");
		const february = save(store, session, "2026-02-01");
		const wait = vi.spyOn(Atomics, "wait").mockReturnValue("timed-out");
		try {
			const next = save(store, february, "2026-02-02");
			expect(wait).toHaveBeenCalledOnce();
			expect(store.load().position).toBe(next.position);
		} finally {
			wait.mockRestore();
		}
		await store.backedUp();
		expect(existsSync(copyOf("2026-02"))).toBe(false);
		expect(errors).toEqual([
			expect.objectContaining({ code: "ERR_SQLITE_ERROR", errcode: 5 }),
		]);
		expect(store.copyStatus()).toEqual({ copying: false, failed: null });
		store.close();
	});

	// #975: a process killed in the middle of a copy leaves a half-written
	// temporary, which no listing reads and the next start removes.
	it("leaves the career and no copy when the process dies half way", async () => {
		const { store, session } = bigCareer();
		const { reached, release } = holdTheDisk(1);
		const atFebruary = save(store, session, "2026-02-01");
		const copying = store.backedUp();
		await untilHeld(reached, copying);
		const killed = join(root(), "killed");
		cpSync(folder(), killed, {
			recursive: true,
			filter: (source) => !source.endsWith("-shm"),
		});
		release();
		await copying;
		store.close();

		const library = careerLibrary(killed);
		expect(readdirSync(join(killed, "backups", "c1"))).toEqual([
			expect.stringMatching(/^\.month-2026-02\.sqlite\.[0-9a-f]{16}\.tmp$/),
		]);
		expect(library.backups("c1")).toEqual([]);
		library.removeLeftovers();
		expect(readdirSync(join(killed, "backups", "c1"))).toEqual([]);
		const reopened = library.open("c1");
		expect(reopened.load().position).toBe(atFebruary.position);
		reopened.close();
	});

	it("prevents a late worker reading the reopened career (#1574)", async () => {
		const errors: unknown[] = [];
		const { store, session } = bigCareer((error) => errors.push(error));
		disk.holdWorker = true;
		const crossing = save(store, session, "2026-02-01");
		store.close();
		const reopened = careerLibrary(folder()).open("c1");
		try {
			expect(reopened.load().position).toBe(crossing.position);
			disk.startWorker();
			await store.backedUp();
			expect(disk.snapshotTaken).toBe(false);
			expect(errors).toEqual([]);
		} finally {
			reopened.close();
		}
	});

	it("reopens in the same library without waiting on a cancelled pin (#1574)", async () => {
		const errors: unknown[] = [];
		const { careers, store, session } = bigCareer((error) =>
			errors.push(error),
		);
		disk.holdWorker = true;
		save(store, session, "2026-02-01");
		store.close();
		using wait = vi.spyOn(Atomics, "wait").mockReturnValue("timed-out");
		careers.open("c1").close();
		disk.startWorker();
		await Promise.all([store.backedUp(), disk.workerExit]);
		expect(errors).toEqual([]);
		expect(wait).not.toHaveBeenCalled();
	});

	it("reports a publishing copy dropped on worker startup timeout (#1574)", async () => {
		const errors: unknown[] = [];
		const { store, session } = bigCareer((error) => errors.push(error));
		disk.holdWorker = true;
		save(store, session, "2026-02-01");
		// Let the publication queue take the copy before closing.
		await Promise.resolve();
		using wait = vi.spyOn(Atomics, "wait").mockReturnValue("timed-out");
		store.close();
		// A worker that never starts cannot send a message or an exit event.
		await new Promise<void>((resolve) => setImmediate(resolve));
		expect(wait).toHaveBeenCalledOnce();
		expect(errors).toEqual([
			expect.objectContaining({ code: "ERR_SQLITE_ERROR", errcode: 5 }),
		]);
		expect(store.copyStatus()).toEqual({ copying: false, failed: null });
		expect(existsSync(copyOf("2026-02"))).toBe(false);
	});

	it.each([false, true])(
		"reopens after the closing checkpoint with reader timeout %s (#1574)",
		async (timeout) => {
			const { store, session } = bigCareer();
			Atomics.store(disk.reader, 0, 1);
			const crossing = save(store, session, "2026-02-01");
			const release = () => {
				Atomics.store(disk.reader, 0, 3);
				Atomics.notify(disk.reader, 0);
			};
			try {
				Atomics.wait(disk.reader, 0, 1, HANG_GUARD);
				expect(Atomics.load(disk.reader, 0)).toBe(2);
				using wait = timeout
					? vi.spyOn(Atomics, "wait").mockReturnValue("timed-out")
					: waitForPin(release);
				store.close();
				expect(wait).toHaveBeenCalledWith(
					expect.anything(),
					1,
					1,
					LOCK_TIMEOUT,
				);
				expect(existsSync(join(folder(), "c1.sqlite-wal"))).toBe(timeout);
				const reopened = careerLibrary(folder()).open("c1");
				try {
					expect(reopened.load().position).toBe(crossing.position);
				} finally {
					reopened.close();
				}
			} finally {
				release();
				await store.backedUp();
			}
		},
	);

	it("keeps a live temporary through a host restart (#1574)", async () => {
		const errors: unknown[] = [];
		const { store, session } = bigCareer((error) => errors.push(error));
		const { reached, release } = holdTheDisk(1);
		const crossing = save(store, session, "2026-02-01");
		await untilHeld(reached, store.backedUp());
		store.close();
		try {
			const restarted = careerLibrary(folder());
			restarted.removeLeftovers();
			restarted.open("c1").close();
		} finally {
			release();
			await store.backedUp();
		}
		expect(errors).toEqual([]);
		expect(readdirSync(join(folder(), "backups", "c1"))).toEqual([
			"month-2026-02.sqlite",
		]);
		expect(storedFacts(copyOf("2026-02"))).toHaveLength(crossing.position);
	});

	it("B6: deleting a career leaves no copy that was still being written", async () => {
		const errors: unknown[] = [];
		const { careers, store, session } = bigCareer((error) =>
			errors.push(error),
		);
		const { reached, release } = holdTheDisk(0);
		save(store, session, "2026-02-01");
		const copying = store.backedUp();
		await untilHeld(reached, copying);
		store.close();

		const copied = copying.then(() => "copied");
		const removed = careers.remove("c1").then(() => "removed");
		release();
		const first = await Promise.race([copied, removed]);
		await Promise.all([copied, removed]);
		expect(first).toBe("copied");
		expect(errors).toEqual([]);
		expect(existsSync(join(folder(), "backups", "c1"))).toBe(false);
		expect(careers.list()).toEqual([]);
	});

	it("finishes the copy of a career closed while the disk holds it", async () => {
		const errors: unknown[] = [];
		const { store, session } = bigCareer((error) => errors.push(error));
		const { reached, release } = holdTheDisk(0);
		const atFebruary = save(store, session, "2026-02-01");
		const copying = store.backedUp();
		await untilHeld(reached, copying);
		store.close();

		release();
		await copying;
		expect(errors).toEqual([]);
		expect(storedFacts(copyOf("2026-02"))).toHaveLength(atFebruary.position);
		const reopened = careerLibrary(folder()).open("c1");
		expect(reopened.load().position).toBe(atFebruary.position);
		reopened.close();
	});

	it.each(["remove", "restore"] as const)(
		"waits for a copy from before reopening the career to %s it",
		async (action) => {
			const { careers, store, session } = bigCareer();
			const { reached, release } = holdTheDisk(0);
			const crossing = save(store, session, "2026-02-01");
			const copying = store.backedUp();
			await untilHeld(reached, copying);
			store.close();
			const reopened = careers.open("c1");
			save(reopened, crossing, "2026-02-02");
			reopened.close();

			const operation = vi.fn();
			const result = (
				action === "remove"
					? careers.remove("c1")
					: careers.restore("c1", "month-2026-02")
			).then(
				() => operation("completed"),
				(error: unknown) => operation(error),
			);
			try {
				// Drain any immediate operation before releasing the disk.
				await new Promise<void>((resolve) => setImmediate(resolve));
				expect(operation).not.toHaveBeenCalled();
			} finally {
				release();
				await Promise.all([copying, result]);
			}
			expect(operation).toHaveBeenCalledExactlyOnceWith("completed");
			if (action === "remove") {
				expect(existsSync(join(folder(), "c1.sqlite"))).toBe(false);
				expect(existsSync(copyOf("2026-02"))).toBe(false);
			} else {
				expect(storedFacts(join(folder(), "c1.sqlite"))).toHaveLength(
					crossing.position,
				);
			}
		},
	);

	it("reports a disk error from a copy still writing after close", async () => {
		const errors: unknown[] = [];
		const { store, session } = bigCareer((error) => errors.push(error));
		const failure = Object.assign(new Error("disk full"), { code: "ENOSPC" });
		const writing = deferred();
		const reached = deferred();
		disk.gate = writing.promise;
		disk.reached = reached.resolve;
		save(store, session, "2026-02-01");
		const copying = store.backedUp();
		await untilHeld(reached.promise, copying);
		store.close();
		writing.reject(failure);
		await copying;
		expect(errors).toEqual([failure]);
		expect(store.copyStatus()).toEqual({ copying: false, failed: null });
	});

	// A career another connection holds locked past the worker's wait fails
	// its copy with SQLITE_BUSY, as any error of the worker does: the copy is
	// reported, no temporary stays, and the next month copies again.
	it("reports a snapshot that fails, leaves no temporary and copies next month", async () => {
		const errors: unknown[] = [];
		const { store, session } = bigCareer((error) => errors.push(error));
		const busy = Object.assign(new Error("database is locked"), {
			code: "ERR_SQLITE_ERROR",
			errcode: 5,
		});
		disk.snapshotFails = busy;
		const atFebruary = save(store, session, "2026-02-01");
		await store.backedUp();
		expect(errors).toEqual([busy]);
		expect(existsSync(join(folder(), "backups", "c1"))).toBe(false);
		expect(store.load().position).toBe(atFebruary.position);

		disk.snapshotFails = undefined;
		save(store, atFebruary, "2026-03-01");
		await store.backedUp();
		store.close();
		expect(readdirSync(join(folder(), "backups", "c1"))).toEqual([
			"month-2026-03.sqlite",
		]);
	});
});

describe("a library that its tests or its core tear down (#1429)", () => {
	it("settles once the copy a closed career was still writing is on the disk", async () => {
		const { careers, store, session } = bigCareer();
		const { reached, release } = holdTheDisk(1);
		const february = save(store, session, "2026-02-01");
		await untilHeld(reached, store.backedUp());
		// Closing skips the copies still queued; the one writing goes on.
		store.close();
		let settled = false;
		const waiting = careers.settled().then(() => {
			settled = true;
		});
		await Promise.resolve();
		expect(settled).toBe(false);
		release();
		await waiting;
		expect(storedFacts(copyOf("2026-02"))).toHaveLength(february.position);
	});
});
