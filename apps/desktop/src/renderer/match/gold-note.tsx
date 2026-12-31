import type { MatchEvent, Side } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { FeedIcon } from "../assets/feed-icon";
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
	const lines = sides.map((side) => {
		const killer = event.finishers?.[side];
		if (!killer) return null;
		const player = [...players.values()].find(
			(p) => p.side === side && p.role === killer.role,
		);
		const each = (event.gold[side] - killer.gold) / ROLES.length;
		const amounts = {
			gold: killer.gold,
			each,
			player: player?.handle ?? t(`draft.roles.role.${killer.role}`),
		};
		if (each <= 0)
			return (
				<p key={side} data-gold className="text-muted">
					{t("draft.match.gold.killer", amounts)}
				</p>
			);
		return (
			<Tooltip
				key={side}
				focusable
				content={t("draft.match.gold.shared", amounts)}
			>
				<p data-gold className="flex w-fit items-center gap-1 text-muted">
					<FeedIcon kind="gold" />
					{t("draft.match.gold.summary", amounts)}
				</p>
			</Tooltip>
		);
	});
	if (event.firstTower)
		lines.push(
			<p key="firstTower" data-gold className="text-muted">
				{t("draft.match.gold.firstTower", { gold: event.firstTower })}
			</p>,
		);
	return lines;
}
