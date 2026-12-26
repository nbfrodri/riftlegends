import type { ContentDatabase, NewsItem } from "@rift-legends/contracts";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useRef, useState } from "react";
import { useStaffCard } from "../../database/staff-dialog";
import { CalledPlayer } from "../home/called-player";
import type { PlayerCall } from "../home/player-alerts";

/**
 * What tells more of an item (plan 22, U2): the card of someone, over the
 * news, or the screen of a club, a competition or the ranking.
 */
export function useStoryLinks(
	session: number,
	database: ContentDatabase | undefined,
) {
	const navigate = useNavigate();
	const { members, openStaff, staffCard } = useStaffCard(database);
	const [call, setCall] = useState<PlayerCall | null>(null);
	const noFallback = useRef<HTMLElement>(null);

	/** `undefined` for someone or a club the career no longer has. */
	function openerOf(
		link: NewsItem["link"],
	): ((trigger: HTMLElement) => void) | undefined {
		switch (link.to) {
			case "player": {
				const { player } = link;
				const isKnown = database?.players.some(({ id }) => id === player);
				return isKnown ? (trigger) => setCall({ player, trigger }) : undefined;
			}
			case "staff": {
				const member = members.find(({ id }) => id === link.staff);
				return member && ((trigger) => openStaff(member, trigger));
			}
			case "team":
				return database?.teams.some(({ id }) => id === link.team)
					? () =>
							void navigate({
								to: "/carrera/equipo/$team",
								params: { team: link.team },
							})
					: undefined;
			case "competition":
				return () =>
					void navigate({
						to: "/carrera/competicion/$competition",
						params: { competition: link.competition },
					});
			case "ranking":
				return () => void navigate({ to: "/carrera/ranking" });
		}
	}

	const card: ReactNode = (
		<>
			{call && database && (
				<CalledPlayer
					session={session}
					content={database}
					call={call}
					view="profile"
					fallback={noFallback}
					onClose={() => setCall(null)}
				/>
			)}
			{staffCard}
		</>
	);
	return { openerOf, card };
}
