// Plan 53 §4.2 and the user's decision of 20-12 (#1797): the league points
// of a second division come from the data. With enough bridge players (D7),
// they rate the same in both leagues; otherwise the median starter sits at
// M − 8, with M the median starter of its top league.

/** The search range of the league points. */
const lowest = -30;
const highest = 20;

/**
 * Bridge players a division needs to set its points from them. In 2026 the
 * gaps of the 42 bridge players spread around their division's mean with a
 * standard deviation of 4.3 levels, so the median of n gaps is known to
 * 1.25 × 4.3 / √n levels. Asking for 2 levels at most (about 1.5 league
 * points) gives n ≥ 8; with fewer, the division follows the median rule.
 */
export const minBridgePlayers = 8;

/** How far the median starter of a second division sits below M. */
const belowTop = 8;

/**
 * The integer points whose value is nearest the target. `valueAt` must not
 * fall as the points grow; on a tie the lower points win.
 */
export function nearestPoints(
	valueAt: (points: number) => number,
	target: number,
) {
	let low = lowest;
	let high = highest + 1;
	// The first points that reach the target (highest + 1 if none does).
	while (low < high) {
		const middle = Math.floor((low + high) / 2);
		if (valueAt(middle) >= target) high = middle;
		else low = middle + 1;
	}
	if (low > highest) return highest;
	if (low === lowest) return lowest;
	const above = valueAt(low) - target;
	const below = target - valueAt(low - 1);
	return above < below ? low : low - 1;
}

export const median = (values: readonly number[]) => {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = sorted.length / 2;
	return Number.isInteger(middle)
		? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
		: (sorted[Math.floor(middle)] ?? 0);
};

/** Levels of the player each team fields in each role: the last of its rows. */
export function starterLevels(
	players: readonly { team: string; role: string; level: number }[],
) {
	const last = new Map<string, number>();
	for (const { team, role, level } of players)
		last.set(JSON.stringify([team, role]), level);
	return [...last.values()];
}

export interface DivisionPoints {
	league: string;
	points: number;
	rule: "bridge" | "median";
	bridgePlayers: number;
	/** Median gap of the bridge players, or median starter, with these points. */
	value: number;
}

export function divisionPoints(
	league: string,
	{
		bridgePlayers,
		gapAt,
		starterMedianAt,
		topMedian,
	}: {
		bridgePlayers: number;
		/** Median of second-division level minus top level of the bridge players. */
		gapAt: (points: number) => number;
		starterMedianAt: (points: number) => number;
		topMedian: number;
	},
): DivisionPoints {
	if (bridgePlayers >= minBridgePlayers) {
		const points = nearestPoints(gapAt, 0);
		return {
			league,
			points,
			rule: "bridge",
			bridgePlayers,
			value: gapAt(points),
		};
	}
	const points = nearestPoints(starterMedianAt, topMedian - belowTop);
	return {
		league,
		points,
		rule: "median",
		bridgePlayers,
		value: starterMedianAt(points),
	};
}
