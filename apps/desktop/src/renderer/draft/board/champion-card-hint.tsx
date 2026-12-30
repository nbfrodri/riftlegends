import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { IdCard, MouseRight } from "lucide-react";
import { useTranslation } from "react-i18next";

export function ChampionCardHint() {
	const { t } = useTranslation();
	// Left, so the tooltip never covers the card on the right.
	return (
		<Tooltip
			heading={t("draft.card.hint")}
			content={t("draft.card.shortcut")}
			shortcut="I"
			side="left"
		>
			<button
				type="button"
				aria-label={t("draft.card.hint")}
				className="press ml-auto cursor-pointer inline-flex items-center gap-1 rounded-control px-1 text-xs text-muted hover:bg-surface hover:text-text"
			>
				<MouseRight aria-hidden size={16} />
				<IdCard aria-hidden size={16} />
			</button>
		</Tooltip>
	);
}
