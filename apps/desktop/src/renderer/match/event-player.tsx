import type { Role, Side } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { ChampionPortrait } from "../draft/champion-portrait";
import type { LanePlayer } from "./face-to-face";

/** A player in the feed: who they are, what they play, in which role and side. */
export interface EventPlayer extends LanePlayer {
	role: Role;
	side: Side;
}

/**
 * Role icon, player handle and champion portrait; the handle is the name, in
 * its team's colour (#1088).
 */
export function Participant({
	player,
	id,
}: {
	player: EventPlayer | undefined;
	id: string;
}) {
	const { t } = useTranslation();
	if (!player) return <b>{id}</b>;
	return (
		<span className="inline-flex items-center gap-1 align-middle">
			<GameRoleIcon
				role={player.role}
				size={16}
				label={t(`draft.roles.role.${player.role}`)}
			/>
			<ChampionPortrait
				id={player.champion}
				label={player.championName}
				size="compact"
			/>
			<b data-side={player.side} className="text-(--side)">
				{player.handle}
			</b>
		</span>
	);
}
