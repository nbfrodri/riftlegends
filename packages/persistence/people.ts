// The v31 migration of a career's content copy (plan 53, C11, #1800): a career
// saved before the second divisions, the legends and the real free agents goes
// on without them, so its copy gets their lists empty. Frozen like the
// migration.
import { withFields } from "./state-fields";

const EMPTY = {
	secondDivisions: { teams: [], players: [], staff: [], academies: [] },
	legends: [],
	freeAgents: [],
};

/** The content copy with nobody outside its clubs, if it does not say who is. */
export const withEmptyPeople = (json: string): string =>
	"match" in Object(JSON.parse(json))
		? withFields(json, "people", { people: EMPTY })
		: json;
