import {
	type Catalog,
	type CoreError,
	HUMAN_SERIES_COMMANDS,
	HUMAN_SERIES_QUERIES,
	parseCommand,
	parseQuery,
	type Response,
} from "@rift-legends/contracts";
import {
	CONTENT_VERSION,
	type Dispatcher,
	debugDispatcher,
	draftDispatcher,
	draftStateWith,
	type Fact,
	initialDebugState,
	isHumanSeriesOn,
	loadRealContent,
	openSession,
	packagedDraftContent,
	packagedMatchContent,
	type Session,
	seasonDispatcher,
	seasonStateWith,
} from "@rift-legends/core";

/** Larger messages are rejected before parsing (plan 04, P2). */
export const MAX_MESSAGE_BYTES = 1024 * 1024;

/** What main sends to the core process. */
export type HostRequest =
	| { id: number; op: "open" }
	| { id: number; op: "send" | "query"; body: string };

export type HostResult =
	| { ok: true; sessionId: number }
	| Response<Fact>
	| { ok: true; view: unknown }
	| { ok: false; error: CoreError };

export interface HostReply {
	id: number | null;
	result: HostResult;
}

const invalid = (path: string): HostResult => ({
	ok: false,
	error: { code: "invalid-command", params: { path } },
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const readBody = (body: unknown): unknown => {
	if (typeof body !== "string") throw new Error("body");
	if (new TextEncoder().encode(body).length > MAX_MESSAGE_BYTES) {
		throw new Error("size");
	}
	return JSON.parse(body);
};

/** A dispatcher with the state a new session starts from (plan 04). */
interface ModuleDefinition<S, CC extends Catalog, QC extends Catalog> {
	/**
	 * Whether a command or query `kind` belongs to this module; `params` is
	 * the raw query params, for kinds that two modules share.
	 */
	owns(kind: string, params?: unknown): boolean;
	/** Takes a kind from the other modules while the module's state asks for it. */
	claims?(kind: string, state: S): boolean;
	dispatcher: Dispatcher<S, CC, QC>;
	initialState: () => S;
}

/** A module as the host sees it: it keeps its own sessions, of its own state. */
interface HostModule {
	owns(kind: string, params?: unknown): boolean;
	claims(kind: string, sessionId: unknown): boolean;
	open(sessionId: number): void;
	query(raw: unknown): HostResult;
	send(raw: unknown): HostResult;
}

const unknownSession = (sessionId: number): HostResult => ({
	ok: false,
	error: { code: "unknown-session", params: { sessionId } },
});

const hostModule = <S, CC extends Catalog, QC extends Catalog>({
	owns,
	claims,
	dispatcher,
	initialState,
}: ModuleDefinition<S, CC, QC>): HostModule => {
	const sessions = new Map<number, Session<S>>();
	return {
		owns,
		claims: (kind, sessionId) => {
			const session = sessions.get(sessionId as number);
			return session !== undefined && claims?.(kind, session.state) === true;
		},
		open: (sessionId) => {
			sessions.set(sessionId, openSession(sessionId, initialState()));
		},
		query: (raw) => {
			const parsed = parseQuery(dispatcher.catalogs.queries, raw);
			if (!parsed.ok) return parsed;
			const session = sessions.get(parsed.query.sessionId);
			if (!session) return unknownSession(parsed.query.sessionId);
			return dispatcher.query(session, parsed.query);
		},
		send: (raw) => {
			const parsed = parseCommand(dispatcher.catalogs.commands, raw);
			if (!parsed.ok) return parsed;
			const session = sessions.get(parsed.command.sessionId);
			if (!session) return unknownSession(parsed.command.sessionId);
			const { session: next, response } = dispatcher.handle(
				session,
				parsed.command,
			);
			sessions.set(session.id, next);
			return response;
		},
	};
};

/**
 * The core's side of the IPC: validates every message, owns the sessions and
 * runs the dispatchers. Messages are handled one at a time, in arrival order.
 * A session holds one state per module; a message goes to the module that
 * owns its `kind`, and the first module takes whatever nobody owns.
 */
const createHost = (modules: readonly [HostModule, ...HostModule[]]) => {
	let nextSessionId = 1;

	const moduleOf = (raw: unknown) => {
		const kind = isRecord(raw) && typeof raw.kind === "string" ? raw.kind : "";
		const params = isRecord(raw) ? raw.params : undefined;
		const sessionId = isRecord(raw) ? raw.sessionId : undefined;
		const claimed = modules.find((m) => m.claims(kind, sessionId));
		return claimed ?? modules.find((m) => m.owns(kind, params)) ?? modules[0];
	};

	const run = (message: Record<string, unknown>): HostResult => {
		if (message.op === "open") {
			const sessionId = nextSessionId++;
			for (const m of modules) m.open(sessionId);
			return { ok: true, sessionId };
		}
		if (message.op !== "send" && message.op !== "query") return invalid("op");

		let raw: unknown;
		try {
			raw = readBody(message.body);
		} catch {
			return invalid("body");
		}
		const module = moduleOf(raw);
		return message.op === "query" ? module.query(raw) : module.send(raw);
	};

	return {
		receive(message: unknown): HostReply {
			if (!isRecord(message) || !Number.isSafeInteger(message.id)) {
				return { id: null, result: invalid("id") };
			}
			return { id: message.id as number, result: run(message) };
		},
	};
};

/**
 * The game's host: the draft catalog with the packaged content loaded in each
 * session (plan 09) and the real content a series can name (plan 11), plus the debug catalog that the renderer probe and the
 * IPC E2E use (plan 04).
 */
export const createCoreHost = () =>
	createHost([
		hostModule({
			// `series.summary` and `match.view` of a season series name it with `series`.
			owns: (kind, params) =>
				/^(season|competition|team|tournament)\./.test(kind) ||
				((kind === "series.summary" || kind === "match.view") &&
					isRecord(params) &&
					"series" in params),
			// While the user's series is on, the draft flow runs on the season;
			// once it ends, its screens still read it until the next one starts.
			claims: (kind, state) =>
				HUMAN_SERIES_COMMANDS.includes(kind)
					? isHumanSeriesOn(state)
					: HUMAN_SERIES_QUERIES.includes(kind) && state.human !== undefined,
			dispatcher: seasonDispatcher,
			initialState: () =>
				seasonStateWith(function* () {
					yield {
						content: packagedDraftContent,
						match: packagedMatchContent,
						version: CONTENT_VERSION,
					};
					const { draft: content, match, version } = loadRealContent();
					yield { content, match, version };
				}),
		}),
		hostModule({
			owns: (kind) => !kind.startsWith("debug."),
			dispatcher: draftDispatcher,
			initialState: () =>
				draftStateWith(packagedDraftContent, packagedMatchContent, {
					real: () => {
						const { draft, match, season } = loadRealContent();
						return { content: draft, match, season };
					},
				}),
		}),
		hostModule({
			owns: (kind) => kind.startsWith("debug."),
			dispatcher: debugDispatcher,
			initialState: () => initialDebugState,
		}),
	]);
