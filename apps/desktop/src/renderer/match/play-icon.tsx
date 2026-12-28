import {
	Crosshair,
	Footprints,
	Hammer,
	type LucideIcon,
	Route,
	ShieldCheck,
	ShieldMinus,
	ShieldX,
	Zap,
} from "lucide-react";
import type { PlayName } from "./play-marks";

const ICONS: Readonly<Record<PlayName, LucideIcon>> = {
	kill: Crosshair,
	nexusDefence: ShieldX,
	plates: ShieldMinus,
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
			strokeWidth={2.5}
			className={`shrink-0 ${className}`}
		/>
	);
}
