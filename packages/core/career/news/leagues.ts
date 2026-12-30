import type { NewsFigure } from "@rift-legends/contracts";
import { finals } from "./competitions";
import { recorded } from "./games";
import { isOf, knockoutsAt, splitAt, splitsIn } from "./knockouts";
import type { NewsWeek } from "./read";
import { type NewsSource, ownFirst, type Story, toCompetition } from "./story";

// The news of every league between its titles (plan 22; #2234): the end of a
// stage with a table, and who falls in its knockouts.

/** Those still in, and after them, dimmed, those that are out. */
export const clubsFigure =
	(alive: readonly string[], out: readonly string[]) => (): NewsFigure => ({
		kind: "clubs",
		clubs: [
			...alive.map((club) => ({ club, isOut: false })),
			...out.map((club) => ({ club, isOut: true })),
		],
	});

/** Each split of a league with something of the week, with its stages. */
const splitsOfWeek = (week: NewsWeek, competitions: readonly string[]) =>
	[...new Set(competitions)]
		.filter((competition) => week.graph.leagues.has(competition))
		.flatMap((competition) =>
			splitsIn(week, competition).map((nodes) => ({ competition, nodes })),
		);

/** The first clubs that the end of a table is drawn with. */
const PODIUM = 3;

const finishedIn = (week: NewsWeek) => week.facts("competition.stageFinished");
type Finished = ReturnType<typeof finishedIn>[number];

/** What to tell of `table`: of the user's club if it is there, or its first. */
function endOf(
	week: NewsWeek,
	{ competition, standings, position }: Finished,
	stillIn: ReadonlySet<string>,
	out: readonly string[],
): Pick<Story, "template" | "values" | "figure"> | undefined {
	const rows = [...standings].sort((a, b) => a.rank - b.rank);
	const own = week.clubAt(position);
	const [first] = rows;
	if (!first) return undefined;
	const mine = rows.find(({ team }) => team === own);
	const figure = (): NewsFigure => ({
		kind: "table",
		unit: "wins",
		rows: rows
			.filter((row, index) => index < PODIUM || row === mine)
			.map(({ team: club, rank: place, seriesWins: value }) => ({
				...{ club, place, value },
				own: club === own,
			})),
	});
	if (!mine || mine === first)
		return {
			template: out.length ? "regular" : "regularAll",
			values: {
				...{ club: first.team, competition },
				...(out.length && { clubs: [...out] }),
			},
			figure,
		};
	return {
		template: stillIn.has(mine.team) ? "regularThrough" : "regularOut",
		values: {
			...{ club: mine.team, rival: first.team },
			...{ competition, place: mine.rank },
		},
		figure,
	};
}

export const regular: NewsSource = {
	facts: ["competition.stageFinished"],
	tell: (week) => {
		const finished = finishedIn(week);
		const competitions = finished.map(({ competition }) => competition);
		return splitsOfWeek(week, competitions).flatMap(
			({ competition, nodes }): Story[] => {
				const tables = nodes.filter(({ bracket }) => !bracket);
				const ended = finished.filter(isOf(tables));
				const own = ended.find(({ position, standings }) => {
					const club = week.clubAt(position);
					return standings.some(({ team }) => team === club);
				});
				// Of a stage in several tables, the first one has the best.
				const best = ended.find(isOf(tables.slice(0, 1)));
				const table = own ?? best;
				if (!table) return [];
				const { stillIn } = splitAt(week, nodes);
				// A split that ends with its table leaves nobody out.
				const out = stillIn.size
					? ended
							.flatMap(({ standings }) => standings)
							.map(({ team }) => team)
							.filter((club) => !stillIn.has(club))
					: [];
				const told = endOf(week, table, stillIn, out);
				if (!told) return [];
				return [
					{
						class: "regular",
						...told,
						...{ position: table.position, day: table.day },
						event: `regular:${competition}`,
						importance: 1,
						link: toCompetition(competition),
					},
				];
			},
		);
	},
};

export const playoffs: NewsSource = {
	facts: ["competition.seriesRecorded", "competition.stageFinished"],
	tell: (week) => {
		const series = recorded(week);
		const won = new Set(finals(week).map(({ title }) => title.competition));
		const competitions = series
			.map(({ competition }) => competition)
			.filter((competition) => !won.has(competition));
		return splitsOfWeek(week, competitions).flatMap(
			({ competition, nodes }): Story[] => {
				const last = series
					.filter(isOf(nodes.filter(({ bracket }) => bracket)))
					.at(-1);
				if (!last) return [];
				const { out, stillIn, alive } = knockoutsAt(week, nodes);
				// Knockouts that give places and no title end with those that go.
				if (!out.length || !stillIn.size) return [];
				const own = week.clubAt(last.position);
				const clubs = ownFirst(out, own);
				const left = ownFirst(alive, own);
				const [club, rival, ...others] = left;
				const isFinal = club && rival && !others.length;
				return [
					{
						class: "playoffs",
						...{ position: last.position, day: last.day },
						event: `playoffs:${competition}`,
						...(isFinal
							? {
									template: "playoffsFinal",
									values: { club, rival, competition, clubs },
								}
							: {
									template: "playoffsOut",
									values: { competition, clubs, count: left.length },
								}),
						importance: 1,
						link: toCompetition(competition),
						figure: clubsFigure(left, clubs),
					},
				];
			},
		);
	},
};
