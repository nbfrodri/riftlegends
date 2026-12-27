import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../assets/league-logo";
import { competitionLogoId, competitionName } from "./names";

/** A competition shown as its logo alone: its name goes in the tooltip. */
export function CompetitionLogo({
	id,
	className,
}: {
	id: string;
	className: string;
}) {
	const { t } = useTranslation();
	const name = competitionName(t, id);
	return (
		<Tooltip content={name}>
			<span className="inline-flex shrink-0">
				<LeagueLogo
					id={competitionLogoId(id)}
					name={name}
					className={className}
				/>
			</span>
		</Tooltip>
	);
}
