import {
	type Catalog,
	type CommandCatalog,
	type CommandOf,
	oddsQueries,
	parseCommand,
	parseQuery,
	type QueryCatalog,
	type QueryOf,
} from "@rift-legends/contracts";
import { type Dispatcher, openSession, type Session } from "@rift-legends/core";
import type { HostResult } from "./host";
import type { SessionOdds } from "./odds";

/** A module as the host sees it: its catalogs, run on its own sessions. */
export interface HostModule {
	open(sessionId: number): void;
	/** Forgets the session and closes what it holds, such as a career's file. */
	end(sessionId: number): void;
	query(raw: unknown): HostResult;
	send(raw: unknown): HostResult;
}

const isOdds = (raw: unknown) =>
	raw && typeof raw === "object" && "kind" in raw && raw.kind === "odds.view";

export const unknownSession = (sessionId: number): HostResult => ({
	ok: false,
	error: { code: "unknown-session", params: { sessionId } },
});

/**
 * What a module does with its sessions. Each message reaches `query` or
 * `send` already checked against the module's catalogs and with the session
 * it names, which `open` started (plan 13, P2).
 */
export interface SessionHandlers<E, CC extends Catalog, QC extends Catalog> {
	readonly catalogs: {
		readonly commands: CommandCatalog<CC>;
		readonly queries: QueryCatalog<QC>;
	};
	/** What a new session holds. */
	open(sessionId: number): E;
	/** Closes what an ended session holds. */
	end?(open: E): void;
	query(open: E, query: QueryOf<QC>): HostResult;
	send(open: E, command: CommandOf<CC>): HostResult;
}

/**
 * Routes each message to its session in `sessions`, which the module may
 * also read and end on its own, as a career does when it closes (#948).
 */
export const sessionModule = <
	E extends { odds?: SessionOdds | undefined },
	CC extends Catalog,
	QC extends Catalog,
>(
	handlers: SessionHandlers<E, CC, QC>,
	sessions = new Map<number, E>(),
): HostModule => ({
	open: (sessionId) => {
		sessions.set(sessionId, handlers.open(sessionId));
	},
	end: (sessionId) => {
		const open = sessions.get(sessionId);
		open?.odds?.cancel();
		if (open) handlers.end?.(open);
		sessions.delete(sessionId);
	},
	query: (raw) => {
		if (isOdds(raw)) {
			const parsed = parseQuery(oddsQueries, raw);
			if (!parsed.ok) return parsed;
			const open = sessions.get(parsed.query.sessionId);
			if (!open) return unknownSession(parsed.query.sessionId);
			if (open.odds) return open.odds.query(parsed.query.params);
		}
		const parsed = parseQuery(handlers.catalogs.queries, raw);
		if (!parsed.ok) return parsed;
		const open = sessions.get(parsed.query.sessionId);
		if (!open) return unknownSession(parsed.query.sessionId);
		return handlers.query(open, parsed.query);
	},
	send: (raw) => {
		const parsed = parseCommand(handlers.catalogs.commands, raw);
		if (!parsed.ok) return parsed;
		const open = sessions.get(parsed.command.sessionId);
		if (!open) return unknownSession(parsed.command.sessionId);
		const result = handlers.send(open, parsed.command);
		if (result.ok) open.odds?.cancel();
		return result;
	},
});

/** A dispatcher with the state each new session of the module starts from. */
export const hostModule = <S, CC extends Catalog, QC extends Catalog>(
	dispatcher: Dispatcher<S, CC, QC>,
	initialState: () => S,
	odds?: (state: () => S) => SessionOdds,
): HostModule =>
	sessionModule<{ session: Session<S>; odds: SessionOdds | undefined }, CC, QC>(
		{
			catalogs: dispatcher.catalogs,
			open: (sessionId) => {
				const open: { session: Session<S>; odds: SessionOdds | undefined } = {
					session: openSession(sessionId, initialState()),
					odds: odds?.(() => open.session.state),
				};
				return open;
			},
			query: (open, query) => dispatcher.query(open.session, query),
			send: (open, command) => {
				const { session, response } = dispatcher.handle(open.session, command);
				open.session = session;
				return response;
			},
		},
	);
