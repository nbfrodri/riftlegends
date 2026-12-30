import { randomBytes } from "node:crypto";
import { cpSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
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
// thread and writes it compressed (#1452), each MB synced before the next, so a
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
	/** The bytes each worker gave, held weakly: what is let go is collected. */
	snapshots: [] as WeakRef<Uint8Array>[],
	reader: new Int32Array(new SharedArrayBuffer(4)),
	/** Where `reader` stops the worker: after its first read, or once pinned. */
	stopAt: "pinned" as "read" | "pinned",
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
				const stop = () => {
					Atomics.store(gate, 0, 2);
					Atomics.notify(gate, 0);
					Atomics.wait(gate, 0, 2, ${HANG_GUARD});
				};
				const { prepare, serialize } = proto;
				if (${disk.stopAt === "pinned"}) proto.serialize = function () {
					stop();
					return serialize.call(this);
				};
				else proto.prepare = function (sql) {
					const statement = prepare.call(this, sql);
					if (!sql.includes("FROM meta")) return statement;
					return { get: () => {
						const row = statement.get();
						stop();
						return row;
					} };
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
				worker.on("message", () => {
					disk.snapshotTaken = true;
				});
				for (const event of ["message", "error", "exit"])
					worker.on(event, (value: unknown) => held.emit(event, value));
			};
			return held;
		}
		if (!error) {
			const worker = new threads.Worker(...args);
			worker.once("message", ({ bytes }: { bytes: Uint8Array }) => {
				disk.snapshots.push(new WeakRef(bytes));
			});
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
	disk.snapshots = [];
	Atomics.store(disk.reader, 0, 0);
	disk.stopAt = "pinned";
});

setFlagsFromString("--expose-gc");
const gc: () => void = runInNewContext("gc");

/** How many of the snapshots the workers gave are still in memory. */
const heldSnapshots = () => {
	gc();
	return disk.snapshots.filter((bytes) => bytes.deref() !== undefined).length;
};

const MB = 1024 * 1024;
const root = tempDir();
const folder = () => join(root(), "careers");
const copyOf = (month: string) =>
	join(folder(), "backups", "c1", `month-${month}.sqlite`);

/** A career of a few MB, so its copy takes several writes. */
const bigCareer = (onCopyError?: (error: unknown) => void) => {
	// Text that gzip folds little: base64 takes 4 bytes for each 3 (#1452).
	const { session, career } = firstCareer((first) =>
		emit(
			first,
			Array.from({ length: 350 }, () => ({
				type: "toy.x",
				text: randomBytes(7_500).toString("base64"),
			})),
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

/** Saves while the month's worker has not pinned its read in time. */
const missPin = (store: CareerFile, from: Session<Toy>, gameDate: string) => {
	using wait = vi.spyOn(Atomics, "wait").mockReturnValue("timed-out");
	const next = save(store, from, gameDate);
	expect(wait).toHaveBeenCalledOnce();
	return next;
};

describe("the monthly copy on the disk (#1200)", () => {
	it("syncs each MB it writes before the next", async () => {
		const { store, session } = bigCareer();
		save(store, session, "2026-02-01");
		await store.backedUp();
		store.close();

		// Between two syncs there is a MB and what is left of its last write.
		const between = disk.calls
			.join()
			.split("sync")
			.map((calls) =>
				[...calls.matchAll(/\d+/g)].reduce((sum, [n]) => sum + Number(n), 0),
			);
		expect(between.length).toBeGreaterThan(2);
		for (const size of between) expect(size).toBeLessThan(1.5 * MB);
		expect(between.reduce((sum, size) => sum + size, 0)).toBe(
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

	/** Crosses a month and waits until the copy's worker gives its bytes. */
	const crossed = async (
		store: CareerFile,
		session: Session<Toy>,
		gameDate: string,
	) => {
		const snapshot = deferred();
		disk.snapshotRead = snapshot;
		const next = save(store, session, gameDate);
		await snapshot.promise;
		// Its promise would keep the bytes in memory.
		disk.snapshotRead = undefined;
		return next;
	};

	// #1837: with a disk that never catches up, each month left one more whole
	// career in memory. Besides the copy being written, only the last month's
	// waits: it takes the place of the one before it.
	it("keeps one snapshot waiting, the last month's, while the disk holds a copy", async () => {
		const errors: unknown[] = [];
		const { store, session } = bigCareer((error) => errors.push(error));
		let next = session;
		for (const month of ["2025-11", "2025-12"]) {
			next = await crossed(store, next, `${month}-01`);
			await store.backedUp();
		}
		disk.snapshots = [];
		disk.calls = [];
		const { reached, release } = holdTheDisk(0);
		const january = await crossed(store, next, "2026-01-01");
		await untilHeld(reached, store.backedUp());
		next = january;
		for (const month of ["02", "03", "04", "05"])
			next = await crossed(store, next, `2026-${month}-01`);
		try {
			expect(disk.snapshots).toHaveLength(5);
			// The one being written and the one that waits.
			await vi.waitFor(() => expect(heldSnapshots()).toBe(2), {
				timeout: HANG_GUARD,
			});
			expect(store.copyStatus()).toEqual({ copying: true, failed: null });
		} finally {
			release();
			await store.backedUp();
			store.close();
		}
		expect(errors).toEqual([]);
		expect(store.copyStatus()).toEqual({ copying: false, failed: null });
		expect(readdirSync(join(folder(), "backups", "c1")).sort()).toEqual([
			"month-2025-12.sqlite",
			"month-2026-01.sqlite",
			"month-2026-05.sqlite",
		]);
		expect(storedFacts(copyOf("2026-01"))).toHaveLength(january.position);
		expect(storedFacts(copyOf("2026-05"))).toHaveLength(next.position);
	}, 60_000);

	// The copy of a closed session goes on, and the next one's waits for it.
	it("keeps one snapshot waiting across sessions, and none once closed", async () => {
		const { careers, store, session } = bigCareer();
		const { reached, release } = holdTheDisk(0);
		let next = await crossed(store, session, "2026-02-01");
		await untilHeld(reached, store.backedUp());
		next = await crossed(store, next, "2026-03-01");
		const held = (snapshots: number) =>
			vi.waitFor(() => expect(heldSnapshots()).toBe(snapshots), {
				timeout: HANG_GUARD,
			});
		try {
			store.close();
			await held(1);
			const reopened = careers.open("c1");
			for (const month of ["04", "05", "06"])
				next = await crossed(reopened, next, `2026-${month}-01`);
			await held(2);
			reopened.close();
			await held(1);
			expect(disk.snapshots).toHaveLength(5);
		} finally {
			release();
			await careers.settled();
		}
		expect(readdirSync(join(folder(), "backups", "c1"))).toEqual([
			"month-2026-02.sqlite",
		]);
	}, 60_000);

	it("tells why the last month's copy failed after others were skipped (#1367)", async () => {
		const errors: unknown[] = [];
		const { store, session } = bigCareer((error) => errors.push(error));
		const { reached, release } = holdTheDisk(0);
		const january = await crossed(store, session, "2026-02-01");
		await untilHeld(reached, store.backedUp());
		const march = await crossed(store, january, "2026-03-01");
		const full = Object.assign(new Error("disk full"), { code: "ENOSPC" });
		disk.snapshotFails = full;
		save(store, march, "2026-04-01");
		release();
		await store.backedUp();
		expect(errors).toEqual([full]);
		expect(store.copyStatus()).toEqual({ copying: false, failed: "disk-full" });
		store.close();
		expect(readdirSync(join(folder(), "backups", "c1"))).toEqual([
			"month-2026-02.sqlite",
		]);
	});

	// Windows cannot delete a career a worker still reads.
	it("settles only once the worker of a skipped month has let go of the career", async () => {
		const { store, session } = bigCareer();
		const { reached, release } = holdTheDisk(0);
		const february = await crossed(store, session, "2026-02-01");
		await untilHeld(reached, store.backedUp());
		// March's worker reads the career and stays there.
		Atomics.store(disk.reader, 0, 1);
		const march = save(store, february, "2026-03-01");
		Atomics.wait(disk.reader, 0, 1, HANG_GUARD);
		const april = save(store, march, "2026-04-01");
		let settled = false;
		release();
		const waiting = store.backedUp().then(() => {
			settled = true;
		});
		await vi.waitFor(() => expect(existsSync(copyOf("2026-04"))).toBe(true), {
			timeout: HANG_GUARD,
		});
		expect(settled).toBe(false);
		Atomics.store(disk.reader, 0, 3);
		Atomics.notify(disk.reader, 0);
		await waiting;
		store.close();
		expect(existsSync(copyOf("2026-03"))).toBe(false);
		expect(storedFacts(copyOf("2026-04"))).toHaveLength(april.position);
	});

	it("continues the next save and reports why the worker failed when the pin times out", async () => {
		const errors: unknown[] = [];
		const { store, session } = bigCareer((error) => errors.push(error));
		const failure = new Error("worker exited without taking a snapshot");
		disk.snapshotFails = failure;
		const february = save(store, session, "2026-02-01");
		const next = missPin(store, february, "2026-02-02");
		expect(store.load().position).toBe(next.position);
		await store.backedUp();
		expect(existsSync(copyOf("2026-02"))).toBe(false);
		expect(errors).toEqual([failure]);
		expect(store.copyStatus()).toEqual({ copying: false, failed: null });
		store.close();
	});

	describe("a worker that starts after the next save gave up on it (#2199)", () => {
		/** February is reached and its worker has not started two saves later. */
		const late = () => {
			const errors: unknown[] = [];
			const career = bigCareer((error) => errors.push(error));
			disk.holdWorker = true;
			const february = save(career.store, career.session, "2026-02-01");
			const second = missPin(career.store, february, "2026-02-02");
			return { ...career, errors, second };
		};

		it("copies the month as the last save left it, and no other save waits", async () => {
			const { store, second, errors } = late();
			using wait = vi.spyOn(Atomics, "wait");
			const third = save(store, second, "2026-02-03");
			expect(wait).not.toHaveBeenCalled();
			expect(store.copyStatus()).toEqual({ copying: true, failed: null });
			disk.startWorker();
			await store.backedUp();
			store.close();
			expect(errors).toEqual([]);
			expect(storedFacts(copyOf("2026-02"))).toHaveLength(third.position);
		});

		it("never copies the next month under its name", async () => {
			const { store, second, errors } = late();
			const startFebruary = disk.startWorker;
			disk.holdWorker = false;
			const march = save(store, second, "2026-03-01");
			startFebruary();
			await store.backedUp();
			store.close();
			expect(readdirSync(join(folder(), "backups", "c1"))).toEqual([
				"month-2026-03.sqlite",
			]);
			expect(storedFacts(copyOf("2026-03"))).toHaveLength(march.position);
			// The log says that February has no copy.
			expect(errors).toEqual([
				expect.objectContaining({ code: "ERR_SQLITE_ERROR", errcode: 5 }),
			]);
		});

		it.each(["reopen", "remove"] as const)(
			"reads nothing once the career closes, to %s it",
			async (action) => {
				const { careers, store, second } = late();
				{
					// The close gives up on a worker that has not started.
					using _ = vi.spyOn(Atomics, "wait").mockReturnValue("timed-out");
					store.close();
				}
				if (action === "remove") {
					await careers.remove("c1");
					disk.startWorker();
					await disk.workerExit;
					expect(careers.list()).toEqual([]);
				} else {
					const reopened = careers.open("c1");
					save(reopened, second, "2026-02-03");
					disk.startWorker();
					await disk.workerExit;
					await reopened.backedUp();
					reopened.close();
				}
				expect(disk.snapshotTaken).toBe(false);
				expect(existsSync(join(folder(), "backups", "c1"))).toBe(false);
			},
		);
	});

	describe("a worker stopped between its first read and its pin (#2199)", () => {
		const release = () => {
			Atomics.store(disk.reader, 0, 3);
			Atomics.notify(disk.reader, 0);
		};
		const timedOut = expect.objectContaining({
			code: "ERR_SQLITE_ERROR",
			errcode: 5,
		});
		/** The worker has read February's first save, but not pinned it. */
		const stopped = () => {
			const errors: unknown[] = [];
			const career = bigCareer((error) => errors.push(error));
			disk.stopAt = "read";
			Atomics.store(disk.reader, 0, 1);
			const february = save(career.store, career.session, "2026-02-01");
			Atomics.wait(disk.reader, 0, 1, HANG_GUARD);
			expect(Atomics.load(disk.reader, 0)).toBe(2);
			return { ...career, errors, february };
		};

		it("copies what it read when another save of the month goes ahead", async () => {
			const { store, february, errors } = stopped();
			missPin(store, february, "2026-02-02");
			release();
			await store.backedUp();
			store.close();
			expect(errors).toEqual([]);
			expect(storedFacts(copyOf("2026-02"))).toHaveLength(february.position);
		});

		it("gives no copy when the next month's save goes ahead", async () => {
			const { store, february, errors } = stopped();
			const march = missPin(store, february, "2026-03-01");
			release();
			await store.backedUp();
			store.close();
			expect(errors).toEqual([timedOut]);
			expect(readdirSync(join(folder(), "backups", "c1"))).toEqual([
				"month-2026-03.sqlite",
			]);
			expect(storedFacts(copyOf("2026-03"))).toHaveLength(march.position);
		});

		it("gives no copy when the close gives up on it", async () => {
			const { store, february, errors } = stopped();
			missPin(store, february, "2026-02-02");
			{
				using _ = vi.spyOn(Atomics, "wait").mockReturnValue("timed-out");
				store.close();
			}
			release();
			await store.backedUp();
			expect(errors).toEqual([timedOut]);
			expect(existsSync(copyOf("2026-02"))).toBe(false);
		});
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
		expect(await library.backups("c1")).toEqual([]);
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
