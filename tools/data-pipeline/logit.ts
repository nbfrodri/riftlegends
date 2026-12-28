/** Solves `matrix · x = vector` by elimination; undefined if it has no single answer. */
function solve(
	matrix: readonly (readonly number[])[],
	vector: readonly number[],
) {
	const rows = matrix.map((row, index) => [...row, vector[index] ?? 0]);
	for (let column = 0; column < rows.length; column++) {
		const at = rows.findIndex(
			(row, index) =>
				index >= column && Math.abs(row[column] ?? 0) > Number.EPSILON,
		);
		const pivot = rows[at];
		if (!pivot) return;
		rows.splice(at, 1);
		const unit = pivot.map((value) => value / (pivot[column] ?? 1));
		rows.splice(column, 0, unit);
		rows.forEach((row, index) => {
			const times = row[column] ?? 0;
			if (index === column) return;
			rows[index] = row.map((value, i) => value - times * (unit[i] ?? 0));
		});
	}
	return rows.map((row) => row.at(-1) ?? 0);
}

/** What was known of each case, always in the same order, the log odds it starts from (none) and whether it came true. */
export type Case = {
	readonly known: readonly number[];
	readonly from?: number;
	readonly won: boolean;
};

/**
 * What each thing known adds to the log odds of winning: the logistic
 * regression the cases make likeliest (Newton), with no constant of its own.
 */
export function logit(cases: readonly Case[], terms: number) {
	let slopes = Array.from({ length: terms }, () => 0);
	for (let round = 0; round < 50; round++) {
		const rise = slopes.map(() => 0);
		const bend = slopes.map(() => slopes.map(() => 0));
		for (const { known, from = 0, won } of cases) {
			const odds = known.reduce(
				(sum, v, i) => sum + v * (slopes[i] ?? 0),
				from,
			);
			const chance = 1 / (1 + Math.exp(-odds));
			known.forEach((value, i) => {
				rise[i] = (rise[i] ?? 0) + ((won ? 1 : 0) - chance) * value;
				const row = bend[i];
				if (!row) return;
				known.forEach((other, j) => {
					row[j] = (row[j] ?? 0) + chance * (1 - chance) * value * other;
				});
			});
		}
		const step = solve(bend, rise);
		if (!step) break;
		slopes = slopes.map((slope, i) => slope + (step[i] ?? 0));
	}
	return slopes;
}
