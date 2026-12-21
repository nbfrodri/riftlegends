import { CONTRACT_VERSION, type ScheduleView } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
	CoreErrorMessage,
	CoreRequestError,
	useCoreQueries,
	useCoreQuery,
} from "../core";
import { readGame } from "../draft/result-data";
import { SeriesResult } from "../draft/result-screen";
import {
	SeriesContentProvider,
	teamName,
	useSeriesOptions,
} from "../draft/session";
import { TeamCrest } from "../draft/team-crest";
import { teamsInOrder } from "../series-order";
import { useActiveSeason } from "./active-season";
import { competitionName, dayDate, stageRowOf, stageText } from "./names";
import { useSeasonOverview } from "./season";
import { SeriesRecord } from "./series-record";

// `/sandbox/serie/$series` and the career's `/carrera/serie/$series` (plan 31, U5): a played series of the season,
// read-only, with the result screens of the quick draft. The summary comes
// from the series' record; `season.matchView` plays an AI series again from
// its seed, only with the versions it was played with (plan 13, P3).

const page =
	"flex h-full min-h-0 flex-col gap-[clamp(10px,1.6vh,20px)] overflow-y-auto px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]";

const never = () => false;

export function SeriesScreen({ series }: { series: string }) {
	const season = useActiveSeason();
	return (
		<section className={page}>
			{season.error && <CoreErrorMessage error={season.error} />}
			{season.data && (
				<SeriesContentProvider sessionId={season.data.sessionId}>
					<LoadedSeries sessionId={season.data.sessionId} series={series} />
				</SeriesContentProvider>
			)}
		</section>
	);
}

function LoadedSeries({
	sessionId,
	series,
}: {
	sessionId: number;
	series: string;
}) {
	const { mine } = useActiveSeason();
	const summary = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "season.seriesSummary",
			sessionId,
			params: { series },
		},
		{ affectedBy: never },
	);
	const played = summary.data?.lanes.length ?? 0;
	const queries = useCoreQueries(
		Array.from({ length: played }, (_, i) => ({
			v: CONTRACT_VERSION,
			kind: "season.matchView",
			sessionId,
			params: { series, game: i + 1 },
		})),
	);
	const schedule = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "competition.schedule",
			sessionId,
			params: {},
		},
		{ affectedBy: never },
	);
	const slot = schedule.data?.find(({ id }) => id === series);
	const games = queries.map((q) => (q.data ? readGame(q.data) : null));
	// #1499: the order of the series' end, the user's team on the left.
	const [a, b] = slot?.teams ?? [games[0]?.blue, games[0]?.red];
	const teams = a && b ? teamsInOrder([a, b], mine) : null;
	const failure = summary.error ?? queries.find((q) => q.error)?.error ?? null;
	const loading = !summary.data || queries.some((q) => q.isPending);
	const loaded = games.filter((game) => game !== null);
	/** What the series shows under its header: never nothing (#1747). */
	const body = () => {
		if (failure)
			return (
				<FailedSeries
					failure={failure}
					record={
						summary.data &&
						slot && (
							<SeriesRecord
								slot={slot}
								summary={summary.data}
								mine={mine}
								missingStats={
									failure instanceof CoreRequestError &&
									failure.error.params.missingStats === 1
								}
							/>
						)
					}
					pending={summary.isPending || schedule.isPending}
				/>
			);
		if (loading) return <Loading />;
		// A map the screen cannot read is a failure of its own.
		if (!summary.data || !teams || loaded.length < games.length)
			return <CoreErrorMessage />;
		return <SeriesResult games={loaded} summary={summary.data} teams={teams} />;
	};
	return (
		<>
			<Header sessionId={sessionId} slot={slot} teams={teams} />
			{body()}
		</>
	);
}

/** After an update an AI series' maps cannot be replayed; its record can. */
function FailedSeries({
	failure,
	record,
	pending,
}: {
	failure: Error;
	record: ReactNode;
	pending: boolean;
}) {
	if (!isReplayUnavailable(failure))
		return <CoreErrorMessage error={failure} />;
	if (record) return record;
	if (pending) return <Loading />;
	return <CoreErrorMessage error={failure} />;
}

const isReplayUnavailable = (error: Error) =>
	error instanceof CoreRequestError &&
	error.error.code === "replay-unavailable";

function Loading() {
	const { t } = useTranslation();
	return (
		<p role="status" className="text-muted">
			{t("competition.series.loading")}
		</p>
	);
}

/** The two teams, where and when they played, and the way back. */
function Header({
	sessionId,
	slot,
	teams,
}: {
	sessionId: number;
	slot: ScheduleView[number] | undefined;
	teams: readonly [string, string] | null;
}) {
	const { t, i18n } = useTranslation();
	const options = useSeriesOptions();
	const router = useRouter();
	const navigate = useNavigate();
	const canGoBack = useCanGoBack();
	const { routes } = useActiveSeason();
	const overview = useSeasonOverview(sessionId);
	const year = overview.data?.year;
	return (
		<header className="flex flex-wrap items-start justify-between gap-3">
			<div className="min-w-0">
				<div className="flex min-w-0 items-center gap-3">
					{teams && (
						<TeamLink id={teams[0]} name={teamName(options, teams[0])} />
					)}
					<h1 className="min-w-0 truncate font-bold font-display text-[clamp(24px,2.1vw,40px)] uppercase leading-none tracking-heading">
						{teams
							? t("competition.series.title", {
									a: teamName(options, teams[0]),
									b: teamName(options, teams[1]),
								})
							: t("competition.series.unknown")}
					</h1>
					{teams && (
						<TeamLink id={teams[1]} name={teamName(options, teams[1])} />
					)}
				</div>
				{slot && year !== undefined && (
					<p className="mt-1 text-muted">
						{t("competition.series.where", {
							competition: competitionName(t, slot.competition),
							stage: stageText(t, stageRowOf(overview.data, slot)),
							date: dayDate(year, slot.day, i18n.language),
						})}
					</p>
				)}
			</div>
			<Button
				variant="secondary"
				onClick={() =>
					canGoBack ? router.history.back() : void navigate({ to: routes.home })
				}
			>
				{t("competition.series.back")}
			</Button>
		</header>
	);
}

/** A team's crest, opening its page (U8). */
function TeamLink({ id, name }: { id: string; name: string }) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { routes } = useActiveSeason();
	return (
		<button
			type="button"
			aria-label={t("competition.open", { name })}
			onClick={() => void navigate({ to: routes.team, params: { team: id } })}
			className="press shrink-0 cursor-pointer rounded-control p-0.5 hover:bg-surface focus-visible:outline-2 focus-visible:outline-action"
		>
			<TeamCrest
				id={id}
				name={name}
				className="h-[clamp(28px,2.6vw,44px)] w-[clamp(36px,3.4vw,58px)]"
			/>
		</button>
	);
}
