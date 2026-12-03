import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { Outlet } from "@tanstack/react-router";
import { useMemo } from "react";
import type { CoreFact } from "../../shared/bridge";
import {
	careerRoutes,
	SeasonScopeProvider,
} from "../competition/active-season";
import { type SeasonOverview, useSeasonOverview } from "../competition/season";
import { CoreErrorMessage, useCoreQuery } from "../core";
import { CareerSessionProvider } from "./career-session";
import { CareerSidebar } from "./career-sidebar";
import { useCareerSeason, useLeaveCareer } from "./careers";

// The `/carrera` layout (plan 14, #813): the career's sidebar and, below it,
// its screens, which read the season of the session «Abrir», «Continuar» or
// «Empezar» loaded (K1) and count ages from the career's date (K3).

const never = () => false;
const careerFact = (fact: CoreFact) => fact.type.startsWith("career.");

/**
 * The career's date: the next day it plays or, once the season is over, its
 * last day. Day 0 is the 1st of January of the season year (plan 12).
 */
function careerDate({ year, day, competitions }: SeasonOverview) {
	const last = Math.max(
		0,
		...competitions.flatMap(({ stages }) => stages.map((s) => s.endDay)),
	);
	return new Date(Date.UTC(year, 0, 1 + (day ?? last)))
		.toISOString()
		.slice(0, 10);
}

export function CareerLayout({ session }: { session: number }) {
	const season = useCareerSeason(session);
	const overview = useSeasonOverview(session);
	const career = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.overview",
			sessionId: session,
			params: {},
		},
		{ affectedBy: careerFact },
	);
	// The career's own copy of the content (plan 13, P6).
	const database = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "content.database",
			sessionId: session,
			params: {},
		},
		{ affectedBy: never },
	);
	const leave = useLeaveCareer(session);
	const scope = useMemo(
		() => season && { season, routes: careerRoutes },
		[season],
	);
	const date = overview.data && careerDate(overview.data);
	const teamId = career.data?.team;
	const team = teamId && {
		id: teamId,
		name: database.data?.teams.find(({ id }) => id === teamId)?.name ?? teamId,
	};
	const error = overview.error ?? career.error;

	return (
		<div className="flex h-full min-h-0">
			<CareerSidebar
				team={team || undefined}
				date={date}
				onMainMenu={() => void leave()}
			/>
			<div className="min-h-0 min-w-0 flex-1 overflow-auto">
				{error && (
					<div className="p-[clamp(14px,1.35vw,28px)]">
						<CoreErrorMessage error={error} />
					</div>
				)}
				{scope && date && career.data && (
					<CareerSessionProvider
						session={session}
						date={date}
						content={career.data.content}
					>
						<SeasonScopeProvider scope={scope}>
							<Outlet />
						</SeasonScopeProvider>
					</CareerSessionProvider>
				)}
			</div>
		</div>
	);
}
