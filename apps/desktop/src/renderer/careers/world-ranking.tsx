import { type CareerRanking, CONTRACT_VERSION } from "@rift-legends/contracts";
import { ChangeArrow } from "@rift-legends/ui-kit/components/change-arrow";
import {
	CellText,
	DataTable,
	type DataTableColumn,
} from "@rift-legends/ui-kit/components/data-table";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import { LeagueLogo } from "../assets/league-logo";
import { competitionName } from "../competition/names";
import { useSeasonOverview, useTeamNames } from "../competition/season";
import { whereText } from "../competition/team/team-text";
import { CoreErrorMessage, useCoreQuery } from "../core";
import { TeamCrest } from "../draft/team-crest";
import { useCareerSession } from "./career-session";

type Row = CareerRanking["rows"][number];
interface RankingProps {
	rows: CareerRanking["rows"];
	mine: string | null;
	teamName: (team: string) => string;
}
type Details = RankingProps & {
	where: (series: Row["series"][number]) => string;
	/** Opens the club of a row. */
	onOpen: (team: string) => void;
};
const affectedBy = (fact: CoreFact) =>
	fact.type.startsWith("career.") ||
	fact.type.startsWith("competition.") ||
	fact.type === "season.created";
export function useRanking(sessionId: number, limit?: number) {
	return useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.ranking",
			sessionId,
			params: limit ? { limit } : {},
		},
		{ affectedBy },
	);
}

/** A club's place week by week and its last series (U4). */
export function useTeamRanking(sessionId: number, team: string) {
	return useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.teamRanking",
			sessionId,
			params: { team },
		},
		{ affectedBy },
	);
}

export function RankingScreen() {
	const career = useCareerSession();
	return career && <World sessionId={career.session} />;
}
function World({ sessionId }: { sessionId: number }) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const ranking = useRanking(sessionId);
	const teamName = useTeamNames(sessionId);
	const overview = useSeasonOverview(sessionId);
	const season = overview.data;
	const career = useCoreQuery(
		{ v: CONTRACT_VERSION, kind: "career.overview", sessionId, params: {} },
		{ affectedBy },
	);
	const home = career.data;
	const error = ranking.error ?? overview.error ?? career.error;
	if (error) return <CoreErrorMessage error={error} />;
	if (!season || !home || !ranking.data) return null;
	return (
		<RankingTable
			rows={ranking.data.rows}
			teamName={teamName}
			mine={home.sacked ? null : home.team}
			where={(series) => whereText(t, season, series)}
			onOpen={(team) =>
				void navigate({ to: "/carrera/equipo/$team", params: { team } })
			}
		/>
	);
}

/** The arrow between two places; nothing when the place did not change. */
export function PlaceMove({ from, to }: { from: number; to: number }) {
	const { t } = useTranslation();
	const delta = from - to;
	if (delta === 0) return null;
	return (
		<ChangeArrow
			delta={delta}
			label={t(`ranking.${delta > 0 ? "up" : "down"}`, {
				count: Math.abs(delta),
				from,
				to,
			})}
		/>
	);
}

/** Points won or lost; nothing when they did not change. */
export function PointsMove({ direction, value }: Row["pointsChange"]) {
	const { t } = useTranslation();
	if (direction !== "up" && direction !== "down") return null;
	return (
		<ChangeArrow
			delta={direction === "up" ? value : -value}
			label={t(`ranking.points${direction}`, { count: value })}
		/>
	);
}

function Movement({ row }: { row: Row }) {
	const { t } = useTranslation();
	const { direction, value } = row.placeChange;
	if (direction === "new")
		return <span className="text-muted text-xs">{t("ranking.new")}</span>;
	const moved = direction === "up" ? value : -value;
	return <PlaceMove from={row.place + moved} to={row.place} />;
}

function Points({
	row,
	where,
	teamName,
}: { row: Row } & Pick<Details, "where" | "teamName">) {
	const { t } = useTranslation();
	if (!row.series.length) return row.points;
	return (
		<Tooltip
			extra={
				<ul>
					{Array.from(row.series.entries(), ([slot, series]) => {
						const {
							score: [a, b],
							change: { direction, value },
						} = series;
						const result = t(
							a > b
								? "competition.team.result.won"
								: "competition.team.result.lost",
							{ a, b, team: teamName(series.opponent) },
						);
						const points =
							direction === "up" || direction === "down"
								? t(`ranking.points${direction}`, { count: value })
								: t("ranking.same");
						return (
							<li key={slot}>
								{t("ranking.series", { result, where: where(series), points })}
							</li>
						);
					})}
				</ul>
			}
		>
			<span>{row.points}</span>
		</Tooltip>
	);
}

function Form({ row }: { row: Row }) {
	const { t } = useTranslation();
	return (
		<span className="inline-flex gap-1">
			{Array.from(row.form.entries(), ([slot, result]) => (
				<span
					key={slot}
					className={result === "win" ? "text-good" : "text-bad"}
				>
					{t(
						result === "win"
							? "competition.team.short.won"
							: "competition.team.short.lost",
					)}
				</span>
			))}
		</span>
	);
}

export function RankingTable({ rows, mine, teamName, where, onOpen }: Details) {
	const { t } = useTranslation();
	const [region, setRegion] = useState("");
	const regions = [...new Set(rows.map((row) => row.region))].sort();
	const columns: DataTableColumn<Row>[] = [
		{
			id: "place",
			header: t("ranking.place"),
			numeric: true,
			width: "5rem",
			value: (r) => r.place,
		},
		{
			id: "move",
			header: t("ranking.move"),
			numeric: true,
			width: "6rem",
			value: (r) => r.placeChange.value,
			cell: (row) => <Movement row={row} />,
		},
		{
			id: "team",
			header: t("competition.standings.column.team"),
			width: "16rem",
			value: (r) => teamName(r.team),
			cell: ({ team }) => (
				<span className="flex items-center gap-2">
					<TeamCrest
						id={team}
						name={teamName(team)}
						className="size-6 shrink-0"
					/>
					<CellText>{teamName(team)}</CellText>
				</span>
			),
		},
		{
			id: "region",
			header: t("ranking.region"),
			width: "10rem",
			value: (r) => competitionName(t, r.region),
			cell: ({ region }) => (
				<span className="flex items-center gap-2">
					<span aria-hidden>
						<LeagueLogo id={region} name={region} />
					</span>
					{competitionName(t, region)}
				</span>
			),
		},
		{
			id: "points",
			header: t("ranking.points"),
			numeric: true,
			width: "6rem",
			value: (r) => r.points,
			cell: (row) => <Points row={row} where={where} teamName={teamName} />,
		},
		{
			id: "change",
			header: t("ranking.delta"),
			numeric: true,
			width: "7rem",
			value: (r) => r.pointsChange.value,
			cell: (row) => <PointsMove {...row.pointsChange} />,
		},
		{
			id: "form",
			header: t("competition.team.form"),
			numeric: true,
			width: "8rem",
			value: (r) => r.form.length,
			cell: (row) => <Form row={row} />,
		},
		{
			id: "best",
			header: t("ranking.best"),
			numeric: true,
			width: "5rem",
			value: (r) => r.bestPlace,
		},
	];
	return (
		<section className="flex h-full min-h-0 flex-col gap-4 p-[clamp(14px,1.35vw,28px)]">
			<h1 className="font-bold font-display text-[clamp(29px,2.5vw,48px)] uppercase leading-none tracking-heading">
				{t("ranking.title")}
			</h1>
			<SegmentedControl
				label={t("ranking.region")}
				className="flex-wrap self-start"
				value={region}
				onChange={setRegion}
				options={[
					{ value: "", label: t("ranking.world") },
					...regions.map((value) => ({
						value,
						label: competitionName(t, value),
						icon: <LeagueLogo id={value} name={value} />,
					})),
				]}
			/>
			<DataTable
				key={region}
				label={t("ranking.title")}
				columns={columns}
				data={region ? rows.filter((row) => row.region === region) : rows}
				getRowId={(row) => row.team}
				isCurrent={(row) => row.team === mine}
				onRowActivate={(row) => onOpen(row.team)}
				filterable={false}
				sortable={false}
				emptyText={t("ranking.empty")}
				rowHeight="h-[clamp(36px,4.6vh,52px)]"
				className="min-h-0 flex-1 bg-panel"
			/>
		</section>
	);
}

export function RankingCard({
	rows,
	mine,
	teamName,
	open,
}: RankingProps & { open: () => void }) {
	const { t } = useTranslation();
	return (
		<label className="press flex min-w-0 cursor-pointer flex-col gap-1.5 self-start outline-offset-2 hover:text-action has-focus-visible:outline-2 has-focus-visible:outline-action">
			<button
				type="button"
				onClick={open}
				aria-label={t("ranking.title")}
				className="cursor-pointer font-semibold text-left text-[13px] text-muted uppercase tracking-[0.055em] outline-none"
			>
				{t("ranking.title")}
			</button>
			<span className="w-full bg-panel text-[14px] tabular-nums">
				{rows.map((row) => (
					<span
						key={row.team}
						aria-current={row.team === mine || undefined}
						className="flex items-center gap-2 border-canvas border-b px-3 py-[clamp(6px,1.1vh,10px)] last:border-b-0 aria-current:bg-action/15 aria-current:font-semibold"
					>
						<span className="w-6 shrink-0 text-center">{row.place}</span>
						<TeamCrest
							id={row.team}
							name={teamName(row.team)}
							className="size-5 shrink-0"
						/>
						<span className="min-w-0 flex-1 truncate">
							{teamName(row.team)}
						</span>
						<Movement row={row} />
					</span>
				))}
			</span>
		</label>
	);
}
