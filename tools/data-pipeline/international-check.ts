import type { Competition } from "@rift-legends/contracts/competition-format";
import type { InternationalMatch } from "@rift-legends/contracts/real-internationals";
import {
	buildDoubleElim,
	buildSingleElim,
	resolveBracket,
} from "../../packages/core/pipeline.ts";
import {
	checkDraw,
	checkGroupDraw,
	checkSwissDraw,
	type DrawContext,
	metKey,
} from "./international-draw-check.ts";
import {
	internationalDefinitions,
	stageMatches,
} from "./international-formats.ts";

// Plan 12, R1: replays the real series of an event against its curated format
// and lists every difference (teams, series per stage, Bo per round, pairings).

type Event = {
	id: keyof typeof internationalDefinitions;
	matches: InternationalMatch[];
};
type Play = Competition["stages"][number]["play"];

const winnerOf = (m: InternationalMatch) =>
	m.score1 > m.score2 ? m.team1 : m.team2;

interface Replay {
	problems: string[];
	/** Teams by bracket seed. */
	seeds?: string[];
	/** Winner and loser by match id. */
	results?: Map<string, [string, string]>;
	records?: Map<string, { w: number; l: number }>;
}

/** Seeds the bracket so that its first round is the real first round. */
function replayBracket(
	play: Extract<Play, { type: "singleElim" | "doubleElim" }>,
	matches: readonly InternationalMatch[],
): Replay {
	const bracket =
		play.type === "singleElim" ? buildSingleElim(play) : buildDoubleElim(play);
	const seen = new Set<string>();
	const opening: [string, string][] = [];
	for (const m of matches) {
		if (seen.has(m.team1) || seen.has(m.team2)) continue;
		opening.push([m.team1, m.team2]);
		seen.add(m.team1).add(m.team2);
	}
	const first = bracket.matches.filter(
		(m) => m.side === "upper" && m.round === 1,
	);
	if (first.length !== opening.length) {
		return {
			problems: [
				`first round has ${opening.length} series, the bracket has ${first.length}`,
			],
		};
	}
	const teams: string[] = [];
	first.forEach((m, k) => {
		for (const [slot, team] of [
			[m.a, opening[k]?.[0]],
			[m.b, opening[k]?.[1]],
		] as const) {
			if (slot.kind === "seed" && team) teams[slot.rank - 1] = team;
		}
	});
	const results: Record<string, string> = {};
	const played = new Map<string, [string, string]>();
	for (const m of matches) {
		const state = resolveBracket(bracket, teams, results);
		const hit = state.matches.find(
			(x) =>
				x.status === "ready" &&
				[x.teamA, x.teamB].sort().join() === [m.team1, m.team2].sort().join(),
		);
		if (!hit) {
			return {
				problems: [
					`series ${m.team1} vs ${m.team2} (${m.tab}) is not a ready match of the bracket`,
				],
			};
		}
		if (hit.bestOf !== m.bestOf) {
			return {
				problems: [
					`${hit.id}: best of ${m.bestOf} played, the bracket has best of ${hit.bestOf}`,
				],
			};
		}
		const winner = winnerOf(m);
		results[hit.id] = winner;
		played.set(hit.id, [winner, winner === m.team1 ? m.team2 : m.team1]);
	}
	const rest = resolveBracket(bracket, teams, results)
		.matches.filter((x) => x.status !== "done" && x.status !== "skipped")
		.map((x) => x.id);
	return {
		problems: rest.length
			? [`bracket series left unplayed: ${rest.join(", ")}`]
			: [],
		seeds: teams,
		results: played,
	};
}

function replaySwiss(
	play: Extract<Play, { type: "swiss" }>,
	matches: readonly InternationalMatch[],
): Replay {
	const record = new Map<string, { w: number; l: number }>();
	return {
		problems: swissProblems(play, matches, record),
		records: record,
	};
}

function swissBestOf(
	play: Extract<Play, { type: "swiss" }>,
	record: { w: number; l: number },
) {
	const decisive = record.w === play.wins - 1 || record.l === play.losses - 1;
	return decisive ? play.decisiveBestOf : play.bestOf;
}

function swissProblems(
	play: Extract<Play, { type: "swiss" }>,
	matches: readonly InternationalMatch[],
	record: Map<string, { w: number; l: number }>,
): string[] {
	const met = new Set<string>();
	const get = (team: string) => {
		const found = record.get(team) ?? { w: 0, l: 0 };
		record.set(team, found);
		return found;
	};
	function playMatch(m: InternationalMatch, playing: Set<string>) {
		const [a, b] = [get(m.team1), get(m.team2)];
		const label = `${m.team1} vs ${m.team2} (${m.tab})`;
		if (playing.has(m.team1) || playing.has(m.team2))
			return [`${label}: a team plays twice in one round`];
		playing.add(m.team1).add(m.team2);
		if (a.w !== b.w || a.l !== b.l)
			return [`${label}: teams with different records`];
		if (a.w === play.wins || a.l === play.losses)
			return [`${label}: a team had already qualified or been eliminated`];
		const pair = metKey(m.team1, m.team2);
		if (met.has(pair)) return [`${label}: rematch`];
		met.add(pair);
		const expected = swissBestOf(play, a);
		if (m.bestOf !== expected)
			return [`${label}: best of ${m.bestOf}, expected best of ${expected}`];
		const [winner, loser] = winnerOf(m) === m.team1 ? [a, b] : [b, a];
		winner.w++;
		loser.l++;
	}

	const rounds = [...new Set(matches.map((m) => m.tab))];
	for (const tab of rounds) {
		const playing = new Set<string>();
		for (const m of matches.filter((x) => x.tab === tab)) {
			const problem = playMatch(m, playing);
			if (problem) return problem;
		}
	}
	const open = [...record].filter(
		([, r]) => r.w < play.wins && r.l < play.losses,
	);
	return open.length
		? [
				`teams still alive after the last round: ${open.map(([t]) => t).join(", ")}`,
			]
		: [];
}

function replayStage(play: Play, matches: InternationalMatch[]): Replay {
	if (play.type === "swiss") return replaySwiss(play, matches);
	if (play.type === "singleElim" || play.type === "doubleElim")
		return replayBracket(play, matches);
	return { problems: [`${play.type} stages are not checked yet`] };
}

/** R1 for one event; `regions` gives the league of each real team (SO13). */
export function checkInternational(
	event: Event,
	competition: Competition,
	regions: ReadonlyMap<string, string>,
): string[] {
	const problems: string[] = [];
	const assigned = new Set<string>();
	const context: DrawContext = {
		results: new Map(),
		records: new Map(),
		met: new Set(),
	};
	function remember(id: string, replay: Replay, matches: InternationalMatch[]) {
		if (replay.results) context.results.set(id, replay.results);
		if (replay.records) context.records.set(id, replay.records);
		for (const m of matches) context.met.add(metKey(m.team1, m.team2));
	}

	function checkDraws(
		stage: Competition["stages"][number],
		replay: Replay,
		matches: InternationalMatch[],
		teams: Set<string>,
	) {
		const found = [...replay.problems];
		const draw = stage.draw;
		if (!found.length && replay.seeds && draw && "tiers" in draw)
			found.push(...checkDraw(stage, draw, replay.seeds, context, regions));
		if (!found.length)
			found.push(...checkGroupDraw(stage, [...teams], regions));
		if (!found.length && stage.play.type === "swiss") {
			const first = matches.filter((m) => m.tab === matches[0]?.tab);
			const pairs = first.map((m) => [m.team1, m.team2] as const);
			found.push(...checkSwissDraw(stage, pairs, context, regions));
		}
		return found;
	}

	for (const stage of competition.stages) {
		const def = internationalDefinitions[event.id].stages.find(
			(s) => s.id === stage.id,
		);
		if (!def) {
			problems.push(`${stage.id}: no definition of where its series are`);
			continue;
		}
		const matches = stageMatches(event, def);
		for (const m of matches) assigned.add(m.id);
		const teams = new Set(matches.flatMap((m) => [m.team1, m.team2]));
		if (teams.size !== stage.play.size) {
			problems.push(
				`${stage.id}: ${teams.size} teams in the series, size ${stage.play.size}`,
			);
			continue;
		}
		const { play } = stage;
		const replay = replayStage(play, matches);
		const found = checkDraws(stage, replay, matches, teams);
		problems.push(...found.map((message) => `${stage.id}: ${message}`));
		remember(stage.id, replay, matches);
	}
	for (const m of event.matches) {
		if (!assigned.has(m.id)) problems.push(`no stage has series ${m.id}`);
	}
	return problems;
}
