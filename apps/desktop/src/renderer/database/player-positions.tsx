import type { Role } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { createContext, useContext } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { wantedPosition } from "../filters";
import type { DatabasePlayer } from "./database-filters";

const NO_ROLES: readonly Role[] = [];
const Wanted = createContext(NO_ROLES);

/**
 * The roles a list also looks for among the secondary positions. A context,
 * so the columns keep their identity when the filter changes.
 */
export const WantedRoles = Wanted.Provider;

/** Why a player of another role is in the list (plan 50, U3). */
export function SecondaryRoleNote({
	player,
}: {
	player: Pick<DatabasePlayer, "role" | "positions">;
}) {
	const { t } = useTranslation();
	const wanted = useContext(Wanted);
	if (wanted.length === 0 || wanted.includes(player.role)) return null;
	const known = wantedPosition(player, new Set(wanted));
	if (!known) return null;
	const { role, mastery } = known;
	const values = { position: t(`market.role.${role}`), value: mastery };
	return (
		<Tooltip content={t("market.secondaryRole.hint", values)}>
			<span className="ms-2 inline-flex items-center gap-1 rounded-control border border-line px-1 align-middle text-[13px] tabular-nums">
				<GameRoleIcon role={role} size={16} />
				<span aria-hidden="true">{mastery}</span>
				<span className="sr-only">{t("market.secondaryRole", values)}</span>
			</span>
		</Tooltip>
	);
}
