import {
	type ContentDatabase,
	ROLES,
	type SeasonStop,
} from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { type RefObject, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { dayDate } from "../../competition/names";
import { type SeasonOverview, todayOf } from "../../competition/season";
import { CoreErrorMessage } from "../../core";
import { databasePlayers } from "../../database/database-filters";
import { useStaffCard } from "../../database/staff-dialog";
import { SeriesContentProvider } from "../../draft/session";
import { useMarketOverview, useSearches } from "../../market/market-data";
import { listId } from "../../market/searches/search-text";
import { useTalkRows } from "../../market/talks-view";
import { useModalDialog } from "../../modal-dialog";
import { CalledPlayer } from "../home/called-player";
import type { PlayerCall } from "../home/player-alerts";
import { useWaitingMail } from "../offers";
import { MarketOpening } from "./market-opening";
import { SearchBack } from "./search-back";
import { searchesOf, stopRows } from "./stop-rows";
import { type CardCall, LastDay, StopTalks } from "./stop-talks";

// What of the market stops «Continuar» (plan 17, P8 and P9; #1743), all in one
// dialog: how long is left, what waits for the user with what happens without
// an answer and, as the market opens, what there is to work with. Its rows
// open the cards, where everything is answered.

interface MarketStopProps {
	readonly session: number;
	readonly team: string;
	readonly teamName: (team: string) => string;
	readonly content: ContentDatabase;
	readonly season: SeasonOverview;
	/** What is new: it stays listed while the dialog is open. */
	readonly news: readonly SeasonStop[];
	/** Takes the focus when what opened the dialog is gone. */
	readonly fallback: RefObject<HTMLElement | null>;
	readonly onClose: () => void;
}

export const MarketStop = (props: MarketStopProps) => (
	<SeriesContentProvider sessionId={props.session}>
		<StopDialog {...props} />
	</SeriesContentProvider>
);

const PAD = "px-[clamp(20px,2.4vw,36px)]";

/** The day itself names the dialog, before what is new in it. */
const titleOf = (news: readonly SeasonStop[]) => {
	const kinds = new Set(news.map(({ kind }) => kind));
	if (kinds.has("opens")) return "career.market.opens";
	if (kinds.has("lastDay")) return "career.market.lastDay";
	if (kinds.has("due")) return "career.market.dueDay";
	const isBack = kinds.size === 1 && kinds.has("search");
	return isBack ? "career.market.searchDay" : "career.market.news";
};

function StopDialog({
	session,
	team,
	teamName,
	content,
	season,
	news,
	fallback,
	onClose,
}: MarketStopProps) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const dialog = useRef<HTMLDialogElement>(null);
	const close = useRef<HTMLButtonElement>(null);
	const title = useId();
	const [call, setCall] = useState<PlayerCall | null>(null);
	useModalDialog(dialog, { first: close, fallback });
	const players = useMemo(() => databasePlayers(content), [content]);
	const { members, openStaff, staffCard } = useStaffCard(content);
	const talks = useTalkRows(team, teamName);
	const mail = useWaitingMail(session);
	const searches = useSearches();
	const isOpening = news.some(({ kind }) => kind === "opens");
	// As it is now: a signing made from here fills the position.
	const lastDay = season.stops?.find((stop) => stop.kind === "lastDay");
	const missing = lastDay?.missing ?? [];
	const people = { team, teamName, players, members };
	const error = talks.error ?? mail.error ?? searches.error;
	const rows = talks.rows && mail.data && stopRows(news, talks.rows, mail.data);
	const hasTalks =
		!!rows && rows.due.length + rows.waiting.length + rows.fresh.length > 0;
	const lists = searchesOf(news, searches.data);
	const isEmpty =
		!!rows &&
		!lists.length &&
		!hasTalks &&
		!rows.requests.length &&
		!missing.length &&
		!isOpening;
	const openCard = ({ player, staff, offer, trigger }: CardCall) => {
		if (player) setCall({ player, trigger, ...(offer && { offer }) });
		const member = members.find(({ id }) => id === staff);
		if (member) openStaff(member, trigger, { view: "contract" });
	};
	const toList = (list: string) => {
		onClose();
		void navigate({
			to: "/carrera/mercado",
			search: { view: "searches", list },
		});
	};
	const toMarket = () => {
		onClose();
		const [list] = lists;
		const [role] = missing;
		void navigate({
			to: "/carrera/mercado",
			search: role
				? { role }
				: hasTalks
					? { view: "talks" }
					: list
						? { view: "searches", list: listId(list) }
						: {},
		});
	};
	return (
		<dialog
			ref={dialog}
			aria-labelledby={title}
			onCancel={(e) => {
				e.preventDefault();
				onClose();
			}}
			className="m-auto max-h-[92vh] w-[min(92vw,960px)] max-w-none flex-col border border-line bg-panel p-0 text-text backdrop:bg-black/65 open:flex"
		>
			<header
				className={cn(
					PAD,
					"flex shrink-0 items-end justify-between gap-6 border-line border-b py-[clamp(14px,2.4vh,22px)]",
				)}
			>
				<h2
					id={title}
					className="font-bold font-display text-[clamp(22px,3.6vh,32px)] leading-tight tracking-[-0.03em]"
				>
					{t(titleOf(news))}
				</h2>
				<Countdown season={season} />
			</header>
			<div
				className={cn(
					PAD,
					"scroll-edge grid min-h-0 flex-1 content-start gap-[clamp(14px,2.6vh,24px)] py-[clamp(14px,2.4vh,22px)]",
				)}
			>
				{error && <CoreErrorMessage error={error} />}
				{!rows && !error && <p role="status">{t("draft.loading")}</p>}
				{isEmpty && (
					<p className="text-[15px] text-muted">{t("career.market.nothing")}</p>
				)}
				{!!missing.length && (
					<LastDay
						{...people}
						missing={ROLES.filter((role) => missing.includes(role))}
						isBlocked={lastDay?.blocked}
					/>
				)}
				{lists.length > 0 && (
					<SearchBack lists={lists} {...people} onOpen={toList} />
				)}
				{rows && (
					<StopTalks
						{...people}
						{...rows}
						year={season.year}
						onOpen={openCard}
					/>
				)}
				{isOpening && (
					<MarketOpening
						session={session}
						teamName={teamName}
						content={content}
						players={players}
						onOpen={({ person: { id }, kind }, trigger) =>
							openCard({
								...(kind === "player" ? { player: id } : { staff: id }),
								trigger,
							})
						}
					/>
				)}
			</div>
			<footer
				className={cn(
					PAD,
					"flex shrink-0 justify-end gap-3 border-line border-t py-[clamp(10px,1.8vh,16px)]",
				)}
			>
				<Button ref={close} variant="secondary" onClick={onClose}>
					{t("career.market.close")}
				</Button>
				{isOpening && (
					<Button
						variant="secondary"
						onClick={() => {
							onClose();
							void navigate({
								to: "/carrera/plantilla",
								search: { view: "contracts" },
							});
						}}
					>
						{t("career.mail.open.contracts")}
					</Button>
				)}
				<Button onClick={toMarket}>
					{t(missing.length ? "career.market.search" : "career.market.go")}
				</Button>
			</footer>
			{call && (
				<CalledPlayer
					session={session}
					content={content}
					call={call}
					fallback={close}
					onClose={() => setCall(null)}
				/>
			)}
			{staffCard}
		</dialog>
	);
}

/** «Quedan 49 días» and the date, or that it closes today. */
function Countdown({ season }: { season: SeasonOverview }) {
	const { t, i18n } = useTranslation();
	const window = useMarketOverview().data?.window;
	const today = todayOf(season);
	if (window?.status !== "open" || today === null) return null;
	const left = window.closes - today;
	return (
		<p className="grid shrink-0 justify-items-end gap-1 text-right leading-none">
			<b
				className={cn(
					"font-bold text-[clamp(18px,2.8vh,24px)] tabular-nums",
					left <= 0 && "text-warn",
				)}
			>
				{left > 0
					? t("career.market.left", { count: left })
					: t("career.market.closesToday")}
			</b>{" "}
			<span className="text-[14px] text-muted">
				{left > 0
					? t("career.market.closes", {
							date: dayDate(season.year, window.closes, i18n.language),
						})
					: t("career.market.closesNote")}
			</span>
		</p>
	);
}
