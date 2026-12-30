import {
	type StageNode,
	sourceRef,
	sourcesOf,
	splitsOf,
	stageKey,
} from "../../competition/stage-model";
import { byId } from "../awards";
import type { NewsWeek, YearSeries } from "./read";

// Who is still in a split or an international when a week ends (plan 22;
// #2234). The format decides it, so whoever plays later was not out: the
// series saved after the week tell it, and in the season in play, also those
// that the stages wait for. That is why no later week changes an older one.

type Season = NonNullable<NewsWeek["career"]["season"]["season"]>;

/** The stages of each split of `competition`, or all of an international. */
export const splitsIn = (
	{ graph }: Pick<NewsWeek, "graph">,
	competition: string,
): StageNode[][] =>
	splitsOf({
		stages: [...graph.nodes.values()]
			.filter(({ ref }) => ref.competition === competition)
			.map((node) => ({ ...node, name: node.stage.name })),
	}).map(([, nodes]) => nodes);

/** The clubs that `node`, whose field is not known yet, already waits for. */
const awaitedBy = ({ stages }: Season, node: StageNode) =>
	sourcesOf(node.stage).flatMap((source) => {
		if (source.kind !== "standing" && source.kind !== "bracket") return [];
		const origin = stages.get(stageKey(sourceRef(source, node)));
		if (source.kind === "bracket") {
			const match = origin?.bracket?.matches.find(
				({ id }) => id === source.match,
			);
			return match?.[source.result] ?? [];
		}
		if (!origin?.done) return [];
		const table = source.group
			? origin.groups?.[source.group]
			: origin.standings;
		return (table?.rows ?? [])
			.filter(({ rank }) => rank >= source.from && rank <= source.to)
			.map(({ team }) => team);
	});

/** The clubs that the stages of the season in play have series for. */
const awaited = (season: Season, nodes: readonly StageNode[]) =>
	nodes.flatMap((node) => {
		const stage = season.stages.get(stageKey(node.ref));
		if (!stage) return awaitedBy(season, node);
		if (stage.done) return [];
		return stage.bracket
			? stage.bracket.matches
					.filter(({ status }) => status === "ready" || status === "waiting")
					.flatMap(({ teamA, teamB }) => [teamA ?? [], teamB ?? []].flat())
			: stage.standings.rows.map(({ team }) => team);
	});

/** Whether something is of one of `nodes`. */
export const isOf = (nodes: readonly StageNode[]) => {
	const keys = new Set(nodes.map(({ ref }) => stageKey(ref)));
	return (ref: StageNode["ref"]) => keys.has(stageKey(ref));
};

/** The series of `nodes` until the week ends, and the clubs with more to play. */
export function splitAt(week: NewsWeek, nodes: readonly StageNode[]) {
	const isPast = ({ position }: YearSeries) =>
		position < (week.end ?? Number.MAX_SAFE_INTEGER);
	const all = week.yearSeries().filter(isOf(nodes));
	const { season } = week.career.season;
	const stillIn = new Set([
		...all
			.filter((row) => !isPast(row))
			.flatMap(({ team, opponent }) => [team, opponent]),
		...(season?.year === week.year ? awaited(season, nodes) : []),
	]);
	return { played: all.filter(isPast), stillIn };
}

/** Who fell in the knockouts of `nodes` this week, and who is still in them. */
export function knockoutsAt(week: NewsWeek, nodes: readonly StageNode[]) {
	const { played, stillIn } = splitAt(week, nodes);
	const isKnockout = isOf(nodes.filter(({ bracket }) => bracket));
	const last = new Map<string, { position: number; won: boolean }>();
	for (const row of played.filter(isKnockout)) {
		last.set(row.team, { position: row.position, won: true });
		last.set(row.opponent, { position: row.position, won: false });
	}
	const out = [...last]
		.filter(
			([club, { position, won }]) =>
				!won && position >= week.position && !stillIn.has(club),
		)
		.map(([club]) => club);
	// Who has won its way through may have nothing left to play there.
	const through = [...last].filter(([, { won }]) => won).map(([club]) => club);
	return {
		out,
		stillIn,
		alive: [...new Set([...stillIn, ...through])].sort(byId),
	};
}
