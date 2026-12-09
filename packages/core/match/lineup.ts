import type { AiContent, MatchContent, Role } from "@rift-legends/contracts";
import { indexContent } from "../content/content-index";

/** The plan of a team for its games. */
export function teamStrategy(match: MatchContent, team: string) {
	const found = match.teams.find((t) => t.id === team);
	if (!found) throw new Error(`No match data for team ${team}`);
	return found.strategy;
}

/** The player of each role of a team. */
export function rosterIds(
	draft: AiContent,
	team: string,
): Record<Role, string> {
	const roster = indexContent(draft).rosters.get(team);
	const id = (role: Role) => {
		const player = roster?.get(role);
		if (!player) throw new Error(`No player for ${team} in ${role}`);
		return player.id;
	};
	return {
		top: id("top"),
		jungle: id("jungle"),
		mid: id("mid"),
		bot: id("bot"),
		support: id("support"),
	};
}
