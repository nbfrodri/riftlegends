import {
	existsSync,
	mkdirSync,
	readdirSync,
	realpathSync,
	statSync,
} from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import {
	type CareerBackup,
	type CareerCopyStatus,
	type CareerEntry,
	type CareerHealth,
	type CareerLabel,
	careerId,
} from "@rift-legends/contracts";
import { SIM_VERSION } from "@rift-legends/core";
import { finish } from "./atomic";
import { copiesIn, passes, withMigrationCopy } from "./backups";
import { careerCopies } from "./copies";
import {
	assertExportable,
	CareerFileError,
	damageMarks,
	inspectContents,
	inspectOrBusy,
	unlessDamaged,
	unlessLocked,
} from "./damage";
import { isLocked, readFailure } from "./failure";
import {
	finishDelete,
	isMarked,
	JOURNALS,
	markDeleted,
	removeFiles,
	removeLeftovers,
	unmarkDeleted,
} from "./leftovers";
import { isNewer, readCareer, readMeta, setMeta } from "./meta";
import { careerRecovery, probeCareer } from "./restore";
import { MIGRATIONS } from "./schema";
import { LOCK_TIMEOUT, SnapshotTooLarge } from "./snapshot";
import {
	type CareerMeta,
	type CareerStore,
	CareerUnreadable,
	type CommandRecord,
	createCareer,
	openCareer,
} from "./store";
import {
	exportCareer,
	isRestorable,
	MAX_IMPORT_BYTES,
	stageImport,
	uniqueName,
} from "./transfer";

export { CareerFileError } from "./damage";

// The career library (plan 28, #804): the careers of one folder, each in
// `<id>.sqlite`. It lists them reading only their meta, creates a career
// without leaving half a file, checks a career before opening it and deletes
// a career with its journals and its backups (#808 writes them, in
// `backups/<id>/`). It exports a career and imports a file (#810) and puts a
// copy in a career's place (#809). An id is only ever a file name.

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
	/**
	 * Every career of the folder, the last opened first; those damaged or not
	 * read last. One the disk fails to read is `unreadable`, never damaged.
	 */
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
	 * the copies it was writing are done. It throws if the file stays; a
	 * journal or a copy that stays waits for `removeLeftovers`.
	 */
	remove(id: string): Promise<void>;
	/**
	 * The copies of a career it may restore, the last written first (B4). An
	 * ironman career has none, unless `accept` finds it damaged: then its last
	 * valid one (B5). A career another program holds is `career-busy`.
	 */
	backups(
		id: string,
		accept?: (store: CareerStore) => void,
	): Promise<CareerBackup[]>;
	/**
	 * How `restore` would find the career: it reads it whole, with the same
	 * check, and refuses what `restore` refuses before it looks at the copies.
	 * One the disk fails to read is `career-unreadable`.
	 */
	check(id: string, accept?: (store: CareerStore) => void): CareerHealth;
	/**
	 * Puts a copy of `backups` in the place of a closed career, once the
	 * copies it was writing are done and `accept` has read the staged copy.
	 * The career becomes the safety copy, so
	 * restoring `safety` undoes it; a damaged career cannot be kept. Until it
	 * ends the career is `career-busy` for anything else.
	 */
	restore(
		id: string,
		copy: string,
		accept?: (store: CareerStore) => void,
	): Promise<void>;
	/** Writes a consistent copy of a career to `to`, a path main chose (X1). */
	export(
		id: string,
		to: string,
		options?: { maxBytes?: number },
	): Promise<void>;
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
	): Promise<void>;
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
		"lastOpened" in entry ? entry.lastOpened : "";
	return (
		opened(b).localeCompare(opened(a)) ||
		(a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
	);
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
	const damaged = damageMarks();

	/** The file of `id`; an id that cannot name a file names no career. */
	const fileOf = (id: string) => {
		if (!isId(id)) throw new CareerFileError("unknown-career", id);
		return join(folder, `${id}${EXTENSION}`);
	};
	/** The file of a career that exists, or `unknown-career`. */
	const existing = (id: string) => {
		const path = fileOf(id);
		if (!existsSync(path)) throw new CareerFileError("unknown-career", id);
		return path;
	};
	/** The copies of a valid id. */
	const backupsOf = (id: string) => join(folder, "backups", id);

	const { tracked, ahead, unopened, exclusive, packLater, settled } =
		careerCopies(fileOf, existing, backupsOf, onCopyError);
	const { backups, check, restore } = careerRecovery(
		fileOf,
		existing,
		backupsOf,
		{ ahead, exclusive, packLater },
		damaged,
	);
	/**
	 * How many copies the career `id` has, or `null` while the disk does not
	 * tell: they cannot be read, or a delete that failed still holds some.
	 * Whatever fails here, the list still shows every career.
	 */
	const countCopies = (id: string) => {
		try {
			if (isMarked(folder, id)) return null;
			return copiesIn(backupsOf(id), unlessDamaged).length;
		} catch (error) {
			if (!readFailure(error))
				console.error(`Could not count the copies of ${id}`, error);
			return null;
		}
	};

	/** The entry of the career `id`, whose `meta` the disk may fail to read. */
	const readEntry = (id: string): CareerEntry => {
		const path = fileOf(id);
		const file = statSync(path);
		const size = file.size + sizeOf(`${path}-wal`);
		const meta = inspectContents(path, readMeta);
		if (meta && !damaged.holds(id, file)) return { id, size, ...meta };
		return {
			id,
			status: "damaged",
			size,
			copies: countCopies(id),
		};
	};

	const entryOf = (id: string): CareerEntry => {
		try {
			return readEntry(id);
		} catch (error) {
			const reason = readFailure(error);
			if (reason) return { id, status: "unreadable", reason };
			throw error;
		}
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
			const path = unopened(id);
			ahead(id);
			const meta = inspectOrBusy(id, path, (db) => {
				const read = passes(db) ? readMeta(db) : undefined;
				if (!read) return undefined;
				const row = db
					.prepare("SELECT schema_version, sim_version FROM meta")
					.get();
				if (!row) return undefined;
				return {
					...read,
					newer: isNewer(row),
					simVersion: Number(row.sim_version),
				};
			});
			if (!meta) {
				damaged.mark(id, path);
				throw new CareerFileError("career-damaged", id);
			}
			// Before opening it, which may write its projections (#1835).
			if (meta.newer) throw new CareerFileError("career-too-new", id);
			// One a restore would refuse never replaces another (#2070).
			const isGoodCopy = (copy: string) => readCareer(copy, isRestorable);
			const openIt = (publish?: () => void) =>
				openCareer(path, MIGRATIONS, (opened) => {
					accept?.(opened);
					publish?.();
				});
			// The schema migration and the simulation upgrade of `career.load`
			// (#730) replace the career: a copy goes first (B2).
			const replaces =
				meta.status === "upgrade" || meta.simVersion < SIM_VERSION;
			const career = unlessLocked(id, () => {
				let store: CareerStore | undefined;
				try {
					store = replaces
						? withMigrationCopy(path, backupsOf(id), isGoodCopy, openIt)
						: openIt();
					if (accept) damaged.clear(id);
					setMeta(path, "last_opened = ?", now().toISOString());
					// Last, so it never takes the space the stamp needs.
					store.rememberChecked();
				} catch (error) {
					store?.close();
					if (error instanceof CareerUnreadable) {
						damaged.mark(id, path);
						throw new CareerFileError("career-damaged", id);
					}
					throw error;
				}
				return tracked(id, store, meta.gameDate);
			});
			// Also one left plain by a start that ended before it was packed.
			for (const copy of ["safety", "safety-migrate"] as const)
				packLater(id, copy);
			return career;
		},

		// A copy still being written could keep its folder (on Windows).
		remove: (id) =>
			exclusive(id, () => {
				// The copies are marked first, so a start can tell a delete a killed
				// process cut from a file that is missing (#1366).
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
			}),

		backups,
		check,
		restore,
		export: async (id, to, { maxBytes } = {}) => {
			const path = existing(id);
			assertExportable(id, path);
			// A copy there could take a career's place.
			if (isInside(folder, to))
				throw new CareerFileError("export-failed", id, {
					reason: "careers-folder",
				});
			try {
				await exportCareer(path, to, folder, lockTimeout, maxBytes);
			} catch (error) {
				if (error instanceof SnapshotTooLarge)
					throw new CareerFileError("export-failed", id, {
						reason: "too-large",
					});
				// Locked past the wait: as a file another program holds (#1160).
				if (!isLocked(error)) throw error;
				throw new CareerFileError("export-failed", id, {
					reason: "read-only",
				});
			}
		},

		import: async (id, from, { accept, maxBytes = MAX_IMPORT_BYTES } = {}) => {
			const path = fileOf(id);
			unused(path);
			mkdirSync(folder, { recursive: true });
			// The copy is named after the new id, never after the user's file,
			// and is not listed until it is renamed to `<id>.sqlite`.
			const part = `${path}.part`;
			try {
				if (!(await stageImport(from, part, maxBytes)))
					throw new CareerFileError("career-invalid", id);
				const name = probeCareer(part, id, { accept });
				const taken = new Set(
					list().flatMap((entry) => ("name" in entry ? [entry.name] : [])),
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

		settled,
	};
}
