import type { BracketDraw, DrawView } from "@rift-legends/contracts";
import { QueryRejection } from "../server/dispatcher";
import { rivalsBefore } from "./bracket-draw";
import {
	bracketBreaks,
	groupBreaks,
	markRelaxed,
	pairSteps,
	potSteps,
} from "./draw-steps";
import type { RunningSeason, SeasonSession } from "./handlers";
import { stageEntries } from "./season";
import { clashing, split } from "./stage-draw";
import {
	drawnGroup,
	drawPots,
	type StageNode,
	type StageRef,
	sourcesOf,
	stageKey,
} from "./stage-model";
import { swissStandings } from "./swiss";

// `competition.draw` (plan 33): a draw step by step, rebuilt from the state
// of the season. It rolls nothing and emits nothing (D1, SV4).

type Entries = Extract<
	ReturnType<typeof stageEntries>,
	{ status: "listed" }
>["entries"];

const listed = (
	season: RunningSeason,
	node: StageNode,
): Entries | undefined => {
	const list = stageEntries(season.graph, node, season.outcomes);
	return list.status === "listed" ? list.entries : undefined;
};

/** The source the sibling group stages share, without the group each one takes. */
const drawnSource = (node: StageNode) =>
	JSON.stringify(
		sourcesOf(node.stage).map((source) => ({ ...source, group: undefined })),
	);

/** First Stand: the groups are already in their stages; the pot is the entry place. */
function groupDraw(
	season: RunningSeason,
	node: StageNode,
	avoidSameLeague: boolean,
): DrawView | undefined {
	const source = drawnSource(node);
	const siblings = [...season.graph.nodes.values()]
		.filter(
			(other) =>
				other.ref.competition === node.ref.competition &&
				drawnGroup(other) &&
				drawnSource(other) === source,
		)
		.sort((a, b) => a.stageIndex - b.stageIndex);
	const [owner] = siblings;
	const entries = owner && listed(season, owner);
	if (!entries) return undefined;
	const groups = siblings.map(({ ref }) => ({
		id: ref.stage,
		teams:
			season.stages
				.get(stageKey(ref))
				?.standings.rows.map(({ team }) => team) ?? [],
	}));
	if (groups.some(({ teams }) => teams.length === 0)) return undefined;
	const byTeam = new Map(entries.map((entry) => [entry.team, entry]));
	const pots = split(
		entries.map(({ team }) => team),
		drawPots(node) ?? 1,
	);
	// The rule the group draw itself reports (`snakeGroups` in stage-draw.ts).
	const relaxed =
		avoidSameLeague &&
		groups.some(({ teams }) =>
			clashing(teams.flatMap((team) => byTeam.get(team) ?? [])),
		)
			? ["league" as const]
			: [];
	const destinations = groups.map(({ id }) => ({
		id,
		size: node.stage.play.size,
	}));
	return {
		stage: owner.ref.stage,
		stages: siblings.map(({ ref }) => ref.stage),
		kind: "groups",
		rule: { avoidSameLeague },
		origins: pots.map((teams, index) => ({ number: index + 1, teams })),
		destinations,
		steps: markRelaxed(
			potSteps(pots, groups),
			destinations,
			relaxed,
			groupBreaks(byTeam),
		),
		relaxed,
	};
}

/** The Swiss balance a team brought from the stage it comes from, if any. */
function swissRecord(season: RunningSeason, entry: Entries[number]) {
	if (entry.source.kind !== "standing") return undefined;
	const key = stageKey(entry.source.stage);
	const play = season.graph.nodes.get(key)?.stage.play;
	const progress = season.stages.get(key);
	if (play?.type !== "swiss" || !progress) return undefined;
	const results = progress.played
		.filter(({ fixture }) => !fixture.tiebreaker)
		.map(({ fixture, winner }) => ({
			winner,
			loser: fixture.teams[0] === winner ? fixture.teams[1] : fixture.teams[0],
		}));
	const row = swissStandings(
		progress.standings.rows.map(({ team }) => ({ id: team })),
		[results],
		play,
	).find(({ id }) => id === entry.team);
	return row && { wins: row.wins, losses: row.losses };
}

/** MSI and Worlds quarters: the saved first round, drawn tier by tier. */
function bracketDraw(
	season: RunningSeason,
	node: StageNode,
	rules: BracketDraw,
): DrawView | undefined {
	const progress = season.stages.get(stageKey(node.ref));
	const draw = progress?.draw;
	const entries = draw && listed(season, node);
	if (!draw || !entries) return undefined;
	const byPlace = new Map(entries.map((entry) => [entry.initialSeed, entry]));
	const origins = rules.tiers.map((places, index) => {
		const tier = [...places]
			.sort((a, b) => a - b)
			.flatMap((place) => byPlace.get(place) ?? []);
		const records = tier.map((entry) => swissRecord(season, entry));
		const [record] = records;
		const shared =
			record &&
			records.every(
				(other) =>
					other?.wins === record.wins && other.losses === record.losses,
			);
		return {
			number: index + 1,
			...(shared && { record }),
			teams: tier.map(({ team }) => team),
		};
	});
	const firstRound = progress.bracket?.matches.filter(
		({ side, round }) => side === "upper" && round === 1,
	);
	const series = draw.pairs.map((teams) => ({
		id:
			firstRound?.find(
				({ teamA, teamB }) =>
					teams.includes(teamA ?? "") && teams.includes(teamB ?? ""),
			)?.id ?? "",
		teams,
	}));
	const destinations = series.map(({ id }) => ({ id, size: 2 }));
	// Rivals from the stages played before this one, as the draw saw them.
	const before = new Map(
		[...season.outcomes].filter(
			([key]) =>
				(season.graph.nodes.get(key)?.stageIndex ?? 0) < node.stageIndex,
		),
	);
	const tierOf = new Map(draw.tiers.map(({ team, tier }) => [team, tier]));
	return {
		stage: node.ref.stage,
		stages: [node.ref.stage],
		kind: "pairs",
		rule: { meet: rules.meet, avoid: rules.avoid },
		origins,
		destinations,
		steps: markRelaxed(
			pairSteps(tierOf, rules.meet, series),
			destinations,
			draw.relaxed,
			bracketBreaks(
				new Map(entries.map(({ team, region }) => [team, region])),
				rivalsBefore(season.graph, node, before),
			),
		),
		relaxed: draw.relaxed,
	};
}

export function drawView(state: SeasonSession, ref: StageRef) {
	const season = state.season;
	const node = season?.graph.nodes.get(stageKey(ref));
	const rules = node?.stage.draw;
	const view =
		season && node && rules
			? "tiers" in rules
				? bracketDraw(season, node, rules)
				: drawnGroup(node) &&
					groupDraw(season, node, rules.avoidSameLeague ?? false)
			: undefined;
	return (
		view ||
		new QueryRejection({ code: "invalid-stage-ref", params: { ...ref } })
	);
}
