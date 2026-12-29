import type { Competition } from "@rift-legends/contracts/competition-format";
import { stageKey } from "../../packages/core/pipeline.ts";
import {
	buildStageGraph,
	stageFixtures,
} from "../../packages/core/pipeline-checks.ts";
import { type LeagueId, leagueSource } from "./league-formats.ts";
import type { LeagueSeries } from "./league-series.ts";

export function leagueStageStarts(id: LeagueId) {
	return new Map(
		[...leagueSource(id).evidence].map(([stage, series]) => [
			stage,
			Math.min(...series.map(({ day }) => day)),
		]),
	);
}

const bos = (values: number[]) => values.sort((a, b) => a - b).join(",");

function swissRound(id: string) {
	return Number(id.split("-")[1]);
}

function snapshotRound(tab: string) {
	return Number(tab.match(/\d+$/)?.[0]);
}

function roundTab(
	league: LeagueId,
	stage: string,
	side: string,
	round: number,
) {
	if (
		league === "LEC" &&
		["spring-playoffs", "summer-playoffs"].includes(stage) &&
		side === "upper" &&
		round === 2
	)
		return "Round 3";
	if (league === "LCP") return `Round ${side === "lower" ? round + 1 : round}`;
	const roundNumber = side === "upper" && round === 3 ? 4 : round;
	return `Round ${roundNumber}`;
}

/** Where Leaguepedia places upper and lower matches under a shared round label. */
function bracketTab(
	league: LeagueId,
	stage: string,
	side: string,
	round: number,
) {
	if (side === "final") return "Finals";
	if (stage === "road-to-msi")
		return side === "upper" ? "Round 3" : `Round ${round}`;
	if (stage.startsWith("split-1-ladder"))
		return `Play-In Round ${side === "upper" ? 1 : round + 1}`;
	if (stage === "split-3-playoffs") {
		if (round === 1) return "Quarterfinals";
		return "Semifinals";
	}
	return roundTab(league, stage, side, round);
}

function checkTeams(
	stage: Competition["stages"][number],
	sample: readonly LeagueSeries[],
	issues: string[],
) {
	const teams = new Set(sample.flatMap((row) => [...row.teams]));
	if (teams.size !== stage.play.size)
		issues.push(`${stage.id}: snapshot has ${teams.size} teams`);
	const source = stage.entrants;
	if (
		!Array.isArray(source) &&
		source.kind === "fixed" &&
		source.teams.some((team) => !teams.has(team))
	) {
		issues.push(`${stage.id}: roster differs from the snapshot`);
	}
}

type StageNode = Parameters<typeof stageFixtures>[1];
type Fixtures = NonNullable<ReturnType<typeof stageFixtures>["fixtures"]>;
type Play = Competition["stages"][number]["play"];

function checkSwiss(
	id: LeagueId,
	stage: string,
	play: Extract<Play, { type: "swiss" }>,
	sample: readonly LeagueSeries[],
	planned: Fixtures,
	swissExtra: number,
	issues: string[],
) {
	for (const round of new Set(planned.map((match) => swissRound(match.id)))) {
		const fixtures = planned.filter((match) => swissRound(match.id) === round);
		const actual = sample.filter((match) => snapshotRound(match.tab) === round);
		if (actual.length !== fixtures.length - (round === 5 ? swissExtra : 0)) {
			issues.push(`${stage}: Round ${round} series count differs`);
		}
		const regular =
			id !== "LCP" || round < 3 ? actual.length : round === 3 ? 2 : 0;
		const expected = [
			...Array<number>(regular).fill(play.bestOf),
			...Array<number>(Math.max(0, actual.length - regular)).fill(
				play.decisiveBestOf,
			),
		];
		if (bos(actual.map((match) => match.bestOf)) !== bos(expected)) {
			issues.push(`${stage}: Round ${round} best of differs`);
		}
	}
}

function checkBracket(
	id: LeagueId,
	stage: string,
	size: number,
	bracket: NonNullable<StageNode["bracket"]>,
	sample: readonly LeagueSeries[],
	issues: string[],
) {
	const expected = new Map<string, number[]>();
	for (const match of bracket.matches) {
		const tab =
			size === 2
				? (sample[0]?.tab ?? "")
				: bracketTab(id, stage, match.side, match.round);
		const values = expected.get(tab) ?? [];
		values.push(match.bestOf);
		expected.set(tab, values);
	}
	for (const tab of new Set([
		...expected.keys(),
		...sample.map((row) => row.tab.replace(/^Playoffs /, "")),
	])) {
		const actual = sample.filter(
			(row) => row.tab.replace(/^Playoffs /, "") === tab,
		);
		if (bos(actual.map((row) => row.bestOf)) !== bos(expected.get(tab) ?? [])) {
			issues.push(`${stage}: ${tab} best of or series count differs`);
		}
	}
}

function checkCup(
	sample: readonly LeagueSeries[],
	fixtures: Fixtures,
	defaultBestOf: number,
	issues: string[],
) {
	for (const special of [false, true]) {
		const actual = sample.filter(({ tab }) => (tab === "Week 3") === special);
		const planned = fixtures.filter(
			({ earliestWeek }) => (earliestWeek === 2) === special,
		);
		if (
			bos(actual.map(({ bestOf }) => bestOf)) !==
			bos(planned.map(({ bestOf }) => bestOf ?? defaultBestOf))
		) {
			issues.push(
				`cup-groups: ${special ? "Week 3" : "Weeks 1–2"} best of or series count differs`,
			);
		}
	}
}

function regularBestOf(play: Play) {
	if (play.type === "groups") return play.inner.bestOf;
	if (play.type === "roundRobin") return play.bestOf;
}

function checkSeries(
	id: LeagueId,
	node: StageNode,
	sample: readonly LeagueSeries[],
	fixtures: Fixtures,
	issues: string[],
) {
	const swissExtra = id === "LCP" && node.stage.id === "split-3-swiss" ? 2 : 0;
	if (sample.length !== fixtures.length - swissExtra) {
		issues.push(
			`${node.stage.id}: snapshot has ${sample.length} series, format has ${fixtures.length}`,
		);
	}
	const play = node.stage.play;
	if (play.type === "swiss") {
		checkSwiss(id, node.stage.id, play, sample, fixtures, swissExtra, issues);
	} else if (node.bracket) {
		checkBracket(id, node.stage.id, play.size, node.bracket, sample, issues);
	} else if (
		id === "LCK" &&
		node.stage.id === "cup-groups" &&
		play.type === "groups"
	) {
		checkCup(sample, fixtures, play.inner.bestOf, issues);
	} else {
		const bestOf = regularBestOf(play);
		for (const row of sample) {
			if (normalizedBestOf(id, row) !== bestOf)
				issues.push(`${row.id}: best of differs`);
		}
	}
}

function checkCoverage(
	id: LeagueId,
	format: Competition,
	all: readonly LeagueSeries[],
	covered: Set<string>,
	issues: string[],
) {
	const splitOneTiebreak = "LPL/2026 Season/Split 1_Tiebreakers_1";
	if (
		id === "LPL" &&
		!all.some(
			({ id, bestOf }) =>
				id === splitOneTiebreak && bestOf === format.tiebreakerBestOf,
		)
	) {
		issues.push("split-1: expected the observed Bo3 tiebreaker");
	}
	for (const row of all) {
		if (covered.has(row.id)) continue;
		if (id === "LPL" && row.id === splitOneTiebreak) continue;
		issues.push(`${row.id}: no stage`);
	}
}

/** Compare all historical rows to the stage model, including explicit exceptions. */
export function checkLeagueFormat(id: LeagueId, format: Competition): string[] {
	const { all, definition, roster, evidence } = leagueSource(id);
	const graph = buildStageGraph(
		[{ ...format, slots: [] }],
		roster.map((team, index) => ({
			id: team,
			competition: id,
			region: id,
			rank: index + 1,
		})),
	);
	if (!graph.ok) return [JSON.stringify(graph.error)];
	const issues: string[] = [];
	const covered = new Set<string>();
	function stageSample(stage: string) {
		const rows = evidence.get(stage) ?? [];
		for (const row of rows) {
			if (covered.has(row.id)) issues.push(`${row.id}: assigned twice`);
			covered.add(row.id);
		}
		const sample =
			id === "LEC" && stage === "versus"
				? rows.filter(({ teams }) =>
						teams.every((team) => roster.includes(team)),
					)
				: rows;
		if (
			sample !== rows &&
			(rows.length !== 66 ||
				new Set(rows.flatMap(({ teams }) => [...teams])).size !== 12)
		) {
			issues.push(
				"versus: expected 66 historical series from 12 teams before removing guests",
			);
		}
		return sample;
	}

	for (const stage of definition.stages) {
		const ref = { competition: id, stage: stage.id };
		const node = graph.graph.nodes.get(stageKey(ref));
		if (!node) {
			issues.push(`${stage.id}: missing stage`);
			continue;
		}
		const sample = stageSample(stage.id);
		checkTeams(node.stage, sample, issues);
		const generated = stageFixtures(graph.graph, node, new Map(), 42, 2026);
		if (generated.error) {
			issues.push(JSON.stringify(generated.error));
			continue;
		}
		checkSeries(id, node, sample, generated.fixtures, issues);
	}
	checkCoverage(id, format, all, covered, issues);
	return issues;
}

function normalizedBestOf(id: LeagueId, row: LeagueSeries) {
	if (
		id === "LCK" &&
		row.id === "LCK/2026 Season/Rounds 3-4_Week 10_8" &&
		row.bestOf === 1
	)
		return 3;
	return row.bestOf;
}
