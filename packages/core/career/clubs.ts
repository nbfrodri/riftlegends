import {
	type CareerTeams,
	type ContentSet,
	playerId,
	ROLES,
	type StaffMember,
	type StaffPost,
} from "@rift-legends/contracts";
import { seasonBody } from "../competition/exhibition";
import type { SeasonContent } from "../competition/handlers";
import { lineupsOf } from "../content/content-index";
import { leagueFinances } from "../content/league-finances";
import { POSITION_WEIGHTS, positionLevel } from "../staff/level";
import { aiPositions, heldPosts } from "../staff/positions";
import type { CareerState } from "./career";
import { clubFinances, roomOf, seasonWages } from "./market-budget";
import { NO_MARKET } from "./market-deals";
import { boardObjectives } from "./objectives";
import { openingMoney } from "./opening-money";
import { openingRanking } from "./ranking-projection";

// The clubs to pick from before a career exists (plan 14, E1; #2007). Each
// figure comes from the function the career reads it with, over the season
// body it would create, without creating the career.

type Club = CareerTeams["leagues"][number]["teams"][number];
type Player = SeasonContent["content"]["players"][number];

const playerView = ({
	id,
	handle,
	role,
	level,
	nationality,
}: Player): Club["starters"][number] => ({
	id: playerId.parse(id),
	handle,
	role,
	level,
	...(nationality && { nationality }),
});

function squads(players: readonly Player[]) {
	const lineups = lineupsOf(players);
	return (team: string) => {
		const lineup = lineups.get(team);
		const starters = ROLES.flatMap((role) => lineup?.get(role) ?? []);
		return {
			starters: starters.map(playerView),
			substitutes: players
				.filter((player) => player.team === team && !starters.includes(player))
				.map(playerView),
		};
	};
}

function staffView(member: StaffMember, post: StaffPost) {
	const { id, name, nationality, attributes, estimated = [] } = member;
	const weights = POSITION_WEIGHTS[post.role];
	return {
		id,
		name,
		post,
		level: positionLevel(attributes, post.role),
		estimated: estimated.some((attribute) => attribute in weights),
		...(nationality && { nationality }),
	};
}

/** The staff of `team` in the posts its AI gives them, as a career starts. */
function staffOf(staff: readonly StaffMember[], team: string): Club["staff"] {
	const members = staff.filter((member) => member.team === team);
	return heldPosts(aiPositions(members).positions).flatMap(
		({ post, person }) => {
			const member = members.find(({ id }) => id === person);
			return member ? [staffView(member, post)] : [];
		},
	);
}

/** What each club can spend on the first day, before any offer. */
function openingPurses(
	season: Parameters<typeof openingMoney>[0],
	set: ContentSet,
) {
	const { finances, contracts } = openingMoney(season, set);
	const career = { finances, contracts, market: NO_MARKET, season: { season } };
	return (team: string, league: string): Club["money"] => {
		const club = clubFinances({ career, season }, team);
		if (!club) throw new RangeError(`${team} has no budget`);
		const { left, wageLimit, leagueCap } = roomOf(club, leagueFinances(league));
		return {
			transfers: left.transfers,
			wages: seasonWages(club),
			wageLimit,
			estimated: {
				wages: club.contracts.some(({ estimated }) =>
					estimated.includes("salary"),
				),
				cap: wageLimit.by === "league" && leagueCap?.estimated === true,
			},
		};
	};
}

/**
 * The `career.teams` query (E1): the leagues of a packaged content set that
 * have teams, each club as a career created with it would start. It needs no
 * career.
 */
export function careerTeams(
	{ setup }: CareerState,
	{ content: set }: { content: ContentSet },
): CareerTeams {
	const content = setup.content[set]();
	const body = seasonBody(set, content);
	const { year, competitions, teams } = body;
	const info = new Map(content.match.teams.map((team) => [team.id, team]));
	const places = new Map(
		openingRanking(teams, content.match.teams).map(({ team, place }) => [
			team,
			place,
		]),
	);
	const squadOf = squads(content.content.players);
	const moneyOf = openingPurses(
		{
			year,
			formats: competitions,
			graph: { teams: new Map(teams.map((team) => [team.id, team])) },
			content,
		},
		set,
	);
	const clubView = (id: string, league: string): Club => {
		const { name = id, short } = info.get(id) ?? {};
		return {
			id,
			name,
			...(short && { short }),
			...boardObjectives(body, id),
			worldPlace: places.get(id) ?? places.size,
			...squadOf(id),
			staff: staffOf(content.match.staff ?? [], id),
			money: moneyOf(id, league),
		};
	};
	return {
		year,
		leagues: competitions.flatMap(({ id: league, kind }) => {
			const clubs = teams
				.filter(({ competition }) => competition === league)
				.map(({ id }) => clubView(id, league))
				.sort((a, b) => a.leagueRank - b.leagueRank);
			return kind === "league" && clubs.length
				? [{ id: league, teams: clubs }]
				: [];
		}),
	};
}
