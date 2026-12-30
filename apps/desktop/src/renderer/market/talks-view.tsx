import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, type RefObject, useRef } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { useGameDate, useSeasonYear } from "../careers/career-session";
import { dayDate } from "../competition/names";
import { CoreErrorMessage } from "../core";
import type { DatabasePlayer } from "../database/database-filters";
import { PostIcon } from "../database/staff-person";
import type { Member } from "../database/staff-table";
import { TeamCrest } from "../draft/team-crest";
import { useMoney } from "../money";
import { useStaffName } from "./director";
import { Mark } from "./mark";
import {
	useClosedTalks,
	useNegotiations,
	useReceivedOpinions,
} from "./market-data";
import { NoTalks } from "./no-talks";
import { PersonCut } from "./person-cut";
import {
	type CellState,
	type CellWords,
	type ClosedTalk,
	closedCells,
	type OpenTalk,
	openCells,
	otherClub,
	type TalkCell,
	type TalkCells,
} from "./talk-cells";
import { isBefore } from "./window-text";

// Negotiations (plan 17, G1 and G2; #1887): a signing needs the yes of three,
// and each has a column. Nothing is answered here: a row opens the card.

/** Who a negotiation is about, and the offer to open their card on. */
export interface TalkCall {
	readonly player?: string;
	readonly staff?: string;
	readonly offer: string;
	readonly trigger: HTMLElement;
	/** The row of that offer, wherever it is by the time the card closes. */
	readonly fallback: RefObject<HTMLElement | null>;
}

const COLUMNS =
	"grid grid-cols-[206px_repeat(3,minmax(0,1fr))_78px] gap-x-[3px]";

/** A negotiation as its row tells it. */
export interface TalkLine {
	readonly talk: OpenTalk | ClosedTalk;
	readonly cells: TalkCells;
	readonly group: "turn" | "waiting" | "over";
	/** Whether the person ends where the offer said. */
	readonly lost: boolean;
}

export function useTalkRows(team: string, teamName: CellWords["teamName"]) {
	const { t } = useTranslation();
	const { money, short } = useMoney();
	const staffName = useStaffName();
	const open = useNegotiations();
	const closed = useClosedTalks();
	const talks = (open.data ?? []).filter(
		({ status }) => status === "your-turn" || status === "waiting",
	);
	const opinions = useReceivedOpinions(
		talks.flatMap((talk) =>
			talk.from !== team && "player" in talk ? [talk.player] : [],
		),
	);
	const error = open.error ?? closed.error ?? opinions.error;
	if (error || !open.data || !closed.data || !opinions.said)
		return { error, rows: undefined };
	const { said } = opinions;
	const words = { t, money, short, teamName, team, staffName };
	const rows = [
		...talks.map(
			(talk): TalkLine => ({
				talk,
				cells: openCells(talk, said.get(talk.offerId), words),
				group: talk.status === "your-turn" ? "turn" : "waiting",
				lost: false,
			}),
		),
		...closed.data.map(
			(talk): TalkLine => ({
				talk,
				cells: closedCells(talk, words),
				group: "over",
				lost: talk.outcome !== "signed",
			}),
		),
	];
	return { error: null, rows };
}

const GROUPS = ["turn", "waiting", "over"] as const;

export function TalksView({
	team,
	teamName,
	players,
	members,
	onOpen,
	onSearch,
}: {
	/** The user's club. */
	team: string;
	teamName: (team: string) => string;
	players: readonly DatabasePlayer[];
	members: readonly Member[];
	onOpen: (call: TalkCall) => void;
	/** To the players, from the view without negotiations. */
	onSearch: () => void;
}) {
	const { t } = useTranslation();
	const { rows, error } = useTalkRows(team, teamName);
	const year = useSeasonYear() ?? 0;
	const list = useRef<HTMLDivElement>(null);
	if (error) return <CoreErrorMessage error={error} />;
	if (!rows) return <p role="status">{t("draft.loading")}</p>;
	if (!rows.length)
		return <NoTalks team={team} players={players} onSearch={onSearch} />;
	const groups = GROUPS.filter((group) =>
		rows.some((row) => row.group === group),
	);
	return (
		<div className="flex min-h-0 flex-1 flex-col pt-2">
			<div
				ref={list}
				className="scroll-edge relative flex min-h-0 flex-1 flex-col gap-5 pr-3"
			>
				{groups.map((group) => (
					<section
						key={group}
						aria-label={t(`market.talks.${group}`)}
						className="grid shrink-0 gap-2"
					>
						<div className={cn(COLUMNS, "items-end leading-none")}>
							<h2 className="font-semibold text-[15px]">
								{t(`market.talks.${group}`)}
							</h2>
							{group === groups[0] && <Heads team={team} teamName={teamName} />}
						</div>
						<ul className="grid gap-1.5">
							{rows
								.filter((row) => row.group === group)
								.map((row) => (
									<li key={row.talk.offerId}>
										<TalkRow
											row={row}
											year={year}
											team={team}
											teamName={teamName}
											players={players}
											members={members}
											onOpen={(call) =>
												onOpen({
													...call,
													fallback: rowIn(list, call.offer),
												})
											}
										/>
									</li>
								))}
						</ul>
					</section>
				))}
			</div>
		</div>
	);
}

/** An answer moves a row to another group: it is looked for when asked. */
const rowIn = (
	list: RefObject<HTMLElement | null>,
	offer: string,
): RefObject<HTMLElement | null> => ({
	get current() {
		const rows = list.current?.querySelectorAll<HTMLElement>("[data-offer]");
		return [...(rows ?? [])].find((row) => row.dataset.offer === offer) ?? null;
	},
});

/** Over the first rows, each where the text of its column starts. */
function Heads({
	team,
	teamName,
}: {
	team: string;
	teamName: (team: string) => string;
}) {
	const { t } = useTranslation();
	return (
		<span aria-hidden="true" className="contents text-[14px] text-muted">
			<span className="pl-[58px]">{t("market.talks.club")}</span>
			<span className="flex items-center gap-2 pl-3.5">
				{t("market.talks.you")}
				<TeamCrest id={team} name={teamName(team)} className="h-4 w-5" />
			</span>
			<span className="pl-3">{t("market.talks.person")}</span>
		</span>
	);
}

export function TalkRow({
	row: { talk, cells, group, lost },
	year,
	team,
	teamName,
	players,
	members,
	onOpen,
}: {
	row: TalkLine;
	year: number;
	team: string;
	teamName: (team: string) => string;
	players: readonly DatabasePlayer[];
	members: readonly Member[];
	onOpen: (call: Omit<TalkCall, "fallback">) => void;
}) {
	const { t } = useTranslation();
	const isOver = group === "over";
	const player =
		"player" in talk ? players.find(({ id }) => id === talk.player) : undefined;
	const member =
		"staff" in talk ? members.find(({ id }) => id === talk.staff) : undefined;
	const person = player ?? member;
	if (!person) return null;
	const club = otherClub(talk, team);
	return (
		<button
			type="button"
			data-offer={talk.offerId}
			onClick={({ currentTarget }) =>
				onOpen({
					...(player ? { player: player.id } : { staff: person.id }),
					offer: talk.offerId,
					trigger: currentTarget,
				})
			}
			className={cn(
				COLUMNS,
				"press group w-full cursor-pointer grid-rows-[100%] text-left",
				isOver ? "h-[42px]" : "h-14",
			)}
		>
			<Who
				talk={talk}
				person={person}
				player={player}
				isOver={isOver}
				lost={lost}
			/>
			<Cell
				cell={cells.club}
				who={club === null ? "" : teamName(club)}
				crest={
					club !== null && (
						<TeamCrest
							id={club}
							name={teamName(club)}
							className={cn("shrink-0", isOver ? "h-6 w-7" : "h-8 w-9")}
						/>
					)
				}
				isOver={isOver}
			/>
			<Cell cell={cells.you} who={t("market.talks.you")} isOver={isOver} />
			<Cell
				cell={cells.person}
				who={player ? t("market.talks.person") : person.handle}
				isOver={isOver}
			/>
			<Deadline day={talk.day} group={group} year={year} />
		</button>
	);
}

/** The photo, the name and, while it goes on, what they play or would do. */
function Who({
	talk,
	person,
	player,
	isOver,
	lost,
}: {
	talk: TalkLine["talk"];
	person: DatabasePlayer | Member;
	player: DatabasePlayer | undefined;
	isOver: boolean;
	lost: boolean;
}) {
	const { t } = useTranslation();
	return (
		<span className="flex min-w-0 items-center gap-3 bg-panel group-hover:bg-surface">
			<PersonCut
				person={person}
				kind={player ? "player" : "staff"}
				className={cn(
					"h-full",
					isOver ? "w-[42px]" : "w-14",
					lost && "opacity-60 grayscale",
				)}
			/>
			<span className="grid min-w-0 flex-1 gap-1 pr-2 leading-none">
				<b className="truncate pb-0.5 font-semibold text-[16px]">
					{person.handle}{" "}
				</b>
				{!isOver && (
					<span className="flex items-center gap-1.5 text-[13px] text-muted">
						{player && (
							<>
								<GameRoleIcon role={player.role} size={16} />
								{t(`market.role.${player.role}`)}{" "}
							</>
						)}
						{"staff" in talk && (
							<>
								<PostIcon
									post={talk.post.role}
									position={
										"position" in talk.post ? talk.post.position : undefined
									}
								/>
								{t(`staff.role.${talk.post.role}`)}{" "}
							</>
						)}
					</span>
				)}
			</span>
		</span>
	);
}

/** `next` is a day before the next one played: the sidebar is already past it. */
const WHEN = {
	turn: { never: "anyDay", next: "untilNext", on: "until" },
	waiting: { never: null, next: "choosesNext", on: "chooses" },
	over: { never: null, next: null, on: null },
} as const;

function Deadline({
	day,
	group,
	year,
}: {
	day: number | null;
	group: TalkLine["group"];
	year: number;
}) {
	const { t, i18n } = useTranslation();
	const today = useGameDate();
	const when =
		day === null ? "never" : isBefore(year, day, today) ? "next" : "on";
	const label = WHEN[group][when];
	const date =
		day !== null && (when === "on" || group === "over")
			? dayDate(year, day, i18n.language)
			: null;
	return (
		<span
			className={cn(
				"grid content-center justify-items-end text-right text-[13px] leading-tight",
				group === "over" && "text-muted",
				group === "turn" && day !== null && "text-warn",
			)}
		>
			{label && <span>{t(`market.talks.${label}`)} </span>}
			{date && <span>{date}</span>}
		</span>
	);
}

const TINT: Record<CellState, string> = {
	yes: "bg-[color-mix(in_srgb,var(--color-good)_20%,var(--color-panel))]",
	no: "bg-[color-mix(in_srgb,var(--color-bad)_22%,var(--color-panel))]",
	wait: "bg-[color-mix(in_srgb,var(--color-series-3)_24%,var(--color-panel))]",
	asks: "bg-[color-mix(in_srgb,var(--color-warn)_20%,var(--color-panel))]",
	turn: "border-2 border-action bg-surface group-hover:bg-action group-hover:text-on-action",
	none: "bg-panel/50 text-muted",
};

function Cell({
	cell: { state, text, amount },
	who,
	crest,
	isOver,
}: {
	cell: TalkCell;
	/** Read before what they say: the columns are only seen. */
	who: string;
	crest?: ReactNode;
	isOver: boolean;
}) {
	const { t } = useTranslation();
	if (!text) return <span className={TINT.none} />;
	const inLine = isOver || !amount;
	return (
		<span
			className={cn(
				"flex min-w-0 items-center gap-2.5 px-3 text-[14px] leading-tight",
				TINT[state],
			)}
		>
			{crest}
			<span className="min-w-0 flex-1">
				{who && <span className="sr-only">{`${who}: `}</span>}
				{state === "turn" ? (
					<>
						<b className="block font-bold text-[16px] text-action group-hover:text-on-action">
							{t("market.talk.answer")}{" "}
						</b>
						<span className="text-[13px]">{text} </span>
					</>
				) : (
					<>
						<span className={cn(!inLine && "block text-[13px]")}>{text} </span>
						{amount && (
							<b
								className={
									inLine
										? "whitespace-nowrap font-semibold"
										: "block font-bold text-[16px] tabular-nums"
								}
							>
								{amount}{" "}
							</b>
						)}
					</>
				)}
			</span>
			<Mark state={state} size={isOver ? 18 : 22} />
		</span>
	);
}
