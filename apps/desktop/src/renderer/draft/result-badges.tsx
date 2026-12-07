import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { Swords } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SpellIcon } from "../assets/spell-icon";
import type { GameResult } from "./result-data";

const TIERS = [5, 4, 3, 2] as const;

/** The player's best streak, with every streak listed in words. */
export function MultikillBadge({
	streaks,
	player,
}: {
	streaks: GameResult["multikills"];
	player: string;
}) {
	const { t, i18n } = useTranslation();
	const language = i18n.language;
	const mine = (streaks ?? []).filter((s) => s.killer === player);
	if (mine.length === 0) return null;
	const found = TIERS.flatMap((tier) => {
		const count = mine.filter((s) => s.count === tier).length;
		return count === 0 ? [] : [{ tier, count }];
	});
	const parts = found.map(({ tier, count }) => {
		const label = t(`draft.result.multikillShort.${tier}`);
		return count > 1
			? t("draft.result.multikillTimes", { label, count })
			: label;
	});
	const best = found[0] as (typeof found)[number];
	const chip = best.count > 1 ? `${best.tier} ×${best.count}` : `${best.tier}`;
	const all = new Intl.ListFormat(language, {
		style: "long",
		type: "conjunction",
	}).format(parts);
	return (
		<Tooltip content={all}>
			<span
				role="img"
				aria-label={t("draft.result.multikillsOf", { list: all })}
				data-badge={chip}
				className="inline-flex shrink-0 items-center gap-0.5 rounded-[3px] border border-action px-1 font-bold text-[11px] text-action leading-4 after:content-[attr(data-badge)]"
			>
				<Swords aria-hidden size={11} />
			</span>
		</Tooltip>
	);
}

/** How many objectives the jungler stole this game (#1015). */
export function StealBadge({
	game,
	player,
}: {
	game: GameResult;
	player: string;
}) {
	const { t } = useTranslation();
	const count = (game.steals ?? []).filter(
		(e) => e.steal?.jungler === player,
	).length;
	if (count === 0) return null;
	const label = t("draft.result.stealsOf", { count });
	return (
		<Tooltip content={label}>
			<span
				role="img"
				aria-label={label}
				data-badge={count}
				className="inline-flex shrink-0 items-center gap-0.5 rounded-[3px] border border-action py-px pr-1 pl-px font-bold text-[11px] text-action leading-4 after:content-[attr(data-badge)]"
			>
				<SpellIcon spell="smite" size="size-3.5" />
			</span>
		</Tooltip>
	);
}
