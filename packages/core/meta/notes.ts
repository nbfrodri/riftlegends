import type { PatchChange, Role } from "@rift-legends/contracts";
import { byRole } from "./power";

/**
 * A change as the notes tell it (plan 18, M10): which way and why, with what
 * its games showed, and never how much, since nobody sees the true power.
 */
export type PatchNote = Omit<PatchChange, "step" | "role"> & {
	readonly direction: "buff" | "nerf";
};

/** The notes of a patch by role; one without changes has none. */
export const patchNotes = (
	changes: readonly PatchChange[],
): Readonly<Record<Role, readonly PatchNote[]>> =>
	byRole((role) =>
		changes
			.filter((change) => change.role === role)
			.map(({ step, role: _role, ...shown }) => ({
				...shown,
				direction: step > 0 ? ("buff" as const) : ("nerf" as const),
			})),
	);
