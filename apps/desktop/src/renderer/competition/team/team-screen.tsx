import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../../shared/bridge";
import { LeagueLogo } from "../../assets/league-logo";
import { useCareerSession } from "../../careers/career-session";
import { ClubManager } from "../../careers/club-manager";
import { ClubHistory, ClubTitles } from "../../careers/history/club-history";
import { CoreErrorMessage, useCoreQuery } from "../../core";
import { useStaffCard } from "../../database/staff-dialog";
import { TeamStaff } from "../../database/team-staff";
import { SeriesContentProvider } from "../../draft/session";
import { TeamCrest } from "../../draft/team-crest";
import { NO_FANS, useClubFans, useFansText } from "../../fans/club-fans";
import { FansLine } from "../../fans/fans-marks";
import { useActiveSeason } from "../active-season";
import { BackButton } from "../back-button";
import { useContentDatabase, useSeasonOverview } from "../season";
import { TeamChampions } from "./team-champions";
import { TeamChemistry } from "./team-chemistry";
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

type View = "roster" | "staff" | "ranking" | "history";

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
				<Header
					sessionId={sessionId}
					profile={data}
					view={view}
					setView={setView}
				/>
				<TeamRanking sessionId={sessionId} team={team} where={where} />
			</>
		);
	if (view === "history")
		return (
			<>
				<Header
					sessionId={sessionId}
					profile={data}
					view={view}
					setView={setView}
				/>
				<ClubHistory sessionId={sessionId} team={data.team} />
			</>
		);
	if (view === "staff")
		return (
			<>
				<Header
					sessionId={sessionId}
					profile={data}
					view={view}
					setView={setView}
				/>
				{inCareer && <ClubManager sessionId={sessionId} team={team} />}
				<Staff sessionId={sessionId} team={team} />
			</>
		);
	return (
		<>
			<Header
				sessionId={sessionId}
				profile={data}
				view={view}
				setView={setView}
			/>
			{inCareer && <ClubManager sessionId={sessionId} team={team} />}
			{played ? (
				<TeamSummary profile={data} />
			) : (
				<p className="text-muted">{t("competition.team.notPlayed")}</p>
			)}
			<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-[clamp(12px,1.4vw,24px)]">
				<div className="flex min-h-0 flex-col gap-[clamp(10px,1.6vh,20px)]">
					<TeamRoster profile={data} sessionId={sessionId} />
					{data.stats.champions.length > 0 && (
						<TeamChampions champions={data.stats.champions} />
					)}
				</div>
				<div className="flex min-h-0 flex-col gap-[clamp(10px,1.6vh,20px)]">
					<TeamChemistry profile={data} />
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
			</div>
		</>
	);
}

function Staff({ team, sessionId }: { team: string; sessionId: number }) {
	const { data, error } = useContentDatabase(sessionId);
	const { members, openStaff, staffCard } = useStaffCard(data);
	if (error) return <CoreErrorMessage error={error} />;
	return (
		data && (
			<>
				<TeamStaff
					team={team}
					members={members}
					positions={data.staff?.positions}
					onStaff={openStaff}
				/>
				{staffCard}
			</>
		)
	);
}

/** Its prestige in a career, which moves; its seed out of one (#2018). */
function Standing({
	sessionId,
	team,
}: {
	sessionId: number;
	team: TeamProfile["team"];
}) {
	const { t } = useTranslation();
	const inCareer = useCareerSession() !== null;
	const fans = useClubFans(sessionId, team.id, inCareer);
	const text = useFansText(sessionId, fans.data ?? NO_FANS, {
		card: true,
	});
	if (inCareer && fans.isPending) return <span className="min-h-lh" />;
	if (fans.data) return <FansLine fans={fans.data} text={text} />;
	return team.league
		? t("draft.setup.leagueSeed", { league: team.league, n: team.seed })
		: t("draft.setup.seed", { n: team.seed });
}

function Header({
	sessionId,
	profile,
	view,
	setView,
}: {
	sessionId: number;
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
					<div className="mt-1 flex items-center gap-1.5 text-muted">
						{team.league && (
							<span aria-hidden="true">
								<LeagueLogo id={team.league} name={team.league} />
							</span>
						)}
						<Standing sessionId={sessionId} team={team} />
					</div>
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
						? [
								{ value: "ranking" as const, label: t("shell.nav.ranking") },
								{ value: "history" as const, label: t("shell.nav.history") },
							]
						: []),
				]}
			/>
			<div className="ms-auto flex items-center gap-4 self-center">
				{view === "history" && <ClubTitles sessionId={sessionId} team={team} />}
				<BackButton />
			</div>
		</header>
	);
}
