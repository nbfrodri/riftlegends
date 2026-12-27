import type { ComponentProps } from "react";
import { GameRoleIcon } from "../../assets/game-role-icon";

type IconProps = ComponentProps<typeof GameRoleIcon>;

/** Beside a name; nothing for a role that is not on record. */
export const RoleMark = ({
	role,
	size = 16,
}: {
	role: IconProps["role"] | null;
	size?: IconProps["size"];
}) =>
	role && (
		<span aria-hidden="true" className="inline-flex shrink-0 text-muted">
			<GameRoleIcon role={role} size={size} />
		</span>
	);
