import { copyFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import type { CareerEntry } from "@rift-legends/contracts";
import { claimTemporary } from "./atomic";
import { copiesIn, passes, restoreCopy } from "./backups";
import {
	CareerFileError,
	type damageMarks,
	inspectOrBusy,
	isDamage,
	unlessLocked,
} from "./damage";
import { saveFailure } from "./failure";
import { recoverRestores, removeFiles } from "./leftovers";
import type { CareerLibrary } from "./library";
import { readCareer, readMeta } from "./meta";
import { type CareerStore, openCareer, storeOf } from "./store";
import { checkImport, forgetProjections } from "./transfer";

const shouldRefuse = (
	error: unknown,
	opened: boolean,
	restoring: boolean,
): boolean => {
	if (saveFailure(error)) return false;
	if (error instanceof CareerFileError && error.code === "career-too-new")
		return false;
	// Only damage the reader finds makes a copy unknown: a lock or a
	// bug of the reader is no verdict on the copy (#1549).
	return !opened || (restoring && isDamage(error));
};

/** Validate the staged file before publishing it or touching safety. */
export const probeCareer = (
	part: string,
	id: string,
	{
		restoreTo,
		accept,
	}: {
		restoreTo?: string;
		accept: ((store: CareerStore) => void) | undefined;
	},
) => {
	const refuse = () =>
		new CareerFileError(restoreTo ? "unknown-backup" : "career-invalid", id);
	const checked = checkImport(part);
	if (checked.status === "career-too-new")
		throw new CareerFileError(checked.status, id);
	if (checked.status !== "ok") throw refuse();
	// Preserve the original schema for the pre-migration backup on open.
	const probe = restoreTo && checked.upgrade ? claimTemporary(restoreTo) : part;
	let store: CareerStore | undefined;
	try {
		if (probe !== part) copyFileSync(part, probe);
		if (!restoreTo) forgetProjections(part);
		store = openCareer(probe);
		accept?.(store);
		return checked.name;
	} catch (error) {
		if (shouldRefuse(error, store !== undefined, !!restoreTo)) throw refuse();
		throw error;
	} finally {
		try {
			store?.close();
		} finally {
			if (probe !== part) removeFiles(probe);
		}
	}
};

export function careerRecovery(
	fileOf: (id: string) => string,
	backupsOf: (id: string) => string,
	closed: (id: string) => Promise<string>,
	damaged: ReturnType<typeof damageMarks>,
): Pick<CareerLibrary, "backups" | "restore"> {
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

	/** The copies of `id`. One the disk cannot read throws: it may be the last. */
	const copiesOf = (id: string) =>
		copiesIn(backupsOf(id), (path, read) => inspectOrBusy(id, path, read));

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
		const copies = copiesOf(id);
		if (keep || !isIronman(meta, copies))
			return { keep, copies, allowed: copies };
		const latest = copies.find(({ copy }) =>
			validCopy(id, join(backupsOf(id), `${copy}.sqlite`), accept),
		);
		return { keep, copies, allowed: latest ? [latest] : [] };
	};

	return {
		backups: (id, accept = (store) => store.load()) => {
			// Only an ironman career needs the costly read of `restorable`.
			const path = existing(id);
			recoverRestores(dirname(path), id);
			const meta = inspectOrBusy(id, path, readMeta);
			const copies = copiesOf(id);
			const allowed = isIronman(meta, copies)
				? restorable(id, accept).allowed
				: copies;
			return allowed.map(({ ironman: _, ...backup }) => backup);
		},

		restore: async (id, copy, accept = (store) => store.load()) => {
			const path = await closed(id);
			recoverRestores(dirname(path), id);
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
	};
}
