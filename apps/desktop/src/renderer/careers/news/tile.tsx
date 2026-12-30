import type { NewsItem } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { display } from "./drawing-parts";
import { TONES, toneOf } from "./kinds";
import type { TileShape } from "./mosaic";
import { type NewsText, useStoryKey } from "./news-data";
import { TileArt } from "./tile-art";

// A story that does not lead (plan 22; #2255): its picture, its figure on the
// colour of its kind and its headline. Picking it puts it in the lead.

/** Longer than this, a figure is a word and goes smaller. */
const SHORT = 5;

/** The block of the figure and the headline, by the shape of the tile. */
const SHAPES: Readonly<
	Record<TileShape, { tile: string; foot: string; mark: string }>
> = {
	side: {
		tile: "flex-row-reverse",
		foot: "min-w-0 flex-1 flex-col",
		mark: "h-[37%] max-h-[calc(74*var(--u))] items-baseline gap-[calc(8*var(--u))] px-[calc(14*var(--u))]",
	},
	low: {
		tile: "flex-col",
		foot: "h-[calc(92*var(--u))] shrink-0",
		mark: "min-w-[calc(86*var(--u))] flex-col items-center gap-[calc(3*var(--u))] px-[calc(10*var(--u))]",
	},
	slim: {
		tile: "flex-col",
		foot: "h-[calc(80*var(--u))] shrink-0",
		mark: "min-w-[calc(78*var(--u))] flex-col items-center gap-[calc(3*var(--u))] px-[calc(10*var(--u))]",
	},
	line: {
		tile: "flex-row",
		foot: "min-w-0 flex-1",
		mark: "min-w-[calc(86*var(--u))] flex-col items-center gap-[calc(3*var(--u))] px-[calc(8*var(--u))]",
	},
};

export function Tile({
	item,
	text,
	shape,
	onPick,
}: {
	item: NewsItem;
	text: NewsText;
	shape: TileShape;
	onPick: (item: NewsItem) => void;
}) {
	const { title, detail } = text(item);
	const { figure, label } = useStoryKey()(item);
	const { tile, foot, mark } = SHAPES[shape];
	return (
		<button
			type="button"
			onClick={() => onPick(item)}
			className={cn(
				"group press flex size-full min-h-0 min-w-0 cursor-pointer overflow-hidden bg-panel text-left hover:bg-surface",
				tile,
			)}
		>
			{shape !== "line" && (
				<span
					aria-hidden="true"
					className={cn(
						"relative block min-h-0 overflow-hidden bg-surface [container-type:size] group-hover:bg-line",
						shape === "side" ? "h-full w-[52%] shrink-0" : "w-full flex-1",
					)}
				>
					<TileArt item={item} shape={shape} />
				</span>
			)}
			<span className={cn("flex", foot)}>
				<span
					className={cn(
						"flex shrink-0 justify-center text-on-action",
						shape === "side" && "justify-start pt-[calc(18*var(--u))]",
						TONES[toneOf(item)],
						mark,
					)}
				>
					<span
						className={cn(
							display,
							shape === "side"
								? "[font-size:calc(32*var(--u))]"
								: figure.length > SHORT
									? "[font-size:calc(17*var(--u))]"
									: "[font-size:calc(25*var(--u))]",
						)}
					>
						{figure}
					</span>{" "}
					{label && (
						<span className="whitespace-nowrap font-semibold leading-tight [font-size:max(13px,calc(13*var(--u)))]">
							{label}
						</span>
					)}
				</span>{" "}
				{/* A line that does not fit goes to a second column, out of sight,
				    and never cut: a margin, as padding would show its edge. */}
				<span
					className={cn(
						"mx-[calc(13*var(--u))] flex min-h-0 min-w-0 flex-1 flex-col flex-wrap overflow-hidden leading-tight",
						shape === "side" ? "mt-[calc(10*var(--u))]" : "justify-center",
					)}
				>
					<b className="w-full text-balance py-px font-semibold leading-[1.18] [font-size:calc(16*var(--u))]">
						{title}
					</b>{" "}
					{detail && (
						<span
							className={cn(
								"w-full py-px text-muted leading-[1.3] [font-size:max(13px,calc(13.5*var(--u)))]",
								shape === "slim" && "sr-only",
							)}
						>
							{detail}
						</span>
					)}
				</span>
			</span>
		</button>
	);
}
