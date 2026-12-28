import { z } from "zod";
import { playerId } from "../ids";

export const SOLOQ_REGIONS = ["KR", "CN", "EUW", "NA", "BR", "LCP"] as const;
export const SOLOQ_SIZE = 300;

export const soloqParams = z.strictObject({
	region: z.enum(SOLOQ_REGIONS),
	week: z.int().min(0).max(53),
});

const standing = {
	rank: z.enum(["challenger", "grandmaster", "master"]),
	lp: z.int().nonnegative(),
};

const entry = z.union([
	z.strictObject({ ...standing, kind: z.literal("unknown") }),
	z.strictObject({
		...standing,
		kind: z.enum(["pro", "discovered"]),
		player: playerId,
		handle: z.string().min(1),
	}),
]);

export const careerSoloq = soloqParams.extend({
	entries: z.array(entry).length(SOLOQ_SIZE),
});
export type CareerSoloq = z.infer<typeof careerSoloq>;
export type SoloqParams = z.infer<typeof soloqParams>;
