import { Coins, type LucideIcon, Swords } from "lucide-react";
import { useState } from "react";
import { useAssetSrc } from ".";

// Own icons for when the client's are not cached (offline or fictional mode).
const fallbacks = { kill: Swords, gold: Coins } satisfies Record<
	string,
	LucideIcon
>;

export type FeedIconKind = keyof typeof fallbacks;

/**
 * The client's kill or gold icon in the event feed (#1270), the same height as
 * the line's role icons; the own icon when it is not cached or fails to load.
 * Decorative: the words beside it are read aloud.
 */
export function FeedIcon({ kind }: { kind: FeedIconKind }) {
	const src = useAssetSrc("cdragon", `feed/${kind}.png`);
	const [failed, setFailed] = useState<string>();
	const box = "inline-block size-5 shrink-0";
	if (src && src !== failed)
		return (
			<img
				src={src}
				alt=""
				aria-hidden="true"
				data-feed-icon={kind}
				onError={() => setFailed(src)}
				className={`${box} object-contain`}
			/>
		);
	const Icon = fallbacks[kind];
	return (
		<Icon
			aria-hidden="true"
			data-feed-icon={kind}
			className={`${box} ${kind === "gold" ? "text-warn" : ""}`}
		/>
	);
}
