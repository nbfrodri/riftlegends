import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import {
	type CommandOf,
	type CoreError,
	careerSessionCommands,
	parseCommand,
	parseQuery,
	type Response,
} from "@rift-legends/contracts";
import {
	type CareerSetup,
	type CareerState,
	careerContent,
	careerDispatcher,
	careerStateWith,
	type Fact,
	openSession,
	readCareer,
	type Session,
	saveCareer,
	upgradeCareer,
} from "@rift-legends/core";
import {
	type CareerStore,
	CareerTooNew,
	createCareer,
	openCareer,
	persistCommand,
	recordOf,
	SCHEMA_VERSION,
	type Snapshot,
} from "@rift-legends/persistence";
import type { HostModule, HostResult } from "./host";

// The career sessions of the host (plan 13, #729): each career lives in
// `<folder>/<id>.sqlite`, every accepted command is on disk before the answer,
// and `career.load` reopens a career by its id, also after a restart.

export interface CareerOptions {
	/** Where the career files live: `userData/careers`. */
	readonly folder?: string | undefined;
	readonly gameVersion: string;
	/** The packaged content sets, which only `career.create` copies. */
	readonly content: CareerSetup["content"];
}

/** The day the career has reached, as a date: the last day it played. */
function gameDate({ career }: CareerState) {
	const season = career?.season.season;
	if (!season) throw new Error("A saved career has a season");
	const played = [...season.playedDays.values()];
	const day =
		career.season.dayLog?.day ?? (played.length ? Math.max(...played) : 0);
	return new Date(Date.UTC(season.year, 0, 1 + day)).toISOString().slice(0, 10);
}

/** What a career's file keeps of its state after each command. */
export const careerSnapshot: Snapshot<CareerState> = (state, previous) => ({
	...saveCareer(state, previous),
	gameDate: gameDate(state),
	simVersion: state.career?.versions.sim,
});

interface CareerSession {
	session: Session<CareerState>;
	/** The career's file, from `career.create` or `career.load` on. */
	store?: CareerStore;
}

type Command = CommandOf<typeof careerSessionCommands.kinds>;

const reject = (
	code: CoreError["code"],
	params: CoreError["params"] = {},
): HostResult => ({ ok: false, error: { code, params } });

export function careerModule(options: CareerOptions): HostModule & {
	/** Closes every career file, as the end of the process would. */
	close(): void;
} {
	const sessions = new Map<number, CareerSession>();
	const setup = (): CareerSetup => ({
		id: randomUUID(),
		gameVersion: options.gameVersion,
		schemaVersion: SCHEMA_VERSION,
		content: options.content,
	});
	const file = (id: string) => {
		if (!options.folder) throw new Error("The core has no careers folder");
		mkdirSync(options.folder, { recursive: true });
		return join(options.folder, `${id}.sqlite`);
	};

	/** Opens a career's file, or `null` if it is newer than the app (P7). */
	const openFile = (path: string) => {
		try {
			return openCareer(path);
		} catch (error) {
			if (error instanceof CareerTooNew) return null;
			throw error;
		}
	};

	/**
	 * `career.load`: reads the career into a session that has none (P9). A
	 * career saved with other rules goes on with this build's, and the upgrade
	 * is saved before the answer, which carries its fact (P8).
	 */
	const load = (
		open: CareerSession,
		{ expectedPosition, payload: { id } }: Command & { kind: "career.load" },
	): HostResult => {
		if (open.session.state.career) return reject("wrong-action");
		if (expectedPosition !== open.session.position)
			return reject("stale-position", { expected: open.session.position });
		const path = file(id);
		if (!existsSync(path)) return reject("unknown-career", { id });
		const store = openFile(path);
		if (!store) return reject("career-too-new");
		try {
			const saved = store.load();
			const read: Session<CareerState> = {
				id: open.session.id,
				position: saved.position,
				state: readCareer(setup(), saved),
				last: saved.last,
			};
			const upgraded = upgradeCareer(read);
			if (!upgraded.ok) {
				store.close();
				return { ok: false, error: upgraded.error };
			}
			if (upgraded.facts.length)
				store.save(recordOf(upgraded.session, careerSnapshot, read.state));
			// A career has one session: the last one that loaded it.
			for (const [sessionId, other] of sessions)
				if (other.session.state.career?.id === id) {
					other.store?.close();
					sessions.delete(sessionId);
				}
			open.session = upgraded.session;
			open.store = store;
			return {
				ok: true,
				position: upgraded.session.position,
				facts: [...upgraded.facts],
			};
		} catch (error) {
			store.close();
			throw error;
		}
	};

	/** A command of the core; `career.create` makes the career's file. */
	const run = (
		open: CareerSession,
		command: Exclude<Command, { kind: "career.load" }>,
	): Response<Fact> => {
		const { store, session } = open;
		if (store) {
			const handled = persistCommand(
				store,
				careerDispatcher.handle,
				session,
				command,
				careerSnapshot,
			);
			open.session = handled.session;
			return handled.response;
		}
		const handled = careerDispatcher.handle(session, command);
		const { career } = handled.session.state;
		if (career) {
			open.store = createCareer(file(career.id), {
				meta: {
					gameVersion: career.versions.game,
					contentVersion: career.versions.content,
					simVersion: career.versions.sim,
				},
				content: careerContent(handled.session.state),
				record: recordOf(handled.session, careerSnapshot, session.state),
			});
		}
		open.session = handled.session;
		return handled.response;
	};

	const unknownSession = (sessionId: number) =>
		reject("unknown-session", { sessionId });

	return {
		open: (sessionId) => {
			sessions.set(sessionId, {
				session: openSession(sessionId, careerStateWith(setup())),
			});
		},
		query: (raw) => {
			const parsed = parseQuery(careerDispatcher.catalogs.queries, raw);
			if (!parsed.ok) return parsed;
			const open = sessions.get(parsed.query.sessionId);
			if (!open) return unknownSession(parsed.query.sessionId);
			return careerDispatcher.query(open.session, parsed.query);
		},
		send: (raw) => {
			const parsed = parseCommand(careerSessionCommands, raw);
			if (!parsed.ok) return parsed;
			const { command } = parsed;
			const open = sessions.get(command.sessionId);
			if (!open) return unknownSession(command.sessionId);
			return command.kind === "career.load"
				? load(open, command)
				: run(open, command);
		},
		close: () => {
			for (const { store } of sessions.values()) store?.close();
			sessions.clear();
		},
	};
}
