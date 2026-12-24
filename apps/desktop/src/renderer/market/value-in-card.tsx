import type { MoneyRange } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../assets/league-logo";
import { useCareerSession } from "../careers/career-session";
import {
	type CardKind,
	type CardPerson,
	PersonCrest,
	PersonPhoto,
	usePersonPhoto,
} from "../database/card/person-photo";
import type { DatabasePlayer } from "../database/database-filters";
import type { Member } from "../database/staff-table";
import { EstimatedText } from "../estimated-mark";
import { useMarketRows, useMarketStaff } from "./market-data";
import { byValue, placeAmong, rivalsOf } from "./rivals";
import { ValueFigure } from "./value-figure";
import { useMoneyRange } from "./value-text";

// The value in the card of a player or of someone of the staff (plan 30, U6),
// between those next to him in value (#2002): only in a career, wherever the
// card opens from. Every value is a range, and so are the places.

interface Valued {
	readonly person: CardPerson;
	readonly value: MoneyRange;
}

/** Of a person, their value and those they are measured with, dearest first. */
interface Worth {
	readonly kind: CardKind;
	readonly own: Valued;
	/** Him among them; empty with nobody else. */
	readonly rivals: readonly Valued[];
	/** What they all do. */
	readonly what: string;
	readonly league: string | undefined;
}

type PlayerProps = {
	player: DatabasePlayer;
	players: readonly DatabasePlayer[];
};
type StaffProps = { member: Member; members: readonly Member[] };
/** Only his own figure, when two people are compared. */
type Plain = { plain?: boolean };

/** Outside a career nobody has a value, and there may be no core to ask. */
const InCareer = ({ children }: { children: ReactNode }) =>
	useCareerSession() ? children : null;

export const PlayerValue = (props: PlayerProps & Plain) => (
	<InCareer>
		<PlayerWorth {...props} />
	</InCareer>
);

export const StaffValue = (props: StaffProps & Plain) => (
	<InCareer>
		<StaffWorth {...props} />
	</InCareer>
);

function PlayerWorth({ player, players, plain }: PlayerProps & Plain) {
	const { t } = useTranslation();
	const { rows } = useMarketRows(players);
	const own = rows.find(({ id }) => id === player.id);
	if (!own?.market) return null;
	return (
		<WorthOf
			plain={plain}
			kind="player"
			own={{ person: own, value: own.market.value }}
			rivals={rivalsOf(own, rows).map((row) => ({
				person: row,
				value: row.market.value,
			}))}
			what={t(`market.role.${own.role}`)}
			league={own.league}
		/>
	);
}

function StaffWorth({ member, members, plain }: StaffProps & Plain) {
	const { t } = useTranslation();
	const { data } = useMarketStaff();
	const { role } = member.knownRole;
	const values = new Map(data?.map(({ staff, value }) => [staff, value]));
	const value = values.get(member.id);
	if (!value) return null;
	const rivals = members
		.filter(
			(other) =>
				member.league !== undefined &&
				other.league === member.league &&
				other.knownRole.role === role,
		)
		.flatMap((person) => {
			const theirs = values.get(person.id);
			return theirs ? [{ person, value: theirs }] : [];
		})
		.sort(byValue);
	return (
		<WorthOf
			plain={plain}
			kind="staff"
			own={{ person: member, value }}
			rivals={rivals.length > 1 ? rivals : []}
			what={t(`staff.role.${role}`)}
			league={member.league}
		/>
	);
}

function WorthOf({ plain, ...worth }: Worth & { plain: boolean | undefined }) {
	const { t } = useTranslation();
	const { kind, own, rivals, what, league } = worth;
	const id = useId();
	const figure = (className: string) => (
		<ValueFigure
			person={
				kind === "player" ? { player: own.person.id } : { staff: own.person.id }
			}
			value={own.value}
			className={className}
		/>
	);
	if (plain) return figure("text-[20px]");
	const alone = rivals.length === 0;
	return (
		<section aria-labelledby={id} className="grid gap-3">
			<div className="flex items-center justify-between text-[14px] text-muted leading-none">
				<h3 id={id}>{t("market.column.value")}</h3>
				{!alone && league && (
					<span className="inline-flex items-center gap-1.5">
						{what}
						<span aria-hidden="true" className="inline-flex">
							<LeagueLogo id={league} name={league} className="size-[18px]" />
						</span>
						{league}
					</span>
				)}
			</div>
			{alone ? (
				figure("text-[34px]")
			) : (
				<Ranking {...worth}>{figure("text-[26px]")}</Ranking>
			)}
		</section>
	);
}

/** The next one above, him and the next one below; at an end, three of it. */
const SHOWN = 3;

function Ranking({
	own,
	rivals,
	kind,
	what,
	children,
}: Worth & { children: ReactNode }) {
	const { t } = useTranslation();
	const { short, spoken } = useMoneyRange();
	const index = rivals.findIndex(({ person }) => person.id === own.person.id);
	const from = Math.max(0, Math.min(index - 1, rivals.length - SHOWN));
	return (
		<ol
			aria-label={t("market.rivals.label", { role: what })}
			className="grid gap-1.5"
		>
			{rivals.slice(from, from + SHOWN).map((row) => {
				const { person, value } = row;
				const isOwn = person.id === own.person.id;
				return (
					<li
						key={person.id}
						data-own={isOwn || undefined}
						className="grid h-[58px] grid-cols-[54px_74px_minmax(0,1fr)_auto] items-center gap-3 overflow-hidden border border-transparent bg-surface/50 pr-3 data-own:h-[82px] data-own:grid-cols-[54px_74px_minmax(0,1fr)] data-own:border-action data-own:bg-surface"
					>
						<Place row={row} rivals={rivals} own={isOwn} />
						<span
							aria-hidden="true"
							className="relative grid h-full place-items-center overflow-hidden"
						>
							<Face person={person} kind={kind} />
						</span>
						{isOwn ? (
							<>
								<span className="sr-only">{person.handle}</span>
								{children}
							</>
						) : (
							<>
								<Name person={person} />
								<span className="whitespace-nowrap text-[15px] text-muted">
									<span aria-hidden="true">{short(value)}</span>
									<span className="sr-only">{spoken(value)}</span>
								</span>
							</>
						)}
					</li>
				);
			})}
		</ol>
	);
}

/** «2.º», marked when the ranges leave it open. */
function Place({
	row,
	rivals,
	own,
}: {
	row: Valued;
	rivals: readonly Valued[];
	own: boolean;
}) {
	const { t } = useTranslation();
	const { place, sure } = placeAmong(
		row.value,
		rivals.filter((other) => other !== row).map(({ value }) => value),
	);
	const text = t("market.rivals.place", { place });
	return (
		<span
			className={cn(
				"whitespace-nowrap pl-3 font-bold font-display leading-none",
				own ? "text-[20px]" : "text-[15px] text-muted",
			)}
		>
			{sure ? (
				text
			) : (
				<EstimatedText why={t("market.rivals.tied")}>{text}</EstimatedText>
			)}
		</span>
	);
}

/** His face, or his club's crest in a box too small for a figure. */
function Face({ person, kind }: { person: CardPerson; kind: CardKind }) {
	const { src } = usePersonPhoto(person.id);
	return src ? (
		<PersonPhoto
			person={person}
			kind={kind}
			className="absolute inset-x-0 top-[-11%] h-[168%] w-full"
		/>
	) : (
		<PersonCrest person={person} className="h-[62%] w-[72%]" />
	);
}

function Name({ person }: { person: CardPerson }) {
	const { src } = usePersonPhoto(person.id);
	return (
		<span className="flex min-w-0 items-center gap-2 text-[15px]">
			{/* Without a photo the crest is already there, in big. */}
			{src && <PersonCrest person={person} className="size-5 shrink-0" />}
			<span className="truncate">{person.handle}</span>
		</span>
	);
}
