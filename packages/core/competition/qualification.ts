import type { Competition } from "@rift-legends/contracts";
import { min } from "../math/int";
import type { BracketState } from "./bracket-state";
import { type LeagueRule, leagueRules } from "./region-seats";
import {
	type AwardRule,
	type StageGraph,
	type StageRef,
	stageKey,
} from "./stage-model";
import type { Standings } from "./standings";

export interface StageOutcome {
	/** The final table, or a table with tiebreakers still pending. */
	readonly standings?: Pick<Standings, "rows" | "pending">;
	/** Crossed groups (LCK Cup): each table with its group points. */
	readonly groups?: Readonly<
		Record<"winner" | "loser", Standings & { readonly points: number }>
	>;
	readonly bracket?: BracketState;
	/** Season points earned up through this stage, supplied by the league. */
	readonly points?: ReadonlyMap<string, number>;
	/** Series played in the stage: a later bracket draw avoids rematches. */
	readonly played?: readonly {
		readonly fixture: { readonly teams: readonly [string, string] };
	}[];
}

export type StageOutcomes = ReadonlyMap<string, StageOutcome>;

export interface Qualification {
	readonly kind: "qualified";
	readonly league: string;
	readonly stage: StageRef;
	readonly rule: NonNullable<Competition["slots"]>[number]["rule"];
	readonly place: number;
	readonly rank: number;
	readonly via: "direct" | "cascade" | "champion";
	readonly skipped: readonly string[];
	readonly points?: number;
	readonly leagueSeed?: number;
}

interface Candidate {
	readonly team: string;
	/** 1-based place in the ranking its rule reads. */
	readonly rank: number;
	/** Keeps the last place of its rule for its title in an earlier event. */
	readonly champion?: true;
	readonly points?: number;
	readonly leagueSeed?: number;
}

/**
 * Orders teams knocked out in the same bracket round: smaller first,
 * position by position. `seed` is the team's seed in the bracket.
 */
export type PlaceKey = (team: string, seed: number) => readonly number[];

const bySeed: PlaceKey = (_, seed) => [seed];

const compareKeys = (a: readonly number[], b: readonly number[]) => {
	for (const [i, value] of a.entries()) {
		const diff = value - (b[i] ?? 0);
		if (diff !== 0) return diff;
	}
	return 0;
};

/** The standing a team entered the stage with: its league place, or its rank. */
type EntrySource =
	| { readonly kind: "qualified"; readonly place: number }
	| { readonly kind: "standing"; readonly rank: number }
	| { readonly kind: "fixed"; readonly position: number }
	| { readonly kind: "bracket" };

const standingOf = (source: EntrySource) =>
	source.kind === "qualified"
		? source.place
		: source.kind === "standing"
			? source.rank
			: source.kind === "fixed"
				? source.position
				: Number.MAX_SAFE_INTEGER;

/**
 * A drawn bracket (bracket draw or pots) places same-round ties by pot, then
 * by the standing each team qualified with, and only then by its bracket seed
 * (#1299). A team outside the tiers, or from a bracket result, goes last.
 */
export function drawnPlaceKey(
	tiers: readonly { readonly team: string; readonly tier: number }[],
	entrants: readonly { readonly team: string; readonly source: EntrySource }[],
): PlaceKey {
	const tier = new Map(tiers.map(({ team, tier }) => [team, tier]));
	const standing = new Map(
		entrants.map(({ team, source }) => [team, standingOf(source)]),
	);
	return (team, seed) => [
		tier.get(team) || Number.MAX_SAFE_INTEGER,
		standing.get(team) ?? Number.MAX_SAFE_INTEGER,
		seed,
	];
}

/**
 * The final places of a finished bracket. Teams knocked out in the same round
 * share it, so `placeKey` orders them: the bracket seed by default (#1299).
 */
export function bracketOrder(
	bracket: BracketState,
	placeKey: PlaceKey = bySeed,
): string[] | undefined {
	if (bracket.champion === null) return undefined;
	const matches = bracket.matches.filter((m) => m.status === "done").reverse();
	const teams = [bracket.champion];
	// In a GSL group the winner of the lower final finishes second.
	const last = matches[0];
	if (last?.side === "lower" && last.winner !== null) teams.push(last.winner);
	// A team's last lost series comes first, so it counts in that round.
	const rounds = new Map<string, { team: string; key: readonly number[] }[]>();
	for (const match of matches) {
		if (match.loser === null) continue;
		const { priority } = match;
		if (priority === null)
			throw new RangeError(`Played match ${match.id} has no seeds`);
		const seed =
			priority.team === match.loser ? priority.seed : priority.otherSeed;
		const round = `${match.side}:${match.round}`;
		rounds.set(round, [
			...(rounds.get(round) ?? []),
			{ team: match.loser, key: placeKey(match.loser, seed) },
		]);
	}
	for (const out of rounds.values()) {
		out.sort((a, b) => compareKeys(a.key, b.key));
		teams.push(...out.map(({ team }) => team));
	}
	return [...new Set(teams)];
}

function rankFor(
	graph: StageGraph,
	rule: AwardRule,
	outcome: StageOutcome,
): Omit<Candidate, "rank">[] | undefined {
	if (rule.slot.rule === "points") {
		if (!outcome.points) return undefined;
		return [...outcome.points]
			.flatMap(([id, points]) => {
				const team = graph.teams.get(id);
				return team?.competition === rule.stage.competition
					? [{ team: id, points, leagueSeed: team.rank }]
					: [];
			})
			.sort(
				(a, b) =>
					b.points - a.points ||
					(a.leagueSeed ?? 0) - (b.leagueSeed ?? 0) ||
					(a.team < b.team ? -1 : a.team > b.team ? 1 : 0),
			);
	}
	const table = outcome.standings;
	if (table?.pending.length) return undefined;
	const order =
		table?.rows
			.slice()
			.sort((a, b) => a.rank - b.rank)
			.map((row) => row.team) ??
		(outcome.bracket && bracketOrder(outcome.bracket));
	if (!order) return undefined;
	const champion =
		rule.slot.rule === "stageWinner" ? outcome.bracket?.champion : undefined;
	if (rule.slot.rule === "stageWinner" && outcome.bracket && !champion)
		return undefined;
	const ranked = champion
		? [champion, ...order.filter((team) => team !== champion)]
		: order;
	return ranked.map((team) => ({ team }));
}

const wayIn = (
	{ champion }: Candidate,
	skipped: readonly string[],
): Qualification["via"] =>
	champion ? "champion" : skipped.length ? "cascade" : "direct";

/**
 * The ranking of a rule for the teams it can still take. The champion of the
 * event that gives the extra place moves up to the last one if it finished
 * below it; out of the ranking, it lost it.
 */
function candidatesFor(
	rule: LeagueRule,
	order: readonly Omit<Candidate, "rank">[],
	open: (team: string) => boolean,
): Candidate[] {
	const ranked = order.map((entry, index) => ({ ...entry, rank: index + 1 }));
	if (!rule.champion || !open(rule.champion)) return ranked;
	const last = ranked.filter(({ team }) => open(team))[rule.slot.count - 1];
	const champion = ranked.find(({ team }) => team === rule.champion);
	if (!last || !champion || champion.rank < last.rank) return ranked;
	const at = ranked.indexOf(last);
	return [
		...ranked.slice(0, at),
		{ ...champion, champion: true },
		...ranked.slice(at).filter((entry) => entry !== champion),
	];
}

/** The ranking each rule up to `lastPlace` reads, or the stages it waits for. */
function rankings(
	graph: StageGraph,
	rules: readonly LeagueRule[],
	lastPlace: number,
	outcomes: StageOutcomes,
) {
	const ready: {
		rule: LeagueRule;
		order: NonNullable<ReturnType<typeof rankFor>>;
	}[] = [];
	const pending: StageRef[] = [];
	for (const rule of rules) {
		if (rule.firstPlace > lastPlace) break;
		const outcome = outcomes.get(stageKey(rule.stage));
		const order = outcome && rankFor(graph, rule, outcome);
		if (order) ready.push({ rule, order });
		else pending.push(rule.stage);
	}
	return { ready, pending };
}

const seasonPoints = ({ points, leagueSeed }: Candidate) =>
	points === undefined || leagueSeed === undefined
		? {}
		: { points, leagueSeed };

export function awardPlaces(
	graph: StageGraph,
	event: string,
	league: string,
	lastPlace: number,
	outcomes: StageOutcomes,
	rules: readonly LeagueRule[] = leagueRules(graph, event, league, outcomes),
):
	| { places: ReadonlyMap<number, { team: string; source: Qualification }> }
	| { pending: StageRef[] } {
	const { ready, pending } = rankings(graph, rules, lastPlace, outcomes);
	if (pending.length) return { pending };

	const places = new Map<number, { team: string; source: Qualification }>();
	const qualified = new Set<string>();
	for (const { rule, order } of ready) {
		let place = rule.firstPlace;
		const end = min(lastPlace + 1, place + rule.slot.count);
		const skipped: string[] = [];
		const inLeague = (team: string) =>
			graph.teams.get(team)?.competition === league;
		const open = (team: string) => !qualified.has(team) && inLeague(team);
		const candidates = candidatesFor(rule, order, open).filter(({ team }) =>
			inLeague(team),
		);
		for (const candidate of candidates) {
			if (place >= end) break;
			const { team, rank } = candidate;
			if (qualified.has(team)) {
				if (rule.slot.cascade === "vacant") place++;
				else skipped.push(team);
				continue;
			}
			qualified.add(team);
			places.set(place, {
				team,
				source: {
					kind: "qualified",
					league,
					stage: rule.stage,
					rule: rule.slot.rule,
					place,
					rank,
					via: wayIn(candidate, skipped),
					skipped: [...skipped],
					...seasonPoints(candidate),
				},
			});
			place++;
		}
	}
	return { places };
}
