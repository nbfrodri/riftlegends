import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { readState, writeState } from "./state-json";

// Plan 13, P5 (#727): the state's own JSON keeps `Map`, `Set`, `undefined`
// and the order of keys and entries, so reading it back gives the same state.

const key = fc
	.string({ maxLength: 6 })
	.filter((k) => k !== "__proto__" && !k.startsWith("$"));
const leaf = fc.oneof(
	fc.string({ maxLength: 8 }),
	fc.integer(),
	// -0 is written as 0, as in the facts.
	fc
		.double({ noNaN: true, noDefaultInfinity: true })
		.filter((n) => !Object.is(n, -0)),
	fc.boolean(),
	fc.constant(null),
	fc.constant(undefined),
);
const { value } = fc.letrec((tie) => ({
	value: fc.oneof(
		{ depthSize: "small", withCrossShrink: true },
		leaf,
		tie("array"),
		tie("object"),
		tie("map"),
		tie("set"),
	),
	array: fc.array(tie("value"), { maxLength: 4 }),
	object: fc.dictionary(key, tie("value"), {
		maxKeys: 4,
		noNullPrototype: true,
	}),
	map: fc
		.array(fc.tuple(fc.oneof(key, fc.integer()), tie("value")), {
			maxLength: 4,
		})
		.map((entries) => new Map(entries)),
	set: fc
		.array(fc.oneof(key, fc.integer()), { maxLength: 4 })
		.map((items) => new Set(items)),
}));

describe("state JSON", () => {
	it("reads back the same value, with its key and entry order", async () => {
		await fc.assert(
			fc.property(value, (state) => {
				const json = writeState(state);
				const read = readState(json);
				expect(read).toStrictEqual(state);
				expect(writeState(read)).toBe(json);
			}),
		);
	});

	it("keeps a key whose value is undefined, in its place", () => {
		const read = readState(writeState({ a: 1, b: undefined, c: [undefined] }));
		expect(Object.keys(read as object)).toEqual(["a", "b", "c"]);
		expect(read).toStrictEqual({ a: 1, b: undefined, c: [undefined] });
	});

	it("keeps maps nested in maps and sets", () => {
		const state = new Map([["x", { inner: new Map([[1, new Set(["y"])]]) }]]);
		expect(readState(writeState(state))).toStrictEqual(state);
	});

	it("writes nothing it could not read back the same", () => {
		expect(() => writeState({ load: () => 1 })).toThrow(/function/);
		class Team {
			id = "forge";
		}
		expect(() => writeState({ team: new Team() })).toThrow(/Team/);
		expect(() => writeState({ bare: Object.create(null) })).toThrow(/null/);
		expect(() => writeState({ n: Number.NaN })).toThrow(/NaN/);
		expect(() => writeState([Number.POSITIVE_INFINITY])).toThrow(/Infinity/);
		expect(() => writeState({ big: 1n })).toThrow(/bigint/);
		// A plain object cannot use the names the format keeps for itself.
		expect(() => writeState({ $map: [] })).toThrow(/\$map/);
	});
});
