import type { AiContent } from "@rift-legends/contracts";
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
	const roster = (copy.roster ?? copy.content.players).map((player) => {
		const team = teams.get(player.id);
		return team === undefined || team === player.team
			? player
			: { ...player, team };
	});
	const players = roster.filter(
		(p): p is AiContent["players"][number] => p.team !== null,
	);
	const current = { ...copy, roster, content: { ...copy.content, players } };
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
						library: session.browse.library,
					},
				},
			}),
		},
	};
}
