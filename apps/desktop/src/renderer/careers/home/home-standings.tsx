import {
	type CareerOverview,
	CONTRACT_VERSION,
	type StandingsView,
} from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../../shared/bridge";
import { stageLabel, stageRowOf, stageText } from "../../competition/names";
import type { SeasonOverview } from "../../competition/season";
import { whereText } from "../../competition/team/team-text";
import { CoreErrorMessage, useCoreQuery } from "../../core";
import { TeamCrest } from "../../draft/team-crest";
import { ScoreText } from "../../score-text";
import { isBracket, type Phase } from "./home-phase";
import { RaceLine } from "./race-line";
import { HomeSection, rowCrest, rowTone, small } from "./section";

export const SHOWN = 5;

/** What the career's day changes on Inicio. */
export const careerFact = ({ type }: CoreFact) =>
	type.startsWith("career.") || type.startsWith("competition.");

/**
 * The standings of the first of the team's phases that has a table. Pending
 * only while a table it has is on its way.
 */
export function useHomeTable(session: number, phases: readonly Phase[]) {
	const stage = phases.find(({ row }) => !isBracket(row));
	const at = {
		competition: stage?.competition ?? "",
		stage: stage?.stage ?? "",
	};
	const { data, error, isPending } = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			sessionId: session,
			kind: "competition.standings",
			params: at,
		},
		{ affectedBy: careerFact, enabled: stage !== undefined },
	);
	return {
		stage,
		at,
		data,
		error,
		isPending: stage !== undefined && isPending,
	};
}

export type HomeTable = ReturnType<typeof useHomeTable>;

/** That table and what its places give the team. */
export function useHomeStandings(
	session: number,
	team: string | undefined,
	phases: readonly Phase[],
) {
	const table = useHomeTable(session, phases);
	const enabled = table.stage !== undefined;
	const race = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			sessionId: session,
			kind: "competition.race",
			params: { ...table.at, team: team ?? "" },
		},
		{ affectedBy: careerFact, enabled },
	);
	return {
		...table,
		race: race.data ?? undefined,
		error: table.error ?? race.error,
		isPending: table.isPending || (enabled && race.isPending),
	};
}

export type HomeStandings = ReturnType<typeof useHomeStandings>;

/** A table and the stage it is of, as much as a team's place needs. */
export interface TableRead {
	readonly stage: { readonly competition: string } | undefined;
	readonly data: StandingsView | null | undefined;
}

/** The table a team is in: its group's, where the stage has groups. */
export function tableOf(
	standings: StandingsView | null | undefined,
	team: string,
) {
	if (!standings) return [];
	const tables = standings.groups
		? [standings.groups.winner.rows, standings.groups.loser.rows]
		: [standings.rows];
	return tables.find((table) => table.some((row) => row.team === team)) ?? [];
}

/** The rows of the team's table, `SHOWN` of them around its place. */
function around(standings: StandingsView | null | undefined, team: string) {
	const rows = tableOf(standings, team);
	const index = rows.findIndex((row) => row.team === team);
	const start = Math.max(
		0,
		Math.min(index - Math.floor(SHOWN / 2), rows.length - SHOWN),
	);
	return rows.slice(start, start + SHOWN);
}

/** The standings of the team's stage, cut around its place (I1). */
export function Standings({
	standings: { stage, data, race, error },
	home,
	season,
	league,
	teamName,
	onOpen,
}: {
	standings: HomeStandings;
	home: CareerOverview;
	season: SeasonOverview;
	/** The team's own league, which goes without saying. */
	league: string | undefined;
	teamName: (id: string) => string;
	onOpen: (team: string) => void;
}) {
	const { t } = useTranslation();
	const rows = around(data, home.team);
	// The last place of each range but the final one: what is below gives less.
	const cuts = new Set(race?.places.slice(0, -1).map(({ to }) => to));
	const where = () => {
		if (!stage) return null;
		return stage.competition === league
			? stageText(t, stageRowOf(season, stage))
			: whereText(t, season, stage);
	};
	return (
		<HomeSection
			title={t("career.home.standings")}
			side={
				<span className={cn("min-w-0 shrink-[999] truncate text-muted", small)}>
					{where()}
				</span>
			}
		>
			{error && <CoreErrorMessage error={error} />}
			{stage && race && (
				<RaceLine
					race={race}
					stageOf={(id) =>
						stageLabel(
							t,
							stageRowOf(season, { competition: stage.competition, stage: id }),
						).stage
					}
				/>
			)}
			{rows.length ? (
				<StandingsTable
					rows={rows}
					cuts={cuts}
					mine={home.team}
					teamName={teamName}
					onOpen={onOpen}
				/>
			) : (
				(!stage || data) && (
					<p className="text-muted">{t("career.home.noStandings")}</p>
				)
			)}
		</HomeSection>
	);
}

/** Some rows of a table, the user's or some others marked; each opens its team. */
export function StandingsTable({
	rows,
	cuts,
	mine,
	isMarked,
	teamName,
	onOpen,
}: {
	rows: StandingsView["rows"];
	/** The last place of what leads to the same. */
	cuts?: ReadonlySet<number>;
	/** The user's team. */
	mine?: string;
	/** Other teams that stand out, as those of the user's league. */
	isMarked?: (team: string) => boolean;
	teamName: (id: string) => string;
	onOpen: (team: string) => void;
}) {
	const { t } = useTranslation();
	return (
		<table className="min-h-0 w-full flex-1 table-fixed border-collapse bg-panel">
			<colgroup>
				<col className="w-10" />
				<col />
				<col className="w-16" />
			</colgroup>
			<thead className="sr-only">
				<tr>
					<th scope="col">#</th>
					<th scope="col">{t("competition.standings.column.team")}</th>
					<th scope="col">{t("career.home.record")}</th>
				</tr>
			</thead>
			<tbody>
				{rows.map((row) => {
					const name = teamName(row.team);
					const isMine = row.team === mine;
					const marked = isMine || !!isMarked?.(row.team);
					return (
						<tr
							key={row.team}
							aria-current={isMine ? "true" : undefined}
							data-marked={marked || undefined}
							data-cut={cuts?.has(row.rank) || undefined}
							className={cn(
								"relative border-canvas border-b last:border-b-0 hover:bg-surface",
								cuts?.has(row.rank) && "border-muted last:border-b",
								rowTone(marked),
							)}
						>
							<td className="ps-3 text-muted">{row.rank}</td>
							<td className="p-0">
								<button
									type="button"
									onClick={() => onOpen(row.team)}
									className="press flex w-full min-w-0 cursor-pointer items-center gap-2 py-1 text-left after:absolute after:inset-0"
								>
									<span aria-hidden="true" className="shrink-0">
										<TeamCrest id={row.team} name={name} className={rowCrest} />
									</span>
									<span className="truncate">{name}</span>
								</button>
							</td>
							<td className="pe-3 text-right">
								<ScoreText left={row.seriesWins} right={row.seriesLosses} />
							</td>
						</tr>
					);
				})}
			</tbody>
		</table>
	);
}
