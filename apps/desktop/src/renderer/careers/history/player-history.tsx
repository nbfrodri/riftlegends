import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { countsOf } from "../../competition/honour-counts";
import { competitionName } from "../../competition/names";
import { useTeams } from "../../competition/season";
import { kdaRatio } from "../../competition/team/team-text";
import { useCoreQuery } from "../../core";
import { StatsError } from "../../database/stats-error";
import { useContentSet } from "../career-session";
import { Face } from "../club/club-people";
import { AwardIcon } from "./award-icon";
import { CardLink, CardsProvider } from "./card-link";
import { ClubCrest } from "./club-crest";
import { EventLogo } from "./event-logo";
import { useNames } from "./history-data";
import type { PastClub, PastPerson } from "./history-view";
import { LifeChart } from "./life-chart";
import { type LifeYear, type PlayerLife, playerLife } from "./player-life";
import { RoleMark } from "./role-mark";
import { TitleCounts } from "./title-counts";
import { type CardPerson, useContentCards } from "./use-content-cards";
import { useFinish } from "./use-finish";

const never = () => false;

/** «Carrera», in the card of a player (plan 27, #1724). */
export function PlayerHistory({
	sessionId,
	player,
	onPerson,
	onLeave,
}: {
	sessionId: number;
	player: string;
	/** Shows the card of someone else in place of his. */
	onPerson: (person: CardPerson) => void;
	/** The page of a club opens. */
	onLeave: () => void;
}) {
	const { t } = useTranslation();
	const names = useNames(sessionId);
	const teamOf = useTeams(sessionId);
	const content = useContentSet();
	const { cards } = useContentCards(sessionId, onPerson, onLeave);
	const [picked, setPicked] = useState<number>();
	const { data, error, refetch } = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.playerCareer",
			sessionId,
			params: { player, content },
		},
		{ affectedBy: never },
	);
	const life = useMemo(() => data && playerLife(names, data), [names, data]);
	if (error) return <StatsError error={error} refetch={refetch} inline />;
	if (!life) return null;
	const shown = life.years.find(({ year }) => year === (picked ?? life.last));
	const leagueOf = ({ club }: LifeYear) =>
		(club && teamOf(club.id).league) ?? null;
	if (!shown)
		return <p className="text-[15px] text-muted">{t("history.noLife")}</p>;
	return (
		<CardsProvider cards={cards}>
			<div className="flex min-h-0 flex-1 flex-col gap-3.5">
				<Won life={life} />
				<LifeChart
					life={life}
					leagueOf={(year) => {
						const league = leagueOf(year);
						return league ? competitionName(t, league) : "";
					}}
					year={shown.year}
					onPick={setPicked}
				/>
				<Year player={player} year={shown} league={leagueOf(shown)} />
				<Totals life={life} />
			</div>
		</CardsProvider>
	);
}

/** What he has won in all, and how often he was among the best. */
function Won({ life: { titles, mvps, allPros } }: { life: PlayerLife }) {
	const { t } = useTranslation();
	const counts = [
		["finalsMvp", mvps, t("history.mvp.mark")],
		["allPro1", allPros, t("history.allPro")],
	] as const;
	return (
		<div className="flex shrink-0 items-center justify-between gap-4">
			<TitleCounts
				counts={countsOf(titles)}
				none={t("history.noTitlesYet")}
				large
			/>
			<ul className="flex items-center gap-4">
				{counts.map(
					([award, count, name]) =>
						count > 0 && (
							<li key={award} className="flex items-center gap-1.5 text-[14px]">
								<AwardIcon award={award} size={22} />
								<b className="font-bold font-display text-[19px] tracking-[-0.03em]">
									{count}
								</b>
								<span className="text-muted">{name}</span>
							</li>
						),
				)}
			</ul>
		</div>
	);
}

function Year({
	player,
	year: { year, real, club, place, games, rating, five, coach },
	league,
}: {
	player: string;
	year: LifeYear;
	league: string | null;
}) {
	const { t } = useTranslation();
	const finish = useFinish();
	return (
		<section className={cn("grid gap-3", five.length > 0 && "mt-auto")}>
			<div className="flex items-center gap-3 text-[14px] text-muted">
				<h3 className="font-bold font-display text-[19px] text-text tracking-[-0.03em]">
					{year}
				</h3>
				{club ? (
					<CardLink
						kind="club"
						of={club.id}
						className="-mx-1 flex items-center gap-3 rounded-control px-1"
					>
						<ClubCrest club={club} className="h-6 w-8" />
						<b className="text-[15px] text-text">{club.name}</b>
					</CardLink>
				) : (
					<span>{t(real ? "history.noClub" : "history.idle")}</span>
				)}
				{place !== null && league && (
					<span className="flex items-center gap-1.5">
						<EventLogo competition={league} className="size-5" />
						{finish(place)}
					</span>
				)}
				{rating !== null && (
					<span>{t("history.gamesRating", { count: games, rating })}</span>
				)}
			</div>
			{club && five.length > 0 && (
				<ul
					aria-label={t("history.teamOf", { year })}
					className="grid grid-cols-6 gap-1.5"
				>
					{five.map((mate) => (
						<Mate
							key={mate.id}
							person={mate}
							club={club}
							own={mate.id === player}
						>
							<RoleMark role={mate.role} />
						</Mate>
					))}
					{coach && <Mate person={coach} club={club} kind="staff" />}
				</ul>
			)}
		</section>
	);
}

const Mate = ({
	person,
	club,
	kind = "player",
	own = false,
	children,
}: {
	person: PastPerson;
	club: PastClub;
	kind?: "player" | "staff";
	own?: boolean;
	children?: ReactNode;
}) => {
	const content = (
		<>
			<span
				aria-hidden="true"
				className="block h-[80px] overflow-hidden bg-surface"
			>
				<Face
					person={person}
					club={club}
					kind={kind}
					// In a slot as wide as this one, the figure of a coach is cut at the neck.
					className={kind === "staff" ? "mx-auto h-full w-[88px]" : "size-full"}
				/>
			</span>
			<span className="flex items-center justify-center gap-1 px-1 py-1.5">
				{children}
				<b
					className={cn(
						"truncate text-[13px] leading-tight",
						own && "text-action",
					)}
				>
					{person.name}
				</b>
			</span>
		</>
	);
	return (
		<li className="bg-canvas">
			{own ? (
				content
			) : (
				<CardLink kind={kind} of={person.id} className="block w-full">
					{content}
				</CardLink>
			)}
		</li>
	);
};

/** The figures of the career; those of the real games are not kept. */
function Totals({ life: { totals, retired } }: { life: PlayerLife }) {
	const { t, i18n } = useTranslation();
	const { games, wins, best } = totals;
	const percent = new Intl.NumberFormat(i18n.language, { style: "percent" });
	const figures = [
		["games", games],
		["won", percent.format(wins / Math.max(1, games))],
		["kda", kdaRatio(totals, i18n.language)],
		["best", best],
	] as const;
	if (!games && retired === null) return null;
	return (
		<div className="flex shrink-0 items-end justify-between border-line border-t pt-3">
			{games > 0 && (
				<dl className="flex gap-7">
					{figures.map(([key, value]) => (
						<div key={key} className="flex flex-col-reverse gap-1">
							<dt className="text-[13px] text-muted leading-none">
								{t(`history.total.${key}`)}
							</dt>
							<dd className="font-bold font-display text-[20px] leading-none tracking-[-0.03em]">
								{value}
							</dd>
						</div>
					))}
				</dl>
			)}
			{retired !== null && (
				<p className="font-semibold text-[15px]">
					{t("history.retired", { year: retired })}
				</p>
			)}
		</div>
	);
}
