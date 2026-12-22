import type { MatchEvent } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";

/** Marks of no points: what weighed on who died, not on who won (#1548). */
const MARKS = ["mobility", "melee"] as const;

/**
 * The line of those marks (#1831). They stay out of the cause tags, whose
 * shares are of who won the event.
 */
export function DeathMarks({ causes }: Pick<MatchEvent, "causes">) {
	const { t, i18n } = useTranslation();
	const marks = MARKS.filter((mark) => causes.some(({ key }) => key === mark));
	if (marks.length === 0) return null;
	return (
		<p className="text-muted">
			{t("draft.match.deathMarks", {
				factor: new Intl.ListFormat(i18n.language).format(
					marks.map((mark) => t(`draft.match.cause.${mark}`)),
				),
			})}
		</p>
	);
}
