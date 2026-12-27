type Cell = readonly [row: number, column: number];

const STEPS: Readonly<Record<string, Cell>> = {
	ArrowUp: [-1, 0],
	ArrowDown: [1, 0],
	ArrowLeft: [0, -1],
	ArrowRight: [0, 1],
};

/** The next cell with something in it in the direction of an arrow key. */
export function cellBeside(
	key: string,
	[row, column]: Cell,
	has: (cell: Cell) => boolean | undefined,
): Cell | undefined {
	const step = STEPS[key];
	if (!step) return undefined;
	let next: Cell = [row + step[0], column + step[1]];
	// `undefined` is out of the wall; `false`, an empty cell to jump over.
	while (has(next) === false) next = [next[0] + step[0], next[1] + step[1]];
	return has(next) ? next : undefined;
}
