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
 * cached or fails to load. Decorative: the caller names the spell.
 */
export function SpellIcon({ spell }: { spell: Spell }) {
	const src = useAssetSrc("cdragon", `spells/${spell}.png`);
	const [failed, setFailed] = useState<string>();
	const box = "block size-[18px] shrink-0 rounded-[3px]";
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
			<Icon size={12} />
		</span>
	);
}
