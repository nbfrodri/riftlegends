import { min } from "../math/int";
import { shuffle } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import type { BracketDrawResult } from "./bracket-draw";
import { resolveBracket } from "./bracket-state";
import { assignGroups } from "./groups";
import { clashing, type DrawTeam, separateLeagues } from "./separate-leagues";
import { drawPots, type StageNode } from "./stage-model";

const DRAW_ROUND = 0xfffffffd;

/** A bracket draw, or this stage's group of a draw by pots (#648). */
export type StageDraw =
	| (Omit<BracketDrawResult, "order"> & { readonly kind?: undefined })
	| (Omit<BracketDrawResult, "order" | "relaxed"> & {
			readonly kind: "pots";
			readonly relaxed: "league"[];
	  });

/**
 * The teams of a stage in the seed order of the draw it announced. The draw is
 * kept, not drawn again: another `sim_version` can draw other numbers from the
 * same seed (#1927).
 */
export function keptEntrants<T extends DrawTeam>(
	teams: readonly T[],
	{ kind, tiers }: StageDraw,
) {
	const byId = new Map(teams.map((entry) => [entry.team, entry]));
	return tiers.map(({ team, tier }, index) => {
		const entry = byId.get(team);
		if (!entry) throw new RangeError(`Drawn team ${team} is not in the stage`);
		return { ...entry, seed: index + 1, ...(kind && { pot: tier }) };
	});
}

/** `items` cut in `count` runs in order, the first ones one longer if needed. */
export function split<T>(items: readonly T[], count: number): T[][] {
	const extra = items.length % count;
	const base = (items.length - extra) / count;
	return Array.from({ length: count }, (_, index) => {
		const start = index * base + min(index, extra);
		return items.slice(start, start + base + (index < extra ? 1 : 0));
	});
}

export function seedStage<T extends DrawTeam>(
	node: StageNode,
	teams: readonly T[],
	seed: number,
	season: number,
) {
	const count = drawPots(node);
	if (count === undefined)
		return teams.map((team, index) => ({
			...team,
			seed: index + 1,
		}));
	const rng = createRng(
		deriveSeed(
			seed,
			SCOPES.competition,
			node.competitionIndex,
			season,
			node.stageIndex,
			DRAW_ROUND,
		),
	);
	return split(teams, count)
		.flatMap((pot, index) =>
			shuffle(rng, pot).map((entry) => ({ ...entry, pot: index + 1 })),
		)
		.map((team, index) => ({ ...team, seed: index + 1 }));
}

/** Snake the seeded teams into `count` groups, keeping a league apart if it can. */
function snakeGroups<T extends DrawTeam & { pot?: number }>(
	teams: readonly T[],
	count: number,
	avoid: boolean,
) {
	const byId = new Map(teams.map((team) => [team.team, team]));
	let groups = assignGroups(
		teams.map(({ team }) => ({ id: team })),
		{ count },
	).map((group) => group.map((id) => byId.get(id) as T));
	if (avoid) groups = separateLeagues(groups);
	const position = new Map(teams.map((entry, index) => [entry.team, index]));
	return {
		groups: groups.map((group) =>
			[...group].sort(
				(a, b) =>
					(position.get(a.team) as number) - (position.get(b.team) as number),
			),
		),
		relaxed: avoid && groups.some(clashing) ? ["league" as const] : [],
	};
}

const avoidsLeague = (node: StageNode) => {
	const { draw } = node.stage;
	return (draw && "pots" in draw && draw.avoidSameLeague) ?? false;
};

export function seedGroups<T extends DrawTeam & { pot?: number }>(
	node: StageNode,
	teams: readonly T[],
) {
	const { play } = node.stage;
	if (play.type !== "groups") return { groups: undefined, relaxed: [] };
	if (play.seeding === "ranked")
		return {
			groups: split(
				teams.map((team) => team.team),
				play.count,
			),
			relaxed: [],
		};
	const { groups, relaxed } = snakeGroups(
		teams,
		play.count,
		avoidsLeague(node),
	);
	return {
		groups: groups.map((group) => group.map(({ team }) => team)),
		relaxed,
	};
}

const GROUP_DRAW_ROUND = 0xfffffffc;

/**
 * Group `index` of a draw of `teams` (every place of the sibling stages) by
 * pots. The stream is shared by the siblings, so they agree on one draw.
 */
export function drawStageGroup<T extends DrawTeam>(
	node: StageNode,
	teams: readonly T[],
	group: { readonly index: number; readonly count: number },
	seed: number,
	season: number,
) {
	const rng = createRng(
		deriveSeed(
			seed,
			SCOPES.stageDraw,
			node.competitionIndex,
			season,
			GROUP_DRAW_ROUND,
		),
	);
	const pots = drawPots(node) ?? 1;
	const potted = split(teams, pots).flatMap((pot, index) =>
		shuffle(rng, pot).map((entry) => ({ ...entry, pot: index + 1 })),
	);
	const avoid = avoidsLeague(node);
	const { groups } = snakeGroups(potted, group.count, avoid);
	const mine = groups[group.index - 1] ?? [];
	return {
		entrants: mine.map((entry, index) => ({ ...entry, seed: index + 1 })),
		// Only this group's clashes: each group explains its own draw (#648).
		relaxed: avoid && clashing(mine) ? ["league" as const] : [],
	};
}

/** The opening series of the stage's bracket, better seed first. */
export function openingPairs(node: StageNode, teams: readonly string[]) {
	if (!node.bracket) return [];
	return resolveBracket(node.bracket, teams, {}).matches.flatMap(
		({ side, round, teamA, teamB }): [string, string][] =>
			side === "upper" && round === 1 && teamA !== null && teamB !== null
				? [[teamA, teamB]]
				: [],
	);
}
