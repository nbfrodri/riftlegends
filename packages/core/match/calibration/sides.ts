import type { MatchEvent, Side } from "@rift-legends/contracts";

/** The pits whose objectives K43 counts by side (#363); the elder is apart. */
export const PITS = ["grub", "dragon", "herald", "baron"] as const;
export type Pit = (typeof PITS)[number];
export type PitCounts = Record<Pit, Record<Side, number>>;

const isPit = (kind: MatchEvent["kind"]): kind is Pit =>
	(PITS as readonly string[]).includes(kind);

/** Objectives of each pit each side took in a game: the grubs one by one. */
export function pitCounts(
	events: readonly Pick<MatchEvent, "kind" | "side" | "grubs">[],
): PitCounts {
	const counts = Object.fromEntries(
		PITS.map((pit) => [pit, { blue: 0, red: 0 }]),
	) as PitCounts;
	for (const { kind, side, grubs } of events) {
		if (!isPit(kind)) continue;
		if (grubs) {
			counts.grub.blue += grubs.blue;
			counts.grub.red += grubs.red;
		} else counts[kind][side]++;
	}
	return counts;
}

/**
 * Blue's edge in each pit, in pp, cleared of who is stronger (K43): half the
 * gap of the winner's share of its objectives when blue wins and when red
 * wins. The same measure as the pro's (`PIT_SIDE_PRO`); negative favours red.
 */
export function sideEdge(
	games: readonly { readonly winner: Side; readonly pits: PitCounts }[],
): Record<Pit, number> {
	const shareOf = (pit: Pit, winner: Side) => {
		let won = 0;
		let all = 0;
		for (const game of games) {
			if (game.winner !== winner) continue;
			const { blue, red } = game.pits[pit];
			won += game.pits[pit][winner];
			all += blue + red;
		}
		return all ? (won / all) * 100 : 50;
	};
	return Object.fromEntries(
		PITS.map((pit) => [pit, (shareOf(pit, "blue") - shareOf(pit, "red")) / 2]),
	) as Record<Pit, number>;
}
