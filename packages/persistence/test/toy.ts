import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { CONTRACT_VERSION } from "@rift-legends/contracts";
import {
	createDispatcher,
	openSession,
	type Session,
} from "@rift-legends/core";
import { afterEach } from "vitest";
import {
	type CareerMeta,
	createCareer,
	recordOf,
	type Snapshot,
} from "../index";

/** A toy career: a counter and the day of the game it has reached. */
export type Toy = { total: number; day: number };

export const toy = createDispatcher<Toy>({
	commands: {
		"toy.add": (state, { n }: { n: number }) =>
			n > 0
				? {
						ok: true,
						state: { total: state.total + n, day: state.day + 1 },
						facts: [
							{ type: "toy.added", n, total: state.total + n },
							{ type: "toy.dayEnded", day: state.day + 1 },
						],
					}
				: { ok: false, error: { code: "invalid-command", params: { n } } },
		// Emits the given facts as they are: for checking the stored bytes.
		"toy.emit": (state, { facts }: { facts: Record<string, unknown>[] }) => ({
			ok: true,
			state,
			facts: facts.map(({ position: _, ...fact }) => ({
				type: "toy.x",
				...fact,
			})),
		}),
		// Halves the total, which emits a fraction when the total is odd.
		"toy.halve": (state) => ({
			ok: true,
			state,
			facts: [{ type: "toy.halved", total: state.total / 2 }],
		}),
	},
	queries: {},
});

export const start = (): Session<Toy> => openSession(1, { total: 0, day: 0 });

export const add = (
	session: Session<Toy>,
	n: number,
	at = session.position,
) => ({
	v: CONTRACT_VERSION,
	kind: "toy.add",
	sessionId: session.id,
	expectedPosition: at,
	payload: { n },
});

const command = (session: Session<Toy>, kind: string, payload: object) => ({
	v: CONTRACT_VERSION,
	kind,
	sessionId: session.id,
	expectedPosition: session.position,
	payload,
});

export const emit = (session: Session<Toy>, facts: readonly object[]) =>
	command(session, "toy.emit", { facts });

export const halve = (session: Session<Toy>) =>
	command(session, "toy.halve", {});

export const snapshot: Snapshot<Toy> = (state) => ({
	state: JSON.stringify(state),
	gameDate: `2026-01-${String(state.day + 1).padStart(2, "0")}`,
});

export const meta: CareerMeta = {
	gameVersion: "0.1.0",
	contentVersion: 64769372,
	simVersion: 22,
};

export const content = { teams: [{ id: "t1", name: "Forge" }], season: 2026 };

type Command = ReturnType<typeof add>;

/** Creates a career from its first command, as `career.create` will. */
export const created = (
	path: string,
	first: (session: Session<Toy>) => Command = (session) => add(session, 1),
) => {
	const { session } = toy.handle(start(), first(start()));
	const store = createCareer(path, {
		meta,
		content,
		record: recordOf(session, snapshot),
	});
	return { store, session };
};

/** Reads the file through its own connection, as another process would. */
export const peek = <T>(path: string, read: (db: DatabaseSync) => T): T => {
	const db = new DatabaseSync(path, { readOnly: true });
	try {
		return read(db);
	} finally {
		db.close();
	}
};

export const storedFacts = (path: string) =>
	peek(path, (db) =>
		db
			.prepare("SELECT position, type, fact FROM facts ORDER BY position")
			.all(),
	) as { position: number; type: string; fact: string }[];

/** A fresh directory per test, removed after it. */
export const tempDir = (): (() => string) => {
	let dir: string | undefined;
	afterEach(() => {
		if (dir) rmSync(dir, { recursive: true, force: true });
		dir = undefined;
	});
	return () => {
		dir ??= mkdtempSync(join(tmpdir(), "rift-persistence-"));
		return dir;
	};
};
