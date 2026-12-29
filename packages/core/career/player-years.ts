import {
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
	type SavedPlayerYears,
} from "@rift-legends/contracts";
import type { RunningSeason, SeasonContent } from "../competition/handlers";
import { agePeak } from "../players/age";
import { type Development, developPlayer } from "../players/development";
import { levelAfter } from "../players/level";
import type { Emitted } from "../server/dispatcher";
import { agingIn } from "./aging";
import type { Career } from "./career";
import { idleSeason } from "./club-years";

// What the years of a career make of its players (plan 16, §5; #1432). The
// career's copy of the content stays as it was; everything that reads the
// season in play reads them as they are now.

/** A player since the first preseason that made him older. */
interface PlayerYears extends Pick<Development, "attributes" | "remainders"> {
	/** His level in each season since then, the one in play last. */
	readonly levels: readonly number[];
}

/** By player; none before the career's second season. */
export type PlayersYears = ReadonlyMap<string, PlayerYears>;

/** What a fact tells of an attribute: its new value and where it comes from. */
const toldChange = (
	value: number,
	{
		age,
		workEthic,
		ceiling,
		training,
	}: NonNullable<Development["causes"][PlayerAttribute]>,
) => [value, age, workEthic, ceiling, training];

/**
 * The players of `career` a year older, as `season` opens: once each, with the
 * age they play it at and no dice (E11 to E15). It gives the season's content
 * with them, and the fact that tells whoever changed.
 */
export function developSquads(
	career: Pick<
		Career,
		"content" | "seed" | "development" | "clubMoves" | "season"
	>,
	season: Pick<RunningSeason, "year" | "content">,
) {
	const { content, match } = career.content;
	const opening = new Map(match.players.map((p) => [p.id, p.attributes]));
	const development = new Map<string, PlayerYears>();
	const players = content.players.flatMap((player) => {
		const { id, role } = player;
		const start = opening.get(id);
		if (!start) return [];
		const before = career.development.get(id);
		const attributes = before?.attributes ?? start;
		const { age, estimated } = agingIn(career, season.year, player);
		const year = developPlayer({
			role,
			age,
			peak: agePeak(career.seed, id),
			attributes,
			remainders: before?.remainders ?? {},
			level: player.level,
			// Plan 20 will say how much of the decline his training held back.
			trained: 0,
			idle: idleSeason(career, player, season.year - 1),
		});
		// From the content's, so no rounding adds up from year to year.
		const level = levelAfter(role, player.level, start, year.attributes);
		development.set(id, {
			attributes: year.attributes,
			remainders: year.remainders,
			levels: [...(before?.levels ?? []), level],
		});
		const changed = PLAYER_ATTRIBUTES.flatMap((key) => {
			const value = year.attributes[key];
			const causes = year.causes[key];
			return causes && value !== attributes[key]
				? [[key, toldChange(value, causes)] as const]
				: [];
		});
		return changed.length
			? [
					{
						player: id,
						age,
						...(estimated && { estimated }),
						level,
						attributes: Object.fromEntries(changed),
					},
				]
			: [];
	});
	const facts: Emitted[] = players.length
		? [{ type: "players.developed", players }]
		: [];
	return {
		development,
		content: withYears(season.content, career.content, development),
		facts,
	};
}

/** `copy` with its players as `development` has them; `original` is the career's. */
export function withYears(
	copy: SeasonContent,
	original: SeasonContent,
	development: PlayersYears,
): SeasonContent {
	if (!development.size) return copy;
	const levelled = <P extends { readonly id: string; readonly level: number }>(
		player: P,
	): P => {
		const level = development.get(player.id)?.levels.at(-1);
		return level === undefined ? player : { ...player, level };
	};
	const { content, match, roster } = copy;
	return {
		...copy,
		content: { ...content, players: content.players.map(levelled) },
		match: {
			...match,
			players: match.players.map((player) => {
				const own = development.get(player.id);
				return own ? { ...player, attributes: { ...own.attributes } } : player;
			}),
		},
		roster: {
			...roster,
			original,
			...(roster?.players && { players: roster.players.map(levelled) }),
		},
	};
}

/**
 * The level a player had in each closed season of the career, from its first.
 * One saved before the curves played some of them with his `opening` level.
 */
export function pastLevels(
	development: PlayersYears,
	player: string,
	opening: number,
	closed: number,
): readonly number[] {
	const known = development.get(player)?.levels.slice(0, -1) ?? [];
	const unaged = Array.from({ length: closed - known.length }, () => opening);
	return [...unaged, ...known];
}

/** As the save keeps them: figures in the order of `PLAYER_ATTRIBUTES`. */
export const savedYears = (development: PlayersYears) =>
	Array.from(development, ([id, { attributes, remainders, levels }]) => [
		id,
		PLAYER_ATTRIBUTES.map((key) => attributes[key]),
		PLAYER_ATTRIBUTES.map((key) => remainders[key] ?? 0),
		[...levels],
	]);

export const readYears = (saved: SavedPlayerYears): PlayersYears =>
	new Map(
		saved.map(([id, attributes, remainders, levels]) => [
			id,
			{
				attributes: Object.fromEntries(
					PLAYER_ATTRIBUTES.map((key, index) => [key, attributes[index]]),
				) as Record<PlayerAttribute, number>,
				remainders: Object.fromEntries(
					PLAYER_ATTRIBUTES.flatMap((key, index) =>
						remainders[index] ? [[key, remainders[index]]] : [],
					),
				),
				levels,
			},
		]),
	);
