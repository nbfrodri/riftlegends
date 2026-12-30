import type { NewsFigure } from "@rift-legends/contracts";
import { stillInText } from "@rift-legends/i18n";
import { useTranslation } from "react-i18next";
import { useCast } from "./news-data";

/** Who is still in, which the picture only tells by its light. */
export function StillIn({ figure }: { figure: NewsFigure | null }) {
	const { t, i18n } = useTranslation();
	const { teamName } = useCast();
	if (figure?.kind !== "clubs") return null;
	const isOut = figure.clubs.filter((club) => club.isOut).length;
	if (!isOut || isOut === figure.clubs.length) return null;
	return (
		<span className="sr-only">
			{stillInText(t, figure.clubs, { team: teamName }, i18n.language)}
		</span>
	);
}
