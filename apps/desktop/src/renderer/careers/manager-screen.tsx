import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { BackButton } from "../competition/back-button";
import { useSeasonOverview, useTeamNames } from "../competition/season";
import { CoreErrorMessage } from "../core";
import { CountryFlag } from "../draft/country-flag";
import { useCareerSession } from "./career-session";
import { ManagerProfile, useManager } from "./club-manager";
import { box, Panel } from "./panel";
import { ReputationPanel } from "./reputation-panel";
import {
	heading,
	page,
	TrajectoryList,
	TrajectoryPage,
	useTrajectory,
} from "./trajectory";

// The trajectory of an AI manager (plan 52, V1; #1762): the user's own page,
// with their profile and without objectives.

/** `/carrera/manager/$manager`: the trajectory of a manager of the AI. */
export function ManagerScreen({ manager }: { manager: string }) {
	const session = useCareerSession()?.session;
	return (
		<section className={page}>
			{session !== undefined && (
				<ManagerTrajectory session={session} id={manager} />
			)}
		</section>
	);
}

function ManagerTrajectory({ session, id }: { session: number; id: string }) {
	const { t } = useTranslation();
	const overview = useSeasonOverview(session);
	const teamName = useTeamNames(session);
	const trajectory = useTrajectory(session, true, id);
	const { data: manager, ...asked } = useManager(session, { manager: id });
	const error = overview.error ?? trajectory.error ?? asked.error;
	if (error) return <CoreErrorMessage error={error} />;
	if (!overview.data || manager === undefined || trajectory.isPending)
		return null;
	const known = manager?.kind === "ai" && trajectory.data ? manager : null;
	return (
		<>
			<header className="flex items-center gap-3">
				{known && (
					<>
						<h1 className={cn(heading, "min-w-0")}>{known.nick}</h1>
						<CountryFlag
							country={known.nationality}
							className="h-[18px] w-[27px]"
						/>
					</>
				)}
				<BackButton className="ms-auto" />
			</header>
			{known && trajectory.data ? (
				<TrajectoryPage
					stints={trajectory.data.stints}
					list={
						<TrajectoryList
							trajectory={trajectory.data}
							season={overview.data}
							teamName={teamName}
							hasClub={known.team !== null}
						/>
					}
				>
					<Panel title={t("career.manager.profile")}>
						<div className={cn(box, "text-[14px] leading-tight")}>
							<ManagerProfile profile={known.profile} />
						</div>
					</Panel>
					<ReputationPanel reputation={known.reputation} own={false} />
				</TrajectoryPage>
			) : (
				<p className="text-muted">{t("career.manager.retired")}</p>
			)}
		</>
	);
}
