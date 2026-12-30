import {
	type StageNode,
	sourceRef,
	sourcesOf,
	splitsOf,
	stageKey,
} from "../../competition/stage-model";
import { max } from "../../math/int";
import { byId } from "../awards";
import type { NewsWeek, YearSeries } from "./read";

// Who is still in a split or an international when a week ends (plan 22;
// #2234). The format decides it, so whoever plays later was not out: the
// series saved after the week tell it, and in the season in play, also those
// that the stages wait for. That is why no later week changes an older one.

type Season = NonNullable<NewsWeek["career"]["season"]["season"]>;

/**
 * The stages of `nodes` that lead to the last one: a series for a seed that
 * nothing takes keeps nobody in (#2234). The race of a table (#2232) follows
 * the same idea.
 */
function leadingToEnd(nodes: readonly StageNode[]): StageNode[] {
	const leading = new Set(
		nodes.slice(-1).map(({ ref }: StageNode) => stageKey(ref)),
	);
	for (const node of [...nodes].reverse()) {
		if (!leading.has(stageKey(node.ref))) continue;
		for (const source of sourcesOf(node.stage))
			if (source.kind === "standing" || source.kind === "bracket")
				leading.add(stageKey(sourceRef(source, node)));
	}
	return nodes.filter(({ ref }) => leading.has(stageKey(ref)));
}

/**
 * The stages of each split of `competition`, or all of an international, that
 * decide how it ends.
 */
export const splitsIn = (
	{ graph }: Pick<NewsWeek, "graph">,
	competition: string,
): StageNode[][] =>
	splitsOf({
		stages: [...graph.nodes.values()]
			.filter(({ ref }) => ref.competition === competition)
			.map((node) => ({ ...node, name: node.stage.name })),
	}).map(([, nodes]) => leadingToEnd(nodes));

/** The clubs with a place in the event of `nodes` that no stage has yet. */
function placedIn(
	{ stages, qualifications }: Season,
	nodes: readonly StageNode[],
) {
	const event = nodes[0]?.ref.competition;
	const seated = new Set(
		nodes.flatMap(({ ref }) =>
			(stages.get(stageKey(ref))?.standings.rows ?? []).map(({ team }) => team),
		),
	);
	return [...qualifications.values()]
		.filter(({ to }) => to === event)
		.map(({ team }) => String(team))
		.filter((team) => !seated.has(team));
}

/** The clubs that `node`, whose field is not known yet, already waits for. */
const awaitedBy = (
	season: Season,
	nodes: readonly StageNode[],
	node: StageNode,
) =>
	sourcesOf(node.stage).flatMap((source) => {
		const { stages } = season;
		if (source.kind === "qualified" || source.kind === "pots")
			return placedIn(season, nodes);
		if (source.kind === "fixed") return source.teams;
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

/**
 * The losses that end the way of a club in a Swiss stage: none, if who falls
 * in it may still go on.
 */
function fatalLosses(nodes: readonly StageNode[], { ref, stage }: StageNode) {
	const { play } = stage;
	if (play.type !== "swiss" || play.wins !== play.losses) return undefined;
	const key = stageKey(ref);
	const last = nodes
		.flatMap((node) =>
			sourcesOf(node.stage).map((source) =>
				source.kind === "standing" && stageKey(sourceRef(source, node)) === key
					? source.to
					: 0,
			),
		)
		.reduce(max, 0);
	return last * 2 <= play.size ? play.losses : undefined;
}

/** The clubs that the stages of the season in play have series for. */
const awaited = (season: Season, nodes: readonly StageNode[]) =>
	nodes.flatMap((node) => {
		const stage = season.stages.get(stageKey(node.ref));
		if (!stage) return awaitedBy(season, nodes, node);
		if (stage.done) return [];
		const fatal = fatalLosses(nodes, node) ?? Number.MAX_SAFE_INTEGER;
		return stage.bracket
			? stage.bracket.matches
					.filter(({ status }) => status === "ready" || status === "waiting")
					.flatMap(({ teamA, teamB }) => [teamA ?? [], teamB ?? []].flat())
			: stage.standings.rows
					.filter(({ seriesLosses }) => seriesLosses < fatal)
					.map(({ team }) => team);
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

/** Whether who loses its last series of `node`, one of `nodes`, is out. */
export const isKnockout =
	(nodes: readonly StageNode[]) =>
	(node: StageNode): boolean =>
		Boolean(node.bracket) || fatalLosses(nodes, node) !== undefined;

/**
 * Who fell this week in `knockouts`, some stages of `nodes`, and who is still
 * in: with more to play, or that won its last series of the stage that ends it.
 */
export function knockoutsAt(
	week: NewsWeek,
	nodes: readonly StageNode[],
	knockouts = nodes.filter(({ bracket }) => bracket),
) {
	const { played, stillIn } = splitAt(week, nodes);
	const isEnd = isOf(nodes.slice(-1));
	const last = new Map<string, { position: number; isThrough: boolean }>();
	for (const row of played.filter(isOf(knockouts))) {
		const { position, team, opponent } = row;
		last.set(team, { position, isThrough: isEnd(row) });
		last.set(opponent, { position, isThrough: false });
	}
	const alive = new Set([
		...stillIn,
		...[...last].filter(([, own]) => own.isThrough).map(([club]) => club),
	]);
	const out = [...last]
		.filter(
			([club, { position }]) => position >= week.position && !alive.has(club),
		)
		.map(([club]) => club);
	return { out, stillIn, alive: [...alive].sort(byId) };
}
