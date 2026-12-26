import type { ContentDatabase, MarketMoves } from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useMemo, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { LeagueLogo } from "../assets/league-logo";
import { dayDate } from "../competition/names";
import { CoreErrorMessage } from "../core";
import type { DatabasePlayer } from "../database/database-filters";
import { CountryFlag } from "../draft/country-flag";
import { TeamCrest } from "../draft/team-crest";
import { useMoney } from "../money";
import { useMoves } from "./market-data";
import {
	type Move,
	movesByClub,
	movesOf,
	reasonText,
	topMove,
} from "./move-rows";
import { PersonBust, PersonCut } from "./person-cut";
import { dayText } from "./window-text";

// Moves (plan 17, V1; #1888): every club of a league, who joins above, who
// leaves below and what it has spent. The foot tells the one chosen, and opens
// their card.

type Teams = ContentDatabase["teams"];

interface MovesProps {
	/** The user's club, if they have one. */
	mine: string | undefined;
	/** In the order of their leagues. */
	teams: Teams;
	teamName: (team: string) => string;
	players: readonly DatabasePlayer[];
	onOpen: (player: DatabasePlayer, trigger: HTMLElement) => void;
}

export function MovesView(props: MovesProps) {
	const { t } = useTranslation();
	const { data, error } = useMoves();
	if (error) return <CoreErrorMessage error={error} />;
	if (!data) return <p role="status">{t("draft.loading")}</p>;
	return <Leagues view={data} {...props} />;
}

function Leagues({
	view,
	mine,
	teams,
	teamName,
	players,
	onOpen,
}: MovesProps & { view: MarketMoves }) {
	const { t, i18n } = useTranslation();
	const { short } = useMoney();
	const leagues = [...new Set(teams.flatMap(({ league }) => league ?? []))];
	const [league, setLeague] = useState(
		() => teams.find(({ id }) => id === mine)?.league ?? leagues[0] ?? "",
	);
	const [picked, setPicked] = useState<string>();
	const all = useMemo(() => movesOf(view, players), [view, players]);
	const clubs = teams.filter((team) => team.league === league);
	const ids = new Set<string | null>(clubs.map(({ id }) => id));
	const since = view.leagues.find((own) => own.league === league)?.since;
	const here = all.filter(
		({ from, to, day }) =>
			(ids.has(from) || ids.has(to)) &&
			(day === null || since === undefined || day >= since),
	);
	const rows = movesByClub(
		here,
		clubs.map(({ id }) => id),
	);
	const most = Math.max(1, ...rows.map(({ spent }) => spent));
	const chosen = here.find(({ key }) => key === picked) ?? topMove(here);
	const signings = here.filter(({ to }) => ids.has(to));
	const date =
		since === undefined ? "" : dayText(view.year, since, i18n.language);
	const wall = { chosen: chosen?.key, onPick: setPicked };
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3">
			<div className="flex shrink-0 items-center justify-between gap-4">
				<SegmentedControl
					label={t("market.moves.league")}
					value={league}
					onChange={setLeague}
					className="text-[13px]"
					options={leagues.map((id) => ({
						value: id,
						label: id,
						icon: <LeagueLogo id={id} name="" className="size-4" />,
					}))}
				/>
				{date && (
					<p className="text-[15px] text-muted">
						{here.length ? (
							<Trans
								t={t}
								i18nKey="market.moves.summary"
								values={{
									signings: t("market.moves.signings", {
										count: signings.length,
									}),
									amount: short(
										signings.reduce((sum, { fee }) => sum + fee, 0),
									),
									date,
								}}
								components={{
									b: <b className="font-semibold text-text" />,
								}}
							/>
						) : (
							t("market.moves.since", { date })
						)}
					</p>
				)}
			</div>
			<div className="relative flex min-h-0 flex-1">
				<ul
					className="grid min-h-0 flex-1 gap-1.5"
					style={{
						gridTemplateColumns: `repeat(${clubs.length}, minmax(0, 1fr))`,
					}}
				>
					{rows.map(({ club, arrivals, departures, spent }) => (
						<li
							key={club}
							aria-label={teamName(club)}
							className={cn(
								"grid min-h-0 grid-rows-[minmax(0,1fr)_84px_minmax(0,1fr)]",
								club === mine ? "bg-surface" : "bg-panel",
							)}
						>
							<Wall moves={arrivals} side="in" {...wall} />
							<Tooltip content={teamName(club)}>
								<div className="flex min-w-0 flex-col items-center justify-center gap-2 bg-canvas/60">
									<TeamCrest
										id={club}
										name={teamName(club)}
										className="h-9 w-12 max-w-full"
									/>
									<span
										className={cn(
											"whitespace-nowrap text-[13px] leading-none tabular-nums",
											spent ? "font-semibold" : "text-muted",
										)}
									>
										{spent ? short(spent) : t("market.moves.noSpend")}
									</span>
									<span
										aria-hidden="true"
										className="-mt-0.5 h-1.5 w-[72%] bg-line/50"
									>
										<span
											className="block h-full bg-spent"
											style={{ width: `${(spent / most) * 100}%` }}
										/>
									</span>
								</div>
							</Tooltip>
							<Wall moves={departures} side="out" {...wall} />
						</li>
					))}
				</ul>
				{!here.length && <Nobody />}
			</div>
			{chosen && (
				<Chosen move={chosen} year={view.year} {...{ teamName, onOpen }} />
			)}
		</div>
	);
}

/** Over the room of who joins, above the crests. */
function Nobody() {
	const { t } = useTranslation();
	return (
		<div className="absolute inset-x-0 top-0 grid h-[calc(50%-42px)] place-content-center justify-items-center gap-1.5 bg-panel text-center">
			<h2 className="font-bold font-display text-[22px] tracking-[-0.03em]">
				{t("market.moves.empty")}
			</h2>
			<p className="text-[15px] text-muted">{t("market.moves.emptyText")}</p>
		</div>
	);
}

/** Up to two are named; more only show their face, smaller the more they are. */
const faceWidth = (count: number) =>
	count > 8 ? "w-[calc(33.333%-3px)]" : "w-[calc(50%-2px)]";

function Wall({
	moves,
	side,
	chosen,
	onPick,
}: {
	moves: readonly Move[];
	side: "in" | "out";
	chosen: string | undefined;
	onPick: (key: string) => void;
}) {
	const { t } = useTranslation();
	const isIn = side === "in";
	const isNamed = moves.length <= 2;
	return (
		<ul
			aria-label={t(`market.moves.${side}`)}
			className={cn(
				"flex min-h-0 content-start justify-center gap-1 p-1.5",
				// Who joins stands on the crest.
				isIn ? "flex-wrap-reverse" : "flex-wrap",
			)}
		>
			{moves.map((move) => {
				const { key, person } = move;
				const label = `${person.handle}, ${reasonText(move, t)}`;
				const tone = !isIn && "opacity-55 grayscale";
				return (
					<li
						key={key}
						className={isNamed ? "w-full" : faceWidth(moves.length)}
					>
						<Tooltip content={label}>
							<button
								type="button"
								aria-label={label}
								aria-pressed={key === chosen}
								onClick={() => onPick(key)}
								className={cn(
									"press block w-full cursor-pointer border-2 bg-canvas",
									key === chosen
										? "border-action"
										: "border-transparent hover:border-text",
								)}
							>
								{isNamed ? (
									<>
										<PersonBust
											person={person}
											className={cn("h-[41px] w-full", tone)}
										/>
										<span
											className={cn(
												"block h-[17px] truncate text-center text-[13px] leading-[17px] tracking-[-0.02em]",
												isIn ? "font-semibold" : "text-muted",
											)}
										>
											{person.handle}
										</span>
									</>
								) : (
									<PersonCut
										person={person}
										className={cn("aspect-square w-full bg-canvas", tone)}
									/>
								)}
							</button>
						</Tooltip>
					</li>
				);
			})}
		</ul>
	);
}

function Chosen({
	move,
	year,
	teamName,
	onOpen,
}: {
	move: Move;
	year: number;
} & Pick<MovesProps, "teamName" | "onOpen">) {
	const { t, i18n } = useTranslation();
	const { short } = useMoney();
	const { person, from, to, fee, day } = move;
	const { role, nationality, handle } = person;
	return (
		<button
			type="button"
			onClick={({ currentTarget }) => onOpen(person, currentTarget)}
			className="press flex h-[76px] cursor-pointer shrink-0 items-center gap-4 bg-panel pr-5 text-left hover:bg-surface"
		>
			<PersonCut person={person} className="h-full w-[84px]" />
			<span className="grid w-[190px] shrink-0 gap-2 leading-none">
				<b className="truncate pb-0.5 font-bold font-display text-[20px] tracking-[-0.03em]">
					{handle}{" "}
				</b>
				<span className="flex items-center gap-2 text-[14px] text-muted">
					<GameRoleIcon role={role} size={16} />
					{t(`market.role.${role}`)}
					<CountryFlag country={nationality} />
				</span>
			</span>
			<End label={t("market.moves.from")} club={from} teamName={teamName} />
			<End label={t("market.moves.to")} club={to} teamName={teamName} />
			<span className="min-w-0 flex-1 pl-2 text-[15px] leading-tight">
				{reasonText(move, t)}{" "}
			</span>
			<span className="grid shrink-0 justify-items-end gap-1.5 leading-none">
				{to !== null && (
					<b className="font-bold font-display text-[24px] tracking-[-0.03em]">
						{fee ? short(fee) : t("market.moves.gratis")}{" "}
					</b>
				)}
				{day !== null && (
					<span className="text-[13px] text-muted">
						{dayDate(year, day, i18n.language)}
					</span>
				)}
			</span>
		</button>
	);
}

/** Where he comes from or goes to. */
function End({
	label,
	club,
	teamName,
}: {
	label: string;
	club: string | null;
	teamName: (team: string) => string;
}) {
	const { t } = useTranslation();
	return (
		<span className="flex w-[170px] shrink-0 items-center gap-2.5">
			{club !== null && (
				<TeamCrest
					id={club}
					name={teamName(club)}
					className="h-8 w-9 shrink-0"
				/>
			)}
			<span className="grid min-w-0 gap-1 leading-tight">
				<span className="text-[13px] text-muted leading-none">{label} </span>
				<span className="line-clamp-2 text-[14px]">
					{club === null ? t("market.moves.free") : teamName(club)}{" "}
				</span>
			</span>
		</span>
	);
}
