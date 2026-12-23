import {
	PLAYER_PERSONALITY_IDS,
	type PlayerPersonality,
} from "@rift-legends/contracts";
import { pick } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed, idWords } from "../rng/seeds";
import { createRng } from "../rng/streams";

const personalityOf = (id: string): PlayerPersonality =>
	pick(
		createRng(deriveSeed(0, SCOPES.playerPersonality, ...idWords(id))),
		PLAYER_PERSONALITY_IDS,
	);

/**
 * The fictional players with their starting personality, by player id
 * (plan 17). The content version hashes them with it, so a change in the
 * assignment moves the version.
 */
export const withFictionalPersonalities = <P extends { readonly id: string }>(
	players: readonly P[],
) =>
	players.map((player) => ({
		...player,
		personality: personalityOf(player.id),
	}));

/** The player as before they had a personality (#1615), for hashes that leave it out. */
export function withoutPersonality<
	P extends {
		readonly personality?: string;
		readonly estimated?: readonly string[];
	},
>({ personality: _personality, estimated, ...player }: P) {
	const rest = estimated?.filter((trait) => trait !== "personality");
	return rest?.length ? { ...player, estimated: rest } : player;
}
