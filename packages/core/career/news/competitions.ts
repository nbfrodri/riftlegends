import { stageNameSchema } from "@rift-legends/contracts";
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
export const seriesFigure =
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
function finalOf(week: NewsWeek, { position, title }: Final) {
	if (!title.mvp) return undefined;
	const last = week.series
		.filter(
			(row) => row.position < position && row.competition === title.competition,
		)
		.at(-1);
	return last?.team === title.team ? last : undefined;
}

interface Final {
	readonly position: number;
	readonly day: number;
	readonly title: ReturnType<NewsWeek["titles"]>[number];
	/** The title of the year, and not only of a split before the last one. */
	readonly isYear: boolean;
}

/** The facts that finished a competition or a split, each with its title. */
export const finals = (week: NewsWeek): Final[] =>
	week.facts("competition.stageFinished").flatMap(({ position, day }) => {
		const at = (won: { readonly position: number }) =>
			won.position === position;
		const title = week.titles().find(at);
		return title
			? [{ position, day, title, isYear: week.honours.some(at) }]
			: [];
	});

/** What the series at `position` is of: its title if it decided one, or itself. */
export function seriesEvent(week: NewsWeek, position: number) {
	const won = finals(week).find(
		(final) => finalOf(week, final)?.position === position,
	);
	return won ? eventOf.title(won.title.competition) : `series:${position}`;
}

/** The split of `title` as the texts name it; none in a career without them. */
const splitOf = ({ split }: Final["title"]) =>
	stageNameSchema.shape.split.safeParse(split).data;

export const titles: NewsSource = {
	facts: ["competition.stageFinished"],
	tell: (week) =>
		finals(week).map((won) => {
			const { position, day, title, isYear } = won;
			const { competition, team: club, mvp } = title;
			const split = isYear ? undefined : splitOf(title);
			const final = finalOf(week, won);
			const told = mvp &&
				final && {
					player: mvp.player as PlayerId,
					rival: final.opponent,
					score: [...final.score] as [number, number],
				};
			return {
				class: "title",
				template: `title${split ? "Split" : ""}${told ? "Mvp" : ""}` as const,
				position,
				day,
				event: eventOf.title(competition),
				values: { club, competition, ...(split && { split }), ...told },
				importance: week.graph.leagues.has(competition) ? 2 : 3,
				link: toCompetition(competition),
				...(final && { figure: seriesFigure(week, final) }),
			};
		}),
};

export const awards: NewsSource = {
	facts: ["competition.stageFinished"],
	tell: (week) => {
		const leagues = finals(week).filter(
			({ isYear, title }) =>
				isYear && week.graph.leagues.has(title.competition),
		);
		// Only the week a league ends reads its year.
		if (!leagues.length) return [];
		const rows = week.awardRows();
		const given = yearAwards(week.graph, rows, week.year);
		return leagues.flatMap(({ position, day, title }): Story[] => {
			const { competition } = title;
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
