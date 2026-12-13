import { useTranslation } from "react-i18next";
import { useAssetSrc, useOptionalAssets } from ".";

/**
 * A real item's cached icon and its name in the UI's language (plan 46,
 * #1527), or undefined when the cache lacks either: the slot then draws its
 * generic icon.
 */
export function useRealItem(
	id: number,
): { src: string; name: string } | undefined {
	const { i18n } = useTranslation();
	const item = useOptionalAssets()?.items[id];
	const src = useAssetSrc("cdragon", `items/${id}.png`);
	if (!item?.icon || !src) return undefined;
	return { src, name: item[i18n.language.startsWith("es") ? "es" : "en"] };
}
