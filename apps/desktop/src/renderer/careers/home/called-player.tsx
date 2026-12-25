import type { ContentDatabase } from "@rift-legends/contracts";
import { type RefObject, useMemo } from "react";
import { databasePlayers } from "../../database/database-filters";
import { PlayerDialog } from "../../database/player-dialog";
import { useSeriesOptions } from "../../draft/session";
import type { PlayerCall } from "./alert-sources";

/** The card of a player that an alert of the home tells about (#1620). */
export function CalledPlayer({
	session,
	content,
	call: { player: id, offer, trigger },
	fallback,
	onClose,
}: {
	session: number;
	content: ContentDatabase;
	call: PlayerCall;
	/** Gets the focus back when the alert is gone. */
	fallback: RefObject<HTMLElement | null>;
	onClose: () => void;
}) {
	const { champions } = useSeriesOptions();
	const players = useMemo(() => databasePlayers(content), [content]);
	const names = useMemo(
		() => new Map(champions.map((champion) => [champion.id, champion.name])),
		[champions],
	);
	const player = players.find((other) => other.id === id);
	return (
		player && (
			<PlayerDialog
				open={{ player, trigger, fallback, offer, view: "contract" }}
				players={players}
				averages={content.averages}
				championNames={names}
				stats={{ sessionId: session, career: true }}
				onClose={onClose}
			/>
		)
	);
}
