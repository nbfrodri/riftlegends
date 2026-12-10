import type { Role, Side } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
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
	truncate = false,
	victim = false,
}: {
	player: EventPlayer | undefined;
	id: string;
	/**
	 * Fit a kill line (#1272): below 1366 px the role icon gives way, and a
	 * handle still too long is cut, whole in the tooltip.
	 */
	truncate?: boolean;
	/** The one who dies in a kill line: greyscale portrait, struck name (#1317). */
	victim?: boolean;
}) {
	const { t } = useTranslation();
	if (!player) return <b>{id}</b>;
	const role = (
		<GameRoleIcon
			role={player.role}
			size={20}
			label={t(`draft.roles.role.${player.role}`)}
		/>
	);
	const name = (
		<b
			data-side={player.side}
			className={`${victim ? "text-muted line-through" : "text-(--side)"} ${truncate ? "min-w-0 truncate" : ""}`}
		>
			{player.handle}
		</b>
	);
	return (
		<span
			data-participant
			data-victim={victim || undefined}
			className={`inline-flex items-center gap-1 align-middle ${truncate ? "min-w-0 [&>:not(b)]:shrink-0" : ""}`}
		>
			{truncate ? (
				// The narrow log at 1280 gives the role icon's room to the name.
				<span data-role-icon className="hidden min-[1366px]:inline-flex">
					{role}
				</span>
			) : (
				role
			)}
			<span data-portrait className={`flex ${victim ? "grayscale" : ""}`}>
				<ChampionPortrait
					id={player.champion}
					label={player.championName}
					size="line"
				/>
			</span>
			{truncate ? <Tooltip content={player.handle}>{name}</Tooltip> : name}
		</span>
	);
}
