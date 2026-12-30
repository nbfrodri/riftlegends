import { mvpOf } from "../../draft/summary";
import { SCALE } from "../../math/fixed";
import { idiv, roundHalfEven } from "../../math/int";
import { yearAwards } from "../awards";
import { homesOf } from "../squad-popularity";
import type { NewsWeek } from "./read";
import {
	eventOf,
	type NewsSource,
	type PlayerId,
	type Story,
	toCompetition,
} from "./story";

// The news of the results: titles, awards and upsets.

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

/** What the series at `position` is of: its title if it decided one, or itself. */
export function seriesEvent(week: NewsWeek, position: number) {
	const title = finals(week).find(
		(won) => finalOf(week, won)?.position === position,
	);
	return title ? eventOf.title(title.honour.competition) : `series:${position}`;
}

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
		const rows = week.awardRows();
		const given = yearAwards(week.graph, rows, week.year);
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
						// The club of that season, which may not be theirs any more.
						players: best.flatMap(({ player, role }) =>
							homesOf(
								rows.rosters.filter(
									(row) =>
										row.year === week.year &&
										row.competition === competition &&
										row.player === player &&
										row.role === role,
								),
							).map(({ team: club }) => ({
								player: player as PlayerId,
								club,
								role,
							})),
						),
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
		return week.series
			.filter(({ expected }) => expected < UPSET)
			.flatMap((row) => {
				const { position, team, opponent, competition, expected } = row;
				const day = played.find((fact) => fact.position === position)?.day;
				if (day === undefined) return [];
				return [
					{
						class: "upset" as const,
						template: "upset" as const,
						position,
						day,
						event: seriesEvent(week, position),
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
