import { join } from "node:path";
import { encodeFact } from "@rift-legends/contracts";
import type { Session } from "@rift-legends/core";
import { describe, expect, it } from "vitest";
import { type CareerStore, openCareer, persistCommand } from "../index";
import {
	add,
	created,
	snapshot,
	storedFacts,
	type Toy,
	tempDir,
	toy,
} from "./toy";

const dir = tempDir();
const file = () => join(dir(), "career.sqlite");

/** Reopens the file and rebuilds the session, as the host will on load. */
const reopen = (): { store: CareerStore; session: Session<Toy> } => {
	const store = openCareer(file());
	const { position, state, last } = store.load();
	return {
		store,
		session: { id: 1, position, state: JSON.parse(state), last },
	};
};

const bytes = (facts: readonly object[]) => facts.map(encodeFact);

// P3: a retry after reopening is answered from the file.
describe("retry after reopening", () => {
	it("answers the same facts without applying the command again", () => {
		const first = created(file());
		const sent = add(first.session, 5);
		const { response } = persistCommand(
			first.store,
			toy.handle,
			first.session,
			sent,
			snapshot,
		);
		first.store.close();
		const before = storedFacts(file());

		const { store, session } = reopen();
		expect(session.state).toEqual({ total: 6, day: 2 });
		const retry = persistCommand(store, toy.handle, session, sent, snapshot);
		store.close();

		if (!retry.response.ok || !response.ok) throw new Error("rejected");
		expect(bytes(retry.response.facts)).toEqual(bytes(response.facts));
		expect(retry.response.position).toBe(response.position);
		expect(retry.session).toBe(session);
		expect(storedFacts(file())).toEqual(before);
	});

	it("answers the first command of the career too", () => {
		const first = created(file());
		first.store.close();
		const { store, session } = reopen();
		const retry = persistCommand(
			store,
			toy.handle,
			session,
			add(session, 1, 0),
			snapshot,
		);
		store.close();
		if (!retry.response.ok || !first.session.last) throw new Error("rejected");
		expect(bytes(retry.response.facts)).toEqual(
			bytes(first.session.last.facts),
		);
		expect(storedFacts(file())).toHaveLength(2);
	});

	it("rejects another command with the same expected position", () => {
		const first = created(file());
		persistCommand(
			first.store,
			toy.handle,
			first.session,
			add(first.session, 5),
			snapshot,
		);
		first.store.close();
		const before = storedFacts(file());

		const { store, session } = reopen();
		const other = persistCommand(
			store,
			toy.handle,
			session,
			add(session, 9, 2),
			snapshot,
		);
		store.close();
		expect(other.response).toEqual({
			ok: false,
			error: { code: "stale-position", params: { expected: 4 } },
		});
		expect(storedFacts(file())).toEqual(before);
	});
});
