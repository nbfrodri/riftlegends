import { randomBytes } from "node:crypto";
import {
	existsSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	renameSync,
	rmdirSync,
	rmSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { careerId } from "@rift-legends/contracts";
import { finish, isWriting } from "./atomic";

// What a process killed in the middle of a write leaves in the careers folder,
// and the start of the app sweeps away (#810, #1164, #1366). Each name below
// is one only the app writes, so nothing else is ever removed.

const isId = (id: string) => careerId.safeParse(id).success;

/** An unfinished import: `<id>.sqlite.part`, or one of its journals. */
const IMPORT = /^(.+)\.sqlite\.part(-wal|-shm|-journal)?$/;

/**
 * A temporary of the atomic writer (#973): `.<name>.<16 hex>.tmp` and its
 * journals, for a career (`<id>.sqlite`) or one of its copies.
 */
const SUFFIX = "\\.sqlite\\.[0-9a-f]{16}\\.tmp(?:-wal|-shm|-journal)?$";
const CAREER_TEMPORARY = new RegExp(`^\\.(.+)${SUFFIX}`);
const COPY = "(?:safety|safety-migrate|month-\\d{4}-(?:0[1-9]|1[0-2]))";
const COPY_TEMPORARY = new RegExp(`^\\.${COPY}${SUFFIX}`);

/** The plain copy an export gzips (#1366), and its journals. */
const EXPORT_SCRATCH = /^\.export\.[0-9a-f]{16}\.tmp(?:-wal|-shm|-journal)?$/;

/**
 * A new path in `folder` for the plain copy an export gzips. It lives in the
 * careers folder, which the next start sweeps, and never in the user's.
 */
export const exportScratch = (folder: string) =>
	join(folder, `.export.${randomBytes(8).toString("hex")}.tmp`);

/** The old safety is paired with the staged career until its rename (#1829). */
const undoPath = (dir: string, part: string) =>
	join(dir, basename(part).replace(/\.tmp$/, ".undo"));

export function parkSafety(dir: string, part: string) {
	const safety = join(dir, "safety.sqlite");
	if (!lstatSync(safety, { throwIfNoEntry: false })?.isFile()) return;
	const previous = undoPath(dir, part);
	if (lstatSync(previous, { throwIfNoEntry: false }))
		throw new Error("An undo file already exists");
	finish(safety, previous);
	return {
		rollback: () => finish(previous, safety),
		discard: () =>
			bestEffort(previous, () => rmSync(previous, { force: true })),
	};
}

/**
 * An undo of the career `id` that nothing needs: its restore was published
 * and killed before it could discard it.
 */
const isSpentUndo = (folder: string, id: string, name: string) => {
	if (!name.endsWith(".undo")) return false;
	const part = name.replace(/undo$/, "tmp");
	if (CAREER_TEMPORARY.exec(part)?.[1] !== id) return false;
	try {
		return !lstatSync(join(folder, part), { throwIfNoEntry: false });
	} catch {
		// Not read is not gone: the undo may be the only copy left.
		return false;
	}
};

/** Whether `path` is a link to a place that is not there, as an unplugged disk. */
const isOffline = (path: string) =>
	lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true &&
	!existsSync(path);

/**
 * Gives `safety` back the copy a restore parked. Only a restore that was not
 * published still has its temporary, `part`: it throws, so the temporary
 * stays, while the copies cannot be read.
 */
const recoverRestore = (part: string) => {
	if (!part.endsWith(".tmp")) return;
	const id = CAREER_TEMPORARY.exec(basename(part))?.[1];
	if (!id) return;
	const folder = dirname(part);
	const backups = join(folder, "backups");
	const dir = join(backups, id);
	// With a mark still there, it may hold the copy the restore parked.
	if (isOffline(backups) || isOffline(dir) || isMarked(folder, id))
		throw new Error(`The copies of ${id} are not available`);
	const previous = undoPath(dir, part);
	if (lstatSync(previous, { throwIfNoEntry: false })?.isFile())
		finish(previous, join(dir, "safety.sqlite"));
};

/**
 * Makes the copies of `id` whole before they are listed or one is restored:
 * undoes the mark of a delete that failed, and finishes the rollback of a
 * restore that failed in this session, so no later start puts its old safety
 * copy over a newer one.
 */
export function recoverCopies(folder: string, id: string) {
	if (isMarked(folder, id)) unmarkDeleted(folder, id);
	for (const entry of readdirSync(folder, { withFileTypes: true })) {
		const { name } = entry;
		const part = join(folder, name);
		const pending =
			entry.isFile() &&
			name.endsWith(".tmp") &&
			CAREER_TEMPORARY.exec(name)?.[1] === id;
		if (!pending || isWriting(part)) continue;
		recoverRestore(part);
		rmSync(part, { force: true });
	}
}

const ownedByCareers = (name: string) => {
	const imported = IMPORT.exec(name)?.[1];
	const temporary = CAREER_TEMPORARY.exec(name)?.[1];
	return (
		(imported !== undefined && isId(imported)) ||
		(temporary !== undefined && isId(temporary)) ||
		EXPORT_SCRATCH.test(name)
	);
};

/**
 * Runs a removal of the sweep: one that fails (a file another program holds,
 * no permission) is logged and the sweep goes on. A start never fails for a
 * leftover (#1366).
 */
const bestEffort = (what: string, remove: () => void) => {
	try {
		remove();
	} catch (error) {
		console.error(`Could not remove ${what}`, error);
	}
};

/** The entries of `dir`, or none if it cannot be read. */
const entriesOf = (dir: string) => {
	try {
		return readdirSync(dir, { withFileTypes: true });
	} catch (error) {
		console.error(`Could not read ${dir}`, error);
		return [];
	}
};

/** Removes the regular files of `dir` that `owns`; a link is never followed. */
const sweep = (
	dir: string,
	owns: (name: string) => boolean,
	beforeRemove?: (path: string) => void,
) => {
	// A `Dirent` of a link is not a file: the link stays.
	for (const entry of entriesOf(dir))
		if (entry.isFile() && owns(entry.name)) {
			const path = join(dir, entry.name);
			if (isWriting(path)) continue;
			bestEffort(path, () => {
				// A failed rollback must keep both files for the next start.
				beforeRemove?.(path);
				rmSync(path, { force: true });
			});
		}
};

/** A career's copies once its delete has started: `backups/.deleting-<id>`. */
const DELETING = ".deleting-";
const markOf = (folder: string, id: string) =>
	join(folder, "backups", `${DELETING}${id}`);

/** Whether a delete of career `id` that did not end may still hold copies. */
export const isMarked = (folder: string, id: string) =>
	lstatSync(markOf(folder, id), { throwIfNoEntry: false }) !== undefined;

/**
 * Marks the delete of career `id` (#1366): its copies move to
 * `backups/.deleting-<id>`, or that folder is made if it has none. The mark
 * only tells a deleted career from one whose file is gone for any other
 * reason, which keeps its copies: until the file goes, nothing is deleted.
 */
export function markDeleted(folder: string, id: string) {
	const copies = join(folder, "backups", id);
	const mark = markOf(folder, id);
	mkdirSync(dirname(mark), { recursive: true });
	// The mark of a delete that failed may hold the only older copies: they go
	// back first, and if they cannot, nothing is deleted.
	if (isMarked(folder, id)) unmarkDeleted(folder, id);
	if (lstatSync(copies, { throwIfNoEntry: false })) renameSync(copies, mark);
	else mkdirSync(mark);
}

/**
 * Undoes the mark of a delete that left the file of career `id` (another
 * program holds it, or the process died): its copies go back to
 * `backups/<id>`. If the career has made copies since, it gets those it
 * lacks, and one it wrote again replaces the older one, as any write of that
 * copy does. It never moves files through a link: then the mark stays.
 */
export function unmarkDeleted(folder: string, id: string) {
	const copies = join(folder, "backups", id);
	const mark = markOf(folder, id);
	if (!lstatSync(copies, { throwIfNoEntry: false }))
		return renameSync(mark, copies);
	if (![copies, mark].every((dir) => lstatSync(dir).isDirectory()))
		throw new Error(`The copies of ${id} are in a link`);
	for (const name of readdirSync(mark)) {
		const since = lstatSync(join(copies, name), { throwIfNoEntry: false });
		if (!since) renameSync(join(mark, name), join(copies, name));
		else if (since.isFile()) rmSync(join(mark, name));
	}
	rmdirSync(mark);
}

/**
 * Deletes the marked career `id`. Its file goes first and throws if it stays:
 * its log may hold the last saves, so it is never removed alone (#1835). Once
 * the file is gone, so is the career: a journal or a copy that cannot be
 * removed keeps the mark, for the next start (`rmSync` deletes a link without
 * following it).
 */
export function finishDelete(folder: string, id: string) {
	const career = join(folder, `${id}.sqlite`);
	rmSync(career, { force: true });
	const mark = markOf(folder, id);
	bestEffort(career, () => {
		for (const journal of JOURNALS)
			rmSync(`${career}${journal}`, { force: true });
		rmSync(mark, { recursive: true, force: true });
	});
}

/**
 * What a start does with the mark of career `id`: with its file gone it
 * finishes the delete, and with its file there it undoes it. So no start
 * deletes a career the player may have gone on with (#1835).
 */
const settleDelete = (folder: string, id: string) =>
	lstatSync(join(folder, `${id}.sqlite`), { throwIfNoEntry: false })
		? unmarkDeleted(folder, id)
		: finishDelete(folder, id);

/**
 * Sweeps the careers folder: unfinished imports, temporaries of the atomic
 * writer and of exports, and the deletes a killed process did not finish.
 * Those go first: a mark may hold the copy that a restore parked and only its
 * temporary tells apart. Every removal is best-effort.
 */
export function removeLeftovers(folder: string) {
	if (!existsSync(folder)) return;
	const backups = join(folder, "backups");
	const copies = () => (existsSync(backups) ? entriesOf(backups) : []);
	for (const entry of copies()) {
		if (!entry.name.startsWith(DELETING)) continue;
		const id = entry.name.slice(DELETING.length);
		// The folder of the copies, or the link it was.
		if (isId(id) && (entry.isDirectory() || entry.isSymbolicLink()))
			bestEffort(entry.name, () => settleDelete(folder, id));
	}
	sweep(folder, ownedByCareers, recoverRestore);
	for (const entry of copies())
		if (entry.isDirectory() && isId(entry.name))
			sweep(
				join(backups, entry.name),
				(name) =>
					COPY_TEMPORARY.test(name) || isSpentUndo(folder, entry.name, name),
			);
}

/** The files SQLite keeps next to a career while it writes. */
export const JOURNALS = ["-wal", "-shm", "-journal"] as const;

export const removeFiles = (path: string) => {
	for (const journal of JOURNALS) rmSync(`${path}${journal}`, { force: true });
	rmSync(path, { force: true });
};
