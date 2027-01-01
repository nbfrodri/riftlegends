import type { StageRaceView } from "@rift-legends/contracts";
import { max, min } from "../math/int";
import type { RunningSeason, SeasonSession } from "./handlers";
import { leagueRange, type RankRange, settledCriteria } from "./rank-range";
import type { StageProgress } from "./season-stages";
import {
	type StageGraph,
	type StageNode,
	type StageRef,
	sourceRef,
	sourcesOf,
	stageKey,
} from "./stage-model";
import { computeStageStandings } from "./standings";
import { swissStandings } from "./swiss";
import { swissRange } from "./swiss-range";

// Whether a team is in the places of its table that go on to the stage that
// closes the split, and whether that can still change (#2232).

type Place = StageRaceView["places"][number];
type Reach = Place["reach"];
type Group = "winner" | "loser";

/** The stages of the split of `node`, in order; the last one closes it. */
const splitOf = (graph: StageGraph, { ref, stage }: StageNode) =>
	[...graph.nodes.values()]
		.filter(
			(node) =>
				node.ref.competition === ref.competition &&
				node.stage.name?.split === stage.name?.split,
		)
		.sort((a, b) => a.stageIndex - b.stageIndex);

/** What the later stages of its split take from `node`. */
export function takenFrom(graph: StageGraph, node: StageNode) {
	const key = stageKey(node.ref);
	return splitOf(graph, node).flatMap((next) =>
		sourcesOf(next.stage).flatMap((source) =>
			(source.kind === "standing" || source.kind === "bracket") &&
			stageKey(sourceRef(source, next)) === key
				? [{ source, next }]
				: [],
		),
	);
}

/** The stage of its split each series of a bracket sends its teams to. */
export function bracketExits(graph: StageGraph, node: StageNode) {
	const exits = new Map<string, { winner?: string; loser?: string }>();
	for (const { source, next } of takenFrom(graph, node))
		if (source.kind === "bracket")
			exits.set(source.match, {
				...exits.get(source.match),
				[source.result]: next.ref.stage,
			});
	return exits;
}

/** What playing `node` is worth: a series that both teams survive is worth all. */
function reachOf(graph: StageGraph, node: StageNode): Reach {
	if (node === splitOf(graph, node).at(-1)) return "in";
	const taken = takenFrom(graph, node);
	const through = taken.filter(({ next }) => reachOf(graph, next) !== "out");
	const both =
		node.stage.play.size === 2 &&
		through.length === 2 &&
		through.every(({ next }) => reachOf(graph, next) === "in");
	if (both) return "in";
	return through.length ? "playIn" : "out";
}

/** What each place of a table is worth, as ranges of neighbours. */
function placesOf(
	graph: StageGraph,
	node: StageNode,
	size: number,
	group: Group | undefined,
): Place[] {
	const taken = takenFrom(graph, node).flatMap(({ source, next }) =>
		source.kind === "standing" && source.group === group
			? [{ ...source, reach: reachOf(graph, next) }]
			: [],
	);
	const places: Place[] = [];
	for (let rank = 1; rank <= size; rank++) {
		const reaches = taken
			.filter(({ from, to }) => from <= rank && rank <= to)
			.map(({ reach }) => reach);
		const reach =
			(["in", "playIn"] as const).find((one) => reaches.includes(one)) ?? "out";
		const last = places.at(-1);
		if (last?.reach === reach) last.to = rank;
		else places.push({ from: rank, to: rank, reach });
	}
	return places;
}

interface Table {
	readonly rows: StageProgress["standings"]["rows"];
	readonly group: Group | undefined;
	/** The group results it can still end with: itself alone without groups. */
	readonly ends: readonly (Group | undefined)[];
}

/** The table `team` is in. */
function tableOf(
	{ groups, standings, done, fixtures }: StageProgress,
	team: string,
): Table | undefined {
	const has = ({ rows }: Pick<Table, "rows">) =>
		rows.some((row) => row.team === team);
	if (!groups)
		return has(standings)
			? { rows: standings.rows, group: undefined, ends: [undefined] }
			: undefined;
	const group = (["winner", "loser"] as const).find((id) => has(groups[id]));
	if (!group) return undefined;
	const left = fixtures.reduce(
		(total, { groupPoints = 0 }) => total + groupPoints,
		0,
	);
	const open = !done && groups.winner.points <= groups.loser.points + left;
	return {
		rows: groups[group].rows,
		group,
		ends: open ? ["winner", "loser"] : [group],
	};
}

/** The places `team` can still end at in its table. */
function rangeOf(
	season: Pick<RunningSeason, "outcomes">,
	node: StageNode,
	stage: StageProgress,
	table: Table,
	team: string,
): RankRange {
	const teams = table.rows.map((row) => row.team);
	const rank = teams.indexOf(team) + 1;
	if (stage.done) return { best: rank, worst: rank };
	const anywhere = { best: 1, worst: teams.length };
	const [first, second] = node.tiebreak;
	if (first !== "seriesWins") return anywhere;
	const played = stage.played.filter(({ fixture }) => !fixture.tiebreaker);
	const fixtures = stage.fixtures
		.filter(({ tiebreaker }) => !tiebreaker)
		.map(({ teams: [a, b], bestOf, round }) => ({ a, b, bestOf, round }));
	const { play } = node.stage;
	if (play.type === "swiss") {
		const results = played.map(({ fixture, winner }) => ({
			winner,
			loser: fixture.teams[0] === winner ? fixture.teams[1] : fixture.teams[0],
		}));
		const most = play.wins + play.losses - 1;
		const rounds = min(play.maxRounds ?? most, most);
		// Each round is paired as the last one ends: with none, only tiebreakers
		// are left.
		const round = fixtures[0]?.round ?? rounds;
		return swissRange(team, {
			records: swissStandings(
				teams.map((id) => ({ id })),
				[results],
				play,
			),
			pending: fixtures,
			roundsLeft: max(0, rounds - round),
			rules: play,
			byLosses: second === "seriesLosses",
		});
	}
	const all = stage.standings.rows.map((row) => row.team);
	const settled = { ...node, tiebreak: settledCriteria(node.tiebreak) };
	return leagueRange(team, {
		teams,
		results: played.map(({ result }) => result),
		fixtures,
		table: (results) =>
			computeStageStandings(settled, season.outcomes, {
				teams,
				opponents: all.filter((id) => !teams.includes(id)),
				results,
				cuts: [],
				rootSeed: 0,
				season: 0,
			}).rows,
	});
}

/**
 * What the places of a team's table give in its split, what the team has now
 * and whether that is settled. Nothing where they all give the same.
 */
export function stageRace(
	season: Pick<RunningSeason, "graph" | "stages" | "outcomes">,
	ref: StageRef,
	team: string,
): StageRaceView | null {
	const key = stageKey(ref);
	const node = season.graph.nodes.get(key);
	const stage = season.stages.get(key);
	const table = stage && !stage.bracket && tableOf(stage, team);
	const to = node && splitOf(season.graph, node).at(-1);
	if (!node || !to || to === node || !table) return null;
	const size = table.rows.length;
	const placesIn = (group: Group | undefined) =>
		placesOf(season.graph, node, size, group);
	const places = placesIn(table.group);
	const worth = new Set(
		[places, ...table.ends.map(placesIn)].flat().map(({ reach }) => reach),
	);
	if (worth.size < 2) return null;
	const view = { to: to.ref.stage, places };
	if (!stage.played.length) return { ...view, settled: false };
	const { best, worst } = rangeOf(season, node, stage, table, team);
	const [only, ...others] = new Set(
		table.ends
			.flatMap(placesIn)
			.filter(({ from, to }) => from <= worst && best <= to)
			.map(({ reach }) => reach),
	);
	if (only && !others.length) return { ...view, reach: only, settled: true };
	const rank = table.rows.findIndex((row) => row.team === team) + 1;
	const now = places.find(({ from, to }) => from <= rank && rank <= to);
	return { ...view, ...(now && { reach: now.reach }), settled: false };
}

/** The `competition.race` query. */
export function raceView(
	{ season }: SeasonSession,
	{ team, ...ref }: StageRef & { readonly team: string },
) {
	return season ? stageRace(season, ref, team) : null;
}
