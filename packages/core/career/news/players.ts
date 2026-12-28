import { ROLES } from "@rift-legends/contracts";
import { ageOn, seasonDate } from "@rift-legends/contracts/age";
import { max, roundHalfEven } from "../../math/int";
import { byId, groupBy } from "../awards";
import { seriesEvent } from "./competitions";
import {
	type Appearance,
	appearancesIn,
	type Recorded,
	recorded,
} from "./games";
import { knownFact, type NewsWeek } from "./read";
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

/** The games that are enough for the team of the week, however many others play. */
const ENOUGH = 2;

/**
 * The best mean of each position, among those who played enough games or half as
 * many as who played most in it; of a tie, who played more.
 */
const bestFive = (lines: readonly Appearance[]) =>
	ROLES.flatMap((role) => {
		const own = lines.filter((line) => line.role === role);
		const all = [...groupBy(own, ({ player }) => player).values()];
		const most = all.map((games) => games.length).reduce(max, 0);
		const [best] = all
			.filter(({ length }) => length >= ENOUGH || length * 2 >= most)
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

/** The club `mover` left lately for the one he is in on `day`, if he did. */
function leftLately(week: NewsWeek, { player, home }: Mover, day: number) {
	const now = { year: week.year, day };
	const stay = stayOn(week.career, player, home, now);
	if (!stay?.since || !stay.left || stay.from === null) return null;
	const { club, from: rival, since, left } = stay;
	return left.year < week.year - LATELY ? null : { club, rival, since };
}

/** Who plays in `series` against the club they left, for the first time. */
function reunionsIn(
	week: NewsWeek,
	movers: readonly Mover[],
	series: Recorded,
): Story[] {
	const { position, day, competition, teams, score } = series;
	return movers.flatMap((mover): Story[] => {
		if (!teams.every((team) => mover.clubs.has(team))) return [];
		const stay = leftLately(week, mover, day);
		if (!stay) return [];
		const { club, rival, since } = stay;
		const side = teams.indexOf(club);
		if (side < 0 || teams[1 - side] !== rival) return [];
		const line = appearancesIn(week, series).find(
			(one) => one.player === mover.player && one.club === club,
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

/** Who is young of `club` and plays all of `series`, as the career has them. */
function youngIn(
	week: NewsWeek,
	players: Players,
	series: Recorded,
	club: string,
) {
	const { day, score } = series;
	const today = seasonDate(week.year, day);
	const own = appearancesIn(week, series).filter((one) => one.club === club);
	return [...groupBy(own, ({ player }) => player).values()].flatMap((games) => {
		const [first] = games;
		const {
			birthDate,
			team = null,
			sub = false,
		} = players.get(first?.player ?? "") ?? {};
		const age = ageOn(birthDate, today);
		const isWhole = games.length === score[0] + score[1];
		return !first || !isWhole || age === undefined || age > YOUNG
			? []
			: [
					{
						player: first.player,
						home: team,
						wasStarter: team === club && !sub,
						age,
					},
				];
	});
}

/** The series of `club` before `position`, the last first. */
function* seriesBefore(week: NewsWeek, club: string, position: number) {
	let past = week.lastSeries(club, position);
	while (past) {
		const fact = knownFact(past.fact);
		if (fact?.type !== "competition.seriesRecorded") return;
		yield { ...past, fact };
		past = week.lastSeries(club, fact.position);
	}
}

/**
 * Whether `player` was a substitute of `club` until `position`: in it for its
 * last series, and in no game of any. Very few get to be looked for this far.
 */
function wasSubstitute(
	week: NewsWeek,
	{ player, home }: { readonly player: string; readonly home: string | null },
	club: string,
	position: number,
) {
	let isLast = true;
	for (const past of seriesBefore(week, club, position)) {
		if (isLast && stayOn(week.career, player, home, past)?.club !== club)
			return false;
		const games = appearancesIn(week, past.fact);
		if (isLast && !games.length) return false;
		if (games.some((one) => one.player === player && one.club === club))
			return false;
		isLast = false;
	}
	return !isLast;
}

/** The youngsters of `club` in `series` who were its substitutes before. */
const promotedIn = (
	week: NewsWeek,
	players: Players,
	series: Recorded,
	club: string,
): Story[] =>
	youngIn(week, players, series, club)
		.filter(
			(one) =>
				!one.wasStarter && wasSubstitute(week, one, club, series.position),
		)
		.map(({ player, age }) => ({
			class: "youngster",
			template: "youngster",
			position: series.position,
			subject: player,
			day: series.day,
			event: `place:${player}`,
			values: { player, club, competition: series.competition, age },
			importance: 1,
			link: toPlayer(player),
		}));

export const youngster: NewsSource = {
	facts: ["competition.seriesRecorded"],
	tell: (week) => {
		const players = playersOf(week);
		return ofLeague(week).flatMap((series) =>
			series.teams.flatMap((club) => promotedIn(week, players, series, club)),
		);
	},
};
