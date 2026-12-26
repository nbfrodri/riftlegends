import { eventPlaces } from "../../competition/region-seats";
import { stageKey } from "../../competition/stage-model";
import { SCALE } from "../../math/fixed";
import { idiv, roundHalfEven } from "../../math/int";
import { yearAwards } from "../awards";
import type { NewsWeek } from "./read";
import {
	eventOf,
	type NewsSource,
	type PlayerId,
	type Story,
	toTeam,
} from "./story";

// The news of the results: titles, awards, upsets, the world's number one and
// the Worlds places the MSI gives.

const toCompetition = (competition: string) =>
	({ to: "competition", competition }) as const;

/** The facts that finished a competition, each with its title. */
const finals = (week: NewsWeek) =>
	week.facts("competition.stageFinished").flatMap(({ position, day }) => {
		const honour = week.honours.find((won) => won.position === position);
		return honour ? [{ position, day, honour }] : [];
	});

export const titles: NewsSource = {
	facts: ["competition.stageFinished"],
	tell: (week) =>
		finals(week).map(({ position, day, honour }) => {
			const { competition, team: club, mvp } = honour;
			return {
				class: "title",
				template: mvp ? "titleMvp" : "title",
				position,
				day,
				event: eventOf.title(competition),
				values: {
					club,
					competition,
					...(mvp && { player: mvp.player as PlayerId }),
				},
				importance: week.graph.leagues.has(competition) ? 2 : 3,
				link: toCompetition(competition),
			};
		}),
};

export const awards: NewsSource = {
	facts: ["competition.stageFinished"],
	tell: (week) => {
		const leagues = finals(week).filter(({ honour }) =>
			week.graph.leagues.has(honour.competition),
		);
		// Only the week a league ends reads its year.
		if (!leagues.length) return [];
		const given = yearAwards(week.graph, week.awardRows(), week.year);
		return leagues.flatMap(({ position, day, honour }): Story[] => {
			const { competition } = honour;
			const mvp = given.competitions.find(
				(row) => row.competition === competition,
			)?.mvp;
			const best = given.leagues.find(({ league }) => league === competition)
				?.teams[0];
			if (!mvp || !best?.length) return [];
			const player = mvp.player as PlayerId;
			return [
				{
					class: "awards",
					template: "awards",
					position,
					day,
					event: `awards:${competition}`,
					values: {
						player,
						club: mvp.team,
						competition,
						players: best.map((line) => line.player as PlayerId),
					},
					importance: 1,
					link: { to: "player", player },
				},
			];
		});
	},
};

/** The winner's chance, out of 10,000, under which a win is an upset. */
const UPSET = SCALE / 4;

export const upsets: NewsSource = {
	facts: ["competition.seriesRecorded", "competition.stageFinished"],
	tell: (week) => {
		const played = week.facts("competition.seriesRecorded");
		const decided = finals(week);
		/** The competition whose title this series decided, if any. */
		const titleOf = (position: number, team: string) =>
			decided.find(
				(final) =>
					final.honour.team === team &&
					played
						.filter(
							(row) =>
								row.position < final.position &&
								row.competition === final.honour.competition,
						)
						.at(-1)?.position === position,
			)?.honour.competition;
		return week.series
			.filter(({ expected }) => expected < UPSET)
			.flatMap(({ position, team, opponent, competition, expected }) => {
				const day = played.find((row) => row.position === position)?.day;
				if (day === undefined) return [];
				const title = titleOf(position, team);
				return [
					{
						class: "upset" as const,
						template: "upset" as const,
						position,
						day,
						event: title ? eventOf.title(title) : `series:${position}`,
						values: {
							club: team,
							rival: opponent,
							competition,
							percent: roundHalfEven(expected, idiv(SCALE, 100)),
						},
						importance: 1,
						link: toCompetition(competition),
					},
				];
			});
	},
};

export const numberOne: NewsSource = {
	facts: ["competition.seriesRecorded"],
	tell: (week) => {
		const [now, before] = week.leaders;
		const last = week.facts("competition.seriesRecorded").at(-1);
		if (!now || !before || !last || now.team === before.team) return [];
		return [
			{
				class: "ranking",
				template: "ranking",
				position: last.position,
				day: last.day,
				event: "ranking",
				values: { club: now.team, rival: before.team },
				importance: 2,
				link: { to: "ranking" },
			},
		];
	},
};

export const extraPlaces: NewsSource = {
	facts: ["competition.stageFinished"],
	tell: ({ graph, facts }) =>
		facts("competition.stageFinished").flatMap((fact) => {
			const { position, day, standings } = fact;
			const key = stageKey(fact);
			const results = new Map([[key, { standings: { rows: standings } }]]);
			return [...(graph.seatings ?? [])].flatMap(([event, seating]) => {
				if (!seating.extraPlace || stageKey(seating) !== key) return [];
				const count = (league: string, known: typeof results) =>
					eventPlaces(graph, event, known).places.filter(
						(place) => place.league === league,
					).length;
				const leagues = seating.leagues.filter(
					(league) => count(league, results) > count(league, new Map()),
				);
				if (!leagues.length) return [];
				return [
					{
						class: "places" as const,
						template: "places" as const,
						position,
						subject: event,
						day,
						event: `places:${event}`,
						values: { competition: event, leagues },
						importance: 2,
						link: toCompetition(event),
					},
				];
			});
		}),
};

/** A club passes another in the fans of its league: told of the one that rises. */
export const fans: NewsSource = {
	facts: ["finance.budgetSet"],
	tell: (week) =>
		week.facts("finance.budgetSet").flatMap(({ position, day, clubs }) =>
			clubs.flatMap(({ team, fans: moved }): Story[] => {
				const competition = week.graph.teams.get(team)?.competition;
				if (!moved || !competition || moved.place === moved.previousPlace)
					return [];
				const up = moved.place < moved.previousPlace;
				if (!up && team !== week.clubAt(position)) return [];
				return [
					{
						class: "fans",
						template: up ? "fansUp" : "fansDown",
						position,
						subject: team,
						day,
						event: `fans:${team}`,
						values: { club: team, competition, place: moved.place },
						importance: 1,
						link: toTeam(team),
					},
				];
			}),
		),
};
