import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../../shared/bridge";
import { LeagueLogo } from "../../assets/league-logo";
import { useCareerSession } from "../../careers/career-session";
import { ClubManager } from "../../careers/club-manager";
import { CoreErrorMessage, useCoreQuery } from "../../core";
import { useStaffCard } from "../../database/staff-dialog";
import { staffProposal } from "../../database/staff-proposals";
import { StaffPosts } from "../../database/team-list";
import { SeriesContentProvider } from "../../draft/session";
import { TeamCrest } from "../../draft/team-crest";
import { useActiveSeason } from "../active-season";
import { BackButton } from "../back-button";
import { useContentDatabase, useSeasonOverview } from "../season";
import { TeamChampions } from "./team-champions";
import { TeamRanking } from "./team-ranking";
import { TeamRoster } from "./team-roster";
import { TeamSeriesList } from "./team-series";
import { TeamSummary } from "./team-summary";
import { type TeamProfile, whereText } from "./team-text";

// `/sandbox/equipo/$team` (plan 31, U8): a team in the current season
// only (decision 5). Header, a line of results, the roster with each player's
// season and the series, newest first; a played series opens read-only.

const page =
	"flex h-full min-h-0 flex-col gap-[clamp(10px,1.6vh,20px)] overflow-y-auto px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]";

type View = "roster" | "staff" | "ranking";

const seasonFact = (fact: CoreFact) => fact.type.startsWith("competition.");

export function TeamScreen({ team }: { team: string }) {
	const season = useActiveSeason();
	return (
		<section className={page}>
			{season.error && <CoreErrorMessage error={season.error} />}
			{season.data && (
				<SeriesContentProvider sessionId={season.data.sessionId}>
					<LoadedTeam sessionId={season.data.sessionId} team={team} />
				</SeriesContentProvider>
			)}
		</section>
	);
}

function LoadedTeam({ sessionId, team }: { sessionId: number; team: string }) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { routes } = useActiveSeason();
	const inCareer = useCareerSession() !== null;
	const [view, setView] = useState<View>("roster");
	const overview = useSeasonOverview(sessionId);
	const profile = useCoreQuery(
		{ v: CONTRACT_VERSION, kind: "team.profile", sessionId, params: { team } },
		{ affectedBy: seasonFact },
	);
	if (profile.error)
		return (
			<>
				<BackButton className="ms-auto" />
				<CoreErrorMessage error={profile.error} />
			</>
		);
	const year = overview.data?.year;
	if (!profile.data || year === undefined) return null;
	const data = profile.data;
	const played = data.series.length > 0;
	const where = (series: { competition: string; stage: string }) =>
		whereText(t, overview.data, series);
	if (view === "ranking")
		return (
			<>
				<Header profile={data} view={view} setView={setView} />
				<TeamRanking sessionId={sessionId} team={team} where={where} />
			</>
		);
	if (view === "staff" && staffProposal())
		return (
			<>
				<Header profile={data} view={view} setView={setView} />
				{inCareer && <ClubManager sessionId={sessionId} team={team} />}
				<TeamStaff sessionId={sessionId} team={team} />
			</>
		);
	return (
		<>
			<Header profile={data} view={view} setView={setView} />
			{inCareer && <ClubManager sessionId={sessionId} team={team} />}
			{played ? (
				<TeamSummary profile={data} />
			) : (
				<p className="text-muted">{t("competition.team.notPlayed")}</p>
			)}
			<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-[clamp(12px,1.4vw,24px)]">
				<div className="flex min-h-0 flex-col gap-[clamp(10px,1.6vh,20px)]">
					{view === "roster" ? (
						<TeamRoster profile={data} sessionId={sessionId} />
					) : (
						<TeamStaff sessionId={sessionId} team={team} />
					)}
					{view === "roster" && data.stats.champions.length > 0 && (
						<TeamChampions champions={data.stats.champions} />
					)}
				</div>
				{played && (
					<TeamSeriesList
						series={data.series}
						year={year}
						where={where}
						onOpen={(series) =>
							void navigate({
								to: routes.series,
								params: { series },
							})
						}
					/>
				)}
			</div>
		</>
	);
}

function TeamStaff({ team, sessionId }: { team: string; sessionId: number }) {
	const { data, error } = useContentDatabase(sessionId);
	const { members, openStaff, staffCard } = useStaffCard(data);
	if (error) return <CoreErrorMessage error={error} />;
	return (
		data && (
			<div
				className={
					staffProposal()
						? "flex min-h-0 flex-1 flex-col"
						: "overflow-y-auto bg-panel p-3"
				}
			>
				<StaffPosts
					team={team}
					members={members}
					positions={data.staff?.positions}
					onStaff={openStaff}
				/>
				{staffCard}
			</div>
		)
	);
}

function Header({
	profile,
	view,
	setView,
}: {
	profile: TeamProfile;
	view: View;
	setView: (view: View) => void;
}) {
	const { t } = useTranslation();
	const inCareer = useCareerSession() !== null;
	const { team } = profile;
	return (
		<header className="flex items-start justify-between gap-3">
			<div className="flex min-w-0 items-center gap-3">
				<TeamCrest
					id={team.id}
					name={team.name}
					className="h-[clamp(36px,3.4vw,58px)] w-[clamp(46px,4.4vw,74px)] shrink-0"
				/>
				<div className="min-w-0">
					<h1 className="truncate font-bold font-display text-[clamp(24px,2.1vw,40px)] uppercase leading-none tracking-heading">
						{team.name}
					</h1>
					<p className="mt-1 flex items-center gap-1.5 text-muted">
						{team.league && (
							<span aria-hidden="true">
								<LeagueLogo id={team.league} name={team.league} />
							</span>
						)}
						{team.league
							? t("draft.setup.leagueSeed", {
									league: team.league,
									n: team.seed,
								})
							: t("draft.setup.seed", { n: team.seed })}
					</p>
				</div>
			</div>
			<SegmentedControl
				className="ms-4 self-center text-[13px]"
				label={t("database.section")}
				value={view}
				onChange={setView}
				options={[
					{ value: "roster", label: t("competition.team.roster") },
					{ value: "staff", label: t("database.tab.staff") },
					// Only a career keeps a world ranking (plan 51).
					...(inCareer
						? [{ value: "ranking" as const, label: t("shell.nav.ranking") }]
						: []),
				]}
			/>
			<BackButton className="ms-auto" />
		</header>
	);
}
