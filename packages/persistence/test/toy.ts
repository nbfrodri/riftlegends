import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync } from "node:zlib";
import {
	CONTRACT_VERSION,
	defineCommands,
	defineQueries,
} from "@rift-legends/contracts";
import {
	createDispatcher,
	openSession,
	type Session,
	SIM_VERSION,
} from "@rift-legends/core";
import { afterEach } from "vitest";
import { z } from "zod";
import {
	type CareerMeta,
	createCareer,
	openCareer,
	recordOf,
	type Snapshot,
} from "../index";
import { readProjections } from "../projection-reads";
import { snapshot as readSnapshot } from "../snapshot";

/** Materializes a snapshot for tests that inspect its contents. */
export const snapshotTo = async (career: string, copy: string) =>
	writeFile(copy, (await readSnapshot(career)).bytes);

/** A toy career: a counter and the day of the game it has reached. */
export type Toy = { total: number; day: number };

const catalogs = {
	commands: defineCommands({
		"toy.add": z.strictObject({ n: z.int() }),
		"toy.emit": z.strictObject({
			facts: z.array(z.record(z.string(), z.unknown())),
		}),
		"toy.halve": z.strictObject({}),
	}),
	// A catalog needs a kind; the career tests send no queries.
	queries: defineQueries({ "toy.total": z.strictObject({}) }),
};

interface ToyViews {
	"toy.total": { total: number };
}

export const toy = createDispatcher<Toy, ToyViews>()(catalogs, {
	commands: {
		"toy.add": (state, { n }) =>
			n > 0
				? {
						ok: true,
						state: { total: state.total + n, day: state.day + 1 },
						facts: [
							{ type: "toy.added", n, total: state.total + n },
							{ type: "toy.dayEnded", day: state.day + 1 },
						],
					}
				: { ok: false, error: { code: "invalid-command", params: { n } } },
		// Emits the given facts as they are: for checking the stored bytes.
		"toy.emit": (state, { facts }) => ({
			ok: true,
			state,
			facts: facts.map(({ position: _, ...fact }) => ({
				type: "toy.x",
				...fact,
			})),
		}),
		// Halves the total, which emits a fraction when the total is odd.
		"toy.halve": (state) => ({
			ok: true,
			state,
			facts: [{ type: "toy.halved", total: state.total / 2 }],
		}),
	},
	queries: { "toy.total": (state) => ({ total: state.total }) },
});

const start = (): Session<Toy> => openSession(1, { total: 0, day: 0 });

type Command = Parameters<typeof toy.handle>[1];

// The tests skip the parse that the host does, so they assert the type.
const command = (
	session: Session<Toy>,
	kind: Command["kind"],
	payload: object,
) =>
	({
		v: CONTRACT_VERSION,
		kind,
		sessionId: session.id,
		expectedPosition: session.position,
		payload,
	}) as Command;

export const add = (
	session: Session<Toy>,
	n: number,
	at = session.position,
) => ({
	...command(session, "toy.add", { n }),
	expectedPosition: at,
});

export const emit = (session: Session<Toy>, facts: readonly object[]) =>
	command(session, "toy.emit", { facts });

export const halve = (session: Session<Toy>) =>
	command(session, "toy.halve", {});

export const snapshot: Snapshot<Toy> = (state) => ({
	state: JSON.stringify(state),
	gameDate: `2026-01-${String(state.day + 1).padStart(2, "0")}`,
});

export const meta: CareerMeta = {
	gameVersion: "0.1.0",
	contentVersion: 64769372,
	// This build's rules: opening it upgrades nothing (#808 copies before that).
	simVersion: SIM_VERSION,
};

/** The content copy as its module serializes it, keys in their own order. */
export const content = '{"teams":[{"id":"t1","name":"Forge"}],"season":2026}';

/** What the career manager shows of the toy career (plan 28). */
export const label = {
	name: "Forge 2026",
	ironman: false,
	team: "t1",
	contentLabel: "real",
};

/** A career's first command and what its file starts with. */
export const firstCareer = (
	first: (session: Session<Toy>) => Command = (session) => add(session, 1),
) => {
	const { session } = toy.handle(start(), first(start()));
	return {
		session,
		career: { meta, content, record: recordOf(session, snapshot) },
	};
};

/** Creates a career from its first command, as `career.create` will. */
export const created = (
	path: string,
	first?: (session: Session<Toy>) => Command,
) => {
	const { session, career } = firstCareer(first);
	return { store: createCareer(path, career), session };
};

/** Reads the file through its own connection, as another process would. */
/**
 * Reads a file without changing it. Not `readOnly`: in WAL a read-only
 * connection cannot remove the `-wal` and `-shm` it creates.
 */
export const peek = <T>(path: string, read: (db: DatabaseSync) => T): T => {
	const bytes = readFileSync(path);
	if (isGzip(bytes)) return peekPacked(bytes, read);
	const db = new DatabaseSync(path);
	try {
		db.exec("PRAGMA query_only = ON");
		return read(db);
	} finally {
		db.exec("PRAGMA query_only = OFF");
		db.close();
	}
};

const isGzip = (bytes: Uint8Array) => bytes[0] === 0x1f && bytes[1] === 0x8b;

/** As `peek`, for a compressed copy of a career (#1452). */
const peekPacked = <T>(bytes: Uint8Array, read: (db: DatabaseSync) => T): T => {
	const dir = mkdtempSync(join(tempRoot(), "rift-peek-"));
	try {
		const plain = join(dir, "copy.sqlite");
		writeFileSync(plain, gunzipSync(bytes));
		return peek(plain, read);
	} finally {
		rmSync(dir, { recursive: true });
	}
};

/** Makes a compressed copy one as the builds before #1452 wrote them. */
export const unpackInPlace = (path: string) =>
	writeFileSync(path, gunzipSync(readFileSync(path)));

/** Catches what `write` throws. */
export const thrown = (write: () => void) => {
	try {
		write();
	} catch (error) {
		return error;
	}
	throw new Error("nothing was thrown");
};

/** What SQLite throws in `dir` when a file cannot grow, as with a full disk. */
export function fullDiskError(dir: string) {
	const db = new DatabaseSync(join(dir, "full.sqlite"));
	try {
		db.exec("CREATE TABLE t (x TEXT)");
		db.exec("PRAGMA max_page_count = 3");
		return thrown(() => {
			for (;;) db.prepare("INSERT INTO t VALUES (?)").run("x".repeat(4096));
		});
	} finally {
		db.close();
	}
}

export const storedFacts = (path: string) =>
	peek(path, (db) =>
		db
			.prepare("SELECT position, type, fact FROM facts ORDER BY position")
			.all(),
	) as { position: number; type: string; fact: string }[];

/**
 * Where the tests' folders go (#1207). A career write waits for fsync, which
 * on a shared runner's disk can take seconds, and no test checks what fsync
 * leaves on a real disk: where Linux has /dev/shm (memory), they go there.
 * The benches time the disk, so they keep the system's temporary folder.
 */
export const tempRoot = ({
	shm = existsSync("/dev/shm"),
	disk = false,
}: {
	shm?: boolean;
	disk?: boolean;
} = {}) => (shm && !disk ? "/dev/shm" : tmpdir());

/** A fresh directory per test, removed after it; `disk` as in `tempRoot`. */
export const tempDir = ({ disk = false } = {}): (() => string) => {
	let dir: string | undefined;
	afterEach(async () => {
		// On Windows a copy dropped by a close holds its file until the event
		// loop runs again: the retries must not block it, as `rmSync` does.
		if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 10 });
		dir = undefined;
	});
	return () => {
		dir ??= mkdtempSync(join(tempRoot({ disk }), "rift-persistence-"));
		return dir;
	};
};

/**
 * Writes the frozen career of a SQL file (`fixtures/<name>`) to `path`. The
 * files of the old schemas insert row by row outside a transaction, and each
 * insert would wait for the disk (2 s of the 5 s of a test on Windows), so the
 * file is written without syncing: it is closed before anything reads it.
 */
export const writeFrozen = (path: string, name: string): string => {
	const db = new DatabaseSync(path);
	db.exec("PRAGMA synchronous = OFF");
	db.exec(readFileSync(join(import.meta.dirname, "fixtures", name), "utf8"));
	db.close();
	return path;
};

/** What the career's projections read, opening its file. */
export const projections = (path: string) => {
	const store = openCareer(path);
	try {
		return peek(path, readProjections);
	} finally {
		store.close();
	}
};
