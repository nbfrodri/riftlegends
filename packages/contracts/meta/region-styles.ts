import { z } from "zod";
import { ROLES } from "../roles.ts";

/** The composition identities of plan 08, as the core detector names them. */
export const IDENTITY_IDS = [
	"ambush",
	"backline",
	"collapse",
	"dive",
	"earlyTempo",
	"lateScaling",
	"sidelanes",
	"siege",
] as const;

const count = z.int().min(0);
/** Fixed point: 10,000 is one tier step (`regionCap` caps every bias). */
const bias = z.int().min(-10000).max(10000);

const regionStyle = z.strictObject({
	/** The league whose games define the style (plan 18). */
	region: z.string().min(1),
	games: count,
	/** Average tempo of the league: kills per minute (× 10,000) and game length. */
	tempo: z.strictObject({ killsPerMinute: count, secondsPerGame: count }),
	/** Sparse: champion and role pairs whose bias is not 0. */
	champions: z.array(
		z.strictObject({ champion: z.string().min(1), role: z.enum(ROLES), bias }),
	),
	/** Identities some league drafts: share of the league's drafts (× 10,000). */
	identities: z.array(
		z.strictObject({
			identity: z.enum(IDENTITY_IDS),
			share: count.max(10000),
			bias,
		}),
	),
	/** Power curve bias, 0 unless the league's tempo backs it (M14). */
	curve: z.strictObject({ early: bias, mid: bias, late: bias }),
});

/**
 * Regional styles of the real content (plan 18, #996): what each league plays
 * more or less than the mean of the six, from the Leaguepedia snapshot.
 */
export const regionStylesSchema = z.strictObject({
	provenance: z.strictObject({
		source: z.string().min(1),
		licence: z.string().min(1),
		attribution: z.string().min(1),
		retrievedAt: z.string().min(1),
		season: z.int().positive(),
		files: z.array(z.string().min(1)).min(1),
	}),
	/** Largest bias, one tier step. */
	regionCap: count,
	/** Games that weigh as much as the data when shrinking a bias. */
	priorGames: count,
	/** Tempo deviation from the mean (× 10,000) under which the curve stays 0. */
	tempoThreshold: count,
	/** Region of each league: its own, or the main league of a second division. */
	leagues: z.record(z.string().min(1), z.string().min(1)),
	regions: z.array(regionStyle),
});

export type RegionStyles = z.infer<typeof regionStylesSchema>;
export type RegionStyle = RegionStyles["regions"][number];
