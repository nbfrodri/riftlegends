import type { Role, Side } from "@rift-legends/contracts";
import { GameRoleIcon } from "../assets/game-role-icon";

/**
 * Small role icons of one team on a soft tint of its side (#1014), as in the
 * event log's markers: the dimmed ones were dead. Decorative; the marker that
 * holds it says it in words.
 */
export function TeamRoles({
	side,
	roles,
	dead = [],
}: {
	side: Side;
	roles: readonly Role[];
	dead?: readonly Role[];
}) {
	return (
		<span
			data-team={side}
			data-side={side}
			className="inline-flex items-center gap-0.5 rounded-control bg-[color-mix(in_oklab,var(--side)_16%,transparent)] px-1 py-0.5 text-(--side)"
		>
			{roles.map((role) => {
				const down = dead.includes(role);
				return (
					<span
						key={role}
						data-role={role}
						data-dead={down ? "" : undefined}
						className={down ? "flex opacity-25 grayscale" : "flex"}
					>
						<GameRoleIcon role={role} size={16} />
					</span>
				);
			})}
		</span>
	);
}
