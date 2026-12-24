// Where each band and label of the money flow goes, in px (plan 30, U1). Every
// band has the same scale; a thin one keeps room for its label around it.

/** The height a label needs, so that two never touch. */
export const MIN_LABEL = 19;

interface Column {
	/** The least height of a slot, the gap between two and between two groups. */
	readonly slot: number;
	readonly gap: number;
	readonly groupGap: number;
}
const COLUMNS = {
	sources: { slot: MIN_LABEL, gap: 6, groupGap: 0 },
	pots: { slot: 24, gap: 14, groupGap: 0 },
	uses: { slot: MIN_LABEL, gap: 3, groupGap: 8 },
} satisfies Record<string, Column>;

interface Item {
	readonly value: number;
	readonly group?: number;
}

export interface Band {
	readonly y: number;
	readonly height: number;
	/** The centre of its label. */
	readonly middle: number;
}

/** The bands of a column from its top, and the height they take. */
function stack(
	items: readonly Item[],
	scale: number,
	{ slot, gap, groupGap }: Column,
) {
	let top = 0;
	const bands = items.map(({ value, group }, i): Band => {
		if (i > 0) top += gap + (group === items[i - 1]?.group ? 0 : groupGap);
		const height = value * scale;
		const room = Math.max(height, slot);
		const middle = top + room / 2;
		top += room;
		return { y: middle - height / 2, height, middle };
	});
	return { bands, height: top };
}

/** The largest scale with which every column fits in `height`. */
function fitScale(
	columns: readonly (readonly [readonly Item[], Column])[],
	height: number,
) {
	const most = Math.max(
		...columns.map(([items]) =>
			items.reduce((sum, { value }) => sum + value, 0),
		),
	);
	if (most <= 0) return 0;
	let low = 0;
	let high = height / most;
	for (let step = 0; step < 40; step++) {
		const scale = (low + high) / 2;
		const fits = columns.every(
			([items, column]) => stack(items, scale, column).height <= height,
		);
		if (fits) low = scale;
		else high = scale;
	}
	return low;
}

export function layoutFlow(
	{
		sources,
		pots,
		uses,
	}: {
		sources: readonly number[];
		pots: readonly number[];
		/** In the order of their pots; `pot` is the index of each. */
		uses: readonly { readonly pot: number; readonly value: number }[];
	},
	height: number,
) {
	const spread = pots.flatMap((value, group): Item[] => {
		const mine = uses.filter(({ pot }) => pot === group);
		// A pot without uses keeps its place, so the others stay beside theirs.
		return mine.length > 0
			? mine.map((use) => ({ value: use.value, group }))
			: [{ value, group }];
	});
	const columns = {
		sources: sources.map((value) => ({ value })),
		pots: pots.map((value) => ({ value })),
		uses: spread,
	};
	const scale = fitScale(
		[
			[columns.sources, COLUMNS.sources],
			[columns.pots, COLUMNS.pots],
			[columns.uses, COLUMNS.uses],
		],
		height,
	);
	const place = (column: keyof typeof COLUMNS) => {
		const placed = stack(columns[column], scale, COLUMNS[column]);
		const down = Math.max(0, (height - placed.height) / 2);
		return placed.bands.map((band) => ({
			...band,
			y: band.y + down,
			middle: band.middle + down,
		}));
	};
	const potBands = place("pots");
	const from = potBands.map(({ y }) => y);
	const hasUses = new Set(uses.map(({ pot }) => pot));
	const total = sources.reduce((sum, value) => sum + value, 0) * scale;
	return {
		scale,
		sources: place("sources"),
		pots: potBands,
		uses: place("uses").flatMap((band, i) => {
			const pot = spread[i]?.group ?? 0;
			if (!hasUses.has(pot)) return [];
			const start = from[pot] ?? 0;
			from[pot] = start + band.height;
			/** `from`: where it leaves its pot. */
			return [{ ...band, from: start }];
		}),
		/** The club, which everything goes through. */
		club: { y: (height - total) / 2, height: total },
	};
}
