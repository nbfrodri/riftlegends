import type { MarketMoves } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import type { DatabasePlayer } from "../database/database-filters";

// Who gets stronger (plan 17, V1; #1888): the moves of a league by club.

type Told = MarketMoves["moves"][number];
export type Move = Told & {
	readonly key: string;
	readonly person: DatabasePlayer;
};

/** The moves with who they are about. */
export function movesOf(
	{ moves }: MarketMoves,
	players: readonly DatabasePlayer[],
): Move[] {
	const people = new Map<string, DatabasePlayer>(
		players.map((player) => [player.id, player]),
	);
	return moves.flatMap((move) => {
		const person = people.get(move.player);
		const { player, from, to, day } = move;
		const key = JSON.stringify([player, from, to, day]);
		return person ? [{ ...move, key, person }] : [];
	});
}

export interface ClubMoves {
	readonly club: string;
	readonly arrivals: readonly Move[];
	readonly departures: readonly Move[];
	readonly spent: number;
}

/** Each club of `clubs`, first who spends the most, then who gains the most. */
export function movesByClub(
	moves: readonly Move[],
	clubs: readonly string[],
): ClubMoves[] {
	return clubs
		.map((club) => {
			const arrivals = moves.filter(({ to }) => to === club);
			return {
				club,
				arrivals,
				departures: moves.filter(({ from }) => from === club),
				spent: arrivals.reduce((sum, { fee }) => sum + fee, 0),
			};
		})
		.sort(
			(a, b) =>
				b.spent - a.spent ||
				b.arrivals.length -
					b.departures.length -
					(a.arrivals.length - a.departures.length),
		);
}

/** The one shown at first: the most expensive or, without prices, the newest. */
export const topMove = (moves: readonly Move[]) =>
	moves.reduce<Move | undefined>(
		(top, move) => (top && top.fee >= move.fee ? top : move),
		undefined,
	);

/** Why he moved, in a line. */
export function reasonText({ reason, from, person }: Move, t: Translate) {
	const { kind, profile } = reason;
	const role = t(`market.role.${person.role}`);
	const text =
		from === null && (kind === "vacancy" || kind === "upgrade")
			? t(`market.move.${kind}.free`, { role })
			: t(`market.move.${kind}`, { role });
	// A young signing already says that they back them.
	const isSaid = kind === "potential" && profile === "youth";
	if (profile === null || profile === "steady" || isSaid) return text;
	return kind === "letGo"
		? t(`market.move.letGo.${profile}`)
		: t("market.move.why", {
				reason: text,
				profile: t(`market.move.profile.${profile}`),
			});
}
