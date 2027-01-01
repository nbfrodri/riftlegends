import { randomUUID } from "node:crypto";
import { isAbsolute } from "node:path";
import {
	type CareersResult,
	type CoreError,
	careerId,
	parseCareersRequest,
} from "@rift-legends/contracts";
import {
	CareerFileError,
	type CareerLibrary,
	type CareerStore,
	saveFailure,
} from "@rift-legends/persistence";

// The host's `library` operation (plan 28, #805 and #809): lists, deletes
// and restores career files. It works on files, not on a session, and only
// ever takes ids and the names of copies. The `export` and `import`
// operations (#810) take a path, which only main sends: the one its save or
// open dialog gave.

/** The core error of a career the library refuses, or the error itself. */
const refusalOf = (error: unknown): { ok: false; error: CoreError } => {
	if (!(error instanceof CareerFileError)) throw error;
	const params =
		error.code === "unknown-career" ? { id: error.id } : error.params;
	return { ok: false, error: { code: error.code, params } };
};

/** A disk that cannot write is `save-failed`; a refused career, its code. */
export const failureOf = (error: unknown): { ok: false; error: CoreError } => {
	const reason = saveFailure(error);
	if (reason)
		return { ok: false, error: { code: "save-failed", params: { reason } } };
	return refusalOf(error);
};

/**
 * Answers a request of the renderer, already read from its JSON text.
 * `release` ends the session that has a career open before a restore
 * (plan 28, B4). A career a session still holds is not deleted
 * (`career-busy`): «Menú principal» ends its session first (plan 14, M5).
 */
export const careersOperation =
	(
		library: CareerLibrary | undefined,
		release: (id: string) => void,
		readable: (id: string, store: CareerStore) => void,
	) =>
	async (raw: unknown): Promise<CareersResult> => {
		const parsed = parseCareersRequest(raw);
		if (!parsed.ok) return parsed;
		if (!library) throw new Error("The core has no careers folder");
		const { request } = parsed;
		try {
			switch (request.action) {
				case "list":
					return { ok: true, careers: library.list() };
				case "backups":
					return {
						ok: true,
						backups: await library.backups(request.id, (store) =>
							readable(request.id, store),
						),
					};
				case "check":
					return {
						ok: true,
						health: library.check(request.id, (store) =>
							readable(request.id, store),
						),
					};
				case "remove":
					await library.remove(request.id);
					return { ok: true };
				case "restore":
					release(request.id);
					await library.restore(request.id, request.copy, (store) =>
						readable(request.id, store),
					);
					return { ok: true };
			}
		} catch (error) {
			return failureOf(error);
		}
	};

type Failure = { ok: false; error: CoreError };

const invalid = (path: string): Failure => ({
	ok: false,
	error: { code: "invalid-command", params: { path } },
});

/** A path main's dialog gave: absolute, with no NUL. */
const isPath = (value: unknown): value is string =>
	typeof value === "string" && isAbsolute(value) && !value.includes("\0");

/**
 * Exports and imports career files for main (X1, X2). `readable` reads an
 * imported career as `career.load` would before it joins the folder.
 */
export const careerFiles = (
	library: CareerLibrary | undefined,
	readable: (id: string, store: CareerStore) => void,
) => {
	const careers = () => {
		if (!library) throw new Error("The core has no careers folder");
		return library;
	};
	return {
		/** `{ op: "export", career, path }`: a copy of the career at `path`. */
		export: async (
			message: Record<string, unknown>,
		): Promise<{ ok: true } | Failure> => {
			const career = careerId.safeParse(message.career);
			const { path } = message;
			if (!career.success) return invalid("career");
			if (!isPath(path)) return invalid("path");
			try {
				await careers().export(career.data, path);
				return { ok: true };
			} catch (error) {
				const reason = saveFailure(error);
				if (reason)
					return {
						ok: false,
						error: { code: "export-failed", params: { reason } },
					};
				return refusalOf(error);
			}
		},
		/** `{ op: "import", path }`: the file at `path` as a new career. */
		import: async (
			message: Record<string, unknown>,
		): Promise<{ ok: true; id: string } | Failure> => {
			const { path } = message;
			if (!isPath(path)) return invalid("path");
			const id = randomUUID();
			try {
				await careers().import(id, path, {
					accept: (store) => readable(id, store),
				});
				return { ok: true, id };
			} catch (error) {
				return failureOf(error);
			}
		},
	};
};
