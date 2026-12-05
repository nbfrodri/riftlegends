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

// The host's `library` operation (plan 28, #805): lists and deletes career
// files. It works on files, not on a session, and only ever takes ids. The
// `export` and `import` operations (#810) take a path, which only main sends:
// the one its save or open dialog gave.

/** The core error of a career the library refuses, or the error itself. */
export const refusalOf = (error: unknown): { ok: false; error: CoreError } => {
	if (!(error instanceof CareerFileError)) throw error;
	const params =
		error.code === "unknown-career" ? { id: error.id } : error.params;
	return { ok: false, error: { code: error.code, params } };
};

/** Answers a request of the renderer, already read from its JSON text. */
export const careersOperation =
	(library: CareerLibrary | undefined) =>
	(raw: unknown): CareersResult => {
		const parsed = parseCareersRequest(raw);
		if (!parsed.ok) return parsed;
		if (!library) throw new Error("The core has no careers folder");
		const { request } = parsed;
		try {
			if (request.action === "list")
				return { ok: true, careers: library.list() };
			library.remove(request.id);
			return { ok: true };
		} catch (error) {
			return refusalOf(error);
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
		import: (
			message: Record<string, unknown>,
		): { ok: true; id: string } | Failure => {
			const { path } = message;
			if (!isPath(path)) return invalid("path");
			const id = randomUUID();
			try {
				careers().import(id, path, {
					accept: (store) => readable(id, store),
				});
				return { ok: true, id };
			} catch (error) {
				const reason = saveFailure(error);
				if (reason)
					return {
						ok: false,
						error: { code: "save-failed", params: { reason } },
					};
				return refusalOf(error);
			}
		},
	};
};
