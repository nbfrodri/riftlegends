import type { CareerOverview } from "@rift-legends/contracts";
import { useNavigate } from "@tanstack/react-router";
import {
	type ReactNode,
	type RefObject,
	useMemo,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import type { SeasonOverview } from "../competition/season";
import { CoreErrorMessage } from "../core";
import { SeriesContentProvider, useSeriesContentError } from "../draft/session";
import { useCareerEntered } from "./career-entry";
import { useCareerSession } from "./career-session";
import { useHomeAlerts } from "./home/alert-sources";
import { AlertList } from "./home/alerts";
import { Board } from "./home/board";
import { CalledPlayer } from "./home/called-player";
import { useDevelopmentReport } from "./home/development-report";
import { EventCard } from "./home/event-card";
import { EventStage } from "./home/event-stage";
import { HomeBracket } from "./home/home-bracket";
import { type HomeData, useHomeData } from "./home/home-data";
import { Standings } from "./home/home-standings";
import { NextSeries } from "./home/next-series";
import type { PlayerCall } from "./home/player-alerts";
import { RankingCard } from "./home/ranking-card";
import { SeasonOver } from "./home/season-over";
import { castOf } from "./news/news-data";
import { NoClubHome } from "./no-club-home";

// The career's home (plan 14, I2 and I3): the match leads, then what waits for
// an answer, the board, the standings around the team and the world ranking,
// without page scroll. Once the season is over, its summary takes the next
// series' place (A4).

/** The career's session, already loaded by «Abrir» or «Continuar» (L3, L4). */
interface CareerSearch {
	session: number;
}

/** A session id, or nothing: the career route then goes back to the menu. */
export const parseCareerSearch = (
	search: Record<string, unknown>,
): Partial<CareerSearch> =>
	Number.isSafeInteger(search.session) && (search.session as number) > 0
		? { session: search.session as number }
		: {};

export function CareerHome() {
	const { t } = useTranslation();
	const session = useCareerSession()?.session;
	const heading = useRef<HTMLHeadingElement>(null);
	// The content's error shows instead of the home (#1490).
	useCareerEntered(!!useSeriesContentError(session ?? 0));
	return (
		<section className="flex h-full min-h-0 flex-col gap-[clamp(10px,1.9vh,24px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(12px,2vh,24px)]">
			<h1 ref={heading} tabIndex={-1} className="sr-only">
				{t("shell.nav.home")}
			</h1>
			{session !== undefined && (
				<SeriesContentProvider sessionId={session}>
					<Home session={session} heading={heading} />
				</SeriesContentProvider>
			)}
		</section>
	);
}

function Home({
	session,
	heading,
}: {
	session: number;
	heading: RefObject<HTMLHeadingElement | null>;
}) {
	const data = useHomeData(session);
	const { home, season, error } = data;
	// The loading screen goes once the home is whole (#1490).
	useCareerEntered(!!error || data.ready, heading);
	if (error) return <CoreErrorMessage error={error} />;
	if (!season || !home) return null;
	return (
		<HomeOf
			session={session}
			home={home}
			season={season}
			data={data}
			heading={heading}
		/>
	);
}

interface HomeProps {
	session: number;
	home: CareerOverview;
	season: SeasonOverview;
	data: HomeData;
}

function HomeOf({
	heading,
	...props
}: HomeProps & { heading: RefObject<HTMLHeadingElement | null> }) {
	const { session, home, season, data } = props;
	const { offers, news, mail, trajectory, teamName, content } = data;
	const [call, setCall] = useState<PlayerCall | null>(null);
	const { nameOf } = useMemo(() => castOf(content), [content]);
	const alerts = useHomeAlerts({
		session,
		home,
		mail: mail.data ?? [],
		news: news.data ?? [],
		weekly: data.weekly.data,
		question: data.decision.data,
		content,
		teamName,
		nameOf,
		openPlayer: setCall,
	});
	const development = useDevelopmentReport(home, content, setCall);
	const shown = [
		// The fourth at the latest, as the list shows four.
		...alerts.slice(0, 3),
		...development.alerts,
		...alerts.slice(3),
	];
	const list = (
		<>
			<AlertList alerts={shown} />
			{development.report}
			{call && content && (
				<CalledPlayer
					session={session}
					content={content}
					call={call}
					view={call.view ?? "contract"}
					fallback={heading}
					onClose={() => setCall(null)}
				/>
			)}
		</>
	);
	if (!home.sacked)
		return (
			<ClubHome {...props} roomy={!shown.length}>
				{list}
			</ClubHome>
		);
	return (
		trajectory.data && (
			<NoClubHome
				home={home}
				sacked={home.sacked}
				offers={offers.data ?? []}
				trajectory={trajectory.data}
				season={season}
				teamName={teamName}
			>
				{list}
			</NoClubHome>
		)
	);
}

/** The home of a user with a club: its series, its board and its league. */
function ClubHome({
	session,
	home,
	season,
	data,
	roomy,
	children,
}: HomeProps & {
	/** No alerts take room from the match. */
	roomy: boolean;
	/** The alerts, between the match and the rest. */
	children: ReactNode;
}) {
	const navigate = useNavigate();
	const size = roomy ? "roomy" : "tight";
	const { standings, ranking, mine, rival, teamName } = data;
	const openTeam = (team: string) =>
		void navigate({ to: "/carrera/equipo/$team", params: { team } });
	const event = data.event.data;
	const openEvent = () =>
		event &&
		void navigate({
			to: "/carrera/competicion/$competition",
			params: { competition: event.competition },
			search: {
				stage: event.row.stage,
				view: event.table.isTable ? "standings" : "bracket",
			},
		});
	return (
		<>
			{data.event.error && <CoreErrorMessage error={data.event.error} />}
			{event ? (
				<EventCard
					event={event}
					home={home}
					season={season}
					size={size}
					teamName={teamName}
					onOpenTeam={openTeam}
					onOpenEvent={openEvent}
				/>
			) : home.day === null ? (
				<SeasonOver
					home={home}
					season={season}
					size={size}
					teamName={teamName}
				/>
			) : (
				<NextSeries
					home={home}
					season={season}
					table={data.table}
					places={data.places}
					mine={mine}
					rival={rival}
					back={data.event.back}
					size={size}
					teamName={teamName}
					onOpen={openTeam}
				/>
			)}
			{children}
			<div className="grid flex-[1_0_auto] grid-cols-[minmax(0,1.92fr)_minmax(0,1.055fr)_minmax(0,1fr)] gap-x-[clamp(12px,1.1vw,28px)]">
				<Board session={session} home={home} roomy={roomy} />
				{event ? (
					<EventStage
						event={event}
						year={home.year}
						teamName={teamName}
						onOpenTeam={openTeam}
						onOpenEvent={openEvent}
					/>
				) : data.bracket.phase ? (
					<HomeBracket
						read={data.bracket}
						season={season}
						team={home.team}
						teamName={teamName}
					/>
				) : (
					<Standings
						standings={standings}
						home={home}
						season={season}
						league={mine.data?.team.league}
						teamName={teamName}
						onOpen={openTeam}
					/>
				)}
				{ranking.error ? (
					<CoreErrorMessage error={ranking.error} />
				) : (
					ranking.data && (
						<RankingCard
							rows={ranking.data.rows}
							teamName={teamName}
							mine={home.team}
							open={() => void navigate({ to: "/carrera/ranking" })}
						/>
					)
				)}
			</div>
		</>
	);
}
