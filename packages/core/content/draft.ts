import { aiContent } from "@rift-legends/contracts";
import { champions, identities, matchups, players, synergies } from "./data";
import { withFictionalPersonalities } from "./personalities";

export const packagedDraftContent = aiContent.parse({
	champions: champions.map(
		({
			cc: _cc,
			mobility: _mobility,
			frontline: _frontline,
			melee: _melee,
			...draft
		}) => draft,
	),
	matchups,
	synergies,
	identities,
	players: withFictionalPersonalities(players).map(
		({
			attributes: _attributes,
			leader: _leader,
			mastery: _mastery,
			...draft
		}) => draft,
	),
});
