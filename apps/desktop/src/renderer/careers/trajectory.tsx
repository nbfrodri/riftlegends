import {
	type CareerOverview,
	type CareerTrajectory,
	CONTRACT_VERSION,
} from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import { LeagueLogo } from "../assets/league-logo";
import {
	competitionLogoId,
	competitionName,
	dayDate,
	stageRowOf,
} from "../competition/names";
import {
	type SeasonOverview,
	useSeasonOverview,
	useTeamNames,
} from "../competition/season";
import { whereText } from "../competition/team/team-text";
import { CoreErrorMessage, useCoreQuery } from "../core";
import { TeamCrest } from "../draft/team-crest";
import { useCareerSession } from "./career-session";
import { Fact } from "./fact";
import { box, Panel } from "./panel";
import { ReputationPanel } from "./reputation-panel";

// «Tu trayectoria» (plan 14 §6, S8 and Y4): the manager's clubs, season by
// season, with their dates, results, objectives and trophies, and the
// reputation they give. Only the list scrolls.

type Stint = CareerTrajectory["stints"][number];

const never = (_: CoreFact) => false;

export function useTrajectory(sessionId: number, enabled = true) {
	return useCoreQuery(
		{ v: CONTRACT_VERSION, kind: "career.trajectory", sessionId, params: {} },
		{ affectedBy: never, enabled },
	);
}

/**
 * The stretches worth a row, the latest first. A club left on the day its
 * season opened, by an offer of the preseason, played nothing in it.
 */
const shownStints = (stints: readonly Stint[]) =>
	[...stints]
		.reverse()
		.filter(
			({ from, to, results, objectives }) =>
				from !== to || results.length + objectives.met + objectives.missed > 0,
		);

/** The last stage the club finished of each competition and split. */
function finalPlaces(season: SeasonOverview, stint: Stint) {
	const last = new Map(
		stint.results.map((result) => [
			`${result.competition}/${stageRowOf(season, result).name?.split ?? ""}`,
			result,
		]),
	);
	return [...last.values()];
}

/** What the whole career adds up to. */
export function CareerTotals({
	stints,
	className,
}: {
	stints: readonly Stint[];
	className: string;
}) {
	const { t } = useTranslation();
	const count = (of: (stint: Stint) => number) =>
		stints.reduce((sum, stint) => sum + of(stint), 0);
	const met = count(({ objectives }) => objectives.met);
	const totals = {
		seasons: new Set(stints.map(({ year }) => year)).size,
		clubs: new Set(stints.map(({ team }) => team)).size,
		trophies: count(({ trophies }) => trophies.length),
		sackings: count(({ sacked }) => (sacked ? 1 : 0)),
	};
	return (
		<dl className={cn("grid gap-x-4 gap-y-3", className)}>
			{(["seasons", "clubs", "trophies", "sackings"] as const).map((key) => (
				<Fact
					key={key}
					name={t(`career.trajectory.${key}`)}
					value={String(totals[key])}
				/>
			))}
			<Fact
				name={t("career.trajectory.objectives")}
				value={t("career.trajectory.objectivesMet", {
					met,
					total: met + count(({ objectives }) => objectives.missed),
				})}
			/>
		</dl>
	);
}

function StintRow({
	stint,
	next,
	current,
	deciding,
	season,
	teamName,
}: {
	stint: Stint;
	/** The stretch after this one, if any. */
	next: Stint | undefined;
	/** The user still manages the club. */
	current: boolean;
	/** Its board still has objectives to resolve. */
	deciding: boolean;
	season: SeasonOverview;
	teamName: (id: string) => string;
}) {
	const { t, i18n } = useTranslation();
	const { year, team, from, to, objectives, trophies, sacked } = stint;
	const date = (day: number) => dayDate(year, day, i18n.language);
	const club = teamName(team);
	const left = to !== null || (next !== undefined && next.team !== team);
	const total = objectives.met + objectives.missed;
	const places = finalPlaces(season, stint);
	return (
		<tr className="border-canvas border-b align-top last:border-b-0">
			<td className="px-3 py-2.5 font-semibold tabular-nums">{year}</td>
			<th scope="row" className="px-3 py-2.5 text-left font-normal">
				<span className="flex min-w-0 items-start gap-2.5">
					<span aria-hidden="true" className="shrink-0">
						<TeamCrest id={team} name={club} className="h-6 w-8 shrink-0" />
					</span>
					<span className="min-w-0 leading-tight">
						<span className="block font-semibold">{club}</span>
						{from > 0 && (
							<span className="block text-[12px] text-muted">
								{t("career.trajectory.arrived", { date: date(from) })}
							</span>
						)}
						{sacked ? (
							<span className="block text-[12px] text-bad">
								{t("career.trajectory.sacked", { date: date(to ?? 0) })}
							</span>
						) : (
							left && (
								<span className="block text-[12px] text-muted">
									{to === null
										? t("career.trajectory.leftAtEnd")
										: t("career.trajectory.left", { date: date(to) })}
								</span>
							)
						)}
						{current && (
							<span className="block text-[12px] text-action">
								{t("career.trajectory.current")}
							</span>
						)}
					</span>
				</span>
			</th>
			<td className="px-3 py-2.5">
				{places.length ? (
					<ul className="grid gap-1 leading-tight">
						{places.map((result) => (
							<li key={`${result.competition}/${result.stage}`}>
								<b className="font-semibold">
									{t("career.home.placement", { n: result.rank })}
								</b>{" "}
								<span className="text-[13px] text-muted">
									{whereText(t, season, result)}
								</span>
							</li>
						))}
					</ul>
				) : (
					<span className="text-muted">{t("career.trajectory.noResults")}</span>
				)}
			</td>
			<td className="px-3 py-2.5 tabular-nums">
				{total ? (
					t("career.trajectory.objectivesMet", { met: objectives.met, total })
				) : (
					<span className="text-muted">
						{t(
							deciding
								? "career.trajectory.undecided"
								: "career.trajectory.noObjectives",
						)}
					</span>
				)}
			</td>
			<td className="px-3 py-2.5">
				{trophies.length ? (
					<ul className="grid gap-1 leading-tight">
						{trophies.map((id) => (
							<li key={id} className="flex items-center gap-1.5">
								<span aria-hidden="true">
									<LeagueLogo
										id={competitionLogoId(id)}
										name={competitionName(t, id)}
										className="size-5"
									/>
								</span>
								{competitionName(t, id)}
							</li>
						))}
					</ul>
				) : (
					<span className="text-muted">
						{t("career.trajectory.noTrophies")}
					</span>
				)}
			</td>
		</tr>
	);
}

const COLUMNS = [
	"season",
	"club",
	"results",
	"objectives",
	"trophies",
] as const;

/** The clubs of the career, the latest first; the list is what scrolls. */
export function TrajectoryList({
	trajectory,
	season,
	teamName,
	hasClub,
	deciding = false,
}: {
	trajectory: CareerTrajectory;
	season: SeasonOverview;
	teamName: (id: string) => string;
	hasClub: boolean;
	/** The current club's board still has objectives to resolve. */
	deciding?: boolean;
}) {
	const { t } = useTranslation();
	const stints = shownStints(trajectory.stints);
	return (
		<Panel title={t("career.trajectory.clubs")} className="flex-1">
			<div className="scroll-edge min-h-0 bg-panel">
				<table className="w-full table-fixed border-collapse text-[14px] leading-tight">
					<colgroup>
						<col className="w-24" />
						<col className="w-[26%]" />
						<col />
						<col className="w-28" />
						<col className="w-[18%]" />
					</colgroup>
					<thead className="sticky top-0 z-10 bg-panel text-left text-[12px] text-muted">
						<tr>
							{COLUMNS.map((column) => (
								<th
									key={column}
									scope="col"
									className="px-3 py-2 font-semibold"
								>
									{t(`career.trajectory.${column}`)}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{stints.map((stint, index) => (
							<StintRow
								key={`${stint.year}/${stint.team}/${stint.from}`}
								stint={stint}
								next={stints[index - 1]}
								current={hasClub && index === 0}
								deciding={deciding && index === 0}
								season={season}
								teamName={teamName}
							/>
						))}
					</tbody>
				</table>
			</div>
		</Panel>
	);
}

/** The reputation and the totals, beside the list. */
function ManagerSummary({
	career,
	trajectory,
}: {
	career: CareerOverview;
	trajectory: CareerTrajectory;
}) {
	const { t } = useTranslation();
	return (
		<div className="flex min-w-0 flex-col gap-[clamp(12px,2vh,24px)]">
			<ReputationPanel reputation={career.reputation} />
			<Panel title={t("career.trajectory.totals")}>
				<CareerTotals
					stints={trajectory.stints}
					className={cn(box, "grid-cols-2")}
				/>
			</Panel>
		</div>
	);
}

export function TrajectoryScreen() {
	const { t } = useTranslation();
	const session = useCareerSession()?.session;
	return (
		<section className="flex h-full min-h-0 flex-col gap-[clamp(10px,1.6vh,20px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]">
			<h1 className="font-bold font-display text-[clamp(29px,2.5vw,48px)] uppercase leading-none tracking-heading">
				{t("shell.nav.trajectory")}
			</h1>
			{session !== undefined && <Trajectory session={session} />}
		</section>
	);
}

function Trajectory({ session }: { session: number }) {
	const overview = useSeasonOverview(session);
	const teamName = useTeamNames(session);
	const trajectory = useTrajectory(session);
	const career = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.overview",
			sessionId: session,
			params: {},
		},
		{ affectedBy: never },
	);
	const error = overview.error ?? trajectory.error ?? career.error;
	if (error) return <CoreErrorMessage error={error} />;
	if (!overview.data || !trajectory.data || !career.data) return null;
	return (
		<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_clamp(280px,24vw,400px)] gap-x-[clamp(12px,1.4vw,24px)]">
			<TrajectoryList
				trajectory={trajectory.data}
				season={overview.data}
				teamName={teamName}
				hasClub={!career.data.sacked}
				deciding={
					!career.data.sacked &&
					career.data.objectives.some(({ status }) => status === "pending")
				}
			/>
			<ManagerSummary career={career.data} trajectory={trajectory.data} />
		</div>
	);
}
