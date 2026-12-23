import { z } from "zod";
import { careerId } from "./career/index";
import type { CoreError, SaveFailure } from "./errors";

// The career library (plan 28): the host's `library` operation, which works
// on career files, not on a session. The renderer names a career only by the
// id the host gave it; paths never come from the renderer (plan 13, P9).

/**
 * A copy of a career, which only names a file of its backups folder:
 * `safety` (before a restore), `safety-migrate` (before a migration) or
 * `month-AAAA-MM` (#808, #809).
 */
const backupId = z
	.string()
	.regex(/^(safety|safety-migrate|month-\d{4}-(0[1-9]|1[0-2]))$/);

/** What the renderer may ask the career library. */
export const careersRequest = z.discriminatedUnion("action", [
	z.strictObject({ action: z.literal("list") }),
	/** Deletes a closed career with its journals and its backups (B6). */
	z.strictObject({ action: z.literal("remove"), id: careerId }),
	/** The copies of a career that it may restore (B4, B5). */
	z.strictObject({ action: z.literal("backups"), id: careerId }),
	/** What a restore would do with the current career: it reads it whole. */
	z.strictObject({ action: z.literal("check"), id: careerId }),
	/** Puts a copy in the career's place; the career becomes the safety copy. */
	z.strictObject({
		action: z.literal("restore"),
		id: careerId,
		copy: backupId,
	}),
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
export type CareerStatus =
	"ok" | "upgrade" | "too-new" | "damaged" | "unreadable";

/**
 * How a restore finds the current career (#1948): `ok` is kept and the player
 * can go back to it, `too-new` is kept but needs a newer app, and `damaged` is
 * not kept.
 */
export type CareerHealth = Extract<CareerStatus, "ok" | "too-new" | "damaged">;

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

/**
 * A career of the list (L1). A damaged file only has its id, its size and how
 * many copies it has to restore (L2). One that could not be read only has the
 * reason: it may be perfectly sound (L7).
 */
export type CareerEntry =
	| {
			readonly id: string;
			readonly status: "unreadable";
			readonly reason: SaveFailure;
	  }
	| {
			readonly id: string;
			readonly status: "damaged";
			readonly size: number;
			/** `null` while the disk does not tell. */
			readonly copies: number | null;
	  }
	| (CareerLabel & {
			readonly id: string;
			readonly status: Exclude<CareerStatus, "damaged" | "unreadable">;
			readonly gameDate: string;
			/** Bytes of the file and its write-ahead log. */
			readonly size: number;
	  });

/** A copy of a career that can be restored (B4). */
export interface CareerBackup {
	readonly copy: string;
	/** The game date the career had reached when it was copied. */
	readonly gameDate: string;
	/** When the copy was written, as an ISO date and time. */
	readonly savedAt: string;
}

/** The library's answer to a request. */
export type CareersResult =
	| { ok: true; careers: CareerEntry[] }
	| { ok: true; backups: CareerBackup[] }
	| { ok: true; health: CareerHealth }
	| { ok: true }
	| { ok: false; error: CoreError };
