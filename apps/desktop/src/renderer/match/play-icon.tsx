import {
	Crosshair,
	Footprints,
	Hammer,
	type LucideIcon,
	Route,
	ShieldCheck,
	Zap,
} from "lucide-react";
import type { PlayName } from "./play-marks";

const ICONS: Readonly<Record<PlayName, LucideIcon>> = {
	kill: Crosshair,
	siege: Hammer,
	dive: Zap,
	diveDenied: ShieldCheck,
	invade: Footprints,
	roam: Route,
};

/** The icon of a play (#1401), the same in the log and on the map. */
export function PlayIcon({
	kind,
	className = "size-[17px]",
}: {
	kind: PlayName;
	className?: string;
}) {
	const Icon = ICONS[kind];
	return (
		<Icon
			data-play-icon={kind}
			aria-hidden="true"
			strokeWidth={2.25}
			className={`shrink-0 ${className}`}
		/>
	);
}
