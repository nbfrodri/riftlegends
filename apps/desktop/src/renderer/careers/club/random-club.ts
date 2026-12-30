import type { League } from "./club-asks";

/**
 * A club of any league, each as likely as the next, but never `current`, so
 * a draw always changes something; none when there is no other.
 */
export function randomClub(
	leagues: readonly League[],
	current: string,
	random: () => number,
): string | undefined {
	const others = leagues
		.flatMap(({ teams }) => teams)
		.filter(({ id }) => id !== current);
	return others[Math.floor(random() * others.length)]?.id;
}
