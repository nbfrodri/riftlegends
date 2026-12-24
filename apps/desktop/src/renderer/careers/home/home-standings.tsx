import {
	type CareerOverview,
	CONTRACT_VERSION,
	type StandingsView,
} from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { stageRowOf, stageText } from "../../competition/names";
import type { SeasonOverview } from "../../competition/season";
import { whereText } from "../../competition/team/team-text";
import { CoreErrorMessage, useCoreQuery } from "../../core";
import { TeamCrest } from "../../draft/team-crest";
import { ScoreText } from "../../score-text";
import { HomeSection, rowTone, small } from "./section";

/** Stages played as a table: a bracket has none. */
const TABLES = new Set(["roundRobin", "groups", "swiss"]);
const SHOWN = 5;

/**
 * The stage whose table Inicio shows: the next series' or, failing that, the
 * latest one played as a table.
 */
function tableStage(home: CareerOverview, season: SeasonOverview) {
	const candidates = [...(home.next ? [home.next] : []), ...home.recent];
	return candidates.find((series) => {
		const stage = season.competitions
			.find(({ id }) => id === series.competition)
			?.stages.find(({ stage }) => stage === series.stage);
		return stage && TABLES.has(stage.play);
	});
}

/**
 * The standings of the team's stage, if it plays one as a table. Pending
 * only while a table it has is on its way.
 */
export function useHomeStandings(
	session: number,
	home: CareerOverview | undefined,
	season: SeasonOverview | undefined,
) {
	const stage = home && season ? tableStage(home, season) : undefined;
	const standings = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "competition.standings",
			sessionId: session,
			params: {
				competition: stage?.competition ?? "",
				stage: stage?.stage ?? "",
			},
		},
		{
			affectedBy: ({ type }) =>
				type.startsWith("career.") || type.startsWith("competition."),
			enabled: stage !== undefined,
		},
	);
	return {
		stage,
		data: standings.data,
		error: standings.error,
		isPending: stage !== undefined && standings.isPending,
	};
}

export type HomeStandings = ReturnType<typeof useHomeStandings>;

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
	standings: { stage, data, error },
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
				<span className={cn("min-w-0 truncate text-muted", small)}>
					{where()}
				</span>
			}
		>
			{error && <CoreErrorMessage error={error} />}
			{rows.length ? (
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
							const mine = row.team === home.team;
							return (
								<tr
									key={row.team}
									aria-current={mine ? "true" : undefined}
									className={cn(
										"relative border-canvas border-b last:border-b-0 hover:bg-surface",
										rowTone(mine),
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
												<TeamCrest
													id={row.team}
													name={name}
													className="h-[clamp(18px,2.8vh,28px)] w-[clamp(24px,2vw,36px)]"
												/>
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
			) : (
				(!stage || data) && (
					<p className="text-muted">{t("career.home.noStandings")}</p>
				)
			)}
		</HomeSection>
	);
}
