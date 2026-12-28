import { ROLES } from "@rift-legends/contracts";
import { ageOn, seasonDate } from "@rift-legends/contracts/age";
import { roundHalfEven } from "../../math/int";
import { byId, groupBy } from "../awards";
import { seriesEvent } from "./competitions";
import {
	type Appearance,
	appearancesIn,
	playedIn,
	type Recorded,
	recorded,
} from "./games";
import type { NewsWeek } from "./read";
import { isBefore, stayOn } from "./stays";
import { type NewsSource, type Story, toCompetition, toPlayer } from "./story";

// What the games of a week tell of their players (plan 22; #2081): the team of
// the week, who faces the club he left and the youngsters who win a place.

/** The series of the user's league, with the club they had that day. */
const ofLeague = (week: NewsWeek) =>
	recorded(week).filter(({ position, competition }) => {
		const club = week.clubAt(position);
		return (
			club !== null && week.graph.teams.get(club)?.competition === competition
		);
	});

/** The best mean of each position; of a tie, who played more games. */
const bestFive = (lines: readonly Appearance[]) =>
	ROLES.flatMap((role) => {
		const own = lines.filter((line) => line.role === role);
		const [best] = [...groupBy(own, ({ player }) => player).values()]
			.map((games) => ({
				games,
				sum: games.reduce((sum, { rating }) => sum + rating, 0),
			}))
			.sort(
				(a, b) =>
					b.sum * a.games.length - a.sum * b.games.length ||
					b.games.length - a.games.length ||
					byId(a.games[0]?.player ?? "", b.games[0]?.player ?? ""),
			);
		const last = best?.games.at(-1);
		if (!best || !last) return [];
		return [{ ...last, rating: roundHalfEven(best.sum, best.games.length) }];
	});

export const teamOfTheWeek: NewsSource = {
	facts: ["competition.seriesRecorded"],
	tell: (week) => {
		const all = ofLeague(week);
		const last = all.at(-1);
		if (!last) return [];
		const { competition, position, day } = last;
		const five = bestFive(
			all
				.filter((series) => series.competition === competition)
				.flatMap((series) => appearancesIn(week, series)),
		);
		const [best] = [...five].sort((a, b) => b.rating - a.rating);
		const players = five.map(({ player }) => player);
		// Someone may play two positions in a week.
		if (!best || new Set(players).size !== ROLES.length) return [];
		const { player, rating } = best;
		return [
			{
				class: "weekly",
				template: "weekly",
				position,
				day,
				event: "weekly",
				values: { competition, player, rating, players },
				importance: 1,
				link: toCompetition(competition),
				figure: () => ({ kind: "lineup", players: five }),
			},
		];
	},
};

/** The seasons back someone may have left a club for it to be news. */
const LATELY = 1;

/** The players of the career, each where he started it. */
const playersOf = ({ career }: NewsWeek) =>
	new Map(career.content.content.players.map((player) => [player.id, player]));
type Players = ReturnType<typeof playersOf>;

/** A player who changed club lately, and every club he has been in. */
interface Mover {
	readonly player: string;
	readonly home: string | null;
	readonly clubs: ReadonlySet<string | null>;
}

const moversOf = ({ career, year }: NewsWeek, players: Players): Mover[] =>
	[...career.clubMoves].flatMap(([player, moves]) => {
		if (!moves.some((move) => move.year >= year - LATELY)) return [];
		const home = players.get(player)?.team ?? null;
		return [
			{ player, home, clubs: new Set([home, ...moves.map((m) => m.to)]) },
		];
	});

/** Who plays in `series` against the club they left, for the first time. */
function reunionsIn(
	week: NewsWeek,
	movers: readonly Mover[],
	series: Recorded,
): Story[] {
	const { position, day, competition, teams, score } = series;
	const now = { year: week.year, day };
	return movers.flatMap(({ player: id, home, clubs }): Story[] => {
		if (!teams.every((team) => clubs.has(team))) return [];
		const stay = stayOn(week.career, id, home, now);
		if (!stay?.since || stay.since.year < week.year - LATELY) return [];
		const { club, from: rival, since } = stay;
		const side = teams.indexOf(club);
		if (rival === null || side < 0 || teams[1 - side] !== rival) return [];
		const line = appearancesIn(week, series).find(
			(one) => one.player === id && one.club === club,
		);
		if (!line) return [];
		const met = week.lastSeries(club, position, rival);
		if (met && !isBefore(met, since)) return [];
		const { player } = line;
		return [
			{
				class: "reunion",
				template: "reunion",
				position,
				subject: player,
				day,
				event: seriesEvent(week, position),
				values: {
					...{ player, club, rival, competition },
					score: side === 0 ? [...score] : [score[1], score[0]],
				},
				importance: 1,
				link: toPlayer(player),
				figure: () => ({ kind: "move", from: rival, to: club, until: null }),
			},
		];
	});
}

export const reunion: NewsSource = {
	facts: ["competition.seriesRecorded"],
	tell: (week) => {
		const movers = moversOf(week, playersOf(week));
		return recorded(week).flatMap((series) => reunionsIn(week, movers, series));
	},
};

/** The oldest a youngster is. */
const YOUNG = 20;

/** Someone of the five who is young, with the club he started the career in. */
function youngIn(
	week: NewsWeek,
	players: Players,
	five: readonly Appearance[],
	day: number,
) {
	const today = seasonDate(week.year, day);
	return [...new Set(five.map(({ player }) => player))].flatMap((player) => {
		const known = players.get(player);
		const age = ageOn(known?.birthDate, today);
		return !known || age === undefined || age > YOUNG
			? []
			: [{ player, home: known.team, age }];
	});
}

/** The youngsters of `club` in `series` who were its substitutes before. */
function promotedIn(
	week: NewsWeek,
	players: Players,
	series: Recorded,
	club: string,
): Story[] {
	const { position, day, competition } = series;
	const five = appearancesIn(week, series).filter((one) => one.club === club);
	const young = youngIn(week, players, five, day);
	if (!young.length) return [];
	const last = week.lastSeries(club, position);
	const [game] = last ? week.gamesBefore(last.fact.position, 1) : [];
	if (!last || !game) return [];
	const before = playedIn(game).filter((one) => one.club === club);
	return young.flatMap(({ player, home, age }): Story[] => {
		const wasIn = stayOn(week.career, player, home, last)?.club === club;
		if (!wasIn || before.some((one) => one.player === player)) return [];
		return [
			{
				class: "youngster",
				template: "youngster",
				position,
				subject: player,
				day,
				event: `place:${player}`,
				values: { player, club, competition, age },
				importance: 1,
				link: toPlayer(player),
			},
		];
	});
}

export const youngster: NewsSource = {
	facts: ["competition.seriesRecorded"],
	tell: (week) => {
		const players = playersOf(week);
		return ofLeague(week).flatMap((series) =>
			series.teams.flatMap((club) => promotedIn(week, players, series, club)),
		);
	},
};
