import type { MatchEvent, Side } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import type { EventPlayer } from "./event-player";

/**
 * Who earns an objective (#893): its killer's gold, the event's side first,
 * and what each of the five gets; or what the first tower of the game pays on
 * top. Logs saved before patch 26.1 say nothing.
 */
export function GoldNote({
	event,
	players,
}: {
	event: Pick<MatchEvent, "side" | "gold" | "finishers" | "firstTower">;
	players: ReadonlyMap<string, EventPlayer>;
}) {
	const { t } = useTranslation();
	const sides: Side[] =
		event.side === "blue" ? ["blue", "red"] : ["red", "blue"];
	const lines = sides.flatMap((side) => {
		const killer = event.finishers?.[side];
		if (!killer) return [];
		const player = [...players.values()].find(
			(p) => p.side === side && p.role === killer.role,
		);
		const each = (event.gold[side] - killer.gold) / ROLES.length;
		return t(`draft.match.gold.${each > 0 ? "shared" : "killer"}`, {
			gold: killer.gold,
			each,
			player: player?.handle ?? t(`draft.roles.role.${killer.role}`),
		});
	});
	if (event.firstTower)
		lines.push(t("draft.match.gold.firstTower", { gold: event.firstTower }));
	return lines.map((line) => (
		<p key={line} data-gold className="text-muted">
			{line}
		</p>
	));
}
