import { z } from "zod";
import { careerId } from "./career";
import type { CoreError } from "./errors";

// The career library (plan 28): the host's `library` operation, which works
// on career files, not on a session. The renderer names a career only by the
// id the host gave it; paths never come from the renderer (plan 13, P9).

/** What the renderer may ask the career library. */
export const careersRequest = z.discriminatedUnion("action", [
	z.strictObject({ action: z.literal("list") }),
	/** Deletes a closed career with its journals and its backups (B6). */
	z.strictObject({ action: z.literal("remove"), id: careerId }),
]);

export type CareersRequest = z.infer<typeof careersRequest>;

/** A careers request, or `invalid-command` with the path of the first issue. */
export const parseCareersRequest = (
	raw: unknown,
): { ok: true; request: CareersRequest } | { ok: false; error: CoreError } => {
	const result = careersRequest.safeParse(raw);
	if (result.success) return { ok: true, request: result.data };
	const path = result.error.issues[0]?.path.join(".") ?? "";
	return { ok: false, error: { code: "invalid-command", params: { path } } };
};

/** `upgrade`: an older schema that opening migrates (plan 13, #730). */
export type CareerStatus = "ok" | "upgrade" | "too-new" | "damaged";

/** What the career manager shows of a career; it lives in `meta` only (N2). */
export interface CareerLabel {
	readonly name: string;
	readonly ironman: boolean;
	readonly team: string;
	/** The content set the career copied. */
	readonly contentLabel: string;
	/** When the host last opened the career, as an ISO date and time. */
	readonly lastOpened: string;
}

/** A career of the list (L1). A damaged file only has its id and size. */
export type CareerEntry =
	| { readonly id: string; readonly status: "damaged"; readonly size: number }
	| (CareerLabel & {
			readonly id: string;
			readonly status: Exclude<CareerStatus, "damaged">;
			readonly gameDate: string;
			/** Bytes of the file and its write-ahead log. */
			readonly size: number;
	  });

/** The library's answer to a request. */
export type CareersResult =
	| { ok: true; careers: CareerEntry[] }
	| { ok: true }
	| { ok: false; error: CoreError };
