import { type RefObject, useState } from "react";
import type { useContentDatabase } from "./content-database";
import { type OpenPlayer, PlayerDialog } from "./player-dialog";
import { useStatsSource } from "./stats-queries";

/** The card that a list of the content's players opens, and what opens it. */
export function usePlayerCard(
	content: ReturnType<typeof useContentDatabase>,
	/** Gets the focus back when what opened the card is gone. */
	fallback?: RefObject<HTMLElement | null>,
) {
	const [open, setOpen] = useState<OpenPlayer | null>(null);
	const stats = useStatsSource();
	return {
		setOpen,
		card: open && (
			<PlayerDialog
				key={open.player.id}
				open={{ ...open, ...(fallback && { fallback }) }}
				players={content.players}
				averages={content.data?.averages ?? []}
				championNames={content.championNames}
				stats={stats}
				onClose={() => setOpen(null)}
			/>
		),
	};
}
