import type { NewsItem } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { display } from "./drawing-parts";
import { TONES, toneOf } from "./kinds";
import type { TileShape } from "./mosaic";
import { type NewsText, useStoryKey } from "./news-data";
import { StillIn } from "./still-in";
import { TileArt } from "./tile-art";

// A story that does not lead (plan 22; #2255): its picture, its figure on the
// colour of its kind and its headline. Picking it puts it in the lead.

/** Longer than this, a figure is a word and goes smaller. */
const SHORT = 5;

interface Look {
	readonly tile: string;
	/** The place of the picture; none, where it has no room. */
	readonly picture?: string;
	/** The figure and the text. */
	readonly foot: string;
	readonly mark: string;
	readonly figure: { readonly short: string; readonly long: string };
	readonly text: string;
	readonly title: string;
	readonly detail: string;
}

/** Where only the headline fits; a reader still has the detail. */
const HIDDEN = "sr-only";
const SMALL = "[font-size:max(13px,calc(13.5*var(--u)))]";
const FIGURE = {
	short: "[font-size:calc(25*var(--u))]",
	long: "[font-size:calc(17*var(--u))]",
};
const same = (size: string) => ({ short: size, long: size });
/** The figure in a block at the left of the text. */
const BLOCK =
	"flex-col items-center justify-center gap-[calc(3*var(--u))] px-[calc(10*var(--u))]";
/** The figure before what it counts, or over it if both do not fit. */
const BEFORE = "flex-wrap content-center items-center gap-y-[calc(3*var(--u))]";
const BESIDE = "mx-[calc(13*var(--u))] justify-center";
const UNDER = "mx-[calc(14*var(--u))] mt-[calc(11*var(--u))]";
const TITLE = "[font-size:calc(16*var(--u))]";

const LINE: Look = {
	tile: "flex-row",
	foot: "min-w-0 flex-1",
	mark: cn("min-w-[calc(86*var(--u))]", BLOCK),
	figure: FIGURE,
	text: BESIDE,
	title: TITLE,
	detail: SMALL,
};

const LOOKS: Readonly<Record<TileShape, Look>> = {
	side: {
		tile: "flex-row-reverse",
		picture: "h-full w-[52%] shrink-0",
		foot: "min-w-0 flex-1 flex-col",
		mark: cn(
			"h-[37%] max-h-[calc(74*var(--u))] gap-x-[calc(8*var(--u))] px-[calc(14*var(--u))]",
			BEFORE,
		),
		figure: same("[font-size:calc(32*var(--u))]"),
		text: UNDER,
		title: TITLE,
		detail: SMALL,
	},
	tall: {
		tile: "flex-col",
		picture: "w-full flex-1",
		foot: "h-[42%] shrink-0 flex-col",
		mark: cn(
			"h-[calc(82*var(--u))] gap-x-[calc(9*var(--u))] px-[calc(16*var(--u))]",
			BEFORE,
		),
		figure: same("[font-size:calc(42*var(--u))]"),
		text: UNDER,
		title: "[font-size:calc(21*var(--u))]",
		detail: "[font-size:calc(15*var(--u))]",
	},
	low: {
		tile: "flex-col",
		picture: "w-full flex-1",
		foot: "h-[calc(92*var(--u))] shrink-0",
		mark: cn("min-w-[calc(86*var(--u))]", BLOCK),
		figure: FIGURE,
		text: BESIDE,
		title: TITLE,
		detail: SMALL,
	},
	slim: {
		tile: "flex-col",
		picture: "w-full flex-1",
		// It grows with the headline, which is all it says.
		foot: "min-h-[calc(80*var(--u))] shrink-0",
		mark: cn("min-w-[calc(76*var(--u))]", BLOCK),
		figure: FIGURE,
		text: "mx-[calc(10*var(--u))] justify-center py-1",
		title: "[font-size:calc(15*var(--u))]",
		detail: HIDDEN,
	},
	line: LINE,
	// As tall as its headline, which is all it says.
	brief: {
		...LINE,
		text: cn(BESIDE, "py-[calc(4*var(--u))]"),
		detail: HIDDEN,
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
	const look = LOOKS[shape];
	const key = useStoryKey()(item);
	const { figure, label } =
		look.detail === HIDDEN ? (key.unexplained ?? key) : key;
	return (
		<button
			type="button"
			onClick={() => onPick(item)}
			className={cn(
				"group press flex size-full min-h-0 min-w-0 cursor-pointer overflow-hidden bg-panel text-left hover:bg-surface",
				look.tile,
			)}
		>
			{look.picture && (
				<span
					aria-hidden="true"
					className={cn(
						"relative block min-h-0 overflow-hidden bg-surface [container-type:size] group-hover:bg-line",
						look.picture,
					)}
				>
					<TileArt item={item} shape={shape} />
				</span>
			)}
			<span className={cn("flex", look.foot)}>
				<span
					className={cn(
						"flex shrink-0 text-on-action",
						TONES[toneOf(item)],
						look.mark,
					)}
				>
					<span
						className={cn(
							display,
							look.figure[figure.length > SHORT ? "long" : "short"],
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
						"flex min-h-0 min-w-0 flex-1 flex-col flex-wrap overflow-hidden",
						look.text,
					)}
				>
					<b
						className={cn(
							"w-full text-balance py-px font-semibold leading-[1.18]",
							look.title,
						)}
					>
						{title}
					</b>{" "}
					{detail && (
						<span
							className={cn(
								"w-full py-px text-muted leading-[1.3]",
								look.detail,
							)}
						>
							{detail}
						</span>
					)}
				</span>
			</span>
			<StillIn figure={item.figure} />
		</button>
	);
}
