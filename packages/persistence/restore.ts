import { copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { CareerEntry, CareerHealth } from "@rift-legends/contracts";
import { claimTemporary } from "./atomic";
import { copiesIn, passes, restoreCopy } from "./backups";
import {
	CareerFileError,
	type damageMarks,
	inspectOrBusy,
	isDamage,
	unlessLocked,
} from "./damage";
import { isLocked, saveFailure } from "./failure";
import { recoverCopies, removeFiles } from "./leftovers";
import type { CareerLibrary } from "./library";
import { isNewer, readCareer, readMeta } from "./meta";
import { type CareerStore, openCareer, storeOf } from "./store";
import { checkImport, forgetProjections } from "./transfer";

const shouldRefuse = (
	error: unknown,
	opened: boolean,
	restoring: boolean,
): boolean => {
	if (isLocked(error) || saveFailure(error)) return false;
	if (error instanceof CareerFileError && error.code === "career-too-new")
		return false;
	// Only damage the reader finds makes a copy unknown: a lock or a
	// bug of the reader is no verdict on the copy (#1549).
	return !opened || (restoring && isDamage(error));
};

interface Probe {
	/** The career a copy is restored to; none for an import. */
	readonly restoreTo?: string;
	readonly accept: ((store: CareerStore) => void) | undefined;
}

const probeStaged = (
	part: string,
	id: string,
	{ restoreTo, accept }: Probe,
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

/**
 * Validates the staged file before it is published or touches `safety`. A
 * lock on it is `career-busy`: no verdict on what it holds (#1835).
 */
export const probeCareer = (part: string, id: string, probe: Probe) =>
	unlessLocked(id, () => probeStaged(part, id, probe));

export function careerRecovery(
	fileOf: (id: string) => string,
	existing: (id: string) => string,
	backupsOf: (id: string) => string,
	closed: (id: string) => Promise<string>,
	damaged: ReturnType<typeof damageMarks>,
): Pick<CareerLibrary, "backups" | "check" | "restore"> {
	/** Probe a copy without migrating it or writing its projections in place. */
	const probeFile = (
		id: string,
		source: string,
		accept: (store: CareerStore) => void,
	): CareerHealth => {
		const path = fileOf(id);
		const part = claimTemporary(path);
		try {
			copyFileSync(source, part);
			probeCareer(part, id, { restoreTo: path, accept });
			return "ok";
		} catch (error) {
			if (!(error instanceof CareerFileError) || error.code === "career-busy")
				throw error;
			return error.code === "career-too-new" ? "too-new" : "damaged";
		} finally {
			removeFiles(part);
		}
	};

	/** Check the current file without stamping it. Newer rules are not damage. */
	const healthOf = (
		id: string,
		status: CareerEntry["status"] | undefined,
		accept: (store: CareerStore) => void,
	): CareerHealth => {
		const path = fileOf(id);
		if (!status) return "damaged";
		if (status === "upgrade") return probeFile(id, path, accept);
		try {
			unlessLocked(id, () => readCareer(path, (db) => accept(storeOf(db))));
			return "ok";
		} catch (error) {
			if (isDamage(error)) return "damaged";
			if (error instanceof CareerFileError && error.code === "career-too-new")
				return "too-new";
			throw error;
		}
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
	 * How the career reads, which decides whether a restore keeps it as the
	 * safety copy. An ironman career that is not damaged restores nothing.
	 */
	const examine = (id: string, accept: (store: CareerStore) => void) => {
		const path = existing(id);
		const found = inspectOrBusy(id, path, (db) => {
			const meta = passes(db) ? readMeta(db) : undefined;
			const row = db
				.prepare("SELECT schema_version, sim_version FROM meta")
				.get();
			return meta && row && { meta, newer: isNewer(row) };
		});
		const meta = found?.meta;
		// As opening it does: what a newer app wrote is never called damaged.
		const health = found?.newer
			? "too-new"
			: healthOf(id, meta?.status, accept);
		if (health === "damaged") damaged.mark(id, path);
		else damaged.clear(id);
		if (health !== "damaged" && meta?.ironman)
			throw new CareerFileError("ironman", id);
		return { meta, health };
	};

	/**
	 * Whether the career stays, as the safety copy, and the copies it may
	 * restore: only the last valid one if it was ironman and is damaged.
	 */
	const restorable = (id: string, accept: (store: CareerStore) => void) => {
		const { meta, health } = examine(id, accept);
		const keep = health !== "damaged";
		const copies = copiesOf(id);
		if (keep || !isIronman(meta, copies))
			return { keep, copies, allowed: copies };
		const latest = copies.find(
			({ copy }) =>
				probeFile(id, join(backupsOf(id), `${copy}.sqlite`), accept) === "ok",
		);
		return { keep, copies, allowed: latest ? [latest] : [] };
	};

	return {
		backups: (id, accept = (store) => store.load()) => {
			// Only an ironman career needs the costly read of `restorable`.
			const path = existing(id);
			recoverCopies(dirname(path), id);
			const meta = inspectOrBusy(id, path, readMeta);
			const copies = copiesOf(id);
			const allowed = isIronman(meta, copies)
				? restorable(id, accept).allowed
				: copies;
			return allowed.map(({ ironman: _, ...backup }) => backup);
		},

		check: (id, accept = (store) => store.load()) => examine(id, accept).health,

		restore: async (id, copy, accept = (store) => store.load()) => {
			const path = await closed(id);
			recoverCopies(dirname(path), id);
			const { keep, copies, allowed } = restorable(id, accept);
			if (!allowed.some((backup) => backup.copy === copy))
				throw new CareerFileError(
					copies.some((backup) => backup.copy === copy)
						? "ironman"
						: "unknown-backup",
					id,
				);
			unlessLocked(id, () =>
				restoreCopy({
					path,
					dir: backupsOf(id),
					copy,
					keep,
					refuse: () => new CareerFileError("unknown-backup", id),
					validate: (part) =>
						probeCareer(part, id, { restoreTo: path, accept }),
				}),
			);
			damaged.clear(id);
		},
	};
}
