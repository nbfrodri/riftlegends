import type { RealProPlates } from "@rift-legends/contracts/real-pro-plates";
import { groups } from "./timeline-sieges.ts";
import type { GameDigest, Lane, Team } from "./timelines.ts";

// The plates of the outer towers before 15:00 (#2028): how often a team takes
// a group of them of a tower that stands, and how many, by the plates already
// off. The fifth falls with the tower, so the group that takes it fells it.

type Lanes = RealProPlates["side"];

const outerTier = 1;
/** Plates of a lane tower. */
const fullTower = 5;
/** From the first plates to the first pushes: 2:00 to 15:00. */
const from = 2 * 60;
const until = 15 * 60;
/** Where the spans of the rate start, and those of the plates taken. */
const rateStarts = [2, 5, 8, 11, 14].map((minute) => minute * 60);
const plateStarts = [2, 11, 14].map((minute) => minute * 60);

const sides: readonly Lane[] = ["top", "bot"];
const teams: readonly Team[] = [100, 200];

const spanOf = (starts: readonly number[], second: number) =>
	starts.filter((start) => second >= start).length - 1;

const byPlatesOff = <T>(make: (off: number) => T): T[] =>
	Array.from({ length: fullTower }, (_, off) => make(off));

/** Counts the plates `team` took of the outer tower of `lane`. */
function countTower(found: Lanes, game: GameDigest, lane: Lane, team: Team) {
	const fall =
		game.turrets.find(
			([, owner, where, tier]) =>
				owner !== team && where === lane && tier === outerTier,
		)?.[0] ?? Number.POSITIVE_INFINITY;
	const taken = groups(game, lane, team).filter(({ first }) => first <= fall);
	const cell = (second: number, off: number) =>
		found.rate[spanOf(rateStarts, second)]?.[off] as [number, number];
	let off = 0;
	for (const { first, plates } of taken) {
		if (first >= from && first < until) {
			cell(first, off)[0]++;
			const sizes = found.plates[spanOf(plateStarts, first)]?.[off] as number[];
			sizes[plates - 1] = (sizes[plates - 1] ?? 0) + 1;
		}
		off += plates;
	}
	const seconds = game.plates
		.filter(([where, taker]) => where === lane && taker === team)
		.map(([, , second]) => second);
	const last = Math.min(fall, game.end, until - 1);
	for (let second = from; second <= last; second++)
		cell(second, seconds.filter((at) => at < second).length)[1]++;
}

/** The groups of plates of the outer towers of `lanes` before 15:00. */
function lanePlates(games: readonly GameDigest[], lanes: readonly Lane[]) {
	const found = {
		rate: rateStarts.map(() => byPlatesOff(() => [0, 0])),
		plates: plateStarts.map(() =>
			byPlatesOff((off) => Array.from({ length: fullTower - off }, () => 0)),
		),
	} as unknown as Lanes;
	for (const game of games)
		for (const lane of lanes)
			for (const team of teams) countTower(found, game, lane, team);
	return found;
}

/** The plates of the side lanes' outer towers and those of mid (#2028). */
export const earlyPlates = (
	games: readonly GameDigest[],
): Pick<RealProPlates, "side" | "mid"> => ({
	side: lanePlates(games, sides),
	mid: lanePlates(games, ["mid"]),
});
