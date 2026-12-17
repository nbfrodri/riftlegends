import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	realpathSync,
	rmSync,
	type Stats,
	statSync,
} from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import {
	type CareerBackup,
	type CareerCopyStatus,
	type CareerEntry,
	type CareerLabel,
	type CoreError,
	careerId,
} from "@rift-legends/contracts";
import { SIM_VERSION } from "@rift-legends/core";
import { claimTemporary, finish } from "./atomic";
import {
	copiesIn,
	monthlyCopies,
	passes,
	restoreCopy,
	safetyCopy,
} from "./backups";
import { isLocked, saveFailure } from "./failure";
import {
	finishDelete,
	markDeleted,
	removeLeftovers,
	unmarkDeleted,
} from "./leftovers";
import { inspect, readCareer, readMeta, setMeta } from "./meta";
import { LOCK_TIMEOUT, pinCopy } from "./snapshot";
import {
	type CareerMeta,
	type CareerStore,
	CareerUnreadable,
	type CommandRecord,
	createCareer,
	openCareer,
	storeOf,
} from "./store";
import {
	checkImport,
	copyImport,
	exportCareer,
	forgetProjections,
	MAX_IMPORT_BYTES,
	uniqueName,
	unpackImport,
} from "./transfer";

// The career library (plan 28, #804): the careers of one folder, each in
// `<id>.sqlite`. It lists them reading only their meta, creates a career
// without leaving half a file, checks a career before opening it and deletes
// a career with its journals and its backups (#808 writes them, in
// `backups/<id>/`). It exports a career and imports a file (#810) and puts a
// copy in a career's place (#809). An id is only ever a file name.

type CareerFileCode =
	| "unknown-career"
	| "career-damaged"
	| "career-too-new"
	| "career-busy"
	| "career-invalid"
	| "export-failed"
	| "ironman"
	| "unknown-backup";

/** Why the library refuses a career; its code is the core error the host answers. */
export class CareerFileError extends Error {
	constructor(
		readonly code: CareerFileCode,
		readonly id: string,
		readonly params: CoreError["params"] = {},
	) {
		super(`${code}: ${id}`);
		this.name = "CareerFileError";
	}
}

/** A new career: the library stamps when it was opened. */
interface NewCareer {
	readonly meta: CareerMeta;
	readonly label: Omit<CareerLabel, "lastOpened">;
	readonly content: string;
	readonly record: CommandRecord;
}

/** An open career of the library, which copies it at each new month (B1). */
export interface CareerFile extends CareerStore {
	/** Settles when the copies started so far are written or have failed. */
	backedUp(): Promise<void>;
	/** Whether a monthly copy is being written, and why the last one failed (#1367). */
	copyStatus(): CareerCopyStatus;
}

export interface CareerLibrary {
	/** Every career of the folder, the last opened first, damaged ones last. */
	list(): CareerEntry[];
	/**
	 * Creates `<id>.sqlite` with its label and first command in one
	 * transaction, or leaves no file (#967).
	 */
	create(id: string, career: NewCareer): CareerFile;
	/**
	 * Opens a career that passes `quick_check` and stamps `last_opened`. A
	 * career this build migrates or upgrades is first copied (B2). `accept`
	 * reads it first: if it throws, the career closes with nothing written, as
	 * the host does with a career of newer rules (plan 13, P7). A career
	 * another program holds is `career-busy`, never damaged (#1549).
	 */
	open(id: string, accept?: (store: CareerStore) => void): CareerFile;
	/**
	 * Deletes a closed career: its file, its journals and its backups, once
	 * the copies it was writing are done.
	 */
	remove(id: string): Promise<void>;
	/**
	 * The copies of a career it may restore, the last written first (B4). An
	 * ironman career has none, unless `accept` finds it damaged: then its last
	 * valid one (B5). A career another program holds is `career-busy`.
	 */
	backups(id: string, accept?: (store: CareerStore) => void): CareerBackup[];
	/**
	 * Puts a copy of `backups` in the place of a closed career, once the
	 * copies it was writing are done and `accept` has read the staged copy.
	 * The career becomes the safety copy, so
	 * restoring `safety` undoes it; a damaged career cannot be kept.
	 */
	restore(
		id: string,
		copy: string,
		accept?: (store: CareerStore) => void,
	): Promise<void>;
	/** Writes a consistent copy of a career to `to`, a path main chose (X1). */
	export(id: string, to: string): Promise<void>;
	/**
	 * Makes the user's file `from` the career `id`, or leaves no file (X2). It
	 * reads a copy, which must be a career this build knows, and migrates it.
	 * The career keeps its name, numbered if another career has it (X3), and
	 * `accept` reads it before it joins the folder: if it throws, nothing stays.
	 */
	import(
		id: string,
		from: string,
		options?: {
			accept?: (store: CareerStore) => void;
			/** The largest file it reads; 1 GB by default. */
			maxBytes?: number;
		},
	): void;
	/**
	 * Deletes what a killed core left in the folder: unfinished imports,
	 * temporaries of its writes (#1164) and of exports, and the copies of a
	 * career whose file is gone (#1366). A link is never followed.
	 */
	removeLeftovers(): void;
	/**
	 * Settles when the copies its careers started are written or have failed:
	 * a closed career may still be writing one (#1429).
	 */
	settled(): Promise<void>;
}

const EXTENSION = ".sqlite";
/** The files SQLite keeps next to a career while it writes. */
const JOURNALS = ["-wal", "-shm", "-journal"] as const;

const isId = (id: string) => careerId.safeParse(id).success;

/** The real path of `path`, with case folded where the disk ignores it. */
const realPath = (path: string) => {
	const real = realpathSync(path);
	return process.platform === "win32" ? real.toLowerCase() : real;
};

/**
 * Whether `to` is in `folder` or a folder inside it, through any link. A
 * folder that does not exist yet holds no career.
 */
const isInside = (folder: string, to: string) => {
	let into: string;
	let careers: string;
	try {
		careers = realPath(folder);
		into = realPath(dirname(to));
	} catch {
		return false;
	}
	const path = relative(careers, into);
	return (
		path === "" ||
		(path !== ".." && !path.startsWith(`..${sep}`) && !/^[A-Za-z]:/.test(path))
	);
};

const sizeOf = (path: string) => (existsSync(path) ? statSync(path).size : 0);

/** Last opened first; then by id, so the order never depends on the disk. */
const byLastOpened = (a: CareerEntry, b: CareerEntry) => {
	const opened = (entry: CareerEntry) =>
		entry.status === "damaged" ? "" : entry.lastOpened;
	return (
		opened(b).localeCompare(opened(a)) ||
		(a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
	);
};

/**
 * Whether the career at `path` reads as one. A lock another connection holds
 * is not damage: the export waits for it (#1406). So a career both locked and
 * damaged passes; importing the exported file validates it.
 */
const readableOrLocked = (path: string) => {
	try {
		return readCareer(path, readMeta) !== undefined;
	} catch (error) {
		return isLocked(error);
	}
};

/** Whether `error` says the career holds rows this build does not write. */
const isDamage = (error: unknown) =>
	error instanceof CareerUnreadable ||
	(error instanceof CareerFileError && error.code === "career-invalid");

/**
 * The careers this library found damaged, each with the file it found (#1549):
 * a hint for `list`, which reads only the meta. A mark holds while the file
 * is the same one; it never authorizes a recovery.
 */
const damageMarks = () => {
	const marks = new Map<string, Pick<Stats, "size" | "mtimeMs" | "ino">>();
	return {
		mark: (id: string, path: string) => {
			const { size, mtimeMs, ino } = statSync(path);
			marks.set(id, { size, mtimeMs, ino });
		},
		clear: (id: string) => marks.delete(id),
		/** Whether `id` is marked and `file` is still the file it was found in. */
		holds: (id: string, file: Stats) => {
			const mark = marks.get(id);
			return (
				mark !== undefined &&
				mark.size === file.size &&
				mark.mtimeMs === file.mtimeMs &&
				mark.ino === file.ino
			);
		},
	};
};

/**
 * The library of the careers in `folder` (`userData/careers`). `now` is the
 * host's clock, for `last_opened`; the core never sees it. A monthly copy
 * that fails goes to `onCopyError` and the career goes on: its `copyStatus`
 * says why. An export waits `lockTimeout` ms for a lock another connection
 * holds on the career.
 */
export function careerLibrary(
	folder: string,
	now: () => Date = () => new Date(),
	onCopyError: (error: unknown) => void = (error) =>
		console.error("Could not back up the career", error),
	lockTimeout = LOCK_TIMEOUT,
): CareerLibrary {
	/** Careers this library has open: they can be neither reopened nor deleted. */
	const opened = new Set<string>();
	const damaged = damageMarks();
	/** The monthly copies each career opened here started, which outlive it. */
	const copying = new Map<string, ReturnType<typeof monthlyCopies>>();

	/** The file of `id`; an id that cannot name a file names no career. */
	const fileOf = (id: string) => {
		if (!isId(id)) throw new CareerFileError("unknown-career", id);
		return join(folder, `${id}${EXTENSION}`);
	};
	/** The copies of a valid id. */
	const backupsOf = (id: string) => join(folder, "backups", id);

	/** Runs `run`; a lock another connection holds is `career-busy`, never damage. */
	const unlessLocked = <T>(id: string, run: () => T) => {
		try {
			return run();
		} catch (error) {
			if (isLocked(error)) throw new CareerFileError("career-busy", id);
			throw error;
		}
	};

	/** As `inspect`, but a career another connection holds is `career-busy`. */
	const inspectOrBusy = <T>(
		id: string,
		path: string,
		read: (db: DatabaseSync) => T,
	) =>
		unlessLocked(id, () => {
			try {
				return readCareer(path, read);
			} catch (error) {
				if (isLocked(error)) throw error;
				return undefined;
			}
		});

	const removeFiles = (path: string) => {
		for (const journal of JOURNALS)
			rmSync(`${path}${journal}`, { force: true });
		rmSync(path, { force: true });
	};

	/** Validate the staged file before publishing it or touching safety. */
	const probeCareer = (
		part: string,
		id: string,
		{
			restoreTo,
			accept,
		}: {
			restoreTo?: string;
			accept: ((store: CareerStore) => void) | undefined;
		},
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	) => {
		const refuse = () =>
			new CareerFileError(restoreTo ? "unknown-backup" : "career-invalid", id);
		const checked = checkImport(part);
		if (checked.status === "career-too-new")
			throw new CareerFileError(checked.status, id);
		if (checked.status !== "ok") throw refuse();
		// Preserve the original schema for the pre-migration backup on open.
		const probe =
			restoreTo && checked.upgrade ? claimTemporary(restoreTo) : part;
		let store: CareerStore | undefined;
		try {
			if (probe !== part) copyFileSync(part, probe);
			if (!restoreTo) forgetProjections(part);
			store = openCareer(probe);
			accept?.(store);
			return checked.name;
		} catch (error) {
			if (saveFailure(error)) throw error;
			if (error instanceof CareerFileError && error.code === "career-too-new")
				throw error;
			// Only damage the reader finds makes a copy unknown: a lock or a
			// bug of the reader is no verdict on the copy (#1549).
			if (store && (!restoreTo || !isDamage(error))) throw error;
			throw refuse();
		} finally {
			try {
				store?.close();
			} finally {
				if (probe !== part) removeFiles(probe);
			}
		}
	};

	/** A career just opened, whose file is at the game date `gameDate`. */
	const tracked = (
		id: string,
		store: CareerStore,
		gameDate: string,
	): CareerFile => {
		opened.add(id);
		const months = monthlyCopies(
			backupsOf(id),
			() => pinCopy(fileOf(id)),
			gameDate,
			onCopyError,
			copying.get(id)?.settled(),
		);
		copying.set(id, months);
		return {
			...store,
			save: (record) => {
				months.beforeSave();
				store.save(record);
				months.saved(record.gameDate);
			},
			backedUp: months.settled,
			copyStatus: months.status,
			close: () => {
				opened.delete(id);
				months.close();
				store.close();
			},
		};
	};

	const entryOf = (id: string): CareerEntry => {
		const path = fileOf(id);
		const file = statSync(path);
		const size = file.size + sizeOf(`${path}-wal`);
		const meta = inspect(path, readMeta);
		if (meta && !damaged.holds(id, file)) return { id, size, ...meta };
		return {
			id,
			status: "damaged",
			size,
			copies: copiesIn(backupsOf(id)).length,
		};
	};

	/** A closed career with no copy still being written, or `career-busy`. */
	const closed = async (id: string) => {
		const path = fileOf(id);
		if (opened.has(id)) throw new CareerFileError("career-busy", id);
		if (!existsSync(path)) throw new CareerFileError("unknown-career", id);
		for (;;) {
			const months = copying.get(id);
			await months?.settled();
			if (opened.has(id)) throw new CareerFileError("career-busy", id);
			if (months === copying.get(id)) return path;
		}
	};

	/** Probe a copy without migrating it or writing its projections in place. */
	const validCopy = (
		id: string,
		source: string,
		accept: (store: CareerStore) => void,
	) => {
		const path = fileOf(id);
		const part = claimTemporary(path);
		try {
			copyFileSync(source, part);
			probeCareer(part, id, { restoreTo: path, accept });
			return true;
		} catch (error) {
			if (error instanceof CareerFileError)
				return source === path && error.code === "career-too-new";
			throw error;
		} finally {
			removeFiles(part);
		}
	};

	/** Check the current file without stamping it. Newer rules are not damage. */
	const canKeep = (
		id: string,
		status: CareerEntry["status"] | undefined,
		accept: (store: CareerStore) => void,
	) => {
		const path = fileOf(id);
		if (!status) return false;
		if (status === "too-new") return true;
		if (status === "upgrade") return validCopy(id, path, accept);
		try {
			unlessLocked(id, () => readCareer(path, (db) => accept(storeOf(db))));
			return true;
		} catch (error) {
			if (isDamage(error)) return false;
			if (error instanceof CareerFileError && error.code === "career-too-new")
				return true;
			throw error;
		}
	};

	/** The file of a career that exists, or `unknown-career`. */
	const existing = (id: string) => {
		const path = fileOf(id);
		if (!existsSync(path)) throw new CareerFileError("unknown-career", id);
		return path;
	};

	/** Whether the career or one of its copies is ironman (B5). */
	const isIronman = (
		meta: { ironman: boolean } | undefined,
		copies: readonly { ironman: boolean }[],
	) => meta?.ironman === true || copies.some((copy) => copy.ironman);

	/**
	 * Whether the career can stay, as a safety copy, and the copies it may
	 * restore: none if it is a sound ironman career, only the last valid one
	 * if it was ironman and is damaged. `accept` reads the career to tell.
	 */
	const restorable = (id: string, accept: (store: CareerStore) => void) => {
		const path = existing(id);
		const meta = inspectOrBusy(id, path, (db) =>
			passes(db) ? readMeta(db) : undefined,
		);
		const keep = canKeep(id, meta?.status, accept);
		if (keep) damaged.clear(id);
		else damaged.mark(id, path);
		if (keep && meta?.ironman) throw new CareerFileError("ironman", id);
		const copies = copiesIn(backupsOf(id));
		if (keep || !isIronman(meta, copies))
			return { keep, copies, allowed: copies };
		const latest = copies.find(({ copy }) =>
			validCopy(id, join(backupsOf(id), `${copy}.sqlite`), accept),
		);
		return { keep, copies, allowed: latest ? [latest] : [] };
	};

	const list = () => {
		if (!existsSync(folder)) return [];
		return readdirSync(folder, { withFileTypes: true })
			.filter((entry) => entry.isFile() && entry.name.endsWith(EXTENSION))
			.map((entry) => entry.name.slice(0, -EXTENSION.length))
			.filter(isId)
			.map(entryOf)
			.sort(byLastOpened);
	};

	/** Throws if `id` has a file, or a journal that a new career would read. */
	const unused = (path: string) => {
		if ([path, ...JOURNALS.map((j) => `${path}${j}`)].some(existsSync))
			throw new Error(`A career already exists at ${path}`);
	};

	return {
		list,

		create: (id, { label, ...career }) => {
			const path = fileOf(id);
			// A journal left with no career would be read into the new one.
			unused(path);
			mkdirSync(folder, { recursive: true });
			// Built under a name no listing reads and renamed once whole and
			// synced (#975): a process killed meanwhile leaves no career. The
			// connection is closed before the rename, as Windows requires.
			const part = `${path}.part`;
			removeFiles(part);
			try {
				createCareer(part, {
					...career,
					label: { ...label, lastOpened: now().toISOString() },
				}).close();
				finish(part, path);
				return tracked(id, openCareer(path), career.record.gameDate);
			} catch (error) {
				removeFiles(part);
				removeFiles(path);
				throw error;
			}
		},

		open: (id, accept) => {
			const path = fileOf(id);
			if (opened.has(id)) throw new CareerFileError("career-busy", id);
			if (!existsSync(path)) throw new CareerFileError("unknown-career", id);
			const meta = inspectOrBusy(id, path, (db) => {
				const read = passes(db) ? readMeta(db) : undefined;
				if (!read) return undefined;
				const simVersion = db
					.prepare("SELECT sim_version FROM meta")
					.get()?.sim_version;
				return { ...read, simVersion: Number(simVersion) };
			});
			if (!meta) {
				damaged.mark(id, path);
				throw new CareerFileError("career-damaged", id);
			}
			if (meta.status === "too-new")
				throw new CareerFileError("career-too-new", id);
			// The schema migration below and the simulation upgrade of
			// `career.load` (#730) replace the career: a copy goes first (B2).
			const store = unlessLocked(id, () => {
				if (meta.status === "upgrade" || meta.simVersion < SIM_VERSION)
					safetyCopy(path, backupsOf(id), "safety-migrate");
				return openCareer(path);
			});
			try {
				unlessLocked(id, () => {
					accept?.(store);
					if (accept) damaged.clear(id);
					setMeta(path, "last_opened = ?", now().toISOString());
				});
			} catch (error) {
				store.close();
				if (error instanceof CareerUnreadable) {
					damaged.mark(id, path);
					throw new CareerFileError("career-damaged", id);
				}
				throw error;
			}
			return tracked(id, store, meta.gameDate);
		},

		remove: async (id) => {
			// A copy still being written could keep its folder (on Windows).
			await closed(id);
			// The copies are marked first, so a start finishes a delete a
			// killed process cut, and never takes a missing file for one (#1366).
			markDeleted(folder, id);
			try {
				finishDelete(folder, id);
				damaged.clear(id);
			} catch (error) {
				// The career stays and the player keeps it: so do its copies.
				try {
					unmarkDeleted(folder, id);
				} catch (undo) {
					console.error("Could not unmark the career's copies", undo);
				}
				throw error;
			}
		},

		backups: (id, accept = (store) => store.load()) => {
			// Only an ironman career needs the costly read of `restorable`.
			const meta = inspectOrBusy(id, existing(id), readMeta);
			const copies = copiesIn(backupsOf(id));
			const allowed = isIronman(meta, copies)
				? restorable(id, accept).allowed
				: copies;
			return allowed.map(({ ironman: _, ...backup }) => backup);
		},

		restore: async (id, copy, accept = (store) => store.load()) => {
			const path = await closed(id);
			const { keep, copies, allowed } = restorable(id, accept);
			if (!allowed.some((backup) => backup.copy === copy))
				throw new CareerFileError(
					copies.some((backup) => backup.copy === copy)
						? "ironman"
						: "unknown-backup",
					id,
				);
			restoreCopy({
				path,
				dir: backupsOf(id),
				copy,
				keep,
				refuse: () => new CareerFileError("unknown-backup", id),
				validate: (part) => probeCareer(part, id, { restoreTo: path, accept }),
			});
			damaged.clear(id);
		},

		export: async (id, to) => {
			const path = fileOf(id);
			if (!existsSync(path)) throw new CareerFileError("unknown-career", id);
			if (!readableOrLocked(path))
				throw new CareerFileError("career-damaged", id);
			// A copy there could take a career's place.
			if (isInside(folder, to))
				throw new CareerFileError("export-failed", id, {
					reason: "careers-folder",
				});
			try {
				await exportCareer(path, to, folder, lockTimeout);
			} catch (error) {
				// Locked past the wait: as a file another program holds (#1160).
				if (!isLocked(error)) throw error;
				throw new CareerFileError("export-failed", id, {
					reason: "read-only",
				});
			}
		},

		import: (id, from, { accept, maxBytes = MAX_IMPORT_BYTES } = {}) => {
			const path = fileOf(id);
			unused(path);
			mkdirSync(folder, { recursive: true });
			// The copy is named after the new id, never after the user's file,
			// and is not listed until it is renamed to `<id>.sqlite`.
			const part = `${path}.part`;
			try {
				if (!copyImport(from, part, maxBytes) || !unpackImport(part, maxBytes))
					throw new CareerFileError("career-invalid", id);
				const name = probeCareer(part, id, { accept });
				const taken = new Set(
					list().flatMap((entry) =>
						entry.status === "damaged" ? [] : [entry.name],
					),
				);
				setMeta(
					part,
					"name = ?, last_opened = ?",
					uniqueName(name, taken),
					now().toISOString(),
				);
				// Synced, retried while Windows holds it and its folder synced (#1365).
				finish(part, path);
			} catch (error) {
				removeFiles(part);
				throw error;
			}
		},

		removeLeftovers: () => removeLeftovers(folder),

		settled: async () => {
			await Promise.all(
				[...copying.values()].map((months) => months.settled()),
			);
		},
	};
}
