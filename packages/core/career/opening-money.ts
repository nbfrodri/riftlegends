import type { ContentSet } from "@rift-legends/contracts";
import { signContracts } from "./contracts";
import { setBudgets } from "./finances";

type OpeningSeason = Parameters<typeof setBudgets>[0] &
	Parameters<typeof signContracts>[0];

/**
 * The budget of every club and the contracts of its people on the first day of
 * a career. No dice: the career's seed changes nothing here, so «Nueva
 * carrera» shows the same money the career then has (#2007).
 */
export function openingMoney(season: OpeningSeason, set: ContentSet) {
	return {
		...setBudgets(season, {
			closed: null,
			content: season.content.previousSeason,
			finances: null,
			objectiveChanges: [],
		}),
		contracts: signContracts(season, set),
	};
}
