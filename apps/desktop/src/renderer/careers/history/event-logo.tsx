import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import { competitionLogoId, competitionName } from "../../competition/names";

/** The logo of a competition, named. */
export function EventLogo({
	competition,
	className,
}: {
	competition: string;
	className: string;
}) {
	const { t } = useTranslation();
	return (
		<LeagueLogo
			id={competitionLogoId(competition)}
			name={competitionName(t, competition)}
			className={className}
		/>
	);
}
