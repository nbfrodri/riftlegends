import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { encodeFact } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { persistCommand } from "../index";
import {
	add,
	created,
	emit,
	halve,
	snapshot,
	storedFacts,
	tempDir,
	toy,
} from "./toy";

const dir = tempDir();
const file = () => join(dir(), "career.sqlite");

const GOLDEN = join(
	import.meta.dirname,
	"../../core/test/goldens/draft/2026.golden",
);

/** The canonical log of a golden, without its version header. */
const goldenBody = () => {
	const text = readFileSync(GOLDEN, "utf8");
	return text.slice(text.indexOf("\n") + 1);
};

// P4: facts keep the bytes of `encodeFact`, keyed and ordered by position.
describe("stored facts", () => {
	it("reads only the last command's fact payloads on local load", () => {
		const { store, session } = created(file());
		try {
			persistCommand(store, toy.handle, session, add(session, 2), snapshot);
			const before = store.load();
			const db = new DatabaseSync(file());
			db.exec("UPDATE facts SET fact = 'unread' WHERE position = 0");
			db.close();
			expect(store.load()).toEqual(before);
		} finally {
			store.close();
		}
	});

	it("keeps each fact with the bytes of encodeFact and its type", () => {
		const fact = { zeta: [3, { b: "ñ", a: null }], alpha: true, type: "x.y" };
		const { store } = created(file(), (session) => emit(session, [fact]));
		store.close();
		expect(storedFacts(file())).toEqual([
			{ position: 0, type: "x.y", fact: encodeFact({ ...fact, position: 0 }) },
		]);
	});

	it("keeps the same bytes as a golden log", () => {
		const body = goldenBody();
		const facts = body
			.slice(0, -1)
			.split("\n")
			.map((line) => JSON.parse(line));
		const { store } = created(file(), (session) => emit(session, facts));
		store.close();
		const lines = storedFacts(file()).map(({ fact }) => `${fact}\n`);
		expect(lines.join("")).toBe(body);
	});

	it("keys and orders the facts by position", () => {
		const { store, session } = created(file());
		persistCommand(store, toy.handle, session, add(session, 2), snapshot);
		store.close();
		const positions = storedFacts(file()).map(({ position, fact }) => [
			position,
			JSON.parse(fact).position,
		]);
		expect(positions).toEqual([
			[0, 0],
			[1, 1],
			[2, 2],
			[3, 3],
		]);
	});

	it("rejects a fact with a number that is not an integer before writing", () => {
		const { store, session } = created(file());
		const before = storedFacts(file());
		// The total is 1, so halving it emits 0.5.
		expect(() =>
			persistCommand(store, toy.handle, session, halve(session), snapshot),
		).toThrow(/safe integers/);
		store.close();
		expect(storedFacts(file())).toEqual(before);
	});
});
