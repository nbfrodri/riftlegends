import { test } from "vitest";
import {
	average,
	type Drafter,
	gamesWon,
	strong,
} from "../calibration/coach-duel";

const PAIRS = Number(process.env.CALIBRATION_DUEL_PAIRS ?? 1_334);
const GAMES = 5;
// Away from the seeds the values of the rating were chosen with.
const FROM = 600_000 + Number(process.env.CALIBRATION_FROM ?? 0);

const DUELS: readonly (readonly [string, Drafter])[] = [
	["strong", strong],
	["advised", { ...average, advisor: strong.coach }],
];

// Run only by `pnpm calibrate:duel`. Plays what drafting well is worth (#2256)
// against an average coach and prints the games won: the report of the
// calibration judges the three blocks together, 40,020 games per duel.
test("count the games a strong coach and a good first advice win", {
	timeout: 3_600_000,
}, () => {
	const rows = DUELS.map(([name, one]) => {
		const won = gamesWon(one, average, {
			from: FROM,
			pairs: PAIRS,
			games: GAMES,
		});
		return `| ${name} | ${won} | ${2 * PAIRS * GAMES} |`;
	});
	process.stdout.write(
		[
			"\n## Coach duels (games won)\n",
			"| Duel | Won | Games |",
			"| --- | --- | --- |",
			...rows,
			"",
		].join("\n"),
	);
});
