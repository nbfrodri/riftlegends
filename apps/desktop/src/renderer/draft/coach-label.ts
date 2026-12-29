import type { MatchPreview } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";

export function useCoachLabel(coach?: MatchPreview["coach"] | null) {
	const { t, i18n } = useTranslation();
	const level = new Intl.NumberFormat(i18n.language, {
		minimumFractionDigits: 1,
		maximumFractionDigits: 1,
	}).format((coach?.rating ?? 0) / 10);
	const personality = coach?.personality ?? "balanced";
	return {
		style: t(`draft.personality.${personality}.name`),
		note: t(`draft.personality.${personality}.note`),
		level: t("draft.coach.levelValue", { value: level }),
	};
}
