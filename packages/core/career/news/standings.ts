import type { ClubBudget } from "@rift-legends/contracts";
import { eventPlaces } from "../../competition/region-seats";
import { stageKey } from "../../competition/stage-model";
import { byId } from "../awards";
import type { NewsWeek } from "./read";
import { type NewsSource, type Story, toCompetition, toTeam } from "./story";

// The news of the tables: the number one of the world, the fans of each league
// and the Worlds places the MSI gives.

/** The first clubs of the world that a new number one is drawn with. */
const PODIUM = 3;

export const numberOne: NewsSource = {
	facts: ["competition.seriesRecorded"],
	tell: (week) => {
		const [now] = week.ranking;
		const before = week.leaderBefore;
		const last = week.facts("competition.seriesRecorded").at(-1);
		if (!now || !before || !last || now.team === before) return [];
		return [
			{
				class: "ranking",
				template: "ranking",
				position: last.position,
				day: last.day,
				event: "ranking",
				values: { club: now.team, rival: before },
				importance: 2,
				link: { to: "ranking" },
				figure: () => {
					const own = week.clubAt(last.position);
					return {
						kind: "table",
						unit: "points",
						rows: week.ranking
							.filter(({ place, team }) => place <= PODIUM || team === own)
							.map(({ team: club, points: value, place }) => ({
								club,
								place,
								value,
								own: club === own,
							})),
					};
				},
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
			const bestOf = (league: string) =>
				[...standings]
					.sort((a, b) => a.rank - b.rank)
					.find(({ team }) => graph.teams.get(team)?.competition === league)
					?.team ?? null;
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
						figure: () => ({
							kind: "places" as const,
							leagues: leagues.map((league) => ({
								league,
								club: bestOf(league),
							})),
						}),
					},
				];
			});
		}),
};

/** The clubs of a league by what their fans bring in, from the first. */
function fansFigure(
	week: NewsWeek,
	position: number,
	budgets: readonly (Pick<ClubBudget, "income"> & { readonly team: string })[],
	league: string,
) {
	const own = week.clubAt(position);
	const rows = budgets
		.filter(({ team }) => week.graph.teams.get(team)?.competition === league)
		.map(({ team, income }) => ({ team, value: income.parts.fans }))
		.sort((a, b) => b.value - a.value || byId(a.team, b.team))
		.map(({ team, value }, index) => ({
			club: team,
			place: index + 1,
			value,
			own: team === own,
		}));
	return { kind: "table" as const, unit: "fans" as const, rows };
}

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
						figure: () => fansFigure(week, position, clubs, competition),
					},
				];
			}),
		),
};
