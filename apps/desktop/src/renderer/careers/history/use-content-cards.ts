import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { useContentDatabase } from "../../competition/season";
import {
	type DatabasePlayer,
	databasePlayers,
} from "../../database/database-filters";
import { type Member, type Staff, staffRows } from "../../database/staff-table";
import { useCareerSession } from "../career-session";
import type { Cards } from "./card-link";

/** Someone whose card is to be shown, with what it needs. */
export type CardPerson =
	| {
			readonly kind: "player";
			readonly player: DatabasePlayer;
	  }
	| {
			readonly kind: "staff";
			readonly member: Member;
			readonly members: Member[];
			readonly staff: Staff;
	  };

/**
 * The cards of the content of a career. The same id is the same person, so a
 * player who is now on the staff of a club has the card of the staff.
 */
export function useContentCards(
	sessionId: number,
	onPerson: (person: CardPerson, trigger: HTMLElement | null) => void,
	onLeave?: () => void,
) {
	const navigate = useNavigate();
	const inCareer = useCareerSession() !== null;
	const { data } = useContentDatabase(sessionId);
	const players = useMemo(() => (data ? databasePlayers(data) : []), [data]);
	const people = useMemo(() => {
		const members = staffRows(data);
		const staff = data?.staff;
		return {
			player: new Map(
				players.map((player): [string, CardPerson] => [
					player.id,
					{ kind: "player", player },
				]),
			),
			staff: new Map(
				staff
					? members.map((member): [string, CardPerson] => [
							member.id,
							{ kind: "staff", member, members, staff },
						])
					: [],
			),
		};
	}, [players, data]);
	const clubs = useMemo(
		() => new Set(inCareer ? data?.teams.map(({ id }) => id) : []),
		[inCareer, data],
	);
	const cards: Cards = (kind, id) => {
		if (kind === "club")
			return clubs.has(id)
				? () => {
						onLeave?.();
						void navigate({
							to: "/carrera/equipo/$team",
							params: { team: id },
						});
					}
				: undefined;
		const person =
			people[kind].get(id) ??
			people[kind === "player" ? "staff" : "player"].get(id);
		return person && ((trigger) => onPerson(person, trigger));
	};
	return { cards, data, players };
}
