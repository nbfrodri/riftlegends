import { Button } from "@rift-legends/ui-kit/components/button";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { TeamCrest } from "../draft/team-crest";
import { draftTimer } from "../settings/draft-timer";
import {
	type AdvanceMode,
	type AdvanceRun,
	type PendingSeries,
	stageTarget,
} from "./advance";
import { competitionName, dayDate, stageText } from "./names";
import type { SeasonOverview } from "./season";

// «Jugar día», «Hasta fin de fase» and «Toda la temporada» with their progress
// (plan 31, U2), shared by the exhibition season and the tournament (U10).

/** `season`: the exhibition season; `tournament`: a tournament of «Torneo». */
export type AdvanceScope = "season" | "tournament";

export function AdvanceControls({
	view,
	scope,
	run,
	pending,
	busy: working,
	onStart,
	onStop,
	teamName,
	onPlayMySeries,
	onRestart,
}: {
	view: SeasonOverview;
	scope: AdvanceScope;
	run: AdvanceRun | null;
	pending: PendingSeries | null;
	/** From the click until the day state is known (#664). */
	busy: boolean;
	onStart: (mode: AdvanceMode) => void;
	onStop: () => void;
	teamName: (id: string) => string;
	/** Opens the user's series; without it the button stays disabled. */
	onPlayMySeries?: PlayMySeries | undefined;
	/** Offered once it is over: a new season or a new tournament. */
	onRestart: () => void;
}) {
	const { t } = useTranslation();
	const over = view.day === null;
	const busy = working || run !== null || pending !== null || over;
	const target = stageTarget(view);
	const play = (mode: AdvanceMode) => () => onStart(mode);
	return (
		<fieldset
			aria-label={t("competition.advance.label")}
			aria-busy={working}
			className="m-0 flex flex-wrap items-center gap-2 border-0 p-0"
		>
			{pending && (
				<MySeries
					key={pending.series}
					pending={pending}
					teamName={teamName}
					onPlay={onPlayMySeries}
				/>
			)}
			{run && (
				<Button variant="secondary" onClick={onStop}>
					{t("competition.advance.stop")}
				</Button>
			)}
			<Button
				variant={pending ? "secondary" : "default"}
				disabled={busy}
				onClick={play("day")}
			>
				{t("competition.advance.day")}
			</Button>
			<Tooltip
				disabled={busy || !target}
				content={
					target
						? t("competition.advance.stageHint", {
								competition: competitionName(t, target.competition),
								stage: stageText(t, target),
							})
						: ""
				}
			>
				<Button variant="secondary" disabled={busy} onClick={play("stage")}>
					{t("competition.advance.stage")}
				</Button>
			</Tooltip>
			<Button variant="secondary" disabled={busy} onClick={play("season")}>
				{t(
					scope === "season"
						? "competition.advance.season"
						: "competition.advance.tournament",
				)}
			</Button>
			{over && (
				<Button
					variant={scope === "tournament" ? "default" : "secondary"}
					onClick={onRestart}
				>
					{t(
						scope === "tournament" ? "tournament.new" : "competition.newSeason",
					)}
				</Button>
			)}
		</fieldset>
	);
}

/** A team's logo in the notice: the name is its accessible name and tooltip. */
function SeriesLogo({ id, name }: { id: string; name: string }) {
	return (
		<Tooltip content={name}>
			<span
				role="img"
				aria-label={name}
				className="inline-flex items-center align-middle"
			>
				<TeamCrest id={id} name={name} className="h-5 w-7" />
			</span>
		</Tooltip>
	);
}

/** Starts the user's series, with or without the turn timer. */
export type PlayMySeries = (series: string, timer: boolean) => void;

/**
 * The user's pending series: its teams, its turn timer (as Settings > Match
 * says, changeable for this series only; plan 32) and «Jugar mi serie».
 */
function MySeries({
	pending,
	teamName,
	onPlay,
}: {
	pending: PendingSeries;
	teamName: (id: string) => string;
	onPlay: PlayMySeries | undefined;
}) {
	const { t } = useTranslation();
	const [timer, setTimer] = useState(() => draftTimer.get().enabled);
	return (
		<>
			<span className="text-[14px]">
				<Trans
					t={t}
					i18nKey="competition.advance.pending"
					components={{
						a: (
							<SeriesLogo
								id={pending.teams[0]}
								name={teamName(pending.teams[0])}
							/>
						),
						b: (
							<SeriesLogo
								id={pending.teams[1]}
								name={teamName(pending.teams[1])}
							/>
						),
					}}
				/>
			</span>
			<span className="text-[13px] text-muted">{t("draft.setup.timer")}</span>
			<SegmentedControl
				label={t("draft.setup.timer")}
				value={timer ? "on" : "off"}
				onChange={(value) => setTimer(value === "on")}
				options={[
					{ value: "off", label: t("draft.setup.timer.off") },
					{ value: "on", label: t("draft.setup.timer.on") },
				]}
				className="text-[13px]"
			/>
			<Button
				disabled={!onPlay}
				onClick={() => onPlay?.(pending.series, timer)}
			>
				{t("competition.advance.mySeries")}
			</Button>
		</>
	);
}

export function RunProgress({
	run,
	year,
	scope,
}: {
	run: AdvanceRun;
	year: number;
	scope: AdvanceScope;
}) {
	const { t, i18n } = useTranslation();
	const total = Math.max(1, run.toDay - run.fromDay);
	const done = Math.min(total, Math.max(0, run.day - run.fromDay));
	const goal =
		run.mode === "season"
			? t(`competition.advance.until.${scope}`)
			: run.mode === "day" || run.mode === "step"
				? t("competition.advance.until.day")
				: t("competition.advance.until.stage", {
						competition: competitionName(t, run.target?.competition ?? ""),
						stage: run.target ? stageText(t, run.target) : "",
					});
	return (
		<div className="min-w-0">
			<p className="mb-1.5 flex min-w-0 items-baseline gap-3 text-[13px]">
				<b className="shrink-0 font-semibold text-text">
					{t("competition.advance.playingDay", {
						day: run.day,
						date: dayDate(year, run.day, i18n.language),
					})}
				</b>
				<span className="min-w-0 truncate text-muted">{goal}</span>
				<span className="ml-auto shrink-0 text-muted tabular-nums">
					{t("competition.advance.days", { done, total })}
				</span>
			</p>
			<div
				role="progressbar"
				aria-label={t(
					scope === "season"
						? "competition.advance.progress"
						: "competition.advance.progressTournament",
				)}
				aria-valuemin={0}
				aria-valuemax={total}
				aria-valuenow={done}
				aria-valuetext={t("competition.advance.playing", {
					day: run.day,
					end: run.toDay,
				})}
				className="h-1 overflow-hidden bg-line"
			>
				<div
					className="h-full bg-action transition-[width] duration-[420ms] ease-lock motion-reduce:transition-none"
					style={{ width: `${(done / total) * 100}%` }}
				/>
			</div>
		</div>
	);
}
