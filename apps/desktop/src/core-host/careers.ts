import {
	type CareersResult,
	type CoreError,
	parseCareersRequest,
} from "@rift-legends/contracts";
import { CareerFileError, type CareerLibrary } from "@rift-legends/persistence";

// The host's `library` operation (plan 28, #805): lists and deletes career
// files. It works on files, not on a session, and only ever takes ids.

/** The core error of a career the library refuses, or the error itself. */
export const refusalOf = (error: unknown): { ok: false; error: CoreError } => {
	if (!(error instanceof CareerFileError)) throw error;
	const params = error.code === "unknown-career" ? { id: error.id } : {};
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
