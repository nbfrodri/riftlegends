import { ROLES, type Role } from "@rift-legends/contracts";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import type { DatabasePlayer } from "../../database/database-filters";
import type { Member } from "../../database/staff-table";
import { PersonCut } from "../../market/person-cut";
import { type TalkCall, type TalkLine, TalkRow } from "../../market/talks-view";
import { Starter } from "./faces";
import { useRoleList } from "./short-squad";
import type { AskedOf, StopRows } from "./stop-rows";

// The parts of a stop of the market about somebody the user has to answer or
// waits for, each with what happens if nothing is done (plan 17, P9).

interface People {
	readonly team: string;
	readonly teamName: (team: string) => string;
	readonly players: readonly DatabasePlayer[];
	readonly members: readonly Member[];
}

/** Whose card to open, and on which offer. */
export type CardCall = Omit<TalkCall, "fallback" | "offer"> & {
	readonly offer?: string;
};

/** A part of the dialog: its title and, beside it, what its people risk. */
export function Part({
	title,
	note,
	children,
}: {
	title: string;
	note?: string;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<section aria-labelledby={id} className="grid min-w-0 gap-2.5">
			<div className="flex items-baseline justify-between gap-4 leading-none">
				<h3 id={id} className="shrink-0 font-semibold text-[16px]">
					{title}
				</h3>{" "}
				{note && (
					<p className="text-right text-[14px] text-muted leading-tight">
						{note}
					</p>
				)}
			</div>
			{children}
		</section>
	);
}

export function StopTalks({
	year,
	due,
	requests,
	waiting,
	fresh,
	onOpen,
	...people
}: People & StopRows & { year: number; onOpen: (call: CardCall) => void }) {
	const { t } = useTranslation();
	const list = (rows: readonly TalkLine[]) =>
		rows.length > 0 && (
			<ul className="grid gap-1.5">
				{rows.map((row) => (
					<li key={row.talk.offerId}>
						<TalkRow row={row} year={year} {...people} onOpen={onOpen} />
					</li>
				))}
			</ul>
		);
	return (
		<>
			{due.length > 0 && (
				<Part
					title={t("career.market.due")}
					note={t("career.market.dueOffers")}
				>
					{list(due)}
				</Part>
			)}
			{requests.length > 0 && (
				<Part
					title={t("career.market.dueRequests")}
					note={t("career.market.requestsNote")}
				>
					<ul className="grid gap-1.5">
						{requests.map(({ player, asks }) => (
							<li key={player}>
								<RequestRow
									person={people.players.find(({ id }) => id === player)}
									asks={asks}
									onOpen={onOpen}
								/>
							</li>
						))}
					</ul>
				</Part>
			)}
			{waiting.length > 0 && (
				<Part
					title={t("career.market.waiting")}
					note={t("career.market.waitingNote")}
				>
					{list(waiting)}
				</Part>
			)}
			{fresh.length > 0 && (
				<Part title={t("career.market.fresh")}>{list(fresh)}</Part>
			)}
		</>
	);
}

/** Who asks and for what; their card has the answers. */
function RequestRow({
	person,
	asks,
	onOpen,
}: {
	person: DatabasePlayer | undefined;
	asks: AskedOf["asks"];
	onOpen: (call: CardCall) => void;
}) {
	const { t } = useTranslation();
	if (!person) return null;
	return (
		<button
			type="button"
			onClick={({ currentTarget }) =>
				onOpen({ player: person.id, trigger: currentTarget })
			}
			className="press flex h-14 w-full cursor-pointer items-center gap-3 bg-surface pe-3.5 text-left hover:bg-line"
		>
			<PersonCut person={person} className="h-full w-14" />
			<GameRoleIcon role={person.role} size={16} />
			<span className="min-w-0 flex-1 text-[15px]">
				{t(`career.mail.requests.${asks}`, {
					player: person.handle,
					count: 1,
				})}
			</span>
			<b className="font-bold text-[15px] text-action">
				{t("market.talk.answer")}
			</b>
		</button>
	);
}

/** The five who would play, with a hole where there is nobody. */
export function LastDay({
	team,
	players,
	missing,
	isBlocked = false,
}: People & { missing: readonly Role[]; isBlocked?: boolean | undefined }) {
	const { t } = useTranslation();
	const roleList = useRoleList();
	return (
		<div className="grid gap-2.5">
			<p className="font-semibold text-[17px] text-bad leading-tight">
				{t(isBlocked ? "career.market.short" : "career.market.mayBeShort", {
					roles: roleList(missing),
				})}
			</p>
			<ul
				aria-label={t("career.market.starters")}
				className="grid grid-cols-5 gap-1.5"
			>
				{ROLES.map((role) => {
					const own = players.filter(
						(player) => player.team === team && player.role === role,
					);
					return (
						<Starter
							key={role}
							role={role}
							player={own.find(({ sub }) => !sub) ?? own[0]}
						/>
					);
				})}
			</ul>
		</div>
	);
}
