import { isDeepStrictEqual } from "node:util";
import { expect } from "vitest";

/**
 * `expect(actual).toStrictEqual(expected)`, faster on large states (#843).
 * Node's strict deep equality fails on everything `toStrictEqual` fails on for
 * plain data, maps and sets (-0, holes, undefined keys, prototypes, extra
 * keys) and walks a season's state several times faster; on a difference,
 * `toStrictEqual` runs to report it.
 */
export function expectStrictEqual(actual: unknown, expected: unknown) {
	if (!isDeepStrictEqual(actual, expected))
		expect(actual).toStrictEqual(expected);
}
