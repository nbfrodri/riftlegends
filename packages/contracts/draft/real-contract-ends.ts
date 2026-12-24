import { z } from "zod";

// Plan 30, C3 (#1609): `content/real/contract-ends.json`, the last season of
// each real contract that Leaguepedia knows. Who is missing has no known end.

const text = z.string().min(1);

/** Where a file from Leaguepedia comes from, query by query. */
export const leaguepediaProvenance = z.strictObject({
	source: text,
	domain: text,
	retrievedAt: text,
	licence: text,
	attribution: text,
	queries: z.array(z.strictObject({ url: text, retrievedAt: text })),
});

/** The team tells an end from the one of a former club after a transfer. */
const contractEnd = z.strictObject({
	id: text,
	team: text,
	untilSeason: z.int().positive(),
});
export type ContractEnd = z.output<typeof contractEnd>;

export const realContractEnds = z.strictObject({
	provenance: leaguepediaProvenance,
	players: z.array(contractEnd),
	staff: z.array(contractEnd),
});
export type RealContractEnds = z.output<typeof realContractEnds>;
