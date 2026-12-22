import type { Drake } from "@rift-legends/contracts";
import {
	Cloud,
	Flame,
	FlaskConical,
	Hexagon,
	type LucideIcon,
	Mountain,
	Waves,
} from "lucide-react";

const ICONS: Readonly<Record<Drake, LucideIcon>> = {
	infernal: Flame,
	mountain: Mountain,
	ocean: Waves,
	cloud: Cloud,
	hextech: Hexagon,
	chemtech: FlaskConical,
};

/** The icon of a dragon type (#913), always next to its name or a list of them. */
export function DrakeIcon({ drake }: { drake: Drake }) {
	const Icon = ICONS[drake];
	return (
		<Icon
			data-drake={drake}
			aria-hidden="true"
			strokeWidth={2.25}
			className="size-[1.15em] shrink-0"
		/>
	);
}
