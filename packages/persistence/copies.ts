import { monthlyCopies } from "./backups";
import { CareerFileError } from "./damage";
import type { CareerFile } from "./library";
import { pinCopy } from "./snapshot";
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

	const unopened = (id: string) => {
		if (opened.has(id)) throw new CareerFileError("career-busy", id);
		return existing(id);
	};

	/** A closed career with no copy still being written, or `career-busy`. */
	const closed = async (id: string) => {
		const path = unopened(id);
		for (;;) {
			const months = copying.get(id);
			await months?.settled();
			if (opened.has(id)) throw new CareerFileError("career-busy", id);
			if (months === copying.get(id)) return path;
		}
	};

	return {
		tracked,
		unopened,
		/** Whether a closed career's copy may still be reading its file. */
		copied: (id: string) => copying.get(id)?.status().copying === true,
		closed,
		settled: async () => {
			await Promise.all(
				[...copying.values()].map((months) => months.settled()),
			);
		},
	};
}
