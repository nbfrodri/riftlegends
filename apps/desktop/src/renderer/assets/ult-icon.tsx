import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAssetSrc, useOptionalAssets } from ".";

/**
 * The champion's ultimate named in the UI's language from the cache (#1288),
 * or undefined when the cache does not name it (or the content is fictional).
 */
export function useUltimateName(champion: string): string | undefined {
	const { i18n } = useTranslation();
	const names = useOptionalAssets()?.champions?.find(
		({ id }) => id === champion,
	)?.ultimates;
	return names?.[i18n.language.startsWith("es") ? "es" : "en"];
}

/**
 * A champion's own ultimate icon (#1183), downloaded like the spells' (#374),
 * or the word «Ult» when it is not cached or fails to load; `fallback="none"`
 * draws nothing instead. Its name is the champion's ultimate, so it reads
 * the same with or without the picture. `small` grows with a line of text;
 * `size` is any Tailwind size class and also boxes the word.
 */
export function UltIcon({
	champion,
	name,
	small = false,
	size,
	fallback = "word",
}: {
	/** The champion's id, the file name of its icon. */
	champion: string;
	/** The champion's name in the current language. */
	name: string;
	small?: boolean;
	size?: string;
	fallback?: "word" | "none";
}) {
	const { t } = useTranslation();
	const src = useAssetSrc("cdragon", `ults/${champion}.png`);
	const [failed, setFailed] = useState<string>();
	const label = t("draft.match.ultimate.of", { champion: name });
	const box = `block ${size ?? (small ? "size-[1.4em]" : "size-[18px]")} shrink-0 rounded-[3px]`;
	if (src && src !== failed)
		return (
			<span role="img" aria-label={label} className="flex">
				<img
					src={src}
					alt=""
					aria-hidden="true"
					onError={() => setFailed(src)}
					className={`${box} object-cover`}
				/>
			</span>
		);
	if (fallback === "none") return null;
	return (
		<span
			role="img"
			aria-label={label}
			className={
				size
					? `${box} grid place-items-center border border-line font-bold text-[11px] text-muted leading-none`
					: "font-bold text-muted"
			}
		>
			{t("draft.match.resources.ultShort")}
		</span>
	);
}
