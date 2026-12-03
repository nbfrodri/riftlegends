import { Trophy } from "lucide-react";
import { useState } from "react";
import { useLeagueLogoSrc } from ".";

/**
 * A league or event logo and a fallback with the same footprint. With
 * `plate`, it sits on a small dark square of that footprint, so a white logo
 * (LCK) still reads on a chosen option filled with the action colour (#1008).
 */
export function LeagueLogo({
	id,
	name,
	className = "size-4",
	plate = false,
}: {
	id: string;
	name: string;
	/** Tailwind size classes; 16 px by default. */
	className?: string;
	plate?: boolean;
}) {
	const logo = useLeagueLogoSrc(id);
	const [failed, setFailed] = useState<string>();
	const size = plate ? "size-full" : className;
	const mark =
		logo && failed !== logo ? (
			<img
				src={logo}
				alt={name}
				className={`${size} shrink-0 object-contain`}
				onError={() => setFailed(logo)}
			/>
		) : (
			<Trophy role="img" aria-label={name} className={`${size} shrink-0`} />
		);
	if (!plate) return mark;
	return (
		<span
			className={`${className} inline-flex shrink-0 rounded-[3px] bg-canvas p-0.5 text-text`}
		>
			{mark}
		</span>
	);
}
