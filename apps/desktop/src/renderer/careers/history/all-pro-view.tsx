import type { CareerHistory } from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useId, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { competitionName, isInternational } from "../../competition/names";
import { useTeams } from "../../competition/season";
import { CoreErrorMessage } from "../../core";
import { Face } from "../club/club-people";
import { CardLink, CardPhoto, ClubLink } from "./card-link";
import { EventLogo } from "./event-logo";
import { type AllPro, allProOf, type Names } from "./from-queries";
import { HistoryBar, type HistoryViewProps } from "./history-bar";
import { useNames, useWorldChampions, useYear } from "./history-data";
import { RoleMark } from "./role-mark";
import { YearStrip } from "./year-strip";

/** «Equipos ideales»: the three best teams of a league in a year. */
export function AllProView({
	sessionId,
	titles,
	competitions,
	own,
	search,
	onSearch,
}: HistoryViewProps) {
	const { t } = useTranslation();
	const names = useNames(sessionId);
	const teamOf = useTeams(sessionId);
	const { firstSeason, season, inPlay } = titles;
	const leagues = competitions.filter((id) => !isInternational(id));
	const home = own ? teamOf(own).league : undefined;
	const league = [search.competition, home, ...leagues].find(
		(id) => id !== undefined && leagues.includes(id),
	);
	// The one in play has none until its league ends.
	const waiting = inPlay.some(({ tournament }) => tournament === league);
	const last = waiting ? Math.max(firstSeason, season - 1) : season;
	const year = Math.max(firstSeason, search.year ?? last);
	const history = useYear(sessionId, year);
	const go = (next: { year?: number; competition?: string }) =>
		onSearch({
			view: "allPro",
			year,
			...(league !== undefined && { competition: league }),
			...next,
		});
	const worlds = useWorldChampions(names, titles);
	return (
		<>
			<HistoryBar view="allPro" onSearch={onSearch}>
				<YearStrip
					first={firstSeason}
					last={season}
					year={year}
					careerFrom={firstSeason}
					champions={worlds}
					onPick={(next) => go({ year: next })}
				/>
			</HistoryBar>
			{league !== undefined && (
				<div className="flex shrink-0 items-center justify-between gap-4">
					<h2 className="font-bold font-display text-[22px] tracking-[-0.03em]">
						{t("history.best", { league: competitionName(t, league), year })}
					</h2>
					{leagues.length > 1 && (
						<SegmentedControl
							label={t("history.league")}
							value={league}
							onChange={(next) => go({ competition: next })}
							options={leagues.map((id) => ({
								value: id,
								label: competitionName(t, id),
								icon: <EventLogo competition={id} className="size-4" />,
							}))}
							className="shrink-0 whitespace-nowrap text-[13px]"
						/>
					)}
				</div>
			)}
			{history.error && <CoreErrorMessage error={history.error} />}
			{history.data && league !== undefined && (
				<Best history={history.data} league={league} names={names} own={own} />
			)}
		</>
	);
}

const TEAMS = ["allPro1", "allPro2", "allPro3"] as const;

function Best({
	history,
	league,
	names,
	own,
}: {
	history: CareerHistory;
	league: string;
	names: Names;
	own: string | null;
}) {
	const { t } = useTranslation();
	const teams = useMemo(
		() => allProOf(names, history, league),
		[names, history, league],
	);
	if (!teams.length)
		return (
			<p className="grid min-h-0 flex-1 place-items-center bg-panel text-muted">
				{t("history.noAllPro", {
					league: competitionName(t, league),
					year: history.year,
				})}
			</p>
		);
	return (
		<div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_84px_84px] gap-2">
			{TEAMS.map((team, at) => (
				<ol
					key={team}
					aria-label={t(`history.award.${team}`)}
					className="grid min-h-0 grid-cols-5 gap-2"
				>
					{teams[at]?.map((player) =>
						at === 0 ? (
							<First key={player.id} player={player} own={own} />
						) : (
							<Other key={player.id} player={player} own={own} />
						),
					)}
				</ol>
			))}
		</div>
	);
}

interface AllProCard {
	player: AllPro;
	own: string | null;
}

/** What he is measured by, with what makes it. */
function Score({ player, className }: { player: AllPro; className: string }) {
	const { t, i18n } = useTranslation();
	const { format } = new Intl.NumberFormat(i18n.language, {
		minimumFractionDigits: 1,
	});
	return (
		<Tooltip
			focusable
			content={t("history.score", {
				rating: format(player.rating),
				bonus: format(player.bonus),
			})}
		>
			<b
				className={cn(
					"font-bold font-display tabular-nums leading-none tracking-[-0.03em]",
					className,
				)}
			>
				{format(player.score)}
			</b>
		</Tooltip>
	);
}

function First({ player, own }: AllProCard) {
	const { t } = useTranslation();
	const { club, name, role, best } = player;
	const nameId = useId();
	return (
		<li className="flex min-h-0 flex-col bg-panel">
			<CardPhoto
				kind="player"
				of={player.id}
				name={nameId}
				className="block min-h-0 flex-1 overflow-hidden bg-surface"
			>
				<Face person={player} club={club} className="size-full" />
			</CardPhoto>
			<span className="grid gap-2 p-3">
				<span className="flex items-center gap-1.5">
					<RoleMark role={role} size={20} />
					<CardLink
						kind="player"
						of={player.id}
						id={nameId}
						className={cn(
							"-mx-1 min-w-0 flex-1 truncate rounded-control px-1 text-left font-bold text-[17px]",
							club.id === own && "text-action",
						)}
					>
						{name}
					</CardLink>
					<ClubLink club={club} className="h-6 w-8" />
				</span>
				<span className="flex items-baseline justify-between">
					<Score player={player} className="text-[24px]" />
					<span className="text-[13px] text-muted">
						{t("history.bestTimes", { count: best })}
					</span>
				</span>
			</span>
		</li>
	);
}

function Other({ player, own }: AllProCard) {
	const { club, name } = player;
	const nameId = useId();
	return (
		<li className="grid min-h-0 grid-cols-[74px_minmax(0,1fr)] items-center gap-2.5 bg-panel pr-3">
			<CardPhoto
				kind="player"
				of={player.id}
				name={nameId}
				className="block h-full overflow-hidden bg-surface"
			>
				<Face person={player} club={club} className="size-full" />
			</CardPhoto>
			<span className="grid min-w-0 gap-1.5">
				<CardLink
					kind="player"
					of={player.id}
					id={nameId}
					className={cn(
						"-mx-1 truncate rounded-control px-1 text-left font-bold text-[14px] leading-tight",
						club.id === own && "text-action",
					)}
				>
					{name}
				</CardLink>
				<span className="flex items-center justify-between">
					<ClubLink club={club} className="h-5 w-7" />
					<Score player={player} className="text-[15px]" />
				</span>
			</span>
		</li>
	);
}
