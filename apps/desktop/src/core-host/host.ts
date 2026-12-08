import {
	type CareersResult,
	type Catalog,
	CONTRACT_VERSION,
	type CoreError,
	type CoreModule,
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
	loadRealContent,
	openSession,
	packagedDraftContent,
	packagedMatchContent,
	type Session,
	seasonDispatcher,
	seasonStateWith,
} from "@rift-legends/core";
import { careerLibrary } from "@rift-legends/persistence";
import { type CareerOptions, careerModule } from "./career";
import { careerFiles, careersOperation } from "./careers";

/** Larger messages are rejected before parsing (plan 04, P2). */
export const MAX_MESSAGE_BYTES = 1024 * 1024;

/** What main sends to the core process. */
export type HostRequest =
	| { id: number; op: "open"; module: CoreModule }
	| { id: number; op: "send" | "query" | "library"; body: string }
	/** The renderer is done with a session (plan 14, M5). */
	| { id: number; op: "end"; sessionId: number }
	/** Only main sends these, with the path of its dialog (plan 28, #810). */
	| { id: number; op: "export"; career: string; path: string }
	| { id: number; op: "import"; path: string }
	/** Main quits: close the career files (plan 28, G3). */
	| { id: number; op: "close" };

export type HostResult =
	| { ok: true }
	| { ok: true; sessionId: number }
	| Response<Fact>
	| { ok: true; view: unknown }
	| CareersResult
	| { ok: true; id: string }
	| { ok: false; error: CoreError };

export interface HostReply {
	id: number | null;
	result: HostResult;
}

const invalid = (path: string): HostResult => ({
	ok: false,
	error: { code: "invalid-command", params: { path } },
});

/** What a request whose handler threw answers: a bug, not a refusal (#1160). */
const internalError: HostResult = {
	ok: false,
	error: { code: "internal-error", params: {} },
};

/** Logs a request whose handler threw, by its kind, with the error's stack. */
export type Report = (kind: string, error: unknown) => void;

const reportToLog: Report = (kind, error) => {
	console.error(`The core failed to handle ${kind}`, error);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** A message's id or session id: an integer JavaScript holds exactly. */
const isSafeInteger = (value: unknown): value is number =>
	Number.isSafeInteger(value);

const readBody = (body: unknown): unknown => {
	if (typeof body !== "string") throw new Error("body");
	if (new TextEncoder().encode(body).length > MAX_MESSAGE_BYTES) {
		throw new Error("size");
	}
	return JSON.parse(body);
};

/** A module as the host sees it: its catalogs, run on its own sessions. */
export interface HostModule {
	open(sessionId: number): void;
	/** Forgets the session and closes what it holds, such as a career's file. */
	end(sessionId: number): void;
	query(raw: unknown): HostResult;
	send(raw: unknown): HostResult;
}

const unknownSession = (sessionId: number): HostResult => ({
	ok: false,
	error: { code: "unknown-session", params: { sessionId } },
});

/** A dispatcher with the state each new session of the module starts from. */
const hostModule = <S, CC extends Catalog, QC extends Catalog>(
	dispatcher: Dispatcher<S, CC, QC>,
	initialState: () => S,
): HostModule => {
	const sessions = new Map<number, Session<S>>();
	return {
		open: (sessionId) => {
			sessions.set(sessionId, openSession(sessionId, initialState()));
		},
		end: (sessionId) => {
			sessions.delete(sessionId);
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
 * Each session is opened for one module, and its messages go to that module
 * whatever their kind or the session's state (plan 13, P2).
 */
const createHost = (
	modules: Readonly<Record<CoreModule, HostModule>>,
	{
		library,
		files,
		close,
		report,
	}: {
		/** The career library's operation, on files rather than sessions. */
		library: (raw: unknown) => Promise<HostResult>;
		/** Main's exports and imports, with the paths of its dialogs. */
		files: ReturnType<typeof careerFiles>;
		close: () => void;
		report: Report;
	},
) => {
	let nextSessionId: number | undefined;
	const moduleOf = new Map<number, HostModule>();
	const isModule = (name: unknown): name is CoreModule =>
		typeof name === "string" && Object.hasOwn(modules, name);

	const run = (message: Record<string, unknown>): HostResult => {
		if (message.op === "open") {
			if (!isModule(message.module)) return invalid("module");
			// Main's request IDs increase across core restarts. The first open
			// starts above every session the old core could have allocated.
			if (typeof message.id !== "number") return invalid("id");
			nextSessionId ??= message.id;
			const sessionId = nextSessionId++;
			const module = modules[message.module];
			module.open(sessionId);
			moduleOf.set(sessionId, module);
			return { ok: true, sessionId };
		}
		if (message.op === "end") {
			const { sessionId } = message;
			if (!isSafeInteger(sessionId)) return invalid("sessionId");
			const module = moduleOf.get(sessionId);
			if (!module) return unknownSession(sessionId);
			module.end(sessionId);
			moduleOf.delete(sessionId);
			return { ok: true };
		}
		// Messages run in order, so the commands sent before it are saved.
		if (message.op === "close") {
			close();
			return { ok: true };
		}
		if (message.op !== "send" && message.op !== "query") return invalid("op");

		let raw: unknown;
		try {
			raw = readBody(message.body);
		} catch {
			return invalid("body");
		}
		const sessionId = isRecord(raw) ? raw.sessionId : undefined;
		let module = isSafeInteger(sessionId) ? moduleOf.get(sessionId) : undefined;
		if (!module) {
			if (
				isRecord(raw) &&
				raw.v === CONTRACT_VERSION &&
				isSafeInteger(sessionId)
			)
				return unknownSession(sessionId);
			// No session, so no catalog: any module's parse reports the version or the shape.
			module = modules.debug;
		}
		return message.op === "query" ? module.query(raw) : module.send(raw);
	};

	const receive = (message: unknown): HostReply => {
		if (!isRecord(message) || !isSafeInteger(message.id)) {
			return { id: null, result: invalid("id") };
		}
		return { id: message.id, result: run(message) };
	};

	/** A request of the career library, which may wait for a career's copies. */
	const fromLibrary = async (body: unknown) => {
		let raw: unknown;
		try {
			raw = readBody(body);
		} catch {
			return invalid("body");
		}
		return library(raw);
	};

	/** Waits for an export, which copies a few pages at a time, or a library request. */
	const handleOne = async (message: unknown): Promise<HostReply> => {
		if (isRecord(message) && isSafeInteger(message.id)) {
			const { id } = message;
			if (message.op === "library")
				return { id, result: await fromLibrary(message.body) };
			if (message.op === "export")
				return { id, result: await files.export(message) };
			if (message.op === "import") return { id, result: files.import(message) };
		}
		return receive(message);
	};

	/** A request's op and, when its body names one, its kind or action. */
	const kindOf = (message: unknown) => {
		if (!isRecord(message)) return "a message";
		const op = String(message.op);
		try {
			const raw = readBody(message.body);
			const kind = isRecord(raw) ? (raw.kind ?? raw.action) : undefined;
			return typeof kind === "string" ? `${op} ${kind}` : op;
		} catch {
			return op;
		}
	};

	/** Every request gets one answer, even if its handler throws (#1160). */
	const answer = async (message: unknown): Promise<HostReply> => {
		try {
			return await handleOne(message);
		} catch (error) {
			report(kindOf(message), error);
			const id =
				isRecord(message) && isSafeInteger(message.id) ? message.id : null;
			return { id, result: internalError };
		}
	};

	let queue: Promise<unknown> = Promise.resolve();

	return {
		receive,
		/**
		 * Any message, exports and imports too. Each one is handled after the
		 * ones that came before it, as `receive` does, even while an export
		 * waits for its copy. It never rejects: a handler that throws answers
		 * `internal-error`.
		 */
		handle(message: unknown): Promise<HostReply> {
			const reply = queue.then(() => answer(message));
			queue = reply;
			return reply;
		},
		/** Closes the files the sessions hold. */
		close,
	};
};

/** The real content set, as a quick-draft series can name it (plan 11). */
const realDraft = () => {
	const { draft, match, season } = loadRealContent();
	return { content: draft, match, season };
};

/** A quick-draft state with the packaged content and the real one on demand. */
const draftState = () =>
	draftStateWith(packagedDraftContent, packagedMatchContent, {
		real: realDraft,
	});

/** The packaged content sets a new career copies (plan 13, P6). */
const packagedSets = {
	fictional: () => ({
		content: packagedDraftContent,
		match: packagedMatchContent,
		version: CONTENT_VERSION,
	}),
	real: () => {
		const { draft: content, match, version, season } = loadRealContent();
		return { content, match, version, season };
	},
};

/**
 * The game's host: the quick draft with the packaged content and the real
 * content a series can name (plan 09, plan 11), the seasons (plan 12), the
 * careers saved in `careers` (plan 13), and the debug catalog that the
 * renderer probe and the IPC E2E use (plan 04). The career library lists,
 * deletes, exports and imports the career files (plan 28).
 */
export const createCoreHost = ({
	careers,
	gameVersion = "0.0.0",
	content = packagedSets,
	report = reportToLog,
}: {
	/** Folder of the career files; without it, a career cannot be saved. */
	careers?: string | undefined;
	gameVersion?: string | undefined;
	content?: CareerOptions["content"];
	/** Where a request whose handler threw is logged; the core's log by default. */
	report?: Report;
} = {}) => {
	const library = careers === undefined ? undefined : careerLibrary(careers);
	// An import that a closed or killed core did not finish (#810).
	library?.removeLeftovers();
	const career = careerModule({ library, gameVersion, content });
	const files = careerFiles(library, career.readable);
	return createHost(
		{
			quick: hostModule(draftDispatcher, draftState),
			season: hostModule(seasonDispatcher, () =>
				seasonStateWith(function* () {
					yield {
						content: packagedDraftContent,
						match: packagedMatchContent,
						version: CONTENT_VERSION,
					};
					const { draft: content, match, version } = loadRealContent();
					yield { content, match, version };
				}, draftState()),
			),
			career,
			debug: hostModule(debugDispatcher, () => initialDebugState),
		},
		{
			library: careersOperation(library, career.release),
			files,
			close: career.close,
			report,
		},
	);
};
