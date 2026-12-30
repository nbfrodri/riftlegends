import { randomUUID } from "node:crypto";
import {
	type CommandOf,
	type CoreError,
	type careerCommands,
	careerSessionCommands,
	careerSessionQueries,
	checkSavedCareer,
	type Response,
} from "@rift-legends/contracts";
import { seasonDate } from "@rift-legends/contracts/age";
import {
	type CareerReads,
	type CareerSetup,
	type CareerState,
	careerContent,
	careerDispatcher,
	careerStateWith,
	DILEMMAS,
	dayReached,
	type Fact,
	lastDayOf,
	openSession,
	parseCareer,
	readCareer,
	readRecords,
	type SeasonDay,
	type Session,
	saveCareer,
	upgradeCareer,
} from "@rift-legends/core";
import {
	type CareerFile,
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
import { careerPast } from "./career-history";
import { careerRanking, homeRanking, teamRanking } from "./career-ranking";
import {
	careerLeaders,
	careerManagerNews,
	careerStats,
	careerTrajectory,
	closedNegotiations,
	headToHead,
	playerHonours,
	playerRecords,
	readableMail,
	seasonNews,
	weekNews,
	windowMoves,
} from "./career-views";
import { failureOf } from "./careers";
import { closedSeries } from "./closed-series";
import type { HostResult, Report } from "./host";
import { type HostModule, sessionModule } from "./module";
import { type SessionOdds, sessionOdds } from "./odds";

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
	/** Where a bug outside a request is logged (#1160). */
	readonly report: Report;
}

/** The day the career has reached, as a date: 1 January until it has any. */
function gameDate({ career }: CareerState) {
	const season = career?.season.season;
	if (!season) throw new Error("A saved career has a season");
	const day = lastDayOf(career.season) ?? 0;
	return seasonDate(season.year, day);
}

/** What a career's file keeps of its state after each command. */
export const careerSnapshot: Snapshot<CareerState> = (state, previous) => ({
	...saveCareer(state, previous),
	gameDate: gameDate(state),
	reached: dayReached(state),
	simVersion: state.career?.versions.sim,
});

interface CareerSession {
	odds: SessionOdds;
	session: Session<CareerState>;
	/** The career's file, from `career.create` or `career.load` on. */
	store?: CareerFile;
	/** The id of that file, which an imported copy does not share with its state. */
	file?: string;
}

type Command = CommandOf<typeof careerSessionCommands.kinds>;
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
 * What `parse` gives from the JSON of a saved career. All of it comes from the
 * file, so any failure, as malformed JSON or a broken `$map` tag, is a damaged
 * career (#966, #1549).
 */
const parsed = <T>(parse: () => T): T => {
	try {
		return parse();
	} catch (error) {
		throw new CareerUnreadable(error);
	}
};

type Loaded = ReturnType<CareerStore["load"]>;

/**
 * The records of a saved career: those of closed seasons are read and parsed
 * one by one, as the check asks for them and lets them go (#1837). A row the
 * disk fails to read throws as it is: it says nothing of the career.
 */
function* recordsOf(
	inPlay: ReadonlyMap<string, unknown>,
	closed: Loaded["closedSeries"],
) {
	yield* inPlay;
	for (const row of closed) yield* parsed(() => readRecords([row]));
}

const parseSaved = (saved: Loaded) => {
	const career = parsed(() => parseCareer(saved));
	return { ...career, records: recordsOf(career.records, saved.closedSeries) };
};

/**
 * Why career `id` cannot be read, as the library takes it: rows this build
 * does not write are `career-invalid` and newer rules `career-too-new`. Any
 * other failure, as a lock or a disk error, goes on as it is: it says nothing
 * of the career (#1549).
 */
const readFailure = (id: string, error: unknown) => {
	if (error instanceof CareerUnreadable)
		return new CareerFileError("career-invalid", id);
	if (error instanceof Refused && error.error.code === "career-too-new")
		return new CareerFileError("career-too-new", id);
	return error;
};

const reject = (
	code: CoreError["code"],
	params: CoreError["params"] = {},
): HostResult => ({ ok: false, error: { code, params } });

export function careerModule(options: CareerOptions): HostModule & {
	/** Closes every career file and its sessions, the log checkpointed (G3). */
	close(): void;
	/**
	 * Reads an imported career as `career.load` would, or throws why it
	 * cannot be one: `career-too-new` or `career-invalid` (#810). A lock or
	 * a disk error is thrown as it is (#1549).
	 */
	readable(id: string, store: CareerStore): void;
	/** Ends the sessions that have the career file `id` open (#809). */
	release(id: string): void;
} {
	const sessions = new Map<number, CareerSession>();
	const setup = (reads: CareerReads = {}): CareerSetup => ({
		id: randomUUID(),
		gameVersion: options.gameVersion,
		schemaVersion: SCHEMA_VERSION,
		content: options.content,
		dilemmas: DILEMMAS,
		...reads,
	});
	const careers = () => {
		if (!options.library) throw new Error("The core has no careers folder");
		return options.library;
	};

	/**
	 * A saved career read into a session that has none, with this build's rules
	 * (P8). A state, a series record or a row this build does not write is a
	 * damaged career (#966, #972), refused before the core reads it.
	 */
	const readSaved = (
		{ id, state: { setup } }: Pick<Session<CareerState>, "id" | "state">,
		store: CareerStore,
	) => {
		const saved = store.load();
		const checked = checkSavedCareer(parseSaved(saved));
		if (!checked) throw new CareerUnreadable("Invalid saved career");
		const read: Session<CareerState> = {
			id,
			position: saved.position,
			state: readCareer(
				setup,
				checked,
				saved.boardFacts,
				store.moves(),
				saved.financeFacts,
				store.staffFacts(),
			),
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
				open.odds.cancel();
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
		let store: CareerFile;
		try {
			// The library stamps the career only once its rules are this build's.
			store = careers().open(id, (opened) => {
				loaded = readSaved(open.session, opened);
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

	return {
		...sessionModule(
			{
				catalogs: {
					commands: careerSessionCommands,
					queries: careerSessionQueries,
				},
				open: (sessionId): CareerSession => {
					/** Of the career this session has open by then (#2017). */
					const file = () => {
						if (!open.store) throw new Error("The career has no file yet");
						return open.store;
					};
					const reads = {
						developed: (year: number) =>
							file().factOfYear(year, "players.developed")?.players,
						recordRows: (fromYear?: number) =>
							file().recordRows(undefined, fromYear),
						past: (before: SeasonDay) => file().past(before),
					};
					const open: CareerSession = {
						session: openSession(sessionId, careerStateWith(setup(reads))),
						odds: sessionOdds(() => open.session.state, options.report),
					};
					return open;
				},
				end: (open) => open.store?.close(),
				query: (open, query) => {
					switch (query.kind) {
						case "career.headToHead":
							return {
								ok: true,
								view: headToHead(open, query.params.opponent),
							};
						case "career.playerRecords":
							return {
								ok: true,
								view: playerRecords(open, query.params.players),
							};
						case "career.playerHonours":
							return {
								ok: true,
								view: playerHonours(open, query.params.player),
							};
						case "career.titles":
						case "career.history":
						case "career.playerCareer":
						case "career.teamHistory":
							return careerPast(open, query);
						case "career.trajectory":
							return {
								ok: true,
								view: careerTrajectory(open, query.params.manager),
							};
						case "career.managerNews":
							return { ok: true, view: careerManagerNews(open) };
						case "career.news":
							return { ok: true, view: weekNews(open, query.params.at) };
						case "career.keptMail":
							return {
								ok: true,
								view: readableMail(open, query.params.before),
							};
						case "career.newsSeason":
							return { ok: true, view: seasonNews(open, query.params.year) };
						case "career.homeRanking":
							return { ok: true, view: homeRanking(open, query.params) };
						case "career.ranking":
							return { ok: true, view: careerRanking(open, query.params) };
						case "career.teamRanking":
							return { ok: true, view: teamRanking(open, query.params.team) };
						case "career.stats": {
							const { season, players } = query.params;
							return { ok: true, view: careerStats(open, season, players) };
						}
						case "career.leaders": {
							const { season, ...filter } = query.params;
							return { ok: true, view: careerLeaders(open, season, filter) };
						}
						case "career.copyStatus":
							return {
								ok: true,
								view: open.store?.copyStatus() ?? {
									copying: false,
									failed: null,
								},
							};
						case "season.seriesSummary":
						case "season.matchView":
							return (
								closedSeries(open, query) ??
								careerDispatcher.query(open.session, query)
							);
						case "market.closed":
							return { ok: true, view: closedNegotiations(open) };
						case "market.moves":
							return { ok: true, view: windowMoves(open) };
						default:
							return careerDispatcher.query(open.session, query);
					}
				},
				send: (open, command) =>
					command.kind === "career.load"
						? load(open, command)
						: run(open, command),
			},
			sessions,
		),
		close: () => {
			for (const { store, odds } of sessions.values()) {
				odds.cancel();
				store?.close();
			}
			sessions.clear();
		},
		release,
		readable: (id, store) => {
			try {
				readSaved({ id: 0, state: careerStateWith(setup()) }, store);
			} catch (error) {
				throw readFailure(id, error);
			}
		},
	};
}
