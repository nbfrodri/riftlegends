/**
 * The indices of `keys` from the highest key down, one per call, and
 * undefined once all are taken. Indices with the same key come in no set
 * order. Building it reads every key once; each call costs a few comparisons,
 * so a search that stops early pays for what it reads.
 */
export function highestFirst(
	keys: ArrayLike<number>,
	indices: readonly number[] = Array.from({ length: keys.length }, (_, i) => i),
): () => number | undefined {
	const heap = [...indices];
	const above = (a: number, b: number) =>
		(keys[heap[a] as number] as number) > (keys[heap[b] as number] as number);
	const sink = (from: number, size: number) => {
		let i = from;
		for (;;) {
			const left = 2 * i + 1;
			if (left >= size) return;
			const right = left + 1;
			const top = right < size && above(right, left) ? right : left;
			if (!above(top, i)) return;
			[heap[i], heap[top]] = [heap[top] as number, heap[i] as number];
			i = top;
		}
	};
	for (let i = (heap.length >> 1) - 1; i >= 0; i--) sink(i, heap.length);
	let size = heap.length;
	return () => {
		if (size === 0) return undefined;
		const first = heap[0] as number;
		size--;
		heap[0] = heap[size] as number;
		sink(0, size);
		return first;
	};
}
