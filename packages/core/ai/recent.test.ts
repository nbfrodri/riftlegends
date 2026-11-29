import { expect, it } from "vitest";
import { recentValues } from "./recent";

it("keeps the values of the keys read last and makes the others again", () => {
	const made: string[] = [];
	const read = recentValues<string>(2);
	const get = (key: string) =>
		read(key, () => {
			made.push(key);
			return key.toUpperCase();
		});
	expect([get("a"), get("b"), get("a"), get("c"), get("a"), get("b")]).toEqual([
		"A",
		"B",
		"A",
		"C",
		"A",
		"B",
	]);
	// "b" was read longest ago when "c" came, and "c" when "b" came back.
	expect(made).toEqual(["a", "b", "c", "b"]);
});
