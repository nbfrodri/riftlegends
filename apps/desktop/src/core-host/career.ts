import { randomUUID } from "node:crypto";
import {
	type CareerHeadToHead,
	type CareerPlayerRecords,
	type CareerTrajectory,
	type CommandOf,
	type CoreError,
	type careerCommands,
	careerSessionCommands,
	careerSessionQueries,
	checkSavedCareer,
	parseCommand,
	parseQuery,
	type QueryOf,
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
	parseCareer,
	readCareer,
	type Session,
	saveCareer,
	trajectory,
	upgradeCareer,
} from "@rift-legends/core";
import {
	CareerFileError,
	type CareerLibrary,
	type CareerStore,
	CareerUnreadable,
	persistCommand,
	recordOf,
	SCHEMA_VERSION,
	type Snapshot,
	saveFailure,
} from "@rift-legends/persistence";
import { failureOf } from "./careers";
import type { HostModule, HostResult } from "./host";

// The career sessions of the host (plan 13, #729): each career lives in
// `<folder>/<id>.sqlite`, every accepted command is on disk before the answer,
// and `career.load` reopens a career by its id, also after a restart. The
// career library (plan 28) creates, checks and opens the files.

export interface CareerOptions {
	/** The careers of `userData/careers`. */
	readonly library?: CareerLibrary | undefined;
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
	/** The id of that file, which an imported copy does not share with its state. */
	file?: string;
}

type Command = CommandOf<typeof careerSessionCommands.kinds>;
type Query = QueryOf<typeof careerSessionQueries.kinds>;
type CoreCommand = Exclude<Command, { kind: "career.load" }>;
type Upgraded = Extract<ReturnType<typeof upgradeCareer>, { ok: true }>;

/** A career the core refuses to load, such as one of newer rules (P7). */
class Refused extends Error {
	constructor(readonly error: CoreError) {
		super(error.code);
	}
}

/** The command as the core takes it: `career.create` without its label (N2). */
const coreCommand = (
	command: CoreCommand,
): CommandOf<typeof careerCommands.kinds> => {
	if (command.kind !== "career.create") return command;
	const { name: _name, ironman: _ironman, ...payload } = command.payload;
	return { ...command, payload };
};

/**
 * `career.headToHead` (plan 14, S1): the season's series and games of the
 * user's team against `opponent`, from the projection the file keeps (#731).
 */
function headToHead(
	{ session, store }: CareerSession,
	opponent: string,
): CareerHeadToHead | null {
	const career = session.state.career;
	const year = career?.season.season?.year;
	if (!career || !store || year === undefined) return null;
	const { team } = career;
	const row = store
		.projections()
		.headToHead.find(
			({ year: season, teams }) =>
				season === year && teams.includes(team) && teams.includes(opponent),
		);
	if (!row) return { year, series: [0, 0], games: [0, 0] };
	const mine = row.teams.indexOf(team);
	const theirs = 1 - mine;
	return {
		year,
		series: [row.series[mine] ?? 0, row.series[theirs] ?? 0],
		games: [row.games[mine] ?? 0, row.games[theirs] ?? 0],
	};
}

/**
 * `career.playerRecords` (#764): wins and losses of each of `players` with
 * each champion, over every season, from the player projection (#731).
 */
function playerRecords(
	{ session, store }: CareerSession,
	players: readonly string[],
): CareerPlayerRecords | null {
	if (!session.state.career || !store) return null;
	const rows = new Map<string, CareerPlayerRecords[number]>();
	for (const { player, champion, games, wins } of store.projections().players) {
		if (!players.includes(player)) continue;
		const key = `${player}\u0000${champion}`;
		const row = rows.get(key) ?? { player, champion, won: 0, lost: 0 };
		rows.set(key, {
			...row,
			won: row.won + wins,
			lost: row.lost + games - wins,
		});
	}
	return [...rows.values()];
}

/** `career.trajectory` (plan 14 §6, Y1): from the trajectory projection. */
function careerTrajectory({
	session,
	store,
}: CareerSession): CareerTrajectory | null {
	if (!session.state.career || !store) return null;
	return trajectory(store.projections());
}

const reject = (
	code: CoreError["code"],
	params: CoreError["params"] = {},
): HostResult => ({ ok: false, error: { code, params } });

export function careerModule(options: CareerOptions): HostModule & {
	/** Closes every career file and its sessions, the log checkpointed (G3). */
	close(): void;
	/**
	 * Reads an imported career as `career.load` would, or throws why it
	 * cannot be one: `career-too-new` or `career-invalid` (#810).
	 */
	readable(id: string, store: CareerStore): void;
	/** Ends the sessions that have the career file `id` open (#809). */
	release(id: string): void;
} {
	const sessions = new Map<number, CareerSession>();
	const setup = (): CareerSetup => ({
		id: randomUUID(),
		gameVersion: options.gameVersion,
		schemaVersion: SCHEMA_VERSION,
		content: options.content,
	});
	const careers = () => {
		if (!options.library) throw new Error("The core has no careers folder");
		return options.library;
	};

	/**
	 * A saved career read into session `id`, with this build's rules (P8). A
	 * state, a series record or a row this build does not write is a damaged
	 * career (#966, #972), refused before the core reads it.
	 */
	const readSaved = (id: number, store: CareerStore) => {
		const damaged = new Refused({ code: "career-damaged", params: {} });
		let saved: ReturnType<CareerStore["load"]>;
		try {
			saved = store.load();
		} catch (error) {
			throw error instanceof CareerUnreadable ? damaged : error;
		}
		const checked = checkSavedCareer(parseCareer(saved));
		if (!checked) throw damaged;
		const read: Session<CareerState> = {
			id,
			position: saved.position,
			state: readCareer(setup(), { ...checked, content: saved.content }),
			last: saved.last,
		};
		const upgraded = upgradeCareer(read);
		if (!upgraded.ok) throw new Refused(upgraded.error);
		return { read, ...upgraded };
	};

	/** Ends the sessions that have the career file `id` open. */
	const release = (id: string) => {
		for (const [sessionId, open] of sessions)
			if (open.file === id) {
				open.store?.close();
				sessions.delete(sessionId);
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
		// A career has one session: the last one that loads it.
		release(id);
		let loaded: ({ read: Session<CareerState> } & Upgraded) | undefined;
		let store: CareerStore;
		try {
			// The library stamps the career only once its rules are this build's.
			store = careers().open(id, (opened) => {
				loaded = readSaved(open.session.id, opened);
			});
		} catch (error) {
			// A disk that cannot take the copy before an upgrade (#1160).
			return error instanceof Refused
				? { ok: false, error: error.error }
				: failureOf(error);
		}
		if (!loaded) throw new Error("The library opened a career it did not read");
		const { read, session, facts } = loaded;
		try {
			if (facts.length)
				store.save(recordOf(session, careerSnapshot, read.state));
		} catch (error) {
			store.close();
			return failureOf(error);
		}
		open.session = session;
		open.store = store;
		open.file = id;
		return { ok: true, position: session.position, facts: [...facts] };
	};

	/** A command of the core; `career.create` makes the career's file. */
	const run = (open: CareerSession, command: CoreCommand): Response<Fact> => {
		const { store, session } = open;
		if (store) {
			const handled = persistCommand(
				store,
				careerDispatcher.handle,
				session,
				coreCommand(command),
				careerSnapshot,
			);
			open.session = handled.session;
			return handled.response;
		}
		const handled = careerDispatcher.handle(session, coreCommand(command));
		const { career } = handled.session.state;
		if (career && command.kind === "career.create") {
			const { name, ironman, team, content } = command.payload;
			try {
				open.store = careers().create(career.id, {
					meta: {
						gameVersion: career.versions.game,
						contentVersion: career.versions.content,
						simVersion: career.versions.sim,
					},
					label: { name, ironman, team, contentLabel: content },
					content: careerContent(handled.session.state),
					record: recordOf(handled.session, careerSnapshot, session.state),
				});
				open.file = career.id;
			} catch (error) {
				// The session stays without a career, so it can try again (G2).
				const reason = saveFailure(error);
				if (!reason) throw error;
				return {
					ok: false,
					error: { code: "save-failed", params: { reason } },
				};
			}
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
		end: (sessionId) => {
			sessions.get(sessionId)?.store?.close();
			sessions.delete(sessionId);
		},
		query: (raw) => {
			const parsed = parseQuery(careerSessionQueries, raw);
			if (!parsed.ok) return parsed;
			const query: Query = parsed.query;
			const open = sessions.get(query.sessionId);
			if (!open) return unknownSession(query.sessionId);
			if (query.kind === "career.headToHead")
				return { ok: true, view: headToHead(open, query.params.opponent) };
			if (query.kind === "career.playerRecords")
				return { ok: true, view: playerRecords(open, query.params.players) };
			if (query.kind === "career.trajectory")
				return { ok: true, view: careerTrajectory(open) };
			return careerDispatcher.query(open.session, query);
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
		release,
		readable: (id, store) => {
			try {
				readSaved(0, store);
			} catch (error) {
				const newer =
					error instanceof Refused && error.error.code === "career-too-new";
				throw new CareerFileError(
					newer ? "career-too-new" : "career-invalid",
					id,
				);
			}
		},
	};
}
