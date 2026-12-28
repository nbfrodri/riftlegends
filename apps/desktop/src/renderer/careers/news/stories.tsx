import type { NewsItem } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { Newspaper } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Drawing } from "./drawing";
import { display } from "./drawing-parts";
import { type NewsText, useCast } from "./news-data";
import { Five } from "./people-drawings";

// The stories of a week (plan 22; #2044, design D): the big one, and the rest
// next to it, which take its place when picked.

const Picture = ({
	children,
	className,
}: {
	children: ReactNode;
	className: string;
}) => (
	<span
		className={cn(
			"relative block overflow-hidden bg-surface [container-type:size]",
			className,
		)}
	>
		{children}
	</span>
);

/** A drawing over its headline. */
function Front({
	picture,
	title,
	detail,
	children,
}: {
	picture: ReactNode;
	title: string;
	detail: string | null;
	children?: ReactNode;
}) {
	return (
		<article
			data-testid="news-lead"
			className="flex min-h-0 min-w-0 flex-col bg-panel"
		>
			<Picture className="min-h-0 w-full flex-1">{picture}</Picture>
			<div className="flex shrink-0 items-end gap-5 p-[clamp(16px,1.55vw,30px)]">
				<div aria-live="polite" className="grid min-w-0 flex-1 gap-2">
					<h2
						className={cn(
							display,
							"whitespace-normal [text-wrap:balance] text-[clamp(26px,2.35vw,44px)] leading-[1.12]",
						)}
					>
						{title}
					</h2>
					{detail && (
						<p className="text-[clamp(16px,1.25vw,22px)] text-muted leading-snug">
							{detail}
						</p>
					)}
				</div>
				{children}
			</div>
		</article>
	);
}

export function Lead({
	item,
	text,
	onOpen,
}: {
	item: NewsItem;
	text: NewsText;
	/** Opens what tells more of it; absent if it is no longer there. */
	onOpen: ((trigger: HTMLElement) => void) | undefined;
}) {
	const { t } = useTranslation();
	return (
		<Front {...text(item)} picture={<Drawing item={item} isLarge />}>
			{onOpen && (
				<Button
					variant="secondary"
					onClick={(event) => onOpen(event.currentTarget)}
					className="shrink-0 px-4 py-2 text-[14px]"
				>
					{t(`career.news.open.${item.link.to}`)}
				</Button>
			)}
		</Front>
	);
}

/** Why there is nothing to tell. */
export type Nothing = "first" | "week" | "mine" | "league";

/** A week without news still has the user's five. */
export function NoNews({
	why,
	team,
}: {
	why: Nothing;
	team: string | undefined;
}) {
	const { t } = useTranslation();
	const cast = useCast();
	const players = team === undefined ? [] : cast.lineupOf(team);
	return (
		<Front
			title={t(`career.news.none.${why}`)}
			detail={t(`career.news.none.${why}.detail`)}
			picture={
				players.length > 0 ? (
					<Five players={players} />
				) : (
					<Newspaper
						aria-hidden="true"
						strokeWidth={1.2}
						className="absolute inset-0 m-auto size-[40cqh] text-line"
					/>
				)
			}
		/>
	);
}

/** From this many on, they go in rows and not one over the other. */
const ROWS = 3;
const NARROW_ROWS = 5;

/** The stories that do not lead; `onPick` puts one in the lead. */
export function Others({
	items,
	text,
	isNarrow = false,
	onPick,
}: {
	items: readonly NewsItem[];
	text: NewsText;
	/** Next to a decision, which needs more room than a story. */
	isNarrow?: boolean;
	onPick: (item: NewsItem) => void;
}) {
	const { t } = useTranslation();
	const isRow = items.length >= (isNarrow ? NARROW_ROWS : ROWS);
	return (
		<ul
			aria-label={t("career.news.more")}
			className="grid min-h-0 min-w-0 flex-1 auto-rows-fr gap-2"
		>
			{items.map((item, slot) => {
				const { title, detail } = text(item);
				return (
					// By place: the one that leaves the lead takes the focus of the
					// one that was picked.
					// biome-ignore lint/suspicious/noArrayIndexKey: the place is the key.
					<li key={slot} className="grid min-h-0 min-w-0">
						<button
							type="button"
							onClick={() => onPick(item)}
							className={cn(
								"press flex min-h-0 min-w-0 cursor-pointer overflow-hidden bg-panel text-left hover:bg-surface",
								!isRow && "flex-col",
							)}
						>
							<span
								aria-hidden="true"
								className={
									isRow ? "h-full w-[39%] shrink-0" : "min-h-0 w-full flex-1"
								}
							>
								<Picture className="size-full">
									<Drawing item={item} />
								</Picture>
							</span>
							{isRow ? (
								// A line that does not fit goes to a second column, out of
								// sight, and never cut.
								<span className="flex h-full min-w-0 flex-1 flex-col flex-wrap justify-center overflow-hidden px-4 leading-tight">
									<b className="w-full py-0.5 font-semibold text-[clamp(15px,1.17vw,20px)]">
										{title}
									</b>{" "}
									<span className="w-full py-0.5 text-[clamp(13px,1.02vw,17px)] text-muted">
										{detail}
									</span>
								</span>
							) : (
								<span className="grid w-full shrink-0 gap-1.5 p-[clamp(12px,1.2vw,22px)] leading-tight">
									<b
										className={cn(
											"font-semibold",
											isNarrow
												? "text-[clamp(14px,1.1vw,19px)]"
												: "text-[clamp(18px,1.45vw,26px)]",
										)}
									>
										{title}
									</b>{" "}
									<span
										className={cn(
											"text-muted",
											isNarrow
												? "text-[13px]"
												: "text-[clamp(14px,1.1vw,19px)]",
										)}
									>
										{detail}
									</span>
								</span>
							)}
						</button>
					</li>
				);
			})}
		</ul>
	);
}
