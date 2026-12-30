import type { StandingsView } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { CircleDashed } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useQualification } from "../../competition/bracket/bracket-card";
import { roundName, roundText } from "../../competition/calendar/series-text";
import { dayDate, stageLabel } from "../../competition/names";
import { CoreErrorMessage } from "../../core";
import { TeamCrest } from "../../draft/team-crest";
import { ScoreText } from "../../score-text";
import type { EventRead } from "./event-data";
import type { EventSlot } from "./home-event";
import { SHOWN, StandingsTable } from "./home-standings";
import {
	HomeSection,
	OpenWhole,
	opens,
	rowCrest,
	rowTone,
	small,
} from "./section";

// How the event the user's team is not in goes (plan 14, I2d; #2241): the
// latest results and the next series of its bracket, or its table.

/** Results shown over the series to come. */
const RESULTS = 2;

/** The series around the one shown: what led to it and what follows. */
function around(slots: readonly EventSlot[], shown: EventSlot) {
	const stage = slots.filter((slot) => slot.stage === shown.stage);
	const at = stage.indexOf(shown);
	const start = Math.max(0, Math.min(at - RESULTS, stage.length - SHOWN));
	return stage.slice(start, start + SHOWN);
}

/** The rows of the user's league first, then the leaders, in table order. */
function tableRows(
	rows: StandingsView["rows"],
	isOurs: (team: string) => boolean,
) {
	const ours = rows.filter(({ team }) => isOurs(team));
	const others = rows.filter(({ team }) => !isOurs(team));
	const shown = [...ours, ...others].slice(0, SHOWN);
	return rows.filter((row) => shown.includes(row));
}

export function EventStage({
	event: { slots, slot, row, table, seeds, isOurs },
	year,
	teamName,
	onOpenTeam,
	onOpenEvent,
}: {
	event: EventRead;
	year: number;
	teamName: (id: string) => string;
	onOpenTeam: (team: string) => void;
	onOpenEvent: () => void;
}) {
	const { t } = useTranslation();
	const placeOf = useQualification(seeds);
	return (
		<HomeSection
			title={stageLabel(t, row).stage}
			side={
				<OpenWhole onClick={onOpenEvent}>
					{t(
						table.isTable
							? "career.home.event.viewTable"
							: "career.home.viewBracket",
					)}
				</OpenWhole>
			}
		>
			{table.error && <CoreErrorMessage error={table.error} />}
			{table.isTable ? (
				<StandingsTable
					rows={tableRows(table.data?.rows ?? [], isOurs)}
					isMarked={isOurs}
					teamName={teamName}
					onOpen={onOpenTeam}
				/>
			) : (
				<ul className="grid min-h-0 flex-1 auto-rows-fr gap-px">
					{around(slots, slot).map((series) => (
						<SeriesRow
							key={series.id}
							series={series}
							year={year}
							ours={series.teams.some(isOurs)}
							teamName={teamName}
							placeOf={placeOf}
							onOpenEvent={onOpenEvent}
						/>
					))}
				</ul>
			)}
		</HomeSection>
	);
}

/** A series of the bracket: its result, which it opens, or its day. */
function SeriesRow({
	series,
	year,
	ours,
	teamName,
	placeOf,
	onOpenEvent,
}: {
	series: EventSlot;
	year: number;
	ours: boolean;
	teamName: (id: string) => string;
	/** The place a team came to the bracket with. */
	placeOf: ReturnType<typeof useQualification>;
	onOpenEvent: () => void;
}) {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	const { id, teams, score, day } = series;
	const [first, second] = teams;
	const round = roundText(t, series);
	const name = (team: string | null) => {
		if (!team) return t("competition.schedule.toBeDecided");
		const { qualification } = placeOf(team);
		return qualification
			? t("competition.bracket.teamPlace", {
					team: teamName(team),
					place: qualification,
				})
			: teamName(team);
	};
	const seed = (team: string | null) => (
		<span className="text-[11px] text-muted tabular-nums">
			{team && placeOf(team).place}
		</span>
	);
	const names = { round, a: name(first), b: name(second) };
	const date = dayDate(year, day, i18n.language);
	const label = score
		? t("competition.bracket.resultSpoken", {
				...names,
				scoreA: score[0],
				scoreB: score[1],
			})
		: `${t("competition.bracket.versus", names)}, ${date}`;
	const open = score
		? () =>
				void navigate({ to: "/carrera/serie/$series", params: { series: id } })
		: onOpenEvent;
	return (
		<li className="grid min-w-0">
			<Tooltip content={label}>
				<button
					type="button"
					aria-label={label}
					onClick={open}
					className={cn(
						opens,
						rowTone(ours),
						"flex min-w-0 cursor-pointer items-center justify-between gap-2 px-3 py-1",
						!ours && "bg-panel",
					)}
				>
					<span className={cn(small, "truncate font-normal text-muted")}>
						{roundName(t, series)}
					</span>
					<span className="grid shrink-0 grid-cols-[auto_auto_minmax(3.4em,auto)_auto_auto] items-center gap-1.5 text-center">
						{seed(first)}
						<RowCrest team={first} teamName={teamName} />
						{score ? (
							<ScoreText left={score[0]} right={score[1]} />
						) : (
							<span className={small}>{date}</span>
						)}
						<RowCrest team={second} teamName={teamName} />
						{seed(second)}
					</span>
				</button>
			</Tooltip>
		</li>
	);
}

/** A crest, or the gap of a team to be decided. */
function RowCrest({
	team,
	teamName,
}: {
	team: string | null;
	teamName: (id: string) => string;
}) {
	return team ? (
		<TeamCrest id={team} name={teamName(team)} className={rowCrest} />
	) : (
		<CircleDashed
			aria-hidden="true"
			className={cn(rowCrest, "p-0.5 text-muted")}
		/>
	);
}
