import type { NewsFigure, NewsValues } from "@rift-legends/contracts";
import type { StageNode } from "../../competition/stage-model";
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

/**
 * Who of `out` to tell, the user's club first. The title tells the week that
 * ends a competition, but for the exit of the user's club before the final.
 */
export function outOf(
	week: NewsWeek,
	competition: string,
	out: readonly string[],
	own: string | null,
) {
	const won = finals(week).find(
		({ title }) => title.competition === competition,
	);
	if (!won) return ownFirst(out, own);
	const { team, runnerUp } = won.title;
	const fell = out.filter((club) => club !== team && club !== runnerUp);
	return own !== null && fell.includes(own) ? ownFirst(fell, own) : [];
}

/** Each split of a league with something of the week, with its stages. */
const splitsOfWeek = (week: NewsWeek, competitions: readonly string[]) =>
	[...new Set(competitions)]
		.filter((competition) => week.graph.leagues.has(competition))
		.flatMap((competition) =>
			splitsIn(week, competition).map((nodes) => ({ competition, nodes })),
		);

/** The end of a split that tells more of what is at stake than the split. */
const GOAL = "roadToMsi";

/** What whoever falls in `nodes` is out of: their split, or its own goal. */
function missedIn(nodes: readonly StageNode[]) {
	const name = nodes.at(-1)?.stage.name;
	return {
		...(name?.split && { split: name.split }),
		...(name?.stage === GOAL && { goal: name.stage }),
	};
}

/** The name of a table, but for the regular season, which has its own texts. */
function tableIn(nodes: readonly StageNode[], ended: Finished) {
	const name = nodes.find(({ ref }) => ref.stage === ended.stage)?.stage.name;
	return name && name.stage !== "regularSeason" ? { stage: name.stage } : {};
}

/** The first clubs that the end of a table is drawn with. */
const PODIUM = 3;

const finishedIn = (week: NewsWeek) => week.facts("competition.stageFinished");
type Finished = ReturnType<typeof finishedIn>[number];

/** What to tell of `table`: of the user's club if it is there, or its first. */
function endOf(
	week: NewsWeek,
	nodes: readonly StageNode[],
	ended: Finished,
	stillIn: ReadonlySet<string>,
	out: readonly string[],
): Pick<Story, "template" | "values" | "figure"> | undefined {
	const { competition, standings, position } = ended;
	const about = {
		...{ competition },
		...missedIn(nodes),
		...tableIn(nodes, ended),
	};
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
			template: `${about.stage ? "group" : "regular"}${out.length ? "" : "All"}`,
			values: {
				...{ club: first.team, ...about },
				...(out.length && { clubs: [...out] }),
			},
			figure,
		};
	return {
		template: stillIn.has(mine.team)
			? "regularThrough"
			: about.goal
				? "regularMissed"
				: "regularOut",
		values: {
			...{ club: mine.team, rival: first.team },
			...{ ...about, place: mine.rank },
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
				const told = endOf(week, nodes, table, stillIn, out);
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

type Told = Pick<Story, "template" | "values">;

/** Who is left after some fell: a final, some clubs, or the end of it all. */
function leftOf(
	{ stillIn }: ReturnType<typeof knockoutsAt>,
	left: readonly string[],
	values: NewsValues,
): Told {
	const [club, rival, ...others] = left;
	if (!stillIn.size) return { template: "playoffsEnd", values };
	return club && rival && !others.length
		? { template: "playoffsFinal", values: { ...values, club, rival } }
		: { template: "playoffsOut", values: { ...values, count: left.length } };
}

export const playoffs: NewsSource = {
	facts: ["competition.seriesRecorded", "competition.stageFinished"],
	tell: (week) => {
		const series = recorded(week);
		const competitions = series.map(({ competition }) => competition);
		return splitsOfWeek(week, competitions).flatMap(
			({ competition, nodes }): Story[] => {
				const last = series
					.filter(isOf(nodes.filter(({ bracket }) => bracket)))
					.at(-1);
				if (!last) return [];
				const now = knockoutsAt(week, nodes);
				const own = week.clubAt(last.position);
				const clubs = outOf(week, competition, now.out, own);
				if (!clubs.length) return [];
				const left = ownFirst(now.alive, own);
				const values = { competition, ...missedIn(nodes), clubs };
				return [
					{
						class: "playoffs",
						...leftOf(now, left, values),
						...{ position: last.position, day: last.day },
						event: `playoffs:${competition}`,
						importance: 1,
						link: toCompetition(competition),
						figure: clubsFigure(left, clubs),
					},
				];
			},
		);
	},
};
