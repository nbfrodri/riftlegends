import { readings } from "./chemistry";
import type { SeasonContent } from "./handlers";

// What the starters of a series had the day it was played, unlike the content
// the career keeps (#1595). An AI series is played again from that content,
// so without this it would be another series once a player changes.

type ContentPlayer = SeasonContent["content"]["players"][number];
type MatchPlayer = SeasonContent["match"]["players"][number];

/** The fields of a player that were not those of the career's content. */
export interface PlayerChanges {
	readonly id: string;
	readonly content?: Partial<ContentPlayer>;
	readonly match?: Partial<MatchPlayer>;
}

/** Fields of its own: the club comes from the series, which has it by game. */
const NOT_CHANGES = new Set(["id", "team", "sub"]);

/** The fields of `now` that are not as in `before`, if any. */
function changed<T extends object>(now: T, before: T): Partial<T> | undefined {
	const known = new Map<string, unknown>(Object.entries(before));
	const fields = Object.entries(now).filter(([key, value]) => {
		const was = known.get(key);
		return (
			!NOT_CHANGES.has(key) &&
			was !== value &&
			JSON.stringify(was) !== JSON.stringify(value)
		);
	});
	return fields.length ? (Object.fromEntries(fields) as Partial<T>) : undefined;
}

const byId = <P extends { readonly id: string }>(
	players: readonly P[],
	ids: ReadonlySet<string>,
) =>
	new Map(players.flatMap((p) => (ids.has(p.id) ? [[p.id, p] as const] : [])));

/** How the players `ids` of `set` differ from the career's content. */
export function playerChanges(
	set: SeasonContent,
	ids: ReadonlySet<string>,
): PlayerChanges[] {
	const original = set.roster?.original;
	if (!original) return [];
	const wasContent = byId(original.content.players, ids);
	const wasMatch = byId(original.match.players, ids);
	const nowMatch = byId(set.match.players, ids);
	return [...byId(set.content.players, ids)].flatMap(([id, now]) => {
		const before = wasContent.get(id);
		const rated = nowMatch.get(id);
		const ratedBefore = wasMatch.get(id);
		const content = before && changed(now, before);
		const match = rated && ratedBefore && changed(rated, ratedBefore);
		return content || match
			? [{ id, ...(content && { content }), ...(match && { match }) }]
			: [];
	});
}

/** `original` with its players as `changes` had them. */
export function withChanges(
	original: Pick<SeasonContent, "content" | "match">,
	changes: readonly PlayerChanges[] = [],
) {
	if (!changes.length) return original;
	const of = new Map(changes.map((change) => [change.id, change]));
	const { content, match } = original;
	return {
		content: {
			...content,
			players: content.players.map((p) => ({ ...p, ...of.get(p.id)?.content })),
		},
		match: {
			...match,
			players: match.players.map((p) => ({ ...p, ...of.get(p.id)?.match })),
		},
	};
}

/**
 * The inputs to replay. Before growth, filtering the original pairs sufficed.
 */
export function chemistryCut(set: SeasonContent, teams: readonly string[]) {
	if (set.pairs)
		return { pairValues: teams.flatMap((id) => readings(set, id)) };
	const pairs = (match: SeasonContent["match"]) =>
		match.teams
			.filter(({ id }) => teams.includes(id))
			.reduce((sum, { chemistry }) => sum + chemistry.length, 0);
	const original = set.roster?.original;
	return {
		lineupChemistry:
			original !== undefined && pairs(set.match) < pairs(original.match),
	};
}
