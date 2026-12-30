import { join } from "node:path";
import { monthlyCopies } from "./backups";
import { CareerFileError } from "./damage";
import type { CareerFile } from "./library";
import { packCopy } from "./packed";
import { readAhead } from "./read-ahead";
import { isBeingRead, pinCopy } from "./snapshot";
import type { CareerStore } from "./store";

export function careerCopies(
	fileOf: (id: string) => string,
	existing: (id: string) => string,
	backupsOf: (id: string) => string,
	onCopyError: (error: unknown) => void,
) {
	/** Careers this library has open: they can be neither reopened nor deleted. */
	const opened = new Set<string>();
	/** The monthly copies each career opened here started, which outlive it. */
	const copying = new Map<string, ReturnType<typeof monthlyCopies>>();
	/** Careers being deleted or restored: nothing else may touch them. */
	const reserved = new Set<string>();
	/** The safety copies being compressed, by career. */
	const packing = new Map<string, Promise<void>>();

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
				months.beforeSave(record.gameDate);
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

	const refuseBusy = (id: string) => {
		if (opened.has(id) || reserved.has(id))
			throw new CareerFileError("career-busy", id);
	};

	const unopened = (id: string) => {
		refuseBusy(id);
		return existing(id);
	};

	/** Settles once no copy of the career `id` is being written. */
	const copied = async (id: string) => {
		for (;;) {
			const months = copying.get(id);
			const packed = packing.get(id);
			await Promise.all([months?.settled(), packed]);
			if (months === copying.get(id) && packed === packing.get(id)) return;
		}
	};

	/**
	 * Runs `run` on the file of a closed career with no copy still being
	 * written, or throws `career-busy`. Nobody opens it meanwhile.
	 */
	const exclusive = async (
		id: string,
		run: (path: string) => void | Promise<void>,
	) => {
		const path = unopened(id);
		await copied(id);
		refuseBusy(id);
		reserved.add(id);
		try {
			await run(path);
		} finally {
			reserved.delete(id);
		}
	};

	/** Compresses a safety copy just written, with nobody waiting for it. */
	const packLater = (id: string, copy: "safety" | "safety-migrate") => {
		const path = join(backupsOf(id), `${copy}.sqlite`);
		const work = (packing.get(id) ?? Promise.resolve())
			.then(() => packCopy(path))
			.catch(onCopyError);
		packing.set(id, work);
	};

	/** Reads a career ahead unless a connection of this process has it open. */
	const ahead = (id: string) => {
		const path = fileOf(id);
		if (!opened.has(id) && !isBeingRead(path)) readAhead(path);
	};

	return {
		tracked,
		ahead,
		unopened,
		exclusive,
		packLater,
		settled: async () => {
			await Promise.all([
				...[...copying.values()].map((months) => months.settled()),
				...packing.values(),
			]);
		},
	};
}
