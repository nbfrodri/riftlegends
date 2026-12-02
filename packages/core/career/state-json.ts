// The JSON of a saved state (plan 13, P5). Plain JSON loses what the state
// holds besides plain data, so three tags stand for it: `{"$map": entries}`,
// `{"$set": items}` and `{"$undefined": 0}`. Keys and entries keep their order,
// so a state read back writes the same bytes. Anything else that JSON would
// change or drop (functions, class instances, NaN) is refused.

const MAP = "$map";
const SET = "$set";
const UNDEFINED = "$undefined";
const TAGS = [MAP, SET, UNDEFINED];

/** Stands for `undefined` while parsing: a reviver that returns `undefined` deletes. */
const MISSING = Symbol("undefined");

function written(key: string, value: unknown): unknown {
	if (value === undefined) return { [UNDEFINED]: 0 };
	switch (typeof value) {
		case "string":
		case "boolean":
			return value;
		case "number":
			if (!Number.isFinite(value))
				throw new Error(`A state cannot hold ${value} (at "${key}")`);
			return value;
		case "object": {
			if (value === null || Array.isArray(value)) return value;
			if (value instanceof Map) return { [MAP]: [...value] };
			if (value instanceof Set) return { [SET]: [...value] };
			const prototype = Object.getPrototypeOf(value);
			if (prototype !== Object.prototype)
				throw new Error(
					`A state cannot hold a ${prototype?.constructor?.name ?? "null-prototype object"} (at "${key}")`,
				);
			for (const tag of TAGS)
				if (Object.hasOwn(value, tag))
					throw new Error(`A state cannot use the key ${tag} (at "${key}")`);
			return value;
		}
		default:
			throw new Error(`A state cannot hold a ${typeof value} (at "${key}")`);
	}
}

/** One line of JSON in the format above. */
export const writeState = (value: unknown): string =>
	JSON.stringify(value, written);

/** Reads a state that `writeState` wrote. */
export function readState(json: string): unknown {
	// Objects and arrays holding a `MISSING`, fixed when the reviver reaches them.
	const holes = new Set<object>();
	const read = JSON.parse(json, function (this: object, _key, value: unknown) {
		if (typeof value !== "object" || value === null) return value;
		if (holes.delete(value)) {
			const holder = value as Record<string, unknown>;
			for (const key of Object.keys(holder))
				if (holder[key] === MISSING) holder[key] = undefined;
		}
		if (Array.isArray(value)) return value;
		if (Object.hasOwn(value, MAP))
			return new Map((value as Record<string, [unknown, unknown][]>)[MAP]);
		if (Object.hasOwn(value, SET))
			return new Set((value as Record<string, unknown[]>)[SET]);
		if (Object.hasOwn(value, UNDEFINED)) {
			holes.add(this);
			return MISSING;
		}
		return value;
	});
	return read === MISSING ? undefined : read;
}
