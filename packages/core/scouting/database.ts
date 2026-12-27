import {
	type ContentDatabase,
	PLAYER_ATTRIBUTES,
} from "@rift-legends/contracts";
import type { Career } from "../career/career";
import { leagueDivision } from "../content/league-rules";
import { idiv } from "../math/int";
import { attributeRange, initialKnowledge } from "./knowledge";

/** Only the opt-in Database view. Never modify the shared match ratings. */
export function scoutDatabase<
	T extends Pick<
		ContentDatabase["players"][number],
		"team" | "id" | "attributes"
	>,
>(players: readonly T[], career: Career) {
	const season = career.season.season;
	if (!season) return players;
	return players.map((player) => {
		if (!career.sacked && player.team === career.team) return player;
		const league =
			player.team && season.graph.teams.get(player.team)?.competition;
		const report = {
			careerSeed: season.seed,
			userTeam: career.team,
			player: player.id,
			year: season.year,
			knowledge: initialKnowledge(league ? leagueDivision(league) : 1),
		};
		const attributes = { ...player.attributes };
		const ranges = PLAYER_ATTRIBUTES.map((key) => {
			const range = attributeRange(report, key, attributes[key]);
			attributes[key] = idiv(range.min + range.max, 2);
			return [key, range] as const;
		});
		return { ...player, attributes, ranges: Object.fromEntries(ranges) };
	});
}
