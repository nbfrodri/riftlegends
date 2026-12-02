import type { DatabasePlayer } from "./database-filters";

export function compareSuggestions(
	_player: DatabasePlayer,
	_players: readonly DatabasePlayer[],
): {
	similar: DatabasePlayer[];
	rivals: DatabasePlayer[];
	best: DatabasePlayer[];
} {
	return { similar: [], rivals: [], best: [] };
}
