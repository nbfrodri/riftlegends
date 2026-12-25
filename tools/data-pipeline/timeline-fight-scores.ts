import type { RealProFights } from "@rift-legends/contracts/real-pro-fights";
import { fightsOf, teamOf } from "./timeline-stats.ts";
import type { GameDigest } from "./timelines.ts";

// The pros' fights from 14:00 by phase (#1471): their score grows with the
// game, so the simulation draws it from the fights of the same phase.

/** Where the phases start: 14:00, the end of the laning phase, and 25:00. */
const phaseStarts = [14 * 60, 25 * 60] as const;

type Scores = RealProFights["scores"][number];

const emptyScores = (): Scores => [
	[0, 0],
	[0, 0, 0],
	[0, 0, 0, 0],
	[0, 0, 0, 0, 0],
	[0, 0, 0, 0, 0, 0],
];

/** The deaths of the side that lost more and of the other side in a fight. */
function scoreOf(deaths: GameDigest["deaths"]) {
	const lost = { 100: 0, 200: 0 };
	for (const [, pid] of deaths) lost[teamOf(pid)]++;
	return {
		most: Math.max(lost[100], lost[200]),
		least: Math.min(lost[100], lost[200]),
	};
}

/** The deaths of each fight of two or more. */
const fightsIn = (game: GameDigest) =>
	fightsOf(game.deaths).filter((deaths) => deaths.length >= 2);

/**
 * The fights of two or more deaths from 14:00 to 25:00 and from 25:00, by
 * the second of their first death: by how many the side that lost more lost
 * (1 to 5), counted by the other side's deaths. A side that lost more than 5
 * (a respawn inside the fight) is left out.
 */
export function fightScores(
	games: readonly GameDigest[],
): RealProFights["scores"] {
	const phases: [Scores, Scores] = [emptyScores(), emptyScores()];
	for (const deaths of games.flatMap(fightsIn)) {
		const first = deaths[0]?.[0] ?? 0;
		if (first < phaseStarts[0]) continue;
		const { most, least } = scoreOf(deaths);
		const row: number[] | undefined =
			phases[first < phaseStarts[1] ? 0 : 1][most - 1];
		if (row) row[least] = (row[least] ?? 0) + 1;
	}
	return phases;
}

/**
 * Where the spans of the rate start: 14:00, 22:00 and 28:00. The pros' rate by
 * two minutes holds within each and jumps between them, 0.19, 0.28 and 0.35
 * fights a minute; it does not within spans of five minutes.
 */
const spanStarts = [phaseStarts[0], 22 * 60, 28 * 60];

/**
 * The fights of two or more deaths that start in each span, by the second of
 * their first death, and the seconds played in it (#2005).
 */
export function fightsBySpan(
	games: readonly GameDigest[],
): RealProFights["rate"] {
	const starts = games.flatMap(fightsIn).map(([first]) => first?.[0] ?? 0);
	const rate = (span: number): [number, number] => {
		const from = spanStarts[span] ?? 0;
		const to = spanStarts[span + 1] ?? Number.POSITIVE_INFINITY;
		const played = games.map(({ end }) =>
			Math.max(0, Math.min(to, end) - from),
		);
		return [
			starts.filter((second) => second >= from && second < to).length,
			played.reduce((sum, seconds) => sum + seconds, 0),
		];
	};
	return [rate(0), rate(1), rate(2)];
}
