import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import { useGameDate, useSeasonYear } from "../../careers/career-session";
import { useOpenOffers } from "../../careers/offers";
import { useSeasonCommand } from "../../careers/season-command";
import { dayDate } from "../../competition/names";
import type { SeasonHandle } from "../../competition/season";
import { CoreErrorMessage } from "../../core";
import { Photo } from "../../database/staff-person";
import { useSearches } from "../market-data";
import { daysTo } from "../window-text";
import { type ListProps, nameIn, OpenList } from "./open-list";
import { listId, type SearchList } from "./search-text";

// Mercado > Búsquedas (plan 58, step 3; #2118): who is out and until when, and
// the last lists, one of them open.

interface SearchesProps extends ListProps {
	readonly season: SeasonHandle;
	/** The list another screen opens it on. */
	readonly first: string | undefined;
}

export function SearchesView({ first, ...props }: SearchesProps) {
	const { t } = useTranslation();
	const { data, error } = useSearches();
	const [picked, setPicked] = useState(first);
	if (error) return <CoreErrorMessage error={error} />;
	if (data === undefined) return <p role="status">{t("draft.loading")}</p>;
	if (!data) return null;
	const { running, lists } = data;
	const open = lists.find((list) => listId(list) === picked) ?? lists[0];
	return (
		<div className="grid min-h-0 flex-1 grid-cols-[clamp(236px,20vw,330px)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-[clamp(10px,1vw,16px)]">
			<div className="scroll-edge flex min-h-0 flex-col gap-4">
				{running.length > 0 && (
					<section
						aria-label={t("market.search.running")}
						className="grid gap-2"
					>
						<Heading>{t("market.search.running")}</Heading>
						<ul className="grid gap-1.5">
							{running.map((search) => (
								<Running
									key={search.person}
									search={search}
									name={nameIn(props.members, search.person)}
									season={props.season}
								/>
							))}
						</ul>
					</section>
				)}
				{lists.length > 0 && (
					<section aria-label={t("market.search.lists")} className="grid gap-2">
						<Heading>{t("market.search.lists")}</Heading>
						<ul className="grid gap-1.5">
							{lists.map((list) => (
								<li key={listId(list)}>
									<ListChoice
										list={list}
										name={nameIn(props.members, list.person)}
										isOpen={list === open}
										onOpen={() => setPicked(listId(list))}
									/>
								</li>
							))}
						</ul>
					</section>
				)}
			</div>
			{open ? (
				<OpenList key={listId(open)} list={open} {...props} />
			) : (
				<NoLists
					isWaiting={running.length > 0}
					blocked={props.blocked}
					onOrder={() => props.onOrder()}
				/>
			)}
		</div>
	);
}

const Heading = ({ children }: { children: string }) => (
	<h2 className="font-semibold text-[15px] leading-none">{children}</h2>
);

/** Who is out, for whom, until when and the way to call them back. */
function Running({
	search: { person, need, until },
	name,
	season,
}: {
	search: Pick<SearchList, "person" | "need" | "until">;
	name: string;
	season: SeasonHandle;
}) {
	const { t, i18n } = useTranslation();
	const year = useSeasonYear() ?? 0;
	const left = daysTo(year, until, useGameDate());
	const { send, sending, error } = useSeasonCommand(season);
	// While the career plays, the core only takes the days it plays.
	const locked = useOpenOffers() === null;
	return (
		<li className="grid gap-2 bg-panel p-2">
			<div className="flex items-center gap-3">
				<Photo person={{ id: person, name }} size="h-14 w-11" />
				<div className="grid min-w-0 flex-1 gap-1 leading-tight">
					<b className="truncate font-semibold text-[15px]">{name}</b>
					<span className="flex items-center gap-1.5 text-[14px]">
						<GameRoleIcon role={need.role} size={16} />
						{t("market.search.wants", {
							role: t(`market.role.${need.role}`),
						})}
					</span>
				</div>
			</div>
			<div className="flex items-center justify-between gap-2">
				<span className="grid gap-0.5 text-[13px] leading-tight">
					<b className="font-semibold text-[15px] tabular-nums">
						{left > 0
							? t("market.search.left", { count: left })
							: t("market.search.leftNext")}
					</b>
					<span className="text-muted">
						{t("market.search.back", {
							date: dayDate(year, until, i18n.language),
						})}
					</span>
				</span>
				<Button
					variant="secondary"
					disabled={locked || sending}
					aria-label={t("market.search.cancelOf", { name })}
					onClick={() =>
						void send({ kind: "search.cancel", payload: { person } })
					}
					className="px-2.5 py-1 text-[14px]"
				>
					{t("market.search.cancel")}
				</Button>
			</div>
			{error && <CoreErrorMessage error={error} />}
		</li>
	);
}

/** How many names there are, or that there is nobody. */
function useCount() {
	const { t } = useTranslation();
	return ({ found }: SearchList) =>
		"candidates" in found
			? t("market.search.names", { count: found.candidates.length })
			: t("market.search.nobody");
}

function ListChoice({
	list,
	name,
	isOpen,
	onOpen,
}: {
	list: SearchList;
	name: string;
	isOpen: boolean;
	onOpen: () => void;
}) {
	const { t, i18n } = useTranslation();
	const count = useCount();
	const { need, person, year, until } = list;
	return (
		<button
			type="button"
			aria-current={isOpen}
			onClick={onOpen}
			className={cn(
				"press flex w-full cursor-pointer items-center gap-3 border p-1.5 pe-3 text-left",
				isOpen
					? "border-action bg-canvas"
					: "border-transparent bg-panel hover:bg-surface",
			)}
		>
			<Photo person={{ id: person, name }} size="h-11 w-9" />
			<span className="grid min-w-0 flex-1 gap-1 leading-tight">
				<span className="flex items-center gap-1.5 font-semibold text-[15px]">
					<GameRoleIcon role={need.role} size={16} />
					<span className={cn("truncate", isOpen && "text-action")}>
						{t(`market.role.${need.role}`)}{" "}
					</span>
				</span>
				<span className="text-[13px] text-muted">{count(list)} </span>
			</span>
			<span className="shrink-0 text-[13px] text-muted">
				{dayDate(year, until, i18n.language)}
			</span>
		</button>
	);
}

/** Before the first list. */
function NoLists({
	isWaiting,
	blocked,
	onOrder,
}: {
	isWaiting: boolean;
	blocked: string | null;
	onOrder: () => void;
}) {
	const { t } = useTranslation();
	return (
		<div className="grid place-content-center justify-items-center gap-4 bg-panel p-6 text-center">
			<h2 className="font-bold font-display text-[24px] leading-tight tracking-[-0.03em]">
				{t(isWaiting ? "market.search.waiting" : "market.search.none")}
			</h2>
			{!isWaiting && (
				<>
					<p className="max-w-[46ch] text-[15px] text-muted">
						{blocked ?? t("market.search.text")}
					</p>
					<Button disabled={blocked !== null} onClick={onOrder}>
						{t("market.search.order")}
					</Button>
				</>
			)}
		</div>
	);
}
