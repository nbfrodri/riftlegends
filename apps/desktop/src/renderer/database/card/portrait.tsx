import type { Role } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import { LeagueLogo } from "../../assets/league-logo";
import { PlayerStatusIcon } from "../../assets/status-icon";
import { useCareerSession } from "../../careers/career-session";
import { CountryFlag } from "../../draft/country-flag";
import { levelColor, levelOf } from "../../level-scale";
import { PlayerAge } from "../../player-age";
import type { DatabasePlayer } from "../database-filters";
import { PostIcon } from "../staff-person";
import { KnownRole, type Member } from "../staff-table";
import { AgeStages, Peak } from "./age-stages";
import { PersonCrest, PersonPhoto } from "./person-photo";
import { LegendBadge } from "./popularity";

// Who the card is of (#2002): the photo with their level, and a band under it
// with their name, club, what they do and their age.

/** Whoever a card is of. */
export type Subject =
	| { readonly kind: "player"; readonly person: DatabasePlayer }
	| { readonly kind: "staff"; readonly person: Member };

/** The side column of the card, or one of the two when comparing. */
const SIZE = {
	whole: {
		column: "w-[31%]",
		level: { font: 64, box: "pt-4 pr-4 pl-6" },
		band: "gap-3 px-6 py-5 text-[15px]",
		name: { font: 44, room: 300 },
	},
	half: {
		column: "w-[25%]",
		level: { font: 50, box: "pt-3 pr-3 pl-5" },
		band: "gap-2.5 px-5 py-4 text-[14px]",
		name: { font: 32, room: 246 },
	},
};

export function Portrait({
	subject,
	size = "whole",
	heading = false,
	swatch,
	close,
}: {
	subject: Subject;
	size?: keyof typeof SIZE;
	/** Of the person the card is of. */
	heading?: boolean;
	/** Their colour on the wheel. */
	swatch?: string | undefined;
	close?: ReactNode;
}) {
	const { person, kind } = subject;
	const session = useCareerSession()?.session;
	const look = SIZE[size];
	const Name = heading ? "h2" : "p";
	const room = look.name.room - (swatch ? 24 : 0);
	return (
		<header
			className={cn(
				"relative flex shrink-0 flex-col overflow-hidden bg-surface",
				look.column,
			)}
		>
			<div className="relative min-h-0 flex-1">
				<PersonPhoto
					person={person}
					kind={kind}
					className="absolute inset-0 size-full"
				/>
				{/* On the shoulder: at the top it would be on somebody's hair. */}
				<span
					className={cn("absolute bottom-0 left-0 bg-canvas", look.level.box)}
				>
					<LevelFigure value={person.level} size={look.level.font} />
				</span>
				{session !== undefined && kind === "player" && (
					<span className="absolute right-0 bottom-0">
						<LegendBadge
							sessionId={session}
							player={person.id}
							small={size === "half"}
						/>
					</span>
				)}
				{close && <span className="absolute top-3 right-3">{close}</span>}
			</div>
			<div className={cn("grid bg-canvas", look.band)}>
				<span className="flex items-center gap-2.5">
					{swatch && (
						<i aria-hidden="true" className={cn("size-3.5 shrink-0", swatch)} />
					)}
					<Name
						className="flex items-baseline gap-[0.3em] whitespace-nowrap font-bold font-display leading-none tracking-heading"
						style={{ fontSize: fitName(person.handle, room, look.name.font) }}
					>
						{person.handle}
						<CountryFlag
							country={person.nationality}
							className="h-[max(0.42em,14px)] w-[max(0.63em,21px)]"
						/>
					</Name>
				</span>
				<Club person={person} />
				<Facts subject={subject} />
				{kind === "player" && person.development && (
					<div className="grid gap-2.5">
						<Peak player={person} />
						<AgeStages player={person} />
					</div>
				)}
			</div>
		</header>
	);
}

/** In px, so that the name and its flag take `room` at most. */
const fitName = (name: string, room: number, most: number) =>
	Math.min(most, Math.floor(room / (name.length * 0.74 + 0.95)));

export function LevelFigure({ value, size }: { value: number; size: number }) {
	const { t } = useTranslation();
	const level = levelOf(value);
	return (
		<span
			className={cn(
				"font-bold font-display tabular-nums leading-[0.85] tracking-[-0.04em]",
				levelColor[level],
			)}
			style={{ fontSize: size }}
		>
			<span className="sr-only">{t("market.column.rating")} </span>
			{value}
			<span className="sr-only"> {t(`draft.board.level.${level}`)}</span>
		</span>
	);
}

function Club({ person }: { person: Subject["person"] }) {
	const { t } = useTranslation();
	return (
		<span className="inline-flex items-center gap-2">
			{person.team && <PersonCrest person={person} className="size-[1.5em]" />}
			<span className="whitespace-nowrap font-semibold">
				{person.teamName || t("status.freeAgent")}
			</span>
			{person.league && (
				<LeagueLogo
					id={person.league}
					name={person.league}
					className="size-[1.5em]"
				/>
			)}
		</span>
	);
}

/** What they do, their age and, of a player, whether he starts. */
function Facts({ subject }: { subject: Subject }) {
	const { t } = useTranslation();
	const { person, kind } = subject;
	return (
		<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
			{kind === "player" ? (
				<Positions player={person} />
			) : (
				<span className="inline-flex items-center gap-1.5 text-text">
					<PostIcon
						post={person.knownRole.role}
						position={
							person.knownRole.role === "positionalCoach"
								? person.knownRole.position
								: undefined
						}
					/>
					<span>
						<KnownRole member={person} />
					</span>
				</span>
			)}
			{kind === "player" && person.development?.estimated ? (
				<Tooltip focusable content={t("development.estimated")}>
					<span>
						{t("database.age.years", { age: `~${person.development.age}` })}
					</span>
				</Tooltip>
			) : (
				<PlayerAge birthDate={person.birthDate} withUnit />
			)}
			{kind === "player" && person.team && <Status player={person} />}
		</div>
	);
}

function Status({ player: { sub, role } }: { player: DatabasePlayer }) {
	const { t } = useTranslation();
	return (
		<span className="inline-flex items-center gap-1.5">
			{sub && <PlayerStatusIcon status="substitute" role={role} size={20} />}
			{t(sub ? "database.status.sub" : "database.status.starter")}
		</span>
	);
}

/** The main one first; how well he knows each is in its tooltip (plan 50). */
function Positions({ player }: { player: DatabasePlayer }) {
	const { t } = useTranslation();
	const name = (role: Role) => t(`market.role.${role}`);
	const main = player.positions[0]?.role ?? player.role;
	return (
		<ul aria-label={t("player.positions.title")} className="contents">
			{player.positions.map(({ role, mastery }) => {
				const position = name(role);
				const isMain = role === main;
				return (
					<Tooltip
						key={role}
						heading={t("player.positions.heading", {
							position,
							value: mastery,
						})}
						content={
							isMain
								? t("player.positions.mainHelp")
								: t("player.positions.help", { position, main: name(main) })
						}
						focusable
					>
						<li
							aria-label={t(
								isMain ? "player.positions.main" : "player.positions.mastery",
								{ position, value: mastery },
							)}
							className={cn(
								"inline-flex items-center gap-1.5",
								isMain && "text-text",
							)}
						>
							<GameRoleIcon role={role} size={20} />
							{position}
							{!isMain && (
								<span className="font-semibold text-text tabular-nums">
									{mastery}
								</span>
							)}
						</li>
					</Tooltip>
				);
			})}
		</ul>
	);
}
