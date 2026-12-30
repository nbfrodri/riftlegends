import type { Role, StaffRole } from "@rift-legends/contracts";
import {
	Brain,
	ChartNoAxesColumn,
	ClipboardPen,
	Handshake,
	Megaphone,
	UserRound,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { PlayerPortrait } from "../draft/board/player-card";
import { levelColor, levelOf } from "../level-scale";
import { type Member, type Staff, staffSlots } from "./staff-table";

// What the two views of a team's staff share (plan 29, U5; #1935): the page of
// the team and its card of the Database.

export type StaffProps = {
	team: string;
	members: readonly Member[];
	positions: Staff["positions"] | undefined;
	onStaff: (person: Member, trigger: HTMLElement) => void;
};
export type Slot = ReturnType<typeof staffSlots>[number];
/** Someone of the team, with their post if they hold one. */
export type Seat = { person: Member; slot?: Slot };

/** Who works in the team, in post order and then without one, and what is open. */
export function useTeamStaff({
	team,
	members,
	positions,
}: Omit<StaffProps, "onStaff">) {
	const { t } = useTranslation();
	const slots = staffSlots(positions?.[team], t);
	const seated: Seat[] = [];
	const open: Slot[] = [];
	for (const slot of slots) {
		const person = members.find(({ id }) => id === slot.id);
		if (person) seated.push({ person, slot });
		else open.push(slot);
	}
	const held = new Set(seated.map(({ person }) => person.id));
	const people: Seat[] = [
		...seated,
		...members
			.filter((person) => person.team === team && !held.has(person.id))
			.map((person) => ({ person })),
	];
	return { people, open };
}

export const levelIn = ({ person, slot }: Seat) =>
	slot ? person.levels[slot.role] : person.level;

const POST_ICONS = {
	headCoach: Megaphone,
	assistantCoach: ClipboardPen,
	analyst: ChartNoAxesColumn,
	psychologist: Brain,
	sportingDirector: Handshake,
};

export function PostIcon({
	post,
	position,
	size = 16,
}: {
	/** Without one, the icon of a person. */
	post: StaffRole | undefined;
	position?: Role | undefined;
	size?: 16 | 24;
}) {
	if (post === "positionalCoach")
		return <GameRoleIcon role={position ?? "top"} size={size} />;
	const Icon = post ? POST_ICONS[post] : UserRound;
	return <Icon size={size} aria-hidden="true" className="shrink-0" />;
}

export function Level({
	value,
	className,
}: {
	value: number;
	className: string;
}) {
	const { t } = useTranslation();
	const level = levelOf(value);
	return (
		<strong
			className={`tabular-nums leading-none ${levelColor[level]} ${className}`}
		>
			{value}
			<span className="sr-only"> {t(`draft.board.level.${level}`)}</span>
		</strong>
	);
}

/** The name is next to it, so assistive tech skips the portrait. */
export function Photo({
	person,
	size,
}: {
	person: { id: string; name: string };
	size: string;
}) {
	return (
		<span aria-hidden="true" className="block shrink-0">
			<PlayerPortrait id={person.id} handle={person.name} size={size} />
		</span>
	);
}
