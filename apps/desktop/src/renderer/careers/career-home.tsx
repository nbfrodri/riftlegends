import {
	type BoardObjective,
	type CareerOverview,
	CONTRACT_VERSION,
	type StandingsView,
} from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, type RefObject, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import { useActiveSeason } from "../competition/active-season";
import {
	competitionName,
	dayDate,
	stageRowOf,
	stageText,
} from "../competition/names";
import {
	type SeasonOverview,
	useContentDatabase,
	useSeasonOverview,
	useTeamNames,
} from "../competition/season";
import { TeamSeriesList } from "../competition/team/team-series";
import { whereText } from "../competition/team/team-text";
import { CoreErrorMessage, useCoreQuery } from "../core";
import { SeriesContentProvider, useSeriesContentError } from "../draft/session";
import { TeamCrest } from "../draft/team-crest";
import { ScoreText } from "../score-text";
import { EnableSacking, TrustPanel } from "./board-trust";
import { useCareerEntered } from "./career-entry";
import { useCareerSession } from "./career-session";
import { CopyFailedNotice } from "./copy-failed-notice";
import { useFinances } from "./finances";
import { FinancesPanel } from "./finances-panel";
import { ManagerNews, useManagerNews } from "./manager-news";
import { OpenMeetingButton } from "./meeting-button";
import { NoClubHome } from "./no-club-home";
import { ObjectiveLogos } from "./objective-logos";
import { capitalize, objectiveGoal, objectiveScope } from "./objective-text";
import { OffersNotice, useOffers, useOpenOffers } from "./offers";
import { box, Panel } from "./panel";
import { RequestsNotice } from "./requests-notice";
import { useTrajectory } from "./trajectory";
import { RankingCard, useRanking } from "./world-ranking";

// The career's home (plan 14, I2 and I3): the next series, the board's
// objectives, the latest series and the standings around the team, without
// page scroll. Once the season is over, its summary takes the next series'
// place (A4). A monthly copy that failed is told next to the title (#1367).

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

const careerFact = (fact: CoreFact) =>
	fact.type.startsWith("career.") || fact.type.startsWith("competition.");

const page =
	"flex h-full min-h-0 flex-col gap-[clamp(10px,1.6vh,20px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]";

export function CareerHome() {
	const { t } = useTranslation();
	const session = useCareerSession()?.session;
	const heading = useRef<HTMLHeadingElement>(null);
	// The content's error shows instead of the home (#1490).
	useCareerEntered(!!useSeriesContentError(session ?? 0));
	return (
		<section className={page}>
			<div className="flex items-start justify-between gap-4">
				<h1
					ref={heading}
					tabIndex={-1}
					className="outline-none font-bold font-display text-[clamp(29px,2.5vw,48px)] uppercase leading-none tracking-heading"
				>
					{t("shell.nav.home")}
				</h1>
				{session !== undefined && (
					<div className="flex min-w-0 items-start justify-end gap-3">
						<CopyFailedNotice session={session} />
						<PlayerRequests session={session} />
						<ManagerNews session={session} />
						<ClubOffers session={session} />
					</div>
				)}
			</div>
			{session !== undefined && (
				<SeriesContentProvider sessionId={session}>
					<Home session={session} heading={heading} />
				</SeriesContentProvider>
			)}
		</section>
	);
}

/** The offers a user with a club can take or leave (C6). */
function ClubOffers({ session }: { session: number }) {
	const count = useOffers(session).data?.length ?? 0;
	const { mine } = useActiveSeason();
	return count > 0 && mine ? <OffersNotice count={count} /> : null;
}

/** What the players of the user's club ask for (plan 17, R1 to R3). */
function PlayerRequests({ session }: { session: number }) {
	const home = useCareerOverview(session).data;
	return home ? (
		<RequestsNotice requests={home.requests ?? []} year={home.year} />
	) : null;
}

const useCareerOverview = (session: number) =>
	useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.overview",
			sessionId: session,
			params: {},
		},
		{ affectedBy: careerFact },
	);

/** What the board thinks of the user, or the control that lets it act. */
function BoardStanding({ home }: { home: CareerOverview }) {
	const { data: season } = useActiveSeason();
	const idle = useOpenOffers() !== null;
	if (home.board) return <TrustPanel board={home.board} />;
	return home.canEnableSacking && season ? (
		<EnableSacking season={season} busy={!idle} />
	) : null;
}

type Objective = CareerOverview["objectives"][number];
type Where = (series: { competition: string; stage: string }) => string;

function Home({
	session,
	heading,
}: {
	session: number;
	heading: RefObject<HTMLHeadingElement | null>;
}) {
	const overview = useSeasonOverview(session);
	const teamName = useTeamNames(session);
	const names = useContentDatabase(session);
	const career = useCareerOverview(session);
	const season = overview.data;
	const home = career.data;
	const ranking = useRanking(session, 5);
	const sacked = home?.sacked;
	const offers = useOffers(session);
	const news = useManagerNews(session);
	const finances = useFinances(session);
	const trajectory = useTrajectory(session, sacked !== undefined);
	const standings = useHomeStandings(
		session,
		sacked ? undefined : (home ?? undefined),
		season,
	);
	const error =
		career.error ?? overview.error ?? offers.error ?? trajectory.error;
	// Everything the home paints has arrived: the loading screen goes (#1490).
	useCareerEntered(
		!!error ||
			(!!season &&
				!!home &&
				!ranking.isPending &&
				!names.isPending &&
				!standings.isPending &&
				!offers.isPending &&
				!news.isPending &&
				!finances.isPending &&
				!(sacked && trajectory.isPending)),
		heading,
	);
	if (error) return <CoreErrorMessage error={error} />;
	if (!season || !home) return null;
	if (sacked)
		return (
			trajectory.data && (
				<NoClubHome
					home={home}
					sacked={sacked}
					offers={offers.data ?? []}
					trajectory={trajectory.data}
					season={season}
					teamName={teamName}
				/>
			)
		);
	return (
		<ClubHome
			session={session}
			home={home}
			season={season}
			ranking={ranking}
			standings={standings}
			teamName={teamName}
		/>
	);
}

/** The home of a user with a club: its series, its board and its league. */
function ClubHome({
	session,
	home,
	season,
	ranking,
	standings,
	teamName,
}: {
	session: number;
	home: CareerOverview;
	season: SeasonOverview;
	ranking: ReturnType<typeof useRanking>;
	standings: ReturnType<typeof useHomeStandings>;
	teamName: (id: string) => string;
}) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const where: Where = (series) => whereText(t, season, series);
	const openTeam = (team: string) =>
		void navigate({ to: "/carrera/equipo/$team", params: { team } });

	return (
		<div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] gap-x-[clamp(12px,1.4vw,24px)] gap-y-[clamp(12px,2vh,24px)]">
			<div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-x-[clamp(12px,1.4vw,24px)]">
				<div className="flex min-w-0 flex-col gap-[clamp(10px,1.6vh,20px)]">
					{home.day === null ? (
						<SeasonOver home={home} />
					) : (
						<NextSeries
							home={home}
							where={where}
							teamName={teamName}
							onOpen={openTeam}
						/>
					)}
					<div className="flex gap-x-[clamp(12px,1.4vw,24px)] *:first:min-w-0 *:first:flex-1">
						<BoardStanding home={home} />
						<FinancesPanel session={session} />
					</div>
				</div>
				<Objectives objectives={home.objectives}>
					<OpenMeetingButton session={session} />
				</Objectives>
			</div>
			<div className="grid min-h-0 grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_minmax(0,1fr)] gap-x-[clamp(12px,1.4vw,24px)]">
				{home.recent.length ? (
					<TeamSeriesList
						label={t("career.home.recent")}
						series={home.recent}
						year={home.year}
						where={where}
						reserveBar={false}
						onOpen={(series) =>
							void navigate({
								to: "/carrera/serie/$series",
								params: { series },
							})
						}
					/>
				) : (
					<Panel title={t("career.home.recent")}>
						<p className="text-muted">{t("career.home.noRecent")}</p>
					</Panel>
				)}
				<Standings
					standings={standings}
					home={home}
					season={season}
					teamName={teamName}
					onOpen={openTeam}
				/>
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
		</div>
	);
}

/** The next series; a click opens the rival's page (I2). */
function NextSeries({
	home,
	where,
	teamName,
	onOpen,
}: {
	home: CareerOverview;
	where: Where;
	teamName: (id: string) => string;
	onOpen: (team: string) => void;
}) {
	const { t, i18n } = useTranslation();
	const { next, team } = home;
	if (!next)
		return (
			<Panel title={t("career.home.next")}>
				<p className="text-muted">{t("career.home.noNext")}</p>
			</Panel>
		);
	const { opponent } = next;
	const date = dayDate(home.year, next.day, i18n.language);
	const mine = teamName(team);
	const rival = opponent ? teamName(opponent) : t("career.home.tbd");
	const place = [
		where(next),
		next.bestOf && t("competition.bracket.bestOf", { n: next.bestOf }),
	]
		.filter(Boolean)
		.join(", ");
	const side = (id: string | null, name: string) => (
		<span className="flex min-w-0 items-center gap-2.5">
			{id && (
				<TeamCrest
					id={id}
					name={name}
					className="h-[clamp(30px,3.6vh,40px)] w-[clamp(40px,4.8vh,54px)] shrink-0"
				/>
			)}
			<span className="truncate font-bold font-display text-[clamp(18px,1.6vw,26px)] leading-tight tracking-[-0.03em]">
				{name}
			</span>
		</span>
	);
	const body = (
		<>
			<span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
				{side(team, mine)}
				<span className="text-muted">{t("career.home.versus")}</span>
				{side(opponent, rival)}
			</span>
			<span className="block truncate text-[14px] text-muted">{place}</span>
			<span className="flex gap-3 text-[14px] tabular-nums">
				<span>{date}</span>
				{home.day === next.day && (
					<b className="font-semibold text-action">{t("career.home.today")}</b>
				)}
			</span>
		</>
	);
	return (
		<Panel title={t("career.home.next")}>
			{opponent ? (
				<button
					type="button"
					aria-label={t("career.home.nextLabel", {
						a: mine,
						b: rival,
						where: place,
						date,
					})}
					onClick={() => onOpen(opponent)}
					className={cn(
						box,
						"press grid cursor-pointer gap-2 text-left outline-offset-2 hover:bg-surface focus-visible:outline-2 focus-visible:outline-action",
					)}
				>
					{body}
				</button>
			) : (
				<div className={cn(box, "grid gap-2")}>{body}</div>
			)}
		</Panel>
	);
}

/** The final stop (A4): the season is over and how the board's goals went. */
function SeasonOver({ home }: { home: CareerOverview }) {
	const { t } = useTranslation();
	const met = home.objectives.filter(({ status }) => status === "met").length;
	return (
		<Panel title={t("career.home.summary")}>
			<div className={cn(box, "grid gap-1.5")}>
				<h3 className="font-bold font-display text-[clamp(18px,1.6vw,26px)] leading-tight tracking-[-0.03em]">
					{t("career.home.over", { year: home.year })}
				</h3>
				{home.objectives.length > 0 && (
					<p className="text-[14px]">
						{t("career.home.overSummary", {
							met,
							total: home.objectives.length,
						})}
					</p>
				)}
			</div>
		</Panel>
	);
}

/** The board's objectives, each with its state in words (I1). */
function Objectives({
	objectives,
	children,
}: {
	objectives: readonly Objective[];
	children: ReactNode;
}) {
	const { t, i18n } = useTranslation();
	const goal = (objective: BoardObjective) =>
		capitalize(objectiveGoal(t, i18n.language, objective));
	const scope = (objective: BoardObjective) =>
		objective.kind === "qualify"
			? t("career.home.season")
			: objectiveScope(t, objective);
	const detail = (objective: Objective) => {
		if (objective.status === "pending") return null;
		if (objective.kind === "placement")
			return objective.placement
				? t("career.home.placement", { n: objective.placement })
				: null;
		return objective.qualified
			? t("career.home.qualified", {
					event: competitionName(t, objective.qualified),
				})
			: null;
	};
	if (!objectives.length)
		return (
			<Panel title={t("career.home.objectives")}>
				<p className="text-muted">{t("career.objectives.none")}</p>
			</Panel>
		);
	return (
		<Panel title={t("career.home.objectives")}>
			<ul className="grid content-start bg-panel">
				{objectives.map((objective) => {
					const more = detail(objective);
					return (
						<li
							key={objective.id}
							className="flex items-center justify-between gap-3 border-canvas border-b px-3 py-[clamp(7px,1.3vh,12px)] text-[14px] last:border-b-0"
						>
							<span className="flex min-w-0 items-center gap-2.5">
								<ObjectiveLogos objective={objective} />
								<span className="min-w-0 leading-tight">
									<span className="block font-semibold">{goal(objective)}</span>
									<span className="block text-[12px] text-muted">
										{scope(objective)}
									</span>
									{objective.inherited && objective.status !== "met" && (
										<span className="block text-[12px] text-muted">
											{t("career.objectives.inherited")}
										</span>
									)}
								</span>
							</span>
							<span className="shrink-0 text-right leading-tight">
								<span
									className={cn(
										"block font-semibold",
										objective.status === "met" && "text-good",
										objective.status === "missed" && "text-bad",
										objective.status === "pending" && "text-muted",
									)}
								>
									{t(`career.home.status.${objective.status}`)}
								</span>
								{more && (
									<span className="block text-[12px] text-muted">{more}</span>
								)}
							</span>
						</li>
					);
				})}
			</ul>
			{children}
		</Panel>
	);
}

/** Stages played as a table: a bracket has none. */
const TABLES = new Set(["roundRobin", "groups", "swiss"]);
const SHOWN = 5;

/**
 * The stage whose table Inicio shows: the next series' or, failing that, the
 * latest one played as a table.
 */
function tableStage(home: CareerOverview, season: SeasonOverview) {
	const candidates = [...(home.next ? [home.next] : []), ...home.recent];
	return candidates.find((series) => {
		const stage = season.competitions
			.find(({ id }) => id === series.competition)
			?.stages.find(({ stage }) => stage === series.stage);
		return stage && TABLES.has(stage.play);
	});
}

/** The rows of the team's table, `SHOWN` of them around its place. */
function around(standings: StandingsView, team: string) {
	const tables = standings.groups
		? [standings.groups.winner.rows, standings.groups.loser.rows]
		: [standings.rows];
	const rows = tables.find((table) => table.some((row) => row.team === team));
	if (!rows) return [];
	const index = rows.findIndex((row) => row.team === team);
	const start = Math.max(
		0,
		Math.min(index - Math.floor(SHOWN / 2), rows.length - SHOWN),
	);
	return rows.slice(start, start + SHOWN);
}

/** The standings of the team's stage, cut around its place (I1). */
/**
 * The standings of the team's stage, if it plays one as a table. Pending
 * only while a table it has is on its way.
 */
function useHomeStandings(
	session: number,
	home: CareerOverview | undefined,
	season: SeasonOverview | undefined,
) {
	const stage = home && season ? tableStage(home, season) : undefined;
	const standings = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "competition.standings",
			sessionId: session,
			params: {
				competition: stage?.competition ?? "",
				stage: stage?.stage ?? "",
			},
		},
		{ affectedBy: careerFact, enabled: stage !== undefined },
	);
	return {
		data: standings.data,
		error: standings.error,
		isPending: stage !== undefined && standings.isPending,
	};
}

function Standings({
	standings,
	home,
	season,
	teamName,
	onOpen,
}: {
	standings: ReturnType<typeof useHomeStandings>;
	home: CareerOverview;
	season: SeasonOverview;
	teamName: (id: string) => string;
	onOpen: (team: string) => void;
}) {
	const { t } = useTranslation();
	const stage = tableStage(home, season);
	const rows = standings.data ? around(standings.data, home.team) : [];
	const empty = !stage || standings.data !== undefined;
	return (
		<Panel
			title={
				<>
					{t("career.home.standings")}
					{stage && " "}
					{stage && (
						<span className="ms-1 font-normal normal-case tracking-normal">
							{`${competitionName(t, stage.competition)}, ${stageText(t, stageRowOf(season, stage))}`}
						</span>
					)}
				</>
			}
		>
			{standings.error && <CoreErrorMessage error={standings.error} />}
			{rows.length ? (
				<table className="w-full table-fixed border-collapse bg-panel text-[14px]">
					<colgroup>
						<col className="w-12" />
						<col />
						<col className="w-20" />
					</colgroup>
					<thead className="sr-only">
						<tr>
							<th scope="col">#</th>
							<th scope="col">{t("competition.standings.column.team")}</th>
							<th scope="col">{t("career.home.record")}</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((row) => {
							const name = teamName(row.team);
							const mine = row.team === home.team;
							return (
								<tr
									key={row.team}
									aria-current={mine ? "true" : undefined}
									className={cn(
										"relative border-canvas border-b hover:bg-surface last:border-b-0",
										mine && "bg-surface font-semibold",
									)}
								>
									<td className="px-3 text-muted tabular-nums">{row.rank}</td>
									<td className="p-0">
										<button
											type="button"
											onClick={() => onOpen(row.team)}
											className="press flex w-full min-w-0 cursor-pointer items-center gap-2 px-1 py-[clamp(6px,1.1vh,10px)] text-left after:absolute after:inset-0"
										>
											<span aria-hidden="true" className="shrink-0">
												<TeamCrest
													id={row.team}
													name={name}
													className="size-5"
												/>
											</span>
											<span className="truncate">{name}</span>
										</button>
									</td>
									<td className="px-3 text-right tabular-nums">
										<ScoreText left={row.seriesWins} right={row.seriesLosses} />
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			) : (
				empty && <p className="text-muted">{t("career.home.noStandings")}</p>
			)}
		</Panel>
	);
}
