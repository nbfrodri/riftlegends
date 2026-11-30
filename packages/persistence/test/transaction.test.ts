import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { encodeFact } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { persistCommand } from "../index";
import { add, created, peek, snapshot, storedFacts, tempDir, toy } from "./toy";

const dir = tempDir();
const file = () => join(dir(), "career.sqlite");

const storedState = () =>
	peek(file(), (db) =>
		db.prepare("SELECT position, state, last_key FROM state").get(),
	);

// P1: one command, one transaction.
describe("one transaction per command", () => {
	it("saves the facts, the state and the last command before answering", () => {
		const { store, session } = created(file());
		const { session: next, response } = persistCommand(
			store,
			toy.handle,
			session,
			add(session, 5),
			snapshot,
		);
		store.close();

		expect(response).toEqual({
			ok: true,
			position: 4,
			facts: expect.any(Array),
		});
		expect(storedFacts(file()).map(({ position }) => position)).toEqual([
			0, 1, 2, 3,
		]);
		expect(storedState()).toEqual({
			position: 4,
			state: JSON.stringify(next.state),
			last_key: encodeFact({ kind: "toy.add", payload: { n: 5 } }),
		});
		expect(
			peek(file(), (db) => db.prepare("SELECT game_date FROM meta").get()),
		).toEqual({ game_date: "2026-01-03" });
	});

	it("leaves nothing of a command that fails between its facts and its state", () => {
		const { store, session } = created(file());
		const before = { facts: storedFacts(file()), state: storedState() };
		const other = new DatabaseSync(file());
		other.exec(`CREATE TRIGGER fail BEFORE UPDATE ON state
			BEGIN SELECT RAISE(ABORT, 'disk full'); END`);

		expect(() =>
			persistCommand(store, toy.handle, session, add(session, 5), snapshot),
		).toThrow(/disk full/);
		expect({ facts: storedFacts(file()), state: storedState() }).toEqual(
			before,
		);

		// The session the caller kept is still the one on disk.
		other.exec("DROP TRIGGER fail");
		other.close();
		const { response } = persistCommand(
			store,
			toy.handle,
			session,
			add(session, 5),
			snapshot,
		);
		store.close();
		expect(response.ok).toBe(true);
		expect(storedFacts(file())).toHaveLength(4);
	});

	it("writes nothing for a rejected command", () => {
		const { store, session } = created(file());
		const before = { facts: storedFacts(file()), state: storedState() };
		const { session: next, response } = persistCommand(
			store,
			toy.handle,
			session,
			add(session, 0),
			snapshot,
		);
		store.close();
		expect(response.ok).toBe(false);
		expect(next).toBe(session);
		expect({ facts: storedFacts(file()), state: storedState() }).toEqual(
			before,
		);
	});

	it("refuses to write a command from a session behind the file", () => {
		const { store, session } = created(file());
		persistCommand(store, toy.handle, session, add(session, 5), snapshot);
		const before = { facts: storedFacts(file()), state: storedState() };

		// The old session still thinks the next fact takes position 2.
		expect(() =>
			persistCommand(store, toy.handle, session, add(session, 7), snapshot),
		).toThrow(/position/);
		store.close();
		expect({ facts: storedFacts(file()), state: storedState() }).toEqual(
			before,
		);
	});
});
