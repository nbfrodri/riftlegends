import type {
	CareerNews,
	NewsItem,
	NewsWeekRef,
} from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import {
	Select,
	SelectTrigger,
	SelectValue,
} from "@rift-legends/ui-kit/components/select";
import { Globe, Shield } from "lucide-react";
import { type ReactNode, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import { useActiveSeason } from "../../competition/active-season";
import { useContentDatabase } from "../../competition/season";
import { CoreErrorMessage } from "../../core";
import { SeriesContentProvider } from "../../draft/session";
import { TeamCrest } from "../../draft/team-crest";
import { PlainOptions } from "../../plain-options";
import { useCareerSession } from "../career-session";
import {
	CastProvider,
	castOf,
	useCast,
	useNews,
	useNewsSeason,
	useNewsText,
} from "./news-data";
import { SeasonLine, weekLabel } from "./season-line";
import { useSeenNews } from "./seen";
import { Lead, NoNews, type Nothing, Others } from "./stories";
import { useStoryLinks } from "./story-links";

// Carrera > Noticias (plan 22, U2; #2044, design D): the news of a week, a big
// one and the rest next to it, with the season above to go to any other week.

const ABOUT = ["mine", "league"] as const;
type About = (typeof ABOUT)[number];

/** Where in the news: without a week, the last one; without a story, its main one. */
export interface NewsSearch {
	readonly year?: number | undefined;
	readonly week?: number | undefined;
	/** Only of the user's club or league. */
	readonly about?: About | undefined;
	/** The item that leads. */
	readonly story?: string | undefined;
}

const count = (value: unknown) =>
	Number.isSafeInteger(value) && (value as number) >= 0
		? (value as number)
		: undefined;

export const parseNewsSearch = (
	search: Record<string, unknown>,
): NewsSearch => ({
	year: count(search.year),
	week: count(search.week),
	about: ABOUT.find((about) => about === search.about),
	story: typeof search.story === "string" ? search.story : undefined,
});

interface Place {
	readonly search: NewsSearch;
	readonly onSearch: (search: NewsSearch) => void;
}

export function NewsScreen(place: Place) {
	const { t } = useTranslation();
	const session = useCareerSession()?.session;
	return (
		<section className="flex h-full min-h-0 flex-col gap-[clamp(10px,1.6vh,20px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(12px,2vh,24px)]">
			{session === undefined ? (
				<h1 className="sr-only">{t("shell.nav.news")}</h1>
			) : (
				<SeriesContentProvider sessionId={session}>
					<News session={session} {...place} />
				</SeriesContentProvider>
			)}
		</section>
	);
}

function News({ session, search, onSearch }: Place & { session: number }) {
	const { t } = useTranslation();
	const { mine } = useActiveSeason();
	const { year, week, about, story } = search;
	const at =
		year === undefined || week === undefined ? undefined : { year, week };
	const last = useNews(session);
	const news = useNews(session, at);
	const database = useContentDatabase(session);
	const cast = useMemo(() => castOf(database.data), [database.data]);
	const links = useStoryLinks(session, database.data);
	const { markSeen } = useSeenNews(session);
	const latest = last.data ?? undefined;
	const shown = news.data;
	useEffect(() => {
		// The season may move on while an older week is read.
		if (shown && isSame(shown, latest)) markSeen(shown);
	}, [shown, latest, markSeen]);
	const error = last.error ?? news.error ?? database.error;
	const isReady = news.data !== undefined && database.data !== undefined;

	const items = (news.data?.items ?? []).filter(isAbout(about));
	return (
		<CastProvider value={cast}>
			<header className="flex shrink-0 items-center gap-[clamp(14px,1.6vw,32px)]">
				<div className="shrink-0">
					<h1 className="font-bold font-display text-[clamp(24px,2.1vw,40px)] uppercase leading-none tracking-heading">
						{t("shell.nav.news")}
					</h1>
					<p className="mt-1 text-[13px] text-muted leading-none">
						{t("career.news.scope")}
					</p>
				</div>
				{latest && (
					<Weeks
						session={session}
						weeks={latest.weeks}
						at={at ?? latest}
						onWeek={(next) =>
							onSearch({ about, ...(isSame(next, latest) ? {} : next) })
						}
					/>
				)}
				<Filters
					about={about}
					team={mine}
					onAbout={(next) => onSearch({ year, week, about: next })}
				/>
			</header>
			{error && <CoreErrorMessage error={error} />}
			{!error && !isReady && <p role="status">{t("draft.loading")}</p>}
			{!error && isReady && (
				<Stories
					items={items}
					story={story}
					onStory={(id) => onSearch({ year, week, about, story: id })}
					openerOf={links.openerOf}
				>
					<NoNews why={whyNothing(news.data, about)} team={mine} />
				</Stories>
			)}
			{links.card}
		</CastProvider>
	);
}

/** A story in the lead and the rest; the one picked and the main one swap places. */
function Stories({
	items,
	story,
	onStory,
	openerOf,
	children,
}: {
	items: readonly NewsItem[];
	/** The one picked, if any. */
	story: string | undefined;
	onStory: (id: string) => void;
	openerOf: ReturnType<typeof useStoryLinks>["openerOf"];
	/** What takes their place without any. */
	children: ReactNode;
}) {
	const text = useNewsText(useCast());
	const [main, ...rest] = items;
	const lead = rest.find(({ id }) => id === story) ?? main;
	const others = rest.flatMap((item) => (item === lead ? (main ?? []) : item));
	return (
		<div
			className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-3"
			style={{
				gridTemplateColumns: others.length
					? "minmax(0,1.36fr) minmax(0,1fr)"
					: "minmax(0,1fr)",
			}}
		>
			{lead ? (
				<Lead item={lead} text={text} onOpen={openerOf(lead.link)} />
			) : (
				children
			)}
			{others.length > 0 && (
				<Others items={others} text={text} onPick={({ id }) => onStory(id)} />
			)}
		</div>
	);
}

/** The news of everyone, or only those of the user's club or league. */
function Filters({
	about,
	team,
	onAbout,
}: {
	about: About | undefined;
	/** The user's club, if they have one. */
	team: string | undefined;
	onAbout: (about: About | undefined) => void;
}) {
	const { t } = useTranslation();
	const cast = useCast();
	const league = team === undefined ? undefined : cast.leagueOf(team);
	return (
		<SegmentedControl<About | "all">
			label={t("career.news.which")}
			value={about ?? "all"}
			onChange={(next) => onAbout(next === "all" ? undefined : next)}
			className="ml-auto shrink-0 whitespace-nowrap text-[13px]"
			options={[
				{
					value: "mine",
					label: t("career.news.mine"),
					icon:
						team === undefined ? (
							<Shield className="size-4" />
						) : (
							<TeamCrest
								id={team}
								name={cast.teamName(team)}
								className="h-4 w-5"
							/>
						),
				},
				{
					value: "league",
					label: t("career.news.league"),
					icon: <LeagueLogo id={league ?? ""} name="" />,
				},
				{
					value: "all",
					label: t("career.news.all"),
					icon: <Globe className="size-4" />,
				},
			]}
		/>
	);
}

const isSame = (one: NewsWeekRef, other: NewsWeekRef | undefined) =>
	one.year === other?.year && one.week === other.week;

const isAbout =
	(about: About | undefined) =>
	({ closeness }: NewsItem) =>
		about === undefined ||
		closeness === "own" ||
		(about === "league" && closeness === "league");

/** The first week of a career has nothing yet, and says what will come. */
function whyNothing(
	news: CareerNews | null,
	about: About | undefined,
): Nothing {
	if (!news || (!news.items.length && isSame(news, news.weeks[0])))
		return "first";
	return about && news.items.length ? about : "week";
}

/** The season of the week on show, its name and the other seasons. */
function Weeks({
	session,
	weeks,
	at,
	onWeek,
}: {
	session: number;
	/** All that are over, the last one at the end. */
	weeks: readonly NewsWeekRef[];
	/** The chosen one, whose news may still be on their way. */
	at: NewsWeekRef;
	onWeek: (week: NewsWeekRef) => void;
}) {
	const { t, i18n } = useTranslation();
	const { data: season } = useNewsSeason(session, at.year);
	const years = [...new Set(weeks.map(({ year }) => year))]
		.reverse()
		.map((year) => ({ value: String(year), label: String(year) }));
	const chosen = season?.weeks.find((one) => one.week === at.week);
	return (
		<>
			{years.length > 1 && (
				<Select
					items={years}
					value={String(at.year)}
					onValueChange={(year) => {
						const last = weeks
							.filter((one) => String(one.year) === year)
							.at(-1);
						if (last) onWeek(last);
					}}
				>
					<SelectTrigger
						aria-label={t("career.home.season")}
						className="shrink-0"
					>
						<SelectValue />
					</SelectTrigger>
					<PlainOptions items={years} />
				</Select>
			)}
			{season && (
				<SeasonLine
					season={season}
					week={at.week}
					onWeek={(next) => onWeek({ year: season.year, week: next })}
				/>
			)}
			{season && chosen && (
				<b className="shrink-0 whitespace-nowrap text-[clamp(15px,1.25vw,20px)]">
					{weekLabel(t, i18n.language, { ...chosen, year: season.year })}
				</b>
			)}
		</>
	);
}
