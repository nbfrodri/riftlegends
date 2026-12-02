import type { Spell } from "@rift-legends/contracts";
import {
	CloudLightning,
	Flame,
	Ghost,
	HeartPulse,
	type LucideIcon,
	Orbit,
	Shield,
	Snail,
	Sparkles,
	Zap,
} from "lucide-react";
import { useState } from "react";
import { useAssetSrc } from ".";

// Own drawings for when the client's icons are not cached (offline or fictional mode).
const fallbacks = {
	barrier: Shield,
	cleanse: Sparkles,
	exhaust: Snail,
	flash: Zap,
	ghost: Ghost,
	heal: HeartPulse,
	ignite: Flame,
	smite: CloudLightning,
	teleport: Orbit,
} satisfies Record<Spell, LucideIcon>;

/**
 * A summoner spell's official icon (#374), or the own drawing when it is not
 * cached or fails to load. Decorative: the caller names the spell. `small`
 * fits a line of text, as in the event log (#875).
 */
export function SpellIcon({
	spell,
	small = false,
}: {
	spell: Spell;
	small?: boolean;
}) {
	const src = useAssetSrc("cdragon", `spells/${spell}.png`);
	const [failed, setFailed] = useState<string>();
	const box = `block ${small ? "size-[14px]" : "size-[18px]"} shrink-0 rounded-[3px]`;
	if (src && src !== failed)
		return (
			<img
				src={src}
				alt=""
				aria-hidden="true"
				onError={() => setFailed(src)}
				className={`${box} object-cover`}
			/>
		);
	const Icon = fallbacks[spell];
	return (
		<span
			aria-hidden="true"
			className={`${box} grid place-items-center border border-line text-muted`}
		>
			<Icon size={small ? 10 : 12} />
		</span>
	);
}
