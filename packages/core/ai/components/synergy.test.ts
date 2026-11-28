import fc from "fast-check";
import { expect, it } from "vitest";
import { loadRealContent } from "../../content/real";
import { indexContent } from "../content-index";
import { fictionalContent } from "../fixtures/content";
import { synergy, synergyWith } from "./synergy";

// The read of each decision (#584) gives every champion the points of reading
// its partners one by one.
it.each([
	["fictional", fictionalContent],
	["real", loadRealContent().draft],
])(
	"sums the same synergy as the partners one by one (%s content)",
	(_, content) => {
		const index = indexContent(content);
		const ids = [...content.champions.map((c) => c.id), "unknown"];
		const id = fc.constantFrom(...ids);
		fc.assert(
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
