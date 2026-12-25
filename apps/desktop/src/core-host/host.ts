import {
	type CareersResult,
	CONTRACT_VERSION,
	type CoreError,
	type CoreModule,
	type Response,
} from "@rift-legends/contracts";
import {
	CONTENT_VERSION,
	debugDispatcher,
	draftDispatcher,
	draftStateWith,
	type Fact,
	initialDebugState,
	loadRealCareerContent,
	loadRealContent,
	loadRealExhibitionContent,
	packagedDraftContent,
	packagedMatchContent,
	seasonDispatcher,
	seasonStateWith,
} from "@rift-legends/core";
import { careerLibrary } from "@rift-legends/persistence";
import { type CareerOptions, careerModule } from "./career";
import { careerFiles, careersOperation } from "./careers";
import { type HostModule, hostModule, unknownSession } from "./module";
import { sessionOdds } from "./odds";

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
	const closeAll = () => {
		for (const [id, module] of moduleOf) module.end(id);
		moduleOf.clear();
		close();
	};
	const isModule = (name: unknown): name is CoreModule =>
		typeof name === "string" && Object.hasOwn(modules, name);

	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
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
			closeAll();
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

	/** Waits for an export or an import, which go in parts, or a library request. */
	const handleOne = async (message: unknown): Promise<HostReply> => {
		if (isRecord(message) && isSafeInteger(message.id)) {
			const { id } = message;
			if (message.op === "library")
				return { id, result: await fromLibrary(message.body) };
			if (message.op === "export")
				return { id, result: await files.export(message) };
			if (message.op === "import")
				return { id, result: await files.import(message) };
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
		close: closeAll,
	};
};

/** The real content set, as a quick-draft series can name it (plan 11). */
const realDraft = () => {
	const { draft, match, season, previousSeason } = loadRealContent();
	return { content: draft, match, season, previousSeason };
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
	real: loadRealCareerContent,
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
	const career = careerModule({ library, gameVersion, content, report });
	const odds = (state: Parameters<typeof sessionOdds>[0]) =>
		sessionOdds(state, report);
	const files = careerFiles(library, career.readable);
	const host = createHost(
		{
			quick: hostModule(draftDispatcher, draftState, odds),
			season: hostModule(
				seasonDispatcher,
				() =>
					seasonStateWith(function* () {
						yield {
							content: packagedDraftContent,
							match: packagedMatchContent,
							version: CONTENT_VERSION,
						};
						yield loadRealExhibitionContent();
					}, draftState()),
				odds,
			),
			career,
			debug: hostModule(debugDispatcher, () => initialDebugState),
		},
		{
			library: careersOperation(library, career.release, career.readable),
			files,
			close: career.close,
			report,
		},
	);
	return {
		...host,
		/** Settles when the copies of the careers it closed are written (#1429). */
		settled: () => library?.settled() ?? Promise.resolve(),
	};
};
