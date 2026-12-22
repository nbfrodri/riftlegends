import {
	type CareerTrajectory,
	CONTRACT_VERSION,
} from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import { LeagueLogo } from "../assets/league-logo";
import { BackButton } from "../competition/back-button";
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
import { CountryFlag } from "../draft/country-flag";
import { TeamCrest } from "../draft/team-crest";
import { useCareerSession } from "./career-session";
import { ManagerProfile, useManager } from "./club-manager";
import { Fact } from "./fact";
import { box, Panel } from "./panel";
import { ReputationPanel } from "./reputation-panel";

// «Tu trayectoria» (plan 14 §6, S8 and Y4): the manager's clubs, season by
// season, with their dates, results, objectives and trophies, and the
// reputation they give. Only the list scrolls. The page of an AI manager
// (plan 52, V1; #1762) is the same without objectives, which leave no trace.

type Stint = CareerTrajectory["stints"][number];

const never = (_: CoreFact) => false;

/** The user's trajectory, or the one of the AI manager `manager`. */
export function useTrajectory(
	sessionId: number,
	enabled = true,
	manager?: string,
) {
	return useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.trajectory",
			sessionId,
			params: manager === undefined ? {} : { manager },
		},
		{ affectedBy: never, enabled },
	);
}

/** The verdicts of a stretch, none for an AI manager. */
const verdicts = ({ objectives }: Stint) =>
	objectives ? objectives.met + objectives.missed : 0;

/**
 * The stretches worth a row, the latest first. A club left on the day its
 * season opened, by an offer of the preseason, played nothing in it.
 */
const shownStints = (stints: readonly Stint[]) =>
	[...stints]
		.reverse()
		.filter(
			(stint) =>
				stint.from !== stint.to || stint.results.length + verdicts(stint) > 0,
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
	const met = count(({ objectives }) => objectives?.met ?? 0);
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
			{stints.some(({ objectives }) => objectives) && (
				<Fact
					name={t("career.trajectory.objectives")}
					value={t("career.trajectory.objectivesMet", {
						met,
						total: count(verdicts),
					})}
				/>
			)}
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
	const total = verdicts(stint);
	/** The user is told of themselves; an AI manager, in the third person. */
	const moved = (key: "arrived" | "left", day: number) =>
		t(objectives ? `career.trajectory.${key}` : `career.manager.${key}`, {
			date: date(day),
		});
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
								{moved("arrived", from)}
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
										: moved("left", to)}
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
			{objectives && (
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
			)}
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
const WIDTHS: Partial<Record<(typeof COLUMNS)[number], string>> = {
	season: "w-24",
	club: "w-[26%]",
	objectives: "w-28",
	trophies: "w-[18%]",
};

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
	const judged = trajectory.stints.some(({ objectives }) => objectives);
	const columns = COLUMNS.filter((column) => judged || column !== "objectives");
	if (!stints.length)
		return (
			<Panel title={t("career.trajectory.clubs")} className="flex-1">
				<p className="text-muted">{t("career.manager.noClubs")}</p>
			</Panel>
		);
	return (
		<Panel title={t("career.trajectory.clubs")} className="flex-1">
			<div className="scroll-edge min-h-0 bg-panel">
				<table className="w-full table-fixed border-collapse text-[14px] leading-tight">
					<colgroup>
						{columns.map((column) => (
							<col key={column} className={WIDTHS[column]} />
						))}
					</colgroup>
					<thead className="sticky top-0 z-10 bg-panel text-left text-[12px] text-muted">
						<tr>
							{columns.map((column) => (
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

/** The list with the reputation and the totals beside it. */
function TrajectoryPage({
	list,
	children,
	stints,
}: {
	list: ReactNode;
	/** The reputation, and what else goes over the totals. */
	children: ReactNode;
	stints: readonly Stint[];
}) {
	const { t } = useTranslation();
	return (
		<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_clamp(280px,24vw,400px)] gap-x-[clamp(12px,1.4vw,24px)]">
			{list}
			<div className="flex min-w-0 flex-col gap-[clamp(12px,2vh,24px)]">
				{children}
				<Panel title={t("career.trajectory.totals")}>
					<CareerTotals stints={stints} className={cn(box, "grid-cols-2")} />
				</Panel>
			</div>
		</div>
	);
}

const page =
	"flex h-full min-h-0 flex-col gap-[clamp(10px,1.6vh,20px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]";
const heading =
	"font-bold font-display text-[clamp(29px,2.5vw,48px)] leading-none tracking-heading";

export function TrajectoryScreen() {
	const { t } = useTranslation();
	const session = useCareerSession()?.session;
	return (
		<section className={page}>
			<h1 className={cn(heading, "uppercase")}>{t("shell.nav.trajectory")}</h1>
			{session !== undefined && <Trajectory session={session} />}
		</section>
	);
}

/** `/carrera/manager/$manager`: the trajectory of a manager of the AI. */
export function ManagerScreen({ manager }: { manager: string }) {
	const session = useCareerSession()?.session;
	return (
		<section className={page}>
			{session !== undefined && (
				<ManagerTrajectory session={session} id={manager} />
			)}
		</section>
	);
}

function ManagerTrajectory({ session, id }: { session: number; id: string }) {
	const { t } = useTranslation();
	const overview = useSeasonOverview(session);
	const teamName = useTeamNames(session);
	const trajectory = useTrajectory(session, true, id);
	const { data: manager, ...asked } = useManager(session, { manager: id });
	const error = overview.error ?? trajectory.error ?? asked.error;
	if (error) return <CoreErrorMessage error={error} />;
	if (!overview.data || manager === undefined || trajectory.isPending)
		return null;
	const known = manager?.kind === "ai" && trajectory.data ? manager : null;
	return (
		<>
			<header className="flex items-center gap-3">
				{known && (
					<>
						<h1 className={cn(heading, "min-w-0")}>{known.nick}</h1>
						<CountryFlag
							country={known.nationality}
							className="h-[18px] w-[27px]"
						/>
					</>
				)}
				<BackButton className="ms-auto" />
			</header>
			{known && trajectory.data ? (
				<TrajectoryPage
					stints={trajectory.data.stints}
					list={
						<TrajectoryList
							trajectory={trajectory.data}
							season={overview.data}
							teamName={teamName}
							hasClub={known.team !== null}
						/>
					}
				>
					<Panel title={t("career.manager.profile")}>
						<div className={cn(box, "text-[14px] leading-tight")}>
							<ManagerProfile profile={known.profile} />
						</div>
					</Panel>
					<ReputationPanel reputation={known.reputation} own={false} />
				</TrajectoryPage>
			) : (
				<p className="text-muted">{t("career.manager.retired")}</p>
			)}
		</>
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
		<TrajectoryPage
			stints={trajectory.data.stints}
			list={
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
			}
		>
			<ReputationPanel reputation={career.data.reputation} />
		</TrajectoryPage>
	);
}
