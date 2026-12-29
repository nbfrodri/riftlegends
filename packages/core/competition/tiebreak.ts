import type { Competition } from "@rift-legends/contracts";
import { shuffle } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";

export type Criterion = Competition["tiebreak"][number];

/** A finished series by team id and games won by each side. Order carries no meaning. */
export interface SeriesResult {
	readonly a: string;
	readonly b: string;
	readonly winsA: number;
	readonly winsB: number;
	/** Total duration of maps won by the series winner, when recorded. */
	readonly winnerSeconds?: number;
}

/**
 * Why a team sits where it does: the criterion that placed it, the teams it
 * was tied with (all of them, itself included) and each one's value. `none`
 * with teams in `tied` means a tiebreaker series is still pending.
 */
export interface Explanation {
	readonly criterion: Criterion | "none";
	readonly tied: readonly string[];
	readonly values: Readonly<Record<string, number>>;
}

export interface Fixture {
	readonly a: string;
	readonly b: string;
}

export interface TiebreakContext {
	readonly results: readonly SeriesResult[];
	readonly tiebreakerResults: readonly SeriesResult[];
	readonly criteria: readonly Criterion[];
	readonly priorSplitRanks?: readonly ReadonlyMap<string, number>[];
	/** Number of teams that pass each cut: a cut of 2 splits places 2 and 3. */
	readonly cuts: readonly number[];
	/** Rows of this table already shown: a tie one says was drawn is not drawn again (#1927). */
	readonly kept?: readonly { readonly explanation: Explanation }[] | undefined;
	readonly rootSeed: number;
	readonly scope: {
		readonly competition: number;
		readonly season: number;
		readonly stage: number;
	};
}

interface Comparison {
	readonly values: ReadonlyMap<string, number>;
	/** 1 when the fewest go first. */
	readonly direction?: 1 | -1;
}

/** Round index of the final draw, apart from the rounds Swiss and fixtures use. */
const DRAW_ROUND = 0xfffffffe;

export const winnerOf = (series: SeriesResult) =>
	series.winsA > series.winsB ? series.a : series.b;

/** Series won inside the group (everything when `group` is omitted), per team. */
function seriesWins(
	results: readonly SeriesResult[],
	teams: readonly string[],
	group?: ReadonlySet<string>,
): Map<string, number> {
	const wins = new Map(teams.map((team) => [team, 0]));
	for (const series of results) {
		if (group && !(group.has(series.a) && group.has(series.b))) continue;
		const winner = winnerOf(series);
		wins.set(winner, (wins.get(winner) ?? 0) + 1);
	}
	return wins;
}

function games(
	results: readonly SeriesResult[],
	teams: readonly string[],
): { won: Map<string, number>; lost: Map<string, number> } {
	const won = new Map(teams.map((team) => [team, 0]));
	const lost = new Map(teams.map((team) => [team, 0]));
	for (const { a, b, winsA, winsB } of results) {
		won.set(a, (won.get(a) ?? 0) + winsA);
		lost.set(a, (lost.get(a) ?? 0) + winsB);
		won.set(b, (won.get(b) ?? 0) + winsB);
		lost.set(b, (lost.get(b) ?? 0) + winsA);
	}
	return { won, lost };
}

const samePair = (series: SeriesResult, x: string, y: string) =>
	(series.a === x && series.b === y) || (series.a === y && series.b === x);

/** Orders a tied group by the criteria and says why; `pending` lists series still to play. */
export function orderTies(
	teams: readonly string[],
	ctx: TiebreakContext,
): {
	order: string[];
	explanations: Map<string, Explanation>;
	pending: Fixture[];
} {
	const explanations = new Map<string, Explanation>(
		teams.map((team) => [
			team,
			{ criterion: "none", tied: [], values: {} } as Explanation,
		]),
	);
	const pending: Fixture[] = [];
	const total = games(ctx.results, teams);
	const wins = seriesWins(ctx.results, teams);
	const losses = new Map(teams.map((team) => [team, 0]));
	for (const result of ctx.results) {
		const loser = winnerOf(result) === result.a ? result.b : result.a;
		if (losses.has(loser)) losses.set(loser, (losses.get(loser) ?? 0) + 1);
	}
	const strength = new Map<string, number>();
	const time = new Map<string, number>();
	const incompleteTime = new Set<string>();
	for (const result of ctx.results) {
		const winner = winnerOf(result);
		const loser = winner === result.a ? result.b : result.a;
		strength.set(winner, (strength.get(winner) ?? 0) + (wins.get(loser) ?? 0));
		if (result.winnerSeconds === undefined) incompleteTime.add(winner);
		else time.set(winner, (time.get(winner) ?? 0) + result.winnerSeconds);
	}

	const straddlesCut = (start: number, size: number) =>
		ctx.cuts.some((cut) => start < cut && cut < start + size);

	const settle = (
		members: readonly string[],
		criterion: Criterion,
		values: ReadonlyMap<string, number>,
		tied: readonly string[],
	) => {
		const shown = Object.fromEntries(
			tied.map((id) => [id, values.get(id) ?? 0]),
		);
		for (const id of members) {
			explanations.set(id, { criterion, tied, values: shown });
		}
	};

	/** Splits a group by a value, best first. Returns null when nobody is separated. */
	const split = (
		group: readonly string[],
		criterion: Criterion,
		{ values, direction = -1 }: Comparison,
	): string[][] | null => {
		const distinct = [...new Set(group.map((id) => values.get(id) ?? 0))].sort(
			(x, y) => direction * (x - y),
		);
		if (distinct.length === 1) return null;
		const parts = distinct.map((value) =>
			group.filter((id) => (values.get(id) ?? 0) === value),
		);
		for (const part of parts) {
			if (part.length === 1) settle(part, criterion, values, group);
		}
		return parts;
	};

	const keptOrder = (group: readonly string[]) => {
		const kept = ctx.kept?.find(
			({ explanation: { criterion, tied } }) =>
				criterion === "draw" &&
				tied.length === group.length &&
				group.every((id) => tied.includes(id)),
		);
		if (!kept) return undefined;
		const { values } = kept.explanation;
		return [...group].sort((a, b) => (values[a] ?? 0) - (values[b] ?? 0));
	};

	const draw = (group: readonly string[], start: number): string[] => {
		const rng = createRng(
			deriveSeed(
				ctx.rootSeed,
				SCOPES.competition,
				ctx.scope.competition,
				ctx.scope.season,
				ctx.scope.stage,
				DRAW_ROUND,
				start,
			),
		);
		const order = keptOrder(group) ?? shuffle(rng, group);
		const values = new Map(order.map((id, index) => [id, index + 1]));
		for (const id of order) settle([id], "draw", values, group);
		return order;
	};

	const unplayedTies = (group: readonly string[]) =>
		group
			.flatMap((a, i) => group.slice(i + 1).map((b) => ({ a, b })))
			.filter(
				({ a, b }) =>
					!ctx.tiebreakerResults.some((series) => samePair(series, a, b)),
			);

	/** Leaves the group as it is if it still has series to play for the tie. */
	const waitsForTies = (group: readonly string[]) => {
		const unplayed = unplayedTies(group);
		if (unplayed.length === 0) return false;
		pending.push(...unplayed);
		for (const id of group)
			explanations.set(id, { criterion: "none", tied: group, values: {} });
		return true;
	};

	/** What a criterion compares in the group, the most first unless it says so. */
	const compared = (
		criterion: Exclude<Criterion, "draw">,
		group: readonly string[],
	): Comparison | undefined => {
		switch (criterion) {
			case "tiebreakerSeries":
				return {
					values: seriesWins(ctx.tiebreakerResults, group, new Set(group)),
				};
			case "headToHead":
				return { values: seriesWins(ctx.results, group, new Set(group)) };
			case "seriesWins":
				return { values: wins };
			case "seriesLosses":
				return { values: losses, direction: 1 };
			case "priorSplitRank": {
				const values = ctx.priorSplitRanks?.find(
					(table) =>
						group.every((team) => table.has(team)) &&
						new Set(group.map((team) => table.get(team))).size > 1,
				);
				return values && { values, direction: 1 };
			}
			case "strengthOfVictory":
				return { values: strength };
			case "victoryTime":
				return group.some((team) => incompleteTime.has(team))
					? undefined
					: { values: time, direction: 1 };
			case "gameWins":
				return { values: total.won };
			case "gameDiff":
				return {
					values: new Map(
						group.map((id) => [
							id,
							(total.won.get(id) ?? 0) - (total.lost.get(id) ?? 0),
						]),
					),
				};
		}
	};

	const resolve = (group: readonly string[], start: number): string[] => {
		if (group.length === 1) return [...group];
		const criteria = ctx.criteria.filter(
			(criterion) =>
				criterion !== "tiebreakerSeries" || straddlesCut(start, group.length),
		);
		for (const criterion of criteria) {
			if (criterion === "draw") break;
			if (criterion === "tiebreakerSeries" && waitsForTies(group))
				return [...group];
			const comparison = compared(criterion, group);
			const parts = comparison && split(group, criterion, comparison);
			if (parts) return resolveParts(parts, start);
		}
		return draw(group, start);
	};

	/** A partial split sends each remaining tie back to the first criterion. */
	const resolveParts = (parts: readonly string[][], start: number) => {
		let offset = start;
		const order: string[] = [];
		for (const part of parts) {
			order.push(...resolve(part, offset));
			offset += part.length;
		}
		return order;
	};

	return { order: resolve(teams, 0), explanations, pending };
}
