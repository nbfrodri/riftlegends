import type { AiContent, StaffMember } from "@rift-legends/contracts";
import type { SeasonContent } from "../competition/handlers";
import { lineupContent } from "../competition/season-series";
import { indexContent } from "../content/content-index";
import type { RosterView } from "../draft/database";
import { type Career, seasonOf } from "./career";
import type { Move } from "./history";
import { withYears } from "./player-years";
import { foldClubMoves } from "./residency";
import { staffedBy } from "./staff";

type Clubs = ReadonlyMap<string, string | null>;
interface Person {
	readonly id: string;
	readonly team: string | null;
}

/** The last destination wins, including null for a free agent. An assignment
 * inside a club moves nobody. */
function lastClubs(moves: readonly Move[], kind: Move["kind"]): Clubs {
	const clubs = new Map<string, string | null>();
	for (const { kind: of, person, from, to } of moves)
		if (of === kind && person !== null && (to === null || from !== to))
			clubs.set(person, to);
	return clubs;
}

/** `people` in their clubs. Their order is the copy's: it breaks ties for a
 * starting spot in the draft and match, and for a post of the staff. */
const inClubs = <P extends Person>(people: readonly P[], clubs: Clubs) =>
	people.map((person) => {
		const team = clubs.get(person.id);
		return team === undefined || team === person.team
			? person
			: { ...person, team };
	});

/** The career's people once `moves`, all of them or the new ones, are made. */
export function withRosterMoves(
	career: Career,
	moves: readonly Move[],
	restoring = false,
): Career {
	const { season, human } = career.season;
	if (!season) return career;
	const players = lastClubs(moves, "player");
	const staff = lastClubs(moves, "staff");
	if (!players.size && !staff.size) return career;
	const newPairs = season.newPairs || (players.size > 0 && !restoring);
	const squads = players.size
		? withPlayers(career, season.content, players, newPairs)
		: season.content;
	const current = staff.size
		? withStaff(career.content, squads, staff)
		: squads;
	const session = seasonOf(career.set, current);
	return {
		...career,
		clubMoves: foldClubMoves(career.clubMoves, moves),
		...(staff.size && {
			staffPositions: staffedBy(career.staffPositions, current, moves),
		}),
		season: {
			...career.season,
			...session,
			season: { ...season, content: current, ...(newPairs && { newPairs }) },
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

const rosterWith = (
	original: SeasonContent,
	copy: SeasonContent,
	moved: RosterView,
) => ({ ...copy.roster, original, ...moved });

function withPlayers(
	{ content: original, development }: Career,
	copy: SeasonContent,
	moved: Clubs,
	newPairs: boolean,
): SeasonContent {
	const earlier = copy.roster?.players ?? [];
	const clubs = new Map([
		...earlier.map(({ id, team }) => [id, team] as const),
		...moved,
	]);
	// From the original, as old as they are now: a temporary promotion must
	// never change the next lineup's priority.
	const aged = withYears(original, original, development);
	const assigned = inClubs(aged.content.players, clubs);
	const lineup = lineupContent(
		aged,
		assigned.filter((p): p is AiContent["players"][number] => p.team !== null),
		copy.pairs,
		newPairs,
	);
	const { rosters } = indexContent(lineup.content);
	const players = assigned.map((player) => ({
		...player,
		sub:
			player.team !== null &&
			rosters.get(player.team)?.get(player.role)?.id !== player.id,
	}));
	const { staff } = copy.match;
	return {
		...copy,
		content: lineup.content,
		match: { ...lineup.match, ...(staff && { staff }) },
		roster: rosterWith(original, copy, { players }),
	};
}

function withStaff(
	original: SeasonContent,
	copy: SeasonContent,
	moved: Clubs,
): SeasonContent {
	const everyone = copy.roster?.staff ?? copy.match.staff;
	if (!everyone) return copy;
	const staff = inClubs(everyone, moved);
	const hired = staff.filter((p): p is StaffMember => p.team !== null);
	return {
		...copy,
		match: { ...copy.match, staff: hired },
		roster: rosterWith(original, copy, { staff }),
	};
}
