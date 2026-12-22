import type { AiContent } from "@rift-legends/contracts";
import { lineupContent } from "../competition/season-series";
import { indexContent } from "../content/content-index";
import { type Career, seasonOf } from "./career";
import type { Move } from "./history";

/** The last destination wins, including null for a free agent. Preserve the
 * copy's order: it breaks ties for a starting spot in the draft and match. */
export function withRosterMoves(
	career: Career,
	moves: readonly Move[],
): Career {
	const { season, human } = career.season;
	if (!season) return career;
	const copy = season.content;
	const teams = new Map<string, string | null>();
	for (const { kind, person, to } of moves) {
		if (kind === "player" && person !== null) teams.set(person, to);
	}
	if (!teams.size) return career;
	for (const { id, team } of copy.roster?.players ?? []) {
		if (!teams.has(id)) teams.set(id, team);
	}
	// A temporary promotion must never change the next lineup's priority.
	const original = career.content;
	const assigned = original.content.players.map((player) => {
		const team = teams.get(player.id);
		return team === undefined || team === player.team
			? player
			: { ...player, team };
	});
	const players = assigned.filter(
		(p): p is AiContent["players"][number] => p.team !== null,
	);
	const lineup = lineupContent(original, players);
	const { rosters } = indexContent(lineup.content);
	const shown = assigned.map((player) => ({
		...player,
		sub:
			player.team !== null &&
			rosters.get(player.team)?.get(player.role)?.id !== player.id,
	}));
	const current = { ...copy, ...lineup, roster: { players: shown, original } };
	const session = seasonOf(career.set, current);
	return {
		...career,
		season: {
			...career.season,
			...session,
			season: { ...season, content: current },
			...(human && {
				human: {
					...human,
					state: {
						...human.state,
						content: current.content,
						match: current.match,
						library: session.browse.library,
					},
				},
			}),
		},
	};
}
