import type { ClubBudget } from "@rift-legends/contracts";
import { eventPlaces } from "../../competition/region-seats";
import { stageKey } from "../../competition/stage-model";
import { mvpOf } from "../../draft/summary";
import { SCALE } from "../../math/fixed";
import { idiv, roundHalfEven } from "../../math/int";
import { byId, yearAwards } from "../awards";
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

type Series = NewsWeek["series"][number];

/** A series with the best player of each club in it. */
const seriesFigure =
	(week: NewsWeek, { position, team, opponent, score, expected }: Series) =>
	() => {
		const games = week
			.gamesBefore(position, score[0] + score[1])
			.map(({ players }) => players as Parameters<typeof mvpOf>[0][number]);
		const side = (club: string, won: number) => ({
			club,
			player: (mvpOf(games, club)?.player ?? null) as PlayerId | null,
			games: won,
		});
		return {
			kind: "series" as const,
			sides: [side(team, score[0]), side(opponent, score[1])] as [
				ReturnType<typeof side>,
				ReturnType<typeof side>,
			],
			chance: expected,
		};
	};

/** The series that gave its title, if a final did: only that one has an MVP. */
function finalOf(week: NewsWeek, { position, honour }: Final) {
	if (!honour.mvp) return undefined;
	const last = week.series
		.filter(
			(row) =>
				row.position < position && row.competition === honour.competition,
		)
		.at(-1);
	return last?.team === honour.team ? last : undefined;
}

interface Final {
	readonly position: number;
	readonly day: number;
	readonly honour: NewsWeek["honours"][number];
}

/** The facts that finished a competition, each with its title. */
const finals = (week: NewsWeek): Final[] =>
	week.facts("competition.stageFinished").flatMap(({ position, day }) => {
		const honour = week.honours.find((won) => won.position === position);
		return honour ? [{ position, day, honour }] : [];
	});

export const titles: NewsSource = {
	facts: ["competition.stageFinished"],
	tell: (week) =>
		finals(week).map((won) => {
			const { position, day, honour } = won;
			const { competition, team: club, mvp } = honour;
			const final = finalOf(week, won);
			const told = mvp &&
				final && {
					player: mvp.player as PlayerId,
					rival: final.opponent,
					score: [...final.score] as [number, number],
				};
			return {
				class: "title",
				template: told ? "titleMvp" : "title",
				position,
				day,
				event: eventOf.title(competition),
				values: { club, competition, ...told },
				importance: week.graph.leagues.has(competition) ? 2 : 3,
				link: toCompetition(competition),
				...(final && { figure: seriesFigure(week, final) }),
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
					figure: () => ({
						kind: "lineup",
						players: best.map((line) => line.player as PlayerId),
					}),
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
		const titleOf = (position: number) =>
			decided.find((won) => finalOf(week, won)?.position === position)?.honour
				.competition;
		return week.series
			.filter(({ expected }) => expected < UPSET)
			.flatMap((row) => {
				const { position, team, opponent, competition, expected } = row;
				const day = played.find((fact) => fact.position === position)?.day;
				if (day === undefined) return [];
				const title = titleOf(position);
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
							score: [...row.score] as [number, number],
							percent: roundHalfEven(expected, idiv(SCALE, 100)),
						},
						importance: 1,
						link: toCompetition(competition),
						figure: seriesFigure(week, row),
					},
				];
			});
	},
};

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
