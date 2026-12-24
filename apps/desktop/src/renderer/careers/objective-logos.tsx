import type { BoardObjective } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../assets/league-logo";
import { competitionLogoId, competitionName } from "../competition/names";

/**
 * The logos of the competitions an objective is about, its league or its
 * events; decorative, since the objective's text names them.
 */
export function ObjectiveLogos({
	objective,
	className = "size-6",
}: {
	objective: BoardObjective;
	/** The size of each logo. */
	className?: string;
}) {
	const { t } = useTranslation();
	const ids =
		objective.kind === "qualify" ? objective.to : [objective.competition];
	return (
		<span aria-hidden="true" className="flex shrink-0 gap-1">
			{ids.map((id) => (
				<LeagueLogo
					key={id}
					id={competitionLogoId(id)}
					name={competitionName(t, id)}
					className={className}
				/>
			))}
		</span>
	);
}
