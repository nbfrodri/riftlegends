// The JSON of a saved state (plan 13, P5). Plain JSON loses what the state
// holds besides plain data, so three tags stand for it: `{"$map": entries}`,
// `{"$set": items}` and `{"$undefined": 0}`. Keys and entries keep their order,
// so a state read back writes the same bytes. Anything else that JSON would
// change or drop (functions, class instances, NaN) is refused.

const MAP = "$map";
const SET = "$set";
const UNDEFINED = "$undefined";
const TAGS = [MAP, SET, UNDEFINED];

/** `value`, or its tag. Only what JSON writes as it is gets through. */
function writtenObject(key: string, value: object): unknown {
	if (Array.isArray(value)) return value;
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
		case "object":
			return value === null ? value : writtenObject(key, value);
		default:
			throw new Error(`A state cannot hold a ${typeof value} (at "${key}")`);
	}
}

/** One line of JSON in the format above. */
export const writeState = (value: unknown): string =>
	JSON.stringify(value, written);

/** An already encoded field of a snapshot. Only the outer object is assembled here. */
export class StateJson {
	constructor(readonly json: string) {}
}

const BLOCK = 64 * 1024;

/**
 * `json` with spaces after it up to a whole number of blocks: what follows it
 * in a state stays where it was until it outgrows its last block (#2050).
 */
export function aligned(json: string) {
	const over = json.length % BLOCK;
	return new StateJson(over ? json + " ".repeat(BLOCK - over) : json);
}

export function writeFields(fields: Record<string, unknown>) {
	written("", fields);
	let result = "{";
	for (const [key, value] of Object.entries(fields)) {
		if (result.length > 1) result += ",";
		result += `${JSON.stringify(key)}:`;
		result += value instanceof StateJson ? value.json : writeState(value);
	}
	return `${result}}`;
}

/** A map in the same format as written(), with independently encoded rows. */
export function writeRows<T>(
	rows: ReadonlyMap<string, T>,
	encode: (row: T) => StateJson,
) {
	const entries = Array.from(
		rows,
		([key, row]) => `[${JSON.stringify(key)},${encode(row).json}]`,
	);
	return new StateJson(`{"${MAP}":[${entries.join(",")}]}`);
}

/** Turns the tags of a parsed state back into what they stand for, in place. */
function revived(value: unknown): unknown {
	if (typeof value !== "object" || value === null) return value;
	if (Array.isArray(value)) {
		for (let index = 0; index < value.length; index++)
			value[index] = revived(value[index]);
		return value;
	}
	const record = value as Record<string, unknown>;
	if (Object.hasOwn(record, MAP))
		return new Map(revived(record[MAP]) as [unknown, unknown][]);
	if (Object.hasOwn(record, SET))
		return new Set(revived(record[SET]) as unknown[]);
	if (Object.hasOwn(record, UNDEFINED)) return undefined;
	for (const key of Object.keys(record)) record[key] = revived(record[key]);
	return record;
}

/**
 * Reads a state that `writeState` wrote. A plain parse and one walk: a
 * `JSON.parse` reviver is several times slower on a season's state (#843).
 */
export const readState = (json: string): unknown => revived(JSON.parse(json));
