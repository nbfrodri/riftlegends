/**
 * One setting kept in `localStorage` (plan 32): read once and cached, checked
 * with `parse` (anything it rejects gives `fallback`), stored and announced to
 * who listens. Storage may be unavailable or hold junk: it never blocks the app.
 *
 * Strings are stored as they are and the rest as JSON, so a stored `es` or
 * `false` reads back the same. `fallback` may be a function, read each time
 * nothing valid is stored.
 */
export interface StoredSetting<T> {
	get(options?: { reload?: boolean }): T;
	set(value: T): void;
	subscribe(listener: () => void): () => void;
}

export function storedSetting<T>(
	key: string,
	parse: (value: unknown) => T | null,
	fallback: T | (() => T),
): StoredSetting<T> {
	const fallbackValue = () =>
		typeof fallback === "function" ? (fallback as () => T)() : fallback;
	let current: { value: T } | undefined;
	const listeners = new Set<() => void>();

	function read(): T {
		try {
			const raw = localStorage.getItem(key);
			if (raw === null) return fallbackValue();
			let value: unknown = raw;
			try {
				value = JSON.parse(raw);
			} catch {
				// A plain string.
			}
			return parse(value) ?? fallbackValue();
		} catch {
			return fallbackValue();
		}
	}

	return {
		get({ reload = false } = {}) {
			if (!current || reload) current = { value: read() };
			return current.value;
		},
		set(value) {
			current = { value };
			try {
				localStorage.setItem(
					key,
					typeof value === "string" ? value : JSON.stringify(value),
				);
			} catch {
				// The change still applies for this session.
			}
			for (const listener of listeners) listener();
		},
		subscribe(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
}
