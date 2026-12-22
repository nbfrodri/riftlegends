import {
	ROLES,
	type Role,
	STAFF_AREAS,
	type StaffRole,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import {
	Brain,
	ChartNoAxesColumn,
	ClipboardPen,
	Megaphone,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import { areaAverage } from "../../attribute-areas";
import { PlayerPortrait } from "../../draft/board/player-card";
import { CountryFlag } from "../../draft/country-flag";
import { levelColor, levelFill, levelOf } from "../../level-scale";
import type { Member, Staff } from "../staff-table";

// TEMPORARY, never merged (#1935): the three proposals for the staff of a
// team, picked with localStorage `riftlegends.staffProposal` = a | b | c.

export type Proposal = "a" | "b" | "c";

export function staffProposal(): Proposal | null {
	const value = localStorage.getItem("riftlegends.staffProposal");
	return value === "a" || value === "b" || value === "c" ? value : null;
}

/** A post of the team and who holds it, if anyone. */
export type Seat = {
	key: string;
	role: StaffRole;
	position?: Role;
	person: Member | undefined;
};
export type Filled = Seat & { person: Member };
export type StaffViewProps = {
	seats: Seat[];
	unassigned: Member[];
	onStaff: (person: Member, trigger: HTMLElement) => void;
};

export const isFilled = (seat: Seat): seat is Filled =>
	seat.person !== undefined;

export function teamSeats(
	team: string,
	members: readonly Member[],
	positions: Staff["positions"] | undefined,
): { seats: Seat[]; unassigned: Member[] } {
	const posts = positions?.[team];
	const find = (id: string | undefined) =>
		id === undefined ? undefined : members.find((m) => m.id === id);
	const seats: Seat[] = [
		{ key: "head", role: "headCoach", person: find(posts?.headCoach) },
		{
			key: "assistant",
			role: "assistantCoach",
			person: find(posts?.assistantCoach),
		},
		...[0, 1, 2].map((index) => ({
			key: `analyst${index}`,
			role: "analyst" as const,
			person: find(posts?.analysts[index]),
		})),
		...ROLES.map((position) => ({
			key: position,
			role: "positionalCoach" as const,
			position,
			person: find(posts?.positionalCoaches[position]),
		})),
		{ key: "mind", role: "psychologist", person: find(posts?.psychologist) },
	];
	// Captures only: no real team has every post covered.
	if (localStorage.getItem("riftlegends.staffFull") === team)
		fillFromOtherTeams(seats, team, members);
	const seated = new Set(seats.map((seat) => seat.person?.id));
	return {
		seats,
		unassigned: members.filter((m) => m.team === team && !seated.has(m.id)),
	};
}

function fillFromOtherTeams(
	seats: Seat[],
	team: string,
	members: readonly Member[],
) {
	const others = members.filter(
		(m) => m.team !== team && m.knownRole.role === "assistantCoach",
	);
	let next = 0;
	for (const seat of seats)
		if (!seat.person) {
			seat.person = others[next];
			next += 5;
		}
}

const POST_ICONS = {
	headCoach: Megaphone,
	assistantCoach: ClipboardPen,
	analyst: ChartNoAxesColumn,
	psychologist: Brain,
};

export function PostIcon({
	seat: { role, position },
	size = 16,
}: {
	seat: Pick<Seat, "role" | "position">;
	size?: 16 | 20;
}) {
	if (role === "positionalCoach")
		return <GameRoleIcon role={position ?? "top"} size={size} />;
	const Icon = POST_ICONS[role];
	return <Icon size={size} aria-hidden className="shrink-0" />;
}

/** «Coach de posición (Mid)», or only «Mid» where the context says the rest. */
export function usePostName() {
	const { t } = useTranslation();
	return (
		{ role, position }: Pick<Seat, "role" | "position">,
		short = false,
	) =>
		position
			? short
				? t(`market.role.${position}`)
				: `${t(`staff.role.${role}`)} (${t(`market.role.${position}`)})`
			: t(`staff.role.${role}`);
}

export const seatLevel = ({ role, person }: Filled) => person.levels[role];

export function LevelNumber({
	value,
	className = "",
}: {
	value: number;
	className?: string;
}) {
	const { t } = useTranslation();
	const level = levelOf(value);
	return (
		<span className={`tabular-nums ${levelColor[level]} ${className}`}>
			{value}
			<span className="sr-only"> {t(`draft.board.level.${level}`)}</span>
		</span>
	);
}

/** A labelled value of 0 to 100 with its bar, as in the staff card. */
export function Meter({ name, value }: { name: string; value: number }) {
	return (
		<div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2">
			<dt className="truncate text-muted">{name}</dt>
			<dd className="font-semibold">
				<LevelNumber value={value} />
			</dd>
			<span aria-hidden="true" className="col-span-2 mt-0.5 h-1 bg-line/60">
				<span
					className={`block h-full ${levelFill[levelOf(value)]}`}
					style={{ width: `${value}%` }}
				/>
			</span>
		</div>
	);
}

export const areaValues = (person: Member) =>
	(Object.keys(STAFF_AREAS) as (keyof typeof STAFF_AREAS)[]).map((area) => ({
		area,
		value: areaAverage(person.attributes, STAFF_AREAS[area]),
	}));

export function StaffPhoto({ person, size }: { person: Member; size: string }) {
	return <PlayerPortrait id={person.id} handle={person.name} size={size} />;
}

export function PersonName({
	person,
	className = "",
	flag = true,
}: {
	person: Member;
	className?: string;
	flag?: boolean;
}) {
	return (
		<span className={`flex min-w-0 items-center gap-1.5 ${className}`}>
			<Tooltip content={person.name}>
				<span className="truncate">{person.name}</span>
			</Tooltip>
			{flag && (
				<CountryFlag
					country={person.nationality}
					className="h-[max(12px,0.6em)] w-[max(18px,0.9em)]"
				/>
			)}
		</span>
	);
}

/** Every empty post in one line: its icon and name, never an empty box. */
function EmptyPosts({ seats }: { seats: readonly Seat[] }) {
	const { t } = useTranslation();
	const name = usePostName();
	const empty = seats.filter((seat) => !isFilled(seat));
	if (!empty.length) return null;
	const roles = [...new Set(empty.map((seat) => seat.role))];
	return (
		<section
			aria-label={t("staff.empty")}
			className="flex flex-wrap items-center gap-x-5 gap-y-2"
		>
			<h2 className="font-semibold text-text">{t("staff.empty")}</h2>
			<ul className="m-0 flex list-none flex-wrap items-center gap-x-5 gap-y-2 p-0">
				{roles.map((role) => {
					const same = empty.filter((seat) => seat.role === role);
					return (
						<li key={role}>
							<Tooltip
								focusable
								heading={t("staff.improves")}
								content={t(`staff.improves.${role}`)}
							>
								<span className="flex items-center gap-1.5">
									{role === "positionalCoach" ? (
										<>
											{t("staff.group.positions")}
											{same.map((seat) => (
												<span key={seat.key} className="inline-flex">
													<PostIcon seat={seat} />
													<span className="sr-only">{name(seat, true)}</span>
												</span>
											))}
										</>
									) : (
										<>
											<PostIcon seat={{ role }} />
											{t(`staff.role.${role}`)}
											{same.length > 1 && (
												<span className="tabular-nums">×{same.length}</span>
											)}
										</>
									)}
								</span>
							</Tooltip>
						</li>
					);
				})}
			</ul>
		</section>
	);
}

const estimated = (person: Member) =>
	(person.estimated ?? []).includes("metaReading");

/** One notice for the whole view, as in the staff card (plan 29, U3). */
function EstimatedNotice({ people }: { people: readonly Member[] }) {
	const { t } = useTranslation();
	return people.some(estimated) ? (
		<p className="ms-auto whitespace-nowrap">{t("staff.estimated")}</p>
	) : null;
}

export function StaffFooter({
	seats,
	people,
}: {
	seats: readonly Seat[];
	people: readonly Member[];
}) {
	return (
		<footer className="flex shrink-0 items-start gap-5 border-line border-t pt-3 text-[13px] text-muted">
			<EmptyPosts seats={seats} />
			<EstimatedNotice people={people} />
		</footer>
	);
}

export const pressable =
	"press cursor-pointer rounded-control text-left hover:bg-surface focus-visible:outline-2 focus-visible:outline-action";
