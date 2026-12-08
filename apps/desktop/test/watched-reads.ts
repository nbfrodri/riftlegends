/**
 * Items that record every property read, to count the work of a filter
 * instead of timing it (#1206): a time budget fails on a busy machine, the
 * work does not change.
 */
export function watchedReads<T extends object>(items: readonly T[]) {
	const reads: { item: number; key: PropertyKey }[] = [];
	const watched = items.map(
		(target, item) =>
			new Proxy(target, {
				get(target, key, receiver) {
					reads.push({ item, key });
					return Reflect.get(target, key, receiver);
				},
			}),
	);
	return {
		items: watched,
		/** The items in the order the work went through them, once per visit. */
		visits: () =>
			reads
				.map(({ item }) => item)
				.filter((item, at, all) => at === 0 || all[at - 1] !== item),
		/** The most times the work read one property of one item. */
		mostReadsOfOneField: () => {
			const counts = new Map<string, number>();
			for (const { item, key } of reads) {
				const id = `${item}:${String(key)}`;
				counts.set(id, (counts.get(id) ?? 0) + 1);
			}
			return Math.max(0, ...counts.values());
		},
	};
}
