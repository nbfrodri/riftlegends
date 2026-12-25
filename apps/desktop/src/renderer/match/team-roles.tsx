import type { Role, Side } from "@rift-legends/contracts";
import { GameRoleIcon } from "../assets/game-role-icon";

/**
 * Small role icons of one team on a soft tint of its side (#1014), as in the
 * event log's markers: the dimmed ones were missing. Decorative; the marker that
 * holds it says it in words.
 */
export function TeamRoles({
	side,
	roles,
	missing = [],
	tight = false,
}: {
	side: Side;
	roles: readonly Role[];
	missing?: readonly Role[];
	/** No gaps between icons, for a matchup that must stay on one line (#1273). */
	tight?: boolean;
}) {
	return (
		<span
			data-team={side}
			data-side={side}
			className={`inline-flex items-center rounded-control bg-[color-mix(in_oklab,var(--side)_16%,transparent)] py-0.5 text-(--side) ${tight ? "px-0.5" : "gap-0.5 px-1"}`}
		>
			{roles.map((role) => {
				const out = missing.includes(role);
				return (
					<span
						key={role}
						data-role={role}
						data-missing={out ? "" : undefined}
						className={out ? "flex opacity-25 grayscale" : "flex"}
					>
						<GameRoleIcon role={role} size={16} />
					</span>
				);
			})}
		</span>
	);
}
