import { useTranslation } from "react-i18next";
import { scoreText } from "./series-order";

/** A score or a balance, «2 – 1», that a screen reader hears as «2 to 1» (#1499). */
export function ScoreText({
	left,
	right,
	className,
}: {
	left: number;
	right: number;
	className?: string;
}) {
	const { t } = useTranslation();
	return (
		<span
			role="img"
			aria-label={t("draft.score.spoken", { left, right })}
			className={className}
		>
			{scoreText(left, right)}
		</span>
	);
}
