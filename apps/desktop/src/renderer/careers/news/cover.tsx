import type { CareerNews, NewsItem } from "@rift-legends/contracts";
import { returnText } from "@rift-legends/i18n";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";
import { CompetitionLogo } from "../../competition/competition-logo";
import { competitionName } from "../../competition/names";
import { dayText } from "../../market/window-text";
import { ClubCover, CoverArt } from "./cover-art";
import { display } from "./drawing-parts";
import { type StoryKey, TONES, type Tone, toneOf } from "./kinds";
import { type NewsText, useStoryKey } from "./news-data";
import { RunChain } from "./run-chain";
import { StillIn } from "./still-in";

// The main story of the news (plan 22; #2255): who it is about over the colour
// of their club and, under them, a band of the colour of its kind with the one
// figure it is known by.

/** Longer than this, a figure is smaller to leave room for the headline. */
const LONG = 7;
/** And longer than this, a headline. */
const LONG_TITLE = 42;

function Front({
	art,
	tone,
	mark,
	title,
	detail,
	figure = null,
	competition,
	isAlone,
	onOpen,
	openLabel,
	children,
}: {
	art: ReactNode;
	tone: Tone;
	mark: StoryKey | null;
	title: string;
	detail: string | null;
	figure?: NewsItem["figure"];
	competition: string | undefined;
	/** The only story in the page, which has all of it. */
	isAlone: boolean;
	onOpen?: ((trigger: HTMLElement) => void) | undefined;
	openLabel?: string | undefined;
	/** Next to the headline, over the band. */
	children?: ReactNode;
}) {
	const opener = useRef<HTMLButtonElement>(null);
	const open = () => opener.current && onOpen?.(opener.current);
	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: its button is the keyboard path; the click on the rest only widens the pointer target and leaves the crests their tooltips.
		<article
			data-testid="news-lead"
			onClick={onOpen && open}
			className={cn(
				"relative isolate flex min-h-0 min-w-0 flex-col bg-panel",
				onOpen &&
					"press cursor-pointer hover:ring-2 hover:ring-text/70 has-[button:focus-visible]:outline-2 has-[button:focus-visible]:outline-action has-[button:focus-visible]:outline-offset-2",
			)}
		>
			<div className="relative min-h-0 flex-1 overflow-hidden [container-type:size]">
				{art}
			</div>
			<div
				className={cn(
					"shrink-0 text-on-action [container-type:inline-size]",
					TONES[tone],
				)}
			>
				<div
					className={cn(
						"flex items-center",
						isAlone
							? "min-h-[calc(138*var(--u))]"
							: "min-h-[calc(112*var(--u))]",
					)}
				>
					{mark && <Mark {...mark} isAlone={isAlone} />}
					<div
						aria-live="polite"
						className="min-w-0 flex-1 px-[calc(12*var(--u))] py-[calc(10*var(--u))] first:pl-[calc(24*var(--u))]"
					>
						<h2
							className={cn(
								"text-balance font-bold font-display leading-[1.08] tracking-[-0.035em]",
								isAlone
									? "[font-size:calc(32*var(--u))]"
									: title.length > LONG_TITLE
										? "[font-size:clamp(calc(18*var(--u)),3.4cqi,calc(23*var(--u)))]"
										: "[font-size:clamp(calc(20*var(--u)),4.15cqi,calc(27*var(--u)))]",
							)}
						>
							{title}
						</h2>
						{detail && (
							<p className="mt-[calc(6*var(--u))] text-pretty leading-[1.3] [font-size:calc(15.5*var(--u))]">
								{detail}
							</p>
						)}
						<StillIn figure={figure} />
					</div>
					{children}
					{competition !== undefined && (
						<span className="mr-[calc(20*var(--u))] flex shrink-0">
							<CompetitionLogo
								id={competition}
								className="size-[calc(62*var(--u))] opacity-85 brightness-0"
							/>
						</span>
					)}
				</div>
			</div>
			{onOpen && (
				<button
					ref={opener}
					type="button"
					aria-label={openLabel}
					className="absolute inset-0 -z-1 cursor-pointer outline-none"
				/>
			)}
		</article>
	);
}

function Mark({ figure, label, isAlone }: StoryKey & { isAlone: boolean }) {
	const isLong = figure.length > LONG;
	return (
		<span className="grid shrink-0 justify-items-center pr-[calc(8*var(--u))] pl-[calc(20*var(--u))]">
			<span
				className={cn(
					display,
					"tracking-[-0.05em]",
					isAlone
						? isLong
							? "[font-size:calc(60*var(--u))]"
							: "[font-size:calc(96*var(--u))]"
						: isLong
							? "[font-size:clamp(calc(30*var(--u)),6.4cqi,calc(42*var(--u)))]"
							: "[font-size:clamp(calc(44*var(--u)),10.1cqi,calc(66*var(--u)))]",
				)}
			>
				{figure}
			</span>{" "}
			{label && (
				<span className="mt-[calc(3*var(--u))] whitespace-nowrap font-semibold leading-tight [font-size:calc(13*var(--u))]">
					{label}
				</span>
			)}
		</span>
	);
}

export function Cover({
	item,
	text,
	isAlone,
	onOpen,
}: {
	item: NewsItem;
	text: NewsText;
	isAlone: boolean;
	/** Opens what tells more of it; absent if it is no longer there. */
	onOpen: ((trigger: HTMLElement) => void) | undefined;
}) {
	const { t } = useTranslation();
	const { figure, label } = useStoryKey()(item);
	return (
		<Front
			{...text(item)}
			art={<CoverArt item={item} />}
			tone={toneOf(item)}
			// Its headline says what the figure of a streak counts.
			mark={{ figure, label: item.class === "streak" ? null : label }}
			figure={item.figure}
			competition={item.values.competition}
			isAlone={isAlone}
			onOpen={onOpen}
			openLabel={t(`career.news.open.${item.link.to}`)}
		>
			{isAlone && item.figure?.kind === "run" && (
				<span className="mr-[calc(20*var(--u))] flex shrink-0">
					<RunChain
						series={item.figure.series}
						className="[&>span]:w-[calc(66*var(--u))]"
					/>
				</span>
			)}
		</Front>
	);
}

/** Why there is nothing to tell. */
export type Nothing = "first" | "week" | "mine" | "league";

/** What to say then: a week without matches tells when they return. */
function useNothing(why: Nothing, news: CareerNews | null) {
	const { t, i18n } = useTranslation();
	if (why !== "week" || !news?.resumes)
		return {
			title: t(`career.news.none.${why}`),
			detail: t(`career.news.none.${why}.detail`),
			mark: null,
			competition: undefined,
		};
	const { competition, day } = news.resumes;
	const date = dayText(news.year, day, i18n.language);
	const month = new Intl.DateTimeFormat(i18n.language, {
		...{ month: "long", timeZone: "UTC" },
	}).format(new Date(Date.UTC(news.year, 0, 1 + day)));
	return {
		title: t("career.news.none.rest"),
		detail: returnText(t, competition, date, {
			competition: (id) => competitionName(t, id),
		}),
		mark: {
			figure: String(new Date(Date.UTC(news.year, 0, 1 + day)).getUTCDate()),
			label: t("career.news.key.month", { month }),
		},
		competition,
	};
}

/** A week without news still has the user's five. */
export function NoNews({
	why,
	news,
	team,
}: {
	why: Nothing;
	news: CareerNews | null;
	team: string | undefined;
}) {
	return (
		<Front
			{...useNothing(why, news)}
			art={<ClubCover item={null} club={team} isLow />}
			tone="muted"
			isAlone
		/>
	);
}
