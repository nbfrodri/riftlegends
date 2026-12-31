import type { NewsFigure, NewsItem } from "@rift-legends/contracts";
import { toneOf } from "./kinds";
import { useCast } from "./news-data";

// Who a story is drawn with (plan 22; #2255): the same people in its cover and
// in its tile.

/** What `Kind` of figure tells. */
export type FigureOf<Kind extends NewsFigure["kind"]> = Extract<
	NewsFigure,
	{ kind: Kind }
>;

/** A club, by one of its players. */
export interface Side {
	readonly club: string;
	readonly player: string;
}
export const hasPlayer = (side: {
	club: string;
	player: string | null;
}): side is Side => side.player !== null;

/**
 * Who played for a club in the story, nobody if the career does not know. With
 * no story, those of today.
 */
export function usePlayersOf(item: NewsItem | null) {
	const cast = useCast();
	return (club: string): readonly string[] =>
		item
			? (item.fives.find((five) => five.club === club)?.players ?? [])
			: cast.lineupOf(club).map(({ player }) => player);
}

/** Of a club's five, who stands for it: the one that carries, usually. */
const CLUB_CARRY = 3;

/** Someone of each of `clubs`, if it is known who played for them all. */
export function useSidesOf(item: NewsItem) {
	const playersOf = usePlayersOf(item);
	return ([one, other]: readonly [string, string]): [Side, Side] | null => {
		const sideOf = (club: string) => {
			const players = playersOf(club);
			return { club, player: players[CLUB_CARRY] ?? players[0] ?? null };
		};
		const [first, second] = [sideOf(one), sideOf(other)];
		return hasPlayer(first) && hasPlayer(second) ? [first, second] : null;
	};
}

/** Whether a story is about who manages a club. */
export const isOfManager = ({ class: kind }: NewsItem) =>
	kind === "manager" || kind === "danger";

/** The manager of `club` in a story, as the club itself if they have no name. */
export function useManagerOf() {
	const { teamName } = useCast();
	return (item: NewsItem, club: string) => {
		const { manager, hired } = item.values;
		const isOut = toneOf(item) === "bad";
		const known = isOut ? manager : (hired ?? manager);
		return {
			id: known?.id ?? club,
			name: known?.nick ?? teamName(club),
			isOut,
		};
	};
}

/** The four steps of the popularity, from the top one. */
export const LEVELS = [4, 3, 2, 1] as const;

/** How many of them someone has reached in a story of their popularity. */
export function popularityOf({ class: kind, template }: NewsItem) {
	if (kind !== "popularity") return undefined;
	return template === "legend" ? 4 : 3;
}
