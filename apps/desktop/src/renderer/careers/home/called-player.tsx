import type { ContentDatabase } from "@rift-legends/contracts";
import { type RefObject, useMemo } from "react";
import type { PersonView } from "../../database/card/person-card";
import { databasePlayers } from "../../database/database-filters";
import { PlayerDialog } from "../../database/player-dialog";
import { useSeriesOptions } from "../../draft/session";
import type { PlayerCall } from "./player-alerts";

/** The card of a player that an alert of the home or the news tell about (#1620). */
export function CalledPlayer({
	session,
	content,
	call: { player: id, offer, trigger },
	view = "contract",
	fallback,
	onClose,
}: {
	session: number;
	content: ContentDatabase;
	call: PlayerCall;
	/** What of the card to open on. */
	view?: PersonView;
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
				open={{ player, trigger, fallback, offer, view }}
				players={players}
				averages={content.averages}
				championNames={names}
				stats={{ sessionId: session, career: true }}
				onClose={onClose}
			/>
		)
	);
}
