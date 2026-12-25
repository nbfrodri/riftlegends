import * as fc from "fast-check";
import { expect, it } from "vitest";
import { indexContent } from "../../content/content-index";
import { loadRealContent } from "../../content/real";
import { SCALE } from "../../math";
import { fictionalContent } from "../fixtures/content";
import { synergyWith } from "./synergy";

/** The direct reading of one champion, as before #584. */
function synergy(
	partners: ReadonlyMap<string, number> | undefined,
	picks: readonly string[],
	bans: readonly (string | null)[],
): number {
	if (!partners) return 0;
	let sum = 0;
	for (const id of picks) {
		if (!bans.includes(id)) sum += (partners.get(id) ?? 0) * SCALE;
	}
	return sum;
}

// The read of each decision (#584) gives every champion the points of reading
// its partners one by one.
it.each([
	["fictional", fictionalContent],
	["real", loadRealContent().draft],
])(
	"sums the same synergy as the partners one by one (%s content)",
	async (_, content) => {
		const index = indexContent(content);
		const ids = [...content.champions.map((c) => c.id), "unknown"];
		const id = fc.constantFrom(...ids);
		await fc.assert(
			fc.property(
				fc.uniqueArray(id, { maxLength: 5 }),
				fc.array(fc.option(id, { nil: null }), { maxLength: 10 }),
				id,
				(picks, bans, champion) => {
					expect(synergyWith(index, picks, bans)(champion)).toBe(
						synergy(index.synergies.get(champion), picks, bans),
					);
				},
			),
			{ numRuns: 300 },
		);
	},
);
