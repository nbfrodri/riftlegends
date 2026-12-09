import type { Side } from "@rift-legends/contracts";
import type { ProLine, ProRow } from "../match/calibration/pro-crossings";

/** Wins of the favoured side, and what the strength of the teams expected. */
export interface ProStat {
	readonly games: number;
	readonly wins: number;
	/** Expected wins and their variance, from the teams' strength. */
	readonly expected: number;
	readonly variance: number;
}

/** Wins and losses of the prior on each team's season rate (plan 41, §3.1). */
const PRIOR = 5;
const Z = 1.96;
const logit = (p: number) => Math.log(p / (1 - p));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/**
 * Blue's chance in each game from both teams' season rate without that game
 * (with the prior) and the blue side's rate, in logits.
 */
export function expectedBlue(lines: readonly ProLine[]): number[] {
	const record = new Map<string, { wins: number; games: number }>();
	for (const { teams, winner } of lines) {
		for (const side of ["blue", "red"] as const) {
			const r = record.get(teams[side]) ?? { wins: 0, games: 0 };
			r.wins += winner === side ? 1 : 0;
			r.games += 1;
			record.set(teams[side], r);
		}
	}
	const blueRate =
		lines.filter((l) => l.winner === "blue").length / lines.length;
	const rate = (team: string, won: boolean) => {
		const r = record.get(team) ?? { wins: 0, games: 0 };
		return (r.wins - (won ? 1 : 0) + PRIOR) / (r.games - 1 + 2 * PRIOR);
	};
	return lines.map(({ teams, winner }) =>
		sigmoid(
			logit(rate(teams.blue, winner === "blue")) -
				logit(rate(teams.red, winner === "red")) +
				logit(blueRate),
		),
	);
}

const empty = (): ProStat => ({ games: 0, wins: 0, expected: 0, variance: 0 });
const add = (stat: ProStat, won: boolean, p: number): ProStat => ({
	games: stat.games + 1,
	wins: stat.wins + (won ? 1 : 0),
	expected: stat.expected + p,
	variance: stat.variance + p * (1 - p),
});

/** At least this weight per 10,000: both identities are primaries. */
const PRIMARY = 5625;

export interface ProTable {
	/** Per row: every game where it applies, and those primary against primary. */
	readonly rows: ReadonlyMap<ProRow, { all: ProStat; primary: ProStat }>;
	/** Every game with a favoured side, from that side. */
	readonly pooled: ProStat;
}

/** The table of plan 41, §3.3, from classified games. */
export function proTable(lines: readonly ProLine[]): ProTable {
	const expected = expectedBlue(lines);
	const rows = new Map<ProRow, { all: ProStat; primary: ProStat }>();
	let pooled = empty();
	const chance = (side: Side, blue: number) =>
		side === "blue" ? blue : 1 - blue;
	lines.forEach((line, i) => {
		const blue = expected[i] ?? 0.5;
		for (const [row, { side, weight }] of line.rows) {
			const won = line.winner === side;
			const p = chance(side, blue);
			const stat = rows.get(row) ?? { all: empty(), primary: empty() };
			rows.set(row, {
				all: add(stat.all, won, p),
				primary: weight >= PRIMARY ? add(stat.primary, won, p) : stat.primary,
			});
		}
		if (line.favoured)
			pooled = add(
				pooled,
				line.winner === line.favoured,
				chance(line.favoured, blue),
			);
	});
	return { rows, pooled };
}

/** Win rate with its Wilson interval and the excess with its normal one, in pp. */
export function summary({ games, wins, expected, variance }: ProStat) {
	const p = wins / games;
	const d = 1 + (Z * Z) / games;
	const c = p + (Z * Z) / (2 * games);
	const s = Z * Math.sqrt((p * (1 - p)) / games + (Z * Z) / (4 * games ** 2));
	const excess = (wins - expected) / games;
	const se = Math.sqrt(variance) / games;
	return {
		rate: 100 * p,
		low: (100 * (c - s)) / d,
		high: (100 * (c + s)) / d,
		excess: 100 * excess,
		excessLow: 100 * (excess - Z * se),
		excessHigh: 100 * (excess + Z * se),
	};
}
