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
import { type ReactNode, useState } from "react";
import { drakeIconPath } from "../../shared/rift-elements";
import { useAssetSrc } from ".";

// Own icons for when the official ones are not cached.
const ICONS: Readonly<Record<Drake, LucideIcon>> = {
	infernal: Flame,
	mountain: Mountain,
	ocean: Waves,
	cloud: Cloud,
	hextech: Hexagon,
	chemtech: FlaskConical,
};

/**
 * The icon of a dragon type or of its soul (#913), always next to its name or
 * a list of them: the scoreboard's official one when cached (#2142); the own
 * one, or `fallback`, otherwise.
 */
export function DrakeIcon({
	drake,
	size = "size-[1.35em]",
	fallback,
}: {
	drake: Drake;
	/** A Tailwind size class shared by the image and the own icon. */
	size?: string;
	fallback?: ReactNode;
}) {
	const src = useAssetSrc("cdragon", drakeIconPath(drake));
	const [failed, setFailed] = useState<string>();
	if (src && src !== failed)
		return (
			<img
				data-drake={drake}
				src={src}
				alt=""
				aria-hidden="true"
				onError={() => setFailed(src)}
				className={`inline-block shrink-0 object-contain align-middle ${size}`}
			/>
		);
	if (fallback) return fallback;
	const Icon = ICONS[drake];
	return (
		<Icon
			data-drake={drake}
			aria-hidden="true"
			strokeWidth={2.25}
			className={`shrink-0 ${size}`}
		/>
	);
}
