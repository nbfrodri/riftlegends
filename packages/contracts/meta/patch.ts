import { z } from "zod";
import { ROLES } from "../roles.ts";

/**
 * Why a patch changes a champion (plan 18, §4): it dominated the games since
 * the last patch, nobody played it, or a random adjustment.
 */
const PATCH_REASONS = ["dominant", "forgotten", "adjustment"] as const;
export type PatchReason = (typeof PATCH_REASONS)[number];

/** Largest step a patch draws or tells, in tier steps (10,000 = a tier). */
export const MAX_PATCH_STEP = 15_000;

const count = z.int().min(0);

/**
 * A change of the true power of a champion in a role. Its `step` is what it
 * moved with every change of the role made, cut at `MAX_PATCH_STEP`. It is
 * hidden from the player (plan 18, decision 6): a view carries its direction
 * only.
 */
export const patchChange = z
	.strictObject({
		champion: z.string().min(1).max(64),
		role: z.enum(ROLES),
		step: z
			.int()
			.min(-MAX_PATCH_STEP)
			.max(MAX_PATCH_STEP)
			.refine((step) => step !== 0, { error: "a change moves the power" }),
		reason: z.enum(PATCH_REASONS),
		/** What the games since the last patch said: share of them, × 10,000. */
		presence: count.max(10_000),
		picks: count,
		wins: count,
	})
	.refine(({ picks, wins }) => wins <= picks, {
		error: "wins cannot exceed picks",
	})
	.refine(
		({ reason, step }) =>
			reason === "adjustment" || step < 0 === (reason === "dominant"),
		{ error: "the dominant go down and the forgotten up" },
	);
export type PatchChange = z.infer<typeof patchChange>;

/** The fields of `meta.patched`: the patch and the season day it came on. */
export const metaPatchedFact = {
	patch: z.int().min(1),
	day: count,
	changes: z
		.array(patchChange)
		.refine(
			(changes) =>
				new Set(changes.map(({ champion }) => champion)).size ===
				changes.length,
			{ error: "a patch changes each champion once" },
		),
};
