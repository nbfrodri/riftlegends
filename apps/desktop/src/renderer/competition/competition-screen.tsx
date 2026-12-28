import { useNavigate } from "@tanstack/react-router";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage } from "../core";
import { type SeasonRoutes, useActiveSeason } from "./active-season";
import { useSeasonAdvance } from "./advance";
import {
	AdvanceControls,
	type PlayMySeries,
	RunProgress,
} from "./advance-controls";
import { CompetitionCard } from "./competition-card";
import { StageDrawCeremony } from "./draw/stage-draw-ceremony";
import { dayDate, isInternational } from "./names";
import {
	type SeasonHandle,
	todayOf,
	useSeasonOverview,
	useSeasonSchedule,
	useTeamNames,
} from "./season";

// The `/sandbox` route (plan 31, U1 and U2): one card per competition of
// the exhibition season and the controls that play it. In a career
// (`/carrera/competicion`) the same cards, without controls: «Continuar»
// advances the career (plan 14, P2).

const page =
	"flex h-full min-h-0 flex-col gap-[clamp(10px,1.6vh,20px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]";

export function CompetitionScreen() {
	const { t } = useTranslation();
	const season = useActiveSeason();
	const title = season.restart ? "menu.sandbox" : "shell.nav.competition";
	return (
		<section className={page}>
			{season.data ? (
				<Season
					key={season.data.sessionId}
					season={season.data}
					title={title}
					routes={season.routes}
					onRestart={season.restart}
				/>
			) : (
				<>
					<Heading title={title} />
					{season.error ? (
						<CoreErrorMessage error={season.error} />
					) : (
						<p role="status" className="text-muted">
							{t("competition.creating")}
						</p>
					)}
				</>
			)}
		</section>
	);
}

type Title = "menu.sandbox" | "shell.nav.competition";

function Heading({
	title,
	children,
}: {
	title: Title;
	children?: React.ReactNode;
}) {
	const { t } = useTranslation();
	return (
		<div className="min-w-0">
			<h1 className="font-bold font-display text-[clamp(29px,2.5vw,48px)] uppercase leading-none tracking-heading">
				{t(title)}
			</h1>
			{children}
		</div>
	);
}

function Season({
	season,
	title,
	routes,
	onRestart,
	onPlayMySeries,
}: {
	season: SeasonHandle;
	title: Title;
	routes: SeasonRoutes;
	/** Only the exhibition season plays and restarts here. */
	onRestart: (() => void) | undefined;
	/** Opens the user's series (plan 31, U10); not wired before careers exist. */
	onPlayMySeries?: PlayMySeries;
}) {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	const listId = useId();
	const overview = useSeasonOverview(season.sessionId);
	const { run, pending, busy, error, start, stop, draw, closeDraw } =
		useSeasonAdvance(season);
	const schedule = useSeasonSchedule(season.sessionId);
	const teamName = useTeamNames(season.sessionId);
	const view = overview.data;
	if (!view) {
		return (
			<>
				<Heading title={title} />
				{overview.error && <CoreErrorMessage error={overview.error} />}
			</>
		);
	}

	const today = todayOf(view);
	const leagues = view.competitions.filter(({ id }) => !isInternational(id));
	const events = view.competitions.filter(({ id }) => isInternational(id));
	const groups = (
		leagues.length && events.length
			? [
					{ key: "leagues", competitions: leagues },
					{ key: "international", competitions: events },
				]
			: [{ key: "all", competitions: view.competitions }]
	) as {
		key: "leagues" | "international" | "all";
		competitions: typeof leagues;
	}[];

	return (
		<>
			<header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
				<Heading title={title}>
					<p className="mt-2 flex flex-wrap gap-x-5 text-[14px] tabular-nums">
						<span className="text-muted">
							{t(
								onRestart ? "competition.season" : "competition.careerSeason",
								{ year: view.year },
							)}
						</span>
						{today === null ? (
							<b className="font-semibold">{t("competition.over")}</b>
						) : (
							<span className="font-semibold">
								{today < 0
									? dayDate(view.year, today, i18n.language)
									: t("competition.today", {
											day: today,
											date: dayDate(view.year, today, i18n.language),
										})}
							</span>
						)}
					</p>
				</Heading>
				{onRestart && (
					<AdvanceControls
						view={view}
						scope="season"
						run={run}
						pending={pending}
						busy={busy}
						onStart={(mode) => void start(mode)}
						onStop={stop}
						teamName={teamName}
						onPlayMySeries={onPlayMySeries}
						onRestart={onRestart}
					/>
				)}
			</header>
			{run && <RunProgress run={run} year={view.year} scope="season" />}
			{error && <CoreErrorMessage error={error} />}
			{draw && (
				<StageDrawCeremony
					key={`${draw.competition}/${draw.stage}`}
					sessionId={season.sessionId}
					competition={draw.competition}
					stage={draw.stage}
					end="continue"
					onClose={closeDraw}
				/>
			)}
			<div className="flex min-h-0 flex-1 flex-col gap-[clamp(14px,2.2vh,26px)] overflow-y-auto scroll-edge">
				{groups.map(({ key, competitions }) => (
					<section key={key} aria-labelledby={`${listId}-${key}`}>
						<h2
							id={`${listId}-${key}`}
							className={
								groups.length > 1
									? "mb-1.5 font-semibold text-[12px] text-muted uppercase tracking-[0.06em]"
									: "sr-only"
							}
						>
							{t(`competition.group.${key}`)}
						</h2>
						<ul
							aria-labelledby={`${listId}-${key}`}
							className="border-line border-t"
						>
							{competitions.map((competition) => (
								<CompetitionCard
									key={competition.id}
									competition={competition}
									year={view.year}
									today={today}
									nextDay={schedule.nextDay.get(competition.id)}
									matchdays={schedule.matchdays}
									teamName={teamName}
									onOpen={() =>
										void navigate({
											to: routes.competition,
											params: { competition: competition.id },
										})
									}
								/>
							))}
						</ul>
					</section>
				))}
			</div>
		</>
	);
}
