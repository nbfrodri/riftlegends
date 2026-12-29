import { z } from "zod";

/**
 * Stable error codes the core can answer with. The UI translates each one with
 * the `errors.<code>` key; the core never sends user-facing text.
 */
export const ERROR_CODES = [
	"contract-mismatch",
	"invalid-command",
	"unknown-session",
	"stale-position",
	"core-restarted",
	"core-timeout",
	// A handler threw: a bug, answered so the request does not wait (#1160)
	"internal-error",
	// Draft rules (plan 06)
	"not-your-turn",
	"wrong-action",
	"champion-unavailable",
	"invalid-roles",
	"pool-too-small",
	"series-over",
	"timer-off",
	"game-not-played",
	// Competition formats (plan 12)
	"invalid-format",
	"not-enough-teams",
	"invalid-stage-ref",
	"slots-mismatch",
	"format-locked",
	"format-too-long",
	// Competition views (plan 31)
	"unknown-series",
	"unknown-team",
	// Career history (plan 27, H1)
	"unknown-year",
	// Career persistence (plan 13)
	"replay-unavailable",
	"unknown-career",
	"career-too-new",
	// Career library (plan 28)
	"career-busy",
	"career-damaged",
	// The disk or a lock did not let it be read: no verdict on it (#1866)
	"career-unreadable",
	// Career manager (plan 28)
	"save-failed",
	"career-invalid",
	"export-failed",
	// Restoring a copy (plan 28, #809)
	"ironman",
	"unknown-backup",
	// Club changes (plan 14 §6): the offer lapsed or was answered
	"offer-expired",
	// The user had no club when the season started: the career is read-only
	"career-ended",
	// A command that would leave things as they are (plan 29, staff positions)
	"no-change",
	// The market (plans 17 and 30, #1617): outside a window or with a locked
	// roster, past the board's budget or wage cap, against the league's rules,
	// after the last round of the window, or leaving the club too few players
	// or none in a position (#1883)
	"window-closed",
	"over-budget",
	"over-wage-cap",
	"league-rule",
	"negotiation-over",
	"roster-minimum",
	// The manager gave their word not to sign anybody (plan 55, #2088)
	"promised-no-signings",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/**
 * What the disk refused: the `reason` of `save-failed` (plan 28, G2), of
 * `export-failed` (#810) and of `career-unreadable` (#1866).
 */
export type SaveFailure = "disk-full" | "read-only" | "disk-error";

/**
 * Why a career could not be exported: the `reason` of `export-failed`. A copy
 * inside the careers folder could take a career's place (#810).
 */
export const EXPORT_FAILURES = [
	"disk-full",
	"read-only",
	"disk-error",
	"careers-folder",
	"too-large",
] as const satisfies readonly string[];

export const errorKey = (code: ErrorCode) => `errors.${code}` as const;

/** Params interpolated into the translated message. */
const errorParamsSchema = z.record(z.string(), z.union([z.string(), z.int()]));

export const coreErrorSchema = z.strictObject({
	code: z.enum(ERROR_CODES),
	params: errorParamsSchema,
});

export type CoreError = z.infer<typeof coreErrorSchema>;
