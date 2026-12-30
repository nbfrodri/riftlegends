import { type CareerOverview, CONTRACT_VERSION } from "@rift-legends/contracts";
import { isInternational } from "../../competition/names";
import { type SeasonOverview, useTeams } from "../../competition/season";
import { useCoreQueries, useCoreQuery } from "../../core";
import { useHomeBracket } from "./home-bracket-data";
import { comeback, followedIds, followsEvents, homeEvent } from "./home-event";
import { isBracket, type Phase } from "./home-phase";
import { careerFact, type TableRead } from "./home-standings";
import { useTeamProfile } from "./team-profile";

// What the career's home reads of the event the user's team is not in (plan
// 14, I2d; #2241), only while its own series is a week away or more.

/** The players of a team of the event and its place in the world. */
function useEventTeam(sessionId: number, team: string | null | undefined) {
	const profile = useTeamProfile(sessionId, team);
	const ranking = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.homeRanking",
			sessionId,
			params: { limit: 1, rival: team ?? "" },
		},
		{ enabled: !!team, affectedBy: careerFact },
	);
	return {
		id: team ?? undefined,
		profile,
		world: ranking.data?.rival ?? undefined,
		isPending: profile.isPending || (!!team && ranking.isPending),
	};
}

/** The teams of the series shown: once it is over, the champion first. */
function teamsOf(event: ReturnType<typeof homeEvent>) {
	if (!event) return [];
	const { slot, over } = event;
	const [a, b] = slot.teams;
	return over && slot.winner === b ? [b, a] : [a, b];
}

/** The league of each team, the user's and what is played in its events. */
function useFollowed(
	sessionId: number,
	club: CareerOverview | undefined,
	season: SeasonOverview | undefined,
) {
	const teams = useTeams(sessionId);
	const query = { v: CONTRACT_VERSION, sessionId } as const;
	/** The fictional content has one league and its teams do not name it. */
	const only = season?.competitions.find(({ id }) => !isInternational(id))?.id;
	const leagueOf = (team: string) => teams(team).league ?? only;
	const league = club && leagueOf(club.team);
	const followed =
		season && club && followsEvents(club) ? followedIds(season, league) : [];
	const enabled = followed.length > 0;
	const slots = useCoreQueries(
		followed.map((competition) => ({
			...query,
			kind: "competition.schedule" as const,
			params: { competition },
		})),
	);
	const ahead = useCoreQuery(
		{
			...query,
			kind: "competition.ahead",
			params: { team: club?.team ?? "" },
		},
		{
			enabled,
			affectedBy: (fact) => careerFact(fact) || fact.type === "season.created",
		},
	);
	const reads = [ahead, ...slots];
	const isPending = enabled && reads.some((read) => read.isPending);
	return {
		data: enabled &&
			!isPending &&
			ahead.data && {
				league,
				leagueOf,
				ahead: ahead.data,
				slots: slots.flatMap(({ data }) => data ?? []),
			},
		error: reads.find(({ error }) => error)?.error ?? undefined,
		isPending,
	};
}

/** The table of the stage of the event, unless it is a bracket. */
function useEventTable(
	sessionId: number,
	competition: string | undefined,
	row: Phase["row"] | undefined,
) {
	const enabled = row !== undefined && !isBracket(row);
	const { data, error, isPending } = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "competition.standings",
			sessionId,
			params: { competition: competition ?? "", stage: row?.stage ?? "" },
		},
		{ enabled, affectedBy: careerFact },
	);
	return { data, error, isTable: enabled, isPending: enabled && isPending };
}

export function useHomeEvent(
	sessionId: number,
	club: CareerOverview | undefined,
	season: SeasonOverview | undefined,
	/** The table of the user's league, which tells the place of its teams. */
	own: TableRead,
) {
	const followed = useFollowed(sessionId, club, season);
	const read = club && season && followed.data ? followed.data : undefined;
	const at = read && club && season && { ...read, season };
	const shown = at && homeEvent({ ...at, home: club });
	const row =
		shown &&
		season?.competitions
			.find(({ id }) => id === shown.competition)
			?.stages.find(({ stage }) => stage === shown.slot.stage);
	const table = useEventTable(sessionId, shown?.competition, row);
	const bracket = useHomeBracket(
		sessionId,
		shown && row && { competition: shown.competition, stage: row.stage, row },
	);
	const [first, second] = teamsOf(shown);
	const sides = [
		useEventTeam(sessionId, first),
		useEventTeam(sessionId, second),
	] as const;
	const reads = [followed, table, bracket, ...sides];
	return {
		data:
			shown && row
				? {
						...shown,
						row,
						table,
						/** The place each team came to its bracket with (#2235). */
						seeds: bracket.data?.entrySeeds,
						sides,
						standings:
							own.stage?.competition === shown.competition
								? own
								: { stage: shown, data: table.data },
						/** Of the user's league, abroad: in it, every team is. */
						isOurs: (team: string | null) =>
							shown.competition !== at.league &&
							team !== null &&
							at.leagueOf(team) === at.league,
						back: comeback({ ...at, team: club.team, next: club.next }),
					}
				: undefined,
		error: followed.error ?? bracket.error ?? undefined,
		isPending: reads.some(({ isPending }) => isPending),
	};
}

export type EventRead = NonNullable<ReturnType<typeof useHomeEvent>["data"]>;
