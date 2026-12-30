import type { ContentDatabase } from "@rift-legends/contracts";
import { useNavigate } from "@tanstack/react-router";
import { type RefObject, useState } from "react";
import { CalledPlayer } from "../home/called-player";
import type { PlayerCall } from "../home/player-alerts";
import { useStoryLinks } from "../news/story-links";
import { useOpenOffers } from "../offers";

/**
 * Where each message is answered (plan 56): never here. `fallback` gets the
 * focus back when the answer closes the message.
 */
export function useMailLinks(
	session: number,
	database: ContentDatabase | undefined,
	fallback: RefObject<HTMLElement | null>,
) {
	const navigate = useNavigate();
	const openOffers = useOpenOffers();
	const { openerOf, card } = useStoryLinks(session, database);
	const [call, setCall] = useState<PlayerCall | null>(null);
	return {
		/** The contract of a player, on one of the offers for him. */
		contract: (player: string, offer?: string) => (trigger: HTMLElement) =>
			setCall({ player, trigger, ...(offer !== undefined && { offer }) }),
		contracts: () =>
			void navigate({
				to: "/carrera/plantilla",
				search: { view: "contracts" },
			}),
		talks: () =>
			void navigate({ to: "/carrera/mercado", search: { view: "talks" } }),
		staff: () => void navigate({ to: "/carrera/staff" }),
		search: (list: string) =>
			void navigate({
				to: "/carrera/mercado",
				search: { view: "searches", list },
			}),
		/** None while the career plays. */
		jobs: openOffers ? () => openOffers(fallback) : undefined,
		openerOf,
		card: (
			<>
				{call && database && (
					<CalledPlayer
						session={session}
						content={database}
						call={call}
						fallback={fallback}
						onClose={() => setCall(null)}
					/>
				)}
				{card}
			</>
		),
	};
}
export type MailLinks = ReturnType<typeof useMailLinks>;
