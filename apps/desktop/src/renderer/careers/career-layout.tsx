import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { Outlet, useNavigate } from "@tanstack/react-router";
import { useMemo, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import {
	careerRoutes,
	SeasonScopeProvider,
} from "../competition/active-season";
import {
	type PendingSeries,
	type PendingStore,
	useSeasonAdvance,
} from "../competition/advance";
import { StageDrawCeremony } from "../competition/draw/stage-draw-ceremony";
import {
	type SeasonHandle,
	type SeasonOverview,
	useSeasonOverview,
} from "../competition/season";
import { CoreErrorMessage, useCoreQuery } from "../core";
import { mySeries } from "../settings/my-series";
import { CareerSessionProvider } from "./career-session";
import { CareerSidebar } from "./career-sidebar";
import { useCareerSeason, useLeaveCareer } from "./careers";

// The `/carrera` layout (plan 14, #813): the career's sidebar and, below it,
// its screens, which read the season of the session «Abrir», «Continuar» or
// «Empezar» loaded (K1) and count ages from the career's date (K3).
// «Continuar» in the sidebar plays the career to its next stop (#815).

const never = () => false;
/** The board's facts and the season's results change the career's home. */
const careerFact = (fact: CoreFact) =>
	fact.type.startsWith("career.") || fact.type.startsWith("competition.");

/**
 * The user's series the career waits for, kept while its session lives:
 * Ajustes and back find it waiting (A1).
 */
function usePendingStore(sessionId: number): PendingStore {
	const client = useQueryClient();
	const key = useMemo(() => ["careerPending", sessionId], [sessionId]);
	const pending =
		useQuery<PendingSeries | null>({
			queryKey: key,
			queryFn: skipToken,
			staleTime: Number.POSITIVE_INFINITY,
			gcTime: Number.POSITIVE_INFINITY,
		}).data ?? null;
	return useMemo(
		() => ({
			pending,
			setPending: (next) => client.setQueryData(key, next),
		}),
		[client, key, pending],
	);
}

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
	return season ? <Career session={session} season={season} /> : null;
}

function Career({
	session,
	season,
}: {
	session: number;
	season: SeasonHandle;
}) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const advance = useSeasonAdvance(season, usePendingStore(session));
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
	const scope = useMemo(() => ({ season, routes: careerRoutes }), [season]);
	const date = overview.data && careerDate(overview.data);
	const teamId = career.data?.team;
	const teamName = (id: string) =>
		database.data?.teams.find((entry) => entry.id === id)?.name ?? id;
	const team = teamId && { id: teamId, name: teamName(teamId) };
	const error = overview.error ?? career.error ?? advance.error;
	// With «Simular», a series left waiting goes to the coach (A3).
	const simulate =
		useSyncExternalStore(mySeries.subscribe, () => mySeries.get()) ===
		"simulate";
	const rival = simulate
		? undefined
		: advance.pending?.teams.find((id) => id !== teamId);
	const blocked =
		overview.data?.day === null
			? t("career.continue.over")
			: rival
				? t("career.continue.pending", { team: teamName(rival) })
				: null;

	/** Plays to the next stop; any but a draw shows the career's home (A1). */
	async function onContinue() {
		const stops = await advance.start("stop");
		if (stops.some((stop) => stop !== "draw"))
			await navigate({ to: "/carrera" });
	}

	return (
		<div className="flex h-full min-h-0">
			<CareerSidebar
				team={team || undefined}
				date={date}
				advance={
					overview.data && {
						running: advance.run !== null,
						blocked,
						busy: advance.busy || advance.draw !== null,
						onContinue: () => void onContinue(),
						onStop: advance.stop,
					}
				}
				onMainMenu={() => void leave()}
			/>
			<div className="min-h-0 min-w-0 flex-1 overflow-auto">
				{error && (
					<div className="p-[clamp(14px,1.35vw,28px)]">
						<CoreErrorMessage error={error} />
					</div>
				)}
				{date && career.data && (
					<CareerSessionProvider
						session={session}
						date={date}
						content={career.data.content}
					>
						<SeasonScopeProvider scope={scope}>
							{/* The ceremony reads the career's content (K2). */}
							{advance.draw && (
								<StageDrawCeremony
									key={`${advance.draw.competition}/${advance.draw.stage}`}
									sessionId={session}
									competition={advance.draw.competition}
									stage={advance.draw.stage}
									end="close"
									onClose={advance.closeDraw}
								/>
							)}
							<Outlet />
						</SeasonScopeProvider>
					</CareerSessionProvider>
				)}
			</div>
		</div>
	);
}
