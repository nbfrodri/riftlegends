import type { RealProTowers } from "@rift-legends/contracts/real-pro-towers";
import type { GameDigest, Lane, Team } from "./timelines.ts";

// The pros' lane towers (#1478): how often an outer and an inner tower fall
// per second they stand exposed, by 5-minute span from 15:00. An outer tower
// is exposed from the start; an inner one, once its lane's outer is down.

type Spans = RealProTowers["laneTowers"]["outer"];

/** Where the spans start: 15:00, 20:00, 25:00, 30:00 and 35:00, the last one open. */
const spanStarts = [15, 20, 25, 30, 35].map((minute) => minute * 60);
const lanes: readonly Lane[] = ["top", "mid", "bot"];
const teams: readonly Team[] = [100, 200];
const outerTier = 1;
const innerTier = 2;

const emptySpans = (): [number, number][] => spanStarts.map(() => [0, 0]);

/** Adds a tower exposed from `from` to `to` that fell at `to` if `fell`. */
function expose(
	spans: [number, number][],
	from: number,
	to: number,
	fell: boolean,
) {
	spanStarts.forEach((start, index) => {
		const end = spanStarts[index + 1] ?? Number.POSITIVE_INFINITY;
		const row = spans[index] as [number, number];
		const seconds = Math.min(to, end) - Math.max(from, start);
		if (seconds > 0) row[1] += seconds;
		if (fell && to >= start && to < end) row[0]++;
	});
}

/** The outer and inner towers' falls and exposed seconds by span (#1478). */
export function laneTowers(
	games: readonly GameDigest[],
): RealProTowers["laneTowers"] {
	const outer = emptySpans();
	const inner = emptySpans();
	for (const game of games)
		for (const team of teams)
			for (const lane of lanes) {
				const fall = (tier: number) =>
					game.turrets.find(
						([, owner, where, level]) =>
							owner === team && where === lane && level === tier,
					)?.[0];
				const outerFall = fall(outerTier);
				expose(outer, 0, outerFall ?? game.end, outerFall !== undefined);
				if (outerFall === undefined) continue;
				const innerFall = fall(innerTier);
				expose(
					inner,
					outerFall,
					innerFall ?? game.end,
					innerFall !== undefined,
				);
			}
	return { outer: outer as Spans, inner: inner as Spans };
}
