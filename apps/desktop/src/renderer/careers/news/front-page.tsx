import type { NewsItem, OpenPromise } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Cover } from "./cover";
import { placesFor, type TileShape } from "./mosaic";
import { type NewsText, useCast, useNewsText } from "./news-data";
import { DecisionTile, type useNewsDecision } from "./news-decision";
import { Promises } from "./promises";
import type { useStoryLinks } from "./story-links";
import { Tile } from "./tile";

// The page of a week (plan 22; #2255): one story in the lead and the rest
// around it, or next to what the user has to answer or has promised.

/** A pixel of the design at 1366×768: all of it grows with the window. */
const UNIT = "[--u:clamp(1px,min(0.0732vw,0.13vh),1.7px)]";

/** Which story leads and which go next to it; with a decision, none may lead. */
function placed(
	items: readonly NewsItem[],
	story: string | undefined,
	hasDecision: boolean,
) {
	const picked = items.find(({ id }) => id === story);
	const main = hasDecision ? undefined : items[0];
	const lead = picked ?? main;
	// The one picked leaves its place to the main one.
	const others = items
		.filter((item) => item !== main)
		.flatMap((item) => (item === lead ? (main ?? []) : item));
	return { lead, others };
}

interface Tiles {
	readonly items: readonly NewsItem[];
	readonly text: NewsText;
	readonly onPick: (item: NewsItem) => void;
}

/** The stories that do not lead; `placeOf` says the shape and place of each. */
function Others({
	items,
	text,
	onPick,
	placeOf,
	className,
}: Tiles & {
	placeOf: (at: number) => { shape: TileShape; style?: CSSProperties };
	className: string;
}) {
	const { t } = useTranslation();
	return (
		<ul aria-label={t("career.news.more")} className={className}>
			{items.map((item, at) => {
				const { shape, style } = placeOf(at);
				return (
					// By place: the one that leaves the lead takes the focus of the
					// one that was picked.
					// biome-ignore lint/suspicious/noArrayIndexKey: the place is the key.
					<li key={at} className="min-h-0 min-w-0" style={style}>
						<Tile {...{ item, text, shape, onPick }} />
					</li>
				);
			})}
		</ul>
	);
}

/** The cover and the rest around it, as many as they are. */
function Mosaic({ cover, ...tiles }: Tiles & { cover: ReactNode }) {
	const [first, ...rest] = placesFor(1 + tiles.items.length).map(
		({ shape, column, row }) => ({
			// Only the first place is the cover's.
			shape: shape === "cover" ? ("low" as const) : shape,
			style: {
				gridColumn: `${column.from} / span ${column.span}`,
				gridRow: `${row.from} / span ${row.span}`,
			},
		}),
	);
	return (
		<div
			className={cn(
				"grid min-h-0 flex-1 grid-cols-[repeat(12,minmax(0,1fr))] grid-rows-[repeat(6,minmax(0,1fr))] gap-2",
				UNIT,
			)}
		>
			<div className="grid min-h-0 min-w-0" style={first?.style}>
				{cover}
			</div>
			{tiles.items.length > 0 && (
				<Others
					{...tiles}
					className="contents"
					placeOf={(at) => rest[at] ?? { shape: "line" }}
				/>
			)}
		</div>
	);
}

/**
 * A story in the lead and the rest; the one picked and the main one swap
 * places. A decision leads until a story is picked.
 */
export function FrontPage({
	items,
	story,
	onStory,
	openerOf,
	decision,
	promises,
	team,
	children,
}: {
	items: readonly NewsItem[];
	/** The one picked, if any. */
	story: string | undefined;
	onStory: (id: string | undefined) => void;
	openerOf: ReturnType<typeof useStoryLinks>["openerOf"];
	decision: ReturnType<typeof useNewsDecision>;
	/** What the user has pending, under the lead or, with a decision, aside. */
	promises: readonly OpenPromise[];
	/** The user's club, if they have one. */
	team: string | undefined;
	/** What takes their place without any. */
	children: ReactNode;
}) {
	const text = useNewsText(useCast());
	const { lead, others } = placed(items, story, decision !== null);
	const tiles: Tiles = {
		...{ items: others, text },
		onPick: ({ id }) => onStory(id),
	};
	const cover = lead ? (
		<Cover
			item={lead}
			text={text}
			isAlone={!others.length && !decision}
			onOpen={openerOf(lead.link)}
		/>
	) : (
		children
	);
	const pending = team !== undefined && promises.length > 0 && (
		<Promises
			promises={promises}
			team={team}
			isNarrow={!lead && decision !== null}
		/>
	);
	if (decision && !lead)
		return <Asked {...tiles} card={decision.card} pending={pending} />;
	if (!decision && !pending) return <Mosaic {...tiles} cover={cover} />;
	return (
		<Columns
			main={
				<>
					{cover}
					{pending}
				</>
			}
			aside={
				(others.length > 0 || decision) && (
					<>
						{decision && (
							<DecisionTile
								question={decision.question}
								onPick={() => onStory(undefined)}
							/>
						)}
						<Aside {...tiles} shape={others.length > 3 ? "line" : "side"} />
					</>
				)
			}
			className="grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"
		/>
	);
}

/** With more than these, next to a decision there is only room for headlines. */
const LINES = { alone: 6, overPromises: 2 };
function besideDecision(count: number, hasPromises: boolean): TileShape {
	if (count > (hasPromises ? LINES.overPromises : LINES.alone)) return "brief";
	return count > 2 || hasPromises ? "line" : "low";
}

/** The decision, which needs more room than a story, and the news next to it. */
const Asked = ({
	card,
	pending,
	...tiles
}: Tiles & { card: ReactNode; pending: ReactNode }) => (
	<Columns
		main={card}
		aside={
			(tiles.items.length > 0 || pending) && (
				<>
					<Aside
						{...tiles}
						shape={besideDecision(tiles.items.length, Boolean(pending))}
					/>
					{pending}
				</>
			)
		}
		className="grid-cols-[minmax(0,2.74fr)_minmax(0,1fr)]"
	/>
);

/** What leads and, if there is anything else, the rest next to it. */
const Columns = ({
	main,
	aside,
	className,
}: {
	main: ReactNode;
	aside: ReactNode;
	/** The width of both. */
	className: string;
}) => (
	<div
		className={cn(
			"grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-2",
			aside && className,
			UNIT,
		)}
	>
		<div className="flex min-h-0 min-w-0 flex-col gap-3 [&>article]:flex-1">
			{main}
		</div>
		{aside && (
			<div className="flex min-h-0 min-w-0 flex-col gap-2">{aside}</div>
		)}
	</div>
);

/** What the rows of a column have at least; past that, they are scrolled. */
const ROWS: Partial<Record<TileShape, string>> = {
	line: "scroll-edge-[16px] auto-rows-[minmax(calc(62*var(--u)),1fr)]",
	brief: "scroll-edge-[16px] auto-rows-[minmax(min-content,1fr)]",
};

/** One over the other: with more than a few, without their picture. */
const Aside = ({ shape, ...tiles }: Tiles & { shape: TileShape }) =>
	tiles.items.length > 0 && (
		<Others
			{...tiles}
			className={cn("grid min-h-0 flex-1 gap-2", ROWS[shape] ?? "auto-rows-fr")}
			placeOf={() => ({ shape })}
		/>
	);
