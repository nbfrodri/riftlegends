import type { Tone } from "./finance-flow";
import type { layoutFlow } from "./flow-layout";

/** Where each column of the flow starts, px. */
export interface FlowColumns {
	/** The right edge of the sources' labels. */
	readonly source: number;
	readonly club: { readonly x: number; readonly width: number };
	readonly pot: { readonly x: number; readonly width: number };
	readonly use: number;
}

/** The solid end of a band beside its label, px. */
const END = 6;

const FILLS: Record<Exclude<Tone, "over">, string> = {
	spent: "fill-spent",
	waiting: "fill-series-3",
	free: "fill-good",
};

/** A band of one height between two columns; a tiny one is still a line. */
function ribbon(
	from: { x: number; y: number },
	to: { x: number; y: number },
	drawn: number,
) {
	const height = Math.max(1, drawn);
	const middle = (from.x + to.x) / 2;
	return `M${from.x},${from.y}C${middle},${from.y} ${middle},${to.y} ${to.x},${to.y}V${to.y + height}C${middle},${to.y + height} ${middle},${from.y + height} ${from.x},${from.y + height}Z`;
}

/** The start of each band when they leave, or reach, one block in order. */
const stacked = (bands: readonly { readonly height: number }[], top: number) =>
	bands.map((_, i) =>
		bands.slice(0, i).reduce((y, { height }) => y + height, top),
	);

/** The drawing under the labels of the flow. */
export function FlowBands({
	width,
	top,
	at,
	layout: { sources, pots, uses, club },
	tones,
}: {
	width: number;
	top: number;
	at: FlowColumns;
	layout: ReturnType<typeof layoutFlow>;
	tones: readonly Exclude<Tone, "over">[];
}) {
	const arrive = stacked(sources, club.y);
	const leave = stacked(pots, club.y);
	return (
		<svg
			width={width}
			aria-hidden="true"
			className="absolute left-0 overflow-visible"
			style={{ top }}
		>
			{sources.map(({ y, height }, i) => (
				<g key={y} className="fill-muted">
					<rect
						x={at.source}
						y={y}
						width={END}
						height={Math.max(2, height)}
						opacity={0.6}
					/>
					<path
						d={ribbon(
							{ x: at.source + END, y },
							{ x: at.club.x, y: arrive[i] ?? 0 },
							height,
						)}
						opacity={0.22}
					/>
				</g>
			))}
			{pots.map(({ y, height }, i) => (
				<path
					key={y}
					className="fill-muted"
					d={ribbon(
						{ x: at.club.x + at.club.width, y: leave[i] ?? 0 },
						{ x: at.pot.x, y },
						height,
					)}
					opacity={0.22}
				/>
			))}
			{uses.map(({ y, height, from }, i) => (
				<g key={y} className={FILLS[tones[i] ?? "spent"]}>
					<path
						d={ribbon(
							{ x: at.pot.x + at.pot.width, y: from },
							{ x: at.use, y },
							height,
						)}
						opacity={0.4}
					/>
					<rect x={at.use} y={y} width={END} height={Math.max(2, height)} />
				</g>
			))}
		</svg>
	);
}
