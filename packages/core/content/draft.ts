import { aiContent, PLAYER_PERSONALITY_IDS } from "@rift-legends/contracts";
import { pick } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed, idWords } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { champions, identities, matchups, players, synergies } from "./data";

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
	players: players.map(
		({
			attributes: _attributes,
			leader: _leader,
			mastery: _mastery,
			...draft
		}) => ({
			...draft,
			personality: pick(
				createRng(
					deriveSeed(0, SCOPES.playerPersonality, ...idWords(draft.id)),
				),
				PLAYER_PERSONALITY_IDS,
			),
		}),
	),
});
