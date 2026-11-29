/**
 * Keeps the values of the last `size` keys read: reading a key moves it to
 * the end, and a new key drops the one read longest ago. The values must only
 * depend on their key, so what is kept never changes a result.
 */
export function recentValues<V>(size: number) {
	const values = new Map<string, V>();
	return (key: string, make: () => V): V => {
		let value = values.get(key);
		if (value !== undefined) {
			values.delete(key);
		} else {
			value = make();
			if (values.size >= size) {
				const oldest = values.keys().next();
				if (!oldest.done) values.delete(oldest.value);
			}
		}
		values.set(key, value);
		return value;
	};
}
